// The screen after every attempt. The attempt is already saved; here you can change
// how it felt (which moves the next review), and jot down what tripped you up so the
// next redo can build on it. Everything is optional and saves as you type.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { dueOverridesFrom, ratingOverridesFrom, reflectionsFrom, useAttempts, useKv } from '../app/hooks';
import { useServices } from '../app/services';
import { addDays, reviewState } from '../domain/schedule';
import { TRIP_TAGS, type Attempt, type Rating, type Reflection as ReflectionNote, type TripTag } from '../domain/types';
import { runNotesFrom } from '../notes/runNotes';
import { notesThisTime, RunNoteText } from './LastTime';

const REFLECT_SAVE_MS = 400;

const RATING_CHIPS: { rating: Rating; label: string; gap: string }[] = [
  { rating: 'easy', label: 'Easy', gap: 'in a week+' },
  { rating: 'shaky', label: 'Shaky', gap: 'in 3 days' },
  { rating: 'failed', label: 'Failed', gap: 'tomorrow' },
];

const EMPTY_NOTE: ReflectionNote = { tags: [], missed: '', keyIdea: '' };

interface Props {
  attempt: Attempt;
  /** True after a give-up: it always counts as failed, so the chips can't be changed. */
  ratingFixed: boolean;
  onContinue: () => void;
}

