# EV 예약 에이전트 작업 흐름

한 번에 [작업 ID](../TASKS.md) 하나를 넘긴다. 주 에이전트가 역할을 순서대로 호출하고 인계 자료를 모은다. [프로젝트 작업 기준](../AGENTS.md)과 [하네스 규칙](harness.md)을 모든 단계에 적용한다.

```mermaid
flowchart TD
    Start["사용자 요청 · 작업 ID 하나"] --> Plan["계획 · ev_planner"]
    Plan --> Ready{"선행 작업과 정책이 준비됐나?"}
    Ready -->|아니오| Wait["주 에이전트가 중단 사유 보고<br/>정책 답변이 오면 관련 문서 갱신"]
    Wait -->|선행 조건 충족| Plan
    Ready -->|예| NeedsTests{"테스트 작성이 필요한가?"}
    NeedsTests -->|예| Switch["사용자가 테스트 작성 스위치 켬"]
    Switch --> Tests["테스트 작성 · ev_test_writer<br/>구현 전 실패와 원인 기록"]
    Tests --> Approve["사용자가 테스트 승인 및 스위치 끔"]
    Approve --> Build["구현 · ev_implementer<br/>관련 확인 기준과 실제 검사 실행"]
    NeedsTests -->|아니오| Build
    Build --> Review["별도 읽기 전용 세션<br/>리뷰 · ev_reviewer"]
    Review --> Result{"발견 사항 또는 검증 공백이 있나?"}
    Result -->|코드 수정 또는 추가 검증| Build
    Result -->|테스트 보완| Switch
    Result -->|정책 판단 필요| Wait
    Result -->|없음| Done["확인 기준이 충족되면<br/>주 에이전트가 작업 목록에 완료 표시"]
```

| 역할 | 모델 | 다음 단계로 전달하는 자료 |
| --- | --- | --- |
| [계획](../.codex/agents/ev_planner.toml) | GPT-6.2 Sol | 작업 ID, 선행 작업 상태, 범위, 확인 기준 번호, 금액·시각 경계, 정책 질문 |
| [테스트 작성](../.codex/agents/ev_test_writer.toml) | GPT-6.2 Sol | 테스트 diff, 실행 명령과 케이스 이름, 구현 전에 관찰한 실패와 원인 |
| [구현](../.codex/agents/ev_implementer.toml) | GPT-6.2 Sol | 기준 리비전, 변경 파일, 확인 기준별 관찰 결과, 미실행 항목과 사유 |
| [리뷰](../.codex/agents/ev_reviewer.toml) | GPT-6.3 Astra | 발견 사항별 심각도, 파일·줄, 실패 조건과 영향, 확인 기준 번호, 검증 공백 |

- 계획은 [PRD](../PRD.md), [확인 기준](../ACCEPTANCE_CRITERIA.md), [작업 목록](../TASKS.md), [구현 전 확인 항목](../OPEN_QUESTIONS.md)을 대조한다. 정책이 바뀌면 주 에이전트가 사용자 답변을 관련 문서에 반영하고 계획을 다시 검토한다.
- 테스트 작성 스위치 `.codex/TEST_WRITING`은 사용자가 관리한다. 구현 전에 테스트가 기대한 이유로 실패했는지 확인하고 사용자 승인을 기다린다. 수정 뒤에는 해당 검증과 리뷰를 다시 거친다.
- 훅에 차단되거나 동일 케이스가 연속 세 번 실패하면 해당 단계에서 중단한다. 명령, 케이스와 관찰 결과를 주 에이전트에게 넘겨 사용자에게 보고한다.

## 실행 방법

작업 세션에서는 주 에이전트에게 작업 ID와 함께 `ev_planner` → `ev_test_writer` → `ev_implementer` 순서로 인계하라고 요청한다. 테스트 작성이 필요하면 그래프의 승인 절차를 따른다.

리뷰할 때는 같은 체크아웃에서 새 Codex 세션을 **읽기 전용** 권한으로 시작한다. CLI에서는 저장소 루트에서 다음과 같이 시작한다.

```sh
codex --sandbox read-only --ask-for-approval never
```

새 세션에 작업 ID, 기준 리비전, 검토할 변경 범위와 기존 검증 결과를 전달하고 `ev_reviewer`에게 위임한다. 리뷰 세션의 부모가 읽기 전용 권한을 명시하고 문서와 diff를 전달한다. 추적 전 신규 파일이 검토 범위에 들어가면 내용도 함께 넘긴다. 리뷰 에이전트의 셸, 앱, 플러그인은 꺼져 있다. 리뷰 결과를 작업 세션에 가져오면 주 에이전트가 수정 인계 또는 완료 여부를 결정한다. Codex가 하위 에이전트에 부모 권한을 상속하므로 리뷰에 쓰기 가능한 구현 세션을 사용하면 안 된다. [Codex 하위 에이전트 권한 문서](https://learn.chatgpt.com/docs/agent-configuration/subagents#approvals-and-sandbox-controls)
