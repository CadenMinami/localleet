import { Runner, RUN_TIMEOUT_MS, type WorkerLike } from './client';
import type { Problem } from '../domain/types';

const problem = { slug: 'two-sum', tests: [] } as unknown as Problem;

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
