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
/** The labels of the "tripped on" tags a reflection picked, in the usual tag order. */
export function tripLabels(r: Reflection): string[] {
  return TRIP_TAGS.filter((t) => r.tags.includes(t.tag)).map((t) => t.label);
}

export function tagLabels(r: Reflection): string {
  return tripLabels(r).join(', ');
}

/** The newest real (solve, not import) attempt whose reflection has something in it,
 *  with that reflection. Notes are optional, so a quick redo with no notes is skipped
 *  rather than hiding what was written before it. */
export function latestReflected(
  attempts: Attempt[], slug: string, kv: Map<string, KvRecord> | null,
): { attempt: Attempt; reflection: Reflection } | null {
  const reflections = reflectionsFrom(kv);
  const newestFirst = attempts
    .filter((a) => a.problemSlug === slug && a.kind === 'solve')
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  for (const attempt of newestFirst) {
    const reflection = reflections[attempt.id];
    if (reflection && hasContent(reflection)) return { attempt, reflection };
  }
  return null;
}

/** The latest reflection worth showing, plus the rating of that same attempt
 *  (after any later change to it). */
export function lastReflection(
  attempts: Attempt[], slug: string, kv: Map<string, KvRecord> | null,
): { attempt: Attempt; reflection: Reflection; rating: Rating | null } | null {
  const found = latestReflected(attempts, slug, kv);
  if (!found) return null;
  const { attempt, reflection } = found;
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
