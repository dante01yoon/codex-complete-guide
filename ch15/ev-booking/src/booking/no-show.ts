type BookingForNoShow = { startsAt: number; status: string } & (
  | { kind: 'regular' }
  | { kind: 'succession'; confirmedAt: number }
);

const CHECK_IN_GRACE_MS = 15 * 60 * 1000;

export function getCheckInDeadline(startsAt: number, confirmedAt = startsAt): number {
  return Math.max(startsAt, confirmedAt) + CHECK_IN_GRACE_MS;
}

export function cancelNoShow<Booking extends BookingForNoShow>({
  booking,
  now,
}: { booking: Booking; now: number }): {
  booking: Omit<Booking, 'status'> & { status: 'no_show' };
  refundAmount: 0;
} | null {
  if (booking.status !== 'confirmed') {
    return null;
  }

  const confirmedAt = booking.kind === 'succession' ? booking.confirmedAt : undefined;
  if (now < getCheckInDeadline(booking.startsAt, confirmedAt)) {
    return null;
  }

  return { booking: { ...booking, status: 'no_show' }, refundAmount: 0 };
}
