// The Visualize tab: pick an example and watch your code run on it, step by step,
// on the chalkboard. It records again on its own shortly after you stop typing, so
// the animation follows the code; if the new code doesn't run, the last version
// that did keeps playing with a short note saying why.
import { useId, useState } from 'preact/hooks';
import { examplesFor } from '../../domain/examples';
import type { Problem } from '../../domain/types';
import { Player } from './Player';
import { DESIGN_MESSAGE, TOO_SLOW, useLiveTrace, type TraceRunner } from './useLiveTrace';

export type { TraceRunner } from './useLiveTrace';

interface Props {
  problem: Problem;
  /** The code as it is in the editor right now. */
  code: string;
  runner: TraceRunner;
  /** False while the tab is out of sight; playback pauses and nothing records then. */
  active?: boolean;
  /** True while Run or Submit is running; recording waits until they finish. */
  busy?: boolean;
  /** Hears the line the animation is on (null for none), to mark it in the editor. */
  onLine?: (line: number | null) => void;
  /** False when the editor beside it marks the line, so the player's own code strip goes. */
  showCode?: boolean;
}

export function Visualizer({ problem, code, runner, active = true, busy = false, onLine, showCode = true }: Props) {
  const examples = examplesFor(problem);
  const [example, setExample] = useState(0);
  const name = useId();
  const { last, note, recording } = useLiveTrace({
    code, problem, example, runner, enabled: active && examples.length > 0, busy,
  });

  if (problem.kind === 'design') return <div class="visualizer"><p class="muted">{DESIGN_MESSAGE}</p></div>;

  const result = last?.result;
  // While the old recording plays on after an edit, its line numbers belong to the
  // old code and could point at the wrong line now, so they are passed on as "none".
  const reportLine = onLine && ((line: number | null) => onLine(last?.code === code ? line : null));
  // An error after the user's code ran (e.g. the judge couldn't convert the result)
  // that no step shows, so it is shown next to the player. One the last step
  // already carries is shown by the player when it gets there.
  const finalError = result?.error !== undefined && result.steps[result.steps.length - 1].error === undefined
    ? result.error
    : undefined;

  // Timeouts and the design message aren't errors in the code, so they stay grey.
  const noteIsError = !last && note !== null && note !== TOO_SLOW && note !== DESIGN_MESSAGE;

  return (
    <div class="visualizer">
      {examples.length > 1 && (
        <div class="vz-controls">
          <div class="vz-choice" role="radiogroup" aria-label="Example">
            {examples.map((_, i) => (
              <label class={`vz-option${example === i ? ' is-selected' : ''}`}>
                <input type="radio" name={name} checked={example === i} onChange={() => setExample(i)} />
                Example {i + 1}
              </label>
            ))}
          </div>
        </div>
      )}
      {examples.length === 0
        ? <p class="muted">This problem has no examples to watch.</p>
        : <pre class="vz-example">{examples[example].input}</pre>}

      <div aria-live="polite">
        {recording && !last && !note && <p class="muted">Recording…</p>}
        {/* With an older recording still playing the note stays quiet; with nothing to show, a failure is an error. */}
        {note && <p class={`${noteIsError ? 'error-text' : 'muted'} vz-message`}>{note}</p>}
        {result?.stopped === 'cap' && <p class="muted vz-message">Stopped after 2000 steps (is there an infinite loop?)</p>}
        {result?.stopped === 'size' && (
          <p class="muted vz-message">Stopped early: the recording got too big to play back smoothly.</p>
        )}
        {finalError && <p class="error-text vz-message">{finalError}</p>}
      </div>
      {last && <Player key={last.id} result={last.result} code={last.code} active={active}
        onLine={reportLine} showCode={showCode} />}
    </div>
  );
}
