// Run notes: every failed Run or Submit leaves a short note on what went wrong, with a tag,
// so recurring mistakes show up. A plain note built from the error is saved straight away
// (it works offline). Then the Mac's model is asked for a better one, and if it answers,
// that note replaces the plain one under the same key.

import type { LocalStore } from '../store/db';
import type { KvRecord, RunNote, RunNoteTag, TestResult } from '../domain/types';
import type { RunOutcome } from '../runner/client';
import type { FetchFn } from '../hints/hintClient';

/** The same caps the server applies: code at 8,000 characters, failure text at 1,000. */
const CODE_CAP = 8000;
const FAILURE_CAP = 1000;
/** How much of any one value (an error line, an output) goes into a plain note. */
const VALUE_CAP = 80;

/** How long to wait for the model's note before keeping the plain one. */
export const RUN_NOTE_TIMEOUT_MS = 60_000;

const RUN_NOTE_TAGS: readonly RunNoteTag[] = ['pattern', 'edge-case', 'off-by-one', 'too-slow', 'syntax', 'other'];

const isSuperseded = (outcome: RunOutcome) => !outcome.timedOut && outcome.crashed === 'superseded';

/** The tests that did not pass (empty for a timeout). */
function failingResults(outcome: RunOutcome): TestResult[] {
  return outcome.timedOut ? [] : outcome.results.filter((r) => !r.passed);
}

/** True when this run should leave a note: it timed out, Python crashed, or a test failed.
 *  A run cancelled by a newer one ('superseded') is not a failure. */
export function failedRun(outcome: RunOutcome): boolean {
  if (outcome.timedOut) return true;
  if (outcome.crashed) return !isSuperseded(outcome);
  return failingResults(outcome).length > 0;
}

/** The error behind a failed run: Python's crash message, or the first failing test's error. */
function errorOf(outcome: RunOutcome): string | null {
  if (outcome.timedOut) return null;
  if (outcome.crashed) return outcome.crashed;
  return failingResults(outcome)[0]?.error ?? null;
}

/** First line, without a trailing full stop (the note adds its own), cut to VALUE_CAP. */
function short(text: string): string {
  return text.split('\n')[0].trim().replace(/\.$/, '').slice(0, VALUE_CAP);
}

/** The plain note made from the error alone, before (or instead of) the model's note. */
export function fallbackNote(outcome: RunOutcome): { note: string; tag: RunNoteTag; failing: RunNote['failing'] } {
  if (outcome.timedOut) {
    return { note: 'Ran too long; it may loop forever or be too slow for the input.', tag: 'too-slow', failing: null };
  }
  const first = failingResults(outcome)[0];
  // A crash has no test to point at; otherwise keep the first failing test for later.
  const failing: RunNote['failing'] = outcome.crashed || !first
    ? null
    : { input: first.input, expected: first.expected, actual: first.actual.slice(0, FAILURE_CAP), error: first.error };
  const error = errorOf(outcome);
  if (error) {
    const line = short(error);
    if (/\b(SyntaxError|IndentationError)\b/.test(line)) return { note: `Python couldn't read it: ${line}.`, tag: 'syntax', failing };
    if (/\bIndexError\b/.test(line)) return { note: `${line}: an index went past the end.`, tag: 'off-by-one', failing };
    return { note: `${line}.`, tag: 'other', failing };
  }
  if (!first) return { note: 'The run failed.', tag: 'other', failing };
  return {
    note: `Test ${first.index + 1} returned ${short(first.actual)}, expected ${short(first.expected)}.`,
    tag: 'other',
    failing,
  };
}

/** A signal that aborts after `ms`. Uses AbortSignal.timeout where the browser has it,
 *  and a plain timer otherwise (older Safari lacks it). */
export function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const controller = new AbortController();
  setTimeout(() => controller.abort(new DOMException('The request timed out.', 'TimeoutError')), ms);
  return controller.signal;
}

/** One request for the model's note, matching the server's /api/run-note body. */
interface Job {
  key: string;
  saved: RunNote;
  body: {
    title: string;
    statement: string;
    code: string;
    previousCode: string | null;
    failingTest: string | null;
    error: string | null;
    failedCount: number;
  };
}

export interface RecordArgs {
  slug: string;
  title: string;
  statement: string;
  code: string;
  /** Code from the last failed run on this problem since the screen opened, or null. */
  previousCode: string | null;
  runKind: 'run' | 'submit';
  outcome: RunOutcome;
}

