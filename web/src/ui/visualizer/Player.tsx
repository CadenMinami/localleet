// Plays back one recording: the step buttons, a slider, a speed choice, the
// code with the current line lit up, the call stack, and the chalkboard.
// Left and Right arrow keys step while focus is anywhere inside.
import { useEffect, useId, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { prefersReducedMotion } from '../../app/motion';
import { pointerTargets } from '../../domain/pointerTargets';
import { buildScene, type TraceSteps } from '../../domain/scene';
import { Stage } from './Stage';

const STEP_MS = 600;
const SPEEDS: [number, string][] = [[0.5, '0.5×'], [1, '1×'], [2, '2×']];

// Button icons as small drawings: the ▶ ⏮ characters turn into colour emoji on phones.
const PLAY = 'M5 3l9 5-9 5z';
const PAUSE = 'M4 3h3v10H4zM9 3h3v10H9z';
const NEXT = 'M4 3l8 5-8 5z';
const PREV = 'M12 3l-8 5 8 5z';
const FIRST = 'M3 3h2v10H3zM13 3l-7 5 7 5z';
const LAST = 'M11 3h2v10h-2zM3 3l7 5-7 5z';

function Icon({ d }: { d: string }) {
  return (
    <svg class="vz-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d={d} fill="currentColor" />
    </svg>
  );
}

interface Props {
  result: TraceSteps;
  /** The code that was recorded (line numbers in the steps point into it). */
  code: string;
  /** False while the player is out of sight; playback pauses then. */
  active?: boolean;
}

export function Player({ result, code, active = true }: Props) {
  const last = result.steps.length - 1;
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  // A call picked in the call stack. It only applies on the step it was picked on.
  const [picked, setPicked] = useState<{ step: number; depth: number } | null>(null);
  const speedName = useId();

  useEffect(() => { if (!active) setPlaying(false); }, [active]);

  // While playing, move one step per tick, and stop on the last step.
  useEffect(() => {
    if (!playing) return;
    if (at >= last) { setPlaying(false); return; }
    const timer = setTimeout(() => setAt((a) => Math.min(a + 1, last)), STEP_MS / speed);
    return () => clearTimeout(timer);
  }, [playing, at, speed, last]);

  /** Jump to a step by hand; this pauses playback. */
  const go = (step: number) => {
    setPlaying(false);
    setAt(Math.min(Math.max(step, 0), last));
  };

  const togglePlay = () => {
    if (playing) { setPlaying(false); return; }
    if (at >= last) setAt(0); // from the end, play again from the start
    setPlaying(true);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // The slider and the speed radios use the arrow keys themselves.
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1); }
  };

  const step = result.steps[at];
  const frameDepth = picked?.step === at ? picked.depth : undefined;
  // Read the recorded code (not the live editor) for which sequence each pointer indexes.
  const hints = useMemo(() => pointerTargets(code), [code]);
  const scene = buildScene(result, at, frameDepth, hints);

  return (
    <div class="vz-player" role="group" aria-label="Player" tabIndex={-1} onKeyDown={onKeyDown}>
      <div class="vz-transport">
        {/* aria-disabled, not disabled: a disabled button drops keyboard focus, and the arrow keys with it. */}
        <button type="button" class="secondary" aria-label="First step" aria-disabled={at === 0} onClick={() => go(0)}><Icon d={FIRST} /></button>
        <button type="button" class="secondary" aria-label="Previous step" aria-disabled={at === 0} onClick={() => go(at - 1)}><Icon d={PREV} /></button>
        <button type="button" class="primary" aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlay}><Icon d={playing ? PAUSE : PLAY} /></button>
        <button type="button" class="secondary" aria-label="Next step" aria-disabled={at === last} onClick={() => go(at + 1)}><Icon d={NEXT} /></button>
        <button type="button" class="secondary" aria-label="Last step" aria-disabled={at === last} onClick={() => go(last)}><Icon d={LAST} /></button>
      </div>

      <input class="vz-slider" type="range" aria-label="Step" min={0} max={last} value={at}
        onInput={(e) => go(Number((e.target as HTMLInputElement).value))} />

      <div class="vz-row">
        <p class="vz-readout">Step {at + 1} of {last + 1} · line {step.line}</p>
        <div class="vz-choice" role="radiogroup" aria-label="Speed">
          {SPEEDS.map(([value, label]) => (
            <label class={`vz-option${speed === value ? ' is-selected' : ''}`}>
              <input type="radio" name={speedName} checked={speed === value} onChange={() => setSpeed(value)} />
              {label}
            </label>
          ))}
        </div>
      </div>

      <CodeStrip code={code} line={step.line} />

      {step.frames.length > 1 && (
        <CallStack frames={scene.frames} shownDepth={scene.shownDepth} hidden={step.hiddenFrames ?? 0}
          onPick={(depth) => setPicked({ step: at, depth })} />
      )}

      <Stage scene={scene} />
    </div>
  );
}

/** The recorded code, read-only, with the current line lit up and kept in view. */
function CodeStrip({ code, line }: { code: string; line: number }) {
  const box = useRef<HTMLPreElement>(null);
  const current = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = current.current;
    const strip = box.current;
    if (!el || !strip) return;
    // Scroll only the strip (not the page) so the line sits in the middle.
    const top = el.offsetTop - strip.clientHeight / 2 + el.clientHeight / 2;
    if (typeof strip.scrollTo === 'function') {
      strip.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    } else {
      strip.scrollTop = top;
    }
  }, [line]);

  return (
    <pre class="vz-code" ref={box} aria-label="Your code">
      {code.split('\n').map((text, i) => {
        const isCurrent = i + 1 === line;
        return (
          <span class={`vz-code-line${isCurrent ? ' is-current' : ''}`} ref={isCurrent ? current : undefined}
            aria-current={isCurrent ? 'step' : undefined}>
            <span class="vz-code-num" aria-hidden="true">{i + 1}</span>{text || ' '}
          </span>
        );
      })}
    </pre>
  );
}

/** The calls on the stack, innermost on top. Tapping one shows its variables. */
function CallStack({ frames, shownDepth, hidden, onPick }: {
  frames: { name: string; depth: number }[];
  shownDepth: number;
  hidden: number;
  onPick: (depth: number) => void;
}) {
  const rows: JSX.Element[] = [];
  frames.forEach((f, i) => {
    // The hidden middle calls sit where the depth jumps.
    const prev = frames[i - 1];
    if (hidden > 0 && prev && f.depth - prev.depth > 1) {
      rows.push(<li class="vz-frame-gap">… {hidden} more {hidden === 1 ? 'call' : 'calls'} …</li>);
    }
    rows.push(
      <li>
        <button type="button" class={`vz-frame${f.depth === shownDepth ? ' is-shown' : ''}`}
          aria-pressed={f.depth === shownDepth} onClick={() => onPick(f.depth)}>
          {f.name}() <span class="vz-frame-depth">depth {f.depth}</span>
        </button>
      </li>,
    );
  });
  return <ol class="vz-stack" aria-label="Call stack">{rows.reverse()}</ol>;
}
