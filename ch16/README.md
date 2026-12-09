# 16장 여러 에이전트의 협업을 설계하는 그래프 엔지니어링

이 폴더는 15장 결과물(`src/booking/`, `tests/booking/`, 루트 `PRD.md`·`ACCEPTANCE_CRITERIA.md`·`TASKS.md`·`OPEN_QUESTIONS.md`, `.codex/harness.mjs`, `.codex/TEST_WRITING`, 기본 테스트 93개) 위에서 `GPT-6.2-Sol(medium)`(리뷰 담당 `GPT-6.2-Astra(high)`)으로 재실습한 결과물입니다.

## 주요 구성
- `prompts.md` — 본문에서 실제로 보낸 `[나]` 프롬프트 목록
- `.codex/agents/{planner,test_writer,implementer,reviewer}.toml`: 필수 필드(`name`, `description`, `developer_instructions`)와 모델 지정(`reviewer`만 `gpt-6.2-astra` `medium`, `sandbox_mode` 미사용)
- `.codex/harness.mjs`: 14장 테스트 보호 + 16장 `.codex/approvals` 쓰기 및 `npm run approve` 실행 거부 추가
- `.codex/config.toml`: `ev_booking` MCP 서버 등록 예시(`/내경로/...` 플레이스홀더 사용, `request_payment_link`에 `approval_mode = "prompt"`)
- `docs/agent-workflow.md`, `docs/mcp-booking-plan.md`, `docs/handoff-log.md`: 협업 그래프·계획·실측 인계 기록(6건)
- `src/mcp/`: stdio MCP 서버(`server.ts`, `booking-mcp.ts`, `booking-holds.ts`, `approval-file.ts`), 공유 SQLite 점유 저장소(`hold-store.ts`), `dashboard.json` 어댑터(`seoul-chargers.ts`), 터미널 승인 CLI(`approve.ts`)
- `src/demo/server.mjs`: `/payment/<holdId>` 결제 시연 서버 연동(포트 5180)
- `demo/graph-view/server.mjs`: 에이전트 그래프·인계 기록 화면(포트 5186)

## 테스트 실행
```sh
cd ch16/ev-booking
npm install
npm run test      # 8 Test Files, 103 passed (93 + MCP 10)
npm run typecheck # tsc --noEmit PASS
```

## 그림 자산 (`book-assets/figures/ch16-ko/`, 총 11장)
- 신규 도식 3장: `16-ko_diag01_topology_graph.png`, `16-ko_diag02_role_switch_gate.png`, `16-ko_diag03_graph_lifecycle_summary.png` (+ SVG/HTML 원본)
- 원문 터미널 출력 4장(`ev-booking — zsh`): `16-ko_02_parallel_review.png`, `16-ko_08_review_p1_pass.png`, `16-ko_12_mcp_hold_approve.png`, `16-ko_21_all_tests_pass.png`
- 실화면 웹 UI 캡처 4장: `16-ko_09_graph_viewer.png`, `16-ko_17_payment_page.png`, `16-ko_18_payment_expired.png`, `16-ko_19_payment_confirmed.png` (확정 후 재열기 중복 화면 통합)
- 배치·앵커 정의: `book-assets/figures/ch16-ko/specs.py`
