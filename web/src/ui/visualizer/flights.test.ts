import { render } from '@testing-library/preact';
import { h } from 'preact';
import { captureSources, pendingPlaces, playMoves } from './flights';
import { placeKey, type Move, type Place } from '../../domain/moves';
import { buildScene } from '../../domain/scene';
import { Stage } from './Stage';

const v = (name: string): Place => ({ at: 'var', name });
const cell = (name: string, index: number): Place => ({ at: 'cell', name, index });
const mapKey = (name: string, key: string): Place => ({ at: 'key', name, key });

/** A tiny stage with one element per data-vz key. */
function makeStage(keys: string[]): HTMLElement {
  const stage = document.createElement('div');
  stage.className = 'stage';
  for (const key of keys) {
    const el = document.createElement('span');
    el.setAttribute('data-vz', key);
    el.textContent = key;
    stage.appendChild(el);
  }
  document.body.appendChild(stage);
  return stage;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('pendingPlaces', () => {
  it('returns fly and enter targets only', () => {
    const moves: Move[] = [
      { kind: 'fly', from: cell('nums', 1), to: v('n'), text: '7' },
      { kind: 'enter', to: cell('stack', 0) },
      { kind: 'leave', from: cell('stack', 1), text: '4' },
      { kind: 'swap', a: cell('nums', 0), b: cell('nums', 3) },
      { kind: 'look', at: [v('a'), v('b')] },
      { kind: 'land', at: v('n'), tone: 'gold' },
      { kind: 'badge', at: v('need'), text: '13 − 8' },
    ];
    expect([...pendingPlaces(moves)].sort()).toEqual(['cell:stack:0', 'var:n']);
  });
});

describe('captureSources', () => {
  it('reads rects for fly, leave and swap sources that exist, and skips missing ones', () => {
    const stage = makeStage(['cell:nums:1', 'cell:stack:1', 'cell:nums:0', 'cell:nums:3', "key:cnt:'a'"]);
    const moves: Move[] = [
      { kind: 'fly', from: cell('nums', 1), to: v('n'), text: '7' },
      { kind: 'fly', from: v('gone'), to: v('m'), text: '1' },
      { kind: 'fly', from: mapKey('cnt', JSON.stringify({ t: 'str', v: 'a' })), to: v('k'), text: "'a'" },
      { kind: 'leave', from: cell('stack', 1), text: '4' },
      { kind: 'swap', a: cell('nums', 0), b: cell('nums', 3) },
      { kind: 'enter', to: cell('stack', 0) },
    ];
    const rects = captureSources(stage, moves);
    expect([...rects.keys()].sort()).toEqual(
      ["cell:nums:0", 'cell:nums:1', 'cell:nums:3', 'cell:stack:1', "key:cnt:'a'"].sort(),
    );
    expect(rects.has('var:gone')).toBe(false);
  });
});

describe('playMoves', () => {
  it('with motion off, resolves and reports every fly and enter target as landed', async () => {
    const stage = makeStage(['cell:nums:1', 'var:n', 'cell:stack:0']);
    const moves: Move[] = [
      { kind: 'fly', from: cell('nums', 1), to: v('n'), text: '7' },
      { kind: 'enter', to: cell('stack', 0) },
      { kind: 'look', at: [v('n')] },
    ];
    const landed: string[] = [];
    await playMoves(stage, moves, captureSources(stage, moves), {
      speed: 1, motion: false, onLanded: (p) => landed.push(p),
    });
    expect(landed.sort()).toEqual(['cell:stack:0', 'var:n']);
    expect(stage.querySelector('.vz-flights')).toBeNull();
  });

  it('with motion on but no animate support (jsdom), still lands everything', async () => {
    const stage = makeStage(['var:a', 'var:b']);
    const moves: Move[] = [{ kind: 'fly', from: v('a'), to: v('b'), text: '3' }];
    const landed: string[] = [];
    await playMoves(stage, moves, captureSources(stage, moves), {
      speed: 1, motion: true, onLanded: (p) => landed.push(p),
    });
    expect(landed).toEqual(['var:b']);
  });

  describe('with a stubbed animate', () => {
    let animate: ReturnType<typeof vi.fn>;
    beforeEach(() => {
      animate = vi.fn(() => ({ finished: Promise.resolve(), cancel: () => {} }));
      Element.prototype.animate = animate as unknown as Element['animate'];
    });
    /** Every element animate() was called on. */
    const animated = () => animate.mock.contexts as Element[];
    /** Pins an element's on-screen box, since jsdom has no layout. */
    const pin = (el: Element, x: number, y: number, w = 40, h = 40) => {
      el.getBoundingClientRect = () => new DOMRect(x, y, w, h);
    };
    afterEach(() => {
      delete (Element.prototype as { animate?: unknown }).animate;
    });

    it('flies one ghost with the move text and removes it after landing', async () => {
      const stage = makeStage(['cell:nums:1', 'var:n']);
      const moves: Move[] = [{ kind: 'fly', from: cell('nums', 1), to: v('n'), text: '7' }];
      const sources = captureSources(stage, moves);
      const ghostsSeen: string[] = [];
      let landedWithGhost = false;
      const done = playMoves(stage, moves, sources, {
        speed: 50,
        motion: true,
        onLanded: () => { landedWithGhost = stage.querySelectorAll('.vz-ghost').length > 0; },
      });
      // The ghost is in the overlay right away, while it flies.
      stage.querySelectorAll('.vz-flights .vz-ghost').forEach((g) => ghostsSeen.push(g.textContent ?? ''));
      expect(ghostsSeen).toEqual(['7']);
      // The source lifts as a Web Animation on itself, not a class a redraw could wipe.
      expect(animated()).toContain(stage.querySelector('[data-vz="cell:nums:1"]'));
      await done;
      expect(landedWithGhost).toBe(false);
      expect(stage.querySelector('.vz-ghost')).toBeNull();
      expect(stage.querySelector('.vz-flights')).toBeNull();
    });

    it('clips a long ghost the same way a cell clips its value', async () => {
      const stage = makeStage(['var:a', 'var:b']);
      const long = "'abcdefghijklmnop'";
      const moves: Move[] = [{ kind: 'fly', from: v('a'), to: v('b'), text: long }];
      const done = playMoves(stage, moves, captureSources(stage, moves), { speed: 50, motion: true });
      expect(stage.querySelector('.vz-ghost')!.textContent).toBe("'abcdef…");
      await done;
    });

    it('lands a fly on a map key that holds a quote', async () => {
      // A real stage drawn from a scene, so the data-vz text comes from the views themselves.
      const key = { t: 'str', v: "it's" } as const;
      const scene = buildScene({
        steps: [{ line: 1, event: 'line', frames: [{ name: 'f', depth: 0, locals: {
          w: key, m: { t: 'dict', entries: [[key, { t: 'num', v: 1 }]] },
        } }] }],
        heap: [{}],
      }, 0);
      const { container } = render(h(Stage, { scene }));
      const stage = container.querySelector<HTMLElement>('.stage')!;
      const to: Place = { at: 'key', name: 'm', key: JSON.stringify(key) };
      const target = stage.querySelector(`[data-vz="${placeKey(to).replace(/"/g, '\\"')}"]`);
      expect(target).not.toBeNull();
      target!.classList.add('vz-pending');
      pin(stage.querySelector('[data-vz="var:w"]')!, 0, 0);
      pin(target!, 100, 0);
      const moves: Move[] = [{ kind: 'fly', from: v('w'), to, text: "'it's'" }];
      const landed: string[] = [];
      await playMoves(stage, moves, captureSources(stage, moves), {
        speed: 50, motion: true, onLanded: (p) => landed.push(p),
      });
      // The ghost really flew (it found both ends), and the key showed when it landed.
      expect(animated().some((el) => el.classList.contains('vz-ghost'))).toBe(true);
      expect(landed).toEqual([placeKey(to)]);
      expect(target!.classList.contains('vz-pending')).toBe(false);
    });

    it('colours a ghost green when it flies into the returned value', async () => {
      const stage = makeStage(['var:best', 'return']);
      const moves: Move[] = [{ kind: 'fly', from: v('best'), to: { at: 'return' }, text: '9' }];
      const done = playMoves(stage, moves, captureSources(stage, moves), { speed: 50, motion: true });
      expect(stage.querySelector('.vz-ghost')!.classList.contains('is-green')).toBe(true);
      await done;
    });

    it('shows a sum badge while the flights run, then removes it', async () => {
      const stage = makeStage(['var:target', 'var:x', 'var:need']);
      const moves: Move[] = [
        { kind: 'fly', from: v('target'), to: v('need'), text: '13' },
        { kind: 'fly', from: v('x'), to: v('need'), text: '8' },
        { kind: 'badge', at: v('need'), text: '13 − 8' },
      ];
      const landed: string[] = [];
      const done = playMoves(stage, moves, captureSources(stage, moves), {
        speed: 50, motion: true, onLanded: (p) => landed.push(p),
      });
      expect(stage.querySelectorAll('.vz-ghost')).toHaveLength(2);
      expect(stage.querySelector('.vz-badge')!.textContent).toBe('13 − 8');
      await done;
      expect(stage.querySelector('.vz-badge')).toBeNull();
      // Two flights into one place still report it once.
      expect(landed).toEqual(['var:need']);
    });

    it('skips places that are not drawn, without throwing', async () => {
      const stage = makeStage(['var:a']);
      const moves: Move[] = [
        { kind: 'fly', from: v('a'), to: cell('nums', 40), text: '1' },
        { kind: 'look', at: [v('nowhere')] },
        { kind: 'land', at: v('nowhere'), tone: 'gold' },
        { kind: 'swap', a: cell('x', 0), b: cell('x', 1) },
      ];
      const landed: string[] = [];
      await playMoves(stage, moves, captureSources(stage, moves), {
        speed: 50, motion: true, onLanded: (p) => landed.push(p),
      });
      expect(landed).toEqual(['cell:nums:40']);
      expect(stage.querySelector('.vz-ghost')).toBeNull();
    });

    it('plays land, look and shake as animations on the pieces, never as classes', async () => {
      const stage = makeStage(['var:n', 'var:x', 'whole:seen']);
      const moves: Move[] = [
        { kind: 'land', at: v('n'), tone: 'gold' },
        { kind: 'look', at: [v('x')] },
        { kind: 'find', at: [v('x'), { at: 'whole', name: 'seen' }], found: null },
      ];
      await playMoves(stage, moves, captureSources(stage, moves), { speed: 50, motion: true });
      const els = ['var:n', 'var:x', 'whole:seen'].map((k) => stage.querySelector(`[data-vz="${k}"]`));
      for (const el of els) expect(animated()).toContain(el);
      // The shake is a sideways wiggle on the whole box.
      const shake = animate.mock.calls.find((_, i) => animated()[i] === els[2] && JSON.stringify(animate.mock.calls[i][0]).includes('translateX'));
      expect(shake).toBeDefined();
      for (const el of els) expect(el!.className).toBe('');
    });

    it('a swap only un-hides the tiles it hid itself', async () => {
      const stage = makeStage(['cell:nums:0', 'cell:nums:3']);
      const a = stage.querySelector<HTMLElement>('[data-vz="cell:nums:0"]')!;
      const b = stage.querySelector<HTMLElement>('[data-vz="cell:nums:3"]')!;
      const moves: Move[] = [{ kind: 'swap', a: cell('nums', 0), b: cell('nums', 3) }];
      const sources = captureSources(stage, moves);
      b.classList.add('vz-pending'); // still waiting for some other value to land
      const done = playMoves(stage, moves, sources, { speed: 50, motion: true });
      expect(a.classList.contains('vz-pending')).toBe(true);
      expect(stage.querySelectorAll('.vz-ghost')).toHaveLength(2);
      await done;
      expect(a.classList.contains('vz-pending')).toBe(false);
      expect(b.classList.contains('vz-pending')).toBe(true);
    });

    it('stops everything it started when its signal aborts', async () => {
      // Animations that run until cancelled; cancelling rejects `finished`, like a browser
      // (which marks that promise as handled, so nobody has to catch it).
      const runs: { cancelled: boolean }[] = [];
      animate.mockImplementation(() => {
        let fail = () => {};
        const finished = new Promise<void>((_, reject) => { fail = () => reject(new Error('AbortError')); });
        finished.catch(() => {});
        const run = { cancelled: false };
        runs.push(run);
        return { finished, cancel: () => { run.cancelled = true; fail(); } };
      });
      const stage = makeStage(['cell:nums:0', 'cell:nums:3', 'var:a', 'var:b']);
      const a = stage.querySelector<HTMLElement>('[data-vz="cell:nums:0"]')!;
      const b = stage.querySelector<HTMLElement>('[data-vz="cell:nums:3"]')!;
      const target = stage.querySelector<HTMLElement>('[data-vz="var:b"]')!;
      target.classList.add('vz-pending'); // the director hid it until the flight lands
      b.classList.add('vz-pending'); // already hidden by someone else
      const moves: Move[] = [
        { kind: 'swap', a: cell('nums', 0), b: cell('nums', 3) },
        { kind: 'fly', from: v('a'), to: v('b'), text: '3' },
        { kind: 'land', at: v('b'), tone: 'gold' },
      ];
      const sources = captureSources(stage, moves);
      const stop = new AbortController();
      const landed: string[] = [];
      const done = playMoves(stage, moves, sources, {
        speed: 1, motion: true, signal: stop.signal, onLanded: (p) => landed.push(p),
      });
      expect(a.classList.contains('vz-pending')).toBe(true);
      expect(stage.querySelectorAll('.vz-ghost').length).toBeGreaterThan(0);
      expect(runs.length).toBeGreaterThan(0);

      stop.abort();
      await done;
      // Let anything still queued inside run out (a landing waits on its flight).
      await new Promise((r) => setTimeout(r, 0));
      // Every animation it started was cancelled: ghosts, the lift, the landing, everything.
      expect(runs.every((r) => r.cancelled)).toBe(true);
      // It un-hides only the tile it hid; the others stay as the caller left them.
      expect(a.classList.contains('vz-pending')).toBe(false);
      expect(b.classList.contains('vz-pending')).toBe(true);
      expect(target.classList.contains('vz-pending')).toBe(true);
      expect(landed).toEqual([]);
      expect(stage.querySelector('.vz-flights')).toBeNull();
      expect(stage.querySelector('.vz-ghost')).toBeNull();
    });

    it('does nothing when its signal has already aborted', async () => {
      const stage = makeStage(['var:a', 'var:b']);
      const moves: Move[] = [{ kind: 'fly', from: v('a'), to: v('b'), text: '3' }];
      const stop = new AbortController();
      stop.abort();
      await playMoves(stage, moves, captureSources(stage, moves), { speed: 1, motion: true, signal: stop.signal });
      expect(animate).not.toHaveBeenCalled();
      expect(stage.querySelector('.vz-flights')).toBeNull();
    });

    it('starts a flight from where the source sat on the stage, even if the stage moved', async () => {
      const stage = makeStage(['var:a', 'var:b']);
      const a = stage.querySelector('[data-vz="var:a"]')!;
      const b = stage.querySelector('[data-vz="var:b"]')!;
      pin(stage, 0, 100, 300, 300);
      pin(a, 10, 150); // 10 across and 50 down inside the stage
      const moves: Move[] = [{ kind: 'fly', from: v('a'), to: v('b'), text: '3' }];
      const sources = captureSources(stage, moves);

      // New narration above pushes the whole stage (and everything on it) 200px down.
      pin(stage, 0, 300, 300, 300);
      pin(a, 10, 350);
      pin(b, 110, 350);
      const done = playMoves(stage, moves, sources, { speed: 50, motion: true });
      const ghost = stage.querySelector<HTMLElement>('.vz-ghost')!;
      // Centred on the source's box (jsdom ghosts measure 0 wide): 10 + 20, 50 + 20.
      expect(ghost.style.left).toBe('30px');
      expect(ghost.style.top).toBe('70px');
      await done;
    });
  });
});
