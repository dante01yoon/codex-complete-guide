import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { approvalsDir } from './approval-file.ts';
import { bookingTools, createBookingMcp } from './booking-mcp.ts';
import { loadChapterChargers } from './chapter-chargers.ts';
import { bookingDatabasePath, chapterCheckoutUrl } from './chapter-checkout.ts';

const booking = createBookingMcp({
  chargers: loadChapterChargers(),
  now: Date.now,
  approvalsDir,
  databasePath: bookingDatabasePath,
  createPaymentLink: async (holdId) => chapterCheckoutUrl(holdId),
});

const server = new McpServer({ name: 'ev-booking-demo', version: '1.0.0' });

for (const name of Object.keys(bookingTools) as (keyof typeof bookingTools)[]) {
  server.registerTool(name, bookingTools[name], async (input) => {
    const result = await booking.callTool(name, input);
    // Holds created before the lesson was connected may have cached the placeholder.
    const payload = 'paymentUrl' in result && result.paymentUrl.startsWith('https://checkout.example.test/')
      ? { ...result, paymentUrl: chapterCheckoutUrl(new URL(result.paymentUrl).pathname.slice(1)) }
      : result;
    return {
      content: [{ type: 'text', text: JSON.stringify(payload) }],
      structuredContent: payload,
      isError: 'ok' in payload && !payload.ok,
    };
  });
}

await server.connect(new StdioServerTransport());
