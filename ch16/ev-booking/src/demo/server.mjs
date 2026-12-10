import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { parseEnv } from 'node:util';
import { createPaymentService } from '../booking/payment.ts';
import { checkoutApprovalState, DEPOSIT_WON, HOLD_TIME_MS } from '../mcp/booking-tools.ts';
import { listChapter11Chargers } from '../mcp/chapter11-chargers.ts';
import { approvalsDir, checkoutOrigin, checkoutPath, holdDatabasePath } from '../mcp/demo-state.ts';
import { createHoldStore } from '../mcp/hold-store.ts';

const amount = DEPOSIT_WON;
const legacySummary = { station: '국회도서관 충전기', reservationTime: '2026-12-08 12:00~12:30 KST' };
const price = `${amount.toLocaleString('ko-KR')}원`;
const api = 'https://api.tosspayments.com/v1/payments';
const orders = new Map();
const sessionCookie = 'ev_demo_session';

let env;
try {
  env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
} catch {
  env = {};
}
const { TOSS_CLIENT_KEY: clientKey, TOSS_SECRET_KEY: secretKey } = env;
const keysReady = /^test_gck_[\w-]+$/.test(clientKey ?? '') &&
  /^test_gsk_[\w-]+$/.test(secretKey ?? '');
const hash = (value) => createHash('sha256').update(value).digest('hex');
const sessionHeader = (session) => `${sessionCookie}=${session}; HttpOnly; SameSite=Lax; Path=/`;
const checkoutOrigins = new Map([
  [new URL(checkoutOrigin).host, checkoutOrigin],
  ['localhost:5180', 'http://localhost:5180'],
]);

function withHoldStore(action) {
  if (!existsSync(holdDatabasePath)) return undefined;
  const holds = createHoldStore(holdDatabasePath);
  try {
    return action(holds);
  } finally {
    holds.close();
  }
}

function findOrder(orderId) {
  return orders.get(orderId) ?? (orderId && withHoldStore((holds) => {
    const hold = holds.find(orderId);
    const checkout = hold && holds.findCheckout(orderId);
    if (!checkout) return undefined;
    return {
      hold, ...checkout, refund: holds.findRefund(orderId), orderId, bookingId: hold.holdId, amount,
      heldAt: hold.expiresAtMs - HOLD_TIME_MS,
    };
  }));
}

