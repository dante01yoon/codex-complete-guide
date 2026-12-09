import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { parseEnv } from 'node:util';
import { createPaymentService } from '../booking/payment.ts';
import { approvalsDir, hasApproval, holdIdSchema } from '../mcp/approval-file.ts';
import { createHoldStore } from '../mcp/booking-holds.ts';
import { loadChapterChargers } from '../mcp/chapter-chargers.ts';
import { bookingDatabasePath, checkoutHost, checkoutOrigin, checkoutPath, checkoutPort } from '../mcp/chapter-checkout.ts';

const amount = 3000;
const station = '국회도서관 충전기';
const reservationTime = '2026-12-08 12:00~12:30 KST';
const price = `${amount.toLocaleString('ko-KR')}원`;
const api = 'https://api.tosspayments.com/v1/payments';
const orders = new Map();
const pendingApprovals = new Map();
const sessionCookie = 'ev_demo_session';
const kstDateTime = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Seoul',
});
let holds;
let chargers;

function holdStore() {
  return holds ??= createHoldStore(bookingDatabasePath, Date.now);
}

function findOrder(orderId) {
  return orders.get(orderId) ??
    (holdIdSchema.safeParse(orderId).success ? holdStore().checkoutOrder(orderId) : undefined);
}

let env;
try {
  env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
} catch {
  env = {};
}
const { TOSS_CLIENT_KEY: clientKey, TOSS_SECRET_KEY: secretKey } = env;
const keysReady = /^test_gck_[\w-]+$/.test(clientKey ?? '') &&
  /^test_gsk_[\w-]+$/.test(secretKey ?? '');

class TossApiError extends Error {
  constructor(status, code) {
    super('토스페이먼츠 API 요청 실패');
    this.status = status;
    this.code = code;
  }
}

function paymentNotFound(error) {
  return error instanceof TossApiError && error.status === 404 &&
    (error.code === 'NOT_FOUND_PAYMENT' || error.code === 'NOT_FOUND_PAYMENT_SESSION');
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
  if (!response.ok) {
    const error = await response.json().catch(() => undefined);
    throw new TossApiError(response.status, error?.code);
  }
  return response.json();
}

