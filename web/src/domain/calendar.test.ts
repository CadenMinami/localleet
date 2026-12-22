import { addMonths, dayTitle, daysMetIn, firstMonth, longestStreak, monthGrid, monthTitle } from './calendar';

test('a month is laid out in weeks that start on Sunday', () => {
  // December 2026 starts on a Tuesday and has 31 days.
  const weeks = monthGrid('2026-12');
  expect(weeks[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  expect(weeks.at(-1)).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null]);
  expect(weeks.every((week) => week.length === 7)).toBe(true);
});

test('February in a leap year has 29 days', () => {
  expect(monthGrid('2028-02').flat().filter(Boolean)).toHaveLength(29);
});

test('months step across the end of a year', () => {
  expect(addMonths('2026-12', 1)).toBe('2027-01');
  expect(addMonths('2027-01', -1)).toBe('2026-12');
});

test('titles are written out in words', () => {
  expect(monthTitle('2026-12')).toBe('December 2026');
  expect(dayTitle('2026-12-14')).toBe('Monday, December 14');
});

test('the longest streak counts met days and carries across a frozen day', () => {
  expect(longestStreak({})).toBe(0);
  expect(longestStreak({ '2026-12-01': 'met', '2026-12-02': 'met', '2026-12-04': 'met' })).toBe(2);
  expect(longestStreak({ '2026-12-01': 'met', '2026-12-02': 'frozen', '2026-12-03': 'met' })).toBe(2);
});

test('days met are counted per month, and the first month is the earliest marked day', () => {
  const days = { '2026-11-30': 'met', '2026-12-01': 'met', '2026-12-02': 'frozen' } as const;
  expect(daysMetIn('2026-12', days)).toBe(1);
  expect(firstMonth(days)).toBe('2026-11');
  expect(firstMonth({})).toBeNull();
});
