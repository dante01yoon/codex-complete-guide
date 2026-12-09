# Tasks: 예약 시간 겹침과 차량 커넥터 호환

**입력 문서** — [명세](spec.md), [계획](plan.md), [조사](research.md), [데이터 모델](data-model.md), [모듈 계약](contracts/booking-rules.md), [검증 가이드](quickstart.md)

**테스트 순서** — 테스트 작성 → 사용자 확인 → 기대한 이유의 실패 확인 → 구현 → 같은 테스트 통과 확인. 사용자 확인과 실패 근거가 모두 기록되기 전에는 해당 규칙을 구현하지 않는다. 구현 중 테스트를 수정·삭제·비활성화하지 않는다. 테스트를 바꿔야 하면 구현을 멈추고 사용자 확인과 실패 확인을 다시 거친다.

**범위** — Node.js·TypeScript·Vitest로 입력값을 받아 판정하는 예약 규칙을 만든다. 화면, 저장소, HTTP, 토스페이먼츠 연동과 실제 동시 요청 검증은 후속 작업이다. 이 목록의 T001~T024는 기능 명세의 세부 작업이며, [프로젝트 작업 목록](../../TASKS.md)의 T01·T05·T06 완료 여부는 해당 선행 작업과 지정 검증으로 판단한다.

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 저장소 루트의 `package.json`에 Node.js 기준과 TypeScript·Vitest 개발 의존성, `npm test` 및 `npm run typecheck` 스크립트를 구성한다. 호환되는 의존성 버전을 확인하고 `package-lock.json`에 기록한다.
- [X] T002 T001 이후 `tsconfig.json`에서 엄격 모드와 예약 규칙 및 테스트 파일의 타입 검사 범위를 설정한다. `package.json`의 스크립트와 잠금 파일을 [검증 가이드](quickstart.md)에 따라 확인한다.

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T003 `tests/booking/booking-rules.test.ts`에 초기 시간 테스트가 공유하는 시연 시각, 대상과 다른 충전기, 두 운전자, 확정 예약을 준비한다. 날짜와 `+09:00`을 명시하고 `specs/001-booking-eligibility/data-model.md`의 관련 필드에 맞춘다. 차량 지원 방식과 임시 확보 입력은 각각 T009와 T014에서 준비한다.

## Phase 3: User Story 1 - 같은 충전기의 빈 시간 예약 (Priority: P1)

**목표** — T05의 시간·충돌 규칙으로 동일 충전기의 겹치는 요청을 막고 앞 예약 종료 시각에 이어지는 요청을 허용한다.

**독립 검증** — 같은 충전기의 11:00~11:30 뒤 11:30~12:00은 허용, 11:00~12:00과 11:30~12:30은 거절, 다른 충전기의 같은 시간은 허용한다. S1.1의 결제 확정 부분은 T019에서 검증한다.

### 테스트, 사용자 확인, 구현 전 실패

- [X] T004 [US1] `tests/booking/booking-rules.test.ts`에 S1.1~S1.3의 시간 판정과 동일 구간, 포함 구간, 역방향으로 맞닿는 구간, 자정 경계, 같은 충전기 ID를 가진 다른 운영사·충전소의 사례를 작성한다. 확인 기준 3.1의 현재 시각, 예약 길이, 168시간 경계도 테스트한다.
- [X] T005 [US1] `tests/booking/booking-rules.test.ts`의 테스트와 `specs/001-booking-eligibility/spec.md`의 S1.1~S1.3을 제시해 사용자 확인을 받고 승인 대상과 결과를 `specs/001-booking-eligibility/tasks.md`에 기록한다.
- [X] T006 [US1] T005 이후 `tests/booking/booking-rules.test.ts`를 실행해 빠져 있는 시간 규칙 때문에 테스트가 실패하는지 확인한다. 환경·설정·가져오기 오류는 실패 근거에서 제외하고 실제 실패 메시지를 `specs/001-booking-eligibility/tasks.md`에 기록한다.

### 구현과 재검증

- [X] T007 [US1] T006 이후 `src/booking/booking-rules.ts`에 시간 판정과 확정 예약의 충돌 판정을 구현한다. 모델 제약 “세 값이 모두 같을 때 같은 충전기다.”, “시작 포함, 종료 제외다.”, “시작은 시연용 현재 시각보다 늦고 168시간 이내이며 KST 기준 정시 또는 30분이다. 길이는 30·60·90분이다.”를 적용한다.
- [X] T008 [US1] `tests/booking/booking-rules.test.ts`의 승인된 US1 테스트를 그대로 재실행하고 실제 결과를 `specs/001-booking-eligibility/tasks.md`에 기록한다.

## Phase 4: User Story 2 - 내 차량에 맞는 충전기 예약 (Priority: P1)

