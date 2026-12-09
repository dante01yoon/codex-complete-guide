import { describe, expect, it } from 'vitest';
import { cancelNoShow } from '../../src/booking/no-show.js';

function seoulTime(time: string): number {
  return Date.parse(`2026-12-08T${time}+09:00`);
}

const booking = {
  id: 'booking-a',
  kind: 'regular',
  status: 'confirmed',
  startsAt: seoulTime('12:00:00'),
  endsAt: seoulTime('13:00:00'),
  deposit: 3000,
} as const;

describe('T08 확인 기준 5.1 및 8.2 일반 예약 노쇼 자동 취소', () => {
  it('12:14:59에는 유지하고 정확히 12:15:00에 환불 없이 한 번만 취소한다', () => {
    expect(cancelNoShow({ booking, now: seoulTime('12:14:59') })).toBeNull();

    const cancellation = cancelNoShow({ booking, now: seoulTime('12:15:00') });
    expect(cancellation).toEqual({
      booking: { ...booking, status: 'no_show' },
      refundAmount: 0,
    });
    if (cancellation === null) throw new Error('노쇼 취소 결과가 필요하다');

    expect(cancelNoShow({
      booking: cancellation.booking,
      now: seoulTime('12:15:01'),
    })).toBeNull();
  });

  it('시계가 12:15:00을 건너뛰어도 다음 처리에서 미체크인 예약을 취소한다', () => {
    expect(cancelNoShow({ booking, now: seoulTime('12:15:01') })).toEqual({
      booking: { ...booking, status: 'no_show' },
      refundAmount: 0,
    });
  });

  it('12:14:59에 체크인한 예약은 12:15:00에도 노쇼 처리하지 않는다', () => {
    const checkedInBooking = {
      ...booking,
      status: 'checked_in',
      checkedInAt: seoulTime('12:14:59'),
    } as const;

    expect(cancelNoShow({ booking: checkedInBooking, now: seoulTime('12:15:00') })).toBeNull();
  });
});

describe('T10 확인 기준 6.4 승계 예약 노쇼 자동 취소', () => {
  it.each([
    ['10:05:00', '10:20:00', '12:15:00'],
    ['10:05:00', '12:14:59', '12:15:00'],
    ['12:20:00', '12:34:59', '12:35:00'],
  ])('%s 확정 승계 예약은 %s에 유지하고 %s에 노쇼 취소한다', (
    confirmedAt, beforeDeadline, deadline,
  ) => {
    const succession = {
      ...booking,
      kind: 'succession',
      confirmedAt: seoulTime(confirmedAt),
    } as const;

    expect(cancelNoShow({ booking: succession, now: seoulTime(beforeDeadline) })).toBeNull();
    expect(cancelNoShow({ booking: succession, now: seoulTime(deadline) })).toEqual({
      booking: { ...succession, status: 'no_show' },
      refundAmount: 0,
    });
  });
});
