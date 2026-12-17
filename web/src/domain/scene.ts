// Turns one recorded step into a "scene": what the stage should draw for one frame.
// Pure logic, no UI. The Visualize tab renders whatever this returns.
import { POINTER_NAMES } from './pointerTargets';
import type { Frame, Heap, HeapNode, Step, TraceResult, Value } from './trace';

/** A trace that actually recorded steps (not a load error or design problem). */
export type TraceSteps = Extract<TraceResult, { steps: Step[] }>;

export type ArrayPointer = { name: string; index: number };
export type NodePointer = { name: string; id: number };

export type SceneItem = { changed: boolean } & (
  | { kind: 'array'; name: string; cells: Value[]; more?: number; pointers: ArrayPointer[]; changedCells?: number[] }
  | { kind: 'map'; name: string; entries: [Value, Value][]; more?: number; changedKeys?: string[] }
  | { kind: 'set'; name: string; items: Value[]; more?: number; changedKeys?: string[] }
  | { kind: 'scalar'; name: string; value: Value }
  // `loopsTo` is set when the chain cycles back to an earlier node (fast/slow problems).
  | { kind: 'linked'; name: string; nodes: { id: number; val: Value }[]; pointers: NodePointer[]; loopsTo?: number;
      changedNodes?: number[] }
  | { kind: 'tree'; name: string; nodes: { id: number; val: Value; x: number; depth: number }[];
      edges: [number, number][]; pointers: NodePointer[]; changedNodes?: number[] }
);
// The changed* lists say which parts changed since one step back (cell indexes, map keys
// as JSON of the key Value, set items as JSON, node ids). They are only set when the item
// changed and existed one step back; an empty list means "changed, but no one part to point at".

export interface Scene {
  line: number;
  frames: { name: string; depth: number }[];
  shownDepth: number;
  items: SceneItem[];
  returned?: Value;
  error?: string;
  caption: string;
}

const CAPTION_MAX = 4;

type NodeValue = Extract<Value, { t: 'node' }>;
type Structure = Extract<SceneItem, { kind: 'linked' | 'tree' }>;

/** Pointer name -> sequences the code indexes with it (from pointerTargets), tried first. */
export type PointerHints = ReadonlyMap<string, readonly string[]>;

export function buildScene(result: TraceSteps, stepIndex: number, frameDepth?: number, hints?: PointerHints): Scene {
  const { steps } = result;
  if (steps.length === 0) return { line: 0, frames: [], shownDepth: 0, items: [], caption: '' };
  const at = Math.min(Math.max(stepIndex, 0), steps.length - 1);
  const step = steps[at];
  const heap = result.heap[at] ?? {};

  // Default to the innermost frame; an unknown depth falls back to it too.
  const innermost = step.frames[step.frames.length - 1];
  const frame = step.frames.find((f) => f.depth === frameDepth) ?? innermost;
  const shownDepth = frame?.depth ?? 0;
  const locals = frame?.locals ?? {};

  // The same call one step back. A fresh call has none, so nothing in it counts as changed.
  const prevFrame = at > 0 ? sameFrame(steps[at - 1].frames, frame) : undefined;
  const prevHeap = result.heap[at - 1] ?? {};
  const changed = (name: string): boolean => {
    if (!prevFrame) return false;
    const before = prevFrame.locals[name];
    if (before === undefined) return true;
    return snapshot(before, prevHeap) !== snapshot(locals[name], heap);
  };

  const scene: Scene = {
    line: step.line,
    frames: step.frames.map((f) => ({ name: f.name, depth: f.depth })),
    shownDepth,
    items: buildItems(locals, heap, changed, hints),
    caption: caption(step.line, locals, changed),
  };
  if (prevFrame) for (const item of scene.items) if (item.changed) markParts(item, prevFrame.locals[item.name], prevHeap, heap);
  if (step.returned !== undefined) scene.returned = step.returned;
  if (step.error !== undefined) scene.error = step.error;
  return scene;
}

