// The session engine: every rule for when the mock interviewer speaks, plus
// the measured facts about the session. It has no UI. The screen feeds it
// events (speech heard, code edited, a tick every second) and reads its state.

import type { InterviewFacts, InterviewLine } from '../domain/types';

export type Phase = 'live' | 'wrapup' | 'finished';

export interface EngineDeps {
  /** Speaks a line out loud. */
  say(text: string): void;
  /** Asks the model for a turn: an answer to a question, or an edge-case question. */
  askTurn(mode: 'answer' | 'edge_case', question?: string): Promise<string | 'unreachable'>;
  /** The current time in milliseconds. */
  now(): number;
}

// The interviewer's fixed lines, word for word.
const NUDGE = "Talk me through what you're thinking.";
const FIVE_MINUTES_LEFT = 'About five minutes left.';
const TIME_UP = "We're out of time, so let's wrap up.";
const ASK_COMPLEXITY = "What's the time and space complexity of your solution?";
const EDGE_FALLBACK = 'What happens with an empty input?';
const ASK_TESTS = 'How would you test this?';
const THANKS = "Thanks, that's everything I wanted to ask.";

const NUDGE_AFTER_MS = 90_000;
const MAX_NUDGES = 3;
const WARNING_SEC = 300;
const FOLLOW_UP_QUIET_MS = 5_000;

