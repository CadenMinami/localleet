// The stage in words, for screen readers: every drawn thing in full, since the
// picture clips long values and is read only by its caption.
import type { Scene, SceneItem } from '../../domain/scene';
import { formatValue } from './format';

export function describeScene(scene: Scene): string {
  const parts = scene.items.map(describeItem);
  if (scene.returned !== undefined) parts.push(`Returned ${formatValue(scene.returned)}`);
  if (scene.error) parts.push(`Error: ${scene.error}`);
  return parts.length ? `${parts.join('. ')}.` : 'No variables yet.';
}

function describeItem(item: SceneItem): string {
  const changed = item.changed ? ' (changed)' : '';
  switch (item.kind) {
    case 'scalar':
      return `${item.name} = ${formatValue(item.value)}${changed}`;
    case 'array': {
      const value = formatValue({ t: 'list', items: item.cells, ...(item.more && { more: item.more }) });
      const at = item.pointers.map((p) => `${p.name} at index ${p.index}`);
      return `${item.name} = ${value}${changed}${at.length ? `, ${at.join(', ')}` : ''}`;
    }
    case 'map':
      return `${item.name} = ${formatValue({ t: 'dict', entries: item.entries, ...(item.more && { more: item.more }) })}${changed}`;
    case 'set':
      return `${item.name} = ${formatValue({ t: 'set', items: item.items, ...(item.more && { more: item.more }) })}${changed}`;
    case 'linked': {
      const val = new Map(item.nodes.map((n) => [n.id, formatValue(n.val)]));
      const loop = item.loopsTo !== undefined ? `, then back to ${val.get(item.loopsTo)}` : '';
      return `${item.name}: ${[...val.values()].join(' → ')}${loop}${changed}${pointersOn(item.pointers, val)}`;
    }
    case 'tree': {
      const val = new Map(item.nodes.map((n) => [n.id, formatValue(n.val)]));
      return `${item.name}: tree, in order ${[...val.values()].join(', ')}${changed}${pointersOn(item.pointers, val)}`;
    }
  }
}

function pointersOn(pointers: { name: string; id: number }[], val: Map<number, string>): string {
  const on = pointers.filter((p) => val.has(p.id)).map((p) => `${p.name} at ${val.get(p.id)}`);
  return on.length ? `, ${on.join(', ')}` : '';
}
