import { describe, expect, it } from 'vitest';
import { createSuccessionService, isSuccessionCheckInTime } from '../../src/booking/succession.js';

function seoulTime(time: string): number {
  return Date.parse(`2026-12-08T${time}+09:00`);
}

const slot = {
  chargerId: 'charger-x',
  startsAt: seoulTime('12:00:00'),
  endsAt: seoulTime('13:00:00'),
};

function setup(releasedAt = '10:00:00', activeDriverIds: string[] = [], endsAt = '13:00:00') {
  let now = seoulTime(releasedAt);
  const releasedSlot = { ...slot, endsAt: seoulTime(endsAt) };
  const service = createSuccessionService({
    slot: releasedSlot,
    waitlist: ['driver-b', 'driver-c'],
    now: () => now,
    hasActiveBooking: (driverId: string) => activeDriverIds.includes(driverId),
  });

  return {
    ...service,
    at(time: string) {
      now = seoulTime(time);
    },
  };
}

const bPayment = { driverId: 'driver-b', paymentKey: 'payment-b', amount: 3000 };

describe('T10 확인 기준 6.2 우선권 순서와 10분 결제 기한', () => {
  it('B에게 먼저 우선권을 주고 만료 1초 전 결제를 확정한다', () => {
    const service = setup();
    expect(service.advanceWaitlist()).toMatchObject({
      driverId: 'driver-b', expiresAt: seoulTime('10:10:00'),
    });

    service.at('10:09:59');
    expect(service.advanceWaitlist()).toMatchObject({
      driverId: 'driver-b', expiresAt: seoulTime('10:10:00'),
    });
    expect(service.approvePayment(bPayment)).toMatchObject({
      status: 'confirmed', booking: { ...slot, driverId: 'driver-b' },
    });
    service.at('10:10:00');
    expect(service.advanceWaitlist()).toBeNull();
  });

  it.each(['10:10:00', '10:10:01'])('%s의 B 승인은 전액 환불하고 C의 우선권을 유지한다', (approvedAt) => {
    const service = setup();
    service.advanceWaitlist();

    service.at('10:10:00');
    const cOffer = { driverId: 'driver-c', expiresAt: seoulTime('10:20:00') };
    expect(service.advanceWaitlist()).toMatchObject(cOffer);

    service.at(approvedAt);
    expect(service.approvePayment(bPayment)).toMatchObject({ status: 'refunded', refundAmount: 3000 });
    expect(service.advanceWaitlist()).toMatchObject(cOffer);
  });

  it('만료 시각에 우선권 갱신보다 결제 승인 처리가 먼저 실행돼도 B를 확정하지 않는다', () => {
    const service = setup();
    service.advanceWaitlist();

    service.at('10:10:00');
    expect(service.approvePayment(bPayment)).toMatchObject({ status: 'refunded', refundAmount: 3000 });
    expect(service.advanceWaitlist()).toMatchObject({
      driverId: 'driver-c', expiresAt: seoulTime('10:20:00'),
    });
  });

  it('유효한 예약 1건이 있는 B를 건너뛰고 같은 시각에 C에게 우선권을 준다', () => {
    const service = setup('10:00:00', ['driver-b']);

    expect(service.advanceWaitlist()).toMatchObject({
      driverId: 'driver-c', expiresAt: seoulTime('10:10:00'),
    });
  });

  it('결제가 실패한 뒤 기존 기한 안에 재결제하면 확정한다', () => {
    const service = setup();
    service.advanceWaitlist();

    service.at('10:05:00');
    service.recordPaymentFailure({ driverId: 'driver-b', paymentKey: 'failed-payment-b' });
    expect(service.advanceWaitlist()).toMatchObject({
      driverId: 'driver-b', expiresAt: seoulTime('10:10:00'),
    });

    service.at('10:09:59');
    expect(service.approvePayment(bPayment)).toMatchObject({
      status: 'confirmed', booking: { ...slot, driverId: 'driver-b' },
    });
  });
});

