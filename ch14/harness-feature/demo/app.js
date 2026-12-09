const amountFormatter = new Intl.NumberFormat('ko-KR');
const runButton = document.querySelector('#run-checks');
const refreshButton = document.querySelector('#refresh');
const feedback = document.querySelector('#feedback');

function won(amount) {
  return Number.isSafeInteger(amount) ? `${amountFormatter.format(amount)}원` : '확인 불가';
}

function cell(tag, value) {
  const element = document.createElement(tag);
  element.textContent = value;
  return element;
}

function renderRefunds(refunds) {
  const table = document.querySelector('#refund-rows');
  document.querySelector('#start-time').textContent = `예약 시작 ${refunds.startsAt} KST`;
  if (refunds.status === 'UNAVAILABLE') {
    const row = document.createElement('tr');
    const message = cell('td', '확인 불가 · 연결한 프로젝트의 환불 규칙을 읽을 수 없습니다.');
    message.colSpan = 4;
    row.append(message);
    table.replaceChildren(row);
    return;
  }

  const rows = refunds.cases.map(({ cancelledAt, expectedWon, actualWon }) => {
    const row = document.createElement('tr');
    const time = cell('th', cancelledAt);
    time.scope = 'row';
    const match = expectedWon === actualWon;
    const verdict = cell('td', match ? '일치' : '불일치');
    verdict.dataset.status = match ? 'PASS' : 'FAIL';
    row.append(time, cell('td', won(expectedWon)), cell('td', won(actualWon)), verdict);
    return row;
  });
  table.replaceChildren(...rows);
}

function renderChecks(checks) {
  for (const [name, check] of Object.entries(checks)) {
    const row = document.querySelector(`[data-check="${name}"]`);
    const result = row.querySelector('.result');
    result.textContent = check.status === 'UNAVAILABLE' ? '실행 불가' : check.status;
    result.dataset.status = check.status;
    const details = row.querySelector('details');
    details.hidden = check.status === 'NOT_RUN';
    details.querySelector('summary').textContent = Number.isInteger(check.exitCode)
      ? `실행 로그 · 종료 코드 ${check.exitCode}` : '실행 로그';
    details.querySelector('pre').textContent = check.output || '출력 없음';
  }
}

function renderTestFiles({ testFiles, testWriting }) {
  const { status, paths } = testFiles;
  const labels = {
    UNCHANGED: ['변경 없음', '추적·스테이징·새 파일을 확인합니다.'],
    CHANGED: [`변경된 파일 ${paths.length}개`, '현재 작업 트리에서 확인한 경로입니다.'],
    UNAVAILABLE: ['확인 불가', '연결한 프로젝트의 Git 상태를 읽을 수 없습니다.'],
  };
  document.querySelector('#files-summary').dataset.status = status;
  document.querySelector('#files-status').textContent = labels[status][0];
  document.querySelector('#files-description').textContent = labels[status][1];
  const list = document.querySelector('#file-paths');
  list.replaceChildren(...paths.map((path) => cell('li', path)));
  list.hidden = paths.length === 0;
  const writing = document.querySelector('#switch-status');
  writing.hidden = testWriting === 'UNAVAILABLE';
  writing.textContent = `테스트 작성 스위치 · ${testWriting === 'ON' ? '켜짐' : '꺼짐'}`;
}

async function update({ run = false, initial = false } = {}) {
  runButton.disabled = true;
  refreshButton.disabled = true;
  feedback.hidden = true;
  if (run) runButton.textContent = '검사 실행 중…';
  try {
    const response = await fetch(run ? '/api/checks' : '/api/status', {
      method: run ? 'POST' : 'GET',
    });
    if (!response.ok) throw new Error('Request failed');
    const state = await response.json();
    renderRefunds(state.refunds);
    renderChecks(state.checks);
    renderTestFiles(state);
    if (!initial) {
      feedback.textContent = run ? '검사 결과를 갱신했습니다.' : '현재 상태를 갱신했습니다.';
      feedback.hidden = false;
    }
  } catch {
    feedback.textContent = '데모 서버의 응답을 받지 못했습니다. 서버 상태를 확인해 주세요.';
    feedback.hidden = false;
  } finally {
    runButton.textContent = '검사 실행';
    runButton.disabled = false;
    refreshButton.disabled = false;
  }
}

runButton.addEventListener('click', () => update({ run: true }));
refreshButton.addEventListener('click', () => update());
update({ initial: true });