const QUESTION_START = /^(can|could|should|is|are|does|do|will|would|may|am i|what|how|why|which|when)\b/i;
const COMPLEXITY = /\b(o\s*(of|\()\s*\w|big\s*o|complexity|linear time|constant space|log(arithmic)? time|quadratic)/i;

/** True when the text reads as a question to the interviewer. */
export function isQuestion(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (t.endsWith('?')) return true;
  return QUESTION_START.test(t) && t.split(/\s+/).length <= 25;
}

/** True when the text talks about time or space complexity. */
export function statesComplexity(text: string): boolean {
  return COMPLEXITY.test(text);
}

/** One wrap-up question. The edge case starts with no text until the model gives one. */
interface FollowUp {
  kind: 'fixed' | 'edge_case';
  text: string | null;
}

/** A `you` line plus the exact time it was heard, for measuring gaps. */
interface HeardEntry {
  ms: number;
  live: boolean;
  text: string;
}

export class InterviewEngine {
  private readonly deps: EngineDeps;
  private readonly totalSec: number;
  private readonly starter: string;
  private readonly startMs: number;
  private readonly listeners = new Set<() => void>();

  private _phase: Phase = 'live';
  private lines: InterviewLine[] = [];
  private heardLog: HeardEntry[] = [];

  // Live-phase bookkeeping.
  private answerPending = false;
  private lastActivityMs: number; // later of start, last heard, last edit, last nudge
  private nudges = 0;
  private warned = false;
  private liveEndMs: number | null = null;

  // Wrap-up bookkeeping.
  private followUps: FollowUp[] = [];
  private current: number | null = null;
  private askedCurrent = false; // has the current follow-up been said yet?
  private heardSinceAsked = false;
  private lastHeardMs = 0;
  private finishedMs: number | null = null;

  // Facts.
  private firstCodeMs: number | null = null;
  private talkSec = 0;
  private runs = 0;

  constructor(deps: EngineDeps, opts: { minutes: number; starter: string }) {
    this.deps = deps;
    this.totalSec = opts.minutes * 60;
    this.starter = opts.starter.trim();
    this.startMs = deps.now();
    this.lastActivityMs = this.startMs;
  }

  get phase(): Phase { return this._phase; }
  get transcript(): InterviewLine[] { return this.lines; }
  get remainingSec(): number { return Math.max(0, this.totalSec - this.elapsedSec()); }
  get followUp(): number | null { return this.current; }
  /** True while a wrap-up question is chosen but not said yet: the edge case is still loading. */
  get thinking(): boolean { return this._phase === 'wrapup' && this.current !== null && !this.askedCurrent; }

  /** Calls `fn` whenever the state changes. Returns a function that stops it. */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  /** The candidate said (or typed) something. */
  heard(text: string, durationSec: number, typed?: boolean): void {
    const clean = text.trim();
    if (!clean) return;
    const now = this.deps.now();
    const live = this._phase === 'live';
    this.addLine('you', clean, typed);
    this.heardLog.push({ ms: now, live, text: clean });
    // Talk share is about the live interview, so only live speech counts.
    if (!typed && live) this.talkSec += durationSec;

    if (live) {
      this.lastActivityMs = now;
      if (isQuestion(clean) && !this.answerPending) this.askForAnswer(clean);
    } else if (this._phase === 'wrapup' && this.askedCurrent) {
      // Only an answer given after the follow-up was said counts toward moving on.
      this.heardSinceAsked = true;
      this.lastHeardMs = now;
    }
    this.notify();
  }

  /** The code changed. */
  edited(code: string): void {
    const now = this.deps.now();
    if (this._phase === 'live') this.lastActivityMs = now;
    if (this.firstCodeMs === null && code.trim() !== this.starter) {
      this.firstCodeMs = now;
      this.notify();
    }
  }

  /** The candidate ran the code. */
  ran(): void {
    this.runs += 1;
    this.notify();
  }

  /** Called every second by the screen. Handles everything time-based. */
  tick(): void {
    const now = this.deps.now();
    if (this._phase === 'live') {
      const remaining = this.remainingSec;
      if (remaining <= 0) {
        this.speak(TIME_UP);
        this.done();
        return;
      }
      if (!this.warned && remaining <= WARNING_SEC && this.totalSec > WARNING_SEC) {
        this.warned = true;
        this.speak(FIVE_MINUTES_LEFT);
      }
      if (this.nudges < MAX_NUDGES && now - this.lastActivityMs >= NUDGE_AFTER_MS) {
        this.nudges += 1;
        this.lastActivityMs = now;
        this.speak(NUDGE);
      }
      this.notify();
    } else if (this._phase === 'wrapup') {
      if (this.askedCurrent && this.heardSinceAsked && now - this.lastHeardMs >= FOLLOW_UP_QUIET_MS) {
        this.next();
      }
    }
  }

  /** The candidate says they're done coding: start the wrap-up questions. */
  done(): void {
    if (this._phase !== 'live') return;
    this._phase = 'wrapup';
    this.liveEndMs = this.deps.now();
    const stated = this.heardLog.some((h) => statesComplexity(h.text));
    if (!stated) this.followUps.push({ kind: 'fixed', text: ASK_COMPLEXITY });
    this.followUps.push({ kind: 'edge_case', text: null });
    this.followUps.push({ kind: 'fixed', text: ASK_TESTS });
    this.goTo(0);
  }

  /** Move on to the next follow-up, answered or not. */
  next(): void {
    if (this._phase !== 'wrapup' || this.current === null) return;
    this.goTo(this.current + 1);
  }

  /** The measured facts about the session so far. */
  facts(): InterviewFacts {
    const now = this.deps.now();
    const endMs = this.finishedMs ?? now;
    const liveEnd = this.liveEndMs ?? now;
    const liveSec = (liveEnd - this.startMs) / 1000;

    // Gaps between `you` lines in live, with the start and end of live as edges.
    const edges = [this.startMs, ...this.heardLog.filter((h) => h.live).map((h) => h.ms), liveEnd];
    let longest = 0;
    for (let i = 1; i < edges.length; i++) longest = Math.max(longest, edges[i] - edges[i - 1]);

    return {
      durationSec: (endMs - this.startMs) / 1000,
      firstCodeSec: this.firstCodeMs === null ? null : (this.firstCodeMs - this.startMs) / 1000,
      longestSilenceSec: longest / 1000,
      talkShare: liveSec > 0 ? Math.min(1, this.talkSec / liveSec) : 0,
      questionsAsked: this.heardLog.filter((h) => h.live && isQuestion(h.text)).length,
      complexityStated: this.heardLog.some((h) => statesComplexity(h.text)),
      ranCode: this.runs,
    };
  }

  // ---- internals ----

  private elapsedSec(): number {
    return (this.deps.now() - this.startMs) / 1000;
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  private addLine(who: InterviewLine['who'], text: string, typed?: boolean): void {
    const at = Math.round(this.elapsedSec() * 10) / 10;
    const line: InterviewLine = { at, who, text };
    if (typed) line.typed = true;
    // A new array each time, so the screen can tell the transcript changed.
    this.lines = [...this.lines, line];
  }

  /** Says a line out loud and logs it as the interviewer's. */
  private speak(text: string): void {
    this.deps.say(text);
    this.addLine('interviewer', text);
  }

  /** Asks the model to answer a question. Only one request is out at a time. */
  private askForAnswer(question: string): void {
    this.answerPending = true;
    this.deps.askTurn('answer', question)
      .catch((): 'unreachable' => 'unreachable')
      .then((reply) => {
        this.answerPending = false;
        // A reply that lands after the live phase ended is dropped.
        if (this._phase === 'live' && reply && reply !== 'unreachable') this.speak(reply);
        this.notify();
      });
  }

  /** Makes follow-up `index` current and asks it, or finishes after the last one. */
  private goTo(index: number): void {
    this.askedCurrent = false;
    this.heardSinceAsked = false;
    if (index >= this.followUps.length) {
      this.current = null;
      this.speak(THANKS);
      this._phase = 'finished';
      this.finishedMs = this.deps.now();
      this.notify();
      return;
    }
    this.current = index;
    const item = this.followUps[index];
    if (item.kind === 'edge_case' && item.text === null) {
      // Fetch the edge case now. It's said once it arrives, unless the
      // candidate has already moved past it.
      this.deps.askTurn('edge_case')
        .catch((): 'unreachable' => 'unreachable')
        .then((reply) => {
          const text = reply.trim();
          item.text = text && text !== 'unreachable' ? text : EDGE_FALLBACK;
          if (this._phase === 'wrapup' && this.current === index && !this.askedCurrent) this.ask(item.text);
        });
    } else if (item.text !== null) {
      this.ask(item.text);
    }
    this.notify();
  }

  private ask(text: string): void {
    this.speak(text);
    this.askedCurrent = true;
    this.heardSinceAsked = false;
    this.notify();
  }
}
