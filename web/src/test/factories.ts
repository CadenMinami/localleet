// Small builders for test data.
import type { Attempt, Bundle, Difficulty, KvRecord, Problem } from '../domain/types';

let counter = 0;

export function solve(extra: Partial<Attempt> = {}): Attempt {
  counter += 1;
  const localDay = extra.localDay ?? '2026-12-01';
  return {
    id: `a${counter}`, problemSlug: 'p1', deviceId: 'd', createdAt: `${localDay}T12:00:${String(counter % 60).padStart(2, '0')}.000Z`,
    localDay, kind: 'solve', passed: true, rating: 'easy', maxHintLevel: 0, code: '', dueDay: null, ...extra,
  };
}

export function imported(slug: string, dueDay: string): Attempt {
  return solve({ problemSlug: slug, kind: 'import', rating: null, dueDay, passed: true });
}

export function problem(slug: string, unit: string, authored = true, difficulty: Difficulty = 'easy'): Problem {
  return { slug, title: slug, unit, difficulty, url: '', authored, ...(authored ? { tests: [], starter: 'pass' } : {}) };
}

/** Two units of three problems each; u2's last problem is not written yet. */
export function smallBundle(): Bundle {
  return {
    units: [{ slug: 'u1', title: 'Unit 1' }, { slug: 'u2', title: 'Unit 2' }],
    problems: [problem('p1', 'u1'), problem('p2', 'u1'), problem('p3', 'u1', true, 'medium'),
               problem('q1', 'u2'), problem('q2', 'u2'), problem('q3', 'u2', false)],
    judge: {},
  };
}

/** A kv snapshot from plain key/value pairs, all with the same update time. */
export function kvMap(record: Record<string, unknown>): Map<string, KvRecord> {
  return new Map(Object.entries(record).map(([key, value]) => [key, { key, value, updatedAt: '2026-12-14T12:00:00.000Z' }]));
}
