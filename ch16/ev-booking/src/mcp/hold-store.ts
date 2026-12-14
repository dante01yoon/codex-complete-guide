import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BOOKING_DEPOSIT, HOLD_DURATION_MS, type BookingSlot } from '../booking/booking-rules.ts';
import { DEFAULT_APPROVALS_DIR } from './approvals.ts';

type StoredHold = {
  holdId: string;
  stationName: string;
  startsAt: number;
  endsAt: number;
  heldAt: number;
  expiresAt: number;
  orderId: string | null;
  orderAmount: number | null;
  checkoutSession: string | null;
  confirmedPaymentKey: string | null;
};

export function openHoldStore(path = process.env.EV_BOOKING_DB_PATH ??
  resolve(DEFAULT_APPROVALS_DIR, '../mcp-holds.sqlite')) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const database = new DatabaseSync(path);
  database.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS holds (
      holdId TEXT PRIMARY KEY,
      operatorId TEXT NOT NULL,
      stationId TEXT NOT NULL,
      chargerId TEXT NOT NULL,
      stationName TEXT NOT NULL,
      startsAt INTEGER NOT NULL,
      endsAt INTEGER NOT NULL,
      heldAt INTEGER NOT NULL,
      expiresAt INTEGER NOT NULL,
      orderId TEXT UNIQUE,
      orderAmount INTEGER,
      checkoutSession TEXT,
      confirmedPaymentKey TEXT UNIQUE,
      refundReviewRequired INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE INDEX IF NOT EXISTS holds_slot ON holds (operatorId, stationId, chargerId, startsAt, endsAt);
  `);
  const insert = database.prepare(`
    INSERT INTO holds (holdId, operatorId, stationId, chargerId, stationName, startsAt, endsAt, heldAt, expiresAt)
    SELECT $holdId, $operatorId, $stationId, $chargerId, $stationName, $startsAt, $endsAt, $heldAt, $expiresAt
    WHERE NOT EXISTS (
      SELECT 1 FROM holds WHERE operatorId = $operatorId AND stationId = $stationId AND chargerId = $chargerId
      AND startsAt < $endsAt AND endsAt > $startsAt
      AND (expiresAt > $heldAt OR confirmedPaymentKey IS NOT NULL)
    )
  `);
  const getHold = database.prepare('SELECT * FROM holds WHERE holdId = ?');
  const issue = database.prepare(`
    UPDATE holds SET orderId = coalesce(orderId, ?), orderAmount = coalesce(orderAmount, ?)
    WHERE holdId = ? AND expiresAt > ? RETURNING orderId
  `);
  const getOrder = database.prepare('SELECT * FROM holds WHERE orderId = ?');
  const openCheckout = database.prepare(`
    UPDATE holds SET checkoutSession = ? WHERE orderId = ? AND expiresAt > ?
    AND confirmedPaymentKey IS NULL AND (checkoutSession IS NULL OR checkoutSession = ?)
  `);
  const confirm = database.prepare(`
    UPDATE holds AS target SET confirmedPaymentKey = $paymentKey
    WHERE orderId = $orderId AND checkoutSession IS NOT NULL AND (
      confirmedPaymentKey = $paymentKey OR (confirmedPaymentKey IS NULL AND NOT EXISTS (
        SELECT 1 FROM holds AS other WHERE other.holdId <> target.holdId
        AND other.operatorId = target.operatorId AND other.stationId = target.stationId
        AND other.chargerId = target.chargerId AND other.startsAt < target.endsAt AND other.endsAt > target.startsAt
        AND (other.expiresAt > $now OR other.confirmedPaymentKey IS NOT NULL)
      ))
    )
  `);
  const flag = database.prepare('UPDATE holds SET refundReviewRequired = 1 WHERE orderId = ?');

  return {
    tryHold({ charger, startsAt, endsAt }: BookingSlot, stationName: string, heldAt: number) {
      const holdId = randomUUID();
      const expiresAt = heldAt + HOLD_DURATION_MS;
      const { operatorId, stationId, chargerId } = charger;
      const { changes } = insert.run({
        holdId, operatorId, stationId, chargerId, stationName, startsAt, endsAt, heldAt, expiresAt,
      });
      return changes ? { holdId, expiresAt } : undefined;
    },
    getHold(holdId: string) {
      return getHold.get(holdId) as StoredHold | undefined;
    },
    issueOrder(holdId: string, now: number) {
      return (issue.get(randomUUID(), BOOKING_DEPOSIT, holdId, now) as { orderId: string } | undefined)?.orderId;
    },
    getOrder(orderId: string) {
      const row = getOrder.get(orderId) as StoredHold | undefined;
      if (!row || row.orderAmount === null) return undefined;
      return { ...row, orderId, bookingId: row.holdId, amount: row.orderAmount };
    },
    openCheckout(orderId: string, session: string, now: number) {
      return openCheckout.run(session, orderId, now, session).changes === 1;
    },
    confirm(orderId: string, paymentKey: string, now: number) {
      if (!confirm.run({ orderId, paymentKey, now }).changes) throw new Error('예약을 확정할 수 없습니다.');
    },
    flagRefundForReview(orderId: string) {
      flag.run(orderId);
    },
    close() {
      database.close();
    },
  };
}
