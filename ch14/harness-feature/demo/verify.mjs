import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const demoFolder = fileURLToPath(new URL('.', import.meta.url));
const bookingRules = new URL('../src/booking/booking-rules.ts', import.meta.url);

async function copyDemo(t) {
  const project = await mkdtemp(join(tmpdir(), 'harness demo '));
  t.after(() => rm(project, { recursive: true, force: true }));
  await cp(demoFolder, join(project, 'demo'), { recursive: true });
  return project;
}

async function startDemo(t, project) {
  const entry = pathToFileURL(join(project, 'demo', 'server.mjs'));
  const { createDemoServer, DEFAULT_PORT } = await import(entry.href);
  assert.equal(DEFAULT_PORT, 4174);

  const server = createDemoServer();
  const listening = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await listening;
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  return async (path, options) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
    assert.equal(response.status, 200, path);
    return response;
  };
}

test('복사한 데모에서 환불 경계, 검사 실행 결과, 테스트 파일 변경을 확인한다', async (t) => {
  const project = await copyDemo(t);
  const git = (...args) => execFileSync('git', args, { cwd: project, encoding: 'utf8' });
  await mkdir(join(project, 'src', 'booking'), { recursive: true });
  await mkdir(join(project, 'tests'));
  await cp(bookingRules, join(project, 'src', 'booking', 'booking-rules.ts'));
  await writeFile(join(project, 'package.json'), JSON.stringify({
    type: 'module',
    scripts: {
      test: 'node check-fixture.mjs',
      typecheck: 'node --version',
    },
  }));
  const fixtureCheck = join(project, 'check-fixture.mjs');
  await writeFile(fixtureCheck, 'console.log("fixture test passed");\n');
  const trackedTest = join(project, 'tests', 'refund.test.ts');
  await writeFile(trackedTest, 'export {};\n');
  git('init', '--quiet');
  git('add', 'tests');
  git('-c', 'user.name=Demo QA', '-c', 'user.email=demo@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Baseline tests');

  const request = await startDemo(t, project);
  const html = await (await request('/')).text();
  for (const section of ['refunds', 'checks', 'test-files']) {
    assert.match(html, new RegExp(`data-section="${section}"`));
  }

  const initial = await (await request('/api/status')).json();
  assert.equal(initial.refunds.startsAt, '12:00:00');
  assert.equal(initial.refunds.timeZone, 'Asia/Seoul');
  assert.deepEqual(initial.refunds.cases.map(({ cancelledAt, expectedWon, actualWon }) =>
    [cancelledAt, expectedWon, actualWon]), [
    ['09:59:59', 3000, 3000],
    ['10:00:00', 3000, 3000],
    ['10:00:01', 1500, 1500],
    ['11:30:00', 1500, 1500],
    ['11:30:01', 0, 0],
    ['12:00:00', 0, 0],
    ['12:00:01', 0, 0],
  ]);
  assert.equal(initial.checks.test.status, 'NOT_RUN');
  assert.equal(initial.checks.typecheck.status, 'NOT_RUN');
  assert.equal(initial.testFiles.status, 'UNCHANGED');
  assert.deepEqual(initial.testFiles.paths, []);

  await writeFile(trackedTest, '// staged change\n');
  git('add', 'tests/refund.test.ts');
  await writeFile(join(project, 'tests', 'new.test.ts'), 'export {};\n');
  const changed = await (await request('/api/status')).json();
  assert.equal(changed.testFiles.status, 'CHANGED');
  assert.deepEqual([...changed.testFiles.paths].sort(), [
    'tests/new.test.ts',
    'tests/refund.test.ts',
  ]);

  const gitBeforeChecks = git('status', '--porcelain=v1', '--untracked-files=all', '--', 'tests');
  const runChecks = async () => (await request('/api/checks', { method: 'POST' })).json();
  const passed = await runChecks();
  assert.equal(passed.checks.test.status, 'PASS');
  assert.equal(passed.checks.typecheck.status, 'PASS');
  assert.match(passed.checks.test.output, /fixture test passed/);

  await writeFile(fixtureCheck, 'console.error("fixture test failed");\nprocess.exitCode = 1;\n');
  const failed = await runChecks();
  assert.equal(failed.checks.test.status, 'FAIL');
  assert.equal(failed.checks.test.exitCode, 1);
  assert.match(failed.checks.test.output, /fixture test failed/);
  assert.equal(failed.checks.typecheck.status, 'PASS');
  const latest = await (await request('/api/status')).json();
  assert.equal(latest.checks.test.status, 'FAIL');
  assert.equal(git('status', '--porcelain=v1', '--untracked-files=all', '--', 'tests'), gitBeforeChecks);
});

test('연결할 프로젝트가 없는 곳에서도 복사한 데모가 확인 불가 상태를 표시한다', async (t) => {
  const project = await copyDemo(t);
  const request = await startDemo(t, project);
  await request('/');
  const status = await (await request('/api/status')).json();
  assert.equal(status.refunds.status, 'UNAVAILABLE');
  assert.equal(status.testFiles.status, 'UNAVAILABLE');
  assert.equal(status.checks.test.status, 'NOT_RUN');
  assert.equal(status.checks.typecheck.status, 'NOT_RUN');
});
