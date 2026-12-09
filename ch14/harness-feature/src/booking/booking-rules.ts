type ChargerKey = {
  operatorId: string;
  stationId: string;
  chargerId: string;
};

type BookingSlot = {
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

export function getTimeUntilBooking(startsAt: number, now: number) {
  const totalMinutes = Math.max(0, Math.floor((startsAt - now) / 60_000));
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

export function isBookingTimeAvailable({
  request,
  confirmedBookings,
  now,
}: BookingTimeQuery): boolean {
  const { charger, startsAt, endsAt } = request;

  // KST is UTC+09:00, so its half-hour boundaries align with UTC's.
  const validStart = startsAt > now && startsAt <= now + MAX_ADVANCE_MS &&
    startsAt % HALF_HOUR_MS === 0;

  if (!validStart || !BOOKING_LENGTHS_MS.includes(endsAt - startsAt)) {
    return false;
  }

  return !confirmedBookings.some((booking) =>
    booking.charger.operatorId === charger.operatorId &&
    booking.charger.stationId === charger.stationId &&
    booking.charger.chargerId === charger.chargerId &&
    startsAt < booking.endsAt &&
    booking.startsAt < endsAt
  );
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
