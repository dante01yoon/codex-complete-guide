# 14장 실습 자료 — 에이전트의 작업 환경을 설계하는 하네스 엔지니어링

『코덱스 완벽 가이드』 2판 14장의 실습 기준 파일과 프롬프트입니다.
실습은 **GPT-6.2-Sol(medium)** 모델, 기본 권한(`승인 요청`, 08~10은 `전체 액세스`), 한국어 라이트 모드 환경에서 진행했습니다.

## 폴더 구성

- `ev-booking/` — 13장 결과물(`src/booking`, `tests/booking`, 루트 `PRD.md`·`ACCEPTANCE_CRITERIA.md`·`TASKS.md`·`OPEN_QUESTIONS.md`, 단위 테스트 33개) 위에 [실습 14] 01~05를 마친 상태입니다. `.codex/hooks.json`, `.codex/harness.mjs`, `AGENTS.md`, `docs/harness.md`가 포함되어 있습니다.
- `harness-on/` — `ev-booking/`에 06단계 하네스 확인 화면(`demo/`)을 추가하고 단위 테스트 33개 + 데모 통합 테스트 2개를 통과시킨 상태입니다(본문 06단계 실행에서는 세 검증 항목을 테스트 3개로 나누어 작성했으며, 이 저장소의 `demo/verify.mjs`는 같은 내용을 통합 테스트 2개로 묶어 검증합니다. 본문 07단계 대조 화면은 이 저장소의 완성된 데모(통합 테스트 2개)를 복사해 실행한 결과입니다).
- `harness-off/` — `harness-on/`에서 `.codex/`, `AGENTS.md`, `.specify/`, `docs/harness.md`를 제거한 대조군입니다.
- `harness-feature/` — `harness-on/`을 `cp -R ~/harness-demo/harness-on ~/harness-demo/harness-feature`로 복사한 뒤 08(화면 확인 도구 `npm run ui:check`)·09(맞춤 린트 `npm run lint`)·10(‘내 예약’ 화면과 모의 취소 확인 창)을 모두 마친 상태입니다.
- `setup-harness-demo.sh` — `harness-on/`과 `harness-off/`를 `~/harness-demo/` 아래로 복사하고 각각 독립된 git 저장소로 준비하는 스크립트입니다. 본문 06·07에서 확인 화면을 직접 만들 수 있도록 기본으로는 `demo/`를 빼고 복사합니다. 완성된 확인 화면을 바로 쓰려면 `bash ch14/setup-harness-demo.sh --with-demo`로 실행하고 07부터 진행하세요. 두 확인 화면을 나란히 띄울 때는 두 번째를 `PORT=4175 node demo/server.mjs`처럼 다른 포트로 실행합니다.
- `ev-booking/.codex/README.md` — 훅 스크립트(`harness.mjs`)에 입력을 직접 넣어 시험하는 명령입니다.
- `prompts.md` — 본문 `[실습 14]`에서 실제로 보낸 `[나]` 프롬프트 목록입니다.

## 테스트 작성 스위치(`.codex/TEST_WRITING`)

- **스위치 켬(기준 쓰기)**: `touch .codex/TEST_WRITING` — `tests/` 파일 작성·수정을 허용합니다. 이 상태에서는 `Stop` 훅도 테스트 실패를 `decision: "block"`으로 막지 않고 `systemMessage`로 결과만 알리고 끝냅니다.
- **스위치 끔(기준 잠그고 구현)**: `rm .codex/TEST_WRITING` — 테스트 확인 후 스위치를 끄고 커밋하면 `PreToolUse` 훅이 `tests/` 수정 호출을 거부하고, `Stop` 훅은 첫 실패 시 한 번 수정을 요청합니다.
- 위 명령은 macOS·Linux 터미널(Windows는 Git Bash) 기준입니다.

## 주의사항

- 새롭거나 바뀐 훅은 신뢰하기 전까지 건너뜁니다. 앱의 `[설정 ➝ Hook]` 또는 CLI의 `/hooks`에서 프로젝트 훅을 확인하고 신뢰하세요.
- `harness-feature/`의 08~10처럼 로컬 서버와 브라우저를 직접 띄울 때만 격리된 실습 환경에서 `전체 액세스`를 사용하세요.
