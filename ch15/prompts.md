# 15장 요청 프롬프트

개정 14장 `ev-booking` 폴더에서 `GPT-6.2-Sol(medium)`으로 진행했습니다. 테스트 작성 스위치(`.codex/TEST_WRITING`)는 14장에서 이미 만들었으므로 15장에서는 켜고 끄며 사용하기만 합니다.

## 01 `.env`에 테스트 키 적기

```text
TOSS_CLIENT_KEY=문서에 공개된 test_gck_docs_ 키
TOSS_SECRET_KEY=문서에 공개된 test_gsk_docs_ 키
```

## 02 결제 흐름 정리

```text
예약금 결제를 토스페이먼츠 테스트 모드로 붙이려고 해. 코드는 아직 쓰지 말고 공식 문서를 보고 결제 흐름과 꼭 확인할 위험을 확인 기준과 연결해 정리해 줘.
```

## 03 정책 반영과 결제 승인·웹훅 레드 테스트 (`touch .codex/TEST_WRITING` 후)

```text
결제 관련 정책을 PRD.md와 ACCEPTANCE_CRITERIA.md에 반영해 줘: (1) 임시 점유는 정확히 10분에 끝나고 그 뒤에 승인이 오면 예약 없이 전액 환불, (2) 결제는 카드만 받고 DONE일 때만 완료, (3) 환불 실패 시 3회 재시도 후 운영자 확인 필요, (4) 금액 위변조(서버 저장 3,000원과 불일치)와 주문 바꿔치기 거절, (5) 같은 결제의 승인 응답·웹훅 중복 도착 시 멱등 처리. 그다음 토스 API는 실제로 부르지 말고 테스트 대역으로 결제 승인과 웹훅 단위 테스트를 tests/booking/payment-approval-webhook.test.ts에 먼저 써 줘. 테스트는 src/booking/payment.js를 import하고 구현 파일은 아직 만들지 마.
```

테스트를 확인한 뒤 스위치를 끄고(`rm .codex/TEST_WRITING`) 커밋합니다.

## 04 루프 스크립트 작성

```text
테스트를 확인하고 커밋했어. 이제 테스트와 타입 검사가 모두 통과할 때까지 codex exec를 반복하는 scripts/loop.sh와 scripts/loop.mjs를 만들어 줘. 작업 설명 인자 1개를 필수로 받고, 시작 전 .codex/TEST_WRITING 스위치가 꺼져 있고 보호 파일에 미커밋 변경이 없는지 확인해. 최대 5바퀴, 20분, 같은 테스트 3바퀴 연속 실패, 보호 파일 변경, PreToolUse 훅 차단 시 멈추고 바퀴별 기록을 artifacts/loops/에 남겨 줘. 실행은 아직 하지 마.
```

## 05 결제 승인·웹훅 루프 실행

```sh
bash scripts/loop.sh "확인하고 커밋한 결제 승인·웹훅 테스트를 통과하도록 src/booking/payment.ts를 구현해 줘"
```

## 06 노쇼 자동 취소와 대기자 승계 (`touch .codex/TEST_WRITING` → 커밋 → 루프)

```text
스위치 켰어. OPEN_QUESTIONS.md의 Q06~Q08을 확정해 PRD.md와 ACCEPTANCE_CRITERIA.md에 반영하고, 노쇼 자동 취소와 대기자 승계 테스트를 15분·10분·30분 경계 시각을 포함해 먼저 써 줘. 구현 파일은 아직 만들지 말고 테스트만 쓰고 멈춰.
```

```sh
bash scripts/loop.sh "확인하고 커밋한 노쇼·승계 테스트(tests/booking/no-show.test.ts, succession.test.ts)를 통과하도록 src/booking/no-show.ts와 src/booking/succession.ts를 구현해 줘. 정책은 PRD.md와 ACCEPTANCE_CRITERIA.md의 확인 기준 5.1, 6.1~6.4를 따른다."
```

## 07 읽기 전용 코드 리뷰

```text
이번에 루프로 만든 src/booking의 payment.ts, no-show.ts, succession.ts를 검토해 줘. 테스트가 놓친 위험 위주로 우선순위를 붙여 주고, 코드는 고치지 마.
```

## 08 리뷰 P1 재현 테스트 → 루프 반영 (`touch .codex/TEST_WRITING` → 커밋 → 루프)

```text
스위치 켰어. 방금 리뷰에서 나온 P1 두 가지 문제를 재현하는 테스트를 tests/booking/payment-review-regression.test.ts에 먼저 써 줘. P2와 P3는 건드리지 말고, P1 테스트만 쓰고 실패하는 걸 확인한 뒤 멈춰.
```

```sh
bash scripts/loop.sh "확인하고 커밋한 리뷰 P1 재현 테스트(tests/booking/payment-review-regression.test.ts)가 모두 통과하도록 src/booking/payment.ts를 수정해 줘. 테스트 파일은 고치지 마."
```

## 09 루프 기록 화면 · 스모크 테스트 · 결제 위젯 시연 서버

```text
방금 돌린 루프 기록을 읽어서 루프별 바퀴 결과와 최종 상태를 한눈에 보여 주는 라이트 모드 화면을 만들어 줘.
```

```text
실제 토스 테스트 서버에 연결되는지만 확인하고 싶어. 없는 결제로 승인 API를 한 번 불러 인증을 확인하되 키는 출력하지 말고 스크립트로 남겨 줘.
```

```text
토스 결제 위젯으로 예약금 3,000원을 시험해 볼 작은 시연 화면을 만들어 줘. 결제가 끝나면 우리 승인 규칙으로 처리해 결과를 보여 주고, 실패 시 오류 코드와 사유를 표시해 줘.
```
