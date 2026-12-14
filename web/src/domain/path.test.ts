import { pathState } from './path';
import { imported, smallBundle, solve } from '../test/factories';

test('fresh start: first unit open, second locked, next is the first problem', () => {
  const s = pathState(smallBundle(), [], '2026-12-01');
  expect(s.units.map((u) => [u.unlocked, u.complete])).toEqual([[true, false], [false, false]]);
  expect(s.nextSlug).toBe('p1');
  expect(s.units[0].nodes.map((n) => n.status)).toEqual(['next', 'open', 'open']);
  expect(s.units[1].nodes.map((n) => n.status)).toEqual(['locked', 'locked', 'unwritten']);
});

test('importing all of unit 1 unlocks unit 2 and nextSlug is its first problem', () => {
  const xs = ['p1', 'p2', 'p3'].map((p) => imported(p, '2026-12-05'));
  const s = pathState(smallBundle(), xs, '2026-12-01');
  expect(s.units[0].complete).toBe(true);
  expect(s.units[1].unlocked).toBe(true);
  expect(s.nextSlug).toBe('q1');
  expect(s.units[0].nodes.every((n) => n.status === 'done')).toBe(true);
});

test('failed attempts do not count as solved', () => {
  const s = pathState(smallBundle(), [solve({ problemSlug: 'p1', passed: false, rating: 'failed' })], '2026-12-01');
  expect(s.nextSlug).toBe('p1');
});

test('unwritten problems are never next or due', () => {
  const written = ['p1', 'p2', 'p3', 'q1', 'q2'].map((p) => imported(p, '2026-12-01'));
  expect(pathState(smallBundle(), written, '2026-12-01').nextSlug).toBeNull();
  const all = [...written, imported('q3', '2026-12-01')];
  expect(pathState(smallBundle(), all, '2026-12-01').dueToday).not.toContain('q3');
});

test('due today lists authored problems due on or before today, oldest first', () => {
  const xs = [imported('p2', '2026-12-03'), imported('p1', '2026-12-01'), imported('p3', '2026-12-09')];
  expect(pathState(smallBundle(), xs, '2026-12-03').dueToday).toEqual(['p1', 'p2']);
});

test('a due-date override moves a problem out of today', () => {
  const xs = [imported('p1', '2026-12-01')];
  expect(pathState(smallBundle(), xs, '2026-12-03', { p1: { day: '2026-12-20', setAt: '2026-12-02T09:00:00.000Z' } }).dueToday).toEqual([]);
});

test('mastery is the share of a unit rated easy last time', () => {
  const xs = [solve({ problemSlug: 'p1', rating: 'easy' }), solve({ problemSlug: 'p2', rating: 'shaky' })];
  expect(pathState(smallBundle(), xs, '2026-12-01').units[0].mastery).toBeCloseTo(1 / 3);
});
