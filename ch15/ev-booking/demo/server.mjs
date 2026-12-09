import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const directory = new URL('../artifacts/loops/', import.meta.url);
const timeFormat = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Seoul',
});
const statuses = {
  all_passing: ['모든 검사 통과', 'pass'],
  running: ['실행 중', 'pending'],
  max_rounds: ['최대 바퀴 도달', 'fail'],
  timeout: ['시간 초과', 'fail'],
  interrupted: ['실행 중단', 'fail'],
  protected_change: ['보호 경로 변경 감지', 'fail'],
  guard_failed: ['보호 검사 실패', 'fail'],
  check_failed: ['검사 실행 실패', 'fail'],
  repeated_test_failure: ['동일 테스트 반복 실패', 'fail'],
  codex_failed: ['Codex 실행 실패', 'fail'],
  pre_tool_use_blocked: ['도구 실행 차단', 'fail'],
  hook_blocked: ['훅에서 차단', 'fail'],
  loop_error: ['루프 오류', 'fail'],
};

async function readRun(entry) {
  try {
    const folder = new URL(encodeURIComponent(entry.name) + '/', directory);
    const summary = JSON.parse(await readFile(new URL('summary.json', folder), 'utf8'));
    if (!summary || !Array.isArray(summary.rounds)) return null;
    // Only normalized check values are displayed. Raw text and logs can contain keys.
    const status = Object.hasOwn(statuses, summary.status) ? summary.status : null;
    return {
      id: createHash('sha256').update(entry.name).digest('hex'),
      started: Date.parse(summary.startedAt),
      finished: Date.parse(summary.finishedAt),
      status,
      rounds: summary.rounds.filter(round => Number.isSafeInteger(round?.number) && round.number >= 0)
        .sort((a, b) => a.number - b.number),
    };
  } catch {
    return null;
  }
}

function date(value) {
  return Number.isFinite(value) ? timeFormat.format(value) : '시간 미기록';
}

