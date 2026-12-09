import { calculateDriverCancellationRefund, isRegularCheckInTime } from './booking-rules.js';
import { cancelNoShow, getCheckInDeadline } from './no-show.js';

type Slot = Readonly<{ chargerId: string; startsAt: number; endsAt: number }>;
type Offer = Readonly<{ driverId: string; expiresAt: number }>;
type PaymentAttempt = { driverId: string; paymentKey: string };
type SuccessionBooking = Readonly<Slot & {
  kind: 'succession';
  driverId: string;
  confirmedAt: number;
  deposit: number;
}>;
type ConfirmedBooking = SuccessionBooking & { readonly status: 'confirmed' };
type CheckedInBooking = SuccessionBooking & {
  readonly status: 'checked_in';
  readonly checkedInAt: number;
};
type ApprovalResult = Readonly<
  | { status: 'confirmed'; booking: ConfirmedBooking }
  | { status: 'refunded'; refundAmount: number }
  | { status: 'rejected' }
>;
type RecordedApproval = { slot: Slot; driverId: string; result: ApprovalResult };

const DEPOSIT = 3000;
const OFFER_DURATION_MS = 10 * 60 * 1000;
const MIN_REMAINING_MS = 30 * 60 * 1000;
// Slot services in the same simulation share its clock and payment history.
const approvalsByClock = new WeakMap<() => number, Map<string, RecordedApproval>>();

export function registerWaitlist({ slot, waitlist, request }: {
  slot: Slot;
  waitlist: readonly string[];
  request: Slot & { driverId: string };
}): { waitlist: string[]; paymentAmount: 0 } | null {
  if (request.chargerId !== slot.chargerId || request.startsAt !== slot.startsAt ||
    request.endsAt !== slot.endsAt) {
    return null;
  }

  return { waitlist: [...waitlist, request.driverId], paymentAmount: 0 };
}

export function isSuccessionCheckInTime({ startsAt, confirmedAt, now }: {
  startsAt: number;
  confirmedAt: number;
  now: number;
}): boolean {
  if (confirmedAt < startsAt) {
    return isRegularCheckInTime({ startsAt, now });
  }

  return now >= confirmedAt && now < getCheckInDeadline(startsAt, confirmedAt);
}

export function createSuccessionService({ slot, waitlist, now, hasActiveBooking }: {
  slot: Slot;
  waitlist: readonly string[];
  now: () => number;
  hasActiveBooking: (driverId: string) => boolean;
}) {
  const originalSlot = { ...slot };
  const queue = [...waitlist];
  const approvals = approvalsByClock.get(now) ?? new Map<string, RecordedApproval>();
  approvalsByClock.set(now, approvals);
  let offer: Offer | undefined;
  let booking: ConfirmedBooking | CheckedInBooking | undefined;

  return {
    advanceWaitlist(): Offer | null {
      const currentTime = now();
      if (booking) {
        if (!cancelNoShow({ booking, now: currentTime })) {
          return null;
        }
        booking = undefined;
      }

      if (originalSlot.endsAt - currentTime < MIN_REMAINING_MS) {
        offer = undefined;
        return null;
      }
      if (offer && currentTime < offer.expiresAt && !hasActiveBooking(offer.driverId)) {
        return offer;
      }

      offer = undefined;
      for (let driverId = queue.shift(); driverId !== undefined; driverId = queue.shift()) {
        if (!hasActiveBooking(driverId)) {
          offer = { driverId, expiresAt: currentTime + OFFER_DURATION_MS };
          return offer;
        }
      }
      return null;
    },

    recordPaymentFailure(_attempt: PaymentAttempt): void {
      // A failed attempt leaves the current priority and its deadline in place.
    },

    approvePayment({ driverId, paymentKey, amount }: PaymentAttempt & { amount: number }): ApprovalResult {
      if (amount !== DEPOSIT || !paymentKey) {
        return { status: 'rejected' };
      }
      const previous = approvals.get(paymentKey);
      if (previous) {
        return previous.slot === originalSlot && previous.driverId === driverId
          ? previous.result
          : { status: 'rejected' };
      }

      const approvedAt = now();
      let result: ApprovalResult;
      if (offer?.driverId === driverId && approvedAt < offer.expiresAt &&
        originalSlot.endsAt - approvedAt >= MIN_REMAINING_MS && !hasActiveBooking(driverId)) {
        booking = {
          ...originalSlot,
          kind: 'succession',
          status: 'confirmed',
          driverId,
          confirmedAt: approvedAt,
          deposit: amount,
        };
        offer = undefined;
        result = { status: 'confirmed', booking };
      } else {
        result = { status: 'refunded', refundAmount: amount };
      }
      approvals.set(paymentKey, { slot: originalSlot, driverId, result });
      return result;
    },

    checkInBooking({ driverId }: { driverId: string }): CheckedInBooking | null {
      if (booking?.driverId !== driverId || booking.status !== 'confirmed') {
        return null;
      }

      const checkedInAt = now();
      if (cancelNoShow({ booking, now: checkedInAt })) {
        booking = undefined;
        return null;
      }
      if (!isSuccessionCheckInTime({ ...booking, now: checkedInAt })) {
        return null;
      }

      booking = { ...booking, status: 'checked_in', checkedInAt };
      return booking;
    },

    cancelBooking({ driverId }: { driverId: string }) {
      if (booking?.driverId !== driverId) {
        return { status: 'rejected' } as const;
      }

      const cancelledAt = now();
      const { startsAt } = booking;
      const noShow = cancelNoShow({ booking, now: cancelledAt });
      booking = undefined;
      if (noShow) {
        return { status: 'no_show', refundAmount: noShow.refundAmount } as const;
      }

      return {
        status: 'cancelled',
        refundAmount: calculateDriverCancellationRefund({ startsAt, now: cancelledAt }),
      } as const;
    },
  };
}
