import { resolve } from 'node:path';
import { z } from 'zod';
import {
  BOOKING_DEPOSIT,
  isBookingTimeValid,
  isSameCharger,
  type ChargerKey,
} from '../booking/booking-rules.ts';
import { DEFAULT_APPROVALS_DIR, hasApproval } from './approvals.ts';
import { openHoldStore } from './hold-store.ts';

export type Charger = {
  charger: ChargerKey;
  distanceMetersFromGangnamStation: number;
  connectors: readonly string[];
  stationName?: string;
  address?: string;
  statusCode?: string;
  statusUpdatedAt?: string | null;
  reservationEligible?: boolean;
};

export type BookingMcpOptions = {
  chargers: readonly Charger[];
  now: () => number;
  approvalsDir?: string;
  holdStore?: ReturnType<typeof openHoldStore>;
  createPaymentLink: (holdId: string, amount: number) => Promise<string>;
};

type Rejected = {
  ok: false;
  code: 'INVALID_TIME' | 'CHARGER_UNAVAILABLE' | 'SLOT_UNAVAILABLE' |
    'HOLD_NOT_FOUND' | 'HOLD_EXPIRED' | 'APPROVAL_REQUIRED' | 'PAYMENT_LINK_FAILED';
};

type ToolInputs = {
  search_chargers: Record<string, never>;
  hold_charger: { charger: ChargerKey; startsAt: string; endsAt: string };
  request_payment_link: { holdId: string; approved?: boolean };
};

type ToolResults = {
  search_chargers: { chargers: readonly Charger[] };
  hold_charger: { ok: true; holdId: string; expiresAt: number } | Rejected;
  request_payment_link: { ok: true; paymentUrl: string } | Rejected;
};

const GANGNAM_RADIUS_METERS = 1000;
const isoInstant = z.iso.datetime({ offset: true });
const httpUrl = z.httpUrl();

function parseSlotTime(value: string): number {
  // Both slot endpoints must fall on exact half-hours. Date.parse truncates
  // sub-millisecond precision, so reject any nonzero fractional part first.
  if (!isoInstant.safeParse(value).success || /\.\d*[1-9]/.test(value)) {
    return NaN;
  }

  return Date.parse(value);
}

export function createBookingMcp({
  chargers,
  now,
  approvalsDir = DEFAULT_APPROVALS_DIR,
  holdStore = openHoldStore(resolve(approvalsDir, '../mcp-holds.sqlite')),
  createPaymentLink,
}: BookingMcpOptions) {
  const paymentLinks = new Map<string, Promise<string>>();
  const nearbyChargers = chargers.filter(({ distanceMetersFromGangnamStation, connectors }) =>
    distanceMetersFromGangnamStation >= 0 &&
    distanceMetersFromGangnamStation <= GANGNAM_RADIUS_METERS &&
    connectors.includes('CCS1')
  );

  const tools: { [Name in keyof ToolInputs]: (input: ToolInputs[Name]) => Promise<ToolResults[Name]> } = {
    async search_chargers() {
      return { chargers: structuredClone(nearbyChargers) };
    },

    async hold_charger({ charger, startsAt, endsAt }) {
      const currentTime = now();
      const slot = { charger, startsAt: parseSlotTime(startsAt), endsAt: parseSlotTime(endsAt) };
      if (!isBookingTimeValid({ ...slot, now: currentTime })) {
        return { ok: false, code: 'INVALID_TIME' };
      }

      const match = nearbyChargers.find((entry) => isSameCharger(entry.charger, charger));
      if (!match || match.reservationEligible === false) {
        return { ok: false, code: 'CHARGER_UNAVAILABLE' };
      }

      const hold = holdStore.tryHold({ ...slot, charger: match.charger }, match.stationName ?? charger.stationId, currentTime);
      return hold ? { ok: true, ...hold } : { ok: false, code: 'SLOT_UNAVAILABLE' };
    },

    async request_payment_link({ holdId }) {
      const hold = holdStore.getHold(holdId);
      if (!hold) {
        return { ok: false, code: 'HOLD_NOT_FOUND' };
      }
      if (now() >= hold.expiresAt) {
        return { ok: false, code: 'HOLD_EXPIRED' };
      }

      const approved = await hasApproval(approvalsDir, holdId);
      if (now() >= hold.expiresAt) {
        return { ok: false, code: 'HOLD_EXPIRED' };
      }
      if (!approved) {
        return { ok: false, code: 'APPROVAL_REQUIRED' };
      }

      let issuance = paymentLinks.get(holdId);
      try {
        // Concurrent requests share the same issuance and retries reuse its result.
        issuance ??= createPaymentLink(holdId, BOOKING_DEPOSIT)
          .then((paymentUrl) => httpUrl.parse(paymentUrl));
        paymentLinks.set(holdId, issuance);
        const paymentUrl = await issuance;
        if (now() >= hold.expiresAt) {
          return { ok: false, code: 'HOLD_EXPIRED' };
        }
        return { ok: true, paymentUrl };
      } catch {
        if (paymentLinks.get(holdId) === issuance) {
          paymentLinks.delete(holdId);
        }
        return { ok: false, code: now() >= hold.expiresAt ? 'HOLD_EXPIRED' : 'PAYMENT_LINK_FAILED' };
      }
    },
  };

  return {
    listTools() {
      return Object.keys(tools).map((name) => ({ name }));
    },
    callTool<Name extends keyof ToolInputs>(name: Name, input: ToolInputs[Name]) {
      return tools[name](input);
    },
  };
}
