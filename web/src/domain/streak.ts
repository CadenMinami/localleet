// The daily streak.
//
// A day counts when the user passes at least `dailyGoal` problems (new or review) on it,
// using the calendar day stored on each attempt when it was made. Every 7 days in a
// row earns a streak freeze (hold at most 2); a freeze is used up automatically on a
// missed day so one bad day doesn't wipe out the streak.

import { addDays } from './schedule';
import type { Attempt } from './types';

const DAYS_PER_FREEZE = 7;
const MAX_FREEZES = 2;

export interface StreakState {
  current: number;
  freezes: number;
  metToday: boolean;
  days: Record<string, 'met' | 'frozen'>;
}

export function solvesPerDay(attempts: Attempt[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const a of attempts) {
    if (a.kind === 'solve' && a.passed) counts.set(a.localDay, (counts.get(a.localDay) ?? 0) + 1);
  }
  return counts;
}

export function streakState(attempts: Attempt[], dailyGoal: number, today: string): StreakState {
  const counts = solvesPerDay(attempts);
  const metDays = [...counts.entries()].filter(([, n]) => n >= dailyGoal).map(([d]) => d).sort();
  const state: StreakState = { current: 0, freezes: 0, metToday: false, days: {} };
  if (metDays.length === 0) return state;
  const met = new Set(metDays);
  for (let day = metDays[0]; day <= today; day = addDays(day, 1)) {
    if (met.has(day)) {
      state.current += 1;
      state.days[day] = 'met';
      if (state.current % DAYS_PER_FREEZE === 0) state.freezes = Math.min(MAX_FREEZES, state.freezes + 1);
    } else if (day === today) {
      // Today isn't over yet.
    } else if (state.current > 0 && state.freezes > 0) {
      state.freezes -= 1;
      state.days[day] = 'frozen';
    } else {
      state.current = 0;
    }
  }
  state.metToday = met.has(today);
  return state;
}
