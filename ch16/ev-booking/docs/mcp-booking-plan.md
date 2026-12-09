# MCP 충전 예약 RED 계획

## 범위와 확인 기준

작업 ID는 **T05 예약 시간 선택과 임시 확보**다. [작업 목록](../TASKS.md)에 MCP 전용 ID가 없어 T05의 확인 기준 3.1·3.2·10.2를 적용한다. 조회에는 확인 기준 2.2와 [PRD의 차량 커넥터 대응표](../PRD.md#차량-커넥터-대응표)를 참고한다. 반경 1km와 터미널 승인 후 링크 발급은 이번 요청에서 확정한 MCP 진입점의 조건이다. MCP는 `hold_charger`를 호출한 시점부터 10분을 센다. PRD의 웹 시나리오에서는 결제창을 열 때 임시 확보가 시작된다. [확인 기준](../ACCEPTANCE_CRITERIA.md)

T05의 선행 작업 T02·T03·T04는 작업 목록에서 미완료 상태다. 이번에는 충전기 픽스처, 주입한 서버 시계, 임시 작업 폴더, 결제 링크 발급 대역을 사용해 MCP 계약을 먼저 검증한다. 실제 충전소 스냅샷 연결, 운전자 인증 및 시연용 시계 운영에는 Q01~Q04의 관련 답변과 선행 작업이 필요하다. 결제 승인과 예약 확정은 T06의 확인 기준 3.3·3.4에서 다룬다. [구현 전 확인 항목](../OPEN_QUESTIONS.md)

## 요청 흐름과 계약

“강남역 근처 DC콤보 충전기 내일 오후 3시에 30분 예약해 줘”에서 모델은 서울 시간 기준으로 ‘내일’을 해석한다. 테스트가 고정한 시연 시각은 2026-12-09 09:00 KST다. 모델이 두 도구에 넘길 시작 시각은 `2026-12-10T15:00:00+09:00`이고 예약 길이는 `30`분이다.

1. `search_chargers({ place, connector, startsAt, durationMinutes })`는 장소 기준 거리가 1,000m 이하인 호환 충전기 중 요청 시간에 예약 가능한 항목을 `chargers`로 반환한다. 커넥터 값은 `CCS1`을 사용한다. 거리는 장소별 후보를 제공하는 데이터 어댑터에서 계산하며, 1,000m 필터는 도구에서 적용한다.
2. `hold_charger({ chargerId, startsAt, durationMinutes })`는 현재 시계와 최신 예약 상태를 기준으로 시간을 검증하고 슬롯을 임시 확보한다. 성공 결과에 `holdId`, 예약의 `startsAt`·`endsAt`, `expiresAt`을 담는다. 같은 충전기의 겹치는 요청은 유효한 점유가 끝날 때까지 거절한다.
3. 사용자가 터미널에서 `npm run approve -- <holdId>`를 실행하면 `.codex/approvals/<holdId>.json`이 생성된다. JSON의 `holdId`는 요청한 점유와 일치해야 한다. CLI와 링크 도구는 같은 작업 루트를 사용한다. 테스트에서는 도구 생성 시 `workspaceRoot`를 전달하고 CLI 환경에 `EV_BOOKING_WORKSPACE_ROOT`를 지정한다. 평상시 기본값은 프로젝트 루트다.
4. `request_payment_link({ holdId })`는 서버 시각이 점유 만료보다 이르고 해당 점유의 승인 JSON이 유효할 때만 3,000원 테스트 결제용 링크를 발급해 `paymentUrl`로 반환한다. 승인 파일이 없거나 해당 점유에 대한 기록이 아니면 `APPROVAL_REQUIRED`로 응답한다. 만료 정각부터 `HOLD_EXPIRED`로 응답한다. 거절 시 결제 링크 발급기를 호출하지 않는다. 모델 인자의 `approved` 값에는 승인 권한이 없다.

테스트는 `src/mcp/booking-server.ts`의 `createBookingMcp({ now, workspaceRoot, findChargers, issuePaymentLink })`가 반환하는 `callTool(name, args)`를 사용한다. `findChargers(place)`는 거리와 커넥터 정보가 포함된 후보를 반환하고, `issuePaymentLink({ holdId, amount })`는 링크 문자열을 반환한다. 세 도구는 성공 시 `ok: true`와 결과 필드를, 실패 시 `ok: false`와 `code`를 반환한다. 이 진입점은 MCP 등록과 같은 도구 핸들러를 사용한다. `APPROVAL_REQUIRED`와 위 입력·응답 필드명은 테스트 계약을 위해 정한 인터페이스다.

## RED 테스트

| 확인 기준 | 입력 | 기대 결과 |
| --- | --- | --- |
| 2.2 및 검색 반경 | 강남역 기준 CCS1 999m·1,000m·1,001m, 호환되지 않는 커넥터 200m | 999m와 1,000m의 호환 충전기만 반환 |
| 3.1 및 `INVALID_TIME` | 서버 09:00 KST에 당일 08:30 또는 09:00 시작 요청 | 조회와 점유에서 `INVALID_TIME` |
| 3.1·3.2 | 09:00에 다음 날 15:00~15:30 점유 | 점유 ID와 예약 시간 반환, `expiresAt`은 당일 09:10:00 |
| 3.2 | 같은 충전기와 시간을 09:09:59.999에 조회하고 09:09:59.999와 09:10:00에 다시 점유 요청 | 직전에는 검색에서 제외하고 점유를 거절, 정각에는 새 점유 성공 |
| MCP 승인 파일 | 유효한 점유에 파일 없이 요청하거나 `approved: true` 전달 | `APPROVAL_REQUIRED`, 발급기 호출 0회 |
| MCP 승인 파일 | 다른 점유의 ID가 들어 있는 JSON을 대상 파일명으로 저장 | `APPROVAL_REQUIRED`, 발급기 호출 0회 |
| MCP 승인 파일 및 시간 경계 | 터미널 명령으로 파일을 만든 뒤 같은 점유로 09:09:59.999에 요청 | CLI가 올바른 경로에 JSON을 생성하고 발급기가 3,000원 링크를 반환 |
| 3.2 및 `HOLD_EXPIRED` | 유효한 승인 JSON이 있지만 09:10:00.000 또는 09:10:00.001에 요청 | `HOLD_EXPIRED`, 발급기 호출 0회 |

이번 변경은 이 문서와 `tests/mcp/booking-mcp.test.ts`다. 사용자 확인 뒤 예상하는 구현 경로는 `src/mcp/booking-server.ts`, MCP 전송 진입점, `src/mcp/approve.ts`, 그리고 `npm run approve`를 등록할 `package.json`이다. 승인 파일의 읽기와 쓰기는 같은 경로 계산을 사용한다. 예약 시각과 길이는 기존 `src/booking/booking-rules.ts`의 `isBookingTimeAvailable`을 재사용할 수 있다.

## 실행 결과

`npm run test -- tests/mcp/booking-mcp.test.ts`를 한 번 실행했다. 종료 코드 1, 테스트 12개 실패를 관찰했다.

- **FAIL** 승인 명령 등록 테스트는 `package.json`의 `scripts.approve`에 비어 있지 않은 문자열을 기대했다. 첫 단언에서 실제 값은 `undefined`였다.
- **FAIL (준비 단계)** 나머지 11개는 `src/mcp/booking-server.js`에 해당하는 모듈을 불러오지 못했다. 도구 응답 단언과 터미널 승인 명령 실행까지 도달하지 못했다.
- **NOT_RUN** MCP 전송, 실제 충전기 데이터와 결제 연동, 전체 테스트 및 타입 검사는 구현 단계 검증으로 남겼다.

테스트를 사용자에게 인계하고 구현 전 대기한다.
