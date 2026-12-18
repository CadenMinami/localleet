import { interviewFrom, interviewsFrom, pickRandomInterview } from './records';
import { interviewRecord, problem } from '../test/factories';
import type { KvRecord } from '../domain/types';

const kv = (key: string, value: unknown): KvRecord => ({ key, value, updatedAt: '2026-12-17T00:00:00.000Z' });

test('interviewsFrom lists records newest first', () => {
  const older = interviewRecord({ id: 'old', startedAt: '2026-12-10T10:00:00.000Z' });
  const newer = interviewRecord({ id: 'new', startedAt: '2026-12-16T10:00:00.000Z' });
  const middle = interviewRecord({ id: 'mid', startedAt: '2026-12-12T10:00:00.000Z' });
  const out = interviewsFrom([kv('interview:old', older), kv('interview:new', newer), kv('interview:mid', middle)]);
  expect(out.map((r) => r.id)).toEqual(['new', 'mid', 'old']);
});

test('interviewsFrom skips other keys and malformed values', () => {
  const good = interviewRecord({ id: 'ok' });
  const out = interviewsFrom([
    kv('interview:ok', good),
    kv('settings', { dailyGoal: 1 }),
    kv('draft:p1', 'class Solution: pass'),
    kv('interview:null', null),
    kv('interview:text', 'hello'),
    kv('interview:no-tests', { ...good, id: 'no-tests', tests: undefined }),
    kv('interview:no-facts', { ...good, id: 'no-facts', facts: 'x' }),
    kv('interview:bad-transcript', { ...good, id: 'bad-transcript', transcript: 'x' }),
    kv('interview:no-slug', { ...good, id: 'no-slug', slug: 4 }),
  ]);
  expect(out.map((r) => r.id)).toEqual(['ok']);
});

test('interviewFrom drops a malformed scorecard rather than crashing', () => {
  const rec = interviewFrom({ ...interviewRecord(), scorecard: { overall: 'hire' } });
  expect(rec?.scorecard).toBeNull();
});

test('pickRandomInterview prefers authored problems never interviewed', () => {
  const problems = [problem('p1', 'u1'), problem('p2', 'u1'), problem('p3', 'u1'), problem('q3', 'u2', false)];
  const records = [interviewRecord({ slug: 'p1' }), interviewRecord({ id: 'i2', slug: 'p3' })];
  for (const r of [0, 0.5, 0.999]) expect(pickRandomInterview(problems, records, () => r)?.slug).toBe('p2');
});

test('pickRandomInterview falls back to every authored problem once all are done', () => {
  const problems = [problem('p1', 'u1'), problem('p2', 'u1'), problem('q3', 'u2', false)];
  const records = [interviewRecord({ slug: 'p1' }), interviewRecord({ id: 'i2', slug: 'p2' })];
  expect(pickRandomInterview(problems, records, () => 0)?.slug).toBe('p1');
  expect(pickRandomInterview(problems, records, () => 0.99)?.slug).toBe('p2');
});

test('pickRandomInterview gives null with nothing authored', () => {
  expect(pickRandomInterview([problem('q3', 'u2', false)], [], () => 0)).toBeNull();
  expect(pickRandomInterview([], [], () => 0)).toBeNull();
});

test('interviewFrom fills in a missing first code time and complexity flag', () => {
  const base = interviewRecord();
  const rec = interviewFrom({ ...base, facts: { ...base.facts, firstCodeSec: undefined, complexityStated: 'yes' } });
  expect(rec?.facts.firstCodeSec).toBeNull();
  expect(rec?.facts.complexityStated).toBe(false);
  expect(interviewFrom({ ...base, facts: { ...base.facts, firstCodeSec: Number.NaN } })?.facts.firstCodeSec).toBeNull();
  expect(interviewFrom(base)?.facts).toEqual(base.facts);
});
