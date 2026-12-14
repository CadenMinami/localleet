// The page's side of running code: sends a run to the Python worker and waits.
// If a run takes longer than the time limit, the worker is thrown away and a fresh
// one started, so the next run works. The limit only starts once Python has loaded.

import type { Problem, TestResult } from '../domain/types';

export const RUN_TIMEOUT_MS = 10_000;

export interface WorkerLike {
  onmessage: ((e: MessageEvent) => void) | null;
  postMessage(msg: unknown): void;
  terminate(): void;
}

/** `crashed` is set when Python itself died (not the user's code failing a test). */
export type RunOutcome = { timedOut: false; results: TestResult[]; crashed?: string } | { timedOut: true };

export class Runner {
  private worker: WorkerLike | null = null;
  private ready: Promise<void> = Promise.resolve();
  private nextId = 1;
  private readonly waiting = new Map<number, (results: TestResult[], error?: string) => void>();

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
        else if (data.type === 'result') {
          this.waiting.get(data.id)?.(data.results, data.error);
          this.waiting.delete(data.id);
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
    await this.warmUp();
    const worker = this.worker!;
    const id = this.nextId++;
    return new Promise<RunOutcome>((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        worker.terminate();
        this.start(); // get a fresh Python loading straight away
        resolve({ timedOut: true });
      }, RUN_TIMEOUT_MS);
      this.waiting.set(id, (results, error) => {
        clearTimeout(timer);
        if (error) {
          // Python can't be trusted after this (e.g. its stack overflowed): replace it.
          worker.terminate();
          this.start();
          resolve({ timedOut: false, results: [], crashed: error });
          return;
        }
        resolve({ timedOut: false, results });
      });
      worker.postMessage({ type: 'run', id, code, problem, which });
    });
  }
}

export function createBrowserRunner(judge: Record<string, string>): Runner {
  return new Runner(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), judge);
}