async function toss(path, { body, idempotencyKey } = {}) {
  const response = await fetch(api + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Basic ${Buffer.from(secretKey + ':').toString('base64')}`,
      ...(body && { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey }),
    },
    body: body && JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error('토스페이먼츠 API 요청 실패');
  return response.json();
}

async function confirmStandalone({ orderId }) {
  orders.get(orderId).status = 'confirmed';
}

function recordMcpRefund({ orderId, paymentKey }, status) {
  const saved = withHoldStore((holds) => {
    holds.recordRefund(orderId, hash(paymentKey), status);
    return true;
  });
  if (!saved) throw new Error('환불 결과를 저장할 수 없습니다.');
}

const payments = createPaymentService({
  now: Date.now,
  findOrder: async orderId => findOrder(orderId),
  confirmPayment: request => toss('/confirm', {
    body: request,
    idempotencyKey: createHash('sha256').update(JSON.stringify(request)).digest('hex'),
  }),
  getPayment: paymentKey => toss('/' + encodeURIComponent(paymentKey)),
  refundPayment: ({ paymentKey, amount }) => toss('/' + encodeURIComponent(paymentKey) + '/cancel', {
    body: { cancelAmount: amount, cancelReason: '충전 예약 시연 주문 확정 실패' },
    idempotencyKey: createHash('sha256').update('refund:' + paymentKey).digest('hex'),
  }),
  confirmBooking: confirmStandalone,
  confirmBookingAt: async (request, receivedAt) => {
    const { orderId, paymentKey } = request;
    if (orders.has(orderId)) return confirmStandalone(request);
    if (!withHoldStore((holds) => holds.confirmCheckout(orderId, hash(paymentKey), receivedAt, Date.now()))) {
      throw new Error('충전 예약 점유를 확정할 수 없습니다.');
    }
  },
  reserveRefundAttempt: async ({ orderId, paymentKey }, limit) => {
    if (orders.has(orderId)) return 'reserved';
    const reserved = withHoldStore((holds) => holds.reserveRefundAttempt(orderId, hash(paymentKey), limit));
    if (!reserved) throw new Error('환불 시도 기록을 저장할 수 없습니다.');
    return reserved;
  },
  recordRefunded: async (request) => {
    if (!orders.has(request.orderId)) recordMcpRefund(request, 'refunded');
  },
  flagRefundForReview: async (request) => {
    const { orderId } = request;
    const standalone = orders.get(orderId);
    if (standalone) standalone.status = 'refund_review_required';
    else recordMcpRefund(request, 'refund_review_required');
  },
});

function escape(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function page(title, content) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · 충전 예약 시연</title>
  <style>
    :root{color-scheme:light;font:16px/1.55 system-ui,-apple-system,sans-serif;color:#17243a;background:#f3f6fb}
    *{box-sizing:border-box}body{margin:0}h1,h2,p,dl,dd{margin:0}
    main{max-width:652px;margin:auto;padding:53px 20px 64px}
    header{margin-bottom:24px}h1{font-size:clamp(1.8rem,5vw,2.35rem);letter-spacing:-.05em;line-height:1.2}
    header p{margin-top:8px;color:#53637a}h2{font-size:1.11rem;letter-spacing:-.025em}
    .card{background:#fff;border:1px solid #dbe4f0;border-radius:15px;padding:23px;margin-top:15px}
    .order dl{margin-top:12px}.order dl div{display:flex;justify-content:space-between;gap:12px;padding:8px 0}
    dt{color:#53637a}dd{text-align:right;font-weight:650;overflow-wrap:anywhere}
    .order .total{align-items:center;border-top:1px solid #e7edf6;margin-top:6px;padding:12px 0 0}
    .total dd{font-size:1.45rem;color:#194f9f}
    #payment-method,#agreement{margin-inline:-10px}
    .status{color:#53637a;margin-top:9px}.status:empty{display:none}
    button,.back{font:inherit;font-weight:700;text-align:center;border-radius:9px;padding:11px 16px;cursor:pointer}
    button{width:100%;margin-top:12px;border:0;background:#215bb7;color:white}
    button:not(:disabled):hover{background:#174791}button:disabled{background:#e3eaf6;color:#54657d;cursor:default}
    .back{display:inline-block;margin-top:18px;color:#2155aa;background:#eef4ff;text-decoration:none}
    :focus-visible{outline:3px solid #356bc3;outline-offset:3px}
    .message{margin-top:8px}.reason{margin-top:15px;border-top:1px solid #e7edf6;padding-top:10px}
    .reason div+div{margin-top:8px}.reason dd{text-align:left;white-space:pre-wrap}
    @media(max-width:480px){main{padding:31px 14px 48px}.card{padding:17px}}
  </style></head><body><main>
  <header><h1>${title}</h1><p>전기차 충전 예약 · 토스페이먼츠 테스트 모드</p></header>
  ${content}</main></body></html>`;
}

function orderSummary({ station, reservationTime } = legacySummary) {
  return `<section class="card order"><h2>예약 정보</h2><dl>
    <div><dt>충전소</dt><dd>${escape(station)}</dd></div>
    <div><dt>예약 시간</dt><dd>${escape(reservationTime)}</dd></div>
    <div class="total"><dt>예약금</dt><dd>${price}</dd></div>
  </dl></section>`;
}

function checkout(order, summary = legacySummary) {
  const orderName = JSON.stringify(`${summary.station} 예약금`).replaceAll('<', '\\u003c');
  const failurePath = order?.hold ? `/fail?${new URLSearchParams({ holdId: order.hold.holdId })}` : '/fail';
  const armCheckout = order?.hold ? `
            const claim = await fetch(${JSON.stringify(checkoutPath(order.hold.holdId))}, { method: 'POST' });
            if (!claim.ok) {
              status.textContent = '승인, 점유 기한, 또는 이 브라우저의 주문 세션을 확인해 주세요.';
              return;
            }
` : '';
  return page('충전 예약 결제', orderSummary(summary) + (order ? `
    <section class="card"><h2>결제 수단</h2>
      <p class="status" id="widget-status" role="status">결제 위젯을 불러오는 중입니다.</p>
      <div id="payment-method"></div><div id="agreement"></div>
      <button id="pay" type="button" disabled>${price} 결제하기</button>
      <noscript>결제 위젯을 사용하려면 자바스크립트를 켜 주세요.</noscript>
    </section>
    <script src="https://js.tosspayments.com/v2/standard"></script>
    <script>
      const button = document.getElementById('pay');
      const status = document.getElementById('widget-status');
      async function mount() {
        const toss = TossPayments(${JSON.stringify(clientKey)});
        const widgets = toss.widgets({ customerKey: TossPayments.ANONYMOUS });
        await widgets.setAmount({ currency: 'KRW', value: ${amount} });
        const [methods] = await Promise.all([
          widgets.renderPaymentMethods({ selector: '#payment-method', variantKey: 'DEFAULT' }),
          widgets.renderAgreement({ selector: '#agreement', variantKey: 'AGREEMENT' }),
        ]);
        button.disabled = false;
        status.textContent = '';
        button.addEventListener('click', async () => {
          button.disabled = true;
          status.textContent = '';
          try {
            const selected = methods.getSelectedPaymentMethod();
            if (selected?.method !== 'CARD' || selected.card?.easyPay) {
              status.textContent = '신용·체크카드를 선택해 주세요.';
              return;
            }
            ${armCheckout}await widgets.requestPayment({
              orderId: ${JSON.stringify(order.orderId)},
              orderName: ${orderName},
              successUrl: location.origin + '/success',
              failUrl: location.origin + ${JSON.stringify(failurePath)},
            });
          } catch {
            status.textContent = '결제 요청을 완료하지 못했습니다. 결제 수단과 약관을 확인해 주세요.';
          } finally {
            button.disabled = false;
          }
        });
      }
      mount().catch(() => {
        status.textContent = '결제 위젯을 불러오지 못했습니다. 연결과 토스페이먼츠 주문서형 테스트 설정을 확인해 주세요.';
      });
    </script>` : `
    <section class="card"><h2>결제 설정 필요</h2>
      <p class="message">프로젝트의 <code>.env</code>에 주문서형 테스트 키
      <code>TOSS_CLIENT_KEY</code>와 <code>TOSS_SECRET_KEY</code>를 설정한 뒤 서버를 다시 실행해 주세요.</p>
    </section>`));
}

function resultPage(title, message, details = '', back = '/') {
  const backLink = back ? `<a class="back" href="${escape(back)}">주문 페이지로 돌아가기</a>` : '';
  return page(title, `<section class="card"><h2>처리 결과</h2><p class="message">${message}</p>
    ${details}${backLink}</section>`);
}

function sessionFrom(request) {
  return request.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${sessionCookie}=([a-f0-9-]{36})(?:;|$)`))?.[1];
}

const checkoutTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short',
});

async function mcpSummary(hold) {
  const charger = (await listChapter11Chargers()).find((candidate) => candidate.chargerId === hold.chargerId);
  if (!charger?.reservationEligible) return undefined;
  const start = Date.parse(hold.startsAt);
  const end = start + hold.durationMinutes * 60_000;
  return { station: charger.stationName, reservationTime: `${checkoutTime.format(start)} ~ ${checkoutTime.format(end)} KST` };
}

function mcpResult(status, details = '') {
  switch (status) {
    case 'completed':
      return resultPage('결제 승인 완료', '3,000원 카드 결제가 승인되어 시연 예약이 확정되었습니다.', details, null);
    case 'refunded':
      return resultPage('결제 취소 완료', '예약은 확정되지 않았습니다. 승인된 3,000원을 전액 취소했습니다.', details, null);
    default:
      return resultPage('환불 확인 필요', '예약은 확정되지 않았습니다. 환불 결과는 운영자 확인이 필요합니다.', details, null);
  }
}

async function openMcpCheckout(holdId, session, claimOrder) {
  const hold = holdId && withHoldStore((holds) => holds.find(holdId));
  const invalid = () => [404, resultPage('예약 점유 없음', 'MCP에서 해당 충전기의 임시 점유를 요청해 주세요.', '', null)];
  if (!hold) return invalid();
  const summary = await mcpSummary(hold);
  if (!summary) return invalid();
  const approval = await checkoutApprovalState(hold, approvalsDir);
  const expired = () => [410, resultPage('예약 점유 만료', 'MCP에서 다시 임시 점유를 요청해 주세요.', '', null)];
  if (approval === 'expired') return expired();
  if (approval !== 'approved') return [403, resultPage('터미널 승인 필요', 'MCP에서 안내한 터미널 승인 후 이 링크를 다시 열어 주세요.', '', null)];
  if (claimOrder && (!session || !keysReady)) return [403, ''];
  if (!keysReady) return [200, checkout(undefined, summary)];
  if (!session) return [303, '', randomUUID()];

  const checkoutOrder = withHoldStore((holds) => {
    const claimed = claimOrder && holds.startCheckout(holdId, session, Date.now());
    return { claimed, order: holds.findCheckout(holdId), refund: holds.findRefund(holdId) };
  });
  if (!checkoutOrder) return invalid();
  const { claimed, order, refund } = checkoutOrder;
  if (Date.now() >= hold.expiresAtMs) return expired();
  if (order && order.session !== session) return [403, resultPage('주문 세션 확인 필요', '주문을 시작한 브라우저에서 결제를 이어서 진행해 주세요.', '', null)];
  const terminal = order?.paymentHash ? 'completed' : refund?.status;
  if (claimOrder) return [claimed && !terminal ? 204 : 409, ''];
  if (terminal) return [200, mcpResult(terminal, orderSummary(summary))];
  return [200, checkout({ hold, orderId: holdId }, summary)];
}

async function approve(url, session) {
  const orderId = url.searchParams.get('orderId');
  const order = findOrder(orderId);
  const summary = order?.hold ? await mcpSummary(order.hold) : undefined;
  const paymentKey = url.searchParams.get('paymentKey');
  const valid = order && session === order.session && paymentKey && paymentKey.length <= 200 &&
    url.searchParams.get('amount') === String(amount);
  let result = { status: 'rejected' };
  if (valid && (!order.hold || summary)) {
    if (order.refund) {
      if (order.refund.paymentHash === hash(paymentKey)) result = { status: order.refund.status };
    } else if (order.paymentHash) {
      if (order.paymentHash === hash(paymentKey)) result = { status: 'completed' };
    } else {
      result = await payments.handleApproval({ bookingId: order.bookingId, orderId, paymentKey, amount });
    }
  }

  if (order?.hold) {
    if (result.status === 'rejected') {
      return [400, resultPage('결제 승인 검증 실패', '주문 정보 또는 승인 응답을 확인할 수 없어 예약은 확정되지 않았습니다.', '', null)];
    }
    return [200, mcpResult(result.status, summary ? orderSummary(summary) : '')];
  }

  switch (result.status) {
    case 'completed':
      return [200, resultPage('결제 승인 완료', '3,000원 카드 결제가 승인되어 시연 예약이 확정되었습니다.', orderSummary())];
    case 'refunded':
      return [200, resultPage('결제 취소 완료', '예약은 확정되지 않았습니다. 승인된 3,000원을 전액 취소했습니다.')];
    case 'refund_review_required':
      return [200, resultPage('환불 확인 필요', '예약은 확정되지 않았습니다. 환불 결과는 운영자 확인이 필요합니다.')];
    default:
      return [400, resultPage('결제 승인 검증 실패', '주문 정보 또는 승인 응답을 확인할 수 없어 예약은 확정되지 않았습니다.')];
  }
}

createServer(async (request, response) => {
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  };
  const send = (status, html) => response.writeHead(status, headers).end(html);
  let errorBack = null;

  try {
    const url = new URL(request.url, checkoutOrigin);
    if (url.pathname === '/mcp-checkout' && (request.method === 'GET' || request.method === 'POST')) {
      const holdId = url.searchParams.get('holdId');
      const claimOrder = request.method === 'POST';
      const origin = checkoutOrigins.get(request.headers.host);
      if (claimOrder && (!origin || request.headers.origin !== origin)) return send(403, '');
      const [status, html, session] = await openMcpCheckout(holdId, sessionFrom(request), claimOrder);
      if (status === 303) {
        headers.Location = checkoutPath(holdId);
        headers['Set-Cookie'] = sessionHeader(session);
      }
      return send(status, html);
    }
    if (request.method !== 'GET') {
      headers.Allow = url.pathname === '/mcp-checkout' ? 'GET, POST' : 'GET';
      return send(405, resultPage('지원하지 않는 요청', '주문 페이지에서 다시 시도해 주세요.', '', url.pathname === '/mcp-checkout' ? null : '/'));
    }
    if (url.pathname === '/') {
      errorBack = '/';
      if (!keysReady) return send(200, checkout());
      const session = sessionFrom(request) ?? randomUUID();
      const orderId = randomUUID();
      const order = { session, bookingId: randomUUID(), orderId, amount, heldAt: Date.now(), status: 'held' };
      orders.set(orderId, order);
      headers['Set-Cookie'] = sessionHeader(session);
      return send(200, checkout(order));
    }
    if (url.pathname === '/fail') {
      const code = escape(url.searchParams.get('code') ?? '');
      const message = escape(url.searchParams.get('message') ?? '');
      const holdId = url.searchParams.get('holdId');
      return send(200, resultPage('결제 실패', '예약은 확정되지 않았습니다.', `
        <dl class="reason"><div><dt>오류 코드</dt><dd>${code}</dd></div>
        <div><dt>오류 메시지</dt><dd>${message}</dd></div></dl>`, holdId ? checkoutPath(holdId) : '/'));
    }
    if (url.pathname === '/success') {
      if (orders.has(url.searchParams.get('orderId'))) errorBack = '/';
      if (!keysReady) return send(503, resultPage('결제 설정 필요', '주문서형 테스트 키를 설정한 뒤 다시 시작해 주세요.', '', errorBack));
      const [status, html] = await approve(url, sessionFrom(request));
      return send(status, html);
    }
    return send(404, resultPage('페이지를 찾을 수 없습니다', '주문 페이지로 돌아가 주세요.'));
  } catch {
    return send(502, resultPage('결제 승인 확인 실패', '토스페이먼츠 승인 결과를 확인하지 못했습니다. 이 페이지를 새로고침해 다시 확인해 주세요.', '', errorBack));
  }
}).listen(5180, '127.0.0.1', () => console.log(`결제 위젯 시연 · ${checkoutOrigin}`));
