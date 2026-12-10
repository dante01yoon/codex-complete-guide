import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { isBookingTimeAvailable } from '#src/booking/booking-rules';
import { createHoldStore } from '#src/mcp/hold-store';
import type { Hold } from '#src/mcp/hold-store';

export type Charger = {
  chargerId: string;
  stationName: string;
  connector: string;
  distanceMeters: number;
  address?: string;
  statusCode?: string;
  statusUpdatedAt?: string | null;
  reservationEligible?: boolean;
};

type HoldRequest = {
  chargerId: string;
  startsAt: string;
  durationMinutes: number;
};

type CheckoutRequest = HoldRequest & { holdId: string; amount: number };

type Dependencies = {
  listChargers: () => Promise<readonly Charger[]>;
  now: () => number;
  approvalsDir: string;
  createCheckoutLink: (request: CheckoutRequest) => Promise<string>;
  holds?: Pick<ReturnType<typeof createHoldStore>, 'add' | 'find'>;
};

export const DEPOSIT_WON = 3000;
const MINUTE_MS = 60_000;
export const HOLD_TIME_MS = 10 * MINUTE_MS;
const KST_OFFSET_MS = 9 * 60 * MINUTE_MS;

function formatKst(time: number) {
  return new Date(time + KST_OFFSET_MS).toISOString().replace(/\.000Z$|Z$/, '+09:00');
}

function parseBookingTime(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    return Number.NaN;
  }
  const calendarDay = value.slice(0, 10);
  const midnight = new Date(`${calendarDay}T00:00:00Z`);
  if (!Number.isFinite(midnight.getTime()) || !midnight.toISOString().startsWith(calendarDay)) return Number.NaN;
  return Date.parse(value);
}

async function hasApproval(approvalsDir: string, holdId: string) {
  try {
    const file = await open(join(approvalsDir, `${holdId}.json`), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > 4096) return false;
      const approval: unknown = JSON.parse(await file.readFile('utf8'));
      return typeof approval === 'object' && approval !== null && 'holdId' in approval && approval.holdId === holdId;
    } finally {
      await file.close();
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ELOOP' || error instanceof SyntaxError) return false;
    throw error;
  }
}

export async function checkoutApprovalState(hold: Hold, approvalsDir: string, now = Date.now) {
  if (now() >= hold.expiresAtMs) return 'expired';
  const approved = await hasApproval(approvalsDir, hold.holdId);
  if (now() >= hold.expiresAtMs) return 'expired';
  return approved ? 'approved' : 'approval_required';
}

export function createBookingTools({
  listChargers, now, approvalsDir, createCheckoutLink, holds = createHoldStore(':memory:'),
}: Dependencies) {
  async function searchChargers() {
    const chargers = await listChargers();
    return chargers.filter(({ connector, distanceMeters }) =>
      connector === 'DC콤보' && distanceMeters >= 0 && distanceMeters <= 1000);
  }

  async function holdCharger({ chargerId, startsAt, durationMinutes }: HoldRequest) {
    const charger = (await searchChargers()).find((candidate) => chargerId === candidate.chargerId);
    if (!charger || charger.reservationEligible === false) return { status: 'rejected' } as const;

    const startsAtMs = parseBookingTime(startsAt);
    const endsAtMs = startsAtMs + durationMinutes * MINUTE_MS;
    const requestedAt = now();
    if (!isBookingTimeAvailable({
      request: {
        driverId: 'demo-driver',
        charger: { operatorId: 'demo', stationId: charger.stationName, chargerId },
        startsAt: startsAtMs,
        endsAt: endsAtMs,
      },
      confirmedBookings: [],
      now: requestedAt,
    })) {
      return { status: 'rejected' } as const;
    }

    const reservation = { holdId: randomUUID(), chargerId, startsAt: formatKst(startsAtMs), durationMinutes };
    const hold = { ...reservation, expiresAtMs: requestedAt + HOLD_TIME_MS };
    if (!holds.add(hold, startsAtMs, endsAtMs, requestedAt)) return { status: 'rejected' } as const;
    return { status: 'held', ...reservation, expiresAt: formatKst(hold.expiresAtMs) } as const;
  }

  async function requestPaymentLink({ holdId }: { holdId: string }) {
    const hold = holds.find(holdId);
    if (!hold) return { status: 'expired' } as const;
    const charger = (await searchChargers()).find((candidate) => candidate.chargerId === hold.chargerId);
    if (!charger || charger.reservationEligible === false) return { status: 'expired' } as const;
    const approval = await checkoutApprovalState(hold, approvalsDir, now);
    if (approval === 'expired') return { status: 'expired' } as const;

    const checkoutRequest = {
      holdId: hold.holdId, chargerId: hold.chargerId, startsAt: hold.startsAt,
      durationMinutes: hold.durationMinutes, amount: DEPOSIT_WON,
    };
    if (approval === 'approval_required') {
      return {
        status: 'approval_required',
        summary: { ...checkoutRequest, expiresAt: formatKst(hold.expiresAtMs) },
        approvalCommand: `npm run approve -- ${hold.holdId}`,
      } as const;
    }

    const checkoutUrl = await createCheckoutLink(checkoutRequest);
    if (now() >= hold.expiresAtMs) return { status: 'expired' } as const;
    return { status: 'link_created', checkoutUrl } as const;
  }

  return { searchChargers, holdCharger, requestPaymentLink };
}
