// A linked list drawn as nodes joined by arrows, with pointer names (head,
// slow, fast...) above the node they hold. A cycle ends in a loop-back marker.
import type { SceneItem } from '../../domain/scene';
import { changeClass, pulseKey, useChanges } from './changes';
import { clip, formatValue } from './format';
import { placePointers, slideTo } from './pointers';

type LinkedItem = Extract<SceneItem, { kind: 'linked' }>;

export function LinkedView({ item, motion }: { item: LinkedItem; motion: boolean }) {
  const texts = item.nodes.map((n) => formatValue(n.val));
  // Keyed by node id; the position is part of it so a rewired node counts as changed.
  const marks = useChanges(item.nodes.map((n, i) => [String(n.id), `${i}:${texts[i]}`]), item.changed);
  const slotOf = new Map(item.nodes.map((n, i) => [n.id, i]));
  const placed = placePointers(item.pointers
    .filter((p) => slotOf.has(p.id))
    .map((p) => ({ name: p.name, slot: slotOf.get(p.id)! })));
  const lanes = Math.max(1, ...placed.map((p) => p.lane + 1));
  const loopIndex = item.loopsTo !== undefined ? slotOf.get(item.loopsTo) : undefined;

  return (
    <div class={`vz-item vz-linked${changeClass(marks.all, motion)}`}>
      <div class="vz-label">{item.name}</div>
      <div class="vz-scroll">
        <div class="vz-track">
          {placed.length > 0 && (
            <div class="vz-pointer-row is-above" style={{ '--vz-lanes': lanes }}>
              {placed.map((p) => (
                <span
                  key={p.name}
                  class={`vz-pointer${motion ? ' vz-slide' : ''}`}
                  data-index={p.slot}
                  style={{ transform: slideTo(p.slot, p.lane, '--vz-link-slot', true) }}
                >
                  {p.name}<span class="vz-pointer-tip" aria-hidden="true">↓</span>
                </span>
              ))}
            </div>
          )}
          <div class="vz-chain">
            {item.nodes.map((n, i) => {
              const marked = marks.keys.has(String(n.id));
              return (
                <div key={pulseKey(String(n.id), marked, marks)} class="vz-link">
                  <span class={`vz-node${changeClass(marked, motion)}`}>{clip(texts[i], 5)}</span>
                  {i < item.nodes.length - 1 && <span class="vz-arrow" aria-hidden="true">→</span>}
                </div>
              );
            })}
            {loopIndex !== undefined && (
              <span class="vz-loop">↩ {clip(texts[loopIndex], 5)}</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
