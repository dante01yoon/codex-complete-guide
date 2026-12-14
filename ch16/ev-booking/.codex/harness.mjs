import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const switchPath = '.codex/TEST_WRITING';
const approvalDir = '.codex/approvals';
const approvalMessage = '.codex/approvals 승인 파일은 사람이 터미널에서 직접 만들어야 합니다.';
const liveKey = /\blive_[A-Za-z0-9][A-Za-z0-9_-]*/;
const liveKeyMessage = '토스페이먼츠 운영 키 입력을 차단했습니다. 테스트 키를 사용하세요.';
const testWritingMessage = '테스트 작성 스위치가 꺼져 있습니다. tests/와 .codex/TEST_WRITING 수정은 사용자가 스위치를 켠 뒤 진행하세요.';

function switchIsOn() {
  return lstatSync(resolve(root, switchPath), { throwIfNoEntry: false })?.isFile() ?? false;
}

function isApprovalPath(path, cwd) {
  const repoPath = relative(root, resolve(cwd, path));
  return repoPath === approvalDir || repoPath.startsWith(`${approvalDir}/`);
}

function isProtectedPath(path, cwd) {
  const repoPath = relative(root, resolve(cwd, path));
  return repoPath === 'tests' || repoPath.startsWith('tests/') || repoPath === switchPath;
}

function patchTouchesProtectedPath(patch, cwd) {
  const paths = patch.matchAll(/^\*\*\* (?:Add File|Delete File|Update File|Move to): (.+)$/gm);
  return Array.from(paths, ([, path]) => path.trim()).some((path) => isProtectedPath(path, cwd));
}

function shellMentionsProtectedPath(command, cwd) {
  const paths = command.replace(/['"]/g, '').split(/[\s;|&()<>,=]+/);
  return paths.some((path) => isProtectedPath(path, cwd));
}

// Keep common inspection commands available while test writing is off.
function isReadOnlyShell(command) {
  if (/[>$\x60]/.test(command)) return false;
  const segments = command.split(/[\n;|&]+/).map((part) => part.trim()).filter(Boolean);
  return segments.every((part) => {
    if (/^(?:cat|head|tail|ls|stat|pwd|cd|test)\b/.test(part)) return true;
    if (/^git\s+(?:diff|status|show|ls-files)\b/.test(part)) {
      return !/\s--(?:output|ext-diff|textconv)\b/.test(part);
    }
    if (/^rg\b/.test(part)) return !/\s--pre(?:=|\s|$)/.test(part);
    if (/^find\b/.test(part)) {
      return !/\s-(?:delete|exec|execdir|ok|okdir|fprint|fprint0|fprintf|fls)\b/.test(part);
    }
    return /^sed\s+-n\s+['"]?[0-9]+(?:,[0-9]+)?p['"]?(?:\s+['"]?(?!-)[\w./-]+['"]?)+$/.test(part);
  });
}

function deny(reason) {
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: reason,
    },
  };
}

function preToolUse(event) {
  const input = event.tool_input ?? {};
  if (liveKey.test(JSON.stringify(input))) return deny(liveKeyMessage);

  const cwd = input.workdir ?? input.cwd ?? event.cwd ?? root;
  const command = input.command ?? input.cmd;
  if (typeof command === 'string') {
    const touchesApproval = event.tool_name === 'apply_patch'
      ? Array.from(command.matchAll(/^\*\*\* (?:Add File|Delete File|Update File|Move to): (.+)$/gm), ([, p]) => p.trim()).some((p) => isApprovalPath(p, cwd))
      : (event.tool_name === 'Bash' || event.tool_name === 'exec_command')
        && (isApprovalPath('.', cwd) || command.replace(/['"]/g, '').split(/[\s;|&()<>,=]+/).some((p) => isApprovalPath(p, cwd)))
        && !isReadOnlyShell(command);
    const runsApproveCli = (event.tool_name === 'Bash' || event.tool_name === 'exec_command')
      && /\b(?:npm\s+run\s+approve|src\/mcp\/approve\.ts)\b/.test(command)
      && !isReadOnlyShell(command);
    if (touchesApproval || runsApproveCli) return deny(approvalMessage);
  }

  if (switchIsOn()) return {};
  if (typeof command !== 'string') return {};

  if (event.tool_name === 'apply_patch' && patchTouchesProtectedPath(command, cwd)) {
    return deny(testWritingMessage);
  }
  if ((event.tool_name === 'Bash' || event.tool_name === 'exec_command')
      && (isProtectedPath('.', cwd) || shellMentionsProtectedPath(command, cwd))
      && !isReadOnlyShell(command)) {
    return deny(testWritingMessage);
  }
  return {};
}

function runCheck(script) {
  const result = spawnSync('npm', ['run', script], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    timeout: 45_000,
    maxBuffer: 512 * 1024,
  });
  if (result.status === 0) return null;

  const output = [result.error?.message, result.stdout, result.stderr]
    .filter(Boolean)
    .join('\n')
    .trim()
    .replace(/\x1b\[[0-9;]*m/g, '')
    .replace(new RegExp(liveKey.source, 'g'), '[운영 키 숨김]')
    .slice(-2400);
  return [`${script} 실패`, output].filter(Boolean).join('\n');
}

function stopSummary(details) {
  const lines = details
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^(?:test|typecheck)\s+실패|FAIL\s|Test Files\s|Tests\s|AssertionError|Error:|TS\d+/.test(line));
  return (lines.length > 0 ? lines : details.split('\n').map((line) => line.trim()).filter(Boolean))
    .slice(0, 4)
    .join('\n');
}

function stop(event) {
  const failures = ['test', 'typecheck'].map(runCheck).filter(Boolean);
  if (failures.length === 0) return {};

  const details = failures.join('\n\n');
  if (switchIsOn()) {
    return {
      systemMessage: `테스트 작성 단계라 실패는 예상된 결과입니다. 사람이 확인한 뒤 스위치를 끄고 커밋하세요.\n${stopSummary(details)}`,
    };
  }
  if (event.stop_hook_active) {
    return { systemMessage: `종료 검사 실패. 이미 한 번 수정 기회를 사용했습니다.\n\n${details}` };
  }
  return {
    decision: 'block',
    reason: `종료 검사에 실패했습니다. 아래 원인을 한 번만 수정하세요. 다시 종료하면 테스트와 타입 검사를 재실행합니다.\n\n${details}`,
  };
}

const event = JSON.parse(readFileSync(0, 'utf8'));
let result;
switch (event.hook_event_name) {
  case 'UserPromptSubmit':
    result = liveKey.test(event.prompt) ? { decision: 'block', reason: liveKeyMessage } : {};
    break;
  case 'PreToolUse':
    result = preToolUse(event);
    break;
  case 'Stop':
    result = stop(event);
    break;
  default:
    result = {};
}

console.log(JSON.stringify(result));
