import { fileURLToPath } from 'node:url';
export const checkoutHost = '127.0.0.1';
export const checkoutPort = 5180;
export const checkoutOrigin = `http://${checkoutHost}:${checkoutPort}`;
export const checkoutPath = '/payment/';
export const bookingDatabasePath = process.env.EV_BOOKING_MCP_DB ??
  fileURLToPath(new URL('../../.codex/mcp-holds.sqlite', import.meta.url));

export function chapterCheckoutUrl(holdId: string): string {
  return checkoutOrigin + checkoutPath + holdId;
}
