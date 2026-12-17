// The page's side of running code: sends a run to the Python worker and waits.
// If a run takes longer than the time limit, the worker is thrown away and a fresh
// one started, so the next run works. The limit only starts once Python has loaded.
// Requests go to the worker one at a time, so a timeout never takes another request down with it.

import type { Problem, TestResult } from '../domain/types';
import type { TraceResult } from '../domain/trace';

export const RUN_TIMEOUT_MS = 10_000;
/** Live recordings (made while the user types) give up sooner than a run. */
export const LIVE_TRACE_TIMEOUT_MS = 3000;
/** What a live recording resolves to when a newer request made it pointless before it was sent. */
export const SUPERSEDED: TraceResult = { error: 'superseded' };

export interface TraceOptions {
  timeoutMs?: number;
  /** A live recording may be dropped while it waits its turn. */
  live?: boolean;
}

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

/** Marks a request that was dropped before it was sent. */
const DROPPED = Symbol('dropped');

/** A live recording waiting its turn; `drop` settles it as superseded. */
interface WaitingLive {
  dropped: boolean;
  drop(): void;
}

export class Runner {
  private worker: WorkerLike | null = null;
  private ready: Promise<void> = Promise.resolve();
  private nextId = 1;
  /** Requests sent to the current worker. null settles one as timed out. */
  private readonly waiting = new Map<number, (reply: Reply | null) => void>();
  /** Settles once every request handed out so far is done; the next one waits on it. */
  private queue: Promise<void> = Promise.resolve();
  /** Live recordings queued behind another request and not yet sent. */
  private waitingLive: WaitingLive[] = [];
  /** How many requests are sent or waiting. When it is 0, a new request goes straight out. */
  private inLine = 0;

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
    // A run matters more than any recording still waiting to start, so those are dropped.
    this.dropWaitingLive();
    const reply = await this.request({ type: 'run', code, problem, which });
    // A run is never live, so it is never dropped; the DROPPED check only keeps the types honest.
    if (reply === DROPPED || !reply) return { timedOut: true };
    // Python can't be trusted after this (e.g. its stack overflowed): it has been replaced.
    if (reply.error) return { timedOut: false, results: [], crashed: reply.error };
    return { timedOut: false, results: reply.results ?? [] };
  }

  /**
   * Record the code running on example `index`. By default it has the same time limit as a run.
   * A `live` recording that is still waiting when a newer live recording or a run arrives is
   * dropped and resolves to SUPERSEDED.
   */
  async trace(code: string, problem: Problem, index: number, options: TraceOptions = {}): Promise<TraceOutcome> {
    const { timeoutMs = RUN_TIMEOUT_MS, live = false } = options;
    // Only the newest live recording is worth making.
    if (live) this.dropWaitingLive();
    const reply = await this.request({ type: 'trace', code, problem, index }, timeoutMs, live);
    if (reply === DROPPED) return { timedOut: false, result: SUPERSEDED };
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

  /** Settle every live recording that has not been sent yet as superseded. */
  private dropWaitingLive(): void {
    const dropped = this.waitingLive;
    this.waitingLive = [];
    for (const entry of dropped) entry.drop();
  }

  /**
   * Wait for every earlier request to finish, then send this one. Resolves with the reply,
   * null on timeout, or DROPPED if it was a live recording dropped before its turn came.
   */
  private request(msg: Record<string, unknown>, timeoutMs = RUN_TIMEOUT_MS, live = false): Promise<Reply | null | typeof DROPPED> {
    return new Promise((resolve, reject) => {
      const entry: WaitingLive = {
        dropped: false,
        drop: () => { entry.dropped = true; resolve(DROPPED); },
      };
      // Only a recording stuck behind another request can be dropped; with nothing ahead it starts now.
      if (live && this.inLine > 0) this.waitingLive.push(entry);
      this.inLine++;
      const turn = this.queue.then(async () => {
        // Its turn has come, so it can no longer be dropped.
        this.waitingLive = this.waitingLive.filter((other) => other !== entry);
        try {
          if (!entry.dropped) resolve(await this.send(msg, timeoutMs));
        } catch (error) {
          reject(error);
        } finally {
          this.inLine--;
        }
      });
      this.queue = turn;
    });
  }

  /** Send one message and wait for its reply, or null on timeout. A timeout or a Python crash replaces the worker. */
  private async send(msg: Record<string, unknown>, timeoutMs: number): Promise<Reply | null> {
    await this.warmUp();
    const worker = this.worker!;
    const id = this.nextId++;
    return new Promise<Reply | null>((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        resolve(null);
        this.replace(worker);
      }, timeoutMs);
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