export function Reflection({ attempt, ratingFixed, onContinue }: Props) {
  const { store, today } = useServices();
  const kv = useKv();
  const attempts = useAttempts();
  const ratingKey = `rating:${attempt.id}`;
  const reflectKey = `reflect:${attempt.id}`;

  // The rating you tapped here; until you tap, whatever is saved (override or original) shows.
  const [picked, setPicked] = useState<Rating | null>(null);
  const [note, setNote] = useState<ReflectionNote>(EMPTY_NOTE);
  const [showPast, setShowPast] = useState(false);
  const edited = useRef(false); // set once you change the note, so a late load can't overwrite it
  const savedBefore = useRef(false); // set once a saved note for this attempt is seen; it is never overwritten
  const preTicked = useRef<ReflectionNote | null>(null); // tags ticked for you from run notes, not yet saved
  const pending = useRef<ReflectionNote | null>(null); // a change not yet written to the store
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Run notes made since the previous attempt at this problem, newest first.
  const runNotes = kv && attempts ? notesThisTime(attempts, attempt, runNotesFrom([...kv.values()], attempt.problemSlug)) : [];

  // If this attempt already has a note (say you came back to it), start from that.
  // Otherwise tick the tags your failed runs pointed at, adding more as notes arrive or
  // change (the model's note can turn a plain 'other' into 'pattern'). Once you tick or
  // untick anything yourself, nothing more is added, so an untick stays unticked.
  // Run notes tagged 'other' have no matching tag here, so they tick nothing.
  useEffect(() => {
    if (!kv || edited.current) return;
    const saved = reflectionsFrom(kv)[attempt.id];
    if (saved) {
      savedBefore.current = true;
      preTicked.current = null;
      setNote(saved);
      return;
    }
    if (savedBefore.current || !attempts) return;
    const already = preTicked.current?.tags ?? [];
    const fromRuns = new Set<string>(runNotes.map((n) => n.tag));
    const tags = TRIP_TAGS.map((t) => t.tag).filter((t) => already.includes(t) || fromRuns.has(t));
    if (tags.length === already.length) return;
    preTicked.current = { ...EMPTY_NOTE, tags };
    setNote(preTicked.current);
  }, [kv, attempts, attempt.id]);

  // Writes whatever hasn't been saved yet: a change still waiting on the timer, or the
  // pre-ticked tags, which count as ticked once you leave (as if you had tapped them).
  // A note that was already saved is never written over.
  const saveNow = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (pending.current) {
      void store.putKv(reflectKey, pending.current);
      pending.current = null;
    } else if (preTicked.current && !edited.current && !savedBefore.current) {
      void store.putKv(reflectKey, preTicked.current);
      savedBefore.current = true;
    }
  };
  const saveNowRef = useRef(saveNow);
  saveNowRef.current = saveNow;

  // Leaving the screen saves anything not yet written (see saveNow). A layout effect,
  // because a plain effect is set up after paint and could miss a very quick exit.
  useLayoutEffect(() => () => saveNowRef.current(), []);

  const overrides = ratingOverridesFrom(kv);
  const rating: Rating = picked ?? overrides[attempt.id] ?? attempt.rating ?? 'failed';

  const choose = (next: Rating) => {
    setPicked(next);
    // Only write when it differs from what was saved with the attempt, or when an
    // earlier change needs undoing (then the original value is written back).
    if (next !== attempt.rating || kv?.has(ratingKey) || picked !== null) void store.putKv(ratingKey, next);
  };

  const updateNote = (change: Partial<ReflectionNote>) => {
    edited.current = true;
    const next = { ...note, ...change };
    setNote(next);
    pending.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      pending.current = null;
      void store.putKv(reflectKey, next);
    }, REFLECT_SAVE_MS);
  };

  const toggleTag = (tag: TripTag) =>
    updateNote({ tags: note.tags.includes(tag) ? note.tags.filter((t) => t !== tag) : [...note.tags, tag] });

  // When this problem comes back, worked out live with the rating shown above and any
  // manual due date from the review sheet. The store refresh may already include this
  // attempt, so it is counted once.
  const dueDay = useMemo(() => {
    const mine = (attempts ?? []).filter((a) => a.problemSlug === attempt.problemSlug && a.id !== attempt.id);
    const dueOverride = dueOverridesFrom(kv)[attempt.problemSlug] ?? null;
    return reviewState([...mine, attempt], dueOverride, { ...overrides, [attempt.id]: rating }).dueDay;
  }, [attempts, kv, attempt, rating]);

  const olderSolves = (attempts ?? [])
    .filter((a) => a.problemSlug === attempt.problemSlug && a.kind === 'solve' && a.code && a.id !== attempt.id)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  return (
    <div class="reflection calm">
      {attempt.passed
        ? <p class="reflect-banner is-saved">✓ Saved to your review sheet</p>
        : <p class="reflect-banner is-failed">Counted as failed. Here's what to write down.</p>}

      <h2 class="reflect-q">How did it feel?</h2>
      <div class="rating-chips">
        {RATING_CHIPS.map((c) => (
          <button type="button" class={`chip${rating === c.rating ? ' is-on' : ''}`} aria-pressed={rating === c.rating}
                  disabled={ratingFixed} onClick={() => choose(c.rating)}>
            <span class="chip-label">{c.label}</span>
            <span class="chip-gap">{c.gap}</span>
          </button>
        ))}
      </div>
      {dueDay && <p class="reflect-back">{formatBack(dueDay, today())}</p>}
      {!ratingFixed && <p class="reflect-hint">Pre-picked from the hints you used. Tap to change.</p>}

      <h2 class="reflect-q">What tripped you up?</h2>
      {runNotes.length > 0 && (
        <div class="reflect-runs">
          <p class="reflect-hint">{runNotes.length === 1 ? '1 run' : `${runNotes.length} runs`} failed this time</p>
          <ul class="run-notes">
            {runNotes.map((n) => <li><RunNoteText note={n} /></li>)}
          </ul>
        </div>
      )}
      <div class="trip-tags">
        {TRIP_TAGS.map((t) => (
          <button type="button" class={`trip-tag${note.tags.includes(t.tag) ? ' is-on' : ''}`}
                  aria-pressed={note.tags.includes(t.tag)} onClick={() => toggleTag(t.tag)}>
            {t.label}
          </button>
        ))}
      </div>

      <label class="reflect-field">
        <span class="reflect-q">What did you miss?</span>
        <textarea rows={2} value={note.missed}
                  onInput={(e) => updateNote({ missed: (e.target as HTMLTextAreaElement).value })} />
      </label>
      <label class="reflect-field">
        <span class="reflect-q">Key idea to remember</span>
        <textarea rows={2} value={note.keyIdea}
                  onInput={(e) => updateNote({ keyIdea: (e.target as HTMLTextAreaElement).value })} />
      </label>

      <button type="button" class="primary reflect-continue" onClick={() => { saveNow(); onContinue(); }}>Continue</button>
      <p class="reflect-hint centered">All optional. Saves as you type.</p>

      {olderSolves.length > 0 && (
        <>
          <button type="button" class="secondary" onClick={() => setShowPast((v) => !v)}>
            {showPast ? 'Hide past solutions' : 'Compare with past solutions'}
          </button>
          {showPast && (
            <ol class="past">
              {olderSolves.map((a) => (
                <li><p class="muted">{a.localDay}, rated {overrides[a.id] ?? a.rating}</p><pre>{a.code}</pre></li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  );
}

/** "Back tomorrow", or "Back on Mon, Dec 21". */
function formatBack(day: string, today: string): string {
  if (day === addDays(today, 1)) return 'Back tomorrow';
  const [y, m, d] = day.split('-').map(Number);
  return `Back on ${new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`;
}
