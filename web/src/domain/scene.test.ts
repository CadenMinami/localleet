import { buildScene, type SceneItem, type TraceSteps } from './scene';
import type { Frame, Heap, HeapNode, Step, Value } from './trace';

// Small builders so each test reads like the trace it describes.
const num = (v: number): Value => ({ t: 'num', v });
const str = (v: string): Value => ({ t: 'str', v });
const list = (...xs: number[]): Value => ({ t: 'list', items: xs.map(num) });
const lnode = (id: number): Value => ({ t: 'node', kind: 'list', id });
const tnode = (id: number): Value => ({ t: 'node', kind: 'tree', id });
const frame = (locals: Record<string, Value>, depth = 0, name = 'solve'): Frame => ({ name, depth, locals });
const step = (line: number, ...frames: Frame[]): Step => ({ line, event: 'line', frames });
const trace = (steps: Step[], heap: Heap[] = steps.map(() => ({}))): TraceSteps => ({ steps, heap });
const ln = (val: number, next: number | null): HeapNode => ({ kind: 'list', val: num(val), next });
const tn = (val: number, left: number | null, right: number | null): HeapNode =>
  ({ kind: 'tree', val: num(val), left, right });

const byName = (items: SceneItem[], name: string) => items.find((it) => it.name === name);

test('an int named like a pointer that fits a list becomes an arrow under it', () => {
  const s = buildScene(trace([step(5, frame({ nums: list(4, 5, 6), l: num(0), r: num(2) }))]), 0);
  expect(s.items.map((it) => it.name)).toEqual(['nums']);
  const nums = s.items[0];
  expect(nums.kind === 'array' && nums.pointers).toEqual([{ name: 'l', index: 0 }, { name: 'r', index: 2 }]);
});

test('a pointer goes on the first list it fits, by local order', () => {
  const s = buildScene(trace([step(1, frame({ a: list(1), b: list(1, 2, 3), i: num(2) }))]), 0);
  const a = byName(s.items, 'a');
  const b = byName(s.items, 'b');
  expect(a?.kind === 'array' && a.pointers).toEqual([]);
  expect(b?.kind === 'array' && b.pointers).toEqual([{ name: 'i', index: 2 }]);
});

test('ints that are out of range or not pointer-named stay scalars', () => {
  const s = buildScene(trace([step(1, frame({ nums: list(1, 2), total: num(1), i: num(2), j: num(-1) }))]), 0);
  expect(s.items.map((it) => [it.kind, it.name])).toEqual([
    ['array', 'nums'], ['scalar', 'total'], ['scalar', 'i'], ['scalar', 'j'],
  ]);
});

test('two variables on one linked list label it once instead of drawing two copies', () => {
  // cur is listed before head but sits mid-list; head still draws the chain.
  const heap: Heap = { '1': ln(1, 2), '2': ln(2, 3), '3': ln(3, null) };
  const s = buildScene(trace([step(1, frame({ cur: lnode(2), head: lnode(1), prev: lnode(1) }))], [heap]), 0);
  expect(s.items).toHaveLength(1);
  const it = s.items[0];
  expect(it.kind).toBe('linked');
  if (it.kind !== 'linked') return;
  expect(it.name).toBe('head');
  expect(it.nodes.map((n) => n.id)).toEqual([1, 2, 3]);
  expect(it.pointers).toEqual([{ name: 'cur', id: 2 }, { name: 'head', id: 1 }, { name: 'prev', id: 1 }]);
});

test('a cyclic linked list stops at the repeat and says where it loops', () => {
  const heap: Heap = { '1': ln(1, 2), '2': ln(2, 3), '3': ln(3, 2) };
  const s = buildScene(trace([step(1, frame({ slow: lnode(1), fast: lnode(3) }))], [heap]), 0);
  expect(s.items).toHaveLength(1);
  const it = s.items[0];
  if (it.kind !== 'linked') throw new Error('expected linked');
  expect(it.nodes.map((n) => n.id)).toEqual([1, 2, 3]);
  expect(it.loopsTo).toBe(2);
  expect(it.pointers).toEqual([{ name: 'slow', id: 1 }, { name: 'fast', id: 3 }]);
});

