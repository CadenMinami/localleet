import { Runner, RUN_TIMEOUT_MS, LIVE_TRACE_TIMEOUT_MS, SUPERSEDED, type WorkerLike } from './client';
import type { Problem } from '../domain/types';
import type { TraceResult } from '../domain/trace';

const problem = { slug: 'two-sum', tests: [] } as unknown as Problem;
const TRACE: TraceResult = {
  steps: [{ line: 3, event: 'return', frames: [{ name: 'twoSum', depth: 0, locals: {} }], returned: { t: 'none', v: null } }],
  heap: [{}],
};

/** Stands in for the real worker: answers "ready" at once, then answers runs if told to. */
class FakeWorker implements WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null = null;
  terminated = false;
  constructor(private readonly answer: boolean, autoReady = true) {
    if (autoReady) queueMicrotask(() => this.onmessage?.({ data: { type: 'ready' } } as MessageEvent));
  }
  postMessage(msg: { type: string; id?: number }): void {
    if (msg.type === 'run' && this.answer) {
      queueMicrotask(() => this.onmessage?.({ data: { type: 'result', id: msg.id, results: [{ index: 0, passed: true }] } } as MessageEvent));
    }
    if (msg.type === 'trace' && this.answer) {
      queueMicrotask(() => this.onmessage?.({ data: { type: 'traced', id: msg.id, result: TRACE } } as MessageEvent));
    }
  }
  terminate(): void { this.terminated = true; }
}

afterEach(() => vi.useRealTimers());

test('resolves with results from the worker', async () => {
  const runner = new Runner(() => new FakeWorker(true), {});
  await expect(runner.runTests('code', problem, 'all')).resolves.toEqual({ timedOut: false, results: [{ index: 0, passed: true }] });
});

test('a run that never answers resolves timedOut after 10 s and a new worker is created', async () => {
  vi.useFakeTimers();
  const workers: FakeWorker[] = [];
  const runner = new Runner(() => { const w = new FakeWorker(false); workers.push(w); return w; }, {});
  const p = runner.runTests('while True: pass', problem, 'all');
  await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS);
  await expect(p).resolves.toEqual({ timedOut: true });
  expect(RUN_TIMEOUT_MS).toBe(10_000);
  expect(workers[0].terminated).toBe(true);
  expect(workers).toHaveLength(2);
});

test('the run after a timeout works', async () => {
  vi.useFakeTimers();
  let made = 0;
  const runner = new Runner(() => new FakeWorker(made++ > 0), {});
  const first = runner.runTests('while True: pass', problem, 'all');
  await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS);
  await first;
  await expect(runner.runTests('ok', problem, 'all')).resolves.toMatchObject({ timedOut: false });
});

test('the time limit does not start until Python has loaded', async () => {
  vi.useFakeTimers();
  let worker!: FakeWorker;
  const runner = new Runner(() => (worker = new FakeWorker(true, false)), {});
  const p = runner.runTests('code', problem, 'all');
  await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS * 3);
  // Python finishes loading after 30 s; the run then answers normally.
  worker.onmessage?.({ data: { type: 'ready' } } as MessageEvent);
  await expect(p).resolves.toMatchObject({ timedOut: false });
});

test('if Python itself crashes, the run says so and the next run gets a fresh worker', async () => {
  const workers: WorkerLike[] = [];
  const runner = new Runner(() => {
    const w = new FakeWorker(true);
    if (workers.length === 0) {
      // The first worker's Python dies (e.g. too-deep recursion) instead of answering.
      w.postMessage = (msg: { type: string; id?: number }) => {
        if (msg.type === 'run') queueMicrotask(() => w.onmessage?.({ data: { type: 'result', id: msg.id, results: [], error: 'RangeError: Maximum call stack size exceeded' } } as MessageEvent));
      };
    }
    workers.push(w);
    return w;
  }, {});
  const first = await runner.runTests('def f(): f()', problem, 'all');
  expect(first).toMatchObject({ timedOut: false, results: [], crashed: expect.stringMatching(/call stack/) });
  expect((workers[0] as FakeWorker).terminated).toBe(true);
  await expect(runner.runTests('code', problem, 'all')).resolves.toEqual({ timedOut: false, results: [{ index: 0, passed: true }] });
});

