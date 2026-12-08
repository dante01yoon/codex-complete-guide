import {
  calendarDate, daySummary, heatmapWeeks, isEligible, localDateKey,
  setCompletion, streak,
} from './calendar.mjs';

const storageKey = 'habit-tracker.records.v1';
const weekdayNames = ['월', '화', '수', '목', '금', '토', '일'];
const fullDate = new Intl.DateTimeFormat('ko-KR', {
  month: 'long', day: 'numeric', weekday: 'long', timeZone: 'UTC',
});
const shortDate = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
});

const byId = (id) => document.getElementById(id);
const dialog = byId('habit-dialog');
const nameInput = byId('habit-name');
const filter = byId('habit-filter');
const grid = byId('heatmap');
let habits = [];
let today = localDateKey();
let selectedDay = today;
let selectedHabit = '';
let editingId = '';
let dialogMode = 'add';
let dialogOpener;

function make(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

function loadHabits() {
  const saved = localStorage.getItem(storageKey);
  if (saved === null) return [];
  const records = JSON.parse(saved);
  if (!Array.isArray(records) || records.some((habit) =>
    !habit || typeof habit.id !== 'string' || typeof habit.name !== 'string' ||
    typeof habit.createdOn !== 'string' || !habit.completed ||
    typeof habit.completed !== 'object' || Array.isArray(habit.completed)
  )) {
    throw new Error('저장된 기록 형식이 올바르지 않습니다.');
  }
  return records;
}

function storageStatus(message = '') {
  const status = byId('storage-status');
  status.textContent = message || '브라우저에 저장';
  status.classList.toggle('storage-error', Boolean(message));
}

function refreshHabits() {
  try {
    habits = loadHabits();
    storageStatus();
  } catch {
    storageStatus('기록을 불러올 수 없어요');
  }
  render();
}

function changeHabits(update) {
  try {
    const records = loadHabits();
    if (!update(records, localDateKey())) {
      habits = records;
      render();
      return false;
    }
    localStorage.setItem(storageKey, JSON.stringify(records));
    habits = records;
    storageStatus();
    render();
    return true;
  } catch {
    storageStatus('변경을 저장할 수 없어요');
    render();
    return false;
  }
}

function updateCompletion(id, day, checked) {
  changeHabits((records, now) => {
    const habit = records.find((record) => record.id === id);
    return Boolean(habit && setCompletion(habit, day, now, checked));
  });
}

function checkControl(habit, day, location) {
  const label = make('label', 'check-control');
  const input = make('input', 'habit-check');
  input.type = 'checkbox';
  input.checked = Boolean(habit.completed[day]);
  input.dataset.focusKey = location + '-' + habit.id;
  input.addEventListener('change', () => updateCompletion(habit.id, day, input.checked));
  const mark = make('span', 'check-mark', '✓');
  mark.setAttribute('aria-hidden', 'true');
  label.append(input, mark, make('span', 'habit-name', habit.name));
  return label;
}

function renderToday() {
  const active = habits.filter((habit) => isEligible(habit, today, today));
  const date = byId('today-date');
  date.dateTime = today;
  date.textContent = fullDate.format(calendarDate(today));

  const { done, total } = daySummary(active, today, today);
  byId('today-count').textContent = done + ' / ' + total;
  const progress = byId('today-progress');
  progress.max = total || 1;
  progress.value = done;

  byId('empty-checklist').hidden = active.length > 0;
  const rows = active.map((habit) => {
    const row = make('li', 'habit-row');
    const badge = make('span', 'streak', streak(habit, today) + '일 연속');
    const edit = make('button', 'icon-button', '⋯');
    edit.type = 'button';
    edit.dataset.focusKey = 'edit-' + habit.id;
    edit.setAttribute('aria-label', habit.name + ' 관리');
    edit.addEventListener('click', () => openHabitDialog(habit, edit));
    row.append(checkControl(habit, today, 'today'), badge, edit);
    return row;
  });
  byId('today-list').replaceChildren(...rows);
}

function renderFilter() {
  if (!habits.some((habit) => habit.id === selectedHabit)) selectedHabit = '';
  const options = [new Option('전체 습관', '')];
  for (const habit of habits) {
    const archived = habit.archivedOn && habit.archivedOn <= today;
    options.push(new Option(habit.name + (archived ? ' (보관됨)' : ''), habit.id));
  }
  filter.replaceChildren(...options);
  filter.value = selectedHabit;
  byId('partial-legend').hidden = Boolean(selectedHabit);
}

function heatmapTone({ status, done, total }) {
  if (status !== 'tracked') return status;
  if (!done) return 'zero';
  if (done === total) return 'full';
  if (done / total >= 2 / 3) return 'high';
  return done / total >= 1 / 3 ? 'medium' : 'low';
}

function summaryLabel({ status, done, total }) {
  if (status === 'future') return '예정 날짜';
  if (status === 'empty') return '대상 습관 없음';
  return done + '/' + total + ' 완료';
}

function renderHeatmap(visibleHabits) {
  const weeks = heatmapWeeks(today);
  const start = weeks[0][0];
  const end = weeks.at(-1).at(-1);
  byId('heatmap-range').textContent = shortDate.format(calendarDate(start)) +
    ' – ' + shortDate.format(calendarDate(end));
  if (selectedDay < start || selectedDay > today) selectedDay = today;

  const cells = [make('span', 'calendar-corner')];
  let previousMonth;
  for (const week of weeks) {
    const lastDay = calendarDate(week.at(-1));
    const month = lastDay.getUTCMonth() + 1;
    cells.push(make('span', 'month-label', previousMonth === month ? '' : month + '월'));
    previousMonth = month;
  }
  weekdayNames.forEach((weekday, index) => {
    cells.push(make('span', 'weekday-label', weekday));
    for (const week of weeks) {
      const day = week[index];
      const summary = daySummary(visibleHabits, day, today);
      const label = fullDate.format(calendarDate(day)) + ', ' + summaryLabel(summary);
      const cell = make('button', 'heat-cell');
      cell.type = 'button';
      cell.dataset.day = day;
      cell.dataset.focusKey = 'day-' + day;
      cell.dataset.tone = heatmapTone(summary);
      cell.disabled = summary.status === 'future';
      cell.title = label;
      cell.setAttribute('aria-label', label);
      cell.setAttribute('aria-pressed', String(day === selectedDay));
      if (day === today) cell.setAttribute('aria-current', 'date');
      if (summary.status === 'tracked') {
        const count = make('span', 'cell-count', summary.done + '/' + summary.total);
        count.setAttribute('aria-hidden', 'true');
        cell.append(count);
      }
      cells.push(cell);
    }
  });
  grid.replaceChildren(...cells);
}

function renderSelectedDay(visibleHabits) {
  const date = fullDate.format(calendarDate(selectedDay));
  byId('day-heading').textContent = date + (selectedDay === today ? ' · 오늘' : '');
  const eligible = visibleHabits.filter((habit) => isEligible(habit, selectedDay, today));
  const summary = daySummary(eligible, selectedDay, today);
  byId('day-count').textContent = eligible.length ? summaryLabel(summary) : '';
  const empty = byId('day-empty');
  empty.hidden = eligible.length > 0;
  empty.textContent = '이 날짜에는 체크할 습관이 없어요.';
  byId('day-list').replaceChildren(...eligible.map((habit) => {
    const row = make('li');
    row.append(checkControl(habit, selectedDay, 'detail'));
    return row;
  }));
}

function render() {
  const focusKey = document.activeElement.dataset.focusKey;
  const now = localDateKey();
  if (selectedDay === today) selectedDay = now;
  today = now;
  const visibleHabits = selectedHabit ? habits.filter((habit) => habit.id === selectedHabit) : habits;
  renderToday();
  renderFilter();
  renderHeatmap(visibleHabits);
  renderSelectedDay(visibleHabits);
  if (focusKey) document.querySelector('[data-focus-key="' + CSS.escape(focusKey) + '"]')
    ?.focus({ preventScroll: true });
}

function configureDialog(mode) {
  dialogMode = mode;
  const archiving = mode === 'archive';
  byId('dialog-heading').textContent = { add: '습관 추가', edit: '습관 이름 수정', archive: '습관 보관' }[mode];
  byId('name-field').hidden = archiving;
  nameInput.disabled = archiving;
  byId('archive-note').hidden = !archiving;
  byId('archive-habit').hidden = mode !== 'edit';
  byId('save-habit').textContent = { add: '추가', edit: '저장', archive: '보관' }[mode];
  byId('form-error').hidden = true;
}

function openHabitDialog(habit, opener) {
  dialogOpener = opener;
  editingId = habit?.id || '';
  nameInput.value = habit?.name || '';
  configureDialog(habit ? 'edit' : 'add');
  dialog.showModal();
  nameInput.focus();
}

byId('add-habit').addEventListener('click', (event) => openHabitDialog(null, event.currentTarget));
byId('cancel-dialog').addEventListener('click', () => {
  if (dialogMode === 'archive') {
    configureDialog('edit');
    byId('archive-habit').focus();
  } else {
    dialog.close();
  }
});
byId('archive-habit').addEventListener('click', () => {
  configureDialog('archive');
  byId('cancel-dialog').focus();
});
dialog.addEventListener('close', () => {
  const opener = dialogOpener;
  if (opener?.isConnected) {
    opener.focus();
  } else {
    const replacement = editingId && document.querySelector('[data-focus-key="edit-' + CSS.escape(editingId) + '"]');
    (replacement || byId('add-habit')).focus();
  }
});
byId('habit-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const name = nameInput.value.trim();
  const error = byId('form-error');
  if (dialogMode !== 'archive' && !name) {
    error.textContent = '습관 이름을 입력해 주세요.';
    error.hidden = false;
    nameInput.focus();
    return;
  }
  const saved = changeHabits((records, now) => {
    if (dialogMode === 'add') {
      records.push({ id: crypto.randomUUID(), name, createdOn: now, completed: {} });
    } else {
      const habit = records.find((record) => record.id === editingId);
      if (!habit || !isEligible(habit, now, now)) return false;
      if (dialogMode === 'archive') habit.archivedOn = now;
      else habit.name = name;
    }
    return true;
  });
  if (saved) {
    dialog.close();
  } else {
    error.textContent = '변경사항을 저장할 수 없어요. 기록을 확인하고 다시 시도해 주세요.';
    error.hidden = false;
  }
});

filter.addEventListener('change', () => {
  selectedHabit = filter.value;
  render();
});
grid.addEventListener('click', (event) => {
  const cell = event.target.closest('button[data-day]');
  if (!cell) return;
  selectedDay = cell.dataset.day;
  render();
});
window.addEventListener('storage', (event) => {
  if (event.key === storageKey || event.key === null) refreshHabits();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshHabits();
});
window.addEventListener('focus', refreshHabits);
window.setInterval(() => {
  if (localDateKey() !== today) render();
}, 1_000);

refreshHabits();
