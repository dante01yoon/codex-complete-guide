# 하네스 구성

## 훅과 작업 규칙

Codex 훅의 실행 시점과 제한 시간은 [훅 설정](../.codex/hooks.json)에, 각 이벤트의 동작은 [하네스 스크립트](../.codex/harness.mjs)에 정의돼 있다.

| 구성 | 실행 시점 또는 위치 | 동작 |
| --- | --- | --- |
| `UserPromptSubmit` | 사용자 입력 제출 시, 제한 5초 | 토스페이먼츠 운영 키 패턴이 포함된 입력을 차단하고 테스트 키 사용을 안내한다. |
| `PreToolUse` | 도구 실행 전, 제한 5초 | 도구 입력에 운영 키 패턴이 있으면 차단한다. 테스트 작성 스위치가 꺼져 있으면 `apply_patch`로 보호 경로를 수정하거나 보호 경로와 관련된 `Bash` 명령 중 읽기 전용으로 인식되지 않는 명령을 차단한다. |
| MCP-01 결제 링크 발급 승인 | `PreToolUse` | `.codex/approvals/` 아래 파일에 대한 Codex의 패치와 셸 쓰기 시도, `npm run approve -- <holdId>` 실행을 차단한다. 테스트 작성 스위치와 관계없이 적용한다. 사용자가 별도 터미널에서 직접 승인한다. |
| 테스트 작성 스위치 | `.codex/TEST_WRITING` | 사용자가 일반 파일을 두면 테스트 수정 차단이 해제된다. 보호 경로는 `tests/`와 스위치 파일이며, 스위치 파일은 [Git 추적에서 제외](../.codex/.gitignore)된다. 운영 키 차단은 스위치가 켜져도 적용된다. |
| `Stop` | Codex 종료 시, 훅 제한 110초 | 저장소 루트에서 `npm run test`와 `npm run typecheck`를 순차 실행한다. 명령별 제한은 45초다. `.codex/TEST_WRITING` 스위치가 켜져 있으면 실패해도 종료를 차단하지 않고 시스템 메시지로 결과만 알린다. 스위치가 꺼져 있을 때 첫 검사 실패 시 종료를 차단하고 한 번의 수정 기회를 안내하며, 이미 종료 훅으로 이어진 상태에서 다시 실패하면 시스템 메시지로 실패를 알린다. 실패 출력에서 운영 키 패턴을 가린다. |
| 작업 중단 및 정책 확인 | [AGENTS.md](../AGENTS.md#작업을-중단하고-확인할-때) | 에이전트는 훅에 차단되거나 동일 테스트 케이스가 세 번 연속 실패하면 중단하고 사용자에게 알린다. 정책상 테스트 변경이 필요하면 기대값과 변경안을 먼저 묻고 답변을 기다린다. 세 번 연속 실패 여부는 에이전트가 실행 결과를 바탕으로 판단한다. |

## 실행 명령과 테스트 범위

| 구성 | 명령 또는 파일 | 검증 범위 |
| --- | --- | --- |
| 실행 환경 | [package.json](../package.json), [package-lock.json](../package-lock.json) | Node.js 24.x, npm, TypeScript, Vitest를 사용한다. |
| 단위 테스트 | `npm run test` (`vitest run`) | 예약 규칙을 화면 실행 없이 검사한다. 아래 세 파일의 테스트가 포함된다. |
| 타입 검사 | `npm run typecheck` (`tsc --noEmit`) | [tsconfig.json](../tsconfig.json)의 `strict` 설정으로 `src/`와 `tests/`의 TypeScript를 검사한다. |
| 예약 시간과 충돌 | [booking-rules.test.ts](../tests/booking/booking-rules.test.ts) | 같은 충전기의 확정 예약과 시간 겹침, 인접 예약, 충전기 식별, 자정 경계, 시작 시각과 예약 길이, 시작 시각의 168시간 경계를 검증한다. |
| 운전자 취소 환불액 | [driver-cancellation-refund.test.ts](../tests/booking/driver-cancellation-refund.test.ts) | 시작 120분·30분 전 경계와 시작 시각 전후의 3,000원·1,500원·0원 판정을 검증한다. |
| 일반 예약 체크인 | [regular-check-in-time.test.ts](../tests/booking/regular-check-in-time.test.ts) | 시작 10분 전과 시작 후 15분 경계에서 체크인 가능 여부를 검증한다. |

기능별 통합 시나리오는 [확인 기준](../ACCEPTANCE_CRITERIA.md)에 있다. 위 단위 테스트는 규칙 함수의 반환값을 검증하며, 결제·환불 API 호출과 서버의 예약 상태 전이는 별도의 통합 시나리오에서 확인한다.
