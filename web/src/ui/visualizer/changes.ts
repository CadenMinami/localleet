// Gold highlights for what changed this step. Which parts changed comes from the
// scene (worked out from the trace), so a step looks the same however you reach it.
// New cells and nodes also grow in when they first appear.
import { useRef } from 'preact/hooks';

/** True when the item changed but the scene names no single part, so the whole thing lights up. */
export function wholeChanged(changed: boolean, parts: readonly unknown[] | undefined): boolean {
  return changed && (parts === undefined || parts.length === 0);
}

/** The class string for one piece: gold when changed, plus the pulse if motion is fine. */
export function changeClass(marked: boolean, motion: boolean): string {
  if (!marked) return '';
  return motion ? ' is-changed anim-chalk' : ' is-changed';
}

/** A changed piece's key includes its text, so a fresh change remounts it and the pulse plays again. */
export function pulseKey(key: string, marked: boolean, text: string): string {
  return marked ? `${key}=${text}` : key;
}

/** Which of these keys weren't drawn last time, so they can grow in. Nothing counts
 *  as new on the first drawing, or when motion is off. */
export function useNewKeys(keys: readonly string[], motion: boolean): Set<string> {
  const seen = useRef<Set<string> | null>(null);
  const before = seen.current;
  const now = new Set(keys);
  seen.current = now;
  if (!motion || before === null) return new Set();
  return new Set(keys.filter((k) => !before.has(k)));
}

/** The grow-in class for a piece that wasn't there last step. */
export function growClass(isNew: boolean): string {
  return isNew ? ' anim-grow' : '';
}
