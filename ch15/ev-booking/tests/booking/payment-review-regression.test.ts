import { describe, expect, it, vi } from 'vitest';
import { createPaymentService } from '../../src/booking/payment.js';

const heldAt = Date.parse('2026-12-08T09:00:00+09:00');
const expiresAt = Date.parse('2026-12-08T09:10:00+09:00');
const order = { bookingId: 'booking-a', orderId: 'order-a', amount: 3000, heldAt };
const approval = {
  bookingId: order.bookingId,
  orderId: order.orderId,
  paymentKey: 'payment-a',
  amount: order.amount,
};
const approvedPayment = {
  orderId: order.orderId,
  paymentKey: approval.paymentKey,
  totalAmount: order.amount,
  method: '카드',
  status: 'DONE',
};
const webhook = { eventType: 'PAYMENT_STATUS_CHANGED', data: approvedPayment };
const fullRefund = { paymentKey: approval.paymentKey, amount: order.amount };

function setup(receivedAt: number) {
  const now = vi.fn(() => receivedAt);
  const confirmPayment = vi.fn().mockResolvedValue(approvedPayment);
  const getPayment = vi.fn().mockResolvedValue(approvedPayment);
  const refundPayment = vi.fn().mockResolvedValue(undefined);
  const confirmBooking = vi.fn().mockResolvedValue(undefined);
  const dependencies = {
    now,
    findOrder: async (orderId: string) => orderId === order.orderId ? order : undefined,
    confirmPayment,
    getPayment,
    refundPayment,
    confirmBooking,
    flagRefundForReview: vi.fn().mockResolvedValue(undefined),
  };

  return { dependencies, now, confirmPayment, getPayment, refundPayment, confirmBooking };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe('확인 기준 3.3 · P1 결제 회귀', () => {
  it('만료 전 확정한 예약은 새 서비스가 만료 후 같은 웹훅을 받아도 유지한다', async () => {
    const fixture = setup(expiresAt - 1);
    const original = createPaymentService(fixture.dependencies);
    expect(await original.handleWebhook(webhook)).toEqual({ status: 'completed' });
    expect(fixture.confirmBooking).toHaveBeenCalledExactlyOnceWith(approval);

    fixture.now.mockReturnValue(expiresAt + 1);
    const restarted = createPaymentService(fixture.dependencies);
    const replay = await restarted.handleWebhook(webhook);

    expect.soft(fixture.refundPayment).not.toHaveBeenCalled();
    expect.soft(replay).toEqual({ status: 'completed' });
    expect(fixture.confirmBooking).toHaveBeenCalledExactlyOnceWith(approval);
  });

  it('두 서비스가 같은 늦은 승인을 동시에 받아도 3,000원을 한 번만 환불한다', async () => {
    const fixture = setup(expiresAt + 1);
    const first = createPaymentService(fixture.dependencies);
    const second = createPaymentService(fixture.dependencies);

    await Promise.all([first.handleApproval(approval), second.handleWebhook(webhook)]);

    expect(fixture.confirmBooking).not.toHaveBeenCalled();
    expect(fixture.refundPayment).toHaveBeenCalledExactlyOnceWith(fullRefund);
  });

  it('만료 1ms 전에 도착한 웹훅의 조회가 지연돼도 만료 시각의 승인 응답으로 환불하지 않는다', async () => {
    const fixture = setup(expiresAt - 1);
    const service = createPaymentService(fixture.dependencies);
    const approvalStarted = deferred<void>();
    const approvalResponse = deferred<typeof approvedPayment>();
    const lookupStarted = deferred<void>();
    const lookupResponse = deferred<typeof approvedPayment>();
    fixture.confirmPayment.mockImplementationOnce(() => {
      approvalStarted.resolve();
      return approvalResponse.promise;
    });
    fixture.getPayment.mockImplementationOnce(() => {
      lookupStarted.resolve();
      return lookupResponse.promise;
    });

    const approvalResult = service.handleApproval(approval);
    await approvalStarted.promise;
    const webhookResult = service.handleWebhook(webhook);
    await lookupStarted.promise;

    fixture.now.mockReturnValue(expiresAt);
    approvalResponse.resolve(approvedPayment);
    await approvalResponse.promise;
    lookupResponse.resolve(approvedPayment);
    const results = await Promise.all([approvalResult, webhookResult]);

    expect.soft(fixture.refundPayment).not.toHaveBeenCalled();
    expect.soft(fixture.confirmBooking).toHaveBeenCalledExactlyOnceWith(approval);
    expect(results).toEqual([{ status: 'completed' }, { status: 'completed' }]);
  });
});
