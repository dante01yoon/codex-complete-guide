import { createInterface } from 'node:readline';
import { stdin, stdout } from 'node:process';
import { createBookingTools } from '#src/mcp/booking-tools';
import { listChapter11Chargers } from '#src/mcp/chapter11-chargers';
import { approvalsDir, checkoutOrigin, checkoutPath, holdDatabasePath } from '#src/mcp/demo-state';
import { createHoldStore } from '#src/mcp/hold-store';

const holds = createHoldStore(holdDatabasePath);
const booking = createBookingTools({
  listChargers: listChapter11Chargers,
  now: Date.now,
  approvalsDir,
  holds,
  createCheckoutLink: async ({ holdId }) => new URL(checkoutPath(holdId), checkoutOrigin).href,
});

const tools = [
  {
    name: 'search_chargers',
    description: '11장 저장 데이터에서 강남역 1km 이내 DC콤보 충전기와 저장 상태를 검색합니다.',
    inputSchema: { type: 'object', additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'hold_charger',
    description: '선택한 충전기와 이용 시간을 10분간 임시 점유합니다.',
    inputSchema: {
      type: 'object',
      properties: {
        chargerId: { type: 'string' },
        startsAt: { type: 'string', format: 'date-time', description: '서울 시작 시각. ISO 8601 +09:00 형식.' },
        durationMinutes: { type: 'integer', enum: [30, 60, 90] },
      },
      required: ['chargerId', 'startsAt', 'durationMinutes'],
      additionalProperties: false,
    },
    annotations: { destructiveHint: false, openWorldHint: false },
  },
  {
    name: 'request_payment_link',
    description: '임시 점유 요약과 터미널 승인 명령을 반환합니다. 승인 파일 확인 후 15장 3,000원 토스페이먼츠 테스트 결제 화면 링크를 반환합니다.',
    inputSchema: {
      type: 'object', properties: { holdId: { type: 'string' } }, required: ['holdId'], additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toolResult(value: Record<string, unknown>, isError = false) {
  return { content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value, isError };
}

async function callTool(name: string, input: Record<string, unknown>) {
  switch (name) {
    case 'search_chargers':
      return toolResult({ chargers: await booking.searchChargers() });
    case 'hold_charger': {
      const { chargerId, startsAt, durationMinutes } = input;
      if (typeof chargerId === 'string' && typeof startsAt === 'string' && typeof durationMinutes === 'number') {
        const result = await booking.holdCharger({ chargerId, startsAt, durationMinutes });
        return toolResult(result, result.status === 'rejected');
      }
      break;
    }
    case 'request_payment_link':
      if (typeof input.holdId === 'string') {
        const result = await booking.requestPaymentLink({ holdId: input.holdId });
        return toolResult(result.status === 'link_created' ? { ...result, demoOnly: true } : result, result.status === 'expired');
      }
      break;
  }
  return toolResult({ message: '도구 인수를 확인하세요.' }, true);
}

const versions = ['2025-11-25', '2025-06-18'];
let negotiated = false;
let ready = false;

function send(id: string | number | null, body: object) {
  stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, ...body })}\n`);
}

async function handleLine(line: string) {
  let message: unknown;
  try {
    message = JSON.parse(line);
  } catch {
    send(null, { error: { code: -32700, message: 'Parse error' } });
    return;
  }
  if (!isRecord(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    send(null, { error: { code: -32600, message: 'Invalid Request' } });
    return;
  }
  const { method, id, params } = message;
  if (id === undefined) {
    if (negotiated && method === 'notifications/initialized') ready = true;
    return;
  }
  if (typeof id !== 'string' && typeof id !== 'number') {
    send(null, { error: { code: -32600, message: 'Invalid Request' } });
    return;
  }

  try {
    if (method === 'initialize' && !negotiated) {
      if (!isRecord(params) || typeof params.protocolVersion !== 'string') {
        send(id, { error: { code: -32602, message: 'Invalid params' } });
        return;
      }
      const protocolVersion = versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0];
      negotiated = true;
      send(id, { result: { protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'ev-booking', version: '0.1.0' } } });
    } else if (method === 'ping') {
      send(id, { result: {} });
    } else if (!ready) {
      send(id, { error: { code: -32002, message: 'Server not initialized' } });
    } else if (method === 'tools/list') {
      send(id, { result: { tools } });
    } else if (method === 'tools/call') {
      if (!isRecord(params) || typeof params.name !== 'string' ||
        (params.arguments !== undefined && !isRecord(params.arguments))) {
        send(id, { error: { code: -32602, message: 'Invalid params' } });
      } else if (!tools.some((tool) => tool.name === params.name)) {
        send(id, { error: { code: -32602, message: 'Unknown tool' } });
      } else {
        send(id, { result: await callTool(params.name, params.arguments ?? {}) });
      }
    } else {
      send(id, { error: { code: -32601, message: 'Method not found' } });
    }
  } catch (error) {
    console.error(error);
    send(id, { error: { code: -32603, message: 'Internal error' } });
  }
}

try {
  for await (const line of createInterface({ input: stdin, crlfDelay: Infinity })) {
    if (line.trim()) await handleLine(line);
  }
} finally {
  holds.close();
}
