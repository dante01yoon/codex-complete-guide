import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { createBookingMcp } from '#mcp/booking-server';
import { loadSeoulChargers } from '#mcp/seoul-chargers';

const protocolVersion = '2025-11-25';
const supportedVersions = new Set(['2024-11-05', '2025-03-26', '2025-06-18', protocolVersion]);
const slotProperties = {
  startsAt: {
    type: 'string',
    format: 'date-time',
    description: '시간대가 포함된 ISO 8601 시작 시각. 서울 시각은 +09:00을 사용합니다.',
  },
  durationMinutes: { type: 'integer', enum: [30, 60, 90] },
};
const tools = [
  {
    name: 'search_chargers',
    description: '1km 안의 예약 가능한 충전기를 찾습니다. 장소는 강남역, 저장된 충전소의 정확한 이름·주소·ID, 또는 위도,경도입니다. 충전소 요약과 예약 가능한 충전기를 별도로 반환합니다.',
    inputSchema: {
      type: 'object',
      properties: {
        place: { type: 'string' },
        connector: { type: 'string', enum: ['CCS1', 'CHAdeMO', 'Type1', 'Type2', 'NACS'] },
        ...slotProperties,
      },
      required: ['place', 'connector', 'startsAt', 'durationMinutes'],
    },
  },
  {
    name: 'hold_charger',
    description: '검색 결과의 충전기와 시간대를 10분간 임시 확보합니다.',
    inputSchema: {
      type: 'object',
      properties: { chargerId: { type: 'string' }, ...slotProperties },
      required: ['chargerId', 'startsAt', 'durationMinutes'],
    },
  },
  {
    name: 'request_payment_link',
    description: '사용자가 터미널에서 승인한 유효한 임시 확보 건의 3,000원 토스페이먼츠 테스트 결제 링크를 발급합니다.',
    inputSchema: {
      type: 'object',
      properties: { holdId: { type: 'string' } },
      required: ['holdId'],
    },
  },
];

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

type RequestId = string | number | null;

function rpcError(id: RequestId, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

function issuePaymentLink({ holdId }: { holdId: string }) {
  return `http://127.0.0.1:5180/payment/${encodeURIComponent(holdId)}`;
}

async function main() {
  const adapters = await loadSeoulChargers();
  const booking = createBookingMcp({ ...adapters, now: Date.now, issuePaymentLink });
  let initialized = false;

  async function handle(line: string) {
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      return rpcError(null, -32700, 'Parse error');
    }

    if (!object(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      return rpcError(null, -32600, 'Invalid Request');
    }
    if (!Object.hasOwn(message, 'id')) return;
    const { id, method, params } = message;
    if (typeof id !== 'string' && typeof id !== 'number') return rpcError(null, -32600, 'Invalid Request');
    if (params !== undefined && !object(params)) return rpcError(id, -32602, 'Invalid params');

    const respond = (result: unknown) => ({ jsonrpc: '2.0', id, result });
    try {
      if (method === 'initialize') {
        const requested = params?.protocolVersion;
        if (typeof requested !== 'string') return rpcError(id, -32602, 'protocolVersion is required');
        initialized = true;
        return respond({
          protocolVersion: supportedVersions.has(requested) ? requested : protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'ev-booking', version: '1.0.0' },
        });
      }
      if (method === 'ping') return respond({});
      if (!initialized) return rpcError(id, -32002, 'Server not initialized');
      if (method === 'tools/list') return respond({ tools });
      if (method === 'tools/call') {
        if (typeof params?.name !== 'string' || !tools.some((tool) => tool.name === params.name) ||
          (params.arguments !== undefined && !object(params.arguments))) {
          return rpcError(id, -32602, 'Unknown tool or invalid arguments');
        }
        const result = await booking.callTool(params.name, params.arguments ?? {});
        return respond({
          content: [{ type: 'text', text: JSON.stringify(result) }],
          isError: !result.ok,
        });
      }
      return rpcError(id, -32601, 'Method not found');
    } catch (error) {
      console.error(error);
      return rpcError(id, -32603, 'Internal error');
    }
  }

  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    if (line.trim() === '') continue;
    const response = await handle(line);
    if (response && !process.stdout.write(JSON.stringify(response) + '\n')) {
      await once(process.stdout, 'drain');
    }
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