function duration(started, finished) {
  if (!Number.isFinite(started) || !Number.isFinite(finished) || finished < started) return '—';
  const seconds = Math.floor((finished - started) / 1000);
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes}분 ${seconds % 60}초` : `${seconds}초`;
}

function badge([label, tone]) {
  return `<span class="badge ${tone}">${label}</span>`;
}

function runBadge(run) {
  return badge(statuses[run.status] ?? ['상태 미기록', 'pending']);
}

function check(label, result) {
  const code = result?.exitCode;
  const outcome = result?.stopFailure === true ? ['종료 검사 실패', 'fail']
    : code === 0 ? ['통과', 'pass']
    : Number.isSafeInteger(code) ? ['실패', 'fail']
    : result ? ['종료 코드 미기록', 'pending'] : ['미실행', 'pending'];
  const count = Array.isArray(result?.failingTests) ? result.failingTests.length : 0;
  return `<tr><th scope="row">${label}</th><td>${badge(outcome)}</td>
    <td>${Number.isSafeInteger(code) ? `종료 코드 ${code}` : '—'}${count ? ` · 실패 항목 ${count}건` : ''}</td></tr>`;
}

function roundSection(round) {
  const title = round.number === 0 ? '시작 검사' : `${round.number}번째 바퀴`;
  return `<section class="card"><h3>${title}</h3>
    <table aria-label="${title} 결과"><tbody>
      ${round.number === 0 ? '' : check('Codex 실행', round.codex)}
      ${check('자동 테스트', round.test)}
      ${check('타입 검사', round.typecheck)}
    </tbody></table></section>`;
}

function details(run) {
  const initial = run.rounds.find(round => round.number === 0);
  const rounds = run.rounds.filter(round => round.number > 0);
  const end = run.status === 'running' ? '진행 중' : date(run.finished);
  return `<section class="card overview" aria-labelledby="detail-title">
    <div class="heading"><h2 id="detail-title">실행 상세</h2>${runBadge(run)}</div>
    <dl><div><dt>최종 상태</dt><dd>${run.status ? `<code>${run.status}</code>` : '—'}</dd></div>
    <div><dt>소요 시간</dt><dd>${duration(run.started, run.status === 'running' ? Date.now() : run.finished)}</dd></div>
    <div><dt>시작 시각</dt><dd>${date(run.started)}</dd></div>
    <div><dt>종료 시각</dt><dd>${end}</dd></div></dl></section>
    ${initial ? roundSection(initial) : '<section class="card"><h3>시작 검사</h3><p>아직 기록된 시작 검사가 없습니다.</p></section>'}
    ${rounds.length ? rounds.map(roundSection).join('') : '<section class="card"><h3>바퀴별 결과</h3><p>기록된 바퀴가 없습니다.</p></section>'}`;
}

function page(runs, selected, error = '') {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>루프 실행 기록</title>
  <style>
    :root{color-scheme:light;font:16px/1.55 system-ui,-apple-system,sans-serif;color:#17243a;background:#f3f6fb}
    *{box-sizing:border-box}body{margin:0}h1,h2,h3,p,dl,dd{margin:0}
    main{max-width:1100px;margin:auto;padding:54px 28px 64px}
    header{display:flex;justify-content:space-between;align-items:end;gap:16px;margin-bottom:27px}
    h1{font-size:clamp(1.8rem,4vw,2.45rem);letter-spacing:-.05em;line-height:1.2}
    header p,.empty,.card p,dt,td:last-child{color:#53637a}header p{margin-top:9px}
    a{color:#2155aa;text-decoration:none}a:focus-visible{outline:3px solid #356bc3;outline-offset:3px}
    .refresh{white-space:nowrap;background:#fff;border:1px solid #d8e2f0;border-radius:9px;padding:8px 14px;font-weight:650}
    .layout{display:grid;grid-template-columns:265px minmax(0,1fr);gap:22px;align-items:start}
    .card,nav{background:#fff;border:1px solid #dbe4f0;border-radius:15px;padding:21px}
    nav{padding:16px}nav h2{font-size:.95rem;margin:0 0 12px 5px}
    .run{display:flex;flex-direction:column;align-items:flex-start;gap:7px;padding:11px 12px;border:1px solid transparent;border-radius:9px;color:#23334b;font-size:.9rem}
    .run+.run{margin-top:4px}.run:hover,.run[aria-current]{background:#eef4ff}
    .run[aria-current]{border-color:#b8cff6;color:#173f88;font-weight:700}
    .detail{display:grid;gap:15px}.heading{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
    h2{font-size:1.23rem;letter-spacing:-.025em}h3{font-size:1.03rem;margin-bottom:9px}
    dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:18px;padding-top:15px;border-top:1px solid #e7edf6}
    dt{font-size:.8rem}dd{margin-top:3px;font-weight:650;overflow-wrap:anywhere}code{font-size:.9em}
    .badge{display:inline-block;border-radius:6px;padding:2px 8px;font-size:.76rem;font-weight:700;white-space:nowrap}
    .pass{color:#136749;background:#e4f6ed}.fail{color:#9b3230;background:#fceceb}.pending{color:#465976;background:#eef2f8}
    table{width:100%;border-collapse:collapse;font-size:.89rem}th,td{padding:9px 7px;text-align:left;border-top:1px solid #e7edf6}
    th{padding-left:0;width:32%;font-weight:600}td:last-child{padding-right:0;text-align:right}
    @media(max-width:720px){main{padding:30px 14px}.layout{grid-template-columns:1fr;gap:14px}nav{max-height:15rem;overflow:auto}.card{padding:17px}}
  </style></head><body><main>
    <header><div><h1>루프 실행 기록</h1><p>시각은 한국시간(KST) 기준입니다.</p></div><a class="refresh" href="${selected ? `/?run=${selected.id}` : '/'}">새로고침</a></header>
    <div class="layout"><nav aria-label="루프 목록"><h2>루프 목록 · ${runs.length}건</h2>
      ${runs.map(run => `<a class="run" href="/?run=${run.id}"${run === selected ? ' aria-current="page"' : ''}>
        <span>${date(run.started)}</span>${runBadge(run)}</a>`).join('')}
      ${runs.length ? '' : '<p class="empty">표시할 기록이 없습니다.</p>'}</nav>
      <div class="detail">${selected ? details(selected) : `<section class="card"><h2>실행 상세</h2><p>${error || '루프가 요약을 저장하면 여기에 표시됩니다.'}</p></section>`}</div>
    </div></main></body></html>`;
}

createServer(async (request, response) => {
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
  try {
    const url = new URL(request.url, 'http://localhost:5181');
    if (request.method !== 'GET' || url.pathname !== '/') {
      response.writeHead(404, headers).end('페이지를 찾을 수 없습니다.');
      return;
    }
    const entries = await readdir(directory, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const runs = (await Promise.all(entries.filter(entry => entry.isDirectory()).map(readRun)))
      .filter(Boolean).sort((a, b) => (b.started || 0) - (a.started || 0));
    const selected = runs.find(run => run.id === url.searchParams.get('run')) ?? runs[0];
    response.writeHead(200, headers).end(page(runs, selected));
  } catch {
    response.writeHead(500, headers).end(page([], null, '루프 기록 폴더를 읽을 수 없습니다.'));
  }
}).listen(5181, '127.0.0.1', () => console.log('루프 실행 기록 · http://localhost:5181'));
