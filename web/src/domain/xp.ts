// Experience points: harder problems earn more, solving without hints earns a bonus,
// and leaning on the full outline hint earns less. Imports and failed tries earn nothing.

import type { Attempt, Difficulty } from './types';

const BASE_XP: Record<Difficulty, number> = { easy: 10, medium: 20, hard: 40 };
const NO_HINT_BONUS = 1.5;
const OUTLINE_HINT_FACTOR = 0.5;
export const XP_PER_LEVEL = 200;

export function attemptXp(attempt: Attempt, difficulty: Difficulty): number {
  if (attempt.kind !== 'solve' || !attempt.passed) return 0;
  const factor = attempt.maxHintLevel === 0 ? NO_HINT_BONUS : attempt.maxHintLevel === 3 ? OUTLINE_HINT_FACTOR : 1;
  return Math.round(BASE_XP[difficulty] * factor);
}

export function levelFor(totalXp: number): { level: number; intoLevel: number; perLevel: 200 } {
  return { level: Math.floor(totalXp / XP_PER_LEVEL) + 1, intoLevel: totalXp % XP_PER_LEVEL, perLevel: XP_PER_LEVEL };
}
