// A dict drawn as a dark tray of key tiles, each with its value on a darker
// badge beside it. A set is the same tray with key tiles only.
import type { SceneItem } from '../../domain/scene';
import { changeClass, pulseKey, wholeChanged } from './changes';
import { formatValue } from './format';
import { addressOf, useHiddenPlaces } from './places';

type MapItem = Extract<SceneItem, { kind: 'map' | 'set' }>;

export function MapView({ item, motion }: { item: MapItem; motion: boolean }) {
  // [id the scene uses for it, key text, value text]; a set's chips have no value.
  const rows: [string, string, string | null][] = item.kind === 'map'
    ? item.entries.map(([k, v]) => [JSON.stringify(k), formatValue(k), formatValue(v)])
    : item.items.map((v) => [JSON.stringify(v), formatValue(v), null]);
  const changedKeys = new Set(item.changed ? item.changedKeys : []);
  const hidden = useHiddenPlaces();
  const whole = addressOf({ at: 'whole', name: item.name }, hidden);

  return (
    <div class={`vz-item vz-map${changeClass(wholeChanged(item.changed, item.changedKeys), motion)}${whole.pending}`} data-vz={whole.key}>
      <div class="vz-label">{item.name}</div>
      <div class="vz-chips">
        {rows.length === 0 && !item.more && <span class="vz-empty">{item.kind === 'map' ? '{}' : 'set()'}</span>}
        {rows.map(([id, k, v]) => {
          const marked = changedKeys.has(id);
          const key = addressOf({ at: 'key', name: item.name, key: id }, hidden);
          const val = addressOf({ at: 'value', name: item.name, key: id }, hidden);
          return (
            <span key={pulseKey(id, marked, v ?? '')} class={`vz-chip${changeClass(marked, motion)}`}>
              <span class={`vz-chip-key${key.pending}`} data-vz={key.key}>{k}</span>
              {v !== null && <span class={`vz-chip-val${val.pending}`} data-vz={val.key}>{v}</span>}
            </span>
          );
        })}
        {item.more ? <span class="vz-more">+{item.more} more</span> : null}
      </div>
    </div>
  );
}
