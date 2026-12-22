// The month view of the streak: which days to draw, and the numbers shown beside it.
//
// Days are 'YYYY-MM-DD' strings and months are 'YYYY-MM' strings, the same calendar
// days stored on each attempt, so nothing here depends on the device's time zone.

import { addDays } from './schedule';

export type DayMark = 'met' | 'frozen';

export const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];

export const monthOf = (day: string): string => day.slice(0, 7);

/** 'December 2026' for '2026-12'. */
export function monthTitle(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/** 'Monday, December 14' for '2026-12-14'. Read aloud by screen readers. */
export function dayTitle(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAY_NAMES[weekday]}, ${MONTH_NAMES[m - 1]} ${d}`;
}

/** The month before (n = -1) or after (n = 1) the given one. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/**
 * The month as rows of seven, Sunday first. Slots before the 1st and after the
 * last day are null, so every row lines up under the weekday letters.
 */
export function monthGrid(month: string): (string | null)[][] {
  const first = `${month}-01`;
  const [y, m] = month.split('-').map(Number);
  const leadingBlanks = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const cells: (string | null)[] = Array.from({ length: leadingBlanks }, () => null);
  for (let day = first; monthOf(day) === month; day = addDays(day, 1)) cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/**
 * The best streak ever reached. A run carries on across a day saved by a freeze,
 * but only days where the goal was met add to its length. That is the same way
 * the current streak is counted.
 */
export function longestStreak(days: Record<string, DayMark>): number {
  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of Object.keys(days).sort()) {
    if (previous === null || addDays(previous, 1) !== day) run = 0;
    if (days[day] === 'met') run += 1;
    best = Math.max(best, run);
    previous = day;
  }
  return best;
}

/** How many days in the month met the goal. */
export function daysMetIn(month: string, days: Record<string, DayMark>): number {
  return Object.keys(days).filter((day) => monthOf(day) === month && days[day] === 'met').length;
}

/** The month of the earliest marked day, or null when there are none. */
export function firstMonth(days: Record<string, DayMark>): string | null {
  const all = Object.keys(days).sort();
  return all.length > 0 ? monthOf(all[0]) : null;
}
