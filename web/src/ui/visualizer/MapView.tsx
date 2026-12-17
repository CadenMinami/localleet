// A dict drawn as key → value chips, or a set drawn as plain chips.
import type { SceneItem } from '../../domain/scene';
import { changeClass, pulseKey, wholeChanged } from './changes';
import { formatValue } from './format';

type MapItem = Extract<SceneItem, { kind: 'map' | 'set' }>;

export function MapView({ item, motion }: { item: MapItem; motion: boolean }) {
  // [id the scene uses for it, key text, value text]; a set's chips have no value.
  const rows: [string, string, string | null][] = item.kind === 'map'
    ? item.entries.map(([k, v]) => [JSON.stringify(k), formatValue(k), formatValue(v)])
    : item.items.map((v) => [JSON.stringify(v), formatValue(v), null]);
  const changedKeys = new Set(item.changed ? item.changedKeys : []);

  return (
    <div class={`vz-item vz-map${changeClass(wholeChanged(item.changed, item.changedKeys), motion)}`}>
      <div class="vz-label">{item.name}</div>
      <div class="vz-chips">
        {rows.length === 0 && !item.more && <span class="vz-empty">{item.kind === 'map' ? '{}' : 'set()'}</span>}
        {rows.map(([id, k, v]) => {
          const marked = changedKeys.has(id);
          return (
            <span key={pulseKey(id, marked, v ?? '')} class={`vz-chip${changeClass(marked, motion)}`}>
              {k}
              {v !== null && <><span class="vz-chip-arrow" aria-hidden="true">→</span>{v}</>}
            </span>
          );
        })}
        {item.more ? <span class="vz-more">+{item.more} more</span> : null}
      </div>
    </div>
  );
}
