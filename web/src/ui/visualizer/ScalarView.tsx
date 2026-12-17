// A plain variable drawn as a card: its name small on top, its value big below.
import type { SceneItem } from '../../domain/scene';
import { changeClass, pulseKey } from './changes';
import { formatValue } from './format';
import { addressOf, useHiddenPlaces } from './places';

type ScalarItem = Extract<SceneItem, { kind: 'scalar' }>;

export function ScalarView({ item, motion }: { item: ScalarItem; motion: boolean }) {
  const text = formatValue(item.value);
  const marked = item.changed;
  const at = addressOf({ at: 'var', name: item.name }, useHiddenPlaces());
  // Wrapped in a fragment so the key works and a new change restarts the pulse.
  return (
    <>
    <span key={pulseKey(item.name, marked, text)} class={`vz-scalar${changeClass(marked, motion)}${at.pending}`} data-vz={at.key}>
      <span class="vz-name">{item.name}</span>
      <span class="vz-value">{text}</span>
    </span>
    </>
  );
}
