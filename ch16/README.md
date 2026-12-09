# 16장 여러 에이전트의 협업을 설계하는 그래프 엔지니어링

이 폴더는 15장 결과물(`src/booking/`, `tests/booking/`, 루트 `PRD.md`·`ACCEPTANCE_CRITERIA.md`·`TASKS.md`·`OPEN_QUESTIONS.md`, `.codex/harness.mjs`, `.codex/TEST_WRITING`, 기본 테스트 93개) 위에서 `GPT-6.2-Sol(medium)`(리뷰 담당 `GPT-6.2-Astra(high)`)으로 재실습한 결과물입니다.

## 충전소 예제 데이터 안내
충전소 데이터는 `ch16/ev-booking/data/sample`에 강남역 주변만 잘라 넣어 두었습니다(`dashboard.json`, `stations.json`, `status.json`). API 키 없이 이 데이터로 따라 하면 책과 같은 검색 결과(1km 이내 후보 28대, 가장 가까운 충전기 `서울시 서초구 DF타워` 03번, 약 259m)가 나옵니다. 11장 원본 전체 데이터를 쓰고 싶을 때만 `EV_BOOKING_DATA_DIR` 환경 변수로 폴더 경로를 지정하세요. 점유 DB 위치를 바꾸고 싶을 때만 `EV_BOOKING_MCP_DB`를 선택해 지정합니다.

## 주요 구성
- `prompts.md` — 본문에서 실제로 보낸 `[나]` 프롬프트 목록
- `ev-booking/.codex/agents/{ev_planner,ev_test_writer,ev_implementer,ev_reviewer}.toml`: 필수 필드(`name`, `description`, `developer_instructions`)와 모델 지정(`ev_reviewer`만 `gpt-6.2-astra` `high`, `sandbox_mode` 미사용)
- `ev-booking/.codex/harness.mjs`: 14장 테스트 보호 + 16장 `.codex/approvals` 쓰기 및 `npm run approve` 실행 거부 추가
- `ev-booking/.codex/config.toml.example`: `ev_booking` MCP 서버 등록 예시(`/내경로/ev-booking` 플레이스홀더 사용, `request_payment_link`에 `approval_mode = "prompt"`)
- `ev-booking/data/sample/`: 강남역 반경 약 1.5km 충전소 스냅샷(`dashboard.json`, `stations.json`, `status.json`)
- `ev-booking/docs/agent-workflow.md`, `ev-booking/docs/mcp-booking-plan.md`, `ev-booking/docs/handoff-log.md`: 협업 그래프·계획·실측 인계 기록(총 9건)
- `ev-booking/scripts/review.mjs`: `ev_reviewer`(`gpt-6.2-astra`, `high`) 별도 읽기 전용 리뷰 실행 스크립트
- `ev-booking/src/mcp/`: stdio MCP 서버(`server.ts`, `booking-mcp.ts`, `booking-holds.ts`, `approval-file.ts`, `chapter-chargers.ts`, `chapter-checkout.ts`) 및 터미널 승인 CLI(`approve.ts`)
- `ev-booking/src/demo/server.mjs`: `/payment/<holdId>` 결제 시연 서버 연동(포트 5180)
- `ev-booking/demo/graph-view/server.mjs`: 에이전트 그래프·인계 기록 화면(포트 5186)

## 테스트 실행
```sh
cd ch16/ev-booking
npm ci
npx vitest run    # 9 Test Files, 105 passed (13·15장 93 + 16장 MCP·연동 12)
npm run typecheck # tsc --noEmit PASS
```
