export type ChargerKey = {
  operatorId: string;
  stationId: string;
  chargerId: string;
};

export type BookingSlot = {
  charger: ChargerKey;
  startsAt: number;
  endsAt: number;
};

type BookingTimeQuery = {
  request: BookingSlot & { driverId: string };
  confirmedBookings: readonly (BookingSlot & {
    bookingId: string;
    driverId: string;
    status: 'confirmed';
  })[];
  now: number;
};

type Booking = {
  originalStartsAt: number;
  endsAt: number;
  confirmedAt: number;
  status: 'confirmed' | 'checked-in' | 'no-show' | 'cancelled';
  confirmedWaitlistPaymentKeys?: readonly string[];
};

type BookingAction = { booking: Booking; now: number };

type WaitlistPriority = { driverId: string; expiresAt: number };

type WaitlistState = BookingAction & {
  waitlist: readonly string[];
  priority: WaitlistPriority | null;
  activeDriverIds: readonly string[];
};

type WaitlistPayment =
  | { status: 'approved'; amount: number; paymentKey?: string }
  | { status: 'failed' };

export const BOOKING_DEPOSIT = 3000;
export const HOLD_DURATION_MS = 10 * 60 * 1000;
const HALF_HOUR_MS = 30 * 60 * 1000;
const BOOKING_LENGTHS_MS = [HALF_HOUR_MS, 2 * HALF_HOUR_MS, 3 * HALF_HOUR_MS];
const MAX_ADVANCE_MS = 168 * 60 * 60 * 1000;
const FULL_REFUND_NOTICE_MS = 120 * 60 * 1000;
const REGULAR_CHECK_IN_EARLY_MS = 10 * 60 * 1000;
const REGULAR_CHECK_IN_LATE_MS = 15 * 60 * 1000;
const WAITLIST_PRIORITY_MS = 10 * 60 * 1000;

export function isBookingTimeValid({
  startsAt,
  endsAt,
  now,
}: { startsAt: number; endsAt: number; now: number }): boolean {
  // KST is UTC+09:00, so its half-hour boundaries align with UTC's.
  return startsAt > now && startsAt <= now + MAX_ADVANCE_MS &&
    startsAt % HALF_HOUR_MS === 0 && BOOKING_LENGTHS_MS.includes(endsAt - startsAt);
}

export function isSameCharger(first: ChargerKey, second: ChargerKey): boolean {
  return first.operatorId === second.operatorId &&
    first.stationId === second.stationId && first.chargerId === second.chargerId;
}

export function doBookingSlotsOverlap(first: BookingSlot, second: BookingSlot): boolean {
  return isSameCharger(first.charger, second.charger) &&
    first.startsAt < second.endsAt && second.startsAt < first.endsAt;
}

export function isBookingTimeAvailable({
  request,
  confirmedBookings,
  now,
}: BookingTimeQuery): boolean {
  return isBookingTimeValid({ ...request, now }) &&
    !confirmedBookings.some((booking) => doBookingSlotsOverlap(request, booking));
}

export function calculateDriverCancellationRefund({
  startsAt,
  now,
}: { startsAt: number; now: number }): number {
  const timeUntilStart = startsAt - now;

  if (timeUntilStart >= FULL_REFUND_NOTICE_MS) {
    return BOOKING_DEPOSIT;
  }

  if (timeUntilStart >= HALF_HOUR_MS) {
    return 1500;
  }

  return 0;
}

export function isRegularCheckInTime({
  startsAt,
  now,
}: { startsAt: number; now: number }): boolean {
  return now >= startsAt - REGULAR_CHECK_IN_EARLY_MS &&
    now < startsAt + REGULAR_CHECK_IN_LATE_MS;
}

export function checkInBooking({ booking, now }: BookingAction): boolean {
  return booking.status === 'confirmed' && now >= booking.confirmedAt &&
    isRegularCheckInTime({ startsAt: booking.originalStartsAt, now });
}

function markNoShow({ booking, now }: BookingAction): Booking {
  if (booking.status === 'confirmed' && now >= booking.originalStartsAt + REGULAR_CHECK_IN_LATE_MS) {
    return { ...booking, status: 'no-show' };
  }

  return booking;
}

export function cancelBooking(input: BookingAction): { booking: Booking; refundAmount: number } {
  const booking = markNoShow(input);
  if (booking.status !== 'confirmed' && booking.status !== 'checked-in') {
    return { booking, refundAmount: 0 };
  }

  return {
    booking: { ...booking, status: 'cancelled' },
    refundAmount: calculateDriverCancellationRefund({ startsAt: booking.originalStartsAt, now: input.now }),
  };
}

function isOpenForSuccession({ booking, now }: BookingAction): boolean {
  return (booking.status === 'no-show' || booking.status === 'cancelled') &&
    booking.endsAt - now >= HALF_HOUR_MS;
}

export function processBookingDeadlines(input: WaitlistState) {
  const { now, priority, waitlist, activeDriverIds } = input;
  const booking = markNoShow(input);
  const result = { booking, waitlist, priority: null, refundAmount: 0 };

  if (!isOpenForSuccession({ booking, now })) {
    return result;
  }

  if (priority && now < priority.expiresAt) {
    return { ...result, priority };
  }

  // Keep the updated queue with the priority so later runs cannot offer expired turns again.
  const remaining = priority ? waitlist.slice(waitlist.indexOf(priority.driverId) + 1) : waitlist;
  const nextIndex = remaining.findIndex((driverId) => !activeDriverIds.includes(driverId));
  if (nextIndex === -1) {
    return { ...result, waitlist: [] };
  }

  return {
    ...result,
    waitlist: remaining.slice(nextIndex),
    priority: { driverId: remaining[nextIndex], expiresAt: now + WAITLIST_PRIORITY_MS },
  };
}

export function applyWaitlistPayment(input: WaitlistState & { driverId: string; payment: WaitlistPayment }) {
  const { booking, now, driverId, payment, priority, activeDriverIds, waitlist } = input;

  const paymentKey = payment.status === 'approved' ? payment.paymentKey : undefined;
  if (paymentKey && booking.confirmedWaitlistPaymentKeys?.includes(paymentKey)) {
    return { booking, waitlist, priority, confirmedBooking: null, refundAmount: 0 };
  }

  if (payment.status === 'approved' && payment.amount === BOOKING_DEPOSIT &&
    priority?.driverId === driverId && now < priority.expiresAt &&
    isOpenForSuccession(input) && !activeDriverIds.includes(driverId)) {
    const confirmedBooking: Booking = { ...booking, confirmedAt: now, status: 'confirmed' };
    if (paymentKey) {
      confirmedBooking.confirmedWaitlistPaymentKeys = [...(booking.confirmedWaitlistPaymentKeys ?? []), paymentKey];
    }
    return {
      booking: confirmedBooking,
      confirmedBooking,
      priority: null,
      waitlist: waitlist.filter((waitingDriverId) => waitingDriverId !== driverId),
      refundAmount: 0,
    };
  }

  return {
    ...processBookingDeadlines(input),
    confirmedBooking: null,
    refundAmount: payment.status === 'approved' ? payment.amount : 0,
  };
}
