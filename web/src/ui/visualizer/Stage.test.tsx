import { render, screen } from '@testing-library/preact';
import { Stage } from './Stage';
import type { Scene, SceneItem } from '../../domain/scene';
import type { Value } from '../../domain/trace';

const num = (v: number): Value => ({ t: 'num', v });

function scene(items: SceneItem[], extra: Partial<Scene> = {}): Scene {
  return { line: 3, frames: [{ name: 'f', depth: 0 }], shownDepth: 0, items, caption: 'Line 3', ...extra };
}

const arrayItem = (cells: number[], changed = false): SceneItem => ({
  kind: 'array', name: 'nums', cells: cells.map(num), pointers: [{ name: 'l', index: 0 }], changed,
});

const linkedItem: SceneItem = {
  kind: 'linked', name: 'head', changed: false,
  nodes: [{ id: 1, val: num(1) }, { id: 2, val: num(2) }, { id: 3, val: num(3) }],
  pointers: [{ name: 'head', id: 1 }],
};

const treeItem: SceneItem = {
  kind: 'tree', name: 'root', changed: false,
  nodes: [
    { id: 2, val: num(1), x: 0, depth: 1 },
    { id: 1, val: num(2), x: 1, depth: 0 },
    { id: 3, val: num(3), x: 2, depth: 1 },
  ],
  edges: [[1, 2], [1, 3]],
  pointers: [{ name: 'root', id: 1 }],
};

/** Pretend the system asks for reduced motion. */
function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion: reduce'),
    media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  }));
}

describe('Stage', () => {
  test('an array draws its cells in order, with an l pointer under cell 0', () => {
    const { container } = render(<Stage scene={scene([arrayItem([4, 1, 7])])} />);
    const cells = [...container.querySelectorAll('.vz-cell')].map((c) => c.querySelector('.vz-cell-val')!.textContent);
    expect(cells).toEqual(['4', '1', '7']);
    const indices = [...container.querySelectorAll('.vz-cell-index')].map((c) => c.textContent);
    expect(indices).toEqual(['0', '1', '2']);
    const pointer = container.querySelector('.vz-pointer')!;
    expect(pointer.textContent).toContain('l');
    expect(pointer.getAttribute('data-index')).toBe('0');
  });

  test('only the cell that changed gets is-changed', () => {
    const { container, rerender } = render(<Stage scene={scene([arrayItem([4, 1, 7])])} />);
    expect(container.querySelector('.is-changed')).toBeNull();
    rerender(<Stage scene={scene([arrayItem([4, 9, 7], true)])} />);
    const cells = [...container.querySelectorAll('.vz-cell')];
    expect(cells.map((c) => c.classList.contains('is-changed'))).toEqual([false, true, false]);
  });

  test('a changed item seen for the first time is marked changed as a whole', () => {
    const { container } = render(<Stage scene={scene([{ kind: 'scalar', name: 'x', value: num(5), changed: true }])} />);
    expect(container.querySelector('.vz-scalar')!.classList.contains('is-changed')).toBe(true);
    expect(container.querySelector('.vz-scalar')!.textContent).toBe('x = 5');
  });

  test('a linked list draws 3 nodes and 2 arrows', () => {
    const { container } = render(<Stage scene={scene([linkedItem])} />);
    expect(container.querySelectorAll('.vz-node')).toHaveLength(3);
    expect(container.querySelectorAll('.vz-arrow')).toHaveLength(2);
  });

  test('a cycle draws a marker back to the node it loops to', () => {
    const { container } = render(<Stage scene={scene([{ ...linkedItem, loopsTo: 2 } as SceneItem])} />);
    expect(container.querySelector('.vz-loop')!.textContent).toContain('2');
  });

  test('a tree draws 3 circles and 2 edges', () => {
    const { container } = render(<Stage scene={scene([treeItem])} />);
    expect(container.querySelectorAll('circle')).toHaveLength(3);
    expect(container.querySelectorAll('line')).toHaveLength(2);
  });

  test('maps draw key → value chips, with +N more', () => {
    const { container } = render(<Stage scene={scene([{
      kind: 'map', name: 'seen', changed: false, more: 3,
      entries: [[{ t: 'str', v: 'a' }, num(1)], [{ t: 'bool', v: true }, { t: 'none', v: null }]],
    }])} />);
    const chips = [...container.querySelectorAll('.vz-chip')].map((c) => c.textContent);
    expect(chips).toEqual(["'a'→1", 'True→None']);
    expect(container.textContent).toContain('+3 more');
  });

  test('the returned value is marked is-returned', () => {
    const { container } = render(<Stage scene={scene([], { returned: { t: 'list', items: [num(1), num(2)] } })} />);
    const ret = container.querySelector('.is-returned')!;
    expect(ret.textContent).toContain('[1, 2]');
  });

  test("the stage's label is the scene caption", () => {
    render(<Stage scene={scene([arrayItem([1])], { caption: 'Line 5 · l = 0' })} />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Line 5 · l = 0');
  });

  test('with motion allowed, changes pulse and pointers slide', () => {
    stubReducedMotion(false);
    const { container } = render(<Stage scene={scene([arrayItem([1, 2], true), treeItem])} />);
    expect(container.innerHTML).toContain('anim-');
    expect(container.innerHTML).toContain('vz-slide');
  });

  test('under reduced motion, nothing pulses or slides', () => {
    stubReducedMotion(true);
    const { container, rerender } = render(<Stage scene={scene([arrayItem([1, 2]), linkedItem, treeItem])} />);
    rerender(<Stage scene={scene([arrayItem([1, 3], true), { ...linkedItem, changed: true } as SceneItem, treeItem])} />);
    expect(container.querySelector('.is-changed')).not.toBeNull();
    expect(container.innerHTML).not.toContain('anim-');
    expect(container.innerHTML).not.toContain('vz-slide');
  });
});
