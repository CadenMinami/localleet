// The "Last time" card: when a problem comes back for review, show what you wrote
// about it last time (what tripped you up, what you missed) so the same mistake
// doesn't happen twice. The key idea stays hidden behind a tap so it isn't spoiled.

import { ratingOverridesFrom, reflectionsFrom } from '../app/hooks';
import type { Attempt, KvRecord, Rating, Reflection, RunNote } from '../domain/types';
import { TRIP_TAGS } from '../domain/types';

const RATING_NAMES: Record<Rating, string> = { easy: 'Easy', shaky: 'Shaky', failed: 'Failed' };
/** How many run notes "Last time" lists before folding the rest into "+N more". */
const NOTES_SHOWN = 3;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The newest real (solve, not import) attempt at a problem, or undefined. */
export function latestSolve(attempts: Attempt[], slug: string): Attempt | undefined {
  let latest: Attempt | undefined;
  for (const a of attempts) {
    if (a.problemSlug === slug && a.kind === 'solve' && (!latest || a.createdAt > latest.createdAt)) latest = a;
  }
  return latest;
}

/** Real (solve) attempts at a problem, newest first. */
function solvesNewestFirst(attempts: Attempt[], slug: string): Attempt[] {
  return attempts
    .filter((a) => a.problemSlug === slug && a.kind === 'solve')
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

/** The run notes from your last session on a problem: those made after the second-newest
 *  attempt and up to the newest one (or everything up to the newest, if it's the only one).
 *  Notes are passed newest first, and come back that way. */
export function lastSessionNotes(attempts: Attempt[], slug: string, notes: RunNote[]): RunNote[] {
  const [newest, previous] = solvesNewestFirst(attempts, slug);
  if (!newest) return [];
  return notes.filter((n) => n.slug === slug && n.at <= newest.createdAt && (!previous || n.at > previous.createdAt));
}

/** The run notes made "this time": since the attempt before `attempt`, or all of them if
 *  there is none. Notes are passed newest first, and come back that way. */
export function notesThisTime(attempts: Attempt[], attempt: Attempt, notes: RunNote[]): RunNote[] {
  const previous = solvesNewestFirst(attempts, attempt.problemSlug)
    .find((a) => a.id !== attempt.id && a.createdAt < attempt.createdAt);
  return notes.filter((n) => n.slug === attempt.problemSlug && (!previous || n.at > previous.createdAt));
}

/** A run note's text. A note the app built from the error (not the model) says so, so a
 *  symptom isn't read as advice. */
export function RunNoteText({ note }: { note: RunNote }) {
  return (
    <>
      <span>{note.note}</span>
      {note.source === 'auto' && <span class="note-source">from the error</span>}
    </>
  );
}

/** True when a reflection has anything worth showing. */
export function hasContent(r: Reflection): boolean {
  return r.tags.length > 0 || r.missed.trim() !== '' || r.keyIdea.trim() !== '';
}

/** The labels of the "tripped on" tags a reflection picked, in the usual tag order. */
export function tripLabels(r: Reflection): string[] {
  return TRIP_TAGS.filter((t) => r.tags.includes(t.tag)).map((t) => t.label);
}

/** Turns tags into their readable labels, e.g. "Edge case, Off-by-one". */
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
  const newestFirst = solvesNewestFirst(attempts, slug);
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
  /** The latest reflection worth showing, or null when there is only run notes to show. */
  reflection: Reflection | null;
  rating: Rating | null;
  /** Run notes from the last session, newest first. */
  notes?: RunNote[];
  /** The attempt that ended that session. When it isn't `attempt` (the reflection came
   *  from an older try), the notes get their own date so they aren't read as that try's. */
  notesAttempt?: Attempt;
}

export function LastTime({ attempt, reflection, rating, notes = [], notesAttempt }: Props) {
  const reflected = reflection && hasContent(reflection) ? reflection : null;
  if (!reflected && notes.length === 0) return null;
  const when = rating ? `${shortDate(attempt.localDay)} · ${RATING_NAMES[rating]}` : shortDate(attempt.localDay);
  const tags = reflected ? tagLabels(reflected) : '';
  const hidden = notes.length - NOTES_SHOWN;
  const notesLabel = notesAttempt && notesAttempt.id !== attempt.id
    ? `Failed runs on ${shortDate(notesAttempt.localDay)}:` : 'Failed runs:';
  return (
    <aside class="last-time" aria-label="Last time">
      <h2>📝 Last time ({when})</h2>
      {tags && <p><b>Tripped on:</b> <span>{tags}</span></p>}
      {reflected?.missed.trim() && <p><b>Missed:</b> <span>{reflected.missed}</span></p>}
      {notes.length > 0 && (
        <>
          <p><b>{notesLabel}</b></p>
          <ul class="run-notes">
            {notes.slice(0, NOTES_SHOWN).map((n) => <li><RunNoteText note={n} /></li>)}
          </ul>
          {hidden > 0 && <p class="muted">+{hidden} more</p>}
        </>
      )}
      {reflected?.keyIdea.trim() && (
        <details>
          <summary>Key idea (tap to show)</summary>
          <p>{reflected.keyIdea}</p>
        </details>
      )}
    </aside>
  );
}
