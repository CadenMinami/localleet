import { failedRun, fallbackNote, RUN_NOTE_TIMEOUT_MS, RunNoter, runNotesFrom, timeoutSignal } from './runNotes';
import type { RunOutcome } from '../runner/client';
import type { KvRecord, RunNote, TestResult } from '../domain/types';

function result(overrides: Partial<TestResult> = {}): TestResult {
  return { index: 0, passed: true, input: 'nums=[1,2]', expected: '[0, 1]', actual: '[0, 1]', stdout: '', error: null, ...overrides };
}

const pass: RunOutcome = { timedOut: false, results: [result(), result({ index: 1 })] };
const wrong: RunOutcome = {
  timedOut: false,
  results: [result(), result({ index: 1, passed: false, actual: '[1, 0]' }), result({ index: 2, passed: false })],
};
const timeout: RunOutcome = { timedOut: true };
const superseded: RunOutcome = { timedOut: false, results: [], crashed: 'superseded' };

// ---- failedRun ----

test('superseded makes no note', () => {
  expect(failedRun(superseded)).toBe(false);
});

test('all passed is not a failed run', () => {
  expect(failedRun(pass)).toBe(false);
});

test('a timeout, a real crash, or any failing test is a failed run', () => {
  expect(failedRun(timeout)).toBe(true);
  expect(failedRun({ timedOut: false, results: [], crashed: 'RecursionError: maximum recursion depth exceeded' })).toBe(true);
  expect(failedRun(wrong)).toBe(true);
});

// ---- fallbackNote ----

test('timeout note is too-slow', () => {
  expect(fallbackNote(timeout)).toEqual({
    note: 'Ran too long; it may loop forever or be too slow for the input.',
    tag: 'too-slow',
    failing: null,
  });
});

test('a syntax or indentation error is tagged syntax', () => {
  const syntax: RunOutcome = {
    timedOut: false,
    results: [result({ passed: false, actual: '', error: 'SyntaxError: invalid syntax (line 3)\nmore' })],
  };
  expect(fallbackNote(syntax)).toMatchObject({ note: "Python couldn't read it: SyntaxError: invalid syntax (line 3).", tag: 'syntax' });
  const crashed: RunOutcome = { timedOut: false, results: [], crashed: 'IndentationError: unexpected indent' };
  expect(fallbackNote(crashed)).toEqual({
    note: "Python couldn't read it: IndentationError: unexpected indent.",
    tag: 'syntax',
    failing: null,
  });
});

test('an IndexError is tagged off-by-one', () => {
  const outcome: RunOutcome = {
    timedOut: false,
    results: [result({ passed: false, actual: '', error: 'IndexError: list index out of range (line 4)' })],
  };
  const { note, tag, failing } = fallbackNote(outcome);
  expect(note).toBe('IndexError: list index out of range (line 4): an index went past the end.');
  expect(tag).toBe('off-by-one');
  expect(failing).toEqual({ input: 'nums=[1,2]', expected: '[0, 1]', actual: '', error: 'IndexError: list index out of range (line 4)' });
});

test('any other error is tagged other', () => {
  const outcome: RunOutcome = { timedOut: false, results: [], crashed: 'RecursionError: maximum recursion depth exceeded' };
  expect(fallbackNote(outcome)).toMatchObject({ note: 'RecursionError: maximum recursion depth exceeded.', tag: 'other' });
});

test('a wrong answer names the first failing test', () => {
  expect(fallbackNote(wrong)).toEqual({
    note: 'Test 2 returned [1, 0], expected [0, 1].',
    tag: 'other',
    failing: { input: 'nums=[1,2]', expected: '[0, 1]', actual: '[1, 0]', error: null },
  });
});

test('each value in the note is cut to 80 characters', () => {
  const long = 'x'.repeat(200);
  const outcome: RunOutcome = { timedOut: false, results: [result({ passed: false, actual: long, expected: long })] };
  expect(fallbackNote(outcome).note).toBe(`Test 1 returned ${'x'.repeat(80)}, expected ${'x'.repeat(80)}.`);
  const crash: RunOutcome = { timedOut: false, results: [], crashed: `ValueError: ${long}` };
  expect(fallbackNote(crash).note).toBe(`${`ValueError: ${long}`.slice(0, 80)}.`);
});

// ---- RunNoter ----

/** An in-memory stand-in for the store that remembers every write. */
function fakeStore() {
  const writes: { key: string; value: RunNote }[] = [];
  return {
    writes,
    latest: (key: string) => [...writes].reverse().find((w) => w.key === key)?.value,
    putKv: async (key: string, value: unknown) => { writes.push({ key, value: value as RunNote }); },
  };
}

const args = (overrides: Partial<Parameters<RunNoter['record']>[0]> = {}): Parameters<RunNoter['record']>[0] => ({
  slug: 'two-sum', title: 'Two Sum', statement: 'Find two numbers.', code: 'def f(): pass',
  previousCode: null, runKind: 'run', outcome: wrong, ...overrides,
});

const ok = (note: string, tag: string) => new Response(JSON.stringify({ note, tag }), { status: 200 });

