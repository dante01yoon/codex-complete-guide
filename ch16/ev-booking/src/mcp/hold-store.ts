import { DatabaseSync } from 'node:sqlite';

export type Hold = {
  holdId: string;
  chargerId: string;
  startsAt: string;
  durationMinutes: number;
  expiresAtMs: number;
};

export function createHoldStore(path: string, readOnly = false) {
  const database = new DatabaseSync(path, { readOnly, timeout: 1000 });
  if (!readOnly) {
    database.exec(`
      CREATE TABLE IF NOT EXISTS holds (
        hold_id TEXT PRIMARY KEY,
        charger_id TEXT NOT NULL,
        starts_at TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL,
        starts_at_ms INTEGER NOT NULL,
        ends_at_ms INTEGER NOT NULL,
        expires_at_ms INTEGER NOT NULL
      ) STRICT
    `);
    database.exec(`
      CREATE TABLE IF NOT EXISTS mcp_checkout_orders (
        hold_id TEXT PRIMARY KEY REFERENCES holds(hold_id),
        session TEXT NOT NULL,
        payment_hash TEXT
      ) STRICT
    `);
    database.exec(`
      CREATE TABLE IF NOT EXISTS mcp_checkout_refunds (
        hold_id TEXT PRIMARY KEY REFERENCES mcp_checkout_orders(hold_id),
        payment_hash TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('refunded', 'refund_review_required'))
      ) STRICT
    `);
    database.exec(`
      CREATE TABLE IF NOT EXISTS mcp_refund_attempts (
        hold_id TEXT NOT NULL REFERENCES mcp_checkout_orders(hold_id),
        payment_hash TEXT NOT NULL,
        attempts INTEGER NOT NULL,
        PRIMARY KEY (hold_id, payment_hash)
      ) STRICT
    `);
  }

  const select = database.prepare(`
    SELECT hold_id AS holdId, charger_id AS chargerId, starts_at AS startsAt,
      duration_minutes AS durationMinutes, expires_at_ms AS expiresAtMs
    FROM holds WHERE hold_id = ?
  `);

  return {
    find(holdId: string): Hold | undefined {
      return select.get(holdId) as Hold | undefined;
    },
    findCheckout(holdId: string) {
      return database.prepare(`
        SELECT session, payment_hash AS paymentHash FROM mcp_checkout_orders WHERE hold_id = ?
      `).get(holdId) as { session: string; paymentHash: string | null } | undefined;
    },
    findRefund(holdId: string) {
      return database.prepare(`
        SELECT payment_hash AS paymentHash, status FROM mcp_checkout_refunds WHERE hold_id = ?
      `).get(holdId) as { paymentHash: string; status: 'refunded' | 'refund_review_required' } | undefined;
    },
    recordRefund(holdId: string, paymentHash: string, status: 'refunded' | 'refund_review_required') {
      database.prepare(`
        INSERT INTO mcp_checkout_refunds (hold_id, payment_hash, status) VALUES (?, ?, ?)
        ON CONFLICT (hold_id) DO UPDATE SET status = excluded.status
        WHERE payment_hash = excluded.payment_hash AND excluded.status = 'refunded'
      `).run(holdId, paymentHash, status);
    },
    reserveRefundAttempt(holdId: string, paymentHash: string, limit: number) {
      // Reserve the budget before calling the provider so a restart cannot restore a spent attempt.
      const result = database.prepare(`
        INSERT INTO mcp_refund_attempts (hold_id, payment_hash, attempts)
        SELECT ?, ?, 1 WHERE NOT EXISTS (SELECT 1 FROM mcp_checkout_refunds WHERE hold_id = ?)
        ON CONFLICT (hold_id, payment_hash) DO UPDATE SET attempts = attempts + 1
        WHERE attempts < ?
      `).run(holdId, paymentHash, holdId, limit);
      if (result.changes === 1) return 'reserved' as const;
      const terminal = database.prepare(`
        SELECT status FROM mcp_checkout_refunds WHERE hold_id = ? AND payment_hash = ?
      `).get(holdId, paymentHash);
      return terminal?.status === 'refunded' || terminal?.status === 'refund_review_required'
        ? terminal.status : 'exhausted' as const;
    },
    startCheckout(holdId: string, session: string, now: number) {
      const result = database.prepare(`
        INSERT INTO mcp_checkout_orders (hold_id, session)
        SELECT hold_id, ? FROM holds WHERE hold_id = ? AND expires_at_ms > ? AND NOT EXISTS (
          SELECT 1 FROM holds JOIN mcp_checkout_orders USING (hold_id)
          WHERE hold_id <> ? AND payment_hash IS NOT NULL AND ends_at_ms > ?
        ) ON CONFLICT (hold_id) DO UPDATE SET session = excluded.session
        WHERE mcp_checkout_orders.session = excluded.session AND payment_hash IS NULL
      `).run(session, holdId, now, holdId, now);
      return result.changes === 1;
    },
    confirmCheckout(holdId: string, paymentHash: string, receivedAt: number, now = receivedAt) {
      // Use the provider receipt deadline while checking competing holds under the same SQLite write.
      // Confirmed reservations count against the single demo driver through their scheduled end.
      const result = database.prepare(`
        UPDATE mcp_checkout_orders SET payment_hash = ?
        WHERE hold_id = ? AND payment_hash IS NULL AND EXISTS (
          SELECT 1 FROM holds AS chosen WHERE chosen.hold_id = ? AND chosen.expires_at_ms > ? AND NOT EXISTS (
            SELECT 1 FROM holds AS other
            WHERE other.hold_id <> chosen.hold_id AND other.charger_id = chosen.charger_id
              AND other.expires_at_ms > ? AND other.starts_at_ms < chosen.ends_at_ms
              AND other.ends_at_ms > chosen.starts_at_ms
          )
        ) AND NOT EXISTS (
          SELECT 1 FROM holds JOIN mcp_checkout_orders USING (hold_id)
          WHERE hold_id <> ? AND payment_hash IS NOT NULL AND ends_at_ms > ?
        )
      `).run(paymentHash, holdId, holdId, receivedAt, now, holdId, receivedAt);
      if (result.changes === 1) return true;
      const checkout = database.prepare('SELECT payment_hash FROM mcp_checkout_orders WHERE hold_id = ?').get(holdId);
      return checkout?.payment_hash === paymentHash;
    },
    add(hold: Hold, startsAtMs: number, endsAtMs: number, now: number): boolean {
      // A single write statement serializes overlap detection and insertion across MCP processes.
      const result = database.prepare(`
        INSERT INTO holds (hold_id, charger_id, starts_at, duration_minutes, starts_at_ms,
          ends_at_ms, expires_at_ms)
        SELECT ?, ?, ?, ?, ?, ?, ?
        WHERE NOT EXISTS (
          SELECT 1 FROM holds LEFT JOIN mcp_checkout_orders USING (hold_id)
          WHERE charger_id = ? AND (expires_at_ms > ? OR payment_hash IS NOT NULL)
            AND starts_at_ms < ? AND ends_at_ms > ?
        )
      `).run(
        hold.holdId, hold.chargerId, hold.startsAt, hold.durationMinutes,
        startsAtMs, endsAtMs, hold.expiresAtMs, hold.chargerId, now, endsAtMs, startsAtMs,
      );
      return result.changes === 1;
    },
    close() {
      database.close();
    },
  };
}
