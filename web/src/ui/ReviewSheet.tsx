// The review sheet: one row per problem you've worked on, with when it's due next.
// Due dates and notes can be edited right in the sheet. Wide screens get a sortable
// table; phones get one card per problem. Both are rendered and CSS shows one of them.

import { useEffect, useRef, useState } from 'preact/hooks';
import { dueOverridesFrom, ratingOverridesFrom, useAttempts, useKv } from '../app/hooks';
import { useServices } from '../app/services';
import { solveHref } from '../app/router';
import { groupBySlug } from '../domain/path';
import { reviewState } from '../domain/schedule';
import type { HintLevel, RunNote } from '../domain/types';
import { runNotesFrom } from '../notes/runNotes';
import { latestReflected, latestSolve, RunNoteText, tripLabels } from './LastTime';
import { Patterns } from './Patterns';

const HINT_NAMES: Record<HintLevel, string> = { 0: 'None', 1: 'Nudge', 2: 'Approach', 3: 'Outline' };
const RATING_NAMES = { easy: 'Easy', shaky: 'Shaky', failed: 'Failed' } as const;

interface Row {
  slug: string;
  title: string;
  unit: string;
  unitOrder: number;
  pathOrder: number;
  difficulty: string;
  attempts: number;
  lastSolved: string;
  lastRating: string;
  hints: string;
  due: string;
  // From the latest real attempt's reflection.
  tripped: string[];
  missed: string;
  notes: string;
  /** This problem's run notes, newest first. */
  runNotes: RunNote[];
}

type SortKey = 'pathOrder' | 'title' | 'unitOrder' | 'difficulty' | 'attempts' | 'lastSolved' | 'lastRating' | 'due';

const COLUMNS: { key: SortKey | null; label: string }[] = [
  { key: 'title', label: 'Problem' }, { key: 'unitOrder', label: 'Unit' }, { key: 'difficulty', label: 'Difficulty' },
  { key: 'attempts', label: 'Attempts' }, { key: 'lastSolved', label: 'Last solved' }, { key: 'lastRating', label: 'Felt' },
  { key: null, label: 'Hints' }, { key: 'due', label: 'Next due' },
  { key: null, label: 'Tripped on' }, { key: null, label: 'Missed' }, { key: null, label: 'Notes' },
];

const DIFFICULTY_ORDER: Record<string, number> = { easy: 0, medium: 1, hard: 2 };