/** The first failing test as short text for the model: what went in, what was wanted, what came back. */
function failingTestText(result: TestResult | undefined): string | null {
  if (!result) return null;
  return `Input: ${result.input}\nExpected: ${result.expected}\nGot: ${result.actual}`.slice(0, FAILURE_CAP);
}

/**
 * Saves a note for each failed run and asks the model to improve it, one request at a time.
 * While a request is out, only the newest waiting one is kept; older waiting ones keep their
 * plain note. Nothing here ever throws to the caller: offline simply means the plain note stays.
 */
export class RunNoter {
  private inFlight = false;
  private queued: Job | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly store: Pick<LocalStore, 'putKv'>,
    private readonly fetchFn: FetchFn = (url, init) => fetch(url, init),
    private readonly timeoutMs: number = RUN_NOTE_TIMEOUT_MS,
  ) {}

  /** Saves the plain note and queues the model's upgrade. Resolves with the note's key once
   *  the plain note is saved, or null when the run didn't fail (so no note was made). */
  async record(args: RecordArgs): Promise<string | null> {
    const { outcome } = args;
    if (!failedRun(outcome)) return null;
    const key = `runnote:${args.slug}:${crypto.randomUUID()}`;
    const { note, tag, failing } = fallbackNote(outcome);
    const saved: RunNote = {
      slug: args.slug, at: new Date().toISOString(), runKind: args.runKind,
      note, tag, source: 'auto', code: args.code.slice(0, CODE_CAP), failing,
    };
    try {
      await this.store.putKv(key, saved);
    } catch {
      // The note couldn't be stored; there is nothing to upgrade either.
      return key;
    }
    const failures = failingResults(outcome);
    const error = errorOf(outcome) ?? (outcome.timedOut ? 'Timed out: the run went past the time limit.' : null);
    this.enqueue({
      key,
      saved,
      body: {
        title: args.title,
        statement: args.statement,
        code: args.code.slice(0, CODE_CAP),
        previousCode: args.previousCode?.slice(0, CODE_CAP) ?? null,
        failingTest: outcome.timedOut || outcome.crashed ? null : failingTestText(failures[0]),
        error: error?.slice(0, FAILURE_CAP) ?? null,
        failedCount: Math.max(1, failures.length),
      },
    });
    return key;
  }

  /** True while a model request is out or waiting. */
  pending(): boolean {
    return this.inFlight || this.queued !== null;
  }

  /** Calls `listener` whenever pending() may have changed, so a screen can redraw.
   *  Returns a function that stops the calls. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }

  private enqueue(job: Job): void {
    if (this.inFlight) {
      this.queued = job; // replaces any older waiting job, which keeps its plain note
      return;
    }
    void this.send(job);
    this.changed();
  }

  private async send(job: Job): Promise<void> {
    this.inFlight = true;
    try {
      await this.upgrade(job);
    } finally {
      this.inFlight = false;
      const next = this.queued;
      this.queued = null;
      if (next) void this.send(next);
      else this.changed();
    }
  }

  /** Asks the model for its note; on any failure (including no answer within the timeout)
   *  the plain note simply stays. */
  private async upgrade(job: Job): Promise<void> {
    try {
      const response = await this.fetchFn('/api/run-note', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(job.body),
        signal: timeoutSignal(this.timeoutMs),
      });
      if (response.status !== 200) return;
      const reply = (await response.json()) as { note?: unknown; tag?: unknown };
      const note = typeof reply.note === 'string' ? reply.note.trim() : '';
      if (!note) return;
      const tag = RUN_NOTE_TAGS.includes(reply.tag as RunNoteTag) ? (reply.tag as RunNoteTag) : 'other';
      await this.store.putKv(job.key, { ...job.saved, note, tag, source: 'ai' } satisfies RunNote);
    } catch {
      // Offline, a bad reply, or a failed save: keep the plain note.
    }
  }
}

/** Every run note in the kv records (or just one problem's), newest first. */
export function runNotesFrom(kv: KvRecord[], slug?: string): RunNote[] {
  const prefix = slug === undefined ? 'runnote:' : `runnote:${slug}:`;
  return kv
    .filter((r) => r.key.startsWith(prefix))
    .map((r) => r.value as RunNote)
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
