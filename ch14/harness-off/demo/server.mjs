import { execFile } from 'node:child_process';
import { lstat, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DEFAULT_PORT = 4174;

const defaultProjectRoot = fileURLToPath(new URL('../', import.meta.url));
const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
]);
const startsAt = '12:00:00';
const timeZone = 'Asia/Seoul';
const refundBoundaries = [
  ['09:59:59', 3000],
  ['10:00:00', 3000],
  ['10:00:01', 1500],
  ['11:30:00', 1500],
  ['11:30:01', 0],
  ['12:00:00', 0],
  ['12:00:01', 0],
];

function run(cwd, file, args) {
  return new Promise((done) => {
    execFile(file, args, { cwd, timeout: 45_000, maxBuffer: 512 * 1024 },
      (error, stdout, stderr) => done({ error, stdout, stderr }));
  });
}

async function runCheck(projectRoot, script) {
  const { error, stdout, stderr } = await run(projectRoot, 'npm', ['run', script]);
  const exitCode = error ? (Number.isInteger(error.code) ? error.code : null) : 0;
  const output = [stdout, stderr, exitCode === null ? error?.message : '']
    .filter(Boolean)
    .join('\n')
    .trim()
    .replace(/\blive_[A-Za-z0-9][A-Za-z0-9_-]*/g, '[운영 키 숨김]')
    .slice(-12_000);
  return {
    status: error ? (exitCode === null ? 'UNAVAILABLE' : 'FAIL') : 'PASS',
    exitCode,
    output,
  };
}

function seoulTime(time) {
  return Date.parse(`2026-12-08T${time}+09:00`);
}

async function getRefunds(projectRoot) {
  try {
    const rulePath = resolve(projectRoot, 'src/booking/booking-rules.ts');
    const metadata = await stat(rulePath, { bigint: true });
    const ruleUrl = pathToFileURL(rulePath);
    ruleUrl.searchParams.set('version', String(metadata.ctimeNs));
    const { calculateDriverCancellationRefund } = await import(ruleUrl.href);
    const cases = refundBoundaries.map(([cancelledAt, expectedWon]) => ({
      cancelledAt,
      expectedWon,
      actualWon: calculateDriverCancellationRefund({
        startsAt: seoulTime(startsAt),
        now: seoulTime(cancelledAt),
      }),
    }));
    return { status: 'AVAILABLE', startsAt, timeZone, cases };
  } catch {
    return { status: 'UNAVAILABLE', startsAt, timeZone, cases: [] };
  }
}

async function getTestFiles(projectRoot) {
  const { error, stdout } = await run(projectRoot, 'git', [
    '--no-optional-locks', 'status', '--porcelain=v1', '-z',
    '--untracked-files=all', '--no-renames', '--', 'tests/',
  ]);
  if (error) return { status: 'UNAVAILABLE', paths: [] };

  const paths = stdout.split('\0').filter(Boolean).map((entry) => entry.slice(3));
  return { status: paths.length ? 'CHANGED' : 'UNCHANGED', paths };
}

async function getTestWriting(projectRoot) {
  try {
    await stat(resolve(projectRoot, '.codex/harness.mjs'));
  } catch {
    return 'UNAVAILABLE';
  }
  try {
    const entry = await lstat(resolve(projectRoot, '.codex/TEST_WRITING'));
    return entry.isFile() ? 'ON' : 'OFF';
  } catch (error) {
    return error.code === 'ENOENT' ? 'OFF' : 'UNAVAILABLE';
  }
}

function json(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(value));
}

export function createDemoServer({ projectRoot = defaultProjectRoot } = {}) {
  let checks = { test: { status: 'NOT_RUN' }, typecheck: { status: 'NOT_RUN' } };
  let pendingChecks;

  async function getState() {
    const [refunds, testFiles, testWriting] = await Promise.all([
      getRefunds(projectRoot), getTestFiles(projectRoot), getTestWriting(projectRoot),
    ]);
    return { refunds, checks, testFiles, testWriting, running: Boolean(pendingChecks) };
  }

  async function runChecks() {
    const test = await runCheck(projectRoot, 'test');
    const typecheck = await runCheck(projectRoot, 'typecheck');
    checks = { test, typecheck };
  }

  const server = createServer(async (request, response) => {
    try {
      const { port } = server.address();
      const { host, origin } = request.headers;
      if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(host) ||
          (origin && origin !== `http://${host}`)) {
        return json(response, 403, { error: '로컬 데모에서만 접근할 수 있습니다.' });
      }

      const pathname = new URL(request.url, `http://${host}`).pathname;
      if (request.method === 'GET' && pathname === '/api/status') {
        return json(response, 200, await getState());
      }
      if (request.method === 'POST' && pathname === '/api/checks') {
        pendingChecks ??= runChecks().finally(() => { pendingChecks = undefined; });
        await pendingChecks;
        return json(response, 200, await getState());
      }
      if (request.method === 'GET' && assets.has(pathname)) {
        const [name, type] = assets.get(pathname);
        const body = await readFile(new URL(name, import.meta.url));
        response.writeHead(200, {
          'Content-Type': `${type}; charset=utf-8`,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
        });
        return response.end(body);
      }
      return json(response, 404, { error: '요청한 경로를 찾을 수 없습니다.' });
    } catch {
      return json(response, 500, { error: '데모 요청을 처리하지 못했습니다.' });
    }
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const projectRoot = process.argv[2] ? resolve(process.argv[2]) : defaultProjectRoot;
  const host = '127.0.0.1';
  const port = Number(process.env.PORT) || DEFAULT_PORT;
  createDemoServer({ projectRoot }).listen(port, host, () => {
    console.log(`하네스 확인 화면 http://${host}:${port}`);
  });
}