test('a trace resolves with the recording from the worker', async () => {
  const sent: unknown[] = [];
  const runner = new Runner(() => {
    const w = new FakeWorker(true);
    const post = w.postMessage.bind(w);
    w.postMessage = (msg: { type: string; id?: number }) => { sent.push(msg); post(msg); };
    return w;
  }, {});
  await expect(runner.trace('code', problem, 1)).resolves.toEqual({ timedOut: false, result: TRACE });
  expect(sent).toContainEqual({ type: 'trace', id: expect.any(Number), code: 'code', problem, index: 1 });
});

test('a trace that never answers times out after 10 s and a new worker is created', async () => {
  vi.useFakeTimers();
  const workers: FakeWorker[] = [];
  const runner = new Runner(() => { const w = new FakeWorker(workers.length > 0); workers.push(w); return w; }, {});
  const p = runner.trace('while True: pass', problem, 0);
  await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS);
  await expect(p).resolves.toEqual({ timedOut: true });
  expect(workers[0].terminated).toBe(true);
  expect(workers).toHaveLength(2);
  await expect(runner.trace('ok', problem, 0)).resolves.toEqual({ timedOut: false, result: TRACE });
});

test('if Python crashes during a trace, the error comes back and the worker is replaced', async () => {
  const workers: FakeWorker[] = [];
  const runner = new Runner(() => {
    const w = new FakeWorker(true);
    if (workers.length === 0) {
      w.postMessage = (msg: { type: string; id?: number }) => {
        if (msg.type === 'trace') queueMicrotask(() => w.onmessage?.({ data: { type: 'traced', id: msg.id, crashed: 'RangeError: Maximum call stack size exceeded' } } as MessageEvent));
      };
    }
    workers.push(w);
    return w;
  }, {});
  await expect(runner.trace('def f(): f()', problem, 0)).resolves.toEqual({ timedOut: false, result: { error: 'RangeError: Maximum call stack size exceeded' } });
  expect(workers[0].terminated).toBe(true);
  expect(workers).toHaveLength(2);
});

test('a trace queued behind a run that times out goes to the fresh worker, and only one fresh worker starts', async () => {
  vi.useFakeTimers();
  const workers: FakeWorker[] = [];
  const runner = new Runner(() => { const w = new FakeWorker(workers.length > 0); workers.push(w); return w; }, {});
  await runner.warmUp();
  const run = runner.runTests('while True: pass', problem, 'all');
  await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS / 2);
  const trace = runner.trace('ok', problem, 0);
  await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS / 2);
  // The run's timeout kills the first worker; the trace was never sent to it, so it runs on the fresh one.
  await expect(run).resolves.toEqual({ timedOut: true });
  await expect(trace).resolves.toEqual({ timedOut: false, result: TRACE });
  await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS * 2);
  expect(workers).toHaveLength(2);
  expect(workers[0].terminated).toBe(true);
  expect(workers[1].terminated).toBe(false);
  await expect(runner.trace('ok', problem, 0)).resolves.toEqual({ timedOut: false, result: TRACE });
});

test('a trace reply with no result becomes an error, never undefined', async () => {
  const runner = new Runner(() => {
    const w = new FakeWorker(true);
    w.postMessage = (msg: { type: string; id?: number }) => {
      if (msg.type === 'trace') queueMicrotask(() => w.onmessage?.({ data: { type: 'traced', id: msg.id } } as MessageEvent));
    };
    return w;
  }, {});
  await expect(runner.trace('code', problem, 0)).resolves.toEqual({ timedOut: false, result: { error: expect.any(String) } });
});

/** A worker the test answers by hand: it records what it was sent and replies only when told. */
class ManualWorker implements WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null = null;
  terminated = false;
  readonly sent: { type: string; id: number; code?: string }[] = [];
  constructor() {
    queueMicrotask(() => this.onmessage?.({ data: { type: 'ready' } } as MessageEvent));
  }
  postMessage(msg: { type: string; id?: number }): void {
    if (msg.type !== 'init') this.sent.push(msg as { type: string; id: number; code?: string });
  }
  terminate(): void { this.terminated = true; }
  /** Answer the request with this position in `sent`. */
  answer(position: number): void {
    const msg = this.sent[position];
    const data = msg.type === 'run'
      ? { type: 'result', id: msg.id, results: [{ index: 0, passed: true }] }
      : { type: 'traced', id: msg.id, result: TRACE };
    this.onmessage?.({ data } as MessageEvent);
  }
}

function manualRunner(): { runner: Runner; workers: ManualWorker[] } {
  const workers: ManualWorker[] = [];
  const runner = new Runner(() => { const w = new ManualWorker(); workers.push(w); return w; }, {});
  return { runner, workers };
}