/** Fills in which parts of a changed item differ from `before` (its value one step back). */
function markParts(item: SceneItem, before: Value | undefined, prevHeap: Heap, heap: Heap): void {
  if (!before) return;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (item.kind === 'array' && (before.t === 'list' || before.t === 'str')) {
    const old = before.t === 'list' ? before.items : letters(before);
    item.changedCells = item.cells.flatMap((v, i) => (same(v, old[i]) ? [] : [i]));
  } else if (item.kind === 'map' && before.t === 'dict') {
    const old = new Map(before.entries.map(([k, v]) => [JSON.stringify(k), JSON.stringify(v)]));
    item.changedKeys = item.entries.map(([k]) => JSON.stringify(k))
      .filter((k, i) => old.get(k) !== JSON.stringify(item.entries[i][1]));
  } else if (item.kind === 'set' && before.t === 'set') {
    const old = new Set(before.items.map((v) => JSON.stringify(v)));
    item.changedKeys = item.items.map((v) => JSON.stringify(v)).filter((k) => !old.has(k));
  } else if ((item.kind === 'linked' || item.kind === 'tree') && before.t === 'node') {
    // A node counts as changed when its value or its links differ from one step back.
    item.changedNodes = item.nodes.map((n) => n.id).filter((id) => !same(heap[String(id)], prevHeap[String(id)]));
  }
}

function sameFrame(frames: Frame[], frame: Frame | undefined): Frame | undefined {
  if (!frame) return undefined;
  return frames.find((f) => f.depth === frame.depth && f.name === frame.name);
}

function buildItems(locals: Record<string, Value>, heap: Heap, changed: (name: string) => boolean,
  hints?: PointerHints): SceneItem[] {
  const names = Object.keys(locals);
  const items: SceneItem[] = [];
  const arrays = new Map<string, Extract<SceneItem, { kind: 'array' }>>();

  // Which int variables become pointers, and on which list.
  const pointerOf = new Map<string, string>();
  for (const name of names) {
    const v = locals[name];
    if (v.t !== 'num' || !POINTER_NAMES.has(name) || !Number.isInteger(v.v)) continue;
    // Lists first; failing that, a string, so pointers can walk its letters. An index inside
    // one wins; only then may it sit one past the end (r = len(nums)) of a non-empty one,
    // so `i = 0` next to an empty `res = []` still goes on the list it really indexes.
    const length = (n: string, kind: 'list' | 'str') => {
      const l = locals[n];
      return l.t !== kind ? -1 : l.t === 'list' ? l.items.length : letters(l).length;
    };
    const inside = (n: string, kind: 'list' | 'str') => v.v >= 0 && v.v < length(n, kind);
    // (Not on a cut-short value: its last drawn cell isn't its real end.)
    const atEnd = (n: string, kind: 'list' | 'str') => v.v > 0 && v.v === length(n, kind) && !cutShort(locals[n]);
    const fits = (n: string, at: typeof inside) => n in locals && (at(n, 'list') || at(n, 'str'));
    // Sequences the code indexes with this name come first, in the order the code uses them.
    const hinted = hints?.get(name) ?? [];
    const list = hinted.find((n) => fits(n, inside)) ?? hinted.find((n) => fits(n, atEnd))
      ?? names.find((n) => inside(n, 'list')) ?? names.find((n) => inside(n, 'str'))
      ?? names.find((n) => atEnd(n, 'list')) ?? names.find((n) => atEnd(n, 'str'));
    if (list) pointerOf.set(name, list);
  }
  const pointedInto = new Set(pointerOf.values());

  const nodeVars = names.filter((n) => locals[n].t === 'node');
  const reach = new Map(nodeVars.map((n) => [n, reachable(heap, (locals[n] as NodeValue).id)]));
  // Each drawing remembers the id it started from, so a root missing from the heap still gets its label.
  const structures = new Map<Structure, number>();
  const holderOf = (id: number) => [...structures].find(([s, root]) => root === id || s.nodes.some((n) => n.id === id))?.[0];

  for (const name of names) {
    const v = locals[name];
    const c = changed(name);
    if (v.t === 'list' || (v.t === 'str' && pointedInto.has(name))) {
      const cells = v.t === 'list' ? v.items : letters(v);
      const item: SceneItem = { kind: 'array', name, cells, pointers: [], changed: c };
      if (v.more !== undefined) item.more = v.more;
      arrays.set(name, item);
      items.push(item);
    } else if (v.t === 'dict') {
      items.push({ kind: 'map', name, entries: v.entries, changed: c, ...(v.more !== undefined && { more: v.more }) });
    } else if (v.t === 'set') {
      items.push({ kind: 'set', name, items: v.items, changed: c, ...(v.more !== undefined && { more: v.more }) });
    } else if (v.t === 'node') {
      // Skip if it's already drawn, or if another variable's chain reaches it (that one draws).
      if (holderOf(v.id)) continue;
      const covered = nodeVars.some((u) => u !== name && reach.get(u)!.has(v.id)
        && !reach.get(name)!.has((locals[u] as NodeValue).id));
      if (covered) continue;
      const s = drawStructure(name, v, heap, c);
      structures.set(s, v.id);
      items.push(s);
    } else if (!pointerOf.has(name)) {
      items.push({ kind: 'scalar', name, value: v, changed: c });
    }
  }

  // Attach labels in local order, so the stage reads the same way the code does.
  for (const name of names) {
    const v = locals[name];
    const list = pointerOf.get(name);
    if (list && v.t === 'num') arrays.get(list)!.pointers.push({ name, index: v.v });
    if (v.t === 'node') holderOf(v.id)?.pointers.push({ name, id: v.id });
  }
  return items;
}

