// A plain variable drawn as a `name = value` pill.
import type { SceneItem } from '../../domain/scene';
import { changeClass, pulseKey, useChanges } from './changes';
import { formatValue } from './format';

type ScalarItem = Extract<SceneItem, { kind: 'scalar' }>;

export function ScalarView({ item, motion }: { item: ScalarItem; motion: boolean }) {
  const text = formatValue(item.value);
  const marks = useChanges([[item.name, text]], item.changed);
  const marked = marks.all || marks.keys.size > 0;
  // Wrapped in a fragment so the key works and a new change restarts the pulse.
  return (
    <>
    <span key={pulseKey(item.name, marked, marks)} class={`vz-scalar${changeClass(marked, motion)}`}>
      <span class="vz-name">{item.name}</span> = <span class="vz-value">{text}</span>
    </span>
    </>
  );
}