describe('T10 확인 기준 6.3 원래 종료까지 남은 30분', () => {
  it('12:30에 끝나는 예약이 12:15에 비면 승계 우선권을 주지 않는다', () => {
    expect(setup('12:15:00', [], '12:30:00').advanceWaitlist()).toBeNull();
  });

  it.each([
    ['12:29:59', '12:39:59'],
    ['12:30:00', '12:40:00'],
    ['12:30:01', null],
  ])('%s에 빈 예약의 우선권 만료 시각은 %s다', (releasedAt, expiresAt) => {
    const offer = setup(releasedAt).advanceWaitlist();
    if (expiresAt === null) {
      expect(offer).toBeNull();
    } else {
      expect(offer).toMatchObject({ driverId: 'driver-b', expiresAt: seoulTime(expiresAt) });
    }
  });

  it.each([
    ['12:20:00', '12:30:00', '12:40:00'],
    ['12:20:01', '12:30:01', null],
  ])('%s에 부여한 B의 우선권이 %s에 만료되면 C의 기한은 %s다', (releasedAt, expiredAt, nextExpiresAt) => {
    const service = setup(releasedAt);
    expect(service.advanceWaitlist()).toMatchObject({
      driverId: 'driver-b', expiresAt: seoulTime(expiredAt),
    });

    service.at(expiredAt);
    const offer = service.advanceWaitlist();
    if (nextExpiresAt === null) {
      expect(offer).toBeNull();
    } else {
      expect(offer).toMatchObject({ driverId: 'driver-c', expiresAt: seoulTime(nextExpiresAt) });
    }
  });

  it.each([
    ['12:29:59', { status: 'confirmed', booking: { ...slot, driverId: 'driver-b' } }],
    ['12:30:00', { status: 'confirmed', booking: { ...slot, driverId: 'driver-b' } }],
    ['12:30:01', { status: 'refunded', refundAmount: 3000 }],
  ])('12:25에 우선권을 얻어도 %s 승인 시점에 잔여 시간을 다시 확인한다', (approvedAt, expected) => {
    const service = setup('12:25:00');
    expect(service.advanceWaitlist()).toMatchObject({
      driverId: 'driver-b', expiresAt: seoulTime('12:35:00'),
    });

    service.at(approvedAt);
    expect(service.approvePayment(bPayment)).toMatchObject(expected);
  });
});

describe('T10 확인 기준 6.4 및 4 승계 예약 체크인과 운전자 취소', () => {
  it.each([
    ['10:05:00', '10:20:00', false],
    ['10:05:00', '11:49:59', false],
    ['10:05:00', '11:50:00', true],
    ['10:05:00', '12:14:59', true],
    ['10:05:00', '12:15:00', false],
    ['12:20:00', '12:20:00', true],
    ['12:20:00', '12:34:59', true],
    ['12:20:00', '12:35:00', false],
  ])('%s에 확정된 승계 예약의 %s 체크인 가능 여부는 %s다', (confirmedAt, now, expected) => {
    expect(isSuccessionCheckInTime({
      startsAt: slot.startsAt,
      confirmedAt: seoulTime(confirmedAt),
      now: seoulTime(now),
    })).toBe(expected);
  });

  it.each([
    ['09:59:59', 3000],
    ['10:00:00', 3000],
    ['10:00:01', 1500],
    ['11:30:00', 1500],
    ['11:30:01', 0],
  ])('09:30에 확정한 승계 예약을 %s에 취소하면 원래 시작 기준으로 %i원을 환불한다', (cancelledAt, refundAmount) => {
    const service = setup('09:25:00');
    service.advanceWaitlist();
    service.at('09:30:00');
    expect(service.approvePayment(bPayment)).toMatchObject({ status: 'confirmed' });

    service.at(cancelledAt);
    expect(service.cancelBooking({ driverId: 'driver-b' })).toMatchObject({
      status: 'cancelled', refundAmount,
    });
  });
});
