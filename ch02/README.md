# 2장 나에게 맞는 코덱스 작업 환경 설정하기

1장의 틱택토 게임이 있는 `codex-practice` 폴더에서 이어서 실습합니다.

## 설정 파일 예시 ([config](config/))

| 파일 | 복사할 위치 | 관련 절 |
|---|---|---|
| `user-config.toml` | `~/.codex/config.toml` | 02.1 사용자 설정 |
| `project/.codex/config.toml` | `codex-practice/.codex/config.toml` | 02.1 프로젝트 설정 |
| `fast.config.toml` | `~/.codex/fast.config.toml` | 02.1 프로필(`codex --profile fast`) |
| `permissions.toml` | `config.toml`에 내용 추가 | 02.6 권한 설정 |

설정이 겹칠 때 우선순위: 기본값 < 사용자 설정 < 프로필 < 프로젝트 설정 < 실행 옵션(`-c`, `-m`).
지금 적용된 설정 층은 코덱스에서 `/debug-config`로 확인할 수 있습니다.

## 절별 명령과 요청

### 02.1 설정 파일
> **참고 (Codex CLI 0.180.0):** `-c` 옵션은 `codex --help`에서 `Deprecated`로 표시됩니다. `model_reasoning_effort` 같은 기존 항목은 계속 동작하지만, 새 설정은 `config.toml`이나 `--profile`, 전용 옵션(`-m` 등)으로 지정하는 편을 권합니다.

```sh
codex --profile fast
codex -m gpt-6.2-astra
codex -c model_reasoning_effort=low
```

### 02.2 추론 수준 비교
```sh
codex -c model_reasoning_effort=low
codex -c model_reasoning_effort=xhigh
```
```text
index.html에서 승리를 판정하는 방법을 세 문장으로 설명해줘. 파일은 수정하지 말아줘.
```

### 02.4 웹 검색
```sh
codex --search
```
```text
코덱스 CLI의 최신 버전이 몇인지 웹에서 찾아 알려줘. 확인한 출처 링크도 함께 적어줘.
```

### 02.5 멘션과 이미지
```text
@index.html 파일에서 [다시 시작] 버튼이 하는 일을 한 문장으로 설명해줘. 파일은 수정하지 말아줘.
```
[assets/win.png](assets/win.png)를 실습 폴더에 복사한 뒤 실행합니다. 요청을 `-i` 옵션 앞에 씁니다.
```sh
codex "이 스크린샷에서 누가 어떤 줄로 이겼는지, 승리한 칸이 어떻게 표시되는지 설명해줘. 파일은 수정하지 말아줘." -i win.png
```

### 02.6 권한
```text
내 문서 폴더에 메모 파일을 하나 만들고 권한 테스트라고 한 줄 적어줘.
```
```sh
codex --sandbox read-only --ask-for-approval on-request
```

### 02.7 내장 브라우저로 결과 확인
```text
@브라우저 로 이 폴더의 틱택토 게임을 로컬 서버로 열어 X가 위쪽 가로줄로 이기는지 직접 확인해줘. 파일은 고치지 말고, 끝나면 서버를 꺼줘.
```

### 02.8 IDE
```text
지금 열려 있는 파일에서 승리 조합을 정의한 코드를 찾아 몇 번째 줄인지와 하는 일을 짧게 설명해줘. 파일은 수정하지 말아줘.
```
```text
[다시 시작] 버튼의 글자를 '새 게임'으로 바꿔줘. 다른 부분은 수정하지 말아줘.
```
IDE의 [Undo]는 Git 저장소에서만 동작합니다.
