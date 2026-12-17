// Works out which parts of a drawn thing changed since the last frame, so only
// those light up gold. The scene only says "this variable changed"; this finds where.
import { useRef } from 'preact/hooks';

export interface Marks {
  /** Nothing was drawn before, so the whole thing counts as changed. */
  all: boolean;
  /** Keys (cell index, node id, map key) whose value is new or different. */
  keys: Set<string>;
  /** Goes up on every new change, so a pulse can restart even on the same cell. */
  stamp: number;
}

const NONE: Marks = { all: false, keys: new Set(), stamp: 0 };

/** `parts` is [key, text] for each piece; `changed` is the scene's flag for the item. */
export function useChanges(parts: [string, string][], changed: boolean): Marks {
  const last = useRef<{ sig: string; byKey: Map<string, string>; marks: Marks } | null>(null);
  const sig = JSON.stringify(parts);
  const prev = last.current;

  // Same picture as last render (e.g. a parent re-rendered): keep the same marks.
  if (prev && prev.sig === sig && changed) return prev.marks;

  const byKey = new Map(parts);
  const stamp = (prev?.marks.stamp ?? 0) + 1;
  let marks: Marks = { ...NONE, stamp: prev?.marks.stamp ?? 0 };
  if (changed && !prev) {
    marks = { all: true, keys: new Set(), stamp };
  } else if (changed && prev) {
    const keys = new Set(parts.filter(([k, text]) => prev.byKey.get(k) !== text).map(([k]) => k));
    // Changed but nothing visibly moved (e.g. a deeper field): light up the whole thing.
    marks = { all: keys.size === 0, keys, stamp };
  }
  last.current = { sig, byKey, marks };
  return marks;
}

/** The class string for one piece: gold when changed, plus the pulse if motion is fine. */
export function changeClass(marked: boolean, motion: boolean): string {
  if (!marked) return '';
  return motion ? ' is-changed anim-chalk' : ' is-changed';
}

/** A key that changes with each new change, so the pulse animation plays again. */
export function pulseKey(key: string, marked: boolean, marks: Marks): string {
  return marked ? `${key}@${marks.stamp}` : key;
}
