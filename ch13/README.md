# 13장 명세와 테스트를 기준으로 구현하는 스펙·테스트 주도 개발

『코덱스 완벽 가이드』 2판 13장 실습 자료입니다. 챗GPT 앱(macOS, Codex CLI 0.174.0 내장)과 GPT-6.2-Sol(medium)로 진행했습니다. 작성 기준일은 2026년 12월 8일입니다.

`tdd-practice/`는 ‘13.4 코덱스로 TDD 수행하기’와 13.7·13.8에서 쓰는 충전 요금 계산 연습 프로젝트의 시작 상태입니다. 수용 기준(`docs/acceptance.md`)과 개발 환경만 들어 있고 `src/`와 `tests/`는 비어 있습니다. 책 저장소에 연습 커밋이 쌓이지 않도록 저장소 밖으로 복사한 뒤 `npm ci`와 `git init`으로 첫 커밋을 만들고, 챗GPT 앱의 [프로젝트 선택]으로 복사한 폴더를 열어 책의 순서대로 요청해 보세요.

```sh
cp -R ch13/tdd-practice ~/Documents/tdd-practice
cd ~/Documents/tdd-practice
npm ci
git init && git add -A && git commit -m "초기 연습 프로젝트"
```

`ev-booking/`은 12장 결과물(`PRD.md`, `ACCEPTANCE_CRITERIA.md`, `TASKS.md`, `OPEN_QUESTIONS.md`, `AGENTS.md`)에서 이어서 [실습 13](01~12단계, Superpowers TDD 스킬 체크인 규칙 포함)을 마친 상태의 충전소 예약 서비스입니다. 스펙킷(1.1.0) 설정과 예약 겹침·환불·체크인 규칙 코드·테스트 33개가 더해졌습니다.

| 파일 | 내용 |
|---|---|
| `ev-booking/.specify/memory/constitution.md` | 테스트 우선 원칙을 넣은 프로젝트 헌법(v1.0.0) |
| `ev-booking/specs/001-booking-eligibility/` | 예약 시간 겹침·차량 커넥터 호환 기능의 `spec.md`, `plan.md`, `tasks.md` 등 |
| `ev-booking/src/booking/booking-rules.ts` | 예약 시간·겹침 판정, 운전자 취소 환불액 계산, 일반 예약 체크인 시각 판정 순수 함수 |
| `ev-booking/tests/booking/` | 예약 겹침(22개), 운전자 취소 환불 경계(7개), 체크인 가능 시각 경계(4개) Vitest 테스트 33개 |
| `prompts.md` | 13장에서 보낸 요청 프롬프트와 명령 |

## 실행 방법

```sh
cd ev-booking
npm ci
npx vitest run
```

`ev-booking` 폴더는 11장의 `ev-map` 폴더와 같은 위치에 두세요. 이 서비스는 학습용 가상 예약 서비스입니다.
