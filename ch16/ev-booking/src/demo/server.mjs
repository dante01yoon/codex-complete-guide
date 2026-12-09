import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { parseEnv } from 'node:util';
import { createPaymentService } from '../booking/payment.ts';
import { hasApproval, resolveWorkspaceRoot } from '../mcp/approval-path.ts';
import { createHoldStore, DEPOSIT_WON as amount } from '../mcp/hold-store.ts';

const station = '국회도서관 충전기';
const reservationTime = '2026-12-08 12:00~12:30 KST';
const price = `${amount.toLocaleString('ko-KR')}원`;
const api = 'https://api.tosspayments.com/v1/payments';
const orders = new Map();
const pendingApprovals = new Map();
const sessionCookie = 'ev_demo_session';
const workspaceRoot = resolveWorkspaceRoot();
const holds = createHoldStore(workspaceRoot);
const mockApprove = process.env.EV_DEMO_MOCK_APPROVE === '1';
const seoulTime = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul',
});

let env;
try {
  env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
} catch {
  env = {};
}
const clientKey = process.env.TOSS_CLIENT_KEY ?? env.TOSS_CLIENT_KEY;
const secretKey = process.env.TOSS_SECRET_KEY ?? env.TOSS_SECRET_KEY;
const secretReady = /^test_gsk_[\w-]+$/.test(secretKey ?? '');
const keysReady = /^test_gck_[\w-]+$/.test(clientKey ?? '') && (mockApprove || secretReady);

