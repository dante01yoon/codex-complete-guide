import { fileURLToPath } from 'node:url';

export const approvalsDir = fileURLToPath(new URL('../../.codex/approvals/', import.meta.url));
export const holdDatabasePath = process.env.EV_BOOKING_DEMO_HOLD_DB ??
  fileURLToPath(new URL('../../.codex/mcp-holds.sqlite', import.meta.url));
export const checkoutOrigin = 'http://127.0.0.1:5180';

export function checkoutPath(holdId: string) {
  return `/mcp-checkout?${new URLSearchParams({ holdId })}`;
}
