// The review sheet: one row per problem you've worked on, with when it's due next.
// Due dates and notes can be edited right in the table.

import { useState } from 'preact/hooks';
import { dueOverridesFrom, ratingOverridesFrom, useAttempts, useKv } from '../app/hooks';
import { useServices } from '../app/services';
import { solveHref } from '../app/router';
import { groupBySlug } from '../domain/path';
import { reviewState } from '../domain/schedule';
import type { HintLevel } from '../domain/types';
import { latestReflected, latestSolve, tagLabels } from './LastTime';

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
  tripped: string;
  missed: string;
  notes: string;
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
      tripped: reflection ? tagLabels(reflection) : '', missed: reflection?.missed ?? '',
      notes: String(kv.get(`notes:${p.slug}`)?.value ?? ''),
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

      {rows.length === 0 ? (
        <p class="muted">{attempts.length === 0 ? 'Solve a problem and it shows up here with its next review date.' : 'Nothing matches these filters.'}</p>
      ) : (
        <div class="table-scroll">
          <table class="sheet-table">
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
                  <td>
                    <input type="date" value={r.due} aria-label={`Next due for ${r.title}`}
                           onChange={(e) => void store.putKv(`due:${r.slug}`, (e.target as HTMLInputElement).value || null)} />
                  </td>
                  <td>{r.tripped}</td>
                  <td class="sheet-missed">{r.missed}</td>
                  <td>
                    <NotesCell slug={r.slug} title={r.title} initial={r.notes} onSave={(text) => void store.putKv(`notes:${r.slug}`, text)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function NotesCell({ title, initial, onSave }: { slug: string; title: string; initial: string; onSave: (text: string) => void }) {
  const [text, setText] = useState(initial);
  return (
    <input type="text" value={text} aria-label={`Notes for ${title}`} placeholder="Add a note"
           onInput={(e) => setText((e.target as HTMLInputElement).value)}
           onBlur={() => { if (text !== initial) onSave(text); }} />
  );
}
