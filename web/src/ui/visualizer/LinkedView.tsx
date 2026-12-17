// A linked list drawn as nodes joined by arrows, with pointer names (head,
// slow, fast...) as blue badges above the node they hold. A cycle ends in a loop-back marker.
import type { SceneItem } from '../../domain/scene';
import { changeClass, growClass, pulseKey, useNewKeys, wholeChanged } from './changes';
import { clip, formatValue } from './format';
import { addressOf, useHiddenPlaces } from './places';
import { placePointers, slideTo } from './pointers';

type LinkedItem = Extract<SceneItem, { kind: 'linked' }>;

export function LinkedView({ item, motion }: { item: LinkedItem; motion: boolean }) {
  const texts = item.nodes.map((n) => formatValue(n.val));
  const changedIds = new Set(item.changed ? item.changedNodes : []);
  const slotOf = new Map(item.nodes.map((n, i) => [n.id, i]));
  const placed = placePointers(item.pointers
    .filter((p) => slotOf.has(p.id))
    .map((p) => ({ name: p.name, slot: slotOf.get(p.id)! })));
  const lanes = Math.max(1, ...placed.map((p) => p.lane + 1));
  const fresh = useNewKeys(item.nodes.map((n) => String(n.id)), motion);
  const loopIndex = item.loopsTo !== undefined ? slotOf.get(item.loopsTo) : undefined;

  // Nodes have no address of their own yet; the drawing as a whole does.
  const whole = addressOf({ at: 'whole', name: item.name }, useHiddenPlaces());

  return (
    <div class={`vz-item vz-linked${changeClass(wholeChanged(item.changed, item.changedNodes), motion)}${whole.pending}`} data-vz={whole.key}>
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
                  <span class="vz-pointer-tip" aria-hidden="true" />
                  <span class="vz-pointer-name">{p.name}</span>
                </span>
              ))}
            </div>
          )}
          <div class="vz-chain">
            {item.nodes.map((n, i) => {
              const marked = changedIds.has(n.id);
              return (
                <div key={pulseKey(String(n.id), marked, texts[i])} class={`vz-link${growClass(fresh.has(String(n.id)))}`}>
                  <span class={`vz-node${changeClass(marked, motion)}`} title={texts[i]}>{clip(texts[i], 5)}</span>
                  {i < item.nodes.length - 1 && <span class="vz-arrow" aria-hidden="true">→</span>}
                </div>
              );
            })}
            {loopIndex !== undefined && (
              <span class="vz-loop" title={`loops back to ${texts[loopIndex]}`}>↩ {clip(texts[loopIndex], 5)}</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
