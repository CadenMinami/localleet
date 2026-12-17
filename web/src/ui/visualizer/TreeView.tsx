// A binary tree drawn in SVG: each node sits at (in-order position, depth), with
// lines to its children and pointer names (root, node, cur...) just above it.
import type { SceneItem } from '../../domain/scene';
import { changeClass, growClass, pulseKey, useNewKeys, wholeChanged } from './changes';
import { clip, formatValue } from './format';
import { addressOf, useHiddenPlaces } from './places';
import { placePointers } from './pointers';

type TreeItem = Extract<SceneItem, { kind: 'tree' }>;

// Sizes in px: column width, row height, node radius, room above the top row for labels.
const COL = 44;
const ROW = 56;
const R = 16;
const TOP = 28;
const LANE = 12;

const cx = (x: number) => x * COL + COL / 2;
const cy = (depth: number) => TOP + depth * ROW + R;

export function TreeView({ item, motion }: { item: TreeItem; motion: boolean }) {
  const texts = item.nodes.map((n) => formatValue(n.val));
  const changedIds = new Set(item.changed ? item.changedNodes : []);
  const byId = new Map(item.nodes.map((n) => [n.id, n]));
  const placed = placePointers(item.pointers
    .filter((p) => byId.has(p.id))
    .map((p) => ({ name: p.name, slot: p.id })));

  const fresh = useNewKeys(item.nodes.map((n) => String(n.id)), motion);

  const width = Math.max(1, ...item.nodes.map((n) => n.x + 1)) * COL;
  const height = TOP + Math.max(1, ...item.nodes.map((n) => n.depth + 1)) * ROW;

  // Nodes have no address of their own yet; the drawing as a whole does.
  const whole = addressOf({ at: 'whole', name: item.name }, useHiddenPlaces());

  return (
    <div class={`vz-item vz-tree${changeClass(wholeChanged(item.changed, item.changedNodes), motion)}${whole.pending}`} data-vz={whole.key}>
      <div class="vz-label">{item.name}</div>
      <div class="vz-scroll">
        <svg class="vz-tree-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          {item.edges.map(([from, to]) => {
            const a = byId.get(from);
            const b = byId.get(to);
            if (!a || !b) return null;
            return <line key={`${from}-${to}`} class="vz-edge" x1={cx(a.x)} y1={cy(a.depth)} x2={cx(b.x)} y2={cy(b.depth)} />;
          })}
          {item.nodes.map((n, i) => {
            const marked = changedIds.has(n.id);
            return (
              <g key={pulseKey(String(n.id), marked, texts[i])} class={`vz-tree-node${changeClass(marked, motion)}${growClass(fresh.has(String(n.id)))}`}>
                <title>{texts[i]}</title>
                <circle cx={cx(n.x)} cy={cy(n.depth)} r={R} />
                <text x={cx(n.x)} y={cy(n.depth)} dy="0.35em" text-anchor="middle">{clip(texts[i], 4)}</text>
              </g>
            );
          })}
          {placed.map((p) => {
            const n = byId.get(p.slot)!;
            const x = cx(n.x);
            const y = cy(n.depth) - R - 6 - p.lane * LANE;
            return (
              <g
                key={p.name}
                class={`vz-tree-pointer${motion ? ' vz-slide' : ''}`}
                style={{ transform: `translate(${x}px, ${y}px)` }}
              >
                <text text-anchor="middle">{p.name}</text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
