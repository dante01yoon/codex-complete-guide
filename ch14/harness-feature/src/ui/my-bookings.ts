import { demoReservations } from '../booking/demo-reservations.ts';

type Reservation = typeof demoReservations[number];
const amount = new Intl.NumberFormat('ko-KR');
const seoulTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function appointment({ startsAt, endsAt }: Reservation) {
  return `${seoulTime.format(startsAt)}–${seoulTime.format(endsAt)} KST`;
}

function card(booking: Reservation, cancelled: boolean) {
  const { id, station, remaining: { hours, minutes }, refundWon } = booking;
  const timeLabel = [hours && `${hours}시간`, minutes && `${minutes}분`, '남음'].filter(Boolean).join(' ');
  return `<section id="booking-${id}" class="booking${cancelled ? ' cancelled' : ''}" aria-labelledby="time-${id}" tabindex="-1">
    <div class="booking-info">
      <span class="plug" aria-hidden="true">${plug}</span>
      <div>
        <h2 id="time-${id}" class="remaining">${timeLabel}</h2>
        <p class="station">${station}</p>
        <div class="meta"><span>${appointment(booking)}</span><span class="status">${cancelled ? '예약 취소됨' : '예약 확정'}</span></div>
      </div>
    </div>
    <div class="booking-action">
      <p class="refund"><span>${cancelled ? '모의 환불액' : '예상 환불액'}</span> <strong>${amount.format(refundWon)}원</strong></p>
      ${cancelled ? '' : `<button class="outline" type="button" data-confirm-dialog="confirm-${id}" aria-haspopup="dialog">모의 취소</button>`}
    </div>
  </section>`;
}

function confirmation(booking: Reservation) {
  const { id, station, refundWon } = booking;
  return `<dialog id="confirm-${id}" aria-labelledby="title-${id}" aria-describedby="note-${id}">
    <form method="post" action="/reservations/${id}/cancel">
      <div class="dialog-top">
        <h2 id="title-${id}">예약을 모의 취소할까요?</h2>
        <button class="dialog-close" type="submit" formmethod="dialog" aria-label="닫기">×</button>
      </div>
      <p class="station">${station}</p>
      <p class="dialog-time">${appointment(booking)}</p>
      <p class="dialog-refund"><span>예상 환불액</span> <strong>${amount.format(refundWon)}원</strong></p>
      <p id="note-${id}" class="dialog-note">시연용 예약이며 실제 결제는 변경되지 않습니다.</p>
      <div class="dialog-actions">
        <button class="outline" type="submit" formmethod="dialog" autofocus>돌아가기</button>
        <button class="danger" type="submit">취소 확정</button>
      </div>
    </form>
  </dialog>`;
}

const bolt = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.3 2 5 13.3h6L10.7 22 19 10.7h-6z" fill="currentColor"/></svg>';
const plug = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M17 8v11m14-11v11M24 34v8" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M12 18h24v4a12 12 0 0 1-24 0z" fill="currentColor"/></svg>';

export function renderMyBookings(cancelled: ReadonlySet<string>) {
  return `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="icon" href="data:,">
    <link rel="stylesheet" href="/my-bookings.css">
    <script type="module" src="/my-bookings.js"></script>
    <title>내 예약 | 서울 전기차 충전</title>
  </head>
  <body>
    <header class="topbar"><div class="wrap bar-content">
      <span class="brand"><span class="brand-mark">${bolt}</span>서울 전기차 충전</span>
      <span class="mode">시연 모드</span>
    </div></header>
    <main class="wrap">
      <h1>내 예약</h1>
      <p class="intro">예약 정보를 확인하고 취소 시 환불액을 미리 확인하세요.</p>
      <p class="notice"><span class="info" aria-hidden="true">i</span>세 예약은 각각 독립된 모의 취소 시나리오입니다.</p>
      <div class="bookings">${demoReservations.map((booking) => card(booking, cancelled.has(booking.id))).join('')}</div>
    </main>
    ${demoReservations.filter(({ id }) => !cancelled.has(id)).map(confirmation).join('')}
  </body>
</html>`;
}
