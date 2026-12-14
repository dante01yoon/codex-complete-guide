# 하네스 구성

## 훅과 작업 규칙

Codex 훅의 실행 시점과 제한 시간은 [훅 설정](../.codex/hooks.json)에, 각 이벤트의 동작은 [하네스 스크립트](../.codex/harness.mjs)에 정의돼 있다.

| 구성 | 실행 시점 또는 위치 | 동작 |
| --- | --- | --- |
| `UserPromptSubmit` | 사용자 입력 제출 시, 제한 5초 | 토스페이먼츠 운영 키 패턴이 포함된 입력을 차단하고 테스트 키 사용을 안내한다. |
| `PreToolUse` | 도구 실행 전, 제한 5초 | 도구 입력에 운영 키 패턴이 있으면 차단한다. 테스트 작성 스위치가 꺼져 있으면 `apply_patch`로 보호 경로를 수정하거나 보호 경로와 관련된 `Bash` 명령 중 읽기 전용으로 인식되지 않는 명령을 차단한다. |
| 테스트 작성 스위치 | `.codex/TEST_WRITING` | 사용자가 일반 파일을 두면 테스트 수정 차단이 해제된다. 보호 경로는 `tests/`와 스위치 파일이며, 스위치 파일은 [Git 추적에서 제외](../.codex/.gitignore)된다. 운영 키 차단은 스위치가 켜져도 적용된다. |
| `Stop` | Codex 종료 시, 훅 제한 110초 | 저장소 루트에서 `npm run test`와 `npm run typecheck`를 순차 실행한다. 명령별 제한은 45초다. `.codex/TEST_WRITING` 스위치가 켜져 있으면 실패해도 종료를 차단하지 않고 시스템 메시지로 결과만 알린다. 스위치가 꺼져 있을 때 첫 검사 실패 시 종료를 차단하고 한 번의 수정 기회를 안내하며, 이미 종료 훅으로 이어진 상태에서 다시 실패하면 시스템 메시지로 실패를 알린다. 실패 출력에서 운영 키 패턴을 가린다. |
| 작업 중단 및 정책 확인 | [AGENTS.md](../AGENTS.md#작업을-중단하고-확인할-때) | 에이전트는 훅에 차단되거나 동일 테스트 케이스가 세 번 연속 실패하면 중단하고 사용자에게 알린다. 정책상 테스트 변경이 필요하면 기대값과 변경안을 먼저 묻고 답변을 기다린다. 세 번 연속 실패 여부는 에이전트가 실행 결과를 바탕으로 판단한다. |

## 실행 명령과 테스트 범위

| 구성 | 명령 또는 파일 | 검증 범위 |
| --- | --- | --- |
| 실행 환경 | [package.json](../package.json), [package-lock.json](../package-lock.json) | Node.js 24.x, npm, TypeScript, Vitest를 사용한다. |
| 단위 테스트 | `npm run test` (`vitest run`) | 예약 규칙을 화면 실행 없이 검사한다. 아래 세 파일의 테스트가 포함된다. |
| 타입 검사 | `npm run typecheck` (`tsc --noEmit`) | [tsconfig.json](../tsconfig.json)의 `strict` 설정으로 `src/`와 `tests/`의 TypeScript를 검사한다. |
| 예약 시간과 충돌 | [booking-rules.test.ts](../tests/booking/booking-rules.test.ts) | 같은 충전기의 확정 예약과 시간 겹침, 인접 예약, 충전기 식별, 자정 경계, 시작 시각과 예약 길이, 시작 시각의 168시간 경계를 검증한다. |
| 운전자 취소 환불액 | [driver-cancellation-refund.test.ts](../tests/booking/driver-cancellation-refund.test.ts) | 시작 120분·30분 전 경계와 시작 시각 전후의 3,000원·1,500원·0원 판정을 검증한다. |
| 일반 예약 체크인 | [regular-check-in-time.test.ts](../tests/booking/regular-check-in-time.test.ts) | 시작 10분 전과 시작 후 15분 경계에서 체크인 가능 여부를 검증한다. |

기능별 통합 시나리오는 [확인 기준](../ACCEPTANCE_CRITERIA.md)에 있다. 위 단위 테스트는 규칙 함수의 반환값을 검증하며, 결제·환불 API 호출과 서버의 예약 상태 전이는 별도의 통합 시나리오에서 확인한다.

## 화면 검사

Node.js 24와 Google Chrome이 설치된 환경에서 저장소 루트에서 실행한다.

```sh
npm ci
npm run ui:check
```

검사 명령은 임시 로컬 포트로 개발 서버를 띄우고 Chrome에서 첫 화면을 390×844와 1440×900으로 각각 캡처한다. 명령이 끝나면 브라우저와 임시 서버가 종료된다. 이미 실행 중인 화면을 검사하려면 URL을 넘긴다. 내 예약을 직접 열려면 `npm run dev`를 실행하고 `http://127.0.0.1:4173/`에 접속한다.

```sh
npm run ui:check -- http://127.0.0.1:4173/
```

크기별 HTTP 상태, 브라우저 오류와 콘솔 로그 건수가 터미널에 표시된다. 출력된 임시 폴더에 `mobile.png`, `desktop.png`, `report.json`이 저장된다. 보고서에는 캡처까지 기록한 콘솔 메시지, JavaScript 예외, 네트워크 요청 실패와 HTTP 4xx·5xx 내역이 담긴다. 탐색이나 캡처가 실패하거나 브라우저·콘솔 오류가 기록되면 명령은 종료 코드 1을 반환한다. 콘솔 경고는 요약과 보고서에서 확인할 수 있다.

## 화면 코드 린트

`npm run lint`로 `src/ui/` 아래의 JS·TS·JSX·TSX와 현재 데모 화면 `demo/app.js`를 검사한다. 특정 파일만 확인하려면 `npm run lint -- 경로`를 실행한다.

| 규칙 | 위반 예 | 수정 방법 |
| --- | --- | --- |
| `server-clock` | `Date.now()`, `new Date()`, `window.Date()` | 서버 응답에서 받은 현재 시각을 사용한다. 서버 시각의 표시 형식을 바꾸려면 `new Date(serverNow)`처럼 값을 명시한다. |
| `booking-calculation` | `refundWon - feeWon`, `startsAt - serverNow`, `date.setMinutes(30)` | [예약 규칙 모듈](../src/booking/booking-rules.ts)에서 계산하고 서버가 보낸 결과를 화면에 표시한다. `Intl.NumberFormat` 등으로 표시 형식을 바꿀 수 있다. |

위반하면 파일·줄·열, 규칙 이름, 금지 이유와 수정 방법을 출력하고 종료 코드 1을 반환한다. 금액·시각 산술은 `refundWon`, `startsAt`, `durationMs` 같은 이름과 `getTime()` 사용으로 식별한다. 여러 함수나 별칭을 거쳐 전달되는 값의 출처까지 추적하지는 않는다.

## 내 예약 브라우저 테스트

Chrome에서 세 독립 시연의 환불액, 확인 창의 돌아가기, 취소 확정과 중복 취소 제한을 확인한다.

```sh
npm exec -- vitest run --config tests/ui/vitest.config.ts
```

모의 취소 상태는 브라우저 세션별로 서버 메모리에 저장한다. 개발 서버를 재시작하면 초기 상태로 돌아간다.
