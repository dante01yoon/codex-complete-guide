const twoDigits = (value) => String(value).padStart(2, '0');

export function localDateKey(date = new Date()) {
  return [date.getFullYear(), twoDigits(date.getMonth() + 1), twoDigits(date.getDate())].join('-');
}

// Use UTC only as a calendar for date keys, so DST cannot change a day step.
export function calendarDate(key) {
  return new Date(key + 'T00:00:00Z');
}

export function shiftDays(key, days) {
  const date = calendarDate(key);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function heatmapWeeks(today) {
  const mondayOffset = (calendarDate(today).getUTCDay() + 6) % 7;
  const firstDay = shiftDays(today, -mondayOffset - 11 * 7);
  return Array.from({ length: 12 }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => shiftDays(firstDay, week * 7 + day))
  );
}

export function isEligible(habit, day, today) {
  return day <= today && day >= habit.createdOn &&
    (!habit.archivedOn || day < habit.archivedOn);
}

export function streak(habit, today) {
  if (!isEligible(habit, today, today)) return 0;
  let day = habit.completed[today] ? today : shiftDays(today, -1);
  let count = 0;
  while (isEligible(habit, day, today) && habit.completed[day]) {
    count += 1;
    day = shiftDays(day, -1);
  }
  return count;
}

export function daySummary(habits, day, today) {
  if (day > today) return { status: 'future', done: 0, total: 0 };
  const eligible = habits.filter((habit) => isEligible(habit, day, today));
  if (!eligible.length) return { status: 'empty', done: 0, total: 0 };
  const done = eligible.filter((habit) => habit.completed[day]).length;
  return { status: 'tracked', done, total: eligible.length };
}

export function setCompletion(habit, day, today, checked) {
  if (!isEligible(habit, day, today)) return false;
  if (checked) {
    habit.completed[day] = true;
  } else {
    delete habit.completed[day];
  }
  return true;
}
