# 15장 실행과 검증을 반복하는 루프 엔지니어링

『코덱스 완벽 가이드』 2판 15장 실습 자료입니다. `GPT-6.2-Sol(medium)`과 개정 14장 결과물(`src/booking/`, `tests/booking/`, 루트 `PRD.md`·`ACCEPTANCE_CRITERIA.md`·`TASKS.md`·`OPEN_QUESTIONS.md`, 단일 훅 `.codex/harness.mjs` 및 `.codex/TEST_WRITING` 스위치)을 기반으로 진행했습니다.

`ev-booking/`은 `[실습 15]`를 마친 상태입니다(단위 테스트 **84개** 통과, `tsc --noEmit` 통과).

| 파일 | 내용 |
|---|---|
| `ev-booking/scripts/loop.sh`, `scripts/loop.mjs`, `docs/loop.md` | `codex exec`로 구현하고 수정 직후 `npm test`·`npm run typecheck`로 판정하는 반복 루프. `bash scripts/loop.sh "작업 설명"`. 시작 전 `.codex/TEST_WRITING` 꺼짐·보호 파일(`tests/`, `.codex/`, `AGENTS.md`, `package.json`, `tsconfig.json`; 별도 `vitest.config.ts`가 있는 프로젝트는 함께 추가) 미커밋 변경 확인. 최대 5바퀴, 20분, 같은 테스트 3바퀴 연속 실패, 보호 파일 변경, `PreToolUse` 차단 시 중단. 기록은 `artifacts/loops/`에 저장 |
| `ev-booking/src/booking/payment.ts` | 결제 승인 요청 검증, 승인·웹훅 결과 반영(중복 보호, 재시작 후 중복 웹훅 보호, 만료 후 조회 완료 차단, 늦은 승인 환불, 3회 재시도 포함) |
| `ev-booking/src/booking/booking-rules.ts` | 예약·환불·체크인 기본 규칙과 노쇼 자동 취소·대기자 순차 승계 규칙(15분·10분·30분 경계, 승계 결제 중복 승인 보호 포함) |
| `ev-booking/tests/booking/` | 기존 33개 + 결제 승인·웹훅 25개(초기 23 + 리뷰 회귀 2) + 노쇼·대기자 승계 26개(초기 25 + 리뷰 회귀 1) = 총 **84개** 테스트(완성본) |
| `baseline/tests/booking/` | 본문 `56 → 81 → 84` 흐름을 그대로 재현할 때 쓰는 단계별 기준 테스트 파일. `payment-approval-webhook.test.ts`(23개, 03단계 레드 확인 뒤 스위치를 끄고 커밋하기 전에 `tests/booking/`으로 복사해 함께 커밋 → 05단계에서 기존 33개와 합쳐 **56개**), `no-show-waitlist.test.ts`(25개, 06단계 레드 확인 뒤 스위치를 끄고 커밋하기 전에 `tests/booking/`으로 복사해 함께 커밋 → 합쳐 **81개**). 커밋 뒤에 복사하면 `loop.mjs`가 `tests/` 미커밋 변경(`protected_change`)으로 바로 중단합니다. 03단계 프롬프트로 직접 생성한 19개로 진행하면 05단계 **52개**가 정상 |
| `ev-booking/.codex/harness.mjs`, `hooks.json` | 14장에서 만든 단일 훅 스크립트와 `.codex/TEST_WRITING` 스위치(`nl`·`wc`·`grep`·`git log` 읽기 명령 허용 보완 포함, `sed -n`은 숫자 범위 출력만 허용) |
| `ev-booking/scripts/toss-auth-probe.mjs` | 토스페이먼츠 테스트 서버 연결 확인(없는 결제로 승인 API를 한 번 호출, 키 출력 금지) |
| `ev-booking/src/demo/server.mjs` | 토스페이먼츠 결제 위젯 시연 서버(`node src/demo/server.mjs`, `127.0.0.1:5180`) |
| `ev-booking/demo/server.mjs` | 루프 기록 화면(`node demo/server.mjs`, `127.0.0.1:5181`). `artifacts/loops/`를 읽으므로 루프를 한 번 이상 돌린 뒤 실행 |
| `examples/` | 15.4 가장 단순한 루프(`loop-min.sh`, `format.test.ts`), 15.6 워크트리 후보 비교(`compare.sh`, `notice.test.ts`) — 본 `ev-booking`이 아니라 복사본이나 워크트리에서만 실행 |
| `prompts.md` | 15장에서 보낸 요청 프롬프트 |

## 사용 방법

- `.env`에 토스페이먼츠 공개 테스트 키를 `TOSS_CLIENT_KEY`, `TOSS_SECRET_KEY`로 넣습니다(`test_gck_docs_`, `test_gsk_docs_`). 실제 키(`live_`)는 쓰지 마세요.
- **기준 쓰기**: 테스트를 작성·수정할 때만 `touch .codex/TEST_WRITING`으로 스위치를 켜고, 사람이 확인한 뒤 `rm .codex/TEST_WRITING`으로 끄고 커밋합니다.
- **기준 잠그고 구현**: 스위치가 꺼지고 테스트가 커밋된 상태에서 `bash scripts/loop.sh "작업 설명"`을 실행합니다.
- 카드사 인증 화면은 국내 네트워크에서만 열리는 경우가 있습니다.
- `scripts/toss-auth-probe.mjs`는 토스가 `NOT_FOUND_PAYMENT` 또는 `NOT_FOUND_PAYMENT_SESSION`(404)을 돌려주면 키 인증이 통과한 것으로 판정합니다. 책을 쓸 때는 `NOT_FOUND_PAYMENT_SESSION`이 나왔습니다.
- 본문 10단계에서 코덱스가 만드는 결제 시연 서버의 파일 이름은 실행마다 다를 수 있습니다(책의 실행에서는 `src/payment-demo/server.ts`). 이 저장소의 참고 구현은 `src/demo/server.mjs`이며 같은 5180 포트, 같은 결제 위젯·실패 화면 흐름을 보여 줍니다. 16장으로 이어 갈 때는 이 파일과 `ch16/ev-booking/data/sample`을 복사해 쓸 수 있습니다.
