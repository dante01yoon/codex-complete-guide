# 5장 코덱스와 더 정확하고 효율적으로 일하기

챗GPT 데스크톱 앱(macOS)과 Codex CLI 0.177.4에서 실행한 실습 자료입니다. 작성 기준일은 2026년 12월 15일입니다.

| 경로 | 내용 |
|---|---|
| [habit-tracker](habit-tracker/) | [실습 05] 습관 트래커 완성본. `AGENTS.md`, 날짜 계산(`calendar.mjs`)과 테스트(`calendar.test.mjs`), 다크 모드(`theme.js`), 인계 노트(`docs/NOTES.md`) 포함 |
| [meta-prompt.md](meta-prompt.md) | 05.4에서 쓴 메타 프롬프트를 다시 쓸 수 있게 일반화한 것 |

## 실행

```sh
cd habit-tracker
python3 -m http.server 8765 --bind 127.0.0.1   # http://127.0.0.1:8765
node --test                                    # 날짜 계산 자동 테스트 (7개)
```

## 실습에 사용한 모델

| 실습 | 사용한 모델 | 권장 |
|---|---|---|
| [실습 05] 습관 트래커 | GPT-6.2-Sol(medium) | GPT-6.2-Sol(medium), 날짜 계산이 복잡하면 high |
| 05.4 다크 모드(메타 프롬프트) | GPT-6.2-Sol(medium) | 같음 |
