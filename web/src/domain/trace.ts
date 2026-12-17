// The step-by-step recording judge/trace.py makes of a solution running on one example.
// These types mirror its JSON exactly; the Visualize tab plays the steps back.

/** One variable's value at one moment. Containers are cut short; `more` counts what was left out. */
export type Value =
  | { t: 'num'; v: number } // inf and nan arrive as 'other' instead
  | { t: 'str'; v: string; more?: number } // `more` = characters cut past the first 200
  | { t: 'bool'; v: boolean }
  | { t: 'none'; v: null }
  | { t: 'list'; items: Value[]; more?: number }
  | { t: 'dict'; entries: [Value, Value][]; more?: number }
  | { t: 'set'; items: Value[]; more?: number }
  // Points into that step's heap. Past the 64-node cap the id may be missing from the heap.
  | { t: 'node'; kind: 'list' | 'tree'; id: number }
  | { t: 'other'; repr: string };

export type HeapNode =
  | { kind: 'list'; val: Value; next: number | null }
  | { kind: 'tree'; val: Value; left: number | null; right: number | null };

/** Node id -> node. Keys are strings because JSON object keys always are. */
export type Heap = Record<string, HeapNode>;

/** One call on the stack. `depth` is its true depth, even when frames between were hidden. */
export interface Frame {
  name: string;
  depth: number;
  locals: Record<string, Value>;
}

export interface Step {
  line: number;
  event: 'line' | 'return' | 'exception';
  frames: Frame[];
  returned?: Value;
  error?: string;
  /** On deep recursion, how many middle frames were left out of `frames`. */
  hiddenFrames?: number;
}

/**
 * A recording (heap[i] belongs to steps[i]), a load error, or a design problem we can't trace.
 * `stopped` says the recording ended early: 'cap' after 2000 steps, 'size' once it held
 * too many values to send over quickly. Past each step's value budget, values arrive as
 * { t: 'other', repr: '…' } and lists are cut short with `more`.
 */
export type TraceResult =
  | { steps: Step[]; heap: Heap[]; stopped?: 'cap' | 'size'; error?: string }
  | { error: string }
  | { unsupported: 'design' };
