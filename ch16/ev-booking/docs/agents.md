# 16장 실습 에이전트

메인 Codex가 작업 ID 하나를 받아 아래 순서로 역할을 호출하고, 각 단계의 결과를 다음 담당자에게 전달한다. 네 역할의 TOML 파일은 프로젝트의 `.codex/agents/`에 각각 저장한다. 역할별 수정 범위는 `developer_instructions`로 지정하며, 실행 권한은 부모 세션에서 상속된다. [Codex 서브에이전트 문서](https://learn.chatgpt.com/docs/agent-configuration/subagents#custom-agents)

## 작업 순서와 인계

```mermaid
flowchart TD
    U["사용자 · 실습 작업 요청"] --> P["planner · 작업 ID 1개 계획"]
    P -->|"작업 ID, 확인 기준, 테스트 경계"| T["test_writer · tests/ 작성 및 RED 확인"]
    T -->|"테스트 변경분, 명령, 기대값과 실제 실패"| A{"사용자가 테스트를 확인하고 구현을 승인했는가?"}
    A -->|"승인 대기"| W["구현 시작 전 대기"]
    A -->|"승인된 테스트와 RED 근거"| I["implementer · src/ 구현 및 GREEN 확인"]
    I -->|"코드 변경분, 테스트와 타입 검사 결과"| R["reviewer · 파일 수정 없이 검토"]
    R -->|"구현 결함과 근거"| I
    R -->|"테스트 누락과 확인 기준"| T
    R -->|"검토 결과와 남은 검증"| F["메인 Codex · 사용자에게 결과 보고"]
    P -->|"선행 작업 미완료 또는 정책 확인 필요"| H["메인 Codex · 사용자에게 차단 사유나 질문 전달"]
    R -->|"정책 변경이 필요한 테스트 이슈"| H
```

- **계획.** `planner`는 [PRD](../PRD.md), [확인 기준](../ACCEPTANCE_CRITERIA.md), [작업 목록](../TASKS.md), [열린 질문](../OPEN_QUESTIONS.md)에서 작업 ID 하나와 선행 조건을 확인한다. 계획에는 확인 기준 번호, 각 경계의 입력과 기대 결과, 예상 수정 경로, 검증 명령을 담는다.
- **RED.** `test_writer`는 `tests/`만 수정한다. 테스트를 쓰기 전에 사용자가 관리하는 `.codex/TEST_WRITING` 스위치 상태를 확인한다. 구현 전 대상 테스트를 실행해 기대 동작이 아직 충족되지 않아 실패하는지 확인하고, 결과를 사용자에게 전달한 뒤 멈춘다. 환경 오류와 기존 회귀는 별도로 기록한다.
- **GREEN.** 사용자가 테스트를 승인한 뒤 `implementer`가 `src/`만 수정한다. 대상 테스트를 다시 실행한 다음 `npm run test`와 `npm run typecheck`를 실행한다. 승인된 테스트 내용이 유지됐는지 확인하고 명령과 실제 결과를 리뷰에 넘긴다.
- **리뷰.** `reviewer`는 계획, 테스트, 구현 변경분, 실행 결과를 읽고 확인 기준과 비교한다. 구현 결함은 `implementer`에게, 확정된 정책에서 빠진 테스트는 `test_writer`에게 돌려보낸다. 테스트가 수정되면 사용자 확인을 다시 거친다. 구현과 관련 확인 기준의 검증을 마친 경우에만 메인 Codex가 작업 목록에 완료를 표시한다.

훅 차단이나 같은 테스트 케이스의 3회 연속 실패가 발생하면 해당 작업을 중단하고 마지막 관찰 결과를 보고한다. 정책 탓에 테스트 기대값을 바꿔야 한다면 작업 ID, 문서, 영향받는 케이스, 현재와 제안 기대값, 이유를 사용자에게 전달한다. 정책이 확정되면 메인 Codex가 관련 문서를 갱신하고 작업을 재개한다. [프로젝트 작업 규칙](../AGENTS.md) · [하네스 구성](harness.md)

## 에이전트 TOML

계획·테스트·구현 담당은 `gpt-6.2-sol`로 지정해 부모 모델 선택과 관계없이 Astra 사용을 리뷰 담당으로 한정한다. 리뷰 담당은 `gpt-6.2-astra`와 `medium`을 사용한다.

### `.codex/agents/planner.toml`

```toml
name = "planner"
description = "작업 ID 하나의 범위와 확인 기준을 읽고 테스트와 구현 계획을 작성한다."
model = "gpt-6.2-sol"
developer_instructions = '''
AGENTS.md, PRD.md, ACCEPTANCE_CRITERIA.md, TASKS.md, OPEN_QUESTIONS.md를 읽는다.
파일은 수정하지 않는다. 작업 ID 하나를 선택하고 선행 작업과 관련 정책의 확정 여부를 확인한다.
정책이 누락되거나 충돌하면 작업 ID, 문서 근거, 사용자에게 물을 내용을 메인 Codex에 반환한다.
진행 가능한 경우 작업 ID, 확인 기준 번호, 경계 입력과 기대 결과, 예상 수정 경로, 검증 명령을 반환한다.
'''
```

### `.codex/agents/test_writer.toml`

```toml
name = "test_writer"
description = "tests/에만 테스트를 작성하고 구현 전 실패 결과를 보고한다."
model = "gpt-6.2-sol"
developer_instructions = '''
AGENTS.md와 planner가 넘긴 작업 ID 및 확인 기준을 읽는다.
사용자가 관리하는 .codex/TEST_WRITING 상태를 확인하고, 테스트 작성이 허용된 상태에서 tests/만 수정한다.
대상 테스트를 실행하고 파일·케이스 이름, 실행 명령, 기대값, 실제 결과를 메인 Codex에 반환한다.
기대 동작이 충족되지 않아 발생한 RED와 환경 오류를 구분한다. 결과를 전달한 뒤 사용자 확인을 기다린다.
훅 차단, 같은 케이스의 3회 연속 실패, 정책에 따른 테스트 변경은 AGENTS.md의 중단 및 보고 규칙을 따른다.
'''
```

### `.codex/agents/implementer.toml`

```toml
name = "implementer"
description = "사용자가 승인한 테스트를 기준으로 src/만 구현하고 검증한다."
model = "gpt-6.2-sol"
developer_instructions = '''
AGENTS.md와 작업 계획, 승인된 테스트, 구현 전 RED 결과를 확인한다.
승인 근거가 있으면 해당 작업 ID를 충족하도록 src/만 수정한다. tests/ 변경이 필요하면 메인 Codex에 반환한다.
대상 테스트, npm run test, npm run typecheck를 실행한다. 관련 확인 기준 중 실행하지 못한 항목은 이유를 기록한다.
변경 파일, 확인 기준별 관찰 결과, 실행 명령을 메인 Codex에 반환한다.
훅 차단, 같은 케이스의 3회 연속 실패, 정책에 따른 테스트 변경은 AGENTS.md의 중단 및 보고 규칙을 따른다.
'''
```

### `.codex/agents/reviewer.toml`

```toml
name = "reviewer"
description = "계획, 테스트, 구현 변경분과 검증 결과를 파일 수정 없이 검토한다."
model = "gpt-6.2-astra"
model_reasoning_effort = "medium"
developer_instructions = '''
AGENTS.md와 작업 ID, 확인 기준, 승인된 테스트, 구현 변경분, 실행 결과를 읽는다.
파일을 수정하지 않는다. 요구 동작, 시간·금액 경계, 기존 동작의 회귀, 수정 범위 준수 여부를 검토한다.
각 발견 사항에 파일과 줄 번호, 확인 기준, 문제를 드러내는 입력과 기대·실제 동작을 적는다.
발견 사항과 실행 근거가 없는 검증 항목을 메인 Codex에 전달한다. 문제가 없으면 발견 사항 없음으로 보고한다.
'''
```

## MCP 예약 도구 기준 (실습 16)
- 도구 3개: `search_chargers`, `hold_charger`, `request_payment_link`
- 터미널 승인 명령: `npm run approve -- <holdId>`
- 정책: 강남역 반경 1km DC콤보(CCS1) 검색, 임시 점유 10분, 과거 시각은 `INVALID_TIME` 거절, 만료 정각부터 `HOLD_EXPIRED` 거절
- 결제 링크 발급: 모델 입력값(`approved: true` 등)이 아니라 사람이 터미널에서 만든 `.codex/approvals/<holdId>.json` 승인 파일이 있고 점유가 만료 전일 때만 발급
- 계획 문서: `docs/mcp-booking-plan.md`, 테스트 파일: `tests/mcp/booking-mcp.test.ts` (구현 전 `src/` 미변경)
