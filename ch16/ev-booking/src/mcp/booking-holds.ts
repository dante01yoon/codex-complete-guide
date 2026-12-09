import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { isBookingTimeAvailable } from '../booking/booking-rules.ts';

type BookingSlot = Parameters<typeof isBookingTimeAvailable>[0]['request'];
const HOLD_DURATION_MS = 10 * 60 * 1000;

export function createHoldStore(path: string | URL, now: () => number) {
  const database = new DatabaseSync(path, { timeout: 5000 });
  database.exec(`
    CREATE TABLE IF NOT EXISTS active_hold (
      id TEXT PRIMARY KEY,
      operator_id TEXT NOT NULL,
      station_id TEXT NOT NULL,
      charger_id TEXT NOT NULL,
      starts_at INTEGER NOT NULL,
      ends_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      payment_url TEXT
    ) STRICT;
    CREATE INDEX IF NOT EXISTS active_hold_expiry ON active_hold (expires_at);
    CREATE INDEX IF NOT EXISTS active_hold_slot
      ON active_hold (operator_id, station_id, charger_id, starts_at);
    CREATE TABLE IF NOT EXISTS expired_hold (id TEXT PRIMARY KEY) STRICT;
  `);

  // Keep expired IDs for HOLD_EXPIRED, and remove their slots from the active index.
  const archiveExpired = database.prepare('INSERT INTO expired_hold SELECT id FROM active_hold WHERE expires_at <= ?');
  const removeExpired = database.prepare('DELETE FROM active_hold WHERE expires_at <= ?');
  const conflictingSlot = database.prepare(`
    SELECT 1 FROM active_hold
    WHERE operator_id = ? AND station_id = ? AND charger_id = ? AND starts_at < ? AND ? < ends_at
    LIMIT 1
  `);
  const insertHold = database.prepare(`
    INSERT INTO active_hold (id, operator_id, station_id, charger_id, starts_at, ends_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const findHold = database.prepare(`
    SELECT expires_at AS expiresAt, payment_url AS paymentUrl FROM active_hold WHERE id = ?
    UNION ALL
    SELECT NULL, NULL FROM expired_hold WHERE id = ?
  `);
  const storePaymentLink = database.prepare(`
    UPDATE active_hold SET payment_url = COALESCE(payment_url, ?) WHERE id = ?
    RETURNING payment_url AS paymentUrl
  `);

  function reserveSlot(request: BookingSlot) {
    const heldAt = now();
    if (!isBookingTimeAvailable({ request, confirmedBookings: [], now: heldAt })) {
      return { ok: false, code: 'INVALID_TIME' } as const;
    }

    archiveExpired.run(heldAt);
    removeExpired.run(heldAt);
    const { operatorId, stationId, chargerId } = request.charger;
    if (conflictingSlot.get(operatorId, stationId, chargerId, request.endsAt, request.startsAt)) {
      return { ok: false, code: 'SLOT_UNAVAILABLE' } as const;
    }

    const holdId = randomUUID();
    const expiresAt = heldAt + HOLD_DURATION_MS;
    insertHold.run(holdId, operatorId, stationId, chargerId, request.startsAt, request.endsAt, expiresAt);
    return { ok: true, holdId, expiresAt } as const;
  }

  return {
    reserve(request: BookingSlot) {
      // Acquire the writer lock before checking time and availability across MCP processes.
      database.exec('BEGIN IMMEDIATE');
      try {
        const result = reserveSlot(request);
        database.exec('COMMIT');
        return result;
      } catch (error) {
        if (database.isTransaction) database.exec('ROLLBACK');
        throw error;
      }
    },
    find(holdId: string) {
      const row = findHold.get(holdId, holdId);
      if (!row) return undefined;
      return { expiresAt: row.expiresAt as number | null, paymentUrl: row.paymentUrl as string | null };
    },
    savePaymentLink(holdId: string, paymentUrl: string) {
      return storePaymentLink.get(paymentUrl, holdId)?.paymentUrl as string | undefined;
    },
  };
}
