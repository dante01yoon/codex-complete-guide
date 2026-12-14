import { describe, expect, it } from 'vitest';
import * as bookingRules from '../../src/booking/booking-rules.js';

type Booking = {
  originalStartsAt: number;
  endsAt: number;
  confirmedAt: number;
  status: 'confirmed' | 'checked-in' | 'no-show' | 'cancelled';
};

type Priority = { driverId: string; expiresAt: number };
type WaitlistInput = {
  booking: Booking;
  waitlist: readonly string[];
  priority: Priority | null;
  activeDriverIds: readonly string[];
  now: number;
};

// Contract for the T10 rule entry points, which are pending implementation.
const {
  processBookingDeadlines, applyWaitlistPayment, checkInBooking, cancelBooking,
} = bookingRules as typeof bookingRules & {
  processBookingDeadlines(input: WaitlistInput): {
    booking: Booking;
    priority: Priority | null;
    refundAmount: number;
  };
  applyWaitlistPayment(input: WaitlistInput & {
    driverId: string;
    payment: { status: 'approved'; amount: number } | { status: 'failed' };
  }): {
    confirmedBooking: Booking | null;
    priority: Priority | null;
    refundAmount: number;
  };
  checkInBooking(input: { booking: Booking; now: number }): boolean;
  cancelBooking(input: { booking: Booking; now: number }): { refundAmount: number };
};

function kst(time: string): number {
  return Date.parse(`2026-12-14T${time}+09:00`);
}

const original: Booking = {
  originalStartsAt: kst('12:00:00'),
  endsAt: kst('13:00:00'),
  confirmedAt: kst('09:00:00'),
  status: 'confirmed',
};
const successor: Booking = { ...original, confirmedAt: kst('09:55:00') };
const openWaitlist = {
  booking: { ...original, status: 'cancelled' } satisfies Booking,
  waitlist: ['B', 'C'],
  activeDriverIds: [],
};
const earlyPriority = { driverId: 'B', expiresAt: kst('10:10:00') };
const approved = { status: 'approved', amount: 3000 } as const;

describe('T10의 노쇼와 승계 체크인', () => {
  it.each([
    ['12:14:59', 'confirmed', null],
    ['12:15:00', 'no-show', { driverId: 'B', expiresAt: kst('12:25:00') }],
  ] as const)('%s에 원래 예약 상태는 %s다', (time, status, priority) => {
    const result = processBookingDeadlines({
      ...openWaitlist, booking: original, priority: null, now: kst(time),
    });
    expect(result.booking.status).toBe(status);
    expect(result.priority).toEqual(priority);
    expect(result.refundAmount).toBe(0);
  });

  it('체크인한 원래 예약은 기한에 노쇼 처리하거나 대기자에게 넘기지 않는다', () => {
    const booking: Booking = { ...original, status: 'checked-in' };
    const result = processBookingDeadlines({
      ...openWaitlist, booking, priority: null, now: kst('12:15:00'),
    });
    expect(result.booking.status).toBe('checked-in');
    expect(result.priority).toBeNull();
  });

  it.each([
    ['11:49:59', false],
    ['11:50:00', true],
    ['12:14:59', true],
    ['12:15:00', false],
  ] as const)('승계 예약의 %s 체크인 가능 여부는 %s다', (time, allowed) => {
    expect(checkInBooking({ booking: successor, now: kst(time) })).toBe(allowed);
  });

  it.each(['12:15:00', '12:20:00'])('%s에 체크인 기한이 지난 승계 예약은 노쇼다', (time) => {
    const booking = time === '12:20:00' ? { ...successor, confirmedAt: kst(time) } : successor;
    const now = kst(time);
    expect(checkInBooking({ booking, now })).toBe(false);
    const result = processBookingDeadlines({
      ...openWaitlist, booking, waitlist: [], priority: null, now,
    });
    expect(result.booking.status).toBe('no-show');
    expect(result.refundAmount).toBe(0);
  });

  it.each([
    ['10:00:00', 3000],
    ['10:00:01', 1500],
    ['11:30:00', 1500],
    ['11:30:01', 0],
  ] as const)('승계 예약을 %s에 취소하면 %i원을 환불한다', (time, refundAmount) => {
    expect(cancelBooking({ booking: successor, now: kst(time) }).refundAmount).toBe(refundAmount);
  });
});

