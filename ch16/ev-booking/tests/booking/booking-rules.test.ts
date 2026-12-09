import { describe, expect, it } from 'vitest';
import { isBookingTimeAvailable } from '../../src/booking/booking-rules.js';

const charger = { operatorId: 'ME', stationId: 'ME000001', chargerId: '01' };
const now = seoulTime('10:00');

function seoulTime(time: string, date = '2026-12-08'): number {
  return Date.parse(`${date}T${time}:00+09:00`);
}

function timeSlot(start: string, end: string, date?: string) {
  return { startsAt: seoulTime(start, date), endsAt: seoulTime(end, date) };
}

function confirmedBooking(startsAt: number, endsAt: number) {
  return {
    bookingId: 'booking-a',
    driverId: 'driver-a',
    charger,
    startsAt,
    endsAt,
    status: 'confirmed' as const,
  };
}

describe('같은 충전기의 확정 예약과 시간 겹침', () => {
  it('S1.1 앞 예약이 끝나는 11:30에 다음 예약을 시작할 수 있다', () => {
    const existing = confirmedBooking(seoulTime('11:00'), seoulTime('11:30'));

    const available = isBookingTimeAvailable({
      request: { driverId: 'driver-b', charger, ...timeSlot('11:30', '12:00') },
      confirmedBookings: [existing],
      now,
    });

    expect(available).toBe(true);
  });

  it.each([
    ['S1.2 뒤쪽 일부가 겹치는 시간', '11:30', '12:30', false],
    ['앞쪽 일부가 겹치는 시간', '10:30', '11:30', false],
    ['기존과 완전히 같은 시간', '11:00', '12:00', false],
    ['기존 예약에 포함되는 시간', '11:00', '11:30', false],
    ['기존 예약을 포함하는 시간', '10:30', '12:00', false],
    ['새 예약의 종료가 기존 예약의 시작과 같은 시간', '10:30', '11:00', true],
  ] as const)('%s', (_label, start, end, expected) => {
    const existing = confirmedBooking(seoulTime('11:00'), seoulTime('12:00'));

    expect(isBookingTimeAvailable({
      request: { driverId: 'driver-b', charger, ...timeSlot(start, end) },
      confirmedBookings: [existing],
      now,
    })).toBe(expected);
  });

  it.each([
    ['S1.3 같은 충전소의 다른 충전기', { ...charger, chargerId: '02' }],
    ['충전기 ID가 같지만 충전소가 다른 충전기', { ...charger, stationId: 'ME000002' }],
    ['충전소 ID와 충전기 ID가 같지만 운영사가 다른 충전기', { ...charger, operatorId: 'CV' }],
  ] as const)('%s에는 같은 시간대를 예약할 수 있다', (_label, otherCharger) => {
    const existing = confirmedBooking(seoulTime('11:00'), seoulTime('12:00'));

    expect(isBookingTimeAvailable({
      request: { driverId: 'driver-b', charger: otherCharger, ...timeSlot('11:00', '12:00') },
      confirmedBookings: [existing],
      now,
    })).toBe(true);
  });

  it('앞 예약이 자정에 끝나면 다음 날 00:00에 시작할 수 있다', () => {
    const existing = confirmedBooking(seoulTime('23:30'), seoulTime('00:00', '2026-12-09'));

    expect(isBookingTimeAvailable({
      request: { driverId: 'driver-b', charger, ...timeSlot('00:00', '00:30', '2026-12-09') },
      confirmedBookings: [existing],
      now,
    })).toBe(true);
  });
});

describe('확인 기준 3.1 예약 시간 경계', () => {
  it.each([
    ['현재 시각보다 이른 시작', '2026-12-08', '09:30', '10:00', false],
    ['현재 시각과 같은 시작', '2026-12-08', '10:00', '10:30', false],
    ['30분 예약', '2026-12-08', '10:30', '11:00', true],
    ['60분 예약', '2026-12-08', '10:30', '11:30', true],
    ['90분 예약', '2026-12-08', '10:30', '12:00', true],
    ['15분에 시작하는 30분 예약', '2026-12-08', '10:15', '10:45', false],
    ['15분 길이', '2026-12-08', '10:30', '10:45', false],
    ['45분 길이', '2026-12-08', '10:30', '11:15', false],
    ['120분 길이', '2026-12-08', '10:30', '12:30', false],
    ['정확히 168시간 뒤에 시작하고 그 기한을 지나 종료되는 예약', '2026-12-15', '10:00', '11:30', true],
    ['168시간 30분 뒤의 시작', '2026-12-15', '10:30', '11:00', false],
  ] as const)('%s', (_label, date, start, end, expected) => {
    expect(isBookingTimeAvailable({
      request: { driverId: 'driver-b', charger, ...timeSlot(start, end, date) },
      confirmedBookings: [],
      now,
    })).toBe(expected);
  });
});
