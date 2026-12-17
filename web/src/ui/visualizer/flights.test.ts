import { captureSources, pendingPlaces, playMoves } from './flights';
import type { Move, Place } from '../../domain/moves';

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
    beforeEach(() => {
      Element.prototype.animate = vi.fn(() => ({ finished: Promise.resolve() })) as unknown as Element['animate'];
    });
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
      expect(stage.querySelector('[data-vz="cell:nums:1"]')!.classList.contains('vz-lift')).toBe(true);
      await done;
      expect(landedWithGhost).toBe(false);
      expect(stage.querySelector('.vz-ghost')).toBeNull();
      expect(stage.querySelector('.vz-flights')).toBeNull();
      expect(stage.querySelector('[data-vz="cell:nums:1"]')!.classList.contains('vz-lift')).toBe(false);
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
  });
});
