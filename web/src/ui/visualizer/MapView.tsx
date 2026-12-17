// A dict drawn as key → value chips, or a set drawn as plain chips.
import type { SceneItem } from '../../domain/scene';
import { changeClass, pulseKey, useChanges } from './changes';
import { formatValue } from './format';

type MapItem = Extract<SceneItem, { kind: 'map' | 'set' }>;

export function MapView({ item, motion }: { item: MapItem; motion: boolean }) {
  // [key text, value text]; a set's chips have no value.
  const rows: [string, string | null][] = item.kind === 'map'
    ? item.entries.map(([k, v]) => [formatValue(k), formatValue(v)])
    : item.items.map((v) => [formatValue(v), null]);
  const marks = useChanges(rows.map(([k, v]) => [k, v ?? '']), item.changed);

  return (
    <div class={`vz-item vz-map${changeClass(marks.all, motion)}`}>
      <div class="vz-label">{item.name}</div>
      <div class="vz-chips">
        {rows.length === 0 && !item.more && <span class="vz-empty">{item.kind === 'map' ? '{}' : 'set()'}</span>}
        {rows.map(([k, v]) => {
          const marked = marks.keys.has(k);
          return (
            <span key={pulseKey(k, marked, marks)} class={`vz-chip${changeClass(marked, motion)}`}>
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
