import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
import { createPaymentService } from '../booking/payment.ts';
import { BOOKING_DEPOSIT } from '../booking/booking-rules.ts';
import { openHoldStore } from '../mcp/hold-store.ts';
import { checkoutPort } from './checkout-config.ts';

const amount = BOOKING_DEPOSIT;
const sampleStation = '국회도서관 충전기';
const sampleTime = '2026-12-08 12:00~12:30 KST';
const price = `${amount.toLocaleString('ko-KR')}원`;
const api = 'https://api.tosspayments.com/v1/payments';
const sessionCookie = 'ev_demo_session';
const seoulTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short',
});
const seoulDeadline = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'medium',
});

let env;
try {
  env = parseEnv(readFileSync(new URL('../../.env', import.meta.url), 'utf8'));
} catch {
  env = {};
}
const { TOSS_CLIENT_KEY: clientKey, TOSS_SECRET_KEY: secretKey } = env;
const keysReady = /^test_gck_[\w-]+$/.test(clientKey ?? '') &&
  /^test_gsk_[\w-]+$/.test(secretKey ?? '');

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
  const station = order?.stationName ?? sampleStation;
  const reservationTime = order?.holdId ? `${seoulTime.formatRange(order.startsAt, order.endsAt)} KST` : sampleTime;
  return `<section class="card order"><h2>예약 정보</h2><dl>
    <div><dt>충전소</dt><dd>${escape(station)}</dd></div>
    <div><dt>예약 시간</dt><dd>${reservationTime}</dd></div>
    ${order?.holdId ? `<div><dt>결제 기한</dt><dd>${seoulDeadline.format(order.expiresAt)} KST</dd></div>` : ''}
    <div class="total"><dt>예약금</dt><dd>${price}</dd></div>
  </dl></section>`;
}

function checkout(order, widgetKey, remainingMs) {
  const mcp = Boolean(order?.holdId);
  const statusPath = mcp ? '/mcp-checkout/status?orderId=' + order.orderId : null;
  const orderName = (order?.stationName ?? sampleStation).slice(0, 90) + ' 예약금';
  return page('충전 예약 결제', orderSummary(order) + (widgetKey && order ? `
    <section class="card"><h2>결제 수단</h2>
      <p class="status" id="widget-status" role="status">결제 위젯을 불러오는 중입니다.</p>
      <div id="payment-method"></div><div id="agreement"></div>
      <button id="pay" type="button" disabled>${price} 결제하기</button>
      <noscript>결제 위젯을 사용하려면 자바스크립트를 켜 주세요.</noscript>
    </section>
    <script>const checkoutDeadline = performance.now() + ${remainingMs ?? 0};</script>
    <script src="https://js.tosspayments.com/v2/standard"></script>
    <script>
      const button = document.getElementById('pay');
      const status = document.getElementById('widget-status');
      const statusPath = ${JSON.stringify(statusPath)};
      let expired = false;
      function expire() {
        expired = true;
        button.disabled = true;
        status.textContent = '임시 확보가 만료되었습니다. MCP에서 시간대를 다시 선택해 주세요.';
      }
      if (statusPath) setTimeout(expire, Math.max(0, checkoutDeadline - performance.now()));
      async function mount() {
        const toss = TossPayments(${JSON.stringify(widgetKey)});
        const widgets = toss.widgets({ customerKey: TossPayments.ANONYMOUS });
        await widgets.setAmount({ currency: 'KRW', value: ${amount} });
        const [methods] = await Promise.all([
          widgets.renderPaymentMethods({ selector: '#payment-method', variantKey: 'DEFAULT' }),
          widgets.renderAgreement({ selector: '#agreement', variantKey: 'AGREEMENT' }),
        ]);
        if (expired) return;
        button.disabled = false;
        status.textContent = '';
        button.addEventListener('click', async () => {
          button.disabled = true;
          status.textContent = '';
          try {
            if (statusPath) {
              const availability = await fetch(statusPath, { cache: 'no-store' });
              if (availability.status === 410) return expire();
              if (!availability.ok) throw new Error('결제 상태를 확인할 수 없습니다.');
              if (expired) return;
            }
            const selected = methods.getSelectedPaymentMethod();
            if (selected?.method !== 'CARD' || selected.card?.easyPay) {
              status.textContent = '신용·체크카드를 선택해 주세요.';
              return;
            }
            await widgets.requestPayment({
              orderId: ${JSON.stringify(order.orderId)},
              orderName: ${JSON.stringify(orderName).replaceAll('<', '\\u003c')},
              successUrl: location.origin + '/success',
              failUrl: location.origin + ${JSON.stringify(mcp ? '/fail?mcp=1' : '/fail')},
            });
          } catch {
            if (!expired) status.textContent = '결제 요청을 완료하지 못했습니다. 결제 수단과 약관을 확인해 주세요.';
          } finally {
            button.disabled = expired;
          }
        });
      }
      mount().catch(() => {
        if (!expired) status.textContent = '결제 위젯을 불러오지 못했습니다. 연결과 토스페이먼츠 주문서형 테스트 설정을 확인해 주세요.';
      });
    </script>` : `
    <section class="card"><h2>결제 설정 필요</h2>
      <p class="message">프로젝트의 <code>.env</code>에 주문서형 테스트 키
      <code>TOSS_CLIENT_KEY</code>와 <code>TOSS_SECRET_KEY</code>를 설정한 뒤 서버를 다시 실행해 주세요.</p>
    </section>`));
}

