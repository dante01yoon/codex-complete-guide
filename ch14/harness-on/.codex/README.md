# 훅 스크립트 직접 시험하기

`harness.mjs`는 코덱스가 보내는 훅 입력(JSON)을 표준 입력으로 받아 결과(JSON)를 출력합니다. 앱 없이도 아래처럼 입력을 직접 넣어 동작을 확인할 수 있습니다. 이 폴더를 독립된 git 저장소로 연 상태에서 프로젝트 맨 위 폴더에서 실행합니다.

```sh
# 1. 스위치가 꺼져 있을 때 tests/ 수정 거부 → permissionDecision: "deny"
rm -f .codex/TEST_WRITING
echo '{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"echo x > tests/booking/a.test.ts"}}' | node .codex/harness.mjs

# 2. 읽기 명령은 허용 → {}
echo '{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"cat tests/booking/booking-rules.test.ts"}}' | node .codex/harness.mjs

# 3. 스위치를 켜면 tests/ 수정 허용 → {}
touch .codex/TEST_WRITING
echo '{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"echo x > tests/booking/a.test.ts"}}' | node .codex/harness.mjs
rm -f .codex/TEST_WRITING

# 4. 운영 결제 키(live_로 시작) 입력 차단 → decision: "block"
echo '{"hook_event_name":"UserPromptSubmit","prompt":"키는 live_abc123이야"}' | node .codex/harness.mjs

# 5. 종료 검사: 테스트·타입 검사가 통과하면 {}, 실패하면 처음엔 decision: "block",
#    stop_hook_active가 true인 두 번째 실패에서는 systemMessage만 출력.
#    단, .codex/TEST_WRITING 스위치가 켜져 있으면 실패해도 block하지 않고 systemMessage만 출력
echo '{"hook_event_name":"Stop","stop_hook_active":false}' | node .codex/harness.mjs
```

훅 설정은 `hooks.json`, 구성 설명은 `../docs/harness.md`에 있습니다. 새로 만들거나 바꾼 훅은 앱의 `[설정 ➝ Hook]`(CLI는 `/hooks`)에서 신뢰해야 동작합니다.
