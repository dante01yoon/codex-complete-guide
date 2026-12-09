import { setImmediate } from 'node:timers/promises';
import { expect, it, vi } from 'vitest';
import { createPaymentService } from '../../src/booking/payment.js';
import { createSuccessionService } from '../../src/booking/succession.js';

it('T06 만료 전에 도착한 웹훅은 조회가 늦어도 예약을 한 번 확정한다', async () => {
  const order = {
    bookingId: 'booking-a',
    orderId: 'order-a',
    amount: 3000,
    heldAt: Date.parse('2026-12-08T09:00:00+09:00'),
  };
  const expiresAt = Date.parse('2026-12-08T09:10:00+09:00');
  const approval = {
    bookingId: order.bookingId,
    orderId: order.orderId,
    amount: order.amount,
    paymentKey: 'payment-a',
  };
  const approvedPayment = {
    orderId: order.orderId,
    paymentKey: approval.paymentKey,
    totalAmount: order.amount,
    method: '카드',
    status: 'DONE',
  };

  let now = expiresAt - 1;
  let startLookup!: () => void;
  const lookupStarted = new Promise<void>((resolve) => { startLookup = resolve; });
  let finishLookup!: (payment: typeof approvedPayment) => void;
  const lookupResult = new Promise<typeof approvedPayment>((resolve) => { finishLookup = resolve; });
  const confirmBooking = vi.fn(async () => {});
  const refundPayment = vi.fn(async () => {});
  const service = createPaymentService({
    now: () => now,
    findOrder: async () => order,
    confirmPayment: async () => approvedPayment,
    getPayment: () => {
      startLookup();
      return lookupResult;
    },
    confirmBooking,
    refundPayment,
    flagRefundForReview: async () => {},
  });

  const earlyWebhook = service.handleWebhook({
    eventType: 'PAYMENT_STATUS_CHANGED',
    data: approvedPayment,
  });
  await lookupStarted;
  now = expiresAt;
  const lateApproval = service.handleApproval(approval);
  // 웹훅 조회가 대기 중인 동안 승인 응답 경로를 진행시킨다.
  await setImmediate();
  finishLookup(approvedPayment);
  const [webhookResult] = await Promise.all([earlyWebhook, lateApproval]);

  expect({
    status: webhookResult.status,
    confirmations: confirmBooking.mock.calls.length,
    refunds: refundPayment.mock.calls.length,
  }).toEqual({ status: 'completed', confirmations: 1, refunds: 0 });
});

it('T10 한 슬롯에서 사용한 승계 결제 키로 다른 슬롯을 확정할 수 없다', () => {
  const slot = {
    chargerId: 'charger-x',
    startsAt: Date.parse('2026-12-08T12:00:00+09:00'),
    endsAt: Date.parse('2026-12-08T13:00:00+09:00'),
  };
  const releasedAt = Date.parse('2026-12-08T10:00:00+09:00');
  const dependencies = { now: () => releasedAt, hasActiveBooking: () => false };
  const first = createSuccessionService({ ...dependencies, slot, waitlist: ['driver-b'] });
  const second = createSuccessionService({
    ...dependencies,
    slot: { ...slot, chargerId: 'charger-y' },
    waitlist: ['driver-c'],
  });
  const payment = { driverId: 'driver-b', paymentKey: 'payment-b', amount: 3000 };

  expect(first.advanceWaitlist()).toMatchObject({ driverId: 'driver-b' });
  expect(second.advanceWaitlist()).toMatchObject({ driverId: 'driver-c' });
  expect(first.approvePayment(payment)).toMatchObject({
    status: 'confirmed',
    booking: { chargerId: 'charger-x', driverId: 'driver-b' },
  });

  expect(second.approvePayment({ ...payment, driverId: 'driver-c' })).toEqual({
    status: 'rejected',
  });
});
