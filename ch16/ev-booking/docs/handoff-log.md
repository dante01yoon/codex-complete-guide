# 16장 에이전트 인계 기록 (실측)

| # | 구간 | 모델 | 소요 시간 | 인계 내용 및 검증 결과 | 상태 |
|---|---|---|---|---|---|
| 1 | 사용자 → planner | GPT-6.2-Sol(medium) | 106초 | 4개 역할 TOML·`docs/agents.md` 그래프 설계 | PASS |
| 2 | planner → test_writer | GPT-6.2-Sol(medium) | 126초 | `docs/mcp-booking-plan.md` 및 MCP 테스트 10개 작성(레드 10건 확인) | PASS |
| 3 | test_writer → 사람 관문 | 사람 | — | 테스트 10개 확인, `.codex/approvals`·`npm run approve` 훅 추가, 스위치 끔, 승인 커밋 `15a367d` | PASS |
| 4 | 사람 → implementer | GPT-6.2-Sol(medium) | — | `src/mcp/` MCP 서버(`server.ts`, `booking-mcp.ts`)·승인 CLI(`approve.ts`) 구현, 103개 테스트·타입 통과 | PASS |
| 5 | implementer → reviewer | GPT-6.2-Astra(medium) | — | 독립 리뷰: 실행 명령에 필요한 런타임 파일 누락 1건 지적 | FAIL(P1) |
| 6 | reviewer → implementer → reviewer | GPT-6.2-Sol(medium) · GPT-6.2-Astra(medium) | 275초(04 전체) | 시연용 런타임(`demo-runtime.ts`) 추가·재검증(2회 상한 중 1회), 재리뷰 결함 0건, 103개 테스트·타입 통과 | PASS |
