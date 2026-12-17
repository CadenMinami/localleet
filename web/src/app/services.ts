// The app's long-lived pieces (problem bundle, local store, sync, Python runner),
// handed to every screen through one context so tests can swap in fakes.

import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { Bundle, Problem } from '../domain/types';
import type { LocalStore } from '../store/db';
import type { SyncClient } from '../store/syncClient';
import type { RunOutcome, TraceOutcome } from '../runner/client';

export interface RunnerLike {
  warmUp(): Promise<void>;
  runTests(code: string, problem: Problem, which: 'examples' | 'all'): Promise<RunOutcome>;
  trace(code: string, problem: Problem, index: number): Promise<TraceOutcome>;
}

export interface AppServices {
  bundle: Bundle;
  store: LocalStore;
  sync: SyncClient | null;
  runner: RunnerLike;
  today: () => string;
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
