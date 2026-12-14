#!/bin/bash
# 사용법: bash scripts/loop-min.sh "작업 설명" (테스트가 통과할 때까지 최대 3회 수정)
if npx vitest run > test.log 2>&1; then
  echo "[시작 검사] 테스트 모두 통과: $(grep -E ' Tests ' test.log)"; exit 0
fi
for round in 1 2 3; do
  failed=$(grep -E 'FAIL|Error:' test.log | head -10)
  echo "[${round}바퀴] 실패 → 코덱스에게 넘깁니다"
  echo "$failed" | sed 's/^/    /'
  codex exec -s workspace-write "$1
지금 실패하는 테스트와 오류:
$failed
테스트 파일은 고치지 말고 구현을 고쳐 줘." < /dev/null > "codex-${round}.log" 2>&1
  if npx vitest run > test.log 2>&1; then
    echo "[${round}바퀴] 테스트 모두 통과: $(grep -E ' Tests ' test.log)"; exit 0
  fi
done
echo "3회 수정 뒤에도 통과하지 못해 멈춥니다"; exit 1
