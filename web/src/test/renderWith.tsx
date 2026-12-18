// Renders a screen with real local storage (in memory) and the small test bundle.
import { render } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { Services, type InterviewDeps } from '../app/services';
import { LocalStore } from '../store/db';
import type { Bundle } from '../domain/types';
import { smallBundle } from './factories';

let n = 0;

export function renderWith(ui: ComponentChildren, opts: { bundle?: Bundle; today?: string; store?: LocalStore; interview?: InterviewDeps } = {}) {
  const store = opts.store ?? new LocalStore(`screen-${++n}`);
  const runner = { warmUp: async () => {}, runTests: async () => ({ timedOut: true as const }), trace: async () => ({ timedOut: true as const }) };
  const bundle = opts.bundle ?? smallBundle();
  const { unmount } = render(<Services.Provider value={{ bundle, store, sync: null, runner, interview: opts.interview, today: () => opts.today ?? '2026-12-01' }}>{ui}</Services.Provider>);
  return { store, bundle, unmount };
}