async function toss(path, { body, idempotencyKey } = {}) {
  if (!secretReady) throw new Error('토스페이먼츠 테스트 시크릿 키가 필요합니다.');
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

function findOrder(orderId) {
  const demoOrder = orders.get(orderId);
  if (demoOrder) return demoOrder;
  if (!orderId) return;
  const hold = holds.get(orderId);
  if (hold?.session) return { ...hold, orderId, bookingId: hold.holdId, amount };
}

const payments = createPaymentService({
  now: Date.now,
  findOrder: async orderId => findOrder(orderId),
  confirmPayment: request => mockApprove ? Promise.resolve({
    orderId: request.orderId, paymentKey: request.paymentKey, totalAmount: request.amount,
    method: '카드', status: 'DONE',
  }) : toss('/confirm', {
    body: request,
    idempotencyKey: createHash('sha256').update(JSON.stringify(request)).digest('hex'),
  }),
  getPayment: paymentKey => toss('/' + encodeURIComponent(paymentKey)),
  refundPayment: ({ paymentKey, amount }) => toss('/' + encodeURIComponent(paymentKey) + '/cancel', {
    body: { cancelAmount: amount, cancelReason: '충전 예약 시연 주문 확정 실패' },
    idempotencyKey: createHash('sha256').update('refund:' + paymentKey).digest('hex'),
  }),
  confirmBooking: async ({ orderId, paymentKey }) => {
    const demoOrder = orders.get(orderId);
    if (demoOrder) demoOrder.paymentKey = paymentKey;
    else holds.confirm(orderId, paymentKey, Date.now);
  },
  flagRefundForReview: async ({ orderId }) => {
    const demoOrder = orders.get(orderId);
    if (demoOrder) demoOrder.status = 'refund_review_required';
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

function orderSummary(order) {
  const charger = order?.chargerId ?? station;
  const time = order?.holdId
    ? seoulTime.formatRange(order.startsAt, order.endsAt) + ' KST'
    : reservationTime;
  return `<section class="card order"><h2>예약 정보</h2><dl>
    <div><dt>${order?.holdId ? '충전기 ID' : '충전소'}</dt><dd>${escape(charger)}</dd></div>
    <div><dt>예약 시간</dt><dd>${escape(time)}</dd></div>
    ${order?.orderId ? `<div><dt>주문 ID</dt><dd>${escape(order.orderId)}</dd></div>` : ''}
    <div class="total"><dt>예약금</dt><dd>${price}</dd></div>
  </dl></section>`;
}

function checkout(order) {
  return page('충전 예약 결제', orderSummary(order) + (keysReady && order?.session ? `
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
            await widgets.requestPayment({
              orderId: ${JSON.stringify(order.orderId)},
              orderName: ${JSON.stringify(order.holdId ? '전기차 충전 예약금' : station + ' 예약금')},
              successUrl: location.origin + '/success',
              failUrl: location.origin + '/fail',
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

function resultPage(title, message, details = '') {
  return page(title, `<section class="card"><h2>처리 결과</h2><p class="message">${message}</p>
    ${details}<a class="back" href="/">주문 페이지로 돌아가기</a></section>`);
}

function sessionFrom(request, cookieName = sessionCookie) {
  return request.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${cookieName}=([a-f0-9-]{36})(?:;|$)`))?.[1];
}

function holdCookie(holdId) {
  return `${sessionCookie}_${holdId}`;
}

function confirmed(order) {
  return resultPage('결제 승인 완료', '3,000원 카드 결제가 승인되어 시연 예약이 확정되었습니다.', orderSummary(order));
}

function settleOrder(order, paymentKey) {
  const { bookingId, orderId } = order;
  if (order.paymentKey) {
    return { status: order.paymentKey === paymentKey ? 'completed' : 'rejected' };
  }

  const pending = pendingApprovals.get(orderId);
  if (pending) return pending.paymentKey === paymentKey ? pending.result : { status: 'rejected' };

  const result = payments.handleApproval({ bookingId, orderId, paymentKey, amount })
    .finally(() => pendingApprovals.delete(orderId));
  pendingApprovals.set(orderId, { paymentKey, result });
  return result;
}

async function approve(url, request) {
  const orderId = url.searchParams.get('orderId');
  const order = findOrder(orderId);
  const paymentKey = url.searchParams.get('paymentKey');
  const valid = order && sessionFrom(request, order.holdId ? holdCookie(order.holdId) : sessionCookie) === order.session &&
    paymentKey && paymentKey.length <= 200 &&
    url.searchParams.get('amount') === String(amount);
  const result = valid ? await settleOrder(order, paymentKey) : { status: 'rejected' };

  switch (result.status) {
    case 'completed':
      return [200, confirmed(order)];
    case 'refunded':
      return [200, resultPage('결제 취소 완료', '예약은 확정되지 않았습니다. 승인된 3,000원을 전액 취소했습니다.')];
    case 'refund_review_required':
      return [200, resultPage('환불 확인 필요', '예약은 확정되지 않았습니다. 환불 결과는 운영자 확인이 필요합니다.')];
    default:
      return [400, resultPage('결제 승인 검증 실패', '주문 정보 또는 승인 응답을 확인할 수 없어 예약은 확정되지 않았습니다.')];
  }
}

function holdUnavailable(code, message) {
  return resultPage('결제 링크를 열 수 없습니다', message, `<p><code>${code}</code></p>`);
}

async function openHoldPayment(holdId, headers) {
  let hold = holds.get(holdId);
  if (!hold) return [404, holdUnavailable('HOLD_NOT_FOUND', '충전기 임시 확보 내역을 찾을 수 없습니다.')];
  const approved = !hold.paymentKey && Date.now() < hold.expiresAt &&
    await hasApproval(workspaceRoot, holdId);
  if (approved && keysReady) {
    const checkoutHold = holds.openCheckout(holdId, Date.now);
    if (checkoutHold) {
      headers['Set-Cookie'] = `${holdCookie(holdId)}=${checkoutHold.session}; HttpOnly; SameSite=Lax; Path=/`;
      return [200, checkout({ ...checkoutHold, orderId: holdId })];
    }
  }

  hold = holds.get(holdId);
  if (hold.paymentKey) return [200, confirmed({ ...hold, orderId: holdId })];
  if (Date.now() >= hold.expiresAt) return [410, holdUnavailable('HOLD_EXPIRED', '충전기 임시 확보 시간이 지났습니다.')];
  if (!approved) return [403, holdUnavailable('APPROVAL_REQUIRED', '터미널에서 이 점유를 승인해 주세요.')];
  return [503, checkout({ ...hold, orderId: holdId })];
}

createServer(async (request, response) => {
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  };
  const send = (status, html) => response.writeHead(status, headers).end(html);

  try {
    const url = new URL(request.url, 'http://localhost:5180');
    if (request.method !== 'GET') {
      headers.Allow = 'GET';
      return send(405, resultPage('지원하지 않는 요청', '주문 페이지에서 다시 시도해 주세요.'));
    }
    if (url.pathname === '/') {
      if (!keysReady) return send(200, checkout());
      const session = sessionFrom(request) ?? randomUUID();
      const orderId = randomUUID();
      const order = { session, bookingId: randomUUID(), orderId, amount, heldAt: Date.now(), status: 'held' };
      orders.set(orderId, order);
      headers['Set-Cookie'] = `${sessionCookie}=${session}; HttpOnly; SameSite=Lax; Path=/`;
      return send(200, checkout(order));
    }
    if (url.pathname.startsWith('/payment/')) {
      const [status, html] = await openHoldPayment(url.pathname.slice('/payment/'.length), headers);
      return send(status, html);
    }
    if (url.pathname === '/fail') {
      const code = escape(url.searchParams.get('code') ?? '');
      const message = escape(url.searchParams.get('message') ?? '');
      return send(200, resultPage('결제 실패', '예약은 확정되지 않았습니다.', `
        <dl class="reason"><div><dt>오류 코드</dt><dd>${code}</dd></div>
        <div><dt>오류 메시지</dt><dd>${message}</dd></div></dl>`));
    }
    if (url.pathname === '/success') {
      if (!keysReady) return send(503, resultPage('결제 설정 필요', '주문서형 테스트 키를 설정한 뒤 다시 시작해 주세요.'));
      const [status, html] = await approve(url, request);
      return send(status, html);
    }
    return send(404, resultPage('페이지를 찾을 수 없습니다', '주문 페이지로 돌아가 주세요.'));
  } catch {
    return send(502, resultPage('결제 승인 확인 실패', '토스페이먼츠 승인 결과를 확인하지 못했습니다. 이 페이지를 새로고침해 다시 확인해 주세요.'));
  }
}).listen(5180, '127.0.0.1', () => console.log('결제 위젯 시연 · http://127.0.0.1:5180'));
