// Plays back one recording as a little film: each step's changes fly across the
// stage (values travelling, boxes dropping in, pointers sliding) while the duck says
// what happened. Top to bottom: the duck, the call stack, the stage, then the step
// buttons, a slider, a speed choice, and the code with the current line lit up. Left
// and Right arrow keys step while focus is anywhere inside.
//
// Playback is one async loop (in one effect) holding a Run. Anything that should stop
// it (a hand step, Pause, the tab going out of sight, unmounting) stops that Run, which
// wakes whatever the loop was waiting on so it can quietly give up.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { prefersReducedMotion } from '../../app/motion';
import { buildMoves } from '../../domain/moves';
import { pointerTargets } from '../../domain/pointerTargets';
import { buildScene, type TraceSteps } from '../../domain/scene';
import { captureSources, pendingPlaces, playMoves } from './flights';
import { Narrator } from './Narrator';
import { Stage } from './Stage';

/** Base timings at 1×, in milliseconds. Each one divides by the speed. */
const PAUSE_MS = 380; // a beat on each step after its moves have played
const REST_MS = 2500; // a longer rest on the last step before starting over
const SPEEDS: [number, string][] = [[0.5, '0.5×'], [1, '1×'], [2, '2×']];
const NONE: ReadonlySet<string> = new Set();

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

/** The text of one line of the code (line numbers start at 1). */
function sourceLine(code: string, line: number): string {
  return code.split('\n')[line - 1] ?? '';
}

/**
 * One stretch of playback. Its waits answer "still going?": true when the wait ended
 * normally, false when the run was stopped meanwhile (stopping wakes them at once).
 * Stopping also aborts `signal`, which cancels any flight the run started.
 */
class Run {
  stopped = false;
  private readonly controller = new AbortController();
  readonly signal = this.controller.signal;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private readonly wakers = new Set<() => void>();

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.controller.abort();
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    for (const wake of this.wakers) wake();
    this.wakers.clear();
  }

  /** Waits `ms` milliseconds. */
  wait(ms: number): Promise<boolean> {
    return this.until(new Promise<void>((resolve) => {
      const t = setTimeout(() => { this.timers.delete(t); resolve(); }, ms);
      this.timers.add(t);
    }));
  }

  /** Waits for something to finish (or fail). */
  async until(work: Promise<unknown>): Promise<boolean> {
    if (this.stopped) return false;
    let wake = () => {};
    const stopped = new Promise<void>((resolve) => { wake = resolve; this.wakers.add(resolve); });
    try {
      await Promise.race([work.then(() => undefined, () => undefined), stopped]);
    } finally {
      this.wakers.delete(wake);
    }
    return !this.stopped;
  }
}

interface Props {
  result: TraceSteps;
  /** The code that was recorded (line numbers in the steps point into it). */
  code: string;
  /** False while the player is out of sight; playback stops then. */
  active?: boolean;
  /** Start playing on its own and loop forever (default). Ignored with reduced motion. */
  autoplay?: boolean;
  /** Told the current step's line whenever it changes, and null when the player goes away. */
  onLine?: (line: number | null) => void;
  /** Show the small copy of the code under the controls (default). */
  showCode?: boolean;
}

