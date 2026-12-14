import { describe, expect, it, vi } from 'vitest';
import { createPaymentService } from '../../src/booking/payment.js';

const heldAt = Date.parse('2026-12-08T09:00:00+09:00');
const expiresAt = Date.parse('2026-12-08T09:10:00+09:00');
const order = {
  bookingId: 'booking-a',
  orderId: 'order-a',
  amount: 3000,
  heldAt,
};
const otherOrder = { ...order, bookingId: 'booking-b', orderId: 'order-b' };
const approval = {
  bookingId: order.bookingId,
  orderId: order.orderId,
  paymentKey: 'payment-a',
  amount: 3000,
};
const approvedPayment = {
  orderId: order.orderId,
  paymentKey: approval.paymentKey,
  totalAmount: 3000,
  method: '카드',
  status: 'DONE',
  approvedAt: '2026-12-08T09:09:58+09:00',
};
const fullRefund = { paymentKey: approval.paymentKey, amount: 3000 };
const channels = ['승인 응답', '웹훅'] as const;
type Channel = (typeof channels)[number];

function webhook(data = approvedPayment) {
  return { eventType: 'PAYMENT_STATUS_CHANGED' as const, data };
}

function setup(receivedAt = expiresAt - 1) {
  const orders = new Map([order, otherOrder].map((entry) => [entry.orderId, entry]));
  const now = vi.fn(() => receivedAt);
  const confirmPayment = vi.fn<(request: Omit<typeof approval, 'bookingId'>) =>
    Promise<typeof approvedPayment>>().mockResolvedValue(approvedPayment);
  const getPayment = vi.fn<(paymentKey: string) =>
    Promise<typeof approvedPayment>>().mockResolvedValue(approvedPayment);
  const refundPayment = vi.fn<(request: typeof fullRefund) => Promise<void>>()
    .mockResolvedValue(undefined);
  const confirmBooking = vi.fn(async () => {});
  const flagRefundForReview = vi.fn(async () => {});

  const service = createPaymentService({
    now,
    findOrder: async (orderId: string) => orders.get(orderId),
    confirmPayment,
    getPayment,
    refundPayment,
    confirmBooking,
    flagRefundForReview,
  });

  return {
    service,
    now,
    confirmPayment,
    getPayment,
    refundPayment,
    confirmBooking,
    flagRefundForReview,
    receive(channel: Channel, payment = approvedPayment) {
      if (channel === '승인 응답') {
        confirmPayment.mockResolvedValueOnce(payment);
        return service.handleApproval(approval);
      }

      getPayment.mockResolvedValueOnce(payment);
      return service.handleWebhook(webhook(payment));
    },
  };
}

describe.each(channels)('확인 기준 3.3 · %s', (channel) => {
  it('만료 1ms 전의 3,000원 카드 DONE 결제로 예약을 확정한다', async () => {
    const fixture = setup();

    const result = await fixture.receive(channel);

    expect(result).toMatchObject({ status: 'completed' });
    expect(fixture.confirmBooking).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ bookingId: order.bookingId, paymentKey: approval.paymentKey }),
    );
    expect(fixture.refundPayment).not.toHaveBeenCalled();
  });

  it.each([
    ['정확히 10분', expiresAt],
    ['10분을 1ms 지난 시각', expiresAt + 1],
  ] as const)('%s에 받은 승인은 예약 없이 전액 환불한다', async (_label, receivedAt) => {
    const fixture = setup(receivedAt);

    await fixture.receive(channel);

    expect(fixture.confirmBooking).not.toHaveBeenCalled();
    expect(fixture.refundPayment).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining(fullRefund),
    );
  });

  it.each([
    ['카드', 'IN_PROGRESS'],
    ['계좌이체', 'DONE'],
  ])('%s 결제가 %s 상태로 도착하면 결제 완료로 기록하지 않는다', async (method, status) => {
    const fixture = setup();

    const result = await fixture.receive(channel, { ...approvedPayment, method, status });

    expect(result).not.toMatchObject({ status: 'completed' });
    expect(fixture.confirmBooking).not.toHaveBeenCalled();
  });

  it('서버 주문 금액과 다른 결제 결과를 거절한다', async () => {
    const fixture = setup();

    const result = await fixture.receive(channel, { ...approvedPayment, totalAmount: 2999 });

    expect(result).toMatchObject({ status: 'rejected' });
    expect(fixture.confirmBooking).not.toHaveBeenCalled();
  });
});

