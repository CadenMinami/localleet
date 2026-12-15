import { addDays, reviewState, suggestedRating } from './schedule';
import type { Attempt, HintLevel, Rating } from './types';
import { solve } from '../test/factories';

let n = 0;
function a(day: string, rating: Rating, extra: Partial<Attempt> = {}): Attempt {
  n += 1;
  return {
    id: `id${n}`, problemSlug: 'two-sum', deviceId: 'd', createdAt: `${day}T12:00:00.000Z`, localDay: day,
    kind: 'solve', passed: rating !== 'failed', rating, maxHintLevel: 0, code: '', dueDay: null, ...extra,
  };
}

test('addDays crosses month and year ends', () => {
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  expect(addDays('2026-03-08', 1)).toBe('2026-03-09'); // US clocks change this day
});

test('failed comes back tomorrow, shaky in 3 days', () => {
  expect(reviewState([a('2026-12-01', 'failed')], null).dueDay).toBe('2026-12-02');
  expect(reviewState([a('2026-12-01', 'shaky')], null).dueDay).toBe('2026-12-04');
});

test('easy starts at 7 and doubles', () => {
  const xs = [a('2026-12-01', 'easy'), a('2026-12-08', 'easy'), a('2026-12-22', 'easy')];
  expect(reviewState(xs.slice(0, 1), null).dueDay).toBe('2026-12-08');
  expect(reviewState(xs.slice(0, 2), null).intervalDays).toBe(14);
  expect(reviewState(xs, null).intervalDays).toBe(28);
});

test('easy after shaky is 7, failed resets', () => {
  expect(reviewState([a('2026-12-01', 'shaky'), a('2026-12-04', 'easy')], null).intervalDays).toBe(7);
  expect(reviewState([a('2026-12-01', 'easy'), a('2026-12-08', 'failed')], null).dueDay).toBe('2026-12-09');
});

test('import uses its dueDay; override wins; order of array does not matter', () => {
  const imp = a('2026-12-01', 'easy', { kind: 'import', rating: null, dueDay: '2026-12-05' });
  expect(reviewState([imp], null)).toMatchObject({ dueDay: '2026-12-05', intervalDays: 0, lastRating: null });
  const later = a('2026-12-05', 'shaky');
  expect(reviewState([later, imp], null).dueDay).toBe('2026-12-08');
  expect(reviewState([imp, later], { day: '2026-12-30', setAt: '2026-12-06T09:00:00.000Z' }).dueDay).toBe('2026-12-30');
});

test('a manual due date stops applying once the problem is redone after it was set', () => {
  const first = a('2026-12-01', 'shaky');
  const override = { day: '2026-12-20', setAt: '2026-12-02T09:00:00.000Z' };
  expect(reviewState([first], override).dueDay).toBe('2026-12-20');
  const redo = a('2026-12-20', 'easy');
  expect(reviewState([first, redo], override).dueDay).toBe('2026-12-27');
});

test('counts attempts and reports the last solved day and rating', () => {
  const xs = [a('2026-12-01', 'failed'), a('2026-12-02', 'shaky'), a('2026-12-05', 'easy')];
  expect(reviewState(xs, null)).toMatchObject({ attemptCount: 3, lastSolvedDay: '2026-12-05', lastRating: 'easy' });
});

test('no attempts means nothing is due', () => {
  expect(reviewState([], null)).toEqual({ intervalDays: 0, dueDay: null, lastRating: null, attemptCount: 0, lastSolvedDay: null });
});

test('easy after an import starts at 7', () => {
  const imp = a('2026-12-01', 'easy', { kind: 'import', rating: null, dueDay: '2026-12-02' });
  expect(reviewState([imp, a('2026-12-02', 'easy')], null).intervalDays).toBe(7);
});

test('a rating changed after saving moves the due day', () => {
  const x = solve({ id: 'a1', localDay: '2026-12-14', rating: 'easy' });
  expect(reviewState([x], null).dueDay).toBe('2026-12-21');
  expect(reviewState([x], null, { a1: 'failed' }).dueDay).toBe('2026-12-15');
});

test('an override only changes its own attempt', () => {
  const x = solve({ id: 'a1', localDay: '2026-12-01', rating: 'easy', createdAt: '2026-12-01T10:00:00Z' });
  const y = solve({ id: 'b1', localDay: '2026-12-10', rating: 'shaky', createdAt: '2026-12-10T10:00:00Z' });
  expect(reviewState([x, y], null, { a1: 'failed' }).dueDay).toBe('2026-12-13');
});

test('suggested rating follows the hints used', () => {
  expect([0, 1, 2, 3].map((h) => suggestedRating(h as HintLevel))).toEqual(['easy', 'shaky', 'shaky', 'failed']);
});
