import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isValidBookingWindow } from '#booking/booking-rules';
import { resolveWorkspaceRoot } from '#mcp/approval-path';

export const HOLD_DURATION_MS = 10 * 60_000;
export const DEPOSIT_WON = 3_000;

type Slot = { startsAt: number; endsAt: number };
type Hold = Slot & {
  holdId: string;
  chargerId: string;
  heldAt: number;
  expiresAt: number;
  session: string | null;
  paymentKey: string | null;
};

const columns = 'holdId, chargerId, startsAt, endsAt, heldAt, expiresAt, session, paymentKey';
const overlap = `chargerId = ? AND startsAt < ? AND endsAt > ?
  AND (expiresAt > ? OR paymentKey IS NOT NULL)`;

export function createHoldStore(workspaceRoot?: string) {
  const directory = join(resolveWorkspaceRoot(workspaceRoot), 'artifacts', 'booking');

  function useDatabase<T>(action: (db: DatabaseSync) => T): T {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(join(directory, 'holds.sqlite'), { timeout: 5_000 });
    try {
      db.exec(`CREATE TABLE IF NOT EXISTS holds (
        holdId TEXT PRIMARY KEY,
        chargerId TEXT NOT NULL,
        startsAt INTEGER NOT NULL,
        endsAt INTEGER NOT NULL,
        heldAt INTEGER NOT NULL,
        expiresAt INTEGER NOT NULL,
        session TEXT,
        paymentKey TEXT UNIQUE
      );
      CREATE INDEX IF NOT EXISTS holds_by_charger ON holds(chargerId, startsAt);`);
      return action(db);
    } finally {
      db.close();
    }
  }

  return {
    get(holdId: string) {
      return useDatabase(db => db.prepare(`SELECT ${columns} FROM holds WHERE holdId = ?`)
        .get(holdId) as Hold | undefined);
    },

    occupiedChargers(slot: Slot, at: number) {
      return useDatabase(db => new Set(db.prepare(`SELECT DISTINCT chargerId FROM holds
        WHERE startsAt < ? AND endsAt > ? AND (expiresAt > ? OR paymentKey IS NOT NULL)`)
        .all(slot.endsAt, slot.startsAt, at).map(row => row.chargerId as string)));
    },

    reserve(chargerId: string, slot: Slot, now: () => number) {
      return useDatabase(db => {
        // Acquire the write lock before sampling the clock or checking for overlap.
        db.exec('BEGIN IMMEDIATE');
        const heldAt = now();
        if (!isValidBookingWindow(slot, heldAt)) return { code: 'INVALID_TIME' } as const;

        const holdId = randomUUID();
        const expiresAt = heldAt + HOLD_DURATION_MS;
        const result = db.prepare(`INSERT INTO holds (holdId, chargerId, startsAt, endsAt, heldAt, expiresAt)
          SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM holds WHERE ${overlap})`)
          .run(holdId, chargerId, slot.startsAt, slot.endsAt, heldAt, expiresAt,
            chargerId, slot.endsAt, slot.startsAt, heldAt);
        db.exec('COMMIT');
        if (!result.changes) return { code: 'SLOT_UNAVAILABLE' } as const;
        return { holdId, expiresAt };
      });
    },

    openCheckout(holdId: string, now: () => number) {
      return useDatabase(db => {
        db.exec('BEGIN IMMEDIATE');
        const hold = db.prepare(`UPDATE holds SET session = COALESCE(session, ?)
          WHERE holdId = ? AND expiresAt > ? AND paymentKey IS NULL RETURNING ${columns}`)
          .get(randomUUID(), holdId, now()) as Hold | undefined;
        db.exec('COMMIT');
        return hold;
      });
    },

    confirm(holdId: string, paymentKey: string, now: () => number) {
      return useDatabase(db => {
        db.exec('BEGIN IMMEDIATE');
        const at = now();
        const result = db.prepare(`UPDATE holds AS target SET paymentKey = ?
          WHERE holdId = ? AND (paymentKey = ? OR (
            paymentKey IS NULL AND expiresAt > ? AND startsAt > ? AND NOT EXISTS (
              SELECT 1 FROM holds AS other WHERE other.holdId <> target.holdId
                AND other.chargerId = target.chargerId
                AND other.startsAt < target.endsAt AND other.endsAt > target.startsAt
                AND (other.expiresAt > ? OR other.paymentKey IS NOT NULL)
            )
          ))`).run(paymentKey, holdId, paymentKey, at, at, at);
        db.exec('COMMIT');
        if (!result.changes) throw new Error('점유를 확정할 수 없습니다.');
      });
    },
  };
}