describe('확인 기준 3.3 · 승인 요청과 결제 결과 대조', () => {
  it.each([
    ['금액 변조', { amount: 2999 }],
    ['다른 예약의 주문 ID', { orderId: otherOrder.orderId }],
  ] as const)('%s 요청을 승인 대역 호출 전에 거절한다', async (_label, change) => {
    const fixture = setup();

    const result = await fixture.service.handleApproval({ ...approval, ...change });

    expect(result).toMatchObject({ status: 'rejected' });
    expect(fixture.confirmPayment).not.toHaveBeenCalled();
    expect(fixture.confirmBooking).not.toHaveBeenCalled();
  });

  it('승인 응답이 다른 주문에 속하면 거절한다', async () => {
    const fixture = setup();

    const result = await fixture.receive('승인 응답', {
      ...approvedPayment,
      orderId: otherOrder.orderId,
    });

    expect(result).toMatchObject({ status: 'rejected' });
    expect(fixture.confirmBooking).not.toHaveBeenCalled();
  });

  it('웹훅의 결제 키가 다른 주문의 결제를 가리키면 거절한다', async () => {
    const fixture = setup();
    const otherPaymentKey = 'payment-b';
    fixture.getPayment.mockResolvedValueOnce({
      ...approvedPayment,
      orderId: otherOrder.orderId,
      paymentKey: otherPaymentKey,
    });

    const result = await fixture.service.handleWebhook(
      webhook({ ...approvedPayment, paymentKey: otherPaymentKey }),
    );

    expect(fixture.getPayment).toHaveBeenCalledWith(otherPaymentKey);
    expect(result).toMatchObject({ status: 'rejected' });
    expect(fixture.confirmBooking).not.toHaveBeenCalled();
  });

  it('웹훅이 DONE이어도 서버에서 조회한 상태가 IN_PROGRESS이면 완료로 기록하지 않는다', async () => {
    const fixture = setup();
    fixture.getPayment.mockResolvedValueOnce({ ...approvedPayment, status: 'IN_PROGRESS' });

    const result = await fixture.service.handleWebhook(webhook());

    expect(fixture.getPayment).toHaveBeenCalledWith(approval.paymentKey);
    expect(result).not.toMatchObject({ status: 'completed' });
    expect(fixture.confirmBooking).not.toHaveBeenCalled();
  });
});

describe('확인 기준 3.3 · 중복 승인 응답과 웹훅', () => {
  it('서비스 재생성 후 만료 시각에 같은 웹훅을 받아도 확정된 결제를 환불하지 않는다', async () => {
    const fixture = setup();
    await expect(fixture.receive('승인 응답')).resolves.toMatchObject({ status: 'completed' });
    fixture.now.mockReturnValue(expiresAt);

    const restarted = createPaymentService({
      now: fixture.now,
      findOrder: async (orderId) => orderId === order.orderId ? order : undefined,
      confirmPayment: fixture.confirmPayment,
      getPayment: fixture.getPayment,
      refundPayment: fixture.refundPayment,
      confirmBooking: fixture.confirmBooking,
      flagRefundForReview: fixture.flagRefundForReview,
    });
    await restarted.handleWebhook(webhook());

    expect(fixture.confirmBooking).toHaveBeenCalledTimes(1);
    expect(fixture.refundPayment).not.toHaveBeenCalled();
  });

  it.each(channels)('%s으로 기한 전에 확정한 예약은 만료 이후 중복 통지에도 유지한다', async (first) => {
    const fixture = setup();
    const second = first === '승인 응답' ? '웹훅' : '승인 응답';

    await fixture.receive(first);
    fixture.now.mockReturnValue(expiresAt);
    await fixture.receive(second);
    await fixture.receive(first);

    expect(fixture.confirmBooking).toHaveBeenCalledTimes(1);
    expect(fixture.refundPayment).not.toHaveBeenCalled();
  });

  it.each([
    ['만료 전', expiresAt - 1, 1, 0],
    ['만료 시각', expiresAt, 0, 1],
  ] as const)('%s에 두 경로가 겹쳐도 확정 또는 환불을 한 번만 수행한다', async (
    _label, receivedAt, bookings, refunds,
  ) => {
    const fixture = setup(receivedAt);

    await Promise.all([
      fixture.receive('승인 응답'),
      fixture.receive('웹훅'),
      fixture.receive('승인 응답'),
      fixture.receive('웹훅'),
    ]);

    expect(fixture.confirmBooking).toHaveBeenCalledTimes(bookings);
    expect(fixture.refundPayment).toHaveBeenCalledTimes(refunds);
  });
});