describe('T10의 결제 우선권과 잔여 30분', () => {
  it('이미 확정된 승계 예약의 같은 결제 승인을 다시 받아도 환불하지 않는다', () => {
    const input = {
      ...openWaitlist,
      priority: earlyPriority,
      now: kst('10:05:00'),
      driverId: 'B',
      payment: { ...approved, paymentKey: 'waitlist-payment-b' },
    };
    const first = bookingRules.applyWaitlistPayment(input);
    expect(first.booking.status).toBe('confirmed');
    expect(first.refundAmount).toBe(0);

    const replay = bookingRules.applyWaitlistPayment({
      ...input,
      booking: first.booking,
      priority: first.priority,
      waitlist: first.waitlist,
      activeDriverIds: ['B'],
    });

    expect(replay.booking).toEqual(first.booking);
    expect(replay.refundAmount).toBe(0);
  });

  it.each([
    [null, 'B', '12:30:00', '12:40:00'],
    [null, null, '12:30:01', null],
    ['B', 'C', '12:30:00', '12:40:00'],
    ['B', null, '12:30:01', null],
  ] as const)('기존 우선권이 %s이고 새 대상이 %s인 %s 부여 경계', (previous, driverId, time, expiry) => {
    const now = kst(time);
    const result = processBookingDeadlines({
      ...openWaitlist,
      booking: { ...original, status: 'no-show' },
      priority: previous ? { driverId: previous, expiresAt: now } : null,
      now,
    });
    expect(result.priority).toEqual(expiry ? { driverId, expiresAt: kst(expiry) } : null);
  });

  it('이미 유효한 예약이 있는 첫 대기자를 건너뛰고 C에게만 우선권을 준다', () => {
    const result = processBookingDeadlines({
      ...openWaitlist, activeDriverIds: ['B'], priority: null, now: kst('10:00:00'),
    });
    expect(result.priority).toEqual({ driverId: 'C', expiresAt: kst('10:10:00') });
  });

  it.each([
    [earlyPriority, '10:09:59', true],
    [earlyPriority, '10:10:00', false],
    [earlyPriority, '10:10:01', false],
    [{ driverId: 'B', expiresAt: kst('12:35:00') }, '12:30:00', true],
    [{ driverId: 'B', expiresAt: kst('12:35:00') }, '12:30:01', false],
  ] as const)('%j 우선권으로 %s에 승인받으면 확정 가능 여부는 %s다', (priority, time, confirmed) => {
    const result = applyWaitlistPayment({
      ...openWaitlist, priority, now: kst(time), driverId: 'B', payment: approved,
    });
    if (confirmed) {
      expect(result.confirmedBooking).toMatchObject({
        originalStartsAt: original.originalStartsAt, endsAt: original.endsAt, confirmedAt: kst(time),
      });
    } else {
      expect(result.confirmedBooking).toBeNull();
    }
    expect(result.refundAmount).toBe(confirmed ? 0 : 3000);
  });

  it.each([
    ['10:09:59', true],
    ['10:10:00', false],
  ] as const)('첫 결제 실패 후 %s에 재승인받으면 확정 가능 여부는 %s다', (time, confirmed) => {
    const input = { ...openWaitlist, priority: earlyPriority, driverId: 'B' };
    const failed = applyWaitlistPayment({ ...input, now: kst('10:05:00'), payment: { status: 'failed' } });
    expect(failed.confirmedBooking).toBeNull();
    expect(failed.refundAmount).toBe(0);
    expect(failed.priority).toEqual(earlyPriority);

    const retry = applyWaitlistPayment({ ...input, priority: failed.priority, now: kst(time), payment: approved });
    expect(retry.confirmedBooking !== null).toBe(confirmed);
    expect(retry.refundAmount).toBe(confirmed ? 0 : 3000);
  });
});
