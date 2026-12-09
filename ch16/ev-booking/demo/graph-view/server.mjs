import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const port = Number(process.env.GRAPH_VIEW_PORT || 5186);

function parseHandoffs() {
  const md = readFileSync(resolve(root, 'docs/handoff-log.md'), 'utf8');
  return md
    .split('\n')
    .filter((l) => /^\|\s*\d+\s*\|/.test(l))
    .map((l) => {
      const cols = l.split('|').slice(1, -1).map((c) => c.trim());
      return { seq: cols[0], edge: cols[1], model: cols[2], duration: cols[3], summary: cols[4], status: cols[5] };
    });
}

function renderHtml(selectedSeq = '5') {
  const rows = parseHandoffs();
  const sel = rows.find((r) => r.seq === selectedSeq) || rows[4] || rows[0];
  const isP1 = sel && sel.edge.includes('reviewer');
  const rowsHtml = rows.map((r) => `
    <tr class="${r.seq === sel.seq ? 'active' : ''}" onclick="location.href='/?seq=${r.seq}'">
      <td>${r.seq}</td>
      <td><strong>${r.edge}</strong></td>
      <td>${r.model}</td>
      <td>${r.duration}</td>
      <td>${r.summary}</td>
      <td><span class="badge ${r.status.startsWith('FAIL') ? 'fail' : 'pass'}">${r.status}</span></td>
    </tr>`).join('');

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>16장 에이전트 인계 및 검증 기록 화면</title>
<style>
  body { margin: 0; font-family: 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif; background: #f6f8fb; color: #1f2430; }
  .wrap { max-width: 1120px; margin: 24px auto; padding: 0 20px; }
  h1 { font-size: 22px; margin: 0 0 6px; }
  .sub { color: #4f5d75; font-size: 14px; margin: 0 0 18px; }
  .grid { display: grid; grid-template-columns: 380px 1fr; gap: 18px; align-items: start; }
  .card { background: #fff; border: 1px solid #d7dfec; border-radius: 12px; padding: 16px; }
  .card h2 { font-size: 16px; margin: 0 0 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 8px 9px; border-bottom: 1px solid #edf1f7; vertical-align: top; }
  th { color: #4f5d75; font-weight: 700; background: #f8fafd; }
  tr.active { background: #fff5f0; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11.5px; font-weight: 700; }
  .badge.pass { background: #e8f7ee; color: #1e7a4c; }
  .badge.fail { background: #fdecea; color: #bf4520; }
  .node { border: 1.5px solid #cfd6e4; border-radius: 8px; padding: 8px 12px; margin: 8px 0; background: #f8f9fb; font-size: 13.5px; }
  .node.hl { border-color: #bf4520; background: #fff5f0; font-weight: 700; }
  .arr { text-align: center; color: #64748b; font-size: 13px; margin: 2px 0; }
  .arr.hl { color: #bf4520; font-weight: 700; }
  .meta { margin-top: 14px; font-size: 12.5px; color: #4f5d75; background: #f8fafd; padding: 10px 12px; border-radius: 8px; }
</style>
</head>
<body>
<div class="wrap">
  <h1>16장 에이전트 협업 그래프 · 인계 기록 화면</h1>
  <p class="sub">docs/agent-workflow.md 전달 절차와 docs/handoff-log.md 실측 인계 ${rows.length}건을 연결해 표시합니다. 기록에 없는 항목은 ‘기록 없음’으로 남깁니다.</p>
  <div class="grid">
    <div class="card">
      <h2>전달 그래프 (docs/agent-workflow.md)</h2>
      <div class="node">1. ev_planner · 작업 범위·확인 기준 계획</div>
      <div class="arr">↓ 확인 기준·경계 조건</div>
      <div class="node">2. ev_test_writer · tests/ 작성 (기준 쓰기)</div>
      <div class="arr">↓ 테스트 이름·기대값</div>
      <div class="node">3. 사람 관문 · 확인·스위치 끔·커밋·레드</div>
      <div class="arr">↓ 승인 커밋 + 레드 근거</div>
      <div class="node ${isP1 ? 'hl' : ''}">4. ev_implementer · src/ 구현 (기준 잠그고 구현)</div>
      <div class="arr ${isP1 ? 'hl' : ''}">${isP1 ? '⇅ 강조: P1 지적 → 구현 담당 재수정 (1/2회)' : '↓ 코드 diff + 테스트·타입 결과'}</div>
      <div class="node ${isP1 ? 'hl' : ''}">5. ev_reviewer · GPT-6.2-Astra(high) 읽기 검토</div>
      <div class="meta">선택된 인계: <strong>#${sel.seq} ${sel.edge}</strong> (${sel.model}, ${sel.duration})</div>
    </div>
    <div class="card">
      <h2>실측 인계 기록 (docs/handoff-log.md, 총 ${rows.length}건)</h2>
      <table>
        <thead><tr><th>#</th><th>구간</th><th>모델</th><th>시간</th><th>인계 내용 및 검증 결과</th><th>상태</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  </div>
</div>
</body>
</html>`;
}

createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
  const seq = url.searchParams.get('seq') || '5';
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(renderHtml(seq));
}).listen(port, '127.0.0.1', () => {
  console.log(`Graph viewer listening on http://127.0.0.1:${port}`);
});