test('nodes missing from the heap (past the cap) are skipped, not a crash', () => {
  // List: 1 -> 2 -> (99 missing). Tree: 10 with a missing left child.
  const heap: Heap = { '1': ln(1, 2), '2': ln(2, 99), '10': tn(10, 77, null) };
  const s = buildScene(trace([step(1, frame({ head: lnode(1), root: tnode(10), gone: lnode(55) }))], [heap]), 0);
  const head = byName(s.items, 'head');
  const root = byName(s.items, 'root');
  const gone = byName(s.items, 'gone');
  expect(head?.kind === 'linked' && head.nodes.map((n) => n.id)).toEqual([1, 2]);
  expect(root?.kind === 'tree' && root.nodes.map((n) => n.id)).toEqual([10]);
  expect(root?.kind === 'tree' && root.edges).toEqual([]);
  expect(gone?.kind === 'linked' && gone.nodes).toEqual([]);
});

test('tree x comes from in-order position and depth from level', () => {
  //       1
  //      / \
  //     2   3
  //      \
  //       4
  const heap: Heap = { '1': tn(1, 2, 3), '2': tn(2, null, 4), '3': tn(3, null, null), '4': tn(4, null, null) };
  const s = buildScene(trace([step(1, frame({ root: tnode(1), node: tnode(4) }))], [heap]), 0);
  expect(s.items).toHaveLength(1);
  const t = s.items[0];
  if (t.kind !== 'tree') throw new Error('expected tree');
  const at = Object.fromEntries(t.nodes.map((n) => [n.id, [n.x, n.depth]]));
  expect(at).toEqual({ 2: [0, 1], 4: [1, 2], 1: [2, 0], 3: [3, 1] });
  expect(t.edges).toEqual(expect.arrayContaining([[1, 2], [2, 4], [1, 3]]));
  expect(t.edges).toHaveLength(3);
  expect(t.pointers).toEqual([{ name: 'root', id: 1 }, { name: 'node', id: 4 }]);
});

test('changed compares each variable with the same frame one step back', () => {
  const heap0: Heap = { '1': ln(1, 2), '2': ln(2, null) };
  const heap1: Heap = { '1': ln(1, 2), '2': ln(9, null) }; // a node deep in the list changed value
  const t = trace([
    step(1, frame({ nums: list(1, 2), d: { t: 'dict', entries: [] }, x: num(1), head: lnode(1) })),
    step(2, frame({ nums: list(1, 3), d: { t: 'dict', entries: [] }, x: num(1), head: lnode(1), y: num(0) })),
  ], [heap0, heap1]);
  const first = buildScene(t, 0);
  expect(first.items.every((it) => !it.changed)).toBe(true);
  const s = buildScene(t, 1);
  const changed = Object.fromEntries(s.items.map((it) => [it.name, it.changed]));
  expect(changed).toEqual({ nums: true, d: false, x: false, head: true, y: true });
});

test('a fresh call (frame not there one step back) marks nothing changed', () => {
  const t = trace([
    step(1, frame({ n: num(3) })),
    step(7, frame({ n: num(3) }), frame({ n: num(2) }, 1, 'dfs')),
  ]);
  expect(buildScene(t, 1).items.map((it) => it.changed)).toEqual([false]);
});

test('frameDepth shows a lower frame, and defaults to the innermost', () => {
  const t = trace([step(4, frame({ a: num(1) }, 0, 'outer'), frame({ b: num(2) }, 1, 'dfs'))]);
  const top = buildScene(t, 0);
  expect(top.shownDepth).toBe(1);
  expect(top.items.map((it) => it.name)).toEqual(['b']);
  expect(top.frames).toEqual([{ name: 'outer', depth: 0 }, { name: 'dfs', depth: 1 }]);
  const low = buildScene(t, 0, 0);
  expect(low.shownDepth).toBe(0);
  expect(low.items.map((it) => it.name)).toEqual(['a']);
});

test('caption lists changed scalars first, at most 4', () => {
  const t = trace([
    step(4, frame({ nums: list(1, 2, 3), a: num(1), b: num(1), c: str('x'), l: num(0), r: num(2) })),
    step(5, frame({ nums: list(1, 2, 3), a: num(1), b: num(1), c: str('y'), l: num(1), r: num(2), z: { t: 'bool', v: true } })),
  ]);
  expect(buildScene(t, 0).caption).toBe("Line 4 · a = 1, b = 1, c = 'x', l = 0");
  expect(buildScene(t, 1).caption).toBe("Line 5 · c = 'y', l = 1, z = True, a = 1");
});

test('return and exception steps carry the returned value and error', () => {
  const t = trace([
    { line: 3, event: 'return', frames: [frame({})], returned: num(7) },
    { line: 4, event: 'exception', frames: [frame({})], error: 'ZeroDivisionError: division by zero' },
  ]);
  expect(buildScene(t, 0).returned).toEqual(num(7));
  expect(buildScene(t, 1).error).toBe('ZeroDivisionError: division by zero');
  expect(buildScene(t, 1).caption).toBe('Line 4');
});
