// The chalkboard: draws one scene (one moment of the run) as pictures of its
// variables. Plain values sit in a row of pills on top; lists, maps, linked
// lists and trees each get their own drawing below.
import { useId, useRef } from 'preact/hooks';
import { prefersReducedMotion } from '../../app/motion';
import type { Scene, SceneItem } from '../../domain/scene';
import { ArrayView } from './ArrayView';
import { describeScene } from './describe';
import { formatValue } from './format';
import { LinkedView } from './LinkedView';
import { MapView } from './MapView';
import { ScalarView } from './ScalarView';
import { TreeView } from './TreeView';

export function Stage({ scene }: { scene: Scene }) {
  // Decided once: with reduced motion nothing pulses or slides, things just change.
  const motion = !useRef(prefersReducedMotion()).current;
  const scalars = scene.items.filter((it) => it.kind === 'scalar');
  const drawings = scene.items.filter((it) => it.kind !== 'scalar');
  const empty = scene.items.length === 0 && scene.returned === undefined && !scene.error;
  const descId = useId();

  // The picture is labelled by the caption; the full contents are in a hidden
  // description next to it, because a role="img" hides its own children.
  return (
    <>
    <div class="stage" role="img" aria-label={scene.caption || 'Variables'} aria-describedby={descId}>
      {scalars.length > 0 && (
        <div class="vz-scalars">
          {scalars.map((it) => <Item key={`scalar:${it.name}`} item={it} motion={motion} />)}
        </div>
      )}
      {drawings.map((it) => <Item key={`${it.kind}:${it.name}`} item={it} motion={motion} />)}
      {scene.returned !== undefined && (
        <div class="vz-return is-returned">
          <span class="vz-label">return</span>
          <span class="vz-value">{formatValue(scene.returned)}</span>
        </div>
      )}
      {scene.error && <div class="vz-error">{scene.error}</div>}
      {empty && <p class="vz-empty">No variables yet.</p>}
    </div>
    <p id={descId} class="visually-hidden">{describeScene(scene)}</p>
    </>
  );
}

function Item({ item, motion }: { item: SceneItem; motion: boolean }) {
  switch (item.kind) {
    case 'array': return <ArrayView item={item} motion={motion} />;
    case 'map':
    case 'set': return <MapView item={item} motion={motion} />;
    case 'linked': return <LinkedView item={item} motion={motion} />;
    case 'tree': return <TreeView item={item} motion={motion} />;
    case 'scalar': return <ScalarView item={item} motion={motion} />;
  }
}
