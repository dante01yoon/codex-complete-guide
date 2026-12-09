import { calculateDriverCancellationRefund, getTimeUntilBooking } from './booking-rules.ts';

const startsAt = Date.parse('2026-12-08T12:00:00+09:00');
const endsAt = Date.parse('2026-12-08T12:30:00+09:00');

// Each example has one booking and its own fixed server-side demo clock.
export const demoReservations = [
  { id: 'city-hall', station: '시청역 시연 충전소', now: Date.parse('2026-12-08T09:30:00+09:00') },
  { id: 'seoul-station', station: '서울역 시연 충전소', now: Date.parse('2026-12-08T11:00:00+09:00') },
  { id: 'gwanghwamun', station: '광화문 시연 충전소', now: Date.parse('2026-12-08T11:40:00+09:00') },
].map(({ id, station, now }) => ({
  id, station, startsAt, endsAt,
  remaining: getTimeUntilBooking(startsAt, now),
  refundWon: calculateDriverCancellationRefund({ startsAt, now }),
}));
