// How a recorded value reads as text: the way Python would print it.
import type { Value } from './trace';

/** Python-style text for any value: True/False/None, quoted strings, [..] and {..}. */
export function formatValue(v: Value): string {
  switch (v.t) {
    case 'num': return String(v.v);
    case 'str': return `'${v.v}${v.more ? '…' : ''}'`;
    case 'bool': return v.v ? 'True' : 'False';
    case 'none': return 'None';
    case 'list': return `[${withMore(v.items.map(formatValue), v.more)}]`;
    case 'dict': return `{${withMore(v.entries.map(([k, x]) => `${formatValue(k)}: ${formatValue(x)}`), v.more)}}`;
    case 'set':
      if (v.items.length === 0 && !v.more) return 'set()';
      return `{${withMore(v.items.map(formatValue), v.more)}}`;
    case 'node': return v.kind === 'list' ? 'ListNode' : 'TreeNode';
    case 'other': return v.repr;
  }
}

function withMore(parts: string[], more: number | undefined): string {
  return (more ? [...parts, '…'] : parts).join(', ');
}
