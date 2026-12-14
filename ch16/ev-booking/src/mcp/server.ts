import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { createBookingMcp, type BookingMcpOptions } from './booking-mcp.ts';

function toolResult(result: Record<string, unknown>) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(result) }],
    structuredContent: result,
    isError: result.ok === false,
  };
}

export function createBookingMcpServer(options: BookingMcpOptions) {
  const booking = createBookingMcp(options);
  const server = new McpServer({ name: 'ev-booking', version: '1.0.0' });

  server.registerTool('search_chargers', {
    description: '강남역 반경 1 km 이내 CCS1 호환 충전기를 검색합니다.',
    inputSchema: z.strictObject({}),
    annotations: { readOnlyHint: true },
  }, async () => toolResult(await booking.callTool('search_chargers', {})));

  server.registerTool('hold_charger', {
    description: '선택한 충전기와 이용 시간대를 10분간 임시 확보합니다. 만료 시각은 Unix 밀리초로 반환합니다.',
    inputSchema: z.strictObject({
      charger: z.strictObject({
        operatorId: z.string().min(1),
        stationId: z.string().min(1),
        chargerId: z.string().min(1),
      }).describe('운전자가 검색 결과에서 선택한 충전기의 식별자'),
      startsAt: z.string().describe('서울 시각 기준 이용 시작. 예 2026-12-08T15:00:00+09:00'),
      endsAt: z.string().describe('서울 시각 기준 이용 종료. 예 2026-12-08T15:30:00+09:00'),
    }),
  }, async (input) => toolResult(await booking.callTool('hold_charger', input)));

  server.registerTool('request_payment_link', {
    description: '운전자가 터미널에서 해당 임시 확보를 승인하고 만료되기 전에 3,000원 테스트 결제 링크를 요청합니다.',
    inputSchema: z.strictObject({ holdId: z.string().min(1) }),
  }, async (input) => toolResult(await booking.callTool('request_payment_link', input)));

  return server;
}
