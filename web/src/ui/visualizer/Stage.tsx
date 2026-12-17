// The board: draws one scene (one moment of the run) as pictures of its
// variables. Plain values sit in a row of cards on top; lists, maps, linked
// lists and trees each get their own drawing below. Every piece carries a
// data-vz address so values can later fly between them.
import { Fragment } from 'preact';
import { useId, useRef } from 'preact/hooks';
import type { Value } from '../../domain/trace';
import { prefersReducedMotion } from '../../app/motion';
import type { Scene, SceneItem } from '../../domain/scene';
import { ArrayView } from './ArrayView';
import { describeScene } from './describe';
import { formatValue } from './format';
import { addressOf, HiddenPlaces } from './places';
import { LinkedView } from './LinkedView';
import { MapView } from './MapView';
import { ScalarView } from './ScalarView';
import { TreeView } from './TreeView';

const NONE: ReadonlySet<string> = new Set();

/** `hidden` lists places (as placeKey strings) to lay out but not show yet, so a
 *  flying value can land on them before they appear. */
export function Stage({ scene, hidden = NONE }: { scene: Scene; hidden?: ReadonlySet<string> }) {
  // Decided once: with reduced motion nothing pulses or slides, things just change.
  const motion = !useRef(prefersReducedMotion()).current;
  const scalars = scene.items.filter((it) => it.kind === 'scalar');
  const drawings = scene.items.filter((it) => it.kind !== 'scalar');
  const empty = scene.items.length === 0 && scene.returned === undefined && !scene.error;
  const descId = useId();

  // The picture is labelled by the caption; the full contents are in a hidden
  // description next to it, because a role="img" hides its own children.
  return (
    <HiddenPlaces.Provider value={hidden}>
    <div class="stage" role="img" aria-label={scene.caption || 'Variables'} aria-describedby={descId}>
      {scalars.length > 0 && (
        <div class="vz-scalars">
          {scalars.map((it) => <Item key={`scalar:${it.name}`} item={it} motion={motion} />)}
        </div>
      )}
      {drawings.map((it) => <Item key={`${it.kind}:${it.name}`} item={it} motion={motion} />)}
      {scene.returned !== undefined && <Returned value={scene.returned} hidden={hidden} />}
      {scene.error && <div class="vz-error">{scene.error}</div>}
      {empty && <p class="vz-empty">No variables yet.</p>}
    </div>
    <p id={descId} class="visually-hidden">{describeScene(scene)}</p>
    </HiddenPlaces.Provider>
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

/** The answer, in green. A returned list gets one tile per item, so each item can
 *  land on its own box; anything else is a single tile. */
function Returned({ value, hidden }: { value: Value; hidden: ReadonlySet<string> }) {
  const whole = addressOf({ at: 'return' }, hidden);
  const items = value.t === 'list' ? value.items : null;
  return (
    <div class={`vz-return is-returned${items ? '' : ' is-single'}${whole.pending}`} data-vz={whole.key}>
      <span class="vz-label">return</span>
      {items ? (
        <span class="vz-return-list">
          <span class="vz-bracket" aria-hidden="true">[</span>
          {items.map((it, i) => {
            const at = addressOf({ at: 'return', index: i }, hidden);
            return (
              <Fragment key={i}>
                {i > 0 && <span class="vz-bracket" aria-hidden="true">,</span>}
                <span class={`vz-return-tile${at.pending}`} data-vz={at.key}>{formatValue(it)}</span>
              </Fragment>
            );
          })}
          {value.t === 'list' && value.more ? <span class="vz-more">+{value.more} more</span> : null}
          <span class="vz-bracket" aria-hidden="true">]</span>
        </span>
      ) : (
        <span class="vz-return-tile vz-value">{formatValue(value)}</span>
      )}
    </div>
  );
}
