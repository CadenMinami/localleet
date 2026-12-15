// Everything the home screen needs, worked out from the attempts and settings.

import { useEffect, useMemo, useState } from 'preact/hooks';
import { dueOverridesFrom, ratingOverridesFrom, settingsFrom, useAttempts, useKv } from './hooks';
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

/** Today's local date, kept current while the app stays open: re-checked every minute
 *  and whenever the app comes back to the front (a phone may sleep through midnight). */
export function useToday(today: () => string): string {
  const [day, setDay] = useState(today);
  useEffect(() => {
    const check = () => setDay(today());
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [today]);
  return day;
}

export function useProgress(): Progress | null {
  const { bundle, today } = useServices();
  const attempts = useAttempts();
  const kv = useKv();
  const day = useToday(today);
  return useMemo(() => {
    if (!attempts || !kv) return null;
    const settings = settingsFrom(kv);
    const difficulty = new Map(bundle.problems.map((p) => [p.slug, p.difficulty]));
    const totalXp = attempts.reduce((sum, a) => sum + attemptXp(a, difficulty.get(a.problemSlug) ?? 'easy'), 0);
    return {
      attempts,
      settings,
      path: pathState(bundle, attempts, day, dueOverridesFrom(kv), ratingOverridesFrom(kv)),
      streak: streakState(attempts, settings.dailyGoal, day),
      solvedToday: solvesPerDay(attempts).get(day) ?? 0,
      totalXp,
      level: levelFor(totalXp),
    };
  }, [attempts, kv, bundle, day]);
}
