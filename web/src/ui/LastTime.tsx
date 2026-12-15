// The "Last time" card: when a problem comes back for review, show what you wrote
// about it last time (what tripped you up, what you missed) so the same mistake
// doesn't happen twice. The key idea stays hidden behind a tap so it isn't spoiled.

import { ratingOverridesFrom, reflectionsFrom } from '../app/hooks';
import type { Attempt, KvRecord, Rating, Reflection } from '../domain/types';
import { TRIP_TAGS } from '../domain/types';

const RATING_NAMES: Record<Rating, string> = { easy: 'Easy', shaky: 'Shaky', failed: 'Failed' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The newest real (solve, not import) attempt at a problem, or undefined. */
export function latestSolve(attempts: Attempt[], slug: string): Attempt | undefined {
  let latest: Attempt | undefined;
  for (const a of attempts) {
    if (a.problemSlug === slug && a.kind === 'solve' && (!latest || a.createdAt > latest.createdAt)) latest = a;
  }
  return latest;
}

/** True when a reflection has anything worth showing. */
export function hasContent(r: Reflection): boolean {
  return r.tags.length > 0 || r.missed.trim() !== '' || r.keyIdea.trim() !== '';
}

/** Turns tags into their readable labels, e.g. "Edge case, Off-by-one". */
export function tagLabels(r: Reflection): string {
  return TRIP_TAGS.filter((t) => r.tags.includes(t.tag)).map((t) => t.label).join(', ');
}

/** The newest real attempt at a problem with its reflection and its rating (after any
 *  later change), but only if that reflection has something in it. */
export function lastReflection(
  attempts: Attempt[], slug: string, kv: Map<string, KvRecord> | null,
): { attempt: Attempt; reflection: Reflection; rating: Rating | null } | null {
  const attempt = latestSolve(attempts, slug);
  if (!attempt) return null;
  const reflection = reflectionsFrom(kv)[attempt.id];
  if (!reflection || !hasContent(reflection)) return null;
  return { attempt, reflection, rating: ratingOverridesFrom(kv)[attempt.id] ?? attempt.rating };
}

// "2026-12-14" → "Dec 14", read straight from the text so time zones can't shift it.
function shortDate(day: string): string {
  const [, month, date] = day.split('-').map(Number);
  return month && date ? `${MONTHS[month - 1]} ${date}` : day;
}

interface Props {
  attempt: Attempt;
  reflection: Reflection;
  rating: Rating | null;
}

export function LastTime({ attempt, reflection, rating }: Props) {
  if (!hasContent(reflection)) return null;
  const when = rating ? `${shortDate(attempt.localDay)} · ${RATING_NAMES[rating]}` : shortDate(attempt.localDay);
  const tags = tagLabels(reflection);
  return (
    <aside class="last-time" aria-label="Last time">
      <h2>📝 Last time ({when})</h2>
      {tags && <p><b>Tripped on:</b> <span>{tags}</span></p>}
      {reflection.missed.trim() && <p><b>Missed:</b> <span>{reflection.missed}</span></p>}
      {reflection.keyIdea.trim() && (
        <details>
          <summary>Key idea (tap to show)</summary>
          <p>{reflection.keyIdea}</p>
        </details>
      )}
    </aside>
  );
}
