// Placing pointer labels (l, r, slow, fast...) along a row of slots.

export interface Placed {
  name: string;
  /** Which slot it sits at. */
  slot: number;
  /** Which lane, when several pointers share a slot: 0 is nearest the slot. */
  lane: number;
}

/** Gives each pointer a slot and a lane, so two pointers on one cell stack instead of overlapping. */
export function placePointers(pointers: { name: string; slot: number }[]): Placed[] {
  const used = new Map<number, number>();
  return pointers.map(({ name, slot }) => {
    const lane = used.get(slot) ?? 0;
    used.set(slot, lane + 1);
    return { name, slot, lane };
  });
}

/** CSS transform for a pointer: across by slot width, and down (or up) by lane. */
export function slideTo(slot: number, lane: number, slotVar: string, up = false): string {
  const y = `${up ? -lane : lane} * var(--vz-lane)`;
  return `translate(calc(${slot} * var(${slotVar})), calc(${y}))`;
}

/** The slot of a pointer that moved since last drawing, to scroll to. Nothing on the first
 *  drawing, and nothing while any pointer is still on screen (so the row doesn't swing about). */
export function movedPointer(
  before: ReadonlyMap<string, number> | null,
  now: { name: string; slot: number }[],
  onScreen: (slot: number) => boolean,
): number | null {
  if (!before || now.some((p) => onScreen(p.slot))) return null;
  return now.find((p) => before.get(p.name) !== p.slot)?.slot ?? null;
}

/** Where to scroll a strip so a cell is in view: null if it already is, else centred on it. */
export function followScroll(cellLeft: number, cellWidth: number, scrollLeft: number, viewWidth: number): number | null {
  if (cellLeft >= scrollLeft && cellLeft + cellWidth <= scrollLeft + viewWidth) return null;
  return Math.max(0, cellLeft + cellWidth / 2 - viewWidth / 2);
}