function cutShort(v: Value): boolean {
  return (v.t === 'list' || v.t === 'str') && (v.more ?? 0) > 0;
}

/** A string's letters as one-letter string values (by code point, like Python indexes them). */
function letters(v: Extract<Value, { t: 'str' }>): Value[] {
  return [...v.v].map((ch) => ({ t: 'str', v: ch }));
}

/** Every node id reachable from `id` that is in the heap. Stops on repeats, so cycles are safe. */
function reachable(heap: Heap, id: number): Set<number> {
  const seen = new Set<number>();
  const todo = [id];
  while (todo.length) {
    const cur = todo.pop()!;
    const node = heap[String(cur)];
    if (seen.has(cur) || !node) continue;
    seen.add(cur);
    if (node.kind === 'list') { if (node.next !== null) todo.push(node.next); }
    else for (const child of [node.left, node.right]) if (child !== null) todo.push(child);
  }
  return seen;
}

function drawStructure(name: string, v: NodeValue, heap: Heap, changed: boolean): Structure {
  if (v.kind === 'list') {
    const nodes: { id: number; val: Value }[] = [];
    const seen = new Set<number>();
    let cur: number | null = v.id;
    let loopsTo: number | undefined;
    while (cur !== null) {
      const node: HeapNode | undefined = heap[String(cur)];
      if (!node || node.kind !== 'list') break; // past the node cap: draw what's there
      if (seen.has(cur)) { loopsTo = cur; break; }
      seen.add(cur);
      nodes.push({ id: cur, val: node.val });
      cur = node.next;
    }
    return { kind: 'linked', name, nodes, pointers: [], changed, ...(loopsTo !== undefined && { loopsTo }) };
  }

  // Tree: in-order walk gives x, recursion depth gives the level.
  const nodes: { id: number; val: Value; x: number; depth: number }[] = [];
  const edges: [number, number][] = [];
  const seen = new Set<number>();
  const walk = (id: number, depth: number): void => {
    const node = heap[String(id)];
    if (!node || node.kind !== 'tree' || seen.has(id)) return;
    seen.add(id);
    const hasChild = (c: number | null): c is number => c !== null && !!heap[String(c)] && !seen.has(c);
    if (hasChild(node.left)) { edges.push([id, node.left]); walk(node.left, depth + 1); }
    nodes.push({ id, val: node.val, x: nodes.length, depth });
    if (hasChild(node.right)) { edges.push([id, node.right]); walk(node.right, depth + 1); }
  };
  walk(v.id, 0);
  return { kind: 'tree', name, nodes, edges, pointers: [], changed };
}

/** A string that is equal for two values exactly when they'd draw the same. */
function snapshot(v: Value | undefined, heap: Heap): string {
  if (!v) return '';
  if (v.t !== 'node') return JSON.stringify(v);
  const ids = [...reachable(heap, v.id)].sort((a, b) => a - b);
  return JSON.stringify([v, ids.map((id) => [id, heap[String(id)]])]);
}

function caption(line: number, locals: Record<string, Value>, changed: (name: string) => boolean): string {
  const scalars = Object.keys(locals).filter((n) => ['num', 'str', 'bool', 'none', 'other'].includes(locals[n].t));
  const ordered = [...scalars.filter(changed), ...scalars.filter((n) => !changed(n))].slice(0, CAPTION_MAX);
  if (ordered.length === 0) return `Line ${line}`;
  return `Line ${line} · ${ordered.map((n) => `${n} = ${show(locals[n])}`).join(', ')}`;
}

/** Python-style text for a scalar, as the code would print it. */
function show(v: Value): string {
  switch (v.t) {
    case 'num': return String(v.v);
    case 'str': return `'${v.v}${v.more ? '…' : ''}'`;
    case 'bool': return v.v ? 'True' : 'False';
    case 'none': return 'None';
    case 'other': return v.repr;
    default: return '…';
  }
}