describe('확인 기준 3.3 · 만료 후 승인 환불 재시도', () => {
  it('만료 전 진행 중 웹훅의 조회가 만료 후 승인으로 끝나면 확정 없이 전액 환불한다', async () => {
    const fixture = setup();
    let notifyLookupStarted!: () => void;
    const lookupStarted = new Promise<void>((resolve) => {
      notifyLookupStarted = resolve;
    });
    let finishLookup!: (payment: typeof approvedPayment) => void;
    const lateApproval = new Promise<typeof approvedPayment>((resolve) => {
      finishLookup = resolve;
    });
    fixture.getPayment.mockImplementation(() => {
      notifyLookupStarted();
      return lateApproval;
    });

    const earlyWebhook = fixture.service.handleWebhook(webhook({
      ...approvedPayment, status: 'IN_PROGRESS', approvedAt: '',
    }));
    await Promise.race([lookupStarted, earlyWebhook]);

    fixture.now.mockReturnValue(expiresAt + 1);
    const payment = { ...approvedPayment, approvedAt: new Date(expiresAt + 1).toISOString() };
    const lateWebhook = fixture.service.handleWebhook(webhook(payment));
    finishLookup(payment);
    await Promise.all([earlyWebhook, lateWebhook]);

    expect(fixture.confirmBooking).not.toHaveBeenCalled();
    expect(fixture.refundPayment).toHaveBeenCalledExactlyOnceWith(fullRefund);
  });

  it('최초 실패와 재시도 3회 실패 후 운영자 확인을 한 번만 기록한다', async () => {
    const fixture = setup(expiresAt);
    fixture.refundPayment.mockRejectedValue(new Error('테스트 환불 실패'));

    await fixture.receive('승인 응답');

    expect(fixture.refundPayment).toHaveBeenCalledTimes(4);
    for (const args of fixture.refundPayment.mock.calls) {
      expect(args).toEqual([expect.objectContaining(fullRefund)]);
    }
    expect(fixture.flagRefundForReview).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ orderId: order.orderId, paymentKey: fullRefund.paymentKey }),
    );

    await fixture.receive('웹훅');

    expect(fixture.refundPayment).toHaveBeenCalledTimes(4);
    expect(fixture.flagRefundForReview).toHaveBeenCalledTimes(1);
    expect(fixture.confirmBooking).not.toHaveBeenCalled();
  });

  it('첫 재시도가 성공하면 환불 완료로 처리하고 재시도를 끝낸다', async () => {
    const fixture = setup(expiresAt);
    fixture.refundPayment.mockRejectedValueOnce(new Error('테스트 환불 실패'));

    const result = await fixture.receive('웹훅');

    expect(result).toMatchObject({ status: 'refunded' });
    expect(fixture.refundPayment).toHaveBeenCalledTimes(2);
    expect(fixture.flagRefundForReview).not.toHaveBeenCalled();
    expect(fixture.confirmBooking).not.toHaveBeenCalled();
  });
});
