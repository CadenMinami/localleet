// The flight layer: plays the moves between two steps as animation over the stage.
// Values fly as gold tiles from where they were to where they land, boxes drop in or
// lift off, swapped boxes cross over, and compared places light up. Everything is
// found by its data-vz address, so a piece that isn't drawn is simply skipped.
//
// For callers: measure with captureSources before drawing the next step, draw it with
// pendingPlaces(moves) as Stage's hidden set, then call playMoves. Keep the hidden set
// you passed to Stage unchanged until playMoves resolves, then clear it. playMoves shows
// each pending piece itself as something lands on it; onLanded is for progress only.
// To stop a play-through early (a pause, a hand step, unmounting), pass a `signal` and
// abort it: every animation playMoves started is cancelled at once, only the tiles it
// hid itself are shown again, its overlay is removed, and the promise resolves. Pieces
// still waiting for a landing are left hidden; the caller clears its own hidden set.
//
// Every short effect on a real piece (lift, squash, ring, glow, shake, scale-in) is a
// Web Animation on that element, not a class. A re-render rewrites class names, but it
// leaves running animations alone, so redrawing the stage can't cut an effect short.
import { placeKey, type Move } from '../../domain/moves';
import { CELL_CHARS, clip } from './format';

/** Base timings at 1× speed, in milliseconds. Each one divides by the speed. */
const FLIGHT_MS = 720;
const LAND_MS = 450;
const LEAVE_MS = 450;
const LOOK_MS = 550;

/** How high a flying value rises at the middle of its arc, in pixels. */
const ARC_RISE = 34;
/** How far a piece rises while its value flies off, in pixels. */
const LIFT_PX = 7;
/** How far a leaving box lifts while it fades, in pixels. */
const LEAVE_RISE = 20;

const FLIGHT_EASE = 'cubic-bezier(.35,.05,.25,1)';
const SQUASH_EASE = 'cubic-bezier(.3,1.6,.5,1)';

