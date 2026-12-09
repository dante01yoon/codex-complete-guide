import { isValidBookingWindow } from '#booking/booking-rules';
import { hasApproval, resolveWorkspaceRoot } from '#mcp/approval-path';
import { createHoldStore, DEPOSIT_WON } from '#mcp/hold-store';

const MINUTE_MS = 60_000;
const SEARCH_RADIUS_METERS = 1_000;

export type BookingToolName = 'search_chargers' | 'hold_charger' | 'request_payment_link';

export type ChargerCandidate = {
  chargerId: string;
  connector: string;
  distanceMeters: number;
};

export type StationCandidate = {
  stationId: string;
  distanceMeters: number;
};

type BookingMcpOptions = {
  now: () => number;
  workspaceRoot?: string;
  findChargers: (place: string) => readonly ChargerCandidate[] | Promise<readonly ChargerCandidate[]>;
  findNearbyStations?: (place: string) => readonly StationCandidate[] | Promise<readonly StationCandidate[]>;
  isChargerAvailable?: (chargerId: string) => boolean;
  issuePaymentLink: (request: { holdId: string; amount: number }) => string | Promise<string>;
};

type Slot = { startsAt: number; endsAt: number };

type ToolFailureCode = 'INVALID_ARGUMENTS' | 'INVALID_TIME' | 'CHARGER_UNAVAILABLE' |
  'SLOT_UNAVAILABLE' | 'HOLD_NOT_FOUND' | 'HOLD_EXPIRED' | 'APPROVAL_REQUIRED' |
  'PAYMENT_LINK_FAILED' | 'UNKNOWN_TOOL';

type ToolResult =
  | { ok: false; code: ToolFailureCode }
  | { ok: true; chargers: ChargerCandidate[]; stations?: StationCandidate[] }
  | { ok: true; holdId: string; startsAt: string; endsAt: string; expiresAt: string }
  | { ok: true; paymentUrl: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function slotFromArgs(args: Record<string, unknown>): Slot | undefined {
  const { startsAt, durationMinutes } = args;
  if (typeof startsAt !== 'string' || typeof durationMinutes !== 'number') return;

  const match = /^(\d{4}-\d\d-\d\d)T\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(Z|[+-]\d\d:\d\d)$/.exec(startsAt);
  if (!match) return;

  // Date.parse normalizes some impossible calendar dates, such as February 30.
  const calendarDate = new Date(`${match[1]}T00:00:00Z`);
  if (!Number.isFinite(calendarDate.getTime()) || !calendarDate.toISOString().startsWith(match[1])) return;

  const start = Date.parse(startsAt);
  return { startsAt: start, endsAt: start + durationMinutes * MINUTE_MS };
}

function isWithinRadius({ distanceMeters }: { distanceMeters: number }): boolean {
  return distanceMeters >= 0 && distanceMeters <= SEARCH_RADIUS_METERS;
}

function formatSeoulTime(timestamp: number): string {
  const seoulOffsetMs = 9 * 60 * MINUTE_MS;
  return new Date(timestamp + seoulOffsetMs).toISOString().replace('Z', '+09:00');
}

export function createBookingMcp({
  now,
  workspaceRoot,
  findChargers,
  findNearbyStations,
  isChargerAvailable,
  issuePaymentLink,
}: BookingMcpOptions) {
  const root = resolveWorkspaceRoot(workspaceRoot);
  const holds = createHoldStore(root);
  const paymentLinks = new Map<string, Promise<string>>();

  async function callTool(name: string, args: unknown): Promise<ToolResult> {
    if (!isRecord(args)) return { ok: false, code: 'INVALID_ARGUMENTS' };

    switch (name) {
      case 'search_chargers': {
        const { place, connector } = args;
        if (!isNonEmptyString(place) || !isNonEmptyString(connector)) {
          return { ok: false, code: 'INVALID_ARGUMENTS' };
        }

        const slot = slotFromArgs(args);
        if (!slot || !isValidBookingWindow(slot, now())) return { ok: false, code: 'INVALID_TIME' };

        const [candidates, stations] = await Promise.all([findChargers(place), findNearbyStations?.(place)]);
        const at = now();
        if (!isValidBookingWindow(slot, at)) return { ok: false, code: 'INVALID_TIME' };

        const occupied = holds.occupiedChargers(slot, at);
        const chargers = candidates.filter((candidate) => candidate.connector === connector &&
          isWithinRadius(candidate) && !occupied.has(candidate.chargerId));
        return { ok: true, chargers, ...(stations && { stations: stations.filter(isWithinRadius) }) };
      }

      case 'hold_charger': {
        const { chargerId } = args;
        if (!isNonEmptyString(chargerId)) return { ok: false, code: 'INVALID_ARGUMENTS' };

        const at = now();
        const slot = slotFromArgs(args);
        if (!slot || !isValidBookingWindow(slot, at)) return { ok: false, code: 'INVALID_TIME' };
        if (isChargerAvailable && !isChargerAvailable(chargerId)) {
          return { ok: false, code: 'CHARGER_UNAVAILABLE' };
        }
        const reservation = holds.reserve(chargerId, slot, now);
        if (reservation.code) return { ok: false, code: reservation.code };
        const { holdId, expiresAt } = reservation;
        return {
          ok: true,
          holdId,
          startsAt: formatSeoulTime(slot.startsAt),
          endsAt: formatSeoulTime(slot.endsAt),
          expiresAt: formatSeoulTime(expiresAt),
        };
      }

      case 'request_payment_link': {
        const { holdId } = args;
        if (!isNonEmptyString(holdId)) return { ok: false, code: 'INVALID_ARGUMENTS' };

        const hold = holds.get(holdId);
        if (!hold) return { ok: false, code: 'HOLD_NOT_FOUND' };
        if (now() >= hold.expiresAt) return { ok: false, code: 'HOLD_EXPIRED' };

        const approved = await hasApproval(root, holdId);
        if (now() >= hold.expiresAt) return { ok: false, code: 'HOLD_EXPIRED' };
        if (!approved) return { ok: false, code: 'APPROVAL_REQUIRED' };

        try {
          const paymentLink = paymentLinks.get(holdId) ??
            Promise.resolve(issuePaymentLink({ holdId, amount: DEPOSIT_WON }));
          paymentLinks.set(holdId, paymentLink);
          return { ok: true, paymentUrl: await paymentLink };
        } catch {
          paymentLinks.delete(holdId);
          return { ok: false, code: 'PAYMENT_LINK_FAILED' };
        }
      }

      default:
        return { ok: false, code: 'UNKNOWN_TOOL' };
    }
  }

  return { callTool };
}
