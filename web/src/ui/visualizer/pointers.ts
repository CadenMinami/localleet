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
