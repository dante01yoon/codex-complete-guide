import { describe, expect, it } from 'vitest';
import * as bookingRules from '../../src/booking/booking-rules.js';

// The export is optional until T07 so every case can run and report its expected amount.
const { calculateDriverCancellationRefund }: typeof bookingRules & {
  calculateDriverCancellationRefund?: (input: { startsAt: number; now: number }) => number;
} = bookingRules;

function seoulTime(time: string): number {
  return Date.parse(`2026-12-08T${time}+09:00`);
}

describe('확인 기준 4: 일반 예약 운전자 취소 환불액', () => {
  const startsAt = seoulTime('12:00:00');

  it.each([
    ['09:59:59', 3000],
    ['10:00:00', 3000],
    ['10:00:01', 1500],
    ['11:30:00', 1500],
    ['11:30:01', 0],
    ['12:00:00', 0],
    ['12:00:01', 0],
  ] as const)('%s KST에 취소하면 %i원을 환불한다', (cancelledAt, expectedRefund) => {
    const refund = calculateDriverCancellationRefund?.({ startsAt, now: seoulTime(cancelledAt) });

    expect(refund).toBe(expectedRefund);
  });
});
