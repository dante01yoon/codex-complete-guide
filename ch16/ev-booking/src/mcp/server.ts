import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import { createBookingMcpTools, defaultApprovalsDir } from './booking-mcp.ts';
import type { BookingMcpOptions } from './booking-mcp.ts';

function toolResult(result: Record<string, unknown>) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(result) }],
    isError: 'code' in result,
  };
}

const runtimePath = process.argv[2];
if (!runtimePath) {
  console.error('사용법: npm run --silent mcp -- <runtime-module>');
  process.exit(1);
}

const { default: runtime } = await import(pathToFileURL(resolve(runtimePath)).href) as {
  default: Omit<BookingMcpOptions, 'approvalsDir'>;
};
const tools = createBookingMcpTools({ ...runtime, approvalsDir: defaultApprovalsDir });
const server = new McpServer({ name: 'ev-booking', version: '1.0.0' });

server.registerTool(
  'search_chargers',
  {
    description: '강남역 반경 1km에서 DC콤보 1(CCS1) 예약 대상 충전기를 검색합니다.',
    inputSchema: z.strictObject({}),
  },
  async () => toolResult(await tools.search_chargers({})),
);

server.registerTool(
  'hold_charger',
  {
    description: '선택한 충전기의 예약 시간을 10분간 임시 확보합니다.',
    inputSchema: z.strictObject({
      charger: z.strictObject({
        operatorId: z.string().min(1),
        stationId: z.string().min(1),
        chargerId: z.string().min(1),
      }),
      startsAt: z.int().describe('서울 시각을 Unix 밀리초로 환산한 예약 시작 시각'),
      endsAt: z.int().describe('서울 시각을 Unix 밀리초로 환산한 예약 종료 시각'),
    }),
  },
  async (input) => toolResult(await tools.hold_charger(input)),
);

server.registerTool(
  'request_payment_link',
  {
    description: '사람이 터미널에서 승인한 유효한 점유의 결제 링크를 요청합니다.',
    inputSchema: z.strictObject({ holdId: z.string().min(1) }),
  },
  async (input) => toolResult(await tools.request_payment_link(input)),
);

await server.connect(new StdioServerTransport());
