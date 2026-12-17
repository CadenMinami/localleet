import { Runner, RUN_TIMEOUT_MS, type WorkerLike } from './client';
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

test('when a run and a trace share a worker and time out, both settle and only one fresh worker starts', async () => {
  vi.useFakeTimers();
  const workers: FakeWorker[] = [];
  const runner = new Runner(() => { const w = new FakeWorker(workers.length > 0); workers.push(w); return w; }, {});
  await runner.warmUp();
  const run = runner.runTests('while True: pass', problem, 'all');
  await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS / 2);
  const trace = runner.trace('ok', problem, 0);
  await vi.advanceTimersByTimeAsync(RUN_TIMEOUT_MS / 2);
  // The run's timeout kills the shared worker, so the trace posted to it can't be answered either.
  await expect(run).resolves.toEqual({ timedOut: true });
  await expect(trace).resolves.toEqual({ timedOut: true });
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