**목표** — T05의 호환 판정에서 PRD 대응표를 적용한다.

**독립 검증** — 같은 빈 시간을 사용해 NACS 차량의 타입 `10` 허용과 타입 `04` 거절, AC단상 차량의 타입 `08` 거절, 버스 전용·미확인 거절을 확인한다.

### 테스트, 사용자 확인, 구현 전 실패

- [ ] T009 [US2] `tests/booking/booking-rules.test.ts`에 S2.1~S2.5와 `PRD.md`의 `01`~`11` 대응표 전체를 독립된 시간 입력으로 검증하는 사례를 작성한다. 지원 방식 미확인과 빈 목록, 타입 누락·미등록, 복합 타입에서 한 가지 일치와 모든 방식 불일치를 각각 확인한다.
- [ ] T010 [US2] `tests/booking/booking-rules.test.ts`의 호환 테스트와 `PRD.md` 대응표를 제시해 사용자 확인을 받고 승인 대상과 결과를 `specs/001-booking-eligibility/tasks.md`에 기록한다.
- [ ] T011 [US2] T010 이후 `tests/booking/booking-rules.test.ts`를 실행해 빠져 있는 호환 판정 때문에 실패하는지 확인하고 실제 실패 메시지를 `specs/001-booking-eligibility/tasks.md`에 기록한다.

### 구현과 재검증

- [ ] T012 [US2] T011 이후 `src/booking/booking-rules.ts`에 `PRD.md`의 코드별 지원 방식 판정을 구현한다. 모델 제약 “누락된 타입과 미등록 타입도 전달 가능하다.”, “지원 방식 미확인과 빈 목록에는 일치하는 방식이 없다.”, “복합 타입은 한 가지가 일치하면 된다. 버스 전용은 승용차 대상에서 제외한다.”를 적용한다.
- [ ] T013 [US2] `tests/booking/booking-rules.test.ts`에서 승인된 US2 테스트와 US1 회귀 테스트를 그대로 재실행하고 결과를 `specs/001-booking-eligibility/tasks.md`에 기록한다.

## Phase 5: User Story 3 - 임시 확보 중 중복 예약 방지 (Priority: P1)

**목표** — T05에서 임시 확보 만료와 후속 요청 판정을 완성하고, 다음 작업인 T06에서 입력으로 받은 테스트 승인 결과의 확정을 판정한다.

**독립 검증** — 09:00:00에 생성한 임시 확보에 대해 09:09:59에는 겹치는 요청을 거절하고 09:10:00에는 허용한다. 첫 확보 결과를 상태에 적용한 뒤 두 번째 요청을 평가해 거절을 확인한다. 확정 판정은 유효한 임시 확보와 승인 결과를 입력으로 검증한다.

### T05 임시 확보 테스트와 구현

- [ ] T014 [US3] `tests/booking/booking-rules.test.ts`에 S3.2 만료 경계와 S3.1의 순차 상태 적용을 작성한다. 허용된 첫 요청의 임시 확보를 다음 입력에 반영한 후 겹치는 요청이 거절되는지, 빈 시간이지만 호환되지 않는 경우와 호환되지만 시간이 겹치는 경우가 각각 거절되는지 확인한다.
- [ ] T015 [US3] `tests/booking/booking-rules.test.ts`의 임시 확보 테스트와 `specs/001-booking-eligibility/spec.md`의 S3.1~S3.2를 제시해 사용자 확인을 받고 `specs/001-booking-eligibility/tasks.md`에 기록한다.
- [ ] T016 [US3] T015 이후 `tests/booking/booking-rules.test.ts`를 실행해 빠져 있는 임시 확보·만료 규칙 때문에 실패하는지 확인하고 `specs/001-booking-eligibility/tasks.md`에 기록한다.
- [ ] T017 [US3] T016 이후 `src/booking/booking-rules.ts`에서 시간·호환·기존 이용 자격·충돌 판정을 합쳐 허용 여부, 거절 원인, 허용 시 만료 시각을 반환한다. “임시 확보는 생성 시각과 만료 시각을 가진다.”와 “생성 후 정확히 10분부터 미승인 임시 확보는 충돌 판정에서 제외된다.”를 적용한다.
- [ ] T018 [US3] `tests/booking/booking-rules.test.ts`에서 승인된 임시 확보 테스트와 앞선 회귀 테스트를 그대로 재실행하고 실제 결과를 `specs/001-booking-eligibility/tasks.md`에 기록한다.

### T06 확정 테스트와 구현

