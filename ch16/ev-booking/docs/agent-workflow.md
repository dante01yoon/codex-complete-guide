# 전기차 충전 예약 에이전트 작업 흐름

메인 Codex 채팅이 작업 ID 하나를 받아 각 역할에 차례로 넘긴다. 역할 정의는 [`.codex/agents/`](../.codex/agents/)에 있다.

```mermaid
flowchart TD
    Start([작업 ID 하나 선택]) --> Plan[계획 · ev_planner]
    Plan --> Ready{선행 작업과 정책이 준비됐는가?}
    Ready -->|아니오| Hold[사용자 결정 또는 선행 작업 대기]
    Hold --> Plan
    Ready -->|새 테스트 필요| Switch[사용자가 테스트 작성 스위치 켜기]
    Ready -->|기존 승인 테스트로 충분| Implement
    Switch --> Test[테스트 작성 · ev_test_writer]
    Test --> Red[구현 전 실패 원인과 기대값 확인]
    Red --> Approve[사용자 테스트 승인 및 스위치 끄기]
    Approve --> Implement[구현 · ev_implementer]
    Implement --> Green[테스트 · 타입 검사 · 작업별 확인 기준 실행]
    Green -->|검증 결과 전달| Review[읽기 전용 채팅에서 리뷰 · ev_reviewer]
    Review --> Findings{발견 사항이 있는가?}
    Findings -->|구현 결함| Implement
    Findings -->|테스트 보완| Switch
    Findings -->|정책 미정 또는 충돌| Hold
    Findings -->|없음| Done[메인 에이전트가 검증 결과 기록]
```

| 역할 | 모델 | 다음 단계로 넘길 내용 |
| --- | --- | --- |
| [`ev_planner`](../.codex/agents/ev_planner.toml) | GPT-6.2 Sol | 작업 ID, 선행 조건, 관련 확인 기준, 작업 범위, 확인할 정책 |
| [`ev_test_writer`](../.codex/agents/ev_test_writer.toml) | GPT-6.2 Sol | 테스트 파일과 케이스, 실행 명령, 구현 전 기대값과 실제 실패, 사용자 승인 요청 |
| [`ev_implementer`](../.codex/agents/ev_implementer.toml) | GPT-6.2 Sol | 변경 파일, 승인된 테스트 유지 여부, 테스트·타입 검사·확인 기준의 실제 관찰 결과 |
| [`ev_reviewer`](../.codex/agents/ev_reviewer.toml) | GPT-6.2 Astra | 심각도, `파일:줄`, 문제가 발생하는 조건과 영향, 추가 검증이 필요한 항목 |

## 작업 시작

프로젝트를 연 Codex 채팅에서 다음과 같이 요청한다. 이미 승인된 테스트가 있으면 작업 ID와 해당 테스트의 승인 근거를 함께 전달한다.

> Txx 하나를 `docs/agent-workflow.md`에 따라 진행해 줘. 계획과 테스트 작성은 각각 담당 에이전트에게 맡기고, 새 테스트의 실패 결과를 보고한 뒤 내 승인을 기다려 줘.

## 읽기 전용 리뷰

1. 메인 채팅에서 작업 ID, 비교 기준 커밋, 승인된 테스트, 검증 결과를 정리한다. 커밋 전 변경도 검토 대상이면 그 파일 목록을 포함한다.
2. 같은 저장소를 연 별도 Codex 채팅을 **Read Only** 권한으로 시작한다. CLI에서는 저장소 루트에서 `codex --sandbox read-only --ask-for-approval never`로 시작할 수 있다.
3. 읽기 전용 채팅에 아래 요청과 1단계의 자료를 전달한다. 부모 에이전트가 비교 기준부터 현재 변경까지의 diff, 관련 코드·테스트·확인 기준과 줄 번호를 읽어서 `ev_reviewer`에 제공한다.

> `ev_reviewer`를 지정 모델로 호출해 이 작업을 리뷰해 줘. 비교 기준과 현재 변경분, 관련 코드·테스트·확인 기준을 직접 읽어 리뷰 자료로 넘겨 줘. 리뷰에서는 파일을 수정하거나 테스트를 실행하지 말고, 발견 사항과 근거를 채팅에 보고해 줘.

하위 에이전트는 부모 채팅의 샌드박스를 상속하므로 리뷰를 시작하는 채팅의 권한이 중요하다. 리뷰 역할에는 셸과 앱 도구도 끄고 전달받은 자료를 검토하도록 설정했다. [Codex 하위 에이전트 설정](https://learn.chatgpt.com/docs/agent-configuration/subagents#custom-agent-file-schema)

메인 에이전트가 CLI로 이어서 실행할 때는 저장소 루트에서 `codex --ask-for-approval never exec --sandbox read-only -`에 위 요청과 인계 자료를 표준 입력으로 전달하고, 출력된 리뷰를 다음 단계에 사용한다.

## 중단과 완료

- [프로젝트 작업 기준](../AGENTS.md)에 따라 하네스 훅이 차단하거나 동일 케이스가 세 번 연속 실패하면 즉시 중단한다. 구현 전 실패를 확인한 뒤 메인 채팅의 `Stop` 훅이 종료를 차단하는 경우에도 차단 사유와 마지막 검증 결과를 사용자에게 보고한다.
- 정책 결정이 필요하면 작업 ID와 관련 문서, 영향받는 테스트, 현재 기대값과 제안하는 기대값을 제시하고 기다린다. 사용자가 정책을 확정하면 PRD, 확인 기준, 확인 목록을 갱신한 뒤 해당 단계부터 다시 진행한다.
- 메인 에이전트는 실제 실행 결과를 `PASS`, `FAIL`, `BLOCKED`, `NOT_RUN`으로 기록한다. 구현, 확인 기준 검증, 발견 사항 처리가 끝난 작업만 `TASKS.md`에서 완료 표시한다.
