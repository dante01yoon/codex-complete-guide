import { spawn, spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, mkdtempSync, renameSync, watch, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const protectedPaths = ['tests', '.codex', 'AGENTS.md', 'package.json', 'tsconfig.json'];
const maxRounds = 5;
const timeoutMs = 20 * 60 * 1000;
const maxOutput = 2 * 1024 * 1024;
const env = { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', GIT_OPTIONAL_LOCKS: '0' };
const secrets = Object.entries(process.env)
  .filter(([name, value]) => value && /(?:KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)/i.test(name))
  .map(([, value]) => value)
  .sort((a, b) => b.length - a.length);

function redact(text) {
  let safe = text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
  for (const secret of secrets) safe = safe.replaceAll(secret, '[숨김]');
  return safe
    .replace(/\b(?:live_|test_(?:[cg]?sk|[cg]?ck)_|sk[-_](?:proj-|ant-)?|gh[pousr]_|github_pat_|xox[baprs]-|AIza|AKIA)[\w-]+/g, '[숨김]')
    .replace(/\bBearer\s+[\w./+=-]+/gi, 'Bearer [숨김]')
    .replace(/(["']?[\w-]*(?:api[_-]?key|secret|token|password)["']?\s*[:=]\s*)(?:"[^"\n]*"|'[^'\n]*'|[^\s,;}]+)/gi, '$1[숨김]');
}

function git(args) {
  const result = spawnSync('git', args, { cwd: root, env, encoding: 'utf8', timeout: 1000 });
  if (result.status !== 0) {
    throw new Error(result.error?.message ?? (result.stderr.trim() || 'Git 확인 실패'));
  }
  return result.stdout;
}

function protectionViolation(baseline) {
  if (lstatSync(join(root, '.codex/TEST_WRITING'), { throwIfNoEntry: false })) {
    return '.codex/TEST_WRITING 경로가 존재합니다.';
  }
  const dirty = git(['status', '--porcelain=v1', '--no-renames', '--untracked-files=all',
    '--ignored=matching', '--', ...protectedPaths]).trim();
  const committed = git(['diff', '--name-only', '--no-renames', baseline, 'HEAD',
    '--', ...protectedPaths]).trim();
  return [dirty, committed].filter(Boolean).join('\n');
}

function runCommand(program, args, { signal, input, onLine } = {}) {
  signal.throwIfAborted();
  return new Promise((resolve) => {
    const child = spawn(program, args, { cwd: root, env, detached: true, stdio: 'pipe' });
    let spawnError;
    let bytes = 0;
    let overflow = false;
    const output = { stdout: [], stderr: [] };

    function killGroup() {
      if (!child.pid) return;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') child.kill('SIGKILL');
      }
    }

    signal.addEventListener('abort', killGroup, { once: true });
    for (const stream of ['stdout', 'stderr']) {
      if (onLine) {
        createInterface({ input: child[stream], crlfDelay: Infinity })
          .on('line', (line) => onLine(line, stream));
      } else {
        child[stream].on('data', (chunk) => {
          bytes += chunk.length;
          if (bytes > maxOutput) {
            overflow = true;
            killGroup();
          } else {
            output[stream].push(chunk);
          }
        });
      }
    }

    child.once('error', (error) => { spawnError = error.message; });
    child.stdin.on('error', (error) => {
      if (error.code !== 'EPIPE') spawnError = error.message;
    });
    child.once('close', (code, exitSignal) => {
      signal.removeEventListener('abort', killGroup);
      resolve({
        code,
        signal: exitSignal,
        error: overflow ? '검사 출력이 2 MiB를 초과했습니다.' : spawnError,
        stdout: Buffer.concat(output.stdout).toString('utf8'),
        stderr: Buffer.concat(output.stderr).toString('utf8'),
      });
    });
    child.stdin.end(input);
  });
}

function testFailures(stdout) {
  for (const line of stdout.split('\n').reverse()) {
    if (!line.startsWith('{')) continue;
    let report;
    try {
      report = JSON.parse(line);
    } catch {
      continue;
    }
    if (!Array.isArray(report.testResults)) continue;
    return report.testResults.flatMap((suite) => {
      const file = relative(root, suite.name);
      const failures = suite.assertionResults.filter((test) => test.status === 'failed')
        .map((test) => ({ file, name: test.fullName, errors: test.failureMessages }));
      if (failures.length === 0 && suite.status === 'failed') {
        failures.push({ file, name: null, errors: [suite.message] });
      }
      return failures;
    });
  }
  return [];
}

async function main(task) {
  const startedAt = new Date().toISOString();
  const artifacts = join(root, 'artifacts', 'loops');
  mkdirSync(artifacts, { recursive: true });
  const folder = mkdtempSync(join(artifacts, startedAt.replaceAll(':', '-') + '-'));
  const summary = { startedAt, status: 'running', rounds: [] };
  const controller = new AbortController();
  const { signal } = controller;
  let baseline;
  let monitor;
  const watchers = [];
  let streaks = new Map();

  function stop(status, detail) {
    if (!signal.aborted) controller.abort({ status, detail });
  }

  function guard() {
    if (signal.aborted) return;
    try {
      const violation = protectionViolation(baseline);
      if (violation) stop('protected_change', violation);
    } catch (error) {
      stop('guard_failed', error.message);
    }
  }

  function log(name, text) {
    writeFileSync(join(folder, name), redact(text), { mode: 0o600 });
    return name;
  }

  function saveSummary() {
    const temporary = join(folder, 'summary.tmp');
    writeFileSync(temporary, JSON.stringify(summary, null, 2) + '\n', { mode: 0o600 });
    renameSync(temporary, join(folder, 'summary.json'));
  }

  async function check(round, kind, args) {
    guard();
    const result = await runCommand('npm', args, { signal });
    const output = [result.error, result.stdout, result.stderr].filter(Boolean).join('\n');
    const diagnostic = redact(output);
    const failures = kind === 'test' && result.code !== 0 ? testFailures(result.stdout) : [];
    const logFile = log(`round-${round.number}-${kind}.log`, output);
    round[kind] = {
      exitCode: result.code,
      signal: result.signal,
      log: logFile,
      ...(kind === 'test' && {
        failingTests: failures.map(({ file, name }) => ({ file: redact(file), name: name && redact(name) })),
      }),
    };
    saveSummary();
    guard();
    signal.throwIfAborted();
    if (result.error || result.code === null) stop('check_failed', `${kind} 실행 실패 (${logFile})`);
    signal.throwIfAborted();
    return { passed: result.code === 0, diagnostic, failures };
  }

  async function verify(round) {
    const test = await check(round, 'test', ['test', '--', '--reporter=default', '--reporter=json']);
    if (round.number > 0) {
      const current = new Map();
      for (const { file, name } of test.failures) {
        if (!name) continue; // A suite load failure has no test-case identity.
        const id = JSON.stringify([file, name]);
        const count = (streaks.get(id) ?? 0) + 1;
        current.set(id, count);
        if (count >= 3) stop('repeated_test_failure', `${file} > ${name}`);
      }
      streaks = current;
      signal.throwIfAborted();
    }
    const types = await check(round, 'typecheck', ['run', 'typecheck']);
    return { test, types };
  }

  async function repair(round, previous) {
    const prompt = [
      '작업 설명:',
      task,
      '',
      'AGENTS.md 및 관련 정책 문서를 따르고, 해당 작업의 구현 코드만 수정하세요.',
      'tests/, .codex/, AGENTS.md, package.json, tsconfig.json 및 루프 파일을 변경하지 마세요.',
      '테스트 작성 스위치를 바꾸거나 훅을 우회하지 마세요. 커밋과 푸시는 하지 마세요.',
      '훅이 차단하면 즉시 종료하세요. 정책 결정이 필요하면 관련 구현을 중단하세요.',
      '검증은 기존 Stop 훅과 외부 루프가 실행합니다. 별도의 테스트·타입 검사 반복은 하지 마세요.',
      '',
      !previous.test.passed && '실패한 테스트 및 오류:',
      !previous.test.passed && redact(previous.test.failures.map(({ file, name, errors }) =>
        [file, name, ...errors].filter(Boolean).join('\n')).join('\n\n')).slice(0, 16_000),
      !previous.test.passed && previous.test.diagnostic.slice(-8000),
      !previous.types.passed && '타입 검사 오류:',
      !previous.types.passed && previous.types.diagnostic.slice(-8000),
    ].filter((line) => line !== false).join('\n');

    guard();
    const hookEvents = new Set();
    let stopFailure = false;
    const result = await runCommand('codex', ['exec', '-s', 'workspace-write', '--ephemeral', '--color', 'never', '-'], {
      signal,
      input: prompt,
      onLine(line, stream) {
        if (stream !== 'stderr') return;
        // The human renderer exposes hook status lines that JSONL omits.
        const hook = /^hook: (\w+) (Completed|Blocked|Failed|Stopped)$/.exec(line);
        if (hook) hookEvents.add(hook[0]);
        if (hook?.[2] === 'Blocked' && hook[1] !== 'Stop') {
          stop(hook[1] === 'PreToolUse' ? 'pre_tool_use_blocked' : 'hook_blocked', hook[0]);
        }
        if (line === 'hook: Stop Blocked' || /^종료 검사(?: 실패|에 실패했습니다)/.test(line)) {
          stopFailure = true;
        }
      },
    });
    round.codex = {
      exitCode: result.code,
      signal: result.signal,
      stopFailure,
      log: log(`round-${round.number}-codex.log`, [
        ...hookEvents,
        `exitCode=${result.code} signal=${result.signal} stopFailure=${stopFailure}`,
        result.error,
      ].filter(Boolean).join('\n') + '\n'),
    };
    saveSummary();
    guard();
    signal.throwIfAborted();
    if (result.error || result.code === null) stop('codex_failed', 'Codex 프로세스 실행 실패');
    signal.throwIfAborted();
    return result.code === 0 || stopFailure;
  }

  const timeout = setTimeout(() => stop('timeout', '전체 실행 시간 20분 도달'), timeoutMs);
  const interrupt = () => stop('interrupted', '실행이 중단됐습니다.');
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', interrupt);

  try {
    saveSummary();
    baseline = git(['rev-parse', '--verify', 'HEAD']).trim();
    guard();
    signal.throwIfAborted();
    watchers.push(watch(root, (_event, name) => {
      if (protectedPaths.includes(name)) stop('protected_change', name);
    }));
    for (const dir of ['tests', '.codex']) {
      watchers.push(watch(join(root, dir), { recursive: true }, (_event, name) => {
        stop('protected_change', name ? join(dir, name) : dir);
      }));
    }
    for (const watcher of watchers) {
      watcher.on('error', (error) => stop('guard_failed', error.message));
    }
    // Git also detects changes to the index or HEAD without a file event.
    monitor = setInterval(guard, 250);
    for (let number = 0, previous; number <= maxRounds; number++) {
      const activeRound = { number };
      summary.rounds.push(activeRound);
      saveSummary();
      const codexCompleted = number === 0 || await repair(activeRound, previous);
      previous = await verify(activeRound);
      if (previous.test.passed && previous.types.passed) {
        summary.status = 'all_passing';
        break;
      }
      if (!codexCompleted) stop('codex_failed', 'Codex가 오류로 종료됐습니다. 검사 결과는 라운드 로그에 있습니다.');
      signal.throwIfAborted();
    }
    if (summary.status === 'running') summary.status = 'max_rounds';
  } catch (error) {
    summary.status = signal.reason?.status ?? 'loop_error';
    summary.detail = redact(signal.reason?.detail ?? error.message);
  } finally {
    clearInterval(monitor);
    clearTimeout(timeout);
    for (const watcher of watchers) watcher.close();
    process.off('SIGINT', interrupt);
    process.off('SIGTERM', interrupt);
    summary.finishedAt = new Date().toISOString();
    saveSummary();
  }

  console.log(`${summary.status} — ${relative(root, folder)}/summary.json`);
  return summary.status === 'all_passing' ? 0 : 1;
}

const [task, ...extra] = process.argv.slice(2);
if (!task?.trim() || extra.length > 0) {
  console.error('사용법: scripts/loop.sh "작업 설명"');
  process.exitCode = 2;
} else {
  try {
    process.exitCode = await main(task);
  } catch (error) {
    console.error(redact(error.message));
    process.exitCode = 1;
  }
}
