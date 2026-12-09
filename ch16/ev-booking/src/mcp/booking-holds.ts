import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { isBookingTimeAvailable } from '../booking/booking-rules.ts';

type BookingSlot = Parameters<typeof isBookingTimeAvailable>[0]['request'];
type CheckoutDetails = { station: string; reservationTime: string };
type SettledStatus = 'confirmed' | 'refunded' | 'refund_review_required';
type CheckoutRow = {
  orderId: string;
  session: string;
  heldAt: number;
  station: string;
  chargerId: string;
  reservationTime: string;
  status: SettledStatus | 'held' | 'pending';
  paymentKey: string | null;
};
export const HOLD_DURATION_MS = 10 * 60 * 1000;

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
    CREATE TABLE IF NOT EXISTS mcp_checkout (
      order_id TEXT PRIMARY KEY,
      browser_session TEXT NOT NULL,
      operator_id TEXT NOT NULL,
      station_id TEXT NOT NULL,
      charger_id TEXT NOT NULL,
      starts_at INTEGER NOT NULL,
      ends_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      station_name TEXT NOT NULL,
      reservation_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'held',
      payment_key TEXT
    ) STRICT;
    CREATE INDEX IF NOT EXISTS mcp_checkout_confirmed_slot
      ON mcp_checkout (operator_id, station_id, charger_id, starts_at)
      WHERE status = 'confirmed';
  `);

  // Keep expired IDs for HOLD_EXPIRED, and remove their slots from the active index.
  const archiveExpired = database.prepare('INSERT INTO expired_hold SELECT id FROM active_hold WHERE expires_at <= ?');
  const removeExpired = database.prepare('DELETE FROM active_hold WHERE expires_at <= ?');
  const conflictingSlot = database.prepare(`
    SELECT 1 FROM active_hold
    WHERE operator_id = ? AND station_id = ? AND charger_id = ? AND starts_at < ? AND ? < ends_at
    UNION ALL
    SELECT 1 FROM mcp_checkout
    WHERE operator_id = ? AND station_id = ? AND charger_id = ? AND starts_at < ? AND ? < ends_at
      AND status = 'confirmed'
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
  const findBooking = database.prepare(`
    SELECT operator_id AS operatorId, station_id AS stationId, charger_id AS chargerId,
      starts_at AS startsAt, ends_at AS endsAt, expires_at AS expiresAt
    FROM active_hold WHERE id = ?
  `);
  const storePaymentLink = database.prepare(`
    UPDATE active_hold SET payment_url = COALESCE(payment_url, ?) WHERE id = ?
    RETURNING payment_url AS paymentUrl
  `);
  const createCheckout = database.prepare(`
    INSERT INTO mcp_checkout (
      order_id, browser_session, operator_id, station_id, charger_id, starts_at, ends_at, expires_at,
      station_name, reservation_time
    )
    SELECT id, ?, operator_id, station_id, charger_id, starts_at, ends_at, expires_at, ?, ?
    FROM active_hold WHERE id = ? AND expires_at > ?
    ON CONFLICT(order_id) DO NOTHING
  `);
  const findCheckout = database.prepare(`
    SELECT order_id AS orderId, browser_session AS session, expires_at - ${HOLD_DURATION_MS} AS heldAt,
      station_name AS station, charger_id AS chargerId, reservation_time AS reservationTime,
      status, payment_key AS paymentKey
    FROM mcp_checkout WHERE order_id = ?
  `);
  const bindCheckoutPayment = database.prepare(`
    UPDATE mcp_checkout SET payment_key = ?, status = 'pending'
    WHERE order_id = ? AND status = 'held'
    RETURNING order_id
  `);
  const releaseCheckoutPayment = database.prepare(`
    UPDATE mcp_checkout SET payment_key = NULL, status = 'held'
    WHERE order_id = ? AND payment_key = ? AND status = 'pending'
  `);
  const confirmCheckout = database.prepare(`
    UPDATE mcp_checkout AS current SET status = 'confirmed'
    WHERE current.order_id = ? AND current.payment_key = ? AND current.status = 'pending'
      AND NOT EXISTS (
        SELECT 1 FROM active_hold AS other
        WHERE other.id <> current.order_id AND other.expires_at > ?
          AND other.operator_id = current.operator_id AND other.station_id = current.station_id
          AND other.charger_id = current.charger_id
          AND other.starts_at < current.ends_at AND current.starts_at < other.ends_at
      )
      AND NOT EXISTS (
        SELECT 1 FROM mcp_checkout AS other
        WHERE other.status = 'confirmed'
          AND other.operator_id = current.operator_id AND other.station_id = current.station_id
          AND other.charger_id = current.charger_id
          AND other.starts_at < current.ends_at AND current.starts_at < other.ends_at
      )
    RETURNING order_id
  `);
  const settleCheckout = database.prepare(`
    UPDATE mcp_checkout SET status = ? WHERE order_id = ? AND payment_key = ? AND status = 'pending'
  `);

  function checkoutOrder(orderId: string) {
    const row = findCheckout.get(orderId) as CheckoutRow | undefined;
    if (!row) return undefined;
    const { station, chargerId, reservationTime, ...order } = row;
    return { ...order, holdId: orderId, bookingId: orderId, details: { station, chargerId, reservationTime } };
  }

  function reserveSlot(request: BookingSlot) {
    const heldAt = now();
    if (!isBookingTimeAvailable({ request, confirmedBookings: [], now: heldAt })) {
      return { ok: false, code: 'INVALID_TIME' } as const;
    }

    archiveExpired.run(heldAt);
    removeExpired.run(heldAt);
    const { operatorId, stationId, chargerId } = request.charger;
    const slot = [operatorId, stationId, chargerId, request.endsAt, request.startsAt];
    if (conflictingSlot.get(...slot, ...slot)) {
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
    findBooking(holdId: string) {
      const booking = findBooking.get(holdId);
      if (!booking) return undefined;
      return {
        charger: {
          operatorId: booking.operatorId as string,
          stationId: booking.stationId as string,
          chargerId: booking.chargerId as string,
        },
        startsAt: booking.startsAt as number,
        endsAt: booking.endsAt as number,
        expiresAt: booking.expiresAt as number,
      };
    },
    checkoutOrder,
    openCheckout(holdId: string, session: string, details: CheckoutDetails) {
      createCheckout.run(session, details.station, details.reservationTime, holdId, now());
      return checkoutOrder(holdId);
    },
    bindCheckoutPayment(orderId: string, paymentKey: string) {
      return Boolean(bindCheckoutPayment.get(paymentKey, orderId));
    },
    releaseCheckoutPayment(orderId: string, paymentKey: string) {
      releaseCheckoutPayment.run(orderId, paymentKey);
    },
    confirmCheckout(orderId: string, paymentKey: string) {
      return Boolean(confirmCheckout.get(orderId, paymentKey, now()));
    },
    settleCheckout(orderId: string, paymentKey: string, status: Exclude<SettledStatus, 'confirmed'>) {
      settleCheckout.run(status, orderId, paymentKey);
    },
    savePaymentLink(holdId: string, paymentUrl: string) {
      return storePaymentLink.get(paymentUrl, holdId)?.paymentUrl as string | undefined;
    },
  };
}
