# 에이전트 작업 흐름

메인 에이전트가 작업 ID 하나를 맡아 다음 역할을 호출하고, 사용자 결정과 검증 결과를 인계한다.

```mermaid
flowchart TD
    start([작업 요청]) --> plan["계획 · ev_planner"]
    plan --> policy{"정책과 선행 조건이 충족됐는가?"}
    policy -->|정책 확인 필요| decision["사용자 정책 결정 대기"]
    decision -->|PRD·확인 기준·열린 질문 갱신| plan
    policy -->|선행 작업 미완료| blocked["선행 조건을 알리고 보류"]
    policy -->|충족| switch["사용자가 테스트 작성 스위치 켜기"]
    switch --> tests["테스트 작성 · ev_test_writer"]
    tests --> approve{"사용자가 테스트와 확인 기준을 확인했는가?"}
    approve -->|수정 요청| tests
    approve -->|확인 대기| pause["구현 보류"]
    approve -->|명시적 확인| red["구현 전 테스트 실행 · ev_test_writer"]
    red --> expected{"요구 동작이 없어 기대대로 실패했는가?"}
    expected -->|원인 확인 필요| pause
    expected -->|테스트 수정 필요| tests
    expected -->|Red 확인| lock["사용자가 스위치를 끄고 승인 테스트 기준 확정"]
    lock --> impl["구현 · ev_implementer"]
    impl -->|테스트 오류| switch
    impl -->|정책 변경 필요| decision
    impl -->|기존 테스트 Green 및 확인 기준 실행| review["읽기 전용 리뷰 · ev_reviewer"]
    review -->|구현 결함| impl
    review -->|테스트 오류| switch
    review -->|정책 문제| decision
    review -->|미해결 발견 사항 없음| verify{"필수 확인 기준을 모두 통과했는가?"}
    verify -->|예| done([결과 기록 및 작업 완료 표시])
    verify -->|아니요| evidence([남은 검증과 이유 기록 및 보류])
```

어느 단계에서든 하네스 훅이 차단하거나 같은 테스트 케이스가 세 번 연속 실패하면 즉시 중단하고 마지막으로 확인한 결과를 사용자에게 알린다. 테스트에만 오류가 있으면 사용자에게 그 근거를 전달해 테스트 작성 단계로 돌아간다. 변경된 테스트는 다시 사용자 확인과 Red 확인을 거친다. [프로젝트 작업 기준](../AGENTS.md) · [하네스 구성](harness.md) · [테스트 우선 원칙](../.specify/memory/constitution.md)

| 역할 | 다음 단계에 넘길 내용 |
| --- | --- |
| [계획](../.codex/agents/ev_planner.toml) | 작업 ID, 선행 작업, 관련 확인 기준, 열린 질문, 테스트 시나리오 |
| [테스트 작성](../.codex/agents/ev_test_writer.toml) | 테스트 파일과 시나리오의 대응, 사용자 확인, Red 명령과 실제 실패 |
| [구현](../.codex/agents/ev_implementer.toml) | 변경분, 같은 테스트의 Green, 전체 테스트·타입 검사·확인 기준 결과와 미실행 사유 |
| [리뷰](../.codex/agents/ev_reviewer.toml) | 파일·줄과 발생 조건을 포함한 발견 사항, 증거가 부족한 확인 기준 |

테스트 작성 스위치는 `.codex/TEST_WRITING` 파일이다. 사용자가 스위치를 끈 뒤 승인받은 테스트를 기준으로 구현한다. 기존 [구현 루프](loop.md)를 사용할 때에는 해당 문서에 따라 테스트를 포함한 보호 파일의 기준을 먼저 커밋한다.

## 읽기 전용 리뷰 실행

계획, 테스트 작성, 구현에는 GPT‑6.2 Sol을 사용한다. 리뷰에는 GPT‑6.2 Astra를 사용한다. 커스텀 에이전트는 부모 세션의 권한을 상속하므로, [리뷰 명령](../scripts/review.mjs)이 프로젝트를 읽기 전용으로 열고 해당 세션의 MCP와 앱·플러그인 도구를 끈 뒤 `ev_reviewer`를 호출한다. 커스텀 역할을 불러오려면 Codex에서 이 프로젝트를 신뢰한 상태여야 한다. [Codex 서브에이전트 권한](https://learn.chatgpt.com/docs/agent-configuration/subagents#approvals-and-sandbox-controls)

저장소 루트에서 실행한다. `HANDOFF` 사이를 실제 인계 내용으로 채우면 에이전트가 발견 사항을 답변으로 반환한다.

```bash
node scripts/review.mjs <<'HANDOFF'
작업 ID와 확인 기준 번호
기준 커밋과 검토할 변경 범위
사용자 확인, Red·Green 기록, 확인 기준별 실제 결과
HANDOFF
```

리뷰 대상은 기준 커밋과 비교할 구현 변경분 및 사용자 확인 이후의 테스트 기준이다. 작업 트리에 남은 변경을 검토할 때는 추가된 파일도 인계에 포함한다.

## MCP 예약 도구 기준 (실습 16)
- 도구 3개: `search_chargers`, `hold_charger`, `request_payment_link`
- 터미널 승인 명령: `npm run approve -- <holdId>`
- 정책: 강남역 반경 1km DC콤보(CCS1) 검색, 임시 점유 10분, 과거 시각은 `INVALID_TIME` 거절, 만료 정각부터 `HOLD_EXPIRED` 거절
- 결제 링크 발급: 모델 입력값(`approved: true` 등)이 아니라 사람이 터미널에서 만든 `.codex/approvals/<holdId>.json` 승인 파일이 있고 점유가 만료 전일 때만 발급
- 계획 문서: `docs/mcp-booking-plan.md`, 테스트 파일: `tests/mcp/booking-mcp.test.ts` (구현 전 `src/` 미변경)
