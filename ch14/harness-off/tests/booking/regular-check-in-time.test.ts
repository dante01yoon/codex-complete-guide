import { describe, expect, it } from 'vitest';
import { isRegularCheckInTime } from '../../src/booking/booking-rules.js';

function seoulTime(time: string): number {
  return Date.parse(`2026-12-08T${time}+09:00`);
}

describe('확인 기준 5.1 일반 예약 체크인 가능 시각', () => {
  const startsAt = seoulTime('12:00:00');

  it.each([
    ['11:49:59', false],
    ['11:50:00', true],
    ['12:14:59', true],
    ['12:15:00', false],
  ] as const)('12:00 시작 예약의 %s KST 체크인 가능 여부는 %s다', (time, expected) => {
    expect(isRegularCheckInTime({ startsAt, now: seoulTime(time) })).toBe(expected);
  });
});