/** Escapes a data-vz value for a selector. Map keys can hold quotes, like key:cnt:'a'. */
function escapeValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
  return value.replace(/["\\]/g, (c) => `\\${c}`);
}

function findPlace(stage: HTMLElement, key: string): HTMLElement | null {
  return stage.querySelector<HTMLElement>(`[data-vz="${escapeValue(key)}"]`);
}

/** The places a move starts from, i.e. the ones to measure before the next step is drawn. */
function sourceKeys(move: Move): string[] {
  switch (move.kind) {
    case 'fly': case 'leave': return [placeKey(move.from)];
    case 'swap': return [placeKey(move.a), placeKey(move.b)];
    default: return [];
  }
}

/** A piece's box measured from the stage's top-left corner, so it survives the stage moving. */
function onStage(stage: HTMLElement, el: Element): DOMRect {
  const s = stage.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  return new DOMRect(r.left - s.left, r.top - s.top, r.width, r.height);
}

/**
 * Where each source piece is now, read before the next step is drawn (sources may vanish).
 * Rects are relative to the stage, not the screen: the text above the stage can change
 * between here and playMoves, which shifts the whole stage down or up.
 */
export function captureSources(stage: HTMLElement, moves: Move[]): Map<string, DOMRect> {
  const rects = new Map<string, DOMRect>();
  for (const move of moves) {
    for (const key of sourceKeys(move)) {
      const el = findPlace(stage, key);
      if (el && !rects.has(key)) rects.set(key, onStage(stage, el));
    }
  }
  return rects;
}

/** Places that should stay hidden until something lands on them (fly/enter targets). */
export function pendingPlaces(moves: Move[]): Set<string> {
  const keys = new Set<string>();
  for (const move of moves) {
    if (move.kind === 'fly' || move.kind === 'enter') keys.add(placeKey(move.to));
  }
  return keys;
}

interface PlayOptions {
  speed: number;
  motion: boolean;
  onLanded?: (place: string) => void;
  /** Aborting this stops the play-through early (see the header). */
  signal?: AbortSignal;
}

/** Plays the moves over the freshly drawn stage. Resolves when everything has landed. */
export async function playMoves(
  stage: HTMLElement,
  moves: Move[],
  sources: Map<string, DOMRect>,
  opts: PlayOptions,
): Promise<void> {
  if (opts.signal?.aborted) return;
  const targets = pendingPlaces(moves);
  const canAnimate = typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';

  // Reduced motion, or a browser that can't animate: just show everything where it lands.
  if (!opts.motion || !canAnimate) {
    for (const key of targets) opts.onLanded?.(key);
    return;
  }

  const show = new Show(stage, sources, opts);
  // An abort cancels the animations, which lets play() run to its end straight away;
  // racing it as well means a plain timer (the badge's wait) can't hold things up.
  let onAbort = () => {};
  const aborted = new Promise<void>((resolve) => {
    onAbort = () => { show.abort(); resolve(); };
    opts.signal?.addEventListener('abort', onAbort, { once: true });
  });
  try {
    await Promise.race([show.play(moves, targets), aborted]);
  } finally {
    opts.signal?.removeEventListener('abort', onAbort);
    show.cleanUp();
  }
}

/** One play-through of a step's moves. Holds the overlay and the bookkeeping. */
class Show {
  private readonly overlay: HTMLDivElement;
  private readonly speed: number;
  /** Arrival promises for each place something is flying into, so landings wait for them. */
  private readonly arrivals = new Map<string, Promise<void>[]>();
  /** Every animation this play-through started, so an abort can cancel them all. */
  private readonly started: Animation[] = [];
  /** Real tiles this play-through hid itself (a swap hides its two while copies cross). */
  private readonly hid = new Set<HTMLElement>();
  private aborted = false;

  constructor(
    private readonly stage: HTMLElement,
    private readonly sources: Map<string, DOMRect>,
    private readonly opts: PlayOptions,
  ) {
    this.speed = opts.speed > 0 ? opts.speed : 1;
    this.overlay = document.createElement('div');
    this.overlay.className = 'vz-flights';
    this.overlay.setAttribute('aria-hidden', 'true');
    stage.appendChild(this.overlay);
  }

  async play(moves: Move[], targets: Set<string>): Promise<void> {
    // Everything that travels starts together: flights, swaps, boxes coming and going.
    const travel: Promise<void>[] = [];
    for (const move of moves) {
      if (move.kind === 'fly') this.addArrival(placeKey(move.to), this.fly(move));
      else if (move.kind === 'enter') this.addArrival(placeKey(move.to), this.enter(placeKey(move.to)));
      else if (move.kind === 'swap') travel.push(this.swap(placeKey(move.a), placeKey(move.b)));
      else if (move.kind === 'leave') travel.push(this.leave(placeKey(move.from), move.text));
    }
    const allArrivals = [...this.arrivals.values()].flat();

    // Each pending place is revealed once everything flying into it has arrived.
    const reveals = [...targets].map(async (key) => {
      await Promise.all(this.arrivals.get(key) ?? []);
      this.reveal(key);
    });

    // Sum badges stay up while the values fly (or for one flight's time if none do).
    const flightsDone = allArrivals.length
      ? Promise.all(allArrivals).then(() => undefined)
      : wait(FLIGHT_MS / this.speed);
    const extras: Promise<void>[] = [];
    for (const move of moves) {
      if (move.kind === 'badge') extras.push(this.badge(placeKey(move.at), move.text, flightsDone));
      else if (move.kind === 'look') extras.push(this.look(move.at.map(placeKey)));
      else if (move.kind === 'find') {
        extras.push(this.find(move.at.map(placeKey), move.found ? placeKey(move.found) : null));
      } else if (move.kind === 'land') {
        const key = placeKey(move.at);
        extras.push(Promise.all(this.arrivals.get(key) ?? []).then(() => this.land(key, move.tone)));
      }
      // A glide needs nothing here: the pointer's own CSS transition slides it.
    }

    await Promise.all([...travel, ...reveals, ...extras]);
  }

  cleanUp(): void {
    this.overlay.remove();
  }

  /** Stops early: cancel every animation, show the tiles it hid, drop the overlay. */
  abort(): void {
    this.aborted = true;
    for (const animation of this.started) animation.cancel();
    for (const el of this.hid) el.classList.remove('vz-pending');
    this.hid.clear();
    this.overlay.remove();
  }

  /** Starts an animation on an element and remembers it. */
  private animate(el: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions): Animation {
    const animation = el.animate(keyframes, options);
    this.started.push(animation);
    // After an abort, work still queued inside (a landing waiting on its flight) may
    // try to start something: cancel it on the spot so nothing plays.
    if (this.aborted) animation.cancel();
    return animation;
  }

  private addArrival(key: string, arrival: Promise<void>): void {
    const list = this.arrivals.get(key) ?? [];
    list.push(arrival);
    this.arrivals.set(key, list);
  }

  /** Shows a pending place and tells the caller it has landed. */
  private reveal(key: string): void {
    if (this.aborted) return; // stopped early: the caller decides what shows
    findPlace(this.stage, key)?.classList.remove('vz-pending');
    this.opts.onLanded?.(key);
  }

  /** A copy of the value lifts off its source and arcs over to the target. */
  private async fly(move: Extract<Move, { kind: 'fly' }>): Promise<void> {
    const fromKey = placeKey(move.from);
    const toKey = placeKey(move.to);
    const start = this.sources.get(fromKey);
    const target = findPlace(this.stage, toKey);
    // No clear start or nowhere to land: the value just pops in where it lands.
    if (!start || !target) return;

    const ghost = this.ghost(move.text, toKey.startsWith('return'));
    const a = this.centre(start, ghost);
    const b = this.centre(onStage(this.stage, target), ghost);
    this.placeAt(ghost, a);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    // The piece the value leaves rises a little for the length of the flight.
    const from = findPlace(this.stage, fromKey);
    const lift = from && this.animate(from, [
      { transform: 'translateY(0)' },
      { transform: `translateY(${-LIFT_PX}px)`, offset: 0.15 },
      { transform: `translateY(${-LIFT_PX}px)`, offset: 0.85 },
      { transform: 'translateY(0)' },
    ], { duration: FLIGHT_MS / this.speed, composite: 'add' });
    try {
      await finish(this.animate(ghost, [
        { transform: 'translate(0,0) scale(.7)', opacity: 0.4 },
        { transform: 'translate(0,-10px) scale(1.15)', opacity: 1, offset: 0.18 },
        { transform: `translate(${dx * 0.55}px,${dy * 0.55 - ARC_RISE}px) scale(1.25)`, offset: 0.6 },
        { transform: `translate(${dx}px,${dy}px) scale(.9)`, opacity: 1 },
      ], { duration: FLIGHT_MS / this.speed, easing: FLIGHT_EASE, fill: 'forwards' }));
    } finally {
      lift?.cancel();
      ghost.remove();
    }
  }

  /** A new box shows itself and scales in from 0.6 with a squash. */
  private async enter(key: string): Promise<void> {
    const el = findPlace(this.stage, key);
    if (!el || this.aborted) return;
    el.classList.remove('vz-pending');
    await finish(this.animate(el, [
      { transform: 'scale(.6)', opacity: 0 },
      { transform: 'scale(1.18,.78)', opacity: 1, offset: 0.4 },
      { transform: 'scale(.92,1.1)', offset: 0.7 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: LAND_MS / this.speed, easing: SQUASH_EASE }));
  }

  /** A box that's gone: a copy appears where it was, lifts a little and fades away. */
  private async leave(key: string, text: string): Promise<void> {
    const rect = this.sources.get(key);
    if (!rect) return;
    const ghost = this.ghost(text, false);
    this.placeAt(ghost, this.centre(rect, ghost));
    try {
      await finish(this.animate(ghost, [
        { transform: 'translate(0,0)', opacity: 1 },
        { transform: `translate(0,${-LEAVE_RISE}px)`, opacity: 0 },
      ], { duration: LEAVE_MS / this.speed, easing: 'ease-out', fill: 'forwards' }));
    } finally {
      ghost.remove();
    }
  }

  /** Two boxes trade places: each value arcs across to the other, one over and one under. */
  private async swap(aKey: string, bKey: string): Promise<void> {
    const aWas = this.sources.get(aKey);
    const bWas = this.sources.get(bKey);
    const aEl = findPlace(this.stage, aKey);
    const bEl = findPlace(this.stage, bKey);
    if (!aWas || !bWas || !aEl || !bEl) return;

    // The stage already shows the swapped values, so a's old value now sits in b.
    const aGhost = this.ghost(bEl.textContent ?? '', false);
    const bGhost = this.ghost(aEl.textContent ?? '', false);
    // Hide the real tiles while the copies cross. Only touch tiles that weren't already
    // hidden: one that is waiting for another value to land must stay hidden afterwards.
    const hidden = [aEl, bEl].filter((el) => !el.classList.contains('vz-pending'));
    for (const el of hidden) { el.classList.add('vz-pending'); this.hid.add(el); }
    try {
      await Promise.all([
        this.arc(aGhost, aWas, onStage(this.stage, bEl), -ARC_RISE),
        this.arc(bGhost, bWas, onStage(this.stage, aEl), ARC_RISE),
      ]);
    } finally {
      // Skip tiles an abort already showed: by now the caller may have hidden them again.
      for (const el of hidden) {
        if (this.hid.delete(el)) el.classList.remove('vz-pending');
      }
      aGhost.remove();
      bGhost.remove();
    }
  }

  /** Moves a ghost from one rect to another, bowing up (negative rise) or down. */
  private async arc(ghost: HTMLElement, from: DOMRect, to: DOMRect, rise: number): Promise<void> {
    const a = this.centre(from, ghost);
    const b = this.centre(to, ghost);
    this.placeAt(ghost, a);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    await finish(this.animate(ghost, [
      { transform: 'translate(0,0)' },
      { transform: `translate(${dx / 2}px,${dy / 2 + rise}px) scale(1.12)`, offset: 0.5 },
      { transform: `translate(${dx}px,${dy}px)` },
    ], { duration: FLIGHT_MS / this.speed, easing: FLIGHT_EASE, fill: 'forwards' }));
  }

  /** A small gold pill over a place (like "13 − 8"), up until the flights are done. */
  private async badge(key: string, text: string, until: Promise<void>): Promise<void> {
    const el = findPlace(this.stage, key);
    if (!el) return;
    const pill = document.createElement('div');
    pill.className = 'vz-badge';
    pill.textContent = text;
    const rect = this.inOverlay(onStage(this.stage, el));
    pill.style.left = `${rect.x + rect.width / 2}px`;
    pill.style.top = `${rect.y}px`;
    this.overlay.appendChild(pill);
    try {
      await until;
    } finally {
      pill.remove();
    }
  }

  /** Places being compared get a blue ring for a moment. */
  private async look(keys: string[]): Promise<void> {
    const ring = { outline: `3px solid ${this.colour('blue', '#1cb0f6')}`, outlineOffset: '2px' };
    await this.effect(keys, [ring, ring], LOOK_MS);
  }

  /** A membership test: look at both, then the match glows green or the whole box shakes. */
  private async find(keys: string[], found: string | null): Promise<void> {
    await this.look(keys);
    if (found) {
      const glow = {
        backgroundColor: this.colour('green', '#58cc02'),
        boxShadow: `0 5px 0 ${this.colour('green-shade', '#46a302')}`,
        color: '#0d2b00',
      };
      await this.effect([found], [glow, glow], LAND_MS);
    } else {
      const whole = keys.find((k) => k.startsWith('whole:'));
      if (whole) {
        await this.effect([whole], [
          { transform: 'translateX(0)' },
          { transform: 'translateX(-7px)', offset: 0.2 },
          { transform: 'translateX(6px)', offset: 0.5 },
          { transform: 'translateX(-3px)', offset: 0.8 },
          { transform: 'translateX(0)' },
        ], LAND_MS, { composite: 'add' });
      }
    }
  }

  /** The squash and glow where something arrived, so it feels like it has weight. */
  private async land(key: string, tone: 'gold' | 'green'): Promise<void> {
    const shine = tone === 'green' ? this.colour('green', '#58cc02') : this.colour('gold', '#ffc800');
    await this.effect([key], [
      { transform: 'scale(1.18,.78)', filter: `drop-shadow(0 0 6px ${shine})` },
      { transform: 'scale(.92,1.1)', offset: 0.45 },
      { transform: 'scale(1)', filter: 'drop-shadow(0 0 0 transparent)' },
    ], LAND_MS, { easing: SQUASH_EASE, composite: 'add' });
  }

  /** Runs one animation on each of some places and waits for them all. */
  private async effect(
    keys: string[],
    keyframes: Keyframe[],
    ms: number,
    extra: KeyframeAnimationOptions = {},
  ): Promise<void> {
    const els = keys.map((k) => findPlace(this.stage, k)).filter((el): el is HTMLElement => el !== null);
    await Promise.all(els.map((el) => finish(this.animate(el, keyframes, { duration: ms / this.speed, ...extra }))));
  }

  /** A colour from the app's design tokens, with the token's value as a fallback. */
  private colour(token: string, fallback: string): string {
    return getComputedStyle(this.stage).getPropertyValue(`--${token}`).trim() || fallback;
  }

  /** A flying tile in the overlay: gold, or green when it's heading for the answer. */
  private ghost(text: string, green: boolean): HTMLDivElement {
    const ghost = document.createElement('div');
    ghost.className = green ? 'vz-ghost is-green' : 'vz-ghost';
    // Cut long values the way an array box does, so a flying copy is never wider than a box.
    ghost.textContent = clip(text, CELL_CHARS);
    this.overlay.appendChild(ghost);
    return ghost;
  }

  /** Where a ghost's top-left goes so it sits centred on a rect, in stage coordinates. */
  private centre(rect: DOMRect, ghost: HTMLElement): { x: number; y: number } {
    const r = this.inOverlay(rect);
    const x = r.x + r.width / 2 - ghost.offsetWidth / 2;
    const y = r.y + r.height / 2 - ghost.offsetHeight / 2;
    return { x, y };
  }

  /** Puts a ghost at its starting spot; its animation moves it from there. */
  private placeAt(ghost: HTMLElement, at: { x: number; y: number }): void {
    ghost.style.left = `${at.x}px`;
    ghost.style.top = `${at.y}px`;
  }

  /** A stage-relative rect moved into the overlay's coordinates (inside the stage's border). */
  private inOverlay(rect: DOMRect): { x: number; y: number; width: number; height: number } {
    return {
      x: rect.left - this.stage.clientLeft,
      y: rect.top - this.stage.clientTop,
      width: rect.width,
      height: rect.height,
    };
  }
}

/** Waits for an animation to end. A cancelled one counts as ended. */
async function finish(animation: Animation): Promise<void> {
  try {
    await animation.finished;
  } catch {
    // Cancelled (the stage was redrawn mid-flight): nothing to wait for.
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