function resultPage(title, message, details = '', showBack = true) {
  return page(title, `<section class="card"><h2>처리 결과</h2><p class="message">${message}</p>
    ${details}${showBack ? '<a class="back" href="/">주문 페이지로 돌아가기</a>' : ''}</section>`);
}

function sessionFrom(request) {
  return request.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${sessionCookie}=([a-f0-9-]{36})(?:;|$)`))?.[1];
}

function completed(order) {
  return resultPage('결제 승인 완료', '3,000원 카드 결제가 승인되어 시연 예약이 확정되었습니다.',
    orderSummary(order), !order?.holdId);
}

function expiredCheckout() {
  return resultPage('임시 확보 만료', 'MCP에서 시간대를 다시 선택해 주세요.', '', false);
}

export function createCheckoutServer({
  holdStore = openHoldStore(), now = Date.now, provider = toss, widgetKey = keysReady ? clientKey : undefined,
} = {}) {
  const orders = new Map();
  const findOrder = orderId => orders.get(orderId) ?? holdStore.getOrder(orderId);
  const payments = createPaymentService({
    now,
    findOrder: async orderId => findOrder(orderId),
    confirmPayment: request => provider('/confirm', {
      body: request,
      idempotencyKey: createHash('sha256').update(JSON.stringify(request)).digest('hex'),
    }),
    getPayment: paymentKey => provider('/' + encodeURIComponent(paymentKey)),
    refundPayment: ({ paymentKey, amount }) => provider('/' + encodeURIComponent(paymentKey) + '/cancel', {
      body: { cancelAmount: amount, cancelReason: '충전 예약 시연 주문 확정 실패' },
      idempotencyKey: createHash('sha256').update('refund:' + paymentKey).digest('hex'),
    }),
    confirmBooking: async ({ orderId, paymentKey }) => {
      const sample = orders.get(orderId);
      if (sample) sample.confirmedPaymentKey = paymentKey;
      else holdStore.confirm(orderId, paymentKey, now());
    },
    flagRefundForReview: async ({ orderId }) => {
      const sample = orders.get(orderId);
      if (sample) sample.status = 'refund_review_required';
      else holdStore.flagRefundForReview(orderId);
    },
  });

  return createServer(async (request, response) => {
    const headers = {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    };
    const send = (status, html) => response.writeHead(status, headers).end(html);
    const setSession = session => {
      headers['Set-Cookie'] = `${sessionCookie}=${session}; HttpOnly; SameSite=Lax; Path=/`;
    };

    try {
      const url = new URL(request.url, 'http://localhost');
      const session = sessionFrom(request);
      const orderId = url.searchParams.get('orderId');
      if (request.method !== 'GET') {
        headers.Allow = 'GET';
        return send(405, resultPage('지원하지 않는 요청', '주문 페이지에서 다시 시도해 주세요.'));
      }
      if (url.pathname === '/') {
        if (!widgetKey) return send(200, checkout());
        const checkoutSession = session ?? randomUUID();
        const sampleOrderId = randomUUID();
        const order = { checkoutSession, bookingId: randomUUID(), orderId: sampleOrderId, amount, heldAt: now() };
        orders.set(sampleOrderId, order);
        setSession(checkoutSession);
        return send(200, checkout(order, widgetKey));
      }
      if (url.pathname === '/mcp-checkout' || url.pathname === '/mcp-checkout/status') {
        const order = holdStore.getOrder(orderId ?? '');
        const currentTime = now();
        if (url.pathname.endsWith('/status')) {
          const active = widgetKey && session && order?.checkoutSession === session &&
            !order.confirmedPaymentKey && currentTime < order.expiresAt;
          return send(active ? 204 : 410);
        }
        if (!order) return send(404, resultPage('결제 링크 확인 필요', 'MCP에서 발급한 결제 링크로 열어 주세요.', '', false));
        if (order.confirmedPaymentKey && session === order.checkoutSession) return send(200, completed(order));
        if (currentTime >= order.expiresAt) return send(410, expiredCheckout());
        if (!widgetKey) return send(200, checkout(order));
        const checkoutSession = session ?? randomUUID();
        const opened = holdStore.openCheckout(orderId, checkoutSession, now());
        const remainingMs = order.expiresAt - now();
        if (remainingMs <= 0) return send(410, expiredCheckout());
        if (!opened) {
          return send(409, resultPage('결제 창을 열 수 없습니다', '결제를 처음 연 브라우저에서 다시 확인해 주세요.', '', false));
        }
        setSession(checkoutSession);
        return send(200, checkout(order, widgetKey, remainingMs));
      }
      if (url.pathname === '/fail') {
        const code = escape(url.searchParams.get('code') ?? '');
        const message = escape(url.searchParams.get('message') ?? '');
        return send(200, resultPage('결제 실패', '예약은 확정되지 않았습니다.', `
          <dl class="reason"><div><dt>오류 코드</dt><dd>${code}</dd></div>
          <div><dt>오류 메시지</dt><dd>${message}</dd></div></dl>`, !url.searchParams.has('mcp')));
      }
      if (url.pathname === '/success') {
        if (!widgetKey) return send(503, resultPage('결제 설정 필요', '주문서형 테스트 키를 설정한 뒤 다시 시작해 주세요.', '', false));
        const order = orderId && findOrder(orderId);
        const paymentKey = url.searchParams.get('paymentKey');
        const valid = order && session === order.checkoutSession && paymentKey && paymentKey.length <= 200 &&
          url.searchParams.get('amount') === String(amount);
        const result = valid ? await payments.handleApproval({
          bookingId: order.bookingId, orderId, paymentKey, amount,
        }) : { status: 'rejected' };
        const showBack = Boolean(order && !order.holdId);
        if (result.status === 'completed') return send(200, completed(order));
        if (result.status === 'refunded') {
          return send(200, resultPage('결제 취소 완료', '예약은 확정되지 않았습니다. 승인된 3,000원을 전액 취소했습니다.', '', showBack));
        }
        if (result.status === 'refund_review_required') {
          return send(200, resultPage('환불 확인 필요', '예약은 확정되지 않았습니다. 환불 결과는 운영자 확인이 필요합니다.', '', showBack));
        }
        return send(400, resultPage('결제 승인 검증 실패', '주문 정보 또는 승인 응답을 확인할 수 없어 예약은 확정되지 않았습니다.', '', showBack));
      }
      return send(404, resultPage('페이지를 찾을 수 없습니다', '주문 페이지로 돌아가 주세요.'));
    } catch {
      return send(502, resultPage('결제 승인 확인 실패', '이 페이지를 새로고침해 다시 확인해 주세요.', '', false));
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createCheckoutServer().listen(checkoutPort, '127.0.0.1', () => {
    console.log(`결제 위젯 시연 · http://localhost:${checkoutPort}`);
  });
}
