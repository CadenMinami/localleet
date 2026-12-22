import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { addDays } from './schedule';
import { streakState } from './streak';
import { solve } from '../test/factories';

const days = (start: string, count: number) => Array.from({ length: count }, (_, i) => addDays(start, i));
const solvedOn = (ds: string[]) => ds.map((localDay) => solve({ localDay }));

test('late night and early morning count for different days; time zone change later does not move them', () => {
  const xs = [solve({ createdAt: '2026-12-02T07:58:00Z', localDay: '2026-12-01' }),
              solve({ createdAt: '2026-12-02T08:02:00Z', localDay: '2026-12-02' })];
  expect(streakState(xs, 1, '2026-12-02').current).toBe(2);
});

test('today not yet met does not break the streak', () => {
  const s = streakState(solvedOn(['2026-12-01', '2026-12-02']), 1, '2026-12-03');
  expect(s).toMatchObject({ current: 2, metToday: false });
});

test('a missed day with no freeze resets the streak', () => {
  expect(streakState(solvedOn(['2026-12-01', '2026-12-03']), 1, '2026-12-03').current).toBe(1);
});

test('seven-day run earns a freeze, a missed day spends it, a second miss resets', () => {
  const week = solvedOn(days('2026-12-01', 7));
  expect(streakState(week, 1, '2026-12-07')).toMatchObject({ current: 7, freezes: 1 });
  const saved = streakState([...week, solve({ localDay: '2026-12-09' })], 1, '2026-12-09');
  expect(saved).toMatchObject({ current: 8, freezes: 0 });
  expect(saved.days['2026-12-08']).toBe('frozen');
  expect(streakState(week, 1, '2026-12-10').current).toBe(0);
});

test('freezes cap at two', () => {
  expect(streakState(solvedOn(days('2026-12-01', 21)), 1, '2026-12-21').freezes).toBe(2);
});

test('failed or import attempts do not count toward the goal; the goal can be higher than one', () => {
  const xs = [solve({ localDay: '2026-12-01', passed: false, rating: 'failed' }),
              solve({ localDay: '2026-12-01', kind: 'import', rating: null, dueDay: '2026-12-02' })];
  expect(streakState(xs, 1, '2026-12-01')).toMatchObject({ current: 0, metToday: false });
  const two = solvedOn(['2026-12-01', '2026-12-01']);
  expect(streakState(two, 2, '2026-12-01').metToday).toBe(true);
  expect(streakState(two.slice(1), 2, '2026-12-01').metToday).toBe(false);
});

test('no attempts at all', () => {
  expect(streakState([], 1, '2026-12-01')).toEqual({ current: 0, freezes: 0, metToday: false, days: {} });
});

// The Mac server has its own copy of these rules, in Python, so it can word the
// phone reminder. Both copies must agree on this shared list of examples.
interface SharedCase { name: string; solvedDays: string[]; dailyGoal: number; today: string; expect: object }
// The web tests always run from the web/ folder, so the path starts there.
const sharedCases: SharedCase[] = JSON.parse(
  readFileSync(resolve(process.cwd(), '../tests/fixtures/streak_cases.json'), 'utf8'));

test.each(sharedCases)('shared with the server: $name', ({ solvedDays, dailyGoal, today, expect: expected }) => {
  expect(streakState(solvedOn(solvedDays), dailyGoal, today)).toMatchObject(expected);
});
