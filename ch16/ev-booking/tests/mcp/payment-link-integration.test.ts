import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { Server } from 'node:http';
import type { OutgoingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { approvalPath } from '../../src/mcp/approval-path.js';
import { createBookingMcp } from '../../src/mcp/booking-server.js';

vi.mock(import('node:fs'), async (importOriginal) => {
  const fs = await importOriginal();
  const demoEnv = new URL('../../.env', import.meta.url).href;
  const readFileSync: typeof fs.readFileSync = ((
    path: Parameters<typeof fs.readFileSync>[0],
    options?: Parameters<typeof fs.readFileSync>[1],
  ) => {
    if (path instanceof URL && path.href === demoEnv) {
      return 'TOSS_CLIENT_KEY=test_gck_fixture\nTOSS_SECRET_KEY=test_gsk_fixture\n';
    }
    return options === undefined ? fs.readFileSync(path) : fs.readFileSync(path, options);
  }) as typeof fs.readFileSync;
  return { ...fs, readFileSync };
});

const paymentOrigin = 'http://127.0.0.1:5180';
const heldAt = Date.parse('2026-12-09T09:00:00+09:00');
const expiresAt = Date.parse('2026-12-09T09:10:00+09:00');
const slot = {
  chargerId: 'integration-charger',
  startsAt: '2026-12-10T15:00:00+09:00',
  durationMinutes: 30,
};

let workspaceRoot: string;
let currentTime: number;

beforeEach(async () => {
  workspaceRoot = await mkdtemp(join(tmpdir(), 'ev-booking-payment-link-'));
  currentTime = heldAt;
  vi.spyOn(Date, 'now').mockImplementation(() => currentTime);
  vi.stubEnv('EV_BOOKING_WORKSPACE_ROOT', workspaceRoot);
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(workspaceRoot, { force: true, recursive: true });
});

function paymentUrl(holdId: string) {
  return `${paymentOrigin}/payment/${encodeURIComponent(holdId)}`;
}

function bookingMcp() {
  return createBookingMcp({
    now: Date.now,
    workspaceRoot,
    findChargers: () => [{ chargerId: slot.chargerId, connector: 'CCS1', distanceMeters: 100 }],
    issuePaymentLink: ({ holdId }) => paymentUrl(holdId),
  });
}

async function createHold(mcp: ReturnType<typeof bookingMcp>) {
  const result = await mcp.callTool('hold_charger', slot);
  if (!result.ok || !('holdId' in result)) {
    throw new Error(`임시 확보 실패: ${JSON.stringify(result)}`);
  }
  return result.holdId;
}

async function approveHold(holdId: string) {
  const path = approvalPath(workspaceRoot, holdId);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify({ holdId }));
}

async function requestPaymentLink(mcp: ReturnType<typeof bookingMcp>, holdId: string) {
  const result = await mcp.callTool('request_payment_link', { holdId });
  if (!result.ok || !('paymentUrl' in result)) {
    throw new Error(`결제 링크 발급 실패: ${JSON.stringify(result)}`);
  }
  expect(result.paymentUrl).toBe(paymentUrl(holdId));
  return result.paymentUrl;
}

async function startDemo() {
  let server: Server | undefined;
  // Keep the real route handler and replace only the listening socket.
  vi.spyOn(Server.prototype, 'listen').mockImplementation(function (this: Server) {
    server = this;
    return this;
  });
  const confirmAtToss = vi.fn(async (url: string, options: RequestInit) => {
    expect(url).toBe('https://api.tosspayments.com/v1/payments/confirm');
    expect(options.method).toBe('POST');
    const { orderId, paymentKey, amount } = JSON.parse(String(options.body));
    return Response.json({ orderId, paymentKey, totalAmount: amount, method: '카드', status: 'DONE' });
  });
  vi.stubGlobal('fetch', confirmAtToss);
  vi.resetModules();
  // @ts-expect-error The demo is a JavaScript entry point without declarations.
  await import('../../src/demo/server.mjs');
  if (!server) throw new Error('결제 시연 서버의 요청 핸들러를 찾을 수 없습니다.');
  const demoServer = server;

  function get(href: string, cookie?: string) {
    const url = new URL(href, paymentOrigin);
    expect(url.origin).toBe(paymentOrigin);
    return new Promise<{ status: number; headers: OutgoingHttpHeaders; html: string }>((resolve) => {
      const request = { method: 'GET', url: url.pathname + url.search, headers: { host: url.host, cookie } };
      const response = {
        writeHead(status: number, headers: OutgoingHttpHeaders) {
          return { end: (html: string) => resolve({ status, headers, html }) };
        },
      };
      demoServer.emit('request', request, response);
    });
  }

  return { get, confirmAtToss };
}

