// Reads one line of the user's Python just well enough to say where values came from.
// Small regexes only: anything it doesn't recognise comes back as 'other', and the
// caller then lets the value pop in where it lands instead of guessing a source.

export type ParsedLine =
  | { kind: 'assign'; pairs: [string, string][] } // target text -> value text, one pair per name
  | { kind: 'for'; targets: string[]; iter: string }
  | { kind: 'cond'; cond: string } // if / elif / while
  | { kind: 'return'; expr: string }
  | { kind: 'other' };

const NAME = /^[A-Za-z_]\w*$/;
const STATEMENT = /^(if|elif|while|for|return|assert|del|import|from|with|def|class|lambda)\b/;

export function parseLine(ran: string): ParsedLine {
  const line = stripComment(ran).trim();
  let m: RegExpMatchArray | null;
  if ((m = line.match(/^for\s+(.+?)\s+in\s+(.+?)\s*:?$/))) return { kind: 'for', targets: splitTop(m[1]), iter: m[2] };
  if ((m = line.match(/^(?:if|elif|while)\s+(.+?)\s*:?$/))) return { kind: 'cond', cond: m[1] };
  if ((m = line.match(/^return\s+(.+)$/))) return { kind: 'return', expr: m[1] };
  if (STATEMENT.test(line)) return { kind: 'other' };

  // `x = ...` or `x += ...`; the lookahead keeps `==` from counting as an assignment.
  m = line.match(/^([^=()'"]+?)\s*(\/\/|[+\-*/%])?=(?!=)\s*(.+)$/);
  if (!m) return { kind: 'other' };
  const [, lhs, op, rhs] = m;
  // `x += 1` reads as `x = x + 1`, but only when that stays a plain sum.
  const value = op ? (NAME.test(rhs) || /^\d+(\.\d+)?$/.test(rhs) ? `${lhs.trim()} ${op} ${rhs}` : '') : rhs;
  const targets = splitTop(lhs);
  const values = splitTop(value);
  if (targets.length === values.length) return { kind: 'assign', pairs: targets.map((t, i) => [t, values[i]]) };
  if (targets.length === 1) return { kind: 'assign', pairs: [[targets[0], value]] };
  return { kind: 'assign', pairs: [] };
}

export function isName(text: string): boolean {
  return NAME.test(text.trim());
}

/** `nums[i]` -> { name: 'nums', index: 'i' }. Null for anything else. */
export function subscript(text: string): { name: string; index: string } | null {
  const m = text.trim().match(/^([A-Za-z_]\w*)\[([^[\]]+)\]$/);
  return m ? { name: m[1], index: m[2].trim() } : null;
}

/** Splits on commas that aren't inside brackets or quotes: `a[1, 2], b` -> ['a[1, 2]', 'b']. */
export function splitTop(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let cur = '';
  for (const ch of text) {
    if (quote) { if (ch === quote) quote = ''; }
    else if (ch === '"' || ch === "'") quote = ch;
    else if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth--;
    else if (ch === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

/** Drops a trailing `# comment`, leaving any `#` inside quotes alone. */
export function stripComment(line: string): string {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) { if (ch === quote) quote = ''; }
    else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '#') return line.slice(0, i);
  }
  return line;
}
