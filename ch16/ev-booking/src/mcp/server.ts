import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { approvalsDir } from './approval-file.ts';
import { bookingTools, createBookingMcp } from './booking-mcp.ts';

const booking = createBookingMcp({
  chargers: [
    {
      name: '강남역 시연 충전기 A',
      charger: { operatorId: 'demo', stationId: 'gangnam-a', chargerId: '01' },
      distanceMetersFromGangnamStation: 400,
      connectors: ['CCS1'],
    },
    {
      name: '강남역 시연 충전기 B',
      charger: { operatorId: 'demo', stationId: 'gangnam-b', chargerId: '01' },
      distanceMetersFromGangnamStation: 1000,
      connectors: ['CHAdeMO', 'CCS1'],
    },
  ],
  now: Date.now,
  approvalsDir,
  databasePath: process.env.EV_BOOKING_MCP_DB ?? new URL('../../.codex/mcp-holds.sqlite', import.meta.url),
  // Reserved for the lesson. No checkout or payment provider is contacted.
  createPaymentLink: async (holdId) => `https://checkout.example.test/${holdId}`,
});

const server = new McpServer({ name: 'ev-booking-demo', version: '1.0.0' });

for (const name of Object.keys(bookingTools) as (keyof typeof bookingTools)[]) {
  server.registerTool(name, bookingTools[name], async (input) => {
    const result = await booking.callTool(name, input);
    return {
      content: [{ type: 'text', text: JSON.stringify(result) }],
      structuredContent: result,
      isError: 'ok' in result && !result.ok,
    };
  });
}

await server.connect(new StdioServerTransport());