export function ReviewSheet() {
  const { bundle, store, today } = useServices();
  const attempts = useAttempts();
  const kv = useKv();
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'pathOrder', dir: 1 });
  const [unitFilter, setUnitFilter] = useState('');
  const [dueOnly, setDueOnly] = useState(false);
  if (!attempts || !kv) return <div class="screen calm"><p class="muted">Loading…</p></div>;

  const bySlug = groupBySlug(attempts);
  const units = new Map(bundle.units.map((u, i) => [u.slug, { title: u.title, order: i }]));
  const pathOrder = bundle.units.flatMap((u) => bundle.problems.filter((p) => p.unit === u.slug));
  const day = today();
  const overrides = dueOverridesFrom(kv);
  const ratings = ratingOverridesFrom(kv);
  const allRunNotes = runNotesFrom([...kv.values()]);
  const titles = new Map(bundle.problems.map((p) => [p.slug, p.title]));

  let rows: Row[] = pathOrder.filter((p) => bySlug.has(p.slug)).map((p, i) => {
    const mine = bySlug.get(p.slug)!;
    const state = reviewState(mine, overrides[p.slug] ?? null, ratings);
    const lastSolve = latestSolve(mine, p.slug);
    // Notes come from the newest attempt that has any, not just the newest attempt.
    const reflection = latestReflected(mine, p.slug, kv)?.reflection;
    return {
      slug: p.slug, title: p.title, unit: units.get(p.unit)?.title ?? p.unit, unitOrder: units.get(p.unit)?.order ?? 0,
      pathOrder: i, difficulty: p.difficulty, attempts: state.attemptCount,
      lastSolved: state.lastSolvedDay ?? (mine.some((a) => a.kind === 'import') ? 'Before' : ''),
      lastRating: state.lastRating ? RATING_NAMES[state.lastRating] : '',
      hints: lastSolve ? HINT_NAMES[lastSolve.maxHintLevel] : '',
      due: state.dueDay ?? '',
      tripped: reflection ? tripLabels(reflection) : [], missed: reflection?.missed ?? '',
      notes: String(kv.get(`notes:${p.slug}`)?.value ?? ''),
      runNotes: allRunNotes.filter((n) => n.slug === p.slug),
    };
  });
  if (unitFilter) rows = rows.filter((r) => pathOrder.find((p) => p.slug === r.slug)?.unit === unitFilter);
  if (dueOnly) rows = rows.filter((r) => r.due && r.due <= day);
  const value = (r: Row) => (sort.key === 'difficulty' ? DIFFICULTY_ORDER[r.difficulty] : r[sort.key]);
  rows.sort((a, b) => {
    const x = value(a), y = value(b);
    return (x < y ? -1 : x > y ? 1 : a.pathOrder - b.pathOrder) * sort.dir;
  });

  const sortBy = (key: SortKey) => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : 1 }));
  // The table and the cards both edit through these, so they save the same way.
  const saveDue = (slug: string, due: string) => void store.putKv(`due:${slug}`, due || null);
  const saveNotes = (slug: string, text: string) => void store.putKv(`notes:${slug}`, text);

  return (
    <div class="screen review-screen calm">
      <h1>Review sheet</h1>
      <div class="filters">
        <label>Unit
          <select value={unitFilter} onChange={(e) => setUnitFilter((e.target as HTMLSelectElement).value)}>
            <option value="">All units</option>
            {bundle.units.map((u) => <option value={u.slug}>{u.title}</option>)}
          </select>
        </label>
        <label class="check"><input type="checkbox" checked={dueOnly} onChange={() => setDueOnly((v) => !v)} /> Due only</label>
      </div>

      <Patterns notes={allRunNotes} titleOf={(slug) => titles.get(slug) ?? slug} />

      {rows.length === 0 ? (
        <p class="muted">{attempts.length === 0 ? 'Solve a problem and it shows up here with its next review date.' : 'Nothing matches these filters.'}</p>
      ) : (<>
        <div class="table-scroll">
          <table class="sheet-table review-table">
            <thead>
              <tr>
                {COLUMNS.map((c) => (
                  <th scope="col" aria-sort={c.key && sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                    {c.key ? <button type="button" onClick={() => sortBy(c.key!)}>{c.label}{sort.key === c.key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</button> : c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr class={r.due && r.due <= day ? 'is-due' : ''}>
                  <td class="pinned"><a href={solveHref(r.slug)}>{r.title}</a></td>
                  <td>{r.unit}</td>
                  <td class="cap">{r.difficulty}</td>
                  <td class="num">{r.attempts}</td>
                  <td>{r.lastSolved}</td>
                  <td class={r.lastRating ? `felt-${r.lastRating.toLowerCase()}` : undefined}>{r.lastRating}</td>
                  <td>{r.hints}</td>
                  <td><DueInput title={r.title} due={r.due} onSave={(due) => saveDue(r.slug, due)} /></td>
                  <td>{r.tripped.join(', ')}</td>
                  <td class="sheet-missed">{r.missed}</td>
                  <td>
                    <NotesCell title={r.title} initial={r.notes} onSave={(text) => saveNotes(r.slug, text)} />
                    <RunNotesSummary notes={r.runNotes} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul class="review-cards">
          {rows.map((r) => (
            <li class={`review-card${r.due && r.due <= day ? ' is-due' : ''}`}>
              <div class="card-head">
                <a href={solveHref(r.slug)}>{r.title}</a>
                <span class={`difficulty difficulty-${r.difficulty}`}>{r.difficulty}</span>
              </div>
              <div class="card-field">
                <span class="card-label">Next due</span>
                <DueInput title={r.title} due={r.due} onSave={(due) => saveDue(r.slug, due)} />
                {!r.due && <span class="muted card-empty">Not scheduled</span>}
              </div>
              <div class="card-field">
                <span class="card-label">Tripped on</span>
                {r.tripped.length > 0
                  ? <span class="tag-chips">{r.tripped.map((t) => <span class="tag-chip">{t}</span>)}</span>
                  : <span class="muted card-empty">Nothing noted</span>}
              </div>
              <div class="card-field card-notes">
                <span class="card-label">Notes</span>
                <NotesCell title={r.title} initial={r.notes} onSave={(text) => saveNotes(r.slug, text)} />
                <RunNotesSummary notes={r.runNotes} />
              </div>
            </li>
          ))}
        </ul>
      </>)}
    </div>
  );
}

function DueInput({ title, due, onSave }: { title: string; due: string; onSave: (due: string) => void }) {
  return (
    <input type="date" value={due} aria-label={`Next due for ${title}`}
           onChange={(e) => onSave((e.target as HTMLInputElement).value)} />
  );
}

/** How many run notes a problem has, and the newest one. Nothing when it has none. */
function RunNotesSummary({ notes }: { notes: RunNote[] }) {
  if (notes.length === 0) return null;
  return (
    <p class="run-note-summary">
      <span class="run-note-count">{notes.length === 1 ? '1 run note' : `${notes.length} run notes`}</span>
      <RunNoteText note={notes[0]} />
    </p>
  );
}

function NotesCell({ title, initial, onSave }: { title: string; initial: string; onSave: (text: string) => void }) {
  const [text, setText] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  const lastInitial = useRef(initial);
  // The table and the cards each have a copy of this box. When the other copy saves, take
  // the new text, unless you're typing in this one, so neither copy saves old text over it.
  useEffect(() => {
    if (initial === lastInitial.current) return;
    lastInitial.current = initial;
    if (document.activeElement !== input.current) setText(initial);
  }, [initial]);
  return (
    <input ref={input} type="text" value={text} aria-label={`Notes for ${title}`} placeholder="Add a note"
           onInput={(e) => setText((e.target as HTMLInputElement).value)}
           onBlur={() => { if (text !== initial) onSave(text); }} />
  );
}
