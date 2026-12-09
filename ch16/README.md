# 16장 여러 에이전트의 협업을 설계하는 그래프 엔지니어링

이 폴더는 15장 결과물(`src/booking/`, `tests/booking/`, 루트 `PRD.md`·`ACCEPTANCE_CRITERIA.md`·`TASKS.md`·`OPEN_QUESTIONS.md`, `.codex/harness.mjs`, `.codex/TEST_WRITING`, 기본 테스트 93개) 위에서 `GPT-6.2-Sol(medium)`(리뷰 담당 `GPT-6.2-Astra(medium)`)으로 재실습한 결과물입니다.

## 주요 구성
- `.codex/agents/{planner,test_writer,implementer,reviewer}.toml`: 필수 필드(`name`, `description`, `developer_instructions`)와 모델 지정(`reviewer`만 `gpt-6.2-astra` `medium`, `sandbox_mode` 미사용)
- `.codex/harness.mjs`: 14장 테스트 보호 + 16장 `.codex/approvals` 쓰기 및 `npm run approve` 실행 거부 추가
- `.codex/config.toml`: `ev_booking` MCP 서버 등록 예시(`/내경로/...` 플레이스홀더 사용, `request_payment_link`에 `approval_mode = "prompt"`)
- `docs/agents.md`, `docs/mcp-booking-plan.md`, `docs/handoff-log.md`: 협업 그래프·계획·실측 인계 기록(9건)
- `src/mcp/`: Node 24 내장 모듈 기반 stdio MCP 서버(`stdio.ts`), 공유 SQLite 점유 저장소(`hold-store.ts`), `dashboard.json` 어댑터(`seoul-chargers.ts`), 터미널 승인 CLI(`approve.ts`)
- `src/demo/server.mjs`: `/payment/<holdId>` 결제 시연 서버 연동(포트 5180)
- `demo/graph-view/server.mjs`: 에이전트 그래프·인계 기록 화면(포트 5186)

## 테스트 실행
```sh
cd ch16/ev-booking
npm install
npm run test      # 9 Test Files, 112 passed (93 + MCP·연동 19)
npm run typecheck # tsc --noEmit PASS
```
