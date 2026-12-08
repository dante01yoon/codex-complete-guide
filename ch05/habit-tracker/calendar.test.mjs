import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  daySummary, heatmapWeeks, isEligible, localDateKey, setCompletion, shiftDays, streak,
} from './calendar.mjs';

process.env.TZ = 'America/New_York';

function habit(createdOn, dates = [], archivedOn) {
  return { createdOn, archivedOn, completed: Object.fromEntries(dates.map((day) => [day, true])) };
}

test('오늘 미완료는 어제까지 5일을 유지하고 오늘 체크하면 6일이 된다', () => {
  const days = ['2024-12-27', '2024-12-28', '2024-12-29', '2024-12-30', '2024-12-31'];
  const record = habit(days[0], days);
  assert.equal(streak(record, '2025-01-01'), 5);
  assert.equal(setCompletion(record, '2025-01-01', '2025-01-01', true), true);
  assert.equal(streak(record, '2025-01-01'), 6);
  assert.equal(streak(record, '2025-01-02'), 6);
  assert.equal(streak(record, '2025-01-03'), 0);
});

test('오늘을 미완료로 넘기면 끊기고, 과거 체크와 취소가 있었던 간격을 다시 계산한다', () => {
  const record = habit('2025-01-01', ['2025-01-01', '2025-01-02']);
  assert.equal(streak(record, '2025-01-03'), 2);
  assert.equal(streak(record, '2025-01-04'), 0);
  setCompletion(record, '2025-01-03', '2025-01-04', true);
  assert.equal(streak(record, '2025-01-04'), 3);
  setCompletion(record, '2025-01-02', '2025-01-04', false);
  assert.equal(streak(record, '2025-01-04'), 1);
});

test('월말, 연말과 윤일에 달력 날짜를 이동한다', () => {
  assert.equal(shiftDays('2025-04-30', 1), '2025-05-01');
  assert.equal(shiftDays('2024-12-31', 1), '2025-01-01');
  assert.equal(shiftDays('2024-02-28', 1), '2024-02-29');
  assert.equal(shiftDays('2024-03-01', -1), '2024-02-29');
  assert.equal(shiftDays('2025-02-28', 1), '2025-03-01');
});

test('현지 날짜가 UTC와 다를 때와 뉴욕 일광 절약 시간의 양쪽 전환을 검증한다', () => {
  assert.equal(localDateKey(new Date('2025-03-09T04:30:00Z')), '2025-03-08');
  assert.equal(localDateKey(new Date('2025-03-09T05:30:00Z')), '2025-03-09');
  assert.equal(localDateKey(new Date('2025-11-02T05:30:00Z')), '2025-11-02');
  assert.equal(localDateKey(new Date('2025-11-02T06:30:00Z')), '2025-11-02');
  for (const [first, middle, last] of [
    ['2025-03-08', '2025-03-09', '2025-03-10'],
    ['2025-11-01', '2025-11-02', '2025-11-03'],
  ]) {
    assert.equal(shiftDays(first, 1), middle);
    assert.equal(shiftDays(middle, 1), last);
    assert.equal(streak(habit(first, [first, middle, last]), last), 3);
  }
});

test('히트맵은 월요일에 시작하는 12주이며 주 경계에 맞춰 한 주씩 이동한다', () => {
  const weeks = heatmapWeeks('2025-01-05');
  assert.equal(weeks.length, 12);
  assert.equal(weeks[0][0], '2024-10-14');
  assert.equal(weeks.at(-1).at(-1), '2025-01-05');
  assert.equal(new Set(weeks.flat()).size, 84);
  const next = heatmapWeeks('2025-01-06');
  assert.deepEqual(next.slice(0, 11), weeks.slice(1));
  assert.deepEqual(next.at(-1), [
    '2025-01-06', '2025-01-07', '2025-01-08', '2025-01-09',
    '2025-01-10', '2025-01-11', '2025-01-12',
  ]);
});

test('습관 추가일은 포함하고 보관일과 미래는 제외해 이전 완료율을 보존한다', () => {
  const today = '2025-04-04';
  const reading = habit('2025-04-01', ['2025-04-01', '2025-04-02'], today);
  const running = habit('2025-04-02', ['2025-04-02']);
  assert.ok(isEligible(reading, '2025-04-01', today));
  assert.ok(!isEligible(reading, '2025-03-31', today));
  assert.ok(!isEligible(reading, today, today));
  assert.deepEqual(daySummary([reading, running], '2025-04-01', today),
    { status: 'tracked', done: 1, total: 1 });
  assert.deepEqual(daySummary([reading, running], '2025-04-02', today),
    { status: 'tracked', done: 2, total: 2 });
  assert.deepEqual(daySummary([reading, running], today, today),
    { status: 'tracked', done: 0, total: 1 });
  assert.deepEqual(daySummary([reading], '2025-03-31', today),
    { status: 'empty', done: 0, total: 0 });
  assert.deepEqual(daySummary([running], '2025-04-05', today),
    { status: 'future', done: 0, total: 0 });
});

test('대상이 아닌 날짜 기록은 수정할 수 없다', () => {
  const record = habit('2025-04-02', ['2025-04-02'], '2025-04-04');
  for (const date of ['2025-04-01', '2025-04-04', '2025-04-05']) {
    assert.equal(setCompletion(record, date, '2025-04-04', true), false);
  }
  assert.equal(setCompletion(habit('2025-04-01'), '2025-04-05', '2025-04-04', true), false);
  assert.deepEqual(record.completed, { '2025-04-02': true });
});