test('the live time limit is 3 s', () => {
  expect(LIVE_TRACE_TIMEOUT_MS).toBe(3000);
  expect(SUPERSEDED).toEqual({ error: 'superseded' });
});

test('runs one request at a time', async () => {
  const { runner, workers } = manualRunner();
  const trace = runner.trace('a', problem, 0);
  const run = runner.runTests('b', problem, 'all');
  await vi.waitFor(() => expect(workers[0].sent).toHaveLength(1));
  await new Promise((r) => setTimeout(r, 0));
  expect(workers[0].sent).toHaveLength(1);
  expect(workers[0].sent[0].type).toBe('trace');
  workers[0].answer(0);
  await expect(trace).resolves.toEqual({ timedOut: false, result: TRACE });
  await vi.waitFor(() => expect(workers[0].sent).toHaveLength(2));
  expect(workers[0].sent[1].type).toBe('run');
  workers[0].answer(1);
  await expect(run).resolves.toEqual({ timedOut: false, results: [{ index: 0, passed: true }] });
});

test('a live trace that times out does not strand a queued run', async () => {
  vi.useFakeTimers();
  const { runner, workers } = manualRunner();
  const trace = runner.trace('while True: pass', problem, 0, { live: true, timeoutMs: LIVE_TRACE_TIMEOUT_MS });
  const run = runner.runTests('ok', problem, 'all');
  await vi.advanceTimersByTimeAsync(LIVE_TRACE_TIMEOUT_MS);
  await expect(trace).resolves.toEqual({ timedOut: true });
  expect(workers[0].terminated).toBe(true);
  expect(workers).toHaveLength(2);
  expect(workers[0].sent.map((m) => m.type)).toEqual(['trace']);
  await vi.waitFor(() => expect(workers[1].sent).toHaveLength(1));
  expect(workers[1].sent[0]).toMatchObject({ type: 'run', code: 'ok' });
  workers[1].answer(0);
  await expect(run).resolves.toEqual({ timedOut: false, results: [{ index: 0, passed: true }] });
});

test('a newer live trace replaces an older waiting one', async () => {
  const { runner, workers } = manualRunner();
  const run = runner.runTests('run', problem, 'all');
  await vi.waitFor(() => expect(workers[0].sent).toHaveLength(1));
  const a = runner.trace('A', problem, 0, { live: true });
  const b = runner.trace('B', problem, 0, { live: true });
  await expect(a).resolves.toEqual({ timedOut: false, result: SUPERSEDED });
  workers[0].answer(0);
  await run;
  await vi.waitFor(() => expect(workers[0].sent).toHaveLength(2));
  expect(workers[0].sent[1]).toMatchObject({ type: 'trace', code: 'B' });
  workers[0].answer(1);
  await expect(b).resolves.toEqual({ timedOut: false, result: TRACE });
  expect(workers[0].sent).toHaveLength(2);
});

test('a run drops waiting live traces', async () => {
  const { runner, workers } = manualRunner();
  const a = runner.trace('A', problem, 0, { live: true });
  await vi.waitFor(() => expect(workers[0].sent).toHaveLength(1));
  const b = runner.trace('B', problem, 0, { live: true });
  const run = runner.runTests('run', problem, 'all');
  await expect(b).resolves.toEqual({ timedOut: false, result: SUPERSEDED });
  workers[0].answer(0);
  await expect(a).resolves.toEqual({ timedOut: false, result: TRACE });
  await vi.waitFor(() => expect(workers[0].sent).toHaveLength(2));
  expect(workers[0].sent[1]).toMatchObject({ type: 'run', code: 'run' });
  workers[0].answer(1);
  await expect(run).resolves.toMatchObject({ timedOut: false });
});

test('the timeout starts when the request is sent', async () => {
  vi.useFakeTimers();
  const { runner, workers } = manualRunner();
  const trace = runner.trace('slow', problem, 0);
  const run = runner.runTests('run', problem, 'all');
  await vi.advanceTimersByTimeAsync(9000);
  workers[0].answer(0);
  await expect(trace).resolves.toEqual({ timedOut: false, result: TRACE });
  // 10 s after the run was queued, but only 1 s after it was sent.
  await vi.advanceTimersByTimeAsync(1000);
  expect(workers).toHaveLength(1);
  expect(workers[0].sent[1]).toMatchObject({ type: 'run' });
  workers[0].answer(1);
  await expect(run).resolves.toEqual({ timedOut: false, results: [{ index: 0, passed: true }] });
});
