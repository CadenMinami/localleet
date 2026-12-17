// The page's side of running code: sends a run to the Python worker and waits.
// If a run takes longer than the time limit, the worker is thrown away and a fresh
// one started, so the next run works. The limit only starts once Python has loaded.

import type { Problem, TestResult } from '../domain/types';
import type { TraceResult } from '../domain/trace';

export const RUN_TIMEOUT_MS = 10_000;

export interface WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null;
  postMessage(msg: unknown): void;
  terminate(): void;
}

/** `crashed` is set when Python itself died (not the user's code failing a test). */
export type RunOutcome = { timedOut: false; results: TestResult[]; crashed?: string } | { timedOut: true };

/** A crash while tracing comes back as `{error}` in the result. */
export type TraceOutcome = { timedOut: false; result: TraceResult } | { timedOut: true };

/** A worker reply to one request ('result' for runs, 'traced' for traces), matched up by id. */
interface Reply {
  id: number;
  results?: TestResult[];
  result?: TraceResult;
  error?: string;
  crashed?: string;
}

export class Runner {
  private worker: WorkerLike | null = null;
  private ready: Promise<void> = Promise.resolve();
  private nextId = 1;
  /** Requests sent to the current worker. null settles one as timed out. */
  private readonly waiting = new Map<number, (reply: Reply | null) => void>();

  constructor(
    private readonly createWorker: () => WorkerLike,
    private readonly judge: Record<string, string>,
    private readonly indexURL = '/pyodide/',
  ) {}

  private start(): void {
    const worker = this.createWorker();
    this.ready = new Promise<void>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent) => {
        const data = e.data;
        if (data.type === 'ready') resolve();
        else if (data.type === 'failed') reject(new Error(data.error));
        else if (data.type === 'result' || data.type === 'traced') {
          const settle = this.waiting.get(data.id);
          this.waiting.delete(data.id);
          settle?.(data);
        }
      };
    });
    worker.postMessage({ type: 'init', judge: this.judge, indexURL: this.indexURL });
    this.worker = worker;
  }

  /** Load Python ahead of the first run. Safe to call many times. */
  warmUp(): Promise<void> {
    if (!this.worker) this.start();
    return this.ready;
  }

  async runTests(code: string, problem: Problem, which: 'examples' | 'all'): Promise<RunOutcome> {
    const reply = await this.request({ type: 'run', code, problem, which });
    if (!reply) return { timedOut: true };
    // Python can't be trusted after this (e.g. its stack overflowed): it has been replaced.
    if (reply.error) return { timedOut: false, results: [], crashed: reply.error };
    return { timedOut: false, results: reply.results ?? [] };
  }

  /** Record the code running on example `index`, with the same time limit as a run. */
  async trace(code: string, problem: Problem, index: number): Promise<TraceOutcome> {
    const reply = await this.request({ type: 'trace', code, problem, index });
    if (!reply) return { timedOut: true };
    if (reply.crashed) return { timedOut: false, result: { error: reply.crashed } };
    return { timedOut: false, result: reply.result ?? { error: 'The trace came back empty' } };
  }

  /**
   * Throw this worker away and start loading a fresh one. Every other request still
   * waiting on it can never be answered now, so each is settled as timed out.
   */
  private replace(worker: WorkerLike): void {
    if (this.worker !== worker) return; // already replaced
    const stranded = [...this.waiting.values()];
    this.waiting.clear();
    worker.terminate();
    this.start();
    for (const settle of stranded) settle(null);
  }

  /** Send one message and wait for its reply, or null on timeout. A timeout or a Python crash replaces the worker. */
  private async request(msg: Record<string, unknown>): Promise<Reply | null> {
    await this.warmUp();
    const worker = this.worker!;
    const id = this.nextId++;
    return new Promise<Reply | null>((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        resolve(null);
        this.replace(worker);
      }, RUN_TIMEOUT_MS);
      this.waiting.set(id, (reply) => {
        clearTimeout(timer);
        resolve(reply);
        if (reply && (reply.error || reply.crashed)) this.replace(worker);
      });
      worker.postMessage({ ...msg, id });
    });
  }
}

export function createBrowserRunner(judge: Record<string, string>): Runner {
  return new Runner(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), judge);
}
