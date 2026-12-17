// The Visualize tab: pick an example, press "Watch it run", and the code is
// recorded running on it, then played back step by step on the chalkboard.
// It only records when the button is pressed; editing the code changes nothing
// until the next press.
import { useId, useRef, useState } from 'preact/hooks';
import type { TraceSteps } from '../../domain/scene';
import { examplesFor } from '../../domain/examples';
import type { Problem } from '../../domain/types';
import type { TraceOutcome } from '../../runner/client';
import { Player } from './Player';

export interface TraceRunner {
  trace(code: string, problem: Problem, index: number): Promise<TraceOutcome>;
}

interface Props {
  problem: Problem;
  /** The code as it is in the editor right now. */
  code: string;
  runner: TraceRunner;
  /** False while the tab is out of sight; playback pauses then. */
  active?: boolean;
}

const DESIGN_MESSAGE = 'Visualizing class problems is coming later.';

/** What the tab shows under the controls. */
type View =
  | { kind: 'idle' }
  | { kind: 'recording' }
  | { kind: 'message'; text: string; error?: boolean }
  // `error` is a failure after the user's code ran (e.g. the judge couldn't convert the
  // result) that no step shows, so the tab shows it next to the player.
  | { kind: 'player'; result: TraceSteps; code: string; id: number; error?: string };

export function Visualizer({ problem, code, runner, active = true }: Props) {
  const examples = examplesFor(problem);
  const [example, setExample] = useState(0);
  const [view, setView] = useState<View>({ kind: 'idle' });
  // Counts presses, so a slow older recording can't replace a newer one.
  const latest = useRef(0);
  const name = useId();

  if (problem.kind === 'design') return <div class="visualizer"><p class="muted">{DESIGN_MESSAGE}</p></div>;

  // A recording belongs to one example, so picking another drops it.
  const pickExample = (i: number) => {
    latest.current++;
    setExample(i);
    setView({ kind: 'idle' });
  };

  const recording = view.kind === 'recording';

  const watch = async () => {
    if (recording) return; // aria-disabled only, so presses arrive; ignore them
    const id = ++latest.current;
    const recorded = code;
    setView({ kind: 'recording' });
    let next: View;
    try {
      next = toView(await runner.trace(recorded, problem, example), recorded, id);
    } catch (err) {
      next = { kind: 'message', text: String(err), error: true };
    }
    if (id === latest.current) setView(next);
  };

  return (
    <div class="visualizer">
      <div class="vz-controls">
        {/* aria-disabled while recording, not disabled: a disabled button drops keyboard focus. */}
        <button type="button" class="primary" disabled={examples.length === 0} aria-disabled={recording}
          onClick={() => void watch()}>
          Watch it run
        </button>
        {examples.length > 1 && (
          <div class="vz-choice" role="radiogroup" aria-label="Example">
            {examples.map((_, i) => (
              <label class={`vz-option${example === i ? ' is-selected' : ''}`}>
                <input type="radio" name={name} checked={example === i} disabled={recording}
                  onChange={() => pickExample(i)} />
                Example {i + 1}
              </label>
            ))}
          </div>
        )}
      </div>
      {examples.length === 0
        ? <p class="muted">This problem has no examples to watch.</p>
        : <pre class="vz-example">{examples[example].input}</pre>}

      <div aria-live="polite">
        {view.kind === 'idle' && <p class="muted">Pick an example and press Watch it run to see your code step by step.</p>}
        {view.kind === 'recording' && <p class="muted">Recording…</p>}
        {view.kind === 'message' && <p class={view.error ? 'error-text vz-message' : 'muted vz-message'}>{view.text}</p>}
        {view.kind === 'player' && view.result.stopped === 'cap' && (
          <p class="muted vz-message">Stopped after 2000 steps (is there an infinite loop?)</p>
        )}
        {view.kind === 'player' && view.result.stopped === 'size' && (
          <p class="muted vz-message">Stopped early: the recording got too big to play back smoothly.</p>
        )}
        {view.kind === 'player' && view.error && <p class="error-text vz-message">{view.error}</p>}
      </div>
      {view.kind === 'player' && <Player key={view.id} result={view.result} code={view.code} active={active} />}
    </div>
  );
}

/** Turns what the runner sent back into what the tab should show. */
function toView(outcome: TraceOutcome, code: string, id: number): View {
  if (outcome.timedOut) return { kind: 'message', text: 'Took longer than 10 seconds, so the recording stopped.' };
  const result = outcome.result;
  if ('unsupported' in result) return { kind: 'message', text: DESIGN_MESSAGE };
  if (!('steps' in result) || result.steps.length === 0) {
    const error = 'error' in result ? result.error : undefined;
    return error
      ? { kind: 'message', text: error, error: true }
      : { kind: 'message', text: 'Nothing ran, so there is nothing to show.' };
  }
  // An error the last step already carries is shown by the player when it gets there.
  const last = result.steps[result.steps.length - 1];
  if (result.error && last.error === undefined) return { kind: 'player', result, code, id, error: result.error };
  return { kind: 'player', result, code, id };
}
