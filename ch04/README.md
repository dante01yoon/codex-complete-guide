# 4장 코덱스 CLI 고급 기능 활용하기

Codex CLI 0.174.0(macOS)과 챗GPT 데스크톱 앱에서 실행한 실습 자료입니다. 작성 기준일은 2026년 12월 8일이며, 책 본문 기준 버전인 0.180.0에서 일부 실습을 다시 실행해 확인했습니다. 0.180.0에서는 `-c` 옵션이 Deprecated로 표시되므로 평소에는 `config.toml`이나 `--profile`을 쓰세요. `codex exec`에서는 `--effort`와 `--verbosity`를, 대화 중에는 `/model --reasoning medium`을 쓸 수 있습니다.

| 폴더 | 내용 | 놓을 위치 |
|---|---|---|
| [profiles](profiles/) | 오픈라우터 제공자 정의, 오픈라우터·코드 검토용 프로필 | `~/.codex/` |
| [agents](agents/) | 검토 담당 커스텀 에이전트 `reviewer.toml` | 프로젝트의 `.codex/agents/` |
| [hooks](hooks/) | `hooks.json`, 알림 스크립트(macOS·Windows), rm 차단 스크립트 | `~/.codex/hooks.json`, `~/.codex/hooks/` |
| [exec](exec/) | `codex exec`용 출력 스키마와 PR 사전 검사 기준 | 실습 저장소 바깥 |
| [pr-check-practice](pr-check-practice/) | [실습 03] PR 사전 검사 저장소 원본 | `bash setup.sh ~/Documents/pr-check-practice` |
| [racing-game](racing-game/) | [실습 04] 3D 레이싱 게임 완성본(출발 카운트다운, 밝은 테마 포함) | `~/Documents/racing-game` |

## 실행 메모

- 오픈라우터 키는 파일에 적지 말고 `export OPENROUTER_API_KEY=...`로 환경 변수에 넣으세요.
- 훅 스크립트는 `chmod +x`로 실행 권한을 주고, 코덱스를 실행한 뒤 `/hooks`에서 신뢰해야 동작합니다.
- `[실습 03]` PR 사전 검사를 따라 할 때는 `ch04/exec/`의 스키마·기준 파일을 실습 저장소 바깥(`~/Documents/`)으로 복사해 두세요: `cp ch04/exec/result-schema.json ch04/exec/pr-check-schema.json ch04/exec/pr-check.md ~/Documents/`
- 레이싱 게임(`ch04/racing-game/`, Vite + TypeScript `src/*.ts`, 테스트 3개 `tests/race.test.mjs`)은 `cd racing-game && npm ci && npm run dev`로 실행하고, `npm test`로 테스트 3개를 확인합니다.

## 실습에 사용한 모델

| 실습 | 사용한 모델 | 권장 |
|---|---|---|
| [실습 02] 알림창 | GPT-6.2-Sol(medium) | 가벼운 모델로 충분 |
| [실습 03] PR 사전 검사 | GPT-6.2-Sol(medium) | GPT-6.2-Sol(low~medium), 중요한 리뷰만 GPT-6.2-Astra |
| [실습 04] 3D 레이싱 게임 | 계획 medium, 첫 구현 xhigh, 기능 추가·플레이 테스트 medium (GPT-6.2-Sol) | 첫 구현은 high~xhigh 또는 GPT-6.2-Astra |
