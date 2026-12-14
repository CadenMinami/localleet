// Everything the home screen needs, worked out from the attempts and settings.

import { useMemo } from 'preact/hooks';
import { dueOverridesFrom, settingsFrom, useAttempts, useKv } from './hooks';
import { useServices } from './services';
import { pathState, type PathState } from '../domain/path';
import { solvesPerDay, streakState, type StreakState } from '../domain/streak';
import type { Attempt, Settings } from '../domain/types';
import { attemptXp, levelFor } from '../domain/xp';

export interface Progress {
  attempts: Attempt[];
  settings: Settings;
  path: PathState;
  streak: StreakState;
  solvedToday: number;
  totalXp: number;
  level: ReturnType<typeof levelFor>;
}

export function useProgress(): Progress | null {
  const { bundle, today } = useServices();
  const attempts = useAttempts();
  const kv = useKv();
  return useMemo(() => {
    if (!attempts || !kv) return null;
    const day = today();
    const settings = settingsFrom(kv);
    const difficulty = new Map(bundle.problems.map((p) => [p.slug, p.difficulty]));
    const totalXp = attempts.reduce((sum, a) => sum + attemptXp(a, difficulty.get(a.problemSlug) ?? 'easy'), 0);
    return {
      attempts,
      settings,
      path: pathState(bundle, attempts, day, dueOverridesFrom(kv)),
      streak: streakState(attempts, settings.dailyGoal, day),
      solvedToday: solvesPerDay(attempts).get(day) ?? 0,
      totalXp,
      level: levelFor(totalXp),
    };
  }, [attempts, kv, bundle]);
}
