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

## 실습 캡처 목록 (`book-assets/figures/ch13-ko/`)

| 번호 | 파일명 | 내용 |
|---|---|---|
| 04 | `13-ko_04_tdd_agents.png` | 13.4 TDD 규칙(`AGENTS.md`) 작성 |
| 05 | `13-ko_05_tdd_red.png` | 13.4 실패 테스트 작성(Red) |
| 06 | `13-ko_06_tdd_commit.png` | 13.4 실패 테스트 커밋 |
| 07 | `13-ko_07_tdd_goal.png` | 13.4 목표 모드 구현(Green) |
| 08 | `13-ko_08_tdd_verify.png` | 13.4 테스트 원본·통과 확인 |
| 09 | `13-ko_09_tdd_refactor.png` | 13.4 리팩터링(Refactor) |
| 10 | `13-ko_10_tdd_sidebar.png` | 13.4 완료된 스레드 상태 |
| 10b | `13-ko_10b_specify_init.png` | [실습 13] 01 스펙킷 초기화(`specify init`) |
| 11 | `13-ko_11_speckit_constitution.png` | [실습 13] 03 프로젝트 헌법 초안 작성 |
| 11b | `13-ko_11b_constitution_commit.png` | [실습 13] 04 헌법·기술 결정 커밋(`6e119d8`) |
| 11c | `13-ko_11c_connector_table.png` | [실습 13] 04 `PRD.md` 차량 커넥터 대응표(머리글~06) |
| 11d | `13-ko_11d_connector_table_bottom.png` | [실습 13] 04 `PRD.md` 차량 커넥터 대응표(07~출처) |
| 12 | `13-ko_12_speckit_spec.png` | [실습 13] 05 `spec.md` 경계 시나리오 |
| 13 | `13-ko_13_speckit_tasks.png` | [실습 13] 06 `tasks.md` 테스트 우선 작업 목록 |
| 14 | `13-ko_14_overlap_test.png` | [실습 13] 07 예약 겹침 실패 테스트 |
| 15 | `13-ko_15_red_to_green.png` | [실습 13] 08 겹침 규칙 구현(Red → Green) |
| 16 | `13-ko_16_overlap_verbose.png` | [실습 13] 08 Vitest 22개 통과 출력 |
| 17 | `13-ko_17_refund_red.png` | [실습 13] 09 환불 경계 실패 테스트 |
| 18 | `13-ko_18_refund_goal.png` | [실습 13] 10 환불 규칙 목표 모드 구현 |
| 19 | `13-ko_19_vitest_ui_red.png` | [실습 13] 10 Vitest UI 실패(Red) 화면 |
| 20 | `13-ko_20_vitest_ui_green.png` | [실습 13] 10 Vitest UI 통과(Green) 화면 |
| 21 | `13-ko_21_refund_verbose.png` | [실습 13] 10 환불·겹침 29개 통과 출력 |
| 22 | `13-ko_22_mutation_check.png` | [실습 13] 11 변이 점검 결과 |
| 24 | `13-ko_24_tdd_skill.png` | [실습 13] 12 `$test-driven-development` 체크인 규칙(29→33개) |
| 23 | `13-ko_23_superpowers_plugin.png` | 13.7 Superpowers 플러그인 설치 |
| 25 | `13-ko_25_verification_skill.png` | 13.7 `$verification-before-completion` 검증 |
| 26 | `13-ko_26_brainstorming_q1.png` | 13.8 `$brainstorming` 첫 번째 질문 |
| 27 | `13-ko_27_brainstorming_design.png` | 13.8 `$brainstorming` 설계 문서 완성 |
