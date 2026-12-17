// A list drawn as a row of boxes with their index underneath, and pointer
// arrows (l, r, mid...) under the cell they point at.
import type { SceneItem } from '../../domain/scene';
import { changeClass, pulseKey, wholeChanged } from './changes';
import { clip, formatValue } from './format';
import { placePointers, slideTo } from './pointers';

type ArrayItem = Extract<SceneItem, { kind: 'array' }>;

export function ArrayView({ item, motion }: { item: ArrayItem; motion: boolean }) {
  const texts = item.cells.map(formatValue);
  const cells = new Set(item.changed ? item.changedCells : []);
  // A pointer may sit one past the end (r = len); anything further is pinned there.
  const placed = placePointers(item.pointers.map((p) => ({
    name: p.name, slot: Math.min(Math.max(p.index, 0), item.cells.length),
  })));
  const lanes = Math.max(1, ...placed.map((p) => p.lane + 1));

  return (
    <div class={`vz-item vz-array${changeClass(wholeChanged(item.changed, item.changedCells), motion)}`}>
      <div class="vz-label">{item.name}</div>
      <div class="vz-scroll">
        <div class="vz-track">
          <div class="vz-cells">
            {texts.map((text, i) => {
              const marked = cells.has(i);
              return (
                <div key={pulseKey(String(i), marked, text)} class={`vz-cell${changeClass(marked, motion)}`}>
                  <span class="vz-cell-val" title={text}>{clip(text, 6)}</span>
                  <span class="vz-cell-index">{i}</span>
                </div>
              );
            })}
            {item.more ? <div class="vz-more">+{item.more} more</div> : null}
          </div>
          {placed.length > 0 && (
            <div class="vz-pointer-row" style={{ '--vz-lanes': lanes }}>
              {placed.map((p) => (
                <span
                  key={p.name}
                  class={`vz-pointer${motion ? ' vz-slide' : ''}`}
                  data-index={p.slot}
                  style={{ transform: slideTo(p.slot, p.lane, '--vz-slot') }}
                >
                  <span class="vz-pointer-tip" aria-hidden="true">↑</span>{p.name}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