const paymentWidget = 'id="payment-method"';
const tossWidgetScript = 'https://js.tosspayments.com/v2/standard';

function expectNoPaymentWidget(html: string) {
  expect(html).not.toContain(paymentWidget);
  expect(html).not.toContain(tossWidgetScript);
  expect(html).not.toContain('id="pay"');
}

describe('MCP 점유와 결제 시연 서버 연동', () => {
  it('첫 MCP 인스턴스의 점유가 유효하면 두 번째 인스턴스는 같은 슬롯을 점유할 수 없다', async () => {
    const first = bookingMcp();
    const second = bookingMcp();
    await createHold(first);

    await expect(second.callTool('hold_charger', slot))
      .resolves.toEqual({ ok: false, code: 'SLOT_UNAVAILABLE' });
  });

  it('승인된 점유의 결제 링크는 만료 1ms 전까지 3,000원 주문 화면을 연다', async () => {
    const mcp = bookingMcp();
    const holdId = await createHold(mcp);
    await approveHold(holdId);
    const link = await requestPaymentLink(mcp, holdId);
    const demo = await startDemo();
    currentTime = expiresAt - 1;

    const page = await demo.get(link);

    expect(page.status).toBe(200);
    expect(page.html).toContain('<h1>충전 예약 결제</h1>');
    expect(page.html).toContain('3,000원');
    expect(page.html).toContain(paymentWidget);
    expect(page.html).toContain(tossWidgetScript);
  });

  it('승인 없이 점유 주소를 직접 열면 APPROVAL_REQUIRED를 표시한다', async () => {
    const holdId = await createHold(bookingMcp());
    const demo = await startDemo();

    const page = await demo.get(paymentUrl(holdId));

    expectNoPaymentWidget(page.html);
    expect(page.html).toContain('APPROVAL_REQUIRED');
  });

  it.each([
    ['만료 정각', 0],
    ['만료 1ms 후', 1],
  ])('이미 발급된 결제 링크도 %s에 열면 HOLD_EXPIRED를 표시한다', async (_label, offset) => {
    const mcp = bookingMcp();
    const holdId = await createHold(mcp);
    await approveHold(holdId);
    const link = await requestPaymentLink(mcp, holdId);
    const demo = await startDemo();
    currentTime = expiresAt + offset;

    const page = await demo.get(link);

    expectNoPaymentWidget(page.html);
    expect(page.html).toContain('HOLD_EXPIRED');
  });

  it('없는 점유의 주소를 열면 HOLD_NOT_FOUND를 표시한다', async () => {
    const demo = await startDemo();

    const page = await demo.get(paymentUrl('d9bdc640-5622-4b11-b15c-aa205b16aa55'));

    expectNoPaymentWidget(page.html);
    expect(page.html).toContain('HOLD_NOT_FOUND');
  });

  it('결제를 확정한 점유 링크를 다시 열면 위젯 없이 예약 확정 결과를 표시한다', async () => {
    const mcp = bookingMcp();
    const holdId = await createHold(mcp);
    await approveHold(holdId);
    const link = await requestPaymentLink(mcp, holdId);
    const demo = await startDemo();
    const checkout = await demo.get(link);
    expect(checkout.status).toBe(200);
    const orderId = /\borderId:\s*"([^"]+)"/.exec(checkout.html)?.[1];
    const cookies = checkout.headers['Set-Cookie'];
    const cookie = Array.isArray(cookies) ? cookies[0] : cookies;
    const sessionCookie = typeof cookie === 'string' ? cookie.split(';')[0] : undefined;
    if (!orderId || !sessionCookie) throw new Error('결제 화면에 주문 ID와 세션 쿠키가 필요합니다.');

    const approval = await demo.get(`/success?${new URLSearchParams({
      orderId, paymentKey: 'payment-link-test', amount: '3000',
    })}`, sessionCookie);
    expect(approval.status).toBe(200);
    expect(approval.html).toContain('예약이 확정');
    expect(demo.confirmAtToss).toHaveBeenCalledTimes(1);

    const reopened = await demo.get(link, sessionCookie);

    expect(reopened.status).toBe(200);
    expect(reopened.html).toContain('예약이 확정');
    expectNoPaymentWidget(reopened.html);
    expect(demo.confirmAtToss).toHaveBeenCalledTimes(1);
  });
});
