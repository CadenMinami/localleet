// When each problem comes back for review.
//
// After every attempt the user rates how it went, and that sets the gap until the next redo:
//   failed -> 1 day, shaky -> 3 days, easy -> double the previous gap (at least 7 days).
// The schedule is always worked out from the list of attempts, never stored, so two
// devices holding the same attempts always agree.

import type { Attempt, HintLevel, Rating } from './types';

const FAILED_GAP = 1;
const SHAKY_GAP = 3;
const FIRST_EASY_GAP = 7;

/** Add n days to a YYYY-MM-DD day. Works on the calendar, so clock changes don't matter. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + n));
  return date.toISOString().slice(0, 10);
}

export interface ReviewState {
  intervalDays: number;
  dueDay: string | null;
  lastRating: Rating | null;
  attemptCount: number; // real attempts only; "done before" imports don't count
  lastSolvedDay: string | null;
}

export function byTime(a: Attempt, b: Attempt): number {
  return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1;
}

/** A due date typed into the review sheet, and when it was typed. */
export interface DueOverride { day: string; setAt: string }

/** The rating to pre-select after a solve, based on how many hints were used. */
export function suggestedRating(maxHint: HintLevel): Rating {
  if (maxHint === 0) return 'easy';
  return maxHint === 3 ? 'failed' : 'shaky';
}

/** The review state for one problem, from that problem's attempts (in any order).
 *  A manual due date applies only until the problem is attempted again after it was set.
 *  A rating override (keyed by attempt id) replaces the rating saved with that attempt. */
export function reviewState(attempts: Attempt[], dueOverride: DueOverride | null,
                            ratingOverrides: Record<string, Rating> = {}): ReviewState {
  const state: ReviewState = { intervalDays: 0, dueDay: null, lastRating: null, attemptCount: 0, lastSolvedDay: null };
  for (const attempt of [...attempts].sort(byTime)) {
    if (attempt.kind === 'import') {
      state.intervalDays = 0;
      state.dueDay = attempt.dueDay;
      continue;
    }
    state.attemptCount += 1;
    if (attempt.passed) state.lastSolvedDay = attempt.localDay;
    const rating = ratingOverrides[attempt.id] ?? attempt.rating ?? 'failed';
    state.lastRating = rating;
    if (rating === 'failed') state.intervalDays = FAILED_GAP;
    else if (rating === 'shaky') state.intervalDays = SHAKY_GAP;
    else state.intervalDays = Math.max(FIRST_EASY_GAP, 2 * state.intervalDays);
    state.dueDay = addDays(attempt.localDay, state.intervalDays);
  }
  const lastAttemptAt = attempts.filter((a) => a.kind !== 'import').reduce((m, a) => (a.createdAt > m ? a.createdAt : m), '');
  if (dueOverride && dueOverride.setAt > lastAttemptAt) state.dueDay = dueOverride.day;
  return state;
}
