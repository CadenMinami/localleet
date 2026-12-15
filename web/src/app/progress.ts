// Everything the home screen needs, worked out from the attempts and settings.

import { useEffect, useMemo, useState } from 'preact/hooks';
import { dueOverridesFrom, ratingOverridesFrom, settingsFrom, useAttempts, useKv } from './hooks';
import { useServices } from './services';
import { duckMood, duckStage, type DuckMood, type DuckStage } from '../domain/duck';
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
  duck: { stage: DuckStage; mood: DuckMood };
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

/** The current hour (0-23), kept current the same way as useToday, so the duck
 *  gets sleepy at 8pm without a reload. */
export function useHour(): number {
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    const check = () => setHour(new Date().getHours());
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return hour;
}

export function useProgress(): Progress | null {
  const { bundle, today } = useServices();
  const attempts = useAttempts();
  const kv = useKv();
  const day = useToday(today);
  const hour = useHour();
  return useMemo(() => {
    if (!attempts || !kv) return null;
    const settings = settingsFrom(kv);
    const difficulty = new Map(bundle.problems.map((p) => [p.slug, p.difficulty]));
    const totalXp = attempts.reduce((sum, a) => sum + attemptXp(a, difficulty.get(a.problemSlug) ?? 'easy'), 0);
    const streak = streakState(attempts, settings.dailyGoal, day);
    return {
      attempts,
      settings,
      path: pathState(bundle, attempts, day, dueOverridesFrom(kv), ratingOverridesFrom(kv)),
      streak,
      solvedToday: solvesPerDay(attempts).get(day) ?? 0,
      totalXp,
      level: levelFor(totalXp),
      duck: {
        stage: duckStage(streak.current),
        mood: duckMood(attempts, settings.dailyGoal, day, hour),
      },
    };
  }, [attempts, kv, bundle, day, hour]);
}