const payments = createPaymentService({
  now: Date.now,
  findOrder: async orderId => {
    const order = findOrder(orderId);
    return order && { ...order, amount };
  },
  confirmPayment: request => toss('/confirm', {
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
    if (demoOrder) {
      demoOrder.status = 'confirmed';
    } else if (!(await hasApproval(approvalsDir, orderId)) || !holdStore().confirmCheckout(orderId, paymentKey)) {
      throw new Error('임시 확보를 확정할 수 없습니다.');
    }
  },
  flagRefundForReview: async ({ orderId, paymentKey }) => {
    const demoOrder = orders.get(orderId);
    if (demoOrder) demoOrder.status = 'refund_review_required';
    else holdStore().settleCheckout(orderId, paymentKey, 'refund_review_required');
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

function orderSummary(details) {
  return `<section class="card order"><h2>예약 정보</h2><dl>
    <div><dt>충전소</dt><dd>${escape(details?.station ?? station)}</dd></div>
    ${details ? `<div><dt>충전기</dt><dd>${escape(details.chargerId)}</dd></div>` : ''}
    <div><dt>예약 시간</dt><dd>${escape(details?.reservationTime ?? reservationTime)}</dd></div>
    <div class="total"><dt>예약금</dt><dd>${price}</dd></div>
  </dl></section>`;
}

function checkout(order, details = order?.details) {
  return page('충전 예약 결제', orderSummary(details) + (order ? `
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
            if (${Boolean(order.holdId)}) {
              const available = await fetch(location.pathname, { cache: 'no-store' });
              if (!available.ok) {
                status.textContent = '임시 확보가 만료됐거나 승인이 철회되었습니다.';
                return;
              }
            }
            const selected = methods.getSelectedPaymentMethod();
            if (selected?.method !== 'CARD' || selected.card?.easyPay) {
              status.textContent = '신용·체크카드를 선택해 주세요.';
              return;
            }
            await widgets.requestPayment({
              orderId: ${JSON.stringify(order.orderId)},
              orderName: document.querySelector('.order dd').textContent + ' 예약금',
              successUrl: location.origin + '/success',
              failUrl: location.origin + ${JSON.stringify(order.holdId ? '/fail?orderId=' + order.orderId : '/fail')},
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
  return page(title, `<section class="card"><h2>처리 결과</h2><p class="message">${message}</p>
    ${details}<a class="back" href="${back}">주문 페이지로 돌아가기</a></section>`);
}

function sessionFrom(request) {
  return request.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${sessionCookie}=([a-f0-9-]{36})(?:;|$)`))?.[1];
}

async function showHoldCheckout(holdId, request, headers) {
  if (!holdIdSchema.safeParse(holdId).success) {
    return [404, resultPage('임시 확보를 찾을 수 없습니다', '예약 요청에서 받은 결제 링크를 확인해 주세요.')];
  }
  const store = holdStore();
  const hold = store.find(holdId);
  if (!hold) return [404, resultPage('임시 확보를 찾을 수 없습니다', '예약 요청에서 받은 결제 링크를 확인해 주세요.')];

  const expired = () => hold.expiresAt === null || Date.now() >= hold.expiresAt;
  const expiredPage = () => [410, resultPage('임시 확보가 만료되었습니다', '충전기와 시간을 다시 선택해 주세요.')];
  if (expired()) return expiredPage();
  const approved = await hasApproval(approvalsDir, holdId);
  if (expired()) return expiredPage();
  if (!approved) return [403, resultPage('터미널 승인 필요', '이 임시 확보를 승인한 뒤 다시 열어 주세요.')];

  const booking = store.findBooking(holdId);
  if (!booking) return expiredPage();
  if (booking.charger.operatorId === 'demo') {
    return [409, resultPage('이전 시연용 임시 확보입니다', '11장 데이터에서 충전기를 다시 검색하고 확보해 주세요.')];
  }
  chargers ??= loadChapterChargers();
  const { operatorId, stationId, chargerId } = booking.charger;
  const selected = chargers.find(({ charger }) =>
    charger.operatorId === operatorId && charger.stationId === stationId && charger.chargerId === chargerId
  );
  if (expired()) return expiredPage();
  if (!selected) return [404, resultPage('충전기를 찾을 수 없습니다', '현재 데이터에서 충전기 정보를 확인할 수 없습니다.')];
  const details = {
    station: selected.name,
    chargerId,
    reservationTime: `${kstDateTime.format(booking.startsAt)} ~ ${kstDateTime.format(booking.endsAt)} KST`,
  };
  if (!keysReady) return [200, checkout(undefined, details)];

  // The hold ID is also the order ID so refreshes cannot mint a second payable order.
  const currentSession = sessionFrom(request);
  const session = currentSession ?? randomUUID();
  const order = store.openCheckout(holdId, session, details);
  if (!order || expired()) return expiredPage();
  if (order.session !== session) {
    return [403, resultPage('주문 세션을 확인할 수 없습니다', '이 결제 링크를 처음 열었던 브라우저에서 다시 열어 주세요.')];
  }
  if (order.status !== 'held') {
    return [409, resultPage('이미 처리된 결제 요청입니다', '기존 결제 결과를 확인해 주세요.', orderSummary(order.details))];
  }
  if (!currentSession) headers['Set-Cookie'] = `${sessionCookie}=${session}; HttpOnly; SameSite=Lax; Path=/`;
  return [200, checkout(order)];
}

async function approveHoldOrder(order, paymentKey) {
  const { orderId, bookingId } = order;
  const store = holdStore();
  let approved = false;
  if (order.status === 'held' || order.status === 'pending') {
    approved = await hasApproval(approvalsDir, orderId);
    order = store.checkoutOrder(orderId);
    if (order.status === 'held') {
      if (!approved) return { status: 'rejected' };
      store.bindCheckoutPayment(orderId, paymentKey);
      order = store.checkoutOrder(orderId);
    }
  }
  if (order.paymentKey !== paymentKey) return { status: 'rejected' };
  if (order.status === 'confirmed') return { status: 'completed' };
  if (order.status !== 'pending') return { status: order.status };

  const attempt = orderId + ':' + paymentKey;
  let pending = pendingApprovals.get(attempt);
  if (!pending) {
    // Without current approval, only reconcile an earlier attempt that Toss already approved.
    const request = approved
      ? payments.handleApproval({ bookingId, orderId, paymentKey, amount })
      : payments.handleWebhook({ eventType: 'PAYMENT_STATUS_CHANGED', data: { orderId, paymentKey } });
    pending = request.then((result) => {
      if (result.status === 'refunded' || result.status === 'refund_review_required') {
        store.settleCheckout(orderId, paymentKey, result.status);
      }
      return result;
    }).catch((error) => {
      if (!paymentNotFound(error)) throw error;
      // Only a definitive confirmation rejection releases the binding for a new key.
      if (approved) store.releaseCheckoutPayment(orderId, paymentKey);
      return { status: 'rejected' };
    }).finally(() => pendingApprovals.delete(attempt));
    pendingApprovals.set(attempt, pending);
  }
  return pending;
}

async function approve(url, session) {
  const orderId = url.searchParams.get('orderId');
  const order = findOrder(orderId);
  const paymentKey = url.searchParams.get('paymentKey');
  const valid = order && session === order.session && paymentKey && paymentKey.length <= 200 &&
    url.searchParams.get('amount') === String(amount);
  const result = !valid ? { status: 'rejected' } : order.holdId ?
    await approveHoldOrder(order, paymentKey) :
    await payments.handleApproval({ bookingId: order.bookingId, orderId, paymentKey, amount });

  switch (result.status) {
    case 'completed':
      return [200, resultPage('결제 승인 완료', '3,000원 카드 결제가 승인되어 시연 예약이 확정되었습니다.', orderSummary(order.details))];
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

  try {
    const url = new URL(request.url, checkoutOrigin);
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
    if (url.pathname.startsWith(checkoutPath)) {
      const [status, html] = await showHoldCheckout(url.pathname.slice(checkoutPath.length), request, headers);
      return send(status, html);
    }
    if (url.pathname === '/fail') {
      const code = escape(url.searchParams.get('code') ?? '');
      const message = escape(url.searchParams.get('message') ?? '');
      const order = findOrder(url.searchParams.get('orderId'));
      const back = order?.holdId && order.session === sessionFrom(request) ? checkoutPath + order.holdId : '/';
      return send(200, resultPage('결제 실패', '예약은 확정되지 않았습니다.', `
        <dl class="reason"><div><dt>오류 코드</dt><dd>${code}</dd></div>
        <div><dt>오류 메시지</dt><dd>${message}</dd></div></dl>`, back));
    }
    if (url.pathname === '/success') {
      if (!keysReady) return send(503, resultPage('결제 설정 필요', '주문서형 테스트 키를 설정한 뒤 다시 시작해 주세요.'));
      const [status, html] = await approve(url, sessionFrom(request));
      return send(status, html);
    }
    return send(404, resultPage('페이지를 찾을 수 없습니다', '주문 페이지로 돌아가 주세요.'));
  } catch {
    return send(502, resultPage('결제 승인 확인 실패', '토스페이먼츠 승인 결과를 확인하지 못했습니다. 이 페이지를 새로고침해 다시 확인해 주세요.'));
  }
}).listen(checkoutPort, checkoutHost, () => console.log(`결제 위젯 시연 · ${checkoutOrigin}`));
