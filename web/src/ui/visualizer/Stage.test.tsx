import { render, screen } from '@testing-library/preact';
import { Stage } from './Stage';
import type { Scene, SceneItem } from '../../domain/scene';
import { buildScene, type TraceSteps } from '../../domain/scene';
import type { Frame, Step, Value } from '../../domain/trace';

const num = (v: number): Value => ({ t: 'num', v });
const list = (...xs: number[]): Value => ({ t: 'list', items: xs.map(num) });
const frame = (locals: Record<string, Value>): Frame => ({ name: 'solve', depth: 0, locals });
const step = (line: number, ...frames: Frame[]): Step => ({ line, event: 'line', frames });
const trace = (steps: Step[]): TraceSteps => ({ steps, heap: steps.map(() => ({})) });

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

  test('a pointer one past the end draws as an arrow just after the last cell', () => {
    const t = trace([step(1, frame({ nums: list(4, 5, 6), r: num(3) }))]);
    const { container } = render(<Stage scene={buildScene(t, 0)} />);
    const pointer = container.querySelector('.vz-pointer')!;
    expect(pointer.textContent).toContain('r');
    expect(pointer.getAttribute('data-index')).toBe('3');
    expect(container.querySelectorAll('.vz-cell')).toHaveLength(3);
    expect(container.querySelector('.vz-scalar')).toBeNull();
  });

  // Marks come from the trace, so the same step looks the same however you got to it.
  test('changed cells follow the step, not what was drawn before (jump and scrub back)', () => {
    const t = trace([
      step(1, frame({ nums: list(1, 2, 3) })),
      step(2, frame({ nums: list(5, 2, 3) })),
      step(3, frame({ nums: list(5, 6, 3) })),
      step(4, frame({ nums: list(5, 6, 7) })),
    ]);
    const marked = (c: Element) => [...c.querySelectorAll('.vz-cell')].map((el) => el.classList.contains('is-changed'));
    const { container, rerender } = render(<Stage scene={buildScene(t, 0)} />);
    expect(marked(container)).toEqual([false, false, false]);
    rerender(<Stage scene={buildScene(t, 3)} />); // jump forward
    expect(marked(container)).toEqual([false, false, true]);
    rerender(<Stage scene={buildScene(t, 1)} />); // scrub back
    expect(marked(container)).toEqual([true, false, false]);
    expect(container.querySelector('.vz-array')!.classList.contains('is-changed')).toBe(false);
  });

  test('a freshly mounted stage marks only the changed cell', () => {
    const t = trace([step(1, frame({ nums: list(1, 2) })), step(2, frame({ nums: list(1, 4) }))]);
    const { container } = render(<Stage scene={buildScene(t, 1)} />);
    const cells = [...container.querySelectorAll('.vz-cell')].map((el) => el.classList.contains('is-changed'));
    expect(cells).toEqual([false, true]);
    expect(container.querySelector('.vz-array')!.classList.contains('is-changed')).toBe(false);
  });

  test('a changed item seen for the first time is marked changed as a whole', () => {
    const { container } = render(<Stage scene={scene([{ kind: 'scalar', name: 'x', value: num(5), changed: true }])} />);
    expect(container.querySelector('.vz-scalar')!.classList.contains('is-changed')).toBe(true);
    expect(container.querySelector('.vz-scalar .vz-name')!.textContent).toBe('x');
    expect(container.querySelector('.vz-scalar .vz-value')!.textContent).toBe('5');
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

  test('an empty list shows [] like an empty map shows {}', () => {
    const { container } = render(<Stage scene={scene([{ kind: 'array', name: 'result', cells: [], pointers: [], changed: false }])} />);
    expect(container.querySelector('.vz-array')!.textContent).toBe('result[]');
  });

  test('a tree draws 3 circles and 2 edges', () => {
    const { container } = render(<Stage scene={scene([treeItem])} />);
    expect(container.querySelectorAll('circle')).toHaveLength(3);
    expect(container.querySelectorAll('line')).toHaveLength(2);
  });

  test('maps draw key tiles with their value beside them, with +N more', () => {
    const { container } = render(<Stage scene={scene([{
      kind: 'map', name: 'seen', changed: false, more: 3,
      entries: [[{ t: 'str', v: 'a' }, num(1)], [{ t: 'bool', v: true }, { t: 'none', v: null }]],
    }])} />);
    const chips = [...container.querySelectorAll('.vz-chip')].map((c) =>
      [c.querySelector('.vz-chip-key')!.textContent, c.querySelector('.vz-chip-val')!.textContent]);
    expect(chips).toEqual([["'a'", '1'], ['True', 'None']]);
    expect(container.textContent).toContain('+3 more');
  });

  test('the returned value is marked is-returned, a list as one green tile per item', () => {
    const { container } = render(<Stage scene={scene([], { returned: { t: 'list', items: [num(1), num(2)] } })} />);
    const ret = container.querySelector('.is-returned')!;
    expect(ret.textContent).toBe('return[1,2]');
    expect([...ret.querySelectorAll('.vz-return-tile')].map((t) => t.textContent)).toEqual(['1', '2']);
  });

  test("the stage's label is the scene caption", () => {
    render(<Stage scene={scene([arrayItem([1])], { caption: 'Line 5 · l = 0' })} />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Line 5 · l = 0');
  });

  test('with motion allowed, changes pulse and pointers slide', () => {
    stubReducedMotion(false);
    const { container } = render(<Stage scene={scene([{ ...arrayItem([1, 2], true), changedCells: [0] } as SceneItem, treeItem])} />);
    expect(container.innerHTML).toContain('anim-');
    expect(container.innerHTML).toContain('vz-slide');
  });

  test('new cells and nodes grow in; ones already drawn and the first picture do not', () => {
    stubReducedMotion(false);
    const longer = (item: SceneItem, extra: object) => ({ ...item, ...extra }) as SceneItem;
    const { container, rerender } = render(<Stage scene={scene([arrayItem([1, 2]), linkedItem, treeItem])} />);
    expect(container.querySelector('.anim-grow')).toBeNull();

    rerender(<Stage scene={scene([
      arrayItem([1, 2, 5]),
      longer(linkedItem, { nodes: [...(linkedItem as { nodes: object[] }).nodes, { id: 4, val: num(4) }] }),
      longer(treeItem, { nodes: [...(treeItem as { nodes: object[] }).nodes, { id: 5, val: num(4), x: 3, depth: 2 }] }),
    ])} />);
    const grown = [...container.querySelectorAll('.anim-grow')];
    expect(grown.map((el) => el.textContent)).toEqual(['52', '4', '44']);

    // Drawing the same picture again grows nothing more.
    rerender(<Stage scene={scene([
      arrayItem([1, 2, 5]),
      longer(linkedItem, { nodes: [...(linkedItem as { nodes: object[] }).nodes, { id: 4, val: num(4) }] }),
      longer(treeItem, { nodes: [...(treeItem as { nodes: object[] }).nodes, { id: 5, val: num(4), x: 3, depth: 2 }] }),
    ])} />);
    expect(container.querySelector('.anim-grow')).toBeNull();
  });

  test('under reduced motion, new cells appear without growing', () => {
    stubReducedMotion(true);
    const { container, rerender } = render(<Stage scene={scene([arrayItem([1])])} />);
    rerender(<Stage scene={scene([arrayItem([1, 2])])} />);
    expect(container.querySelectorAll('.vz-cell')).toHaveLength(2);
    expect(container.querySelector('.anim-grow')).toBeNull();
  });

  test('under reduced motion, nothing pulses or slides', () => {
    stubReducedMotion(true);
    const { container, rerender } = render(<Stage scene={scene([arrayItem([1, 2]), linkedItem, treeItem])} />);
    rerender(<Stage scene={scene([{ ...arrayItem([1, 3], true), changedCells: [1] } as SceneItem,
      { ...linkedItem, changed: true, changedNodes: [2] } as SceneItem, { ...treeItem, changed: true, changedNodes: [3] } as SceneItem])} />);
    expect(container.querySelectorAll('.is-changed').length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector('.is-changed')).not.toBeNull();
    expect(container.innerHTML).not.toContain('anim-');
    expect(container.innerHTML).not.toContain('vz-slide');
  });

  test('clipped values can be read in full: a title on boxes, <title> in the tree', () => {
    const long: Value = { t: 'str', v: 'abcdefghij' };
    const { container } = render(<Stage scene={scene([
      { kind: 'array', name: 'words', cells: [long], pointers: [], changed: false },
      { ...linkedItem, nodes: [{ id: 1, val: long }] } as SceneItem,
      { ...treeItem, nodes: [{ id: 1, val: long, x: 0, depth: 0 }], edges: [] } as SceneItem,
    ])} />);
    expect(container.querySelector('.vz-cell-val')!.getAttribute('title')).toBe("'abcdefghij'");
    expect(container.querySelector('.vz-node')!.getAttribute('title')).toBe("'abcdefghij'");
    expect(container.querySelector('.vz-tree-node title')!.textContent).toBe("'abcdefghij'");
  });

  test('screen readers get a full description of every item, the return value and errors', () => {
    render(<Stage scene={scene(
      [arrayItem([4, 1, 7]), linkedItem, treeItem, { kind: 'scalar', name: 'x', value: num(5), changed: false }],
      { returned: { t: 'bool', v: true }, error: 'IndexError: list index out of range' },
    )} />);
    const stage = screen.getByRole('img');
    const id = stage.getAttribute('aria-describedby')!;
    const text = document.getElementById(id)!.textContent!;
    expect(text).toContain('nums = [4, 1, 7]');
    expect(text).toContain('l at index 0');
    expect(text).toContain('head: 1 → 2 → 3');
    expect(text).toContain('root: tree, in order 1, 2, 3');
    expect(text).toContain('x = 5');
    expect(text).toContain('Returned True');
    expect(text).toContain('IndexError: list index out of range');
  });

  // Every drawn piece carries the address the animation layer uses to find it.
  describe('addresses', () => {
    const addressed = (): Scene => scene([
      { kind: 'scalar', name: 'n', value: num(5), changed: false },
      { kind: 'array', name: 'nums', cells: [num(2), num(7)], pointers: [{ name: 'i', index: 1 }], changed: false },
      { kind: 'map', name: 'seen', entries: [[num(3), num(0)]], changed: false },
      { kind: 'set', name: 'used', items: [{ t: 'str', v: 'a' }], changed: false },
    ], { returned: list(0, 1) });
    const at = (c: Element, key: string) => c.querySelector(`[data-vz="${key}"]`);

    test('scalars, boxes, indexes, pointers, map entries, drawings and the return all have a data-vz', () => {
      const { container } = render(<Stage scene={addressed()} />);
      for (const key of ['var:n', 'cell:nums:0', 'cell:nums:1', 'index:nums:0', 'pointer:nums:i',
        'key:seen:3', 'value:seen:3', 'whole:seen', 'whole:nums', 'key:used:\'a\'', 'whole:used', 'return', 'return:0', 'return:1']) {
        expect(at(container, key), key).not.toBeNull();
      }
      expect(at(container, 'var:n')!.textContent).toContain('5');
      expect(at(container, 'cell:nums:1')!.textContent).toBe('7');
      expect(at(container, 'index:nums:0')!.textContent).toBe('0');
      expect(at(container, 'pointer:nums:i')!.textContent).toContain('i');
      expect(at(container, 'key:seen:3')!.textContent).toBe('3');
      expect(at(container, 'value:seen:3')!.textContent).toBe('0');
      expect(at(container, 'return:1')!.textContent).toBe('1');
    });

    test('a returned plain value is one tile on the return area', () => {
      const { container } = render(<Stage scene={scene([], { returned: num(9) })} />);
      expect(at(container, 'return')!.textContent).toContain('9');
      expect(at(container, 'return:0')).toBeNull();
    });

    test('pieces named in hidden are laid out but not shown yet', () => {
      const { container } = render(<Stage scene={addressed()} hidden={new Set(['var:n', 'return:0'])} />);
      expect(at(container, 'var:n')!.classList.contains('vz-pending')).toBe(true);
      expect(at(container, 'return:0')!.classList.contains('vz-pending')).toBe(true);
      expect(at(container, 'cell:nums:0')!.classList.contains('vz-pending')).toBe(false);
      expect(container.querySelectorAll('.vz-pending')).toHaveLength(2);
    });

    test('the box a pointer is on is marked so it can lift', () => {
      const { container } = render(<Stage scene={addressed()} />);
      const here = [...container.querySelectorAll('.vz-cell')].map((c) => c.classList.contains('is-here'));
      expect(here).toEqual([false, true]);
    });
  });

  test('an empty caption still leaves the stage a label', () => {
    render(<Stage scene={scene([], { caption: '' })} />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBeTruthy();
  });
});
