import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { loadChapter11Chargers } from './chapter11-chargers.ts';
import { openHoldStore } from './hold-store.ts';
import { createBookingMcpServer } from './server.ts';
import { checkoutPort } from '../demo/checkout-config.ts';

const chargers = await loadChapter11Chargers();
const holdStore = openHoldStore();
const now = Date.now;
const checkoutOrigin = `http://localhost:${checkoutPort}`;

serveStdio(() => createBookingMcpServer({
  chargers,
  holdStore,
  now,
  async createPaymentLink(holdId) {
    const orderId = holdStore.issueOrder(holdId, now());
    if (!orderId) throw new Error('결제 기한이 지났습니다.');
    return `${checkoutOrigin}/mcp-checkout?orderId=${orderId}`;
  },
}));
