// The duck companion: which growth stage it is in and what mood it is in.

import { addDays } from './schedule';
import { streakState } from './streak';
import type { Attempt } from './types';

export type DuckStage = 'egg' | 'cracked' | 'duckling' | 'duck' | 'crowned';
export type DuckMood = 'happy' | 'waiting' | 'sleepy' | 'sad';

// Youngest to oldest.
export const STAGE_ORDER: DuckStage[] = ['egg', 'cracked', 'duckling', 'duck', 'crowned'];

// The longer the streak, the more grown-up the duck.
export function duckStage(streak: number): DuckStage {
  if (streak >= 30) return 'crowned';
  if (streak >= 7) return 'duck';
  if (streak >= 3) return 'duckling';
  if (streak >= 1) return 'cracked';
  return 'egg';
}

// Mood is checked in order: sad, happy, sleepy, then waiting.
export function duckMood(attempts: Attempt[], dailyGoal: number, today: string, hour: number): DuckMood {
  const now = streakState(attempts, dailyGoal, today);
  // Asking as of yesterday treats yesterday as still open, so this is the streak
  // the user had going into it. If that was 2+ and it's 0 now, it just broke.
  const before = streakState(attempts, dailyGoal, addDays(today, -1));
  if (now.current === 0 && before.current >= 2 && !now.metToday) return 'sad';
  if (now.metToday) return 'happy';
  if (hour >= 20) return 'sleepy';
  return 'waiting';
}
