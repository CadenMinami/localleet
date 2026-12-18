// All 150 problems, for jumping around outside the path.

import { useState } from 'preact/hooks';
import { useServices } from '../app/services';
import { useProgress } from '../app/progress';
import { useKv } from '../app/hooks';
import { interviewHref, solveHref } from '../app/router';
import { interviewsFrom, pickRandomInterview } from '../interview/records';
import { groupBySlug, isSolved } from '../domain/path';

type Status = 'new' | 'solved' | 'due' | 'unwritten';

export function ProblemsScreen() {
  const { bundle } = useServices();
  const progress = useProgress();
  const kv = useKv();
  const [unit, setUnit] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [status, setStatus] = useState('');
  if (!progress || !kv) return <div class="screen"><p class="muted">Loading…</p></div>;

  const bySlug = groupBySlug(progress.attempts);
  const due = new Set(progress.path.dueToday);
  const statusOf = (slug: string, authored: boolean): Status =>
    due.has(slug) ? 'due' : isSolved(bySlug.get(slug)) ? 'solved' : authored ? 'new' : 'unwritten';
  const unitTitle = new Map(bundle.units.map((u) => [u.slug, u.title]));
  const order = new Map(bundle.units.map((u, i) => [u.slug, i]));
  const rows = [...bundle.problems]
    .sort((a, b) => (order.get(a.unit) ?? 0) - (order.get(b.unit) ?? 0))
    .map((p) => ({ problem: p, status: statusOf(p.slug, p.authored) }))
    .filter(({ problem, status: s }) =>
      (!unit || problem.unit === unit) && (!difficulty || problem.difficulty === difficulty) &&
      (!status || s === status || (status === 'solved' && s === 'due')));

  return (
    <div class="screen problems-screen">
      <h1>Problems</h1>
      <div class="interview-row">
        <button type="button" class="secondary" disabled={!bundle.problems.some((p) => p.authored)}
                onClick={() => {
                  // Picked on the tap, so each tap can land somewhere new.
                  const pick = pickRandomInterview(bundle.problems, interviewsFrom([...kv.values()]));
                  if (pick) location.hash = interviewHref(pick.slug);
                }}>
          Random interview
        </button>
        <a class="quiet" href="#/interviews">Past interviews</a>
      </div>
      <div class="filters">
        <label>Unit
          <select value={unit} onChange={(e) => setUnit((e.target as HTMLSelectElement).value)}>
            <option value="">All units</option>
            {bundle.units.map((u) => <option value={u.slug}>{u.title}</option>)}
          </select>
        </label>
        <label>Difficulty
          <select value={difficulty} onChange={(e) => setDifficulty((e.target as HTMLSelectElement).value)}>
            <option value="">Any</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
          </select>
        </label>
        <label>Status
          <select value={status} onChange={(e) => setStatus((e.target as HTMLSelectElement).value)}>
            <option value="">Any</option><option value="new">New</option><option value="solved">Solved</option>
            <option value="due">Due</option><option value="unwritten">Not written yet</option>
          </select>
        </label>
      </div>
      <p class="muted problem-count">{rows.length} problems</p>
      <ul class="problem-list">
        {rows.map(({ problem, status: s }) => {
          const body = (
            <>
              <span class="problem-title">{problem.title}</span>
              <span class="problem-meta">{unitTitle.get(problem.unit)}, {problem.difficulty}</span>
              <span class={`status status-${s}`}>{s === 'unwritten' ? 'Coming soon' : s[0].toUpperCase() + s.slice(1)}</span>
            </>
          );
          return <li>{problem.authored ? <a href={solveHref(problem.slug)}>{body}</a> : <div aria-disabled="true">{body}</div>}</li>;
        })}
      </ul>
    </div>
  );
}
