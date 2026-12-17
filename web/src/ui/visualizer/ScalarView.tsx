// A plain variable drawn as a `name = value` pill.
import type { SceneItem } from '../../domain/scene';
import { changeClass, pulseKey } from './changes';
import { formatValue } from './format';

type ScalarItem = Extract<SceneItem, { kind: 'scalar' }>;

export function ScalarView({ item, motion }: { item: ScalarItem; motion: boolean }) {
  const text = formatValue(item.value);
  const marked = item.changed;
  // Wrapped in a fragment so the key works and a new change restarts the pulse.
  return (
    <>
    <span key={pulseKey(item.name, marked, text)} class={`vz-scalar${changeClass(marked, motion)}`}>
      <span class="vz-name">{item.name}</span> = <span class="vz-value">{text}</span>
    </span>
    </>
  );
}