/** A fetch whose replies the test hands out one at a time. */
function controlledFetch() {
  const calls: { body: Record<string, unknown>; reply: (r: Response) => void; fail: () => void }[] = [];
  const fetchFn = (_url: string, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
    calls.push({ body: JSON.parse(String(init?.body)), reply: resolve, fail: () => reject(new TypeError('offline')) });
  });
  return { calls, fetchFn };
}

test('the fallback is saved at once under runnote:<slug>:<id>', async () => {
  const store = fakeStore();
  const { fetchFn } = controlledFetch();
  const key = await new RunNoter(store, fetchFn).record(args({ runKind: 'submit' }));
  expect(key).toMatch(/^runnote:two-sum:[0-9a-f-]{36}$/);
  expect(store.latest(key!)).toMatchObject({
    slug: 'two-sum', runKind: 'submit', source: 'auto', tag: 'other',
    note: 'Test 2 returned [1, 0], expected [0, 1].', code: 'def f(): pass',
  });
});

test('ai reply overwrites same key with source ai', async () => {
  const store = fakeStore();
  const noter = new RunNoter(store, async () => ok('You returned the indices in the wrong order.', 'pattern'));
  const key = (await noter.record(args()))!;
  await vi.waitFor(() => expect(noter.pending()).toBe(false));
  const saved = store.latest(key)!;
  expect(saved).toMatchObject({ source: 'ai', note: 'You returned the indices in the wrong order.', tag: 'pattern' });
  expect(saved.at).toBe(store.writes[0].value.at);
});

test('the request carries the failing test, count and capped inputs', async () => {
  const store = fakeStore();
  const { calls, fetchFn } = controlledFetch();
  const noter = new RunNoter(store, fetchFn);
  await noter.record(args({ code: 'c'.repeat(9000), previousCode: 'p'.repeat(9000) }));
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  const body = calls[0].body;
  expect(body).toMatchObject({ title: 'Two Sum', statement: 'Find two numbers.', failedCount: 2, error: null });
  expect(body.code).toHaveLength(8000);
  expect(body.previousCode).toHaveLength(8000);
  expect(body.failingTest).toContain('nums=[1,2]');
  expect(body.failingTest).toContain('[1, 0]');
  calls[0].reply(ok('n', 'other'));
});

test('a long error and failing test are cut to 1,000 characters before sending', async () => {
  const { calls, fetchFn } = controlledFetch();
  const big = 'e'.repeat(5000);
  const outcome: RunOutcome = { timedOut: false, results: [result({ passed: false, actual: big, error: `ValueError: ${big}` })] };
  await new RunNoter(fakeStore(), fetchFn).record(args({ outcome }));
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  expect(String(calls[0].body.error)).toHaveLength(1000);
  expect(String(calls[0].body.failingTest).length).toBeLessThanOrEqual(1000);
});

test('a timeout or crash counts as one failure', async () => {
  const { calls, fetchFn } = controlledFetch();
  await new RunNoter(fakeStore(), fetchFn).record(args({ outcome: timeout }));
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  expect(calls[0].body).toMatchObject({ failedCount: 1, failingTest: null });
});

test('offline keeps fallback and resolves', async () => {
  const store = fakeStore();
  const noter = new RunNoter(store, async () => { throw new TypeError('offline'); });
  const key = (await noter.record(args()))!;
  await vi.waitFor(() => expect(noter.pending()).toBe(false));
  expect(store.writes).toHaveLength(1);
  expect(store.latest(key)?.source).toBe('auto');
});

test('a 503 or an empty note keeps the fallback', async () => {
  for (const reply of [
    new Response(JSON.stringify({ error: 'hint_model_unreachable' }), { status: 503 }),
    ok('   ', 'pattern'),
    new Response('not json', { status: 200 }),
  ]) {
    const store = fakeStore();
    const noter = new RunNoter(store, async () => reply);
    await noter.record(args());
    await vi.waitFor(() => expect(noter.pending()).toBe(false));
    expect(store.writes).toHaveLength(1);
  }
});

test('an unknown tag from the server becomes other', async () => {
  const store = fakeStore();
  const noter = new RunNoter(store, async () => ok('Something.', 'weird'));
  const key = (await noter.record(args()))!;
  await vi.waitFor(() => expect(noter.pending()).toBe(false));
  expect(store.latest(key)).toMatchObject({ source: 'ai', tag: 'other' });
});

test('newest queued job replaces older queued job', async () => {
  const store = fakeStore();
  const { calls, fetchFn } = controlledFetch();
  const noter = new RunNoter(store, fetchFn);
  const first = (await noter.record(args({ code: 'first' })))!;
  const second = (await noter.record(args({ code: 'second' })))!;
  const third = (await noter.record(args({ code: 'third' })))!;
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  expect(noter.pending()).toBe(true);
  calls[0].reply(ok('first note', 'pattern'));
  await vi.waitFor(() => expect(calls).toHaveLength(2));
  expect(calls.map((c) => c.body.code)).toEqual(['first', 'third']);
  calls[1].reply(ok('third note', 'edge-case'));
  await vi.waitFor(() => expect(noter.pending()).toBe(false));
  expect(calls).toHaveLength(2);
  expect(store.latest(first)?.source).toBe('ai');
  expect(store.latest(second)?.source).toBe('auto');
  expect(store.latest(third)).toMatchObject({ source: 'ai', note: 'third note' });
});

