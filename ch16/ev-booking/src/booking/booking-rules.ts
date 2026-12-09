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

const HALF_HOUR_MS = 30 * 60 * 1000;
const BOOKING_LENGTHS_MS = [HALF_HOUR_MS, 2 * HALF_HOUR_MS, 3 * HALF_HOUR_MS];
const MAX_ADVANCE_MS = 168 * 60 * 60 * 1000;
const FULL_REFUND_NOTICE_MS = 120 * 60 * 1000;
const REGULAR_CHECK_IN_EARLY_MS = 10 * 60 * 1000;
const REGULAR_CHECK_IN_LATE_MS = 15 * 60 * 1000;

export function isBookingTimeAvailable({
  request,
  confirmedBookings,
  now,
}: BookingTimeQuery): boolean {
  return hasValidBookingTime(request, now) &&
    !confirmedBookings.some((booking) => bookingSlotsOverlap(request, booking));
}

export function hasValidBookingTime({ startsAt, endsAt }: BookingSlot, now: number): boolean {
  // KST is UTC+09:00, so its half-hour boundaries align with UTC's.
  const validStart = startsAt > now && startsAt <= now + MAX_ADVANCE_MS &&
    startsAt % HALF_HOUR_MS === 0;

  return validStart && BOOKING_LENGTHS_MS.includes(endsAt - startsAt);
}

export function isSameCharger(first: ChargerKey, second: ChargerKey): boolean {
  return first.operatorId === second.operatorId &&
    first.stationId === second.stationId &&
    first.chargerId === second.chargerId;
}

export function bookingSlotsOverlap(first: BookingSlot, second: BookingSlot): boolean {
  return isSameCharger(first.charger, second.charger) &&
    first.startsAt < second.endsAt &&
    second.startsAt < first.endsAt;
}

export function calculateDriverCancellationRefund({
  startsAt,
  now,
}: { startsAt: number; now: number }): number {
  const timeUntilStart = startsAt - now;

  if (timeUntilStart >= FULL_REFUND_NOTICE_MS) {
    return 3000;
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
