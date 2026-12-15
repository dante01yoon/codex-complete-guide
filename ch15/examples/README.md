# 15장 이론 절 예시

14장을 마친 `ev-booking`의 **복사본이나 별도 워크트리**에서 실행하고, 본 `ev-booking`에는 합치지 않습니다(그래야 뒤의 실습 테스트 개수가 맞습니다).

| 파일 | 절 | 쓰는 법 |
|---|---|---|
| `loop-min.sh` | 15.4 | 복사본에서 `tests/booking/format.test.ts`를 넣고 커밋한 뒤 `bash scripts/loop-min.sh "금액을 3,000원 형식으로 표시하는 함수 테스트를 통과하게 만들어 줘. 테스트는 고치지 마."` |
| `format.test.ts` | 15.4 | 사람이 먼저 쓴 테스트. `tests/booking/`에 둡니다 |
| `notice.test.ts` | 15.6 | 사람이 먼저 쓴 테스트. `tests/booking/`에 둡니다 |
| `compare.sh` | 15.6 | `git worktree add`로 만든 두 복사본에서 `npm ci`와 훅 신뢰(`/hooks`)를 마치고 같은 요청을 돌린 뒤 `bash scripts/compare.sh ../best-demo-a ../best-demo-b` |

- 워크트리에는 `node_modules`가 따라오지 않으므로 각 복사본에서 `npm ci`를 먼저 실행합니다.
- 코덱스의 훅 신뢰는 폴더의 절대 경로별로 저장되므로, 새 워크트리에서 `codex`를 한 번 열어 `/hooks`로 프로젝트 훅을 신뢰한 뒤 `codex exec -s workspace-write`를 실행합니다.
- 실행이 끝나면 각 워크트리에서 `git diff --stat <승인-커밋> -- tests/`와 `git status --short -- tests/`로 테스트가 그대로인지 확인합니다.
- 스크립트에서 `codex exec`를 부를 때는 `< /dev/null`을 붙입니다. 붙이지 않으면 추가 입력을 기다리며 멈출 수 있습니다.
- `compare.sh`는 각 복사본의 테스트 결과, `HEAD`와 비교한 `src` 변경 줄 수, `src/booking/notice.ts`가 `booking-rules.ts`의 함수를 재사용했는지를 보여 줍니다.
