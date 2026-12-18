// The app's long-lived pieces (problem bundle, local store, sync, Python runner),
// handed to every screen through one context so tests can swap in fakes.

import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { Bundle, Problem, Scorecard } from '../domain/types';
import type { LocalStore } from '../store/db';
import type { SyncClient } from '../store/syncClient';
import type { RunOutcome, TraceOutcome } from '../runner/client';
import type { RunNoter } from '../notes/runNotes';
import type { GradeRequest, TurnRequest } from '../interview/interviewClient';

export interface RunnerLike {
  warmUp(): Promise<void>;
  runTests(code: string, problem: Problem, which: 'examples' | 'all'): Promise<RunOutcome>;
  trace(code: string, problem: Problem, index: number): Promise<TraceOutcome>;
}

/** Everything a mock interview needs from the Mac and the browser, so tests can use fakes. */
export interface InterviewDeps {
  status(): Promise<{ speech: boolean; model: string } | 'unreachable'>;
  transcribe(audio: Float32Array): Promise<string | 'unavailable' | 'unreachable'>;
  turn(req: TurnRequest): Promise<string | 'unreachable'>;
  grade(req: GradeRequest): Promise<Scorecard | 'unreachable' | 'unreadable'>;
  startCapture(onSegment: (audio: Float32Array, durationSec: number) => void, isMuted: () => boolean): Promise<{ stop(): void }>;
  /** The interviewer's voice. `speaking` is true while a line is being said. */
  speaker: { readonly speaking: boolean; say(text: string, enabled: boolean): Promise<void>; cancel(): void };
}

export interface AppServices {
  bundle: Bundle;
  store: LocalStore;
  sync: SyncClient | null;
  runner: RunnerLike;
  /** Writes a note on each failed run. One per app, so every problem shares its queue.
   *  Left out (in tests that don't need it), failed runs make no note. */
  runNoter?: RunNoter;
  today: () => string;
  /** Mock interviews. Left out (in tests that don't need it), the interview screen says it needs the Mac. */
  interview?: InterviewDeps;
}

export const Services = createContext<AppServices | null>(null);

export function useServices(): AppServices {
  const services = useContext(Services);
  if (!services) throw new Error('Services missing: wrap the app in <Services.Provider>');
  return services;
}

/** Today's date on this device's own calendar, as YYYY-MM-DD. */
export function localToday(now = new Date()): string {
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
