// How a recorded value reads on the stage: the way Python would print it.
// formatValue lives in the domain so pure logic can use it too; re-exported for the stage.
export { formatValue } from '../../domain/formatValue';

/** Shortens text to fit a small box, ending with "…" when cut. */
export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** The longest a value in an array box may be before it's cut with "…". */
export const CELL_CHARS = 8;
/** How many characters fit in a box at its normal width. */
const NARROW_CHARS = 4;

/** A CSS width for every box in one array, wide enough for its longest value.
 *  Null when the normal box already fits. All boxes share it so pointers still
 *  slide by whole boxes. 0.62 is how wide one code-font character is, in font sizes. */
export function cellWidth(texts: string[]): string | null {
  const widest = Math.max(0, ...texts.map((t) => Math.min(t.length, CELL_CHARS)));
  if (widest <= NARROW_CHARS) return null;
  return `calc(${widest} * 0.62 * var(--code-size) + 0.9rem)`;
}
