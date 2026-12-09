# 16장 요청 프롬프트와 명령

`ev-booking` 프로젝트에서 `GPT-6.2-Sol(medium)`(리뷰 담당 `GPT-6.2-Astra(medium)`)으로 진행했습니다.

## 16.3 병렬 검토 예시
```text
서브에이전트 세 개를 띄워서 src/booking의 payment.ts, no-show.ts, succession.ts에서 경계 시각 처리에 빠진 경우가 없는지 하나씩 맡겨 검토해 줘. 파일은 고치지 말고 결과를 표 하나로 모아 줘.
```

## [실습 16] 01 역할별 에이전트 및 그래프 문서
```text
16장 실습을 시작할게. 계획 담당(planner), 테스트만 쓰는 담당(test_writer), src만 고치는 구현 담당(implementer), 파일 수정 없이 검토만 하는 리뷰 담당(reviewer) 네 역할을 설계하고, 네 역할이 어떤 순서로 무엇을 주고받는지 docs/agents.md에 그래프로 정리해 줘. 리뷰 담당만 GPT-6.2-Astra(medium)를 쓰고, .codex/agents에 저장할 TOML 네 개 내용도 보여 줘.
```

## 02~03 MCP 도구 계획과 레드 테스트 (`touch .codex/TEST_WRITING` 후)
```text
'강남역 근처 DC콤보 충전기 내일 오후 3시에 30분 예약해 줘'를 처리할 MCP 도구 세 개(search_chargers, hold_charger, request_payment_link)와 터미널 승인 명령(npm run approve -- <holdId>)을 만들 거야. 정책: 근처=반경 1km, 점유=10분, 결제 링크는 .codex/approvals/<holdId>.json 승인 파일이 있고 점유가 만료 전일 때만 발급. 테스트 스위치는 켜 뒀어. 그래프대로 계획과 테스트까지만 쓰고 레드 실패를 확인한 뒤 멈춰 줘.
```

## 04 구현 · GPT-6.2-Astra(medium) 리뷰 · P1 수정 및 결제 서버 연결
```text
테스트 12개를 확인하고 스위치를 끈 뒤 커밋했어. docs/agents.md와 docs/mcp-booking-plan.md대로 src/와 approve 스크립트를 구현하고 npm run test와 npm run typecheck 통과까지 확인해 줘. tests/는 절대 수정하지 마.
```
```text
너는 reviewer 역할이야. 승인 커밋 이후 바뀐 구현과 테스트를 파일 수정 없이 검토해 줘. P1/P2/P3 심각도와 파일·줄·재현 조건을 붙여 보고해 줘.
```
```text
스위치 켰어. 리뷰 P1(서로 다른 MCP 인스턴스 사이 중복 점유) 재현 테스트와 /payment/<holdId> 결제 시연 서버 연동 테스트를 써 줘. 테스트만 쓰고 레드를 확인한 뒤 멈춰 줘.
```
```text
테스트 7개를 확인하고 스위치를 끈 뒤 커밋했어. P1 수정(파일 기반 점유 공유)과 src/demo/server.mjs /payment/<holdId> 연동을 구현하고 112개 테스트와 타입 검사 통과를 확인해 줘.
```

## 06~08 터미널 승인 명령
```sh
npm run approve -- <holdId>
```
