# 16장 여러 에이전트의 협업을 설계하는 그래프 엔지니어링

이 폴더는 15장 최종 상태(`src/booking/`, `tests/booking/`, 루트 `PRD.md`·`ACCEPTANCE_CRITERIA.md`·`TASKS.md`·`OPEN_QUESTIONS.md`, `.codex/harness.mjs`, `.codex/TEST_WRITING`, 기본 테스트 84개) 위에서 `GPT-6.2-Sol(medium)`(별도 읽기 전용 리뷰 `codex exec -p review --sandbox read-only`, 4장 `~/.codex/review.config.toml` 프로필 기준)으로 16장 01~04 및 05~09를 실행한 참고 구현입니다.

## 15장 폴더에서 16장으로 이어서 시작하기
15장을 직접 따라 한 내 `ev-booking` 폴더에서 16장을 이어 간다면 아래 세 가지를 먼저 맞춥니다.
1. **결제 시연 서버**: 15장 10에서 만든 시연 서버 파일 이름(예: `src/payment-demo/server.ts`)이 책의 참고 경로와 다르다면, `ch15/ev-booking/src/demo/server.mjs`를 내 폴더의 `src/demo/server.mjs`로 복사하고 `package.json`의 `scripts`에 `"checkout": "node src/demo/server.mjs"`를 추가합니다(내 15장 서버 파일을 그대로 쓰고 싶다면 16.3의 `demo_copy_checker.toml`과 04·09의 경로를 내 파일 경로로 맞춰 씁니다).
2. **강남역 충전소 샘플 데이터**: `ch16/ev-booking/data/sample/` 폴더를 내 `ev-booking/data/sample/`로 복사합니다.
3. **16.2~16.3 연습용 복사본(`ev-booking-16-2`)**: `[실습 16]` 폴더와 섞이지 않도록 `ev-booking`의 상위 폴더에서 15장 최종 `ev-booking`을 옆 폴더 `ev-booking-16-2`로 복사해 커스텀 에이전트 연습에 씁니다(`cp -R ev-booking ev-booking-16-2`).

## 충전소 예제 데이터 안내
충전소 데이터는 `ch16/ev-booking/data/sample`에 강남역 주변만 잘라 넣어 두었습니다(`dashboard.json`, `stations.json`, `status.json`). API 키 없이 이 데이터로 따라 하면 책과 같은 검색 결과(1km 이내 CCS1/DC콤보 47기, 예약 조건 충족 28기, 가장 가까운 충전기 `서울시 서초구 DF타워` 03번, `PI:PI204168:03`, 약 260m)가 나옵니다. 11장 원본 전체 데이터를 쓰고 싶을 때만 `EV_BOOKING_DATA_DIR` 환경 변수로 폴더 경로를 지정하세요. 점유 DB 위치를 바꾸고 싶을 때만 `EV_BOOKING_DEMO_HOLD_DB`를 선택해 지정합니다.

## 주요 구성
- `prompts.md` — 본문에서 실제로 보낸 `[나]` 프롬프트 및 별도 읽기 전용 리뷰 명령 목록
- `examples/booking_rule_checker.toml` — 16.2 커스텀 에이전트 실습용 읽기 전용 검토 에이전트 예시(15장 `ev-booking` 복사본의 `.codex/agents/`에 넣어 사용)
- `examples/demo_copy_checker.toml` — 16.3 디스패처 실습용 두 번째 커스텀 에이전트 예시(`booking_rule_checker.toml`과 함께 `.codex/agents/`에 넣어 사용)
- `ev-booking/.codex/agents/{ev_planner,ev_test_writer,ev_implementer,ev_reviewer}.toml`: 필수 필드(`name`, `description`, `developer_instructions`)와 모델 지정(`ev_reviewer`만 `GPT-6.2-Astra`·`high`, `sandbox_mode` 미사용; 서브에이전트는 부모 권한을 물려받으므로 진짜 읽기 전용 리뷰는 04처럼 별도 `codex exec --sandbox read-only` 세션에서 실행하며, `codex exec`는 `ev_reviewer.toml`을 자동으로 불러오지 않으므로 명령 옵션 또는 `-p` 프로필로 모델과 추론 수준을 지정함)
- `ev-booking/.codex/harness.mjs`: 14장 테스트 보호(스위치 ON 시 Stop 훅 비차단 `systemMessage`) + 16장 `.codex/approvals` 쓰기 및 `npm run approve` 실행 거부 추가(로컬 문자열 검사 보조 장치이며 `node src/mcp/approve.ts` 직접 실행 우회는 서버 측 권한 분리로 막아야 함)
- `ev-booking/.codex/config.toml`: `ev_booking` MCP 서버 등록 예시(`/내경로/ev-booking`을 내 폴더 경로로 바꿔 사용, `request_payment_link`에 `approval_mode = "prompt"`)
- `ev-booking/data/sample/`: 강남역 반경 약 1.5km 충전소 스냅샷(`dashboard.json`, `stations.json`, `status.json`)
- `ev-booking/docs/agent-workflow.md`, `ev-booking/docs/mcp-booking-plan.md`, `ev-booking/docs/mcp-runtime.md`: 협업 그래프·계획·검증 기록
- `ev-booking/src/mcp/`: stdio MCP 서버(`server.ts`, `booking-mcp.ts`, `approvals.ts`, `hold-store.ts`, `chapter11-chargers.ts`) 및 터미널 승인 CLI(`approve.ts`)
- `ev-booking/src/demo/server.mjs`: `/mcp-checkout?holdId=<holdId>` 15장 결제 시연 서버 연동(공유 SQLite 점유·최초 10분 만료 HTTP 410 차단·늦은 승인 전액 취소, 포트 5180, `npm run checkout`)

## 테스트 실행
```sh
cd ch16/ev-booking
npm ci
npx vitest run    # 6 Test Files, 106 passed (13·15장 84 + 16장 MCP 22)
npm run typecheck # tsc --noEmit PASS
```
