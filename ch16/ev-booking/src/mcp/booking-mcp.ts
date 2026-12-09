import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bookingSlotsOverlap, hasValidBookingTime, isSameCharger } from '../booking/booking-rules.ts';
import type { BookingSlot, ChargerKey } from '../booking/booking-rules.ts';

export type BookingMcpCharger = ChargerKey & {
  chgerType: string;
  distanceMeters: number;
  // The charger source applies the operating-hours, status, and access rules.
  reservable?: boolean;
};

export type BookingMcpOptions = {
  chargers: readonly BookingMcpCharger[];
  now: () => number;
  approvalsDir?: string;
  issuePaymentLink: (holdId: string) => Promise<string>;
  confirmedBookings?: () => readonly BookingSlot[];
};

type Hold = BookingSlot & {
  expiresAt: number;
  paymentLink?: Promise<string>;
};

const CCS1_CHARGER_TYPES = new Set(['04', '05', '06', '08', '10']);
const SEARCH_RADIUS_METERS = 1000;
const HOLD_DURATION_MS = 10 * 60 * 1000;

export const defaultApprovalsDir = fileURLToPath(new URL('../../.codex/approvals/', import.meta.url));

function isSearchMatch(charger: BookingMcpCharger): boolean {
  return charger.reservable !== false &&
    CCS1_CHARGER_TYPES.has(charger.chgerType) &&
    charger.distanceMeters >= 0 && charger.distanceMeters <= SEARCH_RADIUS_METERS;
}

async function hasApproval(approvalsDir: string, holdId: string): Promise<boolean> {
  try {
    const approval: unknown = JSON.parse(await readFile(join(approvalsDir, `${holdId}.json`), 'utf8'));
    return typeof approval === 'object' && approval !== null &&
      'holdId' in approval && approval.holdId === holdId;
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

export function createBookingMcpTools({
  chargers,
  now,
  approvalsDir = defaultApprovalsDir,
  issuePaymentLink,
  confirmedBookings = () => [],
}: BookingMcpOptions) {
  const holds = new Map<string, Hold>();

  return {
    async search_chargers(_input: Record<string, never>) {
      return { chargers: chargers.filter(isSearchMatch).map((charger) => ({ ...charger })) };
    },

    async hold_charger(slot: BookingSlot) {
      const requestedAt = now();
      if (!hasValidBookingTime(slot, requestedAt)) {
        return { code: 'INVALID_TIME' } as const;
      }

      const charger = chargers.find((candidate) => isSameCharger(slot.charger, candidate));
      if (!charger || !isSearchMatch(charger)) {
        return { code: 'CHARGER_UNAVAILABLE' } as const;
      }

      if (confirmedBookings().some((booking) => bookingSlotsOverlap(slot, booking))) {
        return { code: 'SLOT_UNAVAILABLE' } as const;
      }
      for (const hold of holds.values()) {
        if (hold.expiresAt > requestedAt && bookingSlotsOverlap(slot, hold)) {
          return { code: 'SLOT_UNAVAILABLE' } as const;
        }
      }

      const holdId = randomUUID();
      const expiresAt = requestedAt + HOLD_DURATION_MS;
      holds.set(holdId, { ...slot, charger: { ...slot.charger }, expiresAt });
      return { holdId, expiresAt };
    },

    async request_payment_link({ holdId }: { holdId: string }) {
      const hold = holds.get(holdId);
      if (!hold) return { code: 'HOLD_NOT_FOUND' } as const;
      if (now() >= hold.expiresAt) return { code: 'HOLD_EXPIRED' } as const;

      const approved = await hasApproval(approvalsDir, holdId);
      if (now() >= hold.expiresAt) return { code: 'HOLD_EXPIRED' } as const;
      if (!approved) return { code: 'APPROVAL_REQUIRED' } as const;

      const issuance = hold.paymentLink ??= issuePaymentLink(holdId);
      try {
        const paymentLink = await issuance;
        if (now() >= hold.expiresAt) return { code: 'HOLD_EXPIRED' } as const;
        return { paymentLink };
      } catch (error) {
        if (hold.paymentLink === issuance) hold.paymentLink = undefined;
        throw error;
      }
    },
  };
}