- [ ] T019 [US3] T018 이후 `tests/booking/booking-rules.test.ts`에 FR-006과 확인 기준 3.3·3.4의 규칙 검증을 작성한다. 3,000원 테스트 승인 입력의 기한 내 확정, 정확한 만료 시각에 도착한 승인, 실패·대상 불일치, 다른 예약과의 충돌 재검증, 이용 중 예약을 포함한 1인 1건, 같은 승인 결과의 재처리, S1.1 연속 예약의 확정과 앞 예약 유지 사례를 포함한다.
- [ ] T020 [US3] `tests/booking/booking-rules.test.ts`의 확정 테스트와 `ACCEPTANCE_CRITERIA.md`의 관련 기준을 제시해 사용자 확인을 받고 `specs/001-booking-eligibility/tasks.md`에 기록한다.
- [ ] T021 [US3] T020 이후 `tests/booking/booking-rules.test.ts`를 실행해 빠져 있는 확정 판정 때문에 실패하는지 확인하고 `specs/001-booking-eligibility/tasks.md`에 기록한다.
- [ ] T022 [US3] T021 이후 `src/booking/booking-rules.ts`에 확정 판정을 구현한다. 입력 필드는 “대상 임시 확보 식별자, 승인 결과 식별자, 테스트 승인 결과와 도착 시각.”을 따르고, “1인 1건 판단에는 이용 중인 예약도 포함된다.”와 “자신의 임시 확보는 자기 확정을 가로막는 충돌에 포함하지 않는다.”를 적용한다. 처리된 동일 승인은 두 번째 확정을 만들지 않는다.
- [ ] T023 [US3] `tests/booking/booking-rules.test.ts`의 승인된 확정 테스트와 앞선 회귀 테스트를 그대로 재실행하고 실제 결과를 `specs/001-booking-eligibility/tasks.md`에 기록한다.

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T024 `specs/001-booking-eligibility/quickstart.md`에 따라 `npm test`와 `npm run typecheck`를 실행하고 `specs/001-booking-eligibility/tasks.md`에 기록한다. 실제 동시 요청·테스트 결제·저장소 연동은 미실행과 이유를 남긴다. 전체 선행 작업과 통합 검증을 마쳐야 루트 `TASKS.md`의 해당 작업을 완료로 표시할 수 있다.

## Dependencies & Execution Order

```text
T001 → T002 → T003
  → US1 (T004 → T005 → T006 → T007 → T008)
  → US2 (T009 → T010 → T011 → T012 → T013)
  → US3 T05 (T014 → T015 → T016 → T017 → T018)
  → US3 T06 (T019 → T020 → T021 → T022 → T023)
  → T024
```

테스트가 환경이나 모듈 연결 문제로 실행되지 않으면 먼저 그 문제를 해소한다. 검증 대상 규칙의 결과를 실제 기대값과 비교해 실패하는 상태가 확인되어야 구현으로 넘어간다.

### Parallel Opportunities

모든 스토리가 같은 테스트 파일과 구현 파일을 사용하므로 병렬로 편집할 작업에는 표시를 붙이지 않았다. 문서를 읽는 검토는 테스트 작성과 병행할 수 있다.

- **US1** — 구간 경계 테스트를 작성하는 동안 기존 확인 기준 3.1의 시간 경계를 검토한다.
- **US2** — 호환 테스트를 작성하는 동안 PRD 대응표의 코드별 기대 결과를 대조한다.
- **US3** — 임시 확보 또는 확정 테스트를 작성하는 동안 관련 확인 기준의 만료·승인 시나리오를 검토한다.

## Implementation Strategy

첫 검증 단위는 **US1의 시간 겹침 규칙**이다. 이어 US2 호환 판정과 US3의 T05 임시 확보를 연결하고, T06 확정 판정을 별도 테스트 확인 뒤에 추가한다. 각 단계에서 테스트 명령과 실제 결과를 [검증 기록](#검증-기록)에 남긴다.

## 검증 기록

| 작업 | 기록 |
| --- | --- |
| T001–T002 | `npm ls --depth=0`, `vitest --version`, `tsc --showConfig`로 설치 및 설정을 확인했다. Vitest 4.1.12 설치 시 npm 감사 결과는 취약점 0건이었다. |
| T003–T004 | US1의 22개 테스트 사례를 작성하고 구문을 정적으로 확인했다. |
| T005 | 사용자가 테스트가 명세와 일치한다고 확인했다. 승인된 테스트와 규칙 없는 실행 진입점을 `315c149`에 커밋했다. |
| T006 | `npm test -- --reporter=dot` 실행 결과 22개 실패, 종료 코드 1. S1.1은 `AssertionError: expected undefined to be true`였다. 테스트가 실행되어 규칙 없는 진입점의 반환값을 검증했다. |
| T007–T008 | 구현 후 같은 명령으로 22개 통과, 종료 코드 0. `npm run typecheck` 통과. `git diff --exit-code 315c149 -- tests/booking/booking-rules.test.ts`로 테스트 파일이 커밋과 동일함을 확인했다. |
