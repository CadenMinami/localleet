// A list drawn as a row of tiles with their index underneath, and pointer
// badges (l, r, mid...) under the tile they point at. The tile a pointer is on
// turns blue and lifts.
import { useEffect, useRef } from 'preact/hooks';
import type { SceneItem } from '../../domain/scene';
import { changeClass, growClass, pulseKey, useNewKeys, wholeChanged } from './changes';
import { CELL_CHARS, cellWidth, clip, formatValue } from './format';
import { addressOf, useHiddenPlaces } from './places';
import { followScroll, movedPointer, placePointers, slideTo } from './pointers';

type ArrayItem = Extract<SceneItem, { kind: 'array' }>;

export function ArrayView({ item, motion }: { item: ArrayItem; motion: boolean }) {
  const texts = item.cells.map(formatValue);
  const cells = new Set(item.changed ? item.changedCells : []);
  // A pointer may sit one past the end (r = len), drawn just after the last cell; the
  // scene never sends one further, but anything that did would be pinned there too.
  const placed = placePointers(item.pointers.map((p) => ({
    name: p.name, slot: Math.min(Math.max(p.index, 0), item.cells.length),
  })));
  // Long values (words, big numbers) get wider boxes instead of being cut off.
  const width = cellWidth(texts);
  const lanes = Math.max(1, ...placed.map((p) => p.lane + 1));
  const fresh = useNewKeys(texts.map((_, i) => String(i)), motion);
  const hidden = useHiddenPlaces();
  const here = new Set(placed.map((p) => p.slot));
  const whole = addressOf({ at: 'whole', name: item.name }, hidden);

  // On a phone a long row runs off screen. Once every pointer has left the view,
  // scroll the row (only the row, never the page) to the one that just moved.
  const strip = useRef<HTMLDivElement>(null);
  const lastSlots = useRef<Map<string, number> | null>(null);
  useEffect(() => {
    const before = lastSlots.current;
    lastSlots.current = new Map(placed.map((p) => [p.name, p.slot]));
    const el = strip.current;
    const cells = el?.querySelectorAll<HTMLElement>('.vz-cell');
    if (!el || !cells?.length) return;
    const cellAt = (slot: number) => cells[Math.min(slot, cells.length - 1)];
    const onScreen = (slot: number) =>
      followScroll(cellAt(slot).offsetLeft, cellAt(slot).offsetWidth, el.scrollLeft, el.clientWidth) === null;
    const slot = movedPointer(before, placed, onScreen);
    if (slot === null) return;
    const left = followScroll(cellAt(slot).offsetLeft, cellAt(slot).offsetWidth, el.scrollLeft, el.clientWidth);
    if (left !== null && typeof el.scrollTo === 'function') el.scrollTo({ left, behavior: motion ? 'smooth' : 'auto' });
  });

  return (
    <div class={`vz-item vz-array${changeClass(wholeChanged(item.changed, item.changedCells), motion)}${whole.pending}${width ? ' is-wide' : ''}`}
      data-vz={whole.key} style={width ? { '--vz-cell': width } : undefined}>
      <div class="vz-label">{item.name}</div>
      <div class="vz-scroll" ref={strip}>
        <div class="vz-track">
          <div class="vz-cells">
            {texts.map((text, i) => {
              const marked = cells.has(i);
              const box = addressOf({ at: 'cell', name: item.name, index: i }, hidden);
              const index = addressOf({ at: 'index', name: item.name, index: i }, hidden);
              return (
                <div key={pulseKey(String(i), marked, text)}
                  class={`vz-cell${changeClass(marked, motion)}${growClass(fresh.has(String(i)))}${here.has(i) ? ' is-here' : ''}`}>
                  <span class={`vz-cell-val${box.pending}`} data-vz={box.key} title={text}>{clip(text, CELL_CHARS)}</span>
                  <span class={`vz-cell-index${index.pending}`} data-vz={index.key}>{i}</span>
                </div>
              );
            })}
            {texts.length === 0 && !item.more && <span class="vz-empty">[]</span>}
            {item.more ? <div class="vz-more">+{item.more} more</div> : null}
          </div>
          {placed.length > 0 && (
            <div class="vz-pointer-row" style={{ '--vz-lanes': lanes }}>
              {placed.map((p) => {
                const at = addressOf({ at: 'pointer', name: item.name, pointer: p.name }, hidden);
                return (
                  <span
                    key={p.name}
                    class={`vz-pointer${motion ? ' vz-slide' : ''}${at.pending}`}
                    data-vz={at.key}
                    data-index={p.slot}
                    style={{ transform: slideTo(p.slot, p.lane, '--vz-slot') }}
                  >
                    <span class="vz-pointer-tip" aria-hidden="true" />
                    <span class="vz-pointer-name">{p.name}</span>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
