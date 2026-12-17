// Records the user's code while they type. Half a second after the code or the
// example last changed, it asks the runner for a fresh recording. A good one
// replaces the animation; a broken one (a typo half-way through a line, a loop
// that runs too long) keeps the last good animation playing with a quiet note.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { TraceSteps } from '../../domain/scene';
import type { Problem } from '../../domain/types';
import { LIVE_TRACE_TIMEOUT_MS, SUPERSEDED, type TraceOptions, type TraceOutcome } from '../../runner/client';

export interface TraceRunner {
  trace(code: string, problem: Problem, index: number, options?: TraceOptions): Promise<TraceOutcome>;
}

/** How long to wait after the last edit before recording. */
export const LIVE_DELAY_MS = 500;

export const DESIGN_MESSAGE = 'Visualizing class problems is coming later.';
const LAST_VERSION = 'Showing your last version that ran.';
export const TOO_SLOW = 'Your code took longer than 3 seconds here. Run it to see what happens.';

export interface LiveRecording {
  result: TraceSteps;
  code: string;
  /** Changes with every new recording, so the player starts over. */
  id: number;
}

interface Args {
  code: string;
  problem: Problem;
  example: number;
  runner: TraceRunner;
  /** True while the tab is in sight. Nothing records while it is hidden. */
  enabled: boolean;
  /** True while Run or Submit is running. Nothing records then either. */
  busy: boolean;
}

/** Something shown, tagged with the problem and example it belongs to. */
interface Tagged<T> { value: T; for: string }

export function useLiveTrace({ code, problem, example, runner, enabled, busy }: Args) {
  const [last, setLast] = useState<Tagged<LiveRecording> | null>(null);
  const [note, setNote] = useState<Tagged<string> | null>(null);
  // The id of the request being waited on, or null.
  const [waiting, setWaiting] = useState<number | null>(null);
  // Counts requests, so a slow older reply can't replace a newer one.
  const latest = useRef(0);
  // What the newest request was for, so the same code and example aren't recorded twice.
  const asked = useRef<string | null>(null);
  // The code and example the last time the effect ran, to tell an edit apart from
  // the tab showing again or Run finishing.
  const seen = useRef<string | null>(null);
  // A copy of `last` the reply handler can read without waiting for a redraw.
  const lastRef = useRef<Tagged<LiveRecording> | null>(null);

  // A recording belongs to one problem and one example; picking another hides it.
  const exampleKey = `${problem.slug}\n${example}`;
  const key = `${exampleKey}\n${code}`;

  useEffect(() => {
    const edited = seen.current !== null && seen.current !== key;
    seen.current = key;
    if (problem.kind === 'design' || !enabled || busy || asked.current === key) return;

    // Keeps the last good recording on screen and explains why the new one isn't there.
    const showFailure = (error: string | null) => {
      const hasLast = lastRef.current?.for === exampleKey;
      const text = hasLast
        ? (error ? `${LAST_VERSION} ${error}` : LAST_VERSION)
        : (error ?? 'Nothing ran, so there is nothing to show.');
      setNote({ value: text, for: exampleKey });
    };

    const finish = (id: number, outcome: TraceOutcome | { thrown: unknown }) => {
      if (id !== latest.current) return; // a newer request has been made since
      setWaiting(null);
      if ('thrown' in outcome) return showFailure(String(outcome.thrown));
      if (outcome.timedOut) return setNote({ value: TOO_SLOW, for: exampleKey });
      const result = outcome.result;
      // Dropped for a newer request or a Run: forget it, so the same code can record later.
      if (result === SUPERSEDED) { asked.current = null; return; }
      if ('unsupported' in result) return setNote({ value: DESIGN_MESSAGE, for: exampleKey });
      if ('steps' in result && result.steps.length > 0) {
        const next = { value: { result, code, id }, for: exampleKey };
        lastRef.current = next;
        setLast(next);
        setNote(null);
        return;
      }
      showFailure('error' in result && result.error ? result.error : null);
    };

    const start = () => {
      const id = ++latest.current;
      asked.current = key;
      setWaiting(id);
      // Not awaited: if this request never answers, the next edit can still record.
      runner.trace(code, problem, example, { live: true, timeoutMs: LIVE_TRACE_TIMEOUT_MS })
        .then((outcome) => finish(id, outcome), (thrown: unknown) => finish(id, { thrown }));
    };

    // An edit waits for a pause in typing; showing the tab or Run finishing records straight away.
    const timer = setTimeout(start, edited ? LIVE_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [key, enabled, busy, runner, problem]);

  return {
    last: last?.for === exampleKey ? last.value : null,
    note: note?.for === exampleKey ? note.value : null,
    recording: waiting !== null,
  };
}