export function Player({ result, code, active = true, autoplay = true, onLine, showCode = true }: Props) {
  const last = result.steps.length - 1;
  // Decided once, like the stage: with reduced motion nothing flies and nothing autoplays.
  const motion = !useRef(prefersReducedMotion()).current;
  const [at, setAt] = useState(0);
  // Pieces drawn but not shown yet, because a value is still flying to them.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(NONE);
  const [say, setSay] = useState('');
  const [playing, setPlaying] = useState(autoplay && motion && active && last > 0);
  const [speed, setSpeed] = useState(1);
  // A call picked in the call stack. It only applies on the step it was picked on.
  const [picked, setPicked] = useState<{ step: number; depth: number } | null>(null);
  const speedName = useId();

  // Read the recorded code (not the live editor) for which sequence each pointer indexes.
  const hints = useMemo(() => pointerTargets(code), [code]);

  // The loop is async, so it reads the latest values through refs instead of a stale render.
  const atRef = useRef(at);
  atRef.current = at;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const latest = useRef({ result, code, hints });
  latest.current = { result, code, hints };
  const onLineRef = useRef(onLine);
  onLineRef.current = onLine;

  const box = useRef<HTMLDivElement>(null);
  // The stage element as last drawn; kept so cleanup still finds it while unmounting.
  const stageNode = useRef<HTMLElement | null>(null);
  // Who is waiting for the next draw to reach the screen.
  const drawWaiters = useRef<(() => void)[]>([]);
  // The playback (looping, or one hand step) going on right now, if any.
  const run = useRef<Run | null>(null);

  // After every draw: remember the stage, and wake anyone waiting for the draw.
  useLayoutEffect(() => {
    stageNode.current = box.current?.querySelector<HTMLElement>('.stage') ?? null;
    const waiters = drawWaiters.current;
    drawWaiters.current = [];
    for (const wake of waiters) wake();
  });

  const sceneAt = (k: number) => {
    const { result: r, hints: h } = latest.current;
    return buildScene(r, Math.min(Math.max(k, 0), r.steps.length - 1), undefined, h);
  };

  /** What the duck says about arriving at step k from the one before. */
  const sayFor = (k: number) => {
    if (k <= 0) return '';
    const before = sceneAt(k - 1);
    return buildMoves(before, sceneAt(k), sourceLine(latest.current.code, before.line)).say;
  };

  /**
   * Stops whatever is playing: cancels its flight, takes away any flying copies, shows
   * every piece, and has the duck describe the step that's on screen (a step cut short
   * would otherwise keep the sentence from the step before).
   */
  const halt = () => {
    run.current?.stop();
    run.current = null;
    stageNode.current?.querySelectorAll('.vz-flights').forEach((el) => el.remove());
    setHidden(NONE);
    setSay(sayFor(atRef.current));
  };

  /** Draws step k with some pieces still hidden, and waits until it's on screen. */
  const draw = (r: Run, k: number, pending: ReadonlySet<string>) => {
    const drawn = new Promise<void>((resolve) => drawWaiters.current.push(resolve));
    atRef.current = k;
    setAt(k);
    setHidden(pending);
    return r.until(drawn);
  };

  /** Plays the change from step `from` to the next one, then lets the duck say it. */
  const playStep = async (r: Run, from: number, stepSpeed: number): Promise<boolean> => {
    const before = sceneAt(from);
    const { moves, say: said } = buildMoves(before, sceneAt(from + 1), sourceLine(latest.current.code, before.line));
    // Measure where things start before the next step replaces them.
    const oldStage = stageNode.current;
    const sources = oldStage && motion ? captureSources(oldStage, moves) : new Map<string, DOMRect>();
    const pending = oldStage && motion ? pendingPlaces(moves) : NONE;
    if (!(await draw(r, from + 1, pending))) return false;

    const stage = stageNode.current;
    if (motion && stage) {
      // Pieces stay hidden until the flights are over (playMoves shows each one as
      // something lands on it), then all of them show, even if an animation failed.
      try {
        if (!(await r.until(playMoves(stage, moves, sources, { speed: stepSpeed, motion, signal: r.signal })))) return false;
      } finally {
        if (!r.stopped) setHidden(NONE);
      }
    }
    setSay(said);
    return true;
  };

  // The playback loop: a beat on the current step, then play each step's moves in
  // turn. On the last step, rest and start over (or, with reduced motion, stop there).
  useEffect(() => {
    if (!playing || !active) return;
    run.current?.stop();
    const r = new Run();
    run.current = r;
    const pause = () => r.wait(PAUSE_MS / speedRef.current);
    void (async () => {
      let k = atRef.current;
      if (!(await pause())) return;
      while (!r.stopped) {
        if (k >= last) {
          if (!motion || last === 0) { setPlaying(false); return; }
          if (!(await r.wait(REST_MS / speedRef.current))) return;
          k = 0;
          setSay('');
          if (!(await draw(r, 0, NONE)) || !(await pause())) return;
          continue;
        }
        if (!(await playStep(r, k, speedRef.current))) return;
        k += 1;
        if (k < last && !(await pause())) return;
      }
    })();
    return () => {
      if (run.current === r) halt();
      else r.stop();
    };
  }, [playing, active, last, motion]);

  // Out of sight: stop. Back in sight: play again on its own, the same as when it was
  // first opened (unless autoplay is off or motion is reduced). The ref skips the very
  // first run, so a player opened in sight keeps the playing state it started with.
  const seenActive = useRef(active);
  useEffect(() => {
    if (!active) {
      halt();
      setPlaying(false);
    } else if (!seenActive.current) {
      setPlaying(autoplay && motion && last > 0);
    }
    seenActive.current = active;
  }, [active]);

  // Unmounting stops any flight still going. A layout cleanup, so it happens straight
  // away rather than after the next paint.
  useLayoutEffect(() => () => halt(), []);

  // Tell the editor which line is running, and that nothing is once the player goes.
  const line = result.steps[Math.min(at, last)].line;
  useEffect(() => { onLineRef.current?.(line); }, [line]);
  // (A layout cleanup runs at once on unmount, so this null can't land after the
  // first line of a player that replaces this one.)
  useLayoutEffect(() => () => onLineRef.current?.(null), []);

  /** Jump to a step by hand: pause, and show it whole, with what the duck says about it. */
  const go = (step: number) => {
    halt();
    setPlaying(false);
    const to = Math.min(Math.max(step, 0), last);
    atRef.current = to;
    setAt(to);
    setSay(sayFor(to));
  };

  /** Next: pause, then play just this one step's moves at twice the chosen speed. */
  const next = () => {
    const from = atRef.current;
    if (from >= last) return;
    if (!motion) { go(from + 1); return; }
    halt();
    setPlaying(false);
    const r = new Run();
    run.current = r;
    void playStep(r, from, speedRef.current * 2).then(() => { if (run.current === r) run.current = null; });
  };

  const togglePlay = () => {
    if (playing) { halt(); setPlaying(false); return; }
    if (!active) return;
    halt();
    // From the end, play again from the start.
    if (atRef.current >= last) { atRef.current = 0; setAt(0); setSay(''); }
    setPlaying(true);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // The slider and the speed radios use the arrow keys themselves.
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(atRef.current - 1); }
  };

  const step = result.steps[Math.min(at, last)];
  const frameDepth = picked?.step === at ? picked.depth : undefined;
  const scene = buildScene(result, Math.min(at, last), frameDepth, hints);

  return (
    <div class="vz-player" role="group" aria-label="Player" tabIndex={-1} onKeyDown={onKeyDown}>
      {/* Quiet for screen readers while the loop plays (it never ends); speaks when paused or stepping. */}
      <Narrator say={say} live={!playing} />

      {/* The stage (with the call stack above it) comes straight after the duck, so on a
          phone the animation is in view first; the controls and the code follow. */}
      {step.frames.length > 1 && (
        <CallStack frames={scene.frames} shownDepth={scene.shownDepth} hidden={step.hiddenFrames ?? 0}
          onPick={(depth) => setPicked({ step: at, depth })} />
      )}

      {/* The chosen speed, for CSS: pointer slides divide their time by it. */}
      <div class="vz-stage-box" ref={box} style={{ '--vz-speed': String(speed) }}>
        <Stage scene={scene} hidden={hidden} />
      </div>

      <div class="vz-transport">
        {/* aria-disabled, not disabled: a disabled button drops keyboard focus, and the arrow keys with it. */}
        <button type="button" class="secondary" aria-label="First step" aria-disabled={at === 0} onClick={() => go(0)}><Icon d={FIRST} /></button>
        <button type="button" class="secondary" aria-label="Previous step" aria-disabled={at === 0} onClick={() => go(at - 1)}><Icon d={PREV} /></button>
        <button type="button" class="primary" aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlay}><Icon d={playing ? PAUSE : PLAY} /></button>
        <button type="button" class="secondary" aria-label="Next step" aria-disabled={at === last} onClick={next}><Icon d={NEXT} /></button>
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

      {showCode && <CodeStrip code={code} line={step.line} />}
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