test('a passing or superseded run records nothing', async () => {
  const store = fakeStore();
  const { calls, fetchFn } = controlledFetch();
  const noter = new RunNoter(store, fetchFn);
  expect(await noter.record(args({ outcome: superseded }))).toBeNull();
  expect(await noter.record(args({ outcome: pass }))).toBeNull();
  expect(store.writes).toHaveLength(0);
  expect(calls).toHaveLength(0);
  expect(noter.pending()).toBe(false);
});

// ---- runNotesFrom ----

function noteRecord(slug: string, at: string): KvRecord {
  const value: RunNote = { slug, at, runKind: 'run', note: 'n', tag: 'other', source: 'auto', code: '', failing: null };
  return { key: `runnote:${slug}:${at}`, value, updatedAt: at };
}

test('runNotesFrom keeps run notes only, newest first, optionally for one problem', () => {
  const kv: KvRecord[] = [
    noteRecord('two-sum', '2026-12-01T00:00:00.000Z'),
    { key: 'notes:two-sum', value: 'my notes', updatedAt: '2026-12-05T00:00:00.000Z' },
    noteRecord('valid-anagram', '2026-12-03T00:00:00.000Z'),
    noteRecord('two-sum', '2026-12-02T00:00:00.000Z'),
    noteRecord('two-sum-ii', '2026-12-04T00:00:00.000Z'),
  ];
  expect(runNotesFrom(kv).map((n) => n.at)).toEqual([
    '2026-12-04T00:00:00.000Z', '2026-12-03T00:00:00.000Z', '2026-12-02T00:00:00.000Z', '2026-12-01T00:00:00.000Z',
  ]);
  expect(runNotesFrom(kv, 'two-sum').map((n) => [n.slug, n.at])).toEqual([
    ['two-sum', '2026-12-02T00:00:00.000Z'], ['two-sum', '2026-12-01T00:00:00.000Z'],
  ]);
});

test('listeners hear when a note starts and finishes being written', async () => {
  const { calls, fetchFn } = controlledFetch();
  const noter = new RunNoter(fakeStore(), fetchFn);
  const seen: boolean[] = [];
  const stop = noter.subscribe(() => seen.push(noter.pending()));
  await noter.record(args());
  expect(seen).toEqual([true]);
  calls[0].reply(ok('Wrong order.', 'pattern'));
  await vi.waitFor(() => expect(seen).toEqual([true, false]));
  stop();
  await noter.record(args());
  expect(seen).toEqual([true, false]);
});

// ---- timeouts and caps ----

/** A fetch that never answers, but gives up (like real fetch) when its signal aborts. */
function hangingFetch() {
  const signals: (AbortSignal | undefined)[] = [];
  const fetchFn = (_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    const signal = init?.signal ?? undefined;
    signals.push(signal);
    signal?.addEventListener('abort', () => reject(signal.reason));
  });
  return { signals, fetchFn };
}

test('a model request that never answers times out, keeps the fallback and frees the queue', async () => {
  const store = fakeStore();
  const { signals, fetchFn } = hangingFetch();
  const noter = new RunNoter(store, fetchFn, 20);
  const first = (await noter.record(args({ code: 'first' })))!;
  await noter.record(args({ code: 'second' }));
  await vi.waitFor(() => expect(signals).toHaveLength(2), { timeout: 1000 });
  await vi.waitFor(() => expect(noter.pending()).toBe(false), { timeout: 1000 });
  expect(store.latest(first)?.source).toBe('auto');
});

test('the model request waits 60 seconds by default', async () => {
  vi.useFakeTimers();
  try {
    const original = AbortSignal.timeout;
    // Pretend this browser lacks AbortSignal.timeout, so the timer fallback (which fake timers drive) is used.
    Object.defineProperty(AbortSignal, 'timeout', { value: undefined, configurable: true });
    try {
      const signal = timeoutSignal(60_000);
      vi.advanceTimersByTime(59_999);
      expect(signal.aborted).toBe(false);
      vi.advanceTimersByTime(1);
      expect(signal.aborted).toBe(true);
    } finally {
      Object.defineProperty(AbortSignal, 'timeout', { value: original, configurable: true });
    }
    const { signals, fetchFn } = hangingFetch();
    await new RunNoter(fakeStore(), fetchFn).record(args());
    expect(signals[0]).toBeInstanceOf(AbortSignal);
    expect(RUN_NOTE_TIMEOUT_MS).toBe(60_000);
  } finally {
    vi.useRealTimers();
  }
});

test('the code saved with a note is capped at 8,000 characters', async () => {
  const store = fakeStore();
  const key = (await new RunNoter(store, hangingFetch().fetchFn, 5).record(args({ code: 'c'.repeat(9000) })))!;
  expect(store.latest(key)?.code).toHaveLength(8000);
});
