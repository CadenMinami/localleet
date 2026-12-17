// Worked examples for the Problem pane, LeetCode style: "Input: s = "()"" and
// "Output: true". They come only from tests marked `example: true`; the rest stay hidden.

import type { DesignTest, FunctionTest, Problem } from './types';

export interface Example {
  input: string;
  output: string;
}

/** The parameter names of `def <method>(self, a: ..., b: ...)` in the starter code,
 *  without `self`. Gives [] when the method isn't there. */
export function argNames(starter: string, method: string): string[] {
  const escaped = method.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`def\\s+${escaped}\\s*\\(`).exec(starter);
  if (!match) return [];

  // Walk to the closing bracket, splitting on commas that aren't inside a type like Dict[str, int].
  const params: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of starter.slice(match.index + match[0].length)) {
    if (depth === 0 && ch === ')') break;
    if (depth === 0 && ch === ',') { params.push(current); current = ''; continue; }
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth--;
    current += ch;
  }
  params.push(current);

  // Keep just the name: drop the type (after ":") and any default (after "=").
  return params
    .map((p) => p.split(/[:=]/)[0].replace(/^\s*\*+/, '').trim())
    .filter((name) => name !== '' && name !== 'self');
}

/** A value written the way LeetCode shows it: JSON, with no spaces after commas. */
export function formatValue(v: unknown): string {
  return JSON.stringify(v) ?? 'null';
}

/** One argument written out. Most kinds are just their test value; a few read better
 *  the way LeetCode shows them. */
function formatArg(label: string, kind: string | undefined, value: unknown): string {
  if (kind === 'cycle_list' && value !== null && typeof value === 'object') {
    // {values, pos}: the list, then which node the tail links back to (-1 = none).
    const { values, pos } = value as { values?: unknown; pos?: unknown };
    return `${label} = ${formatValue(values)}, pos = ${formatValue(pos ?? -1)}`;
  }
  // A graph arrives as node 1, but its test value is the whole adjacency list, as LeetCode names it.
  if (kind === 'graph') return `adjList = ${formatValue(value)}`;
  return `${label} = ${formatValue(value)}`;
}

function isDesignTest(t: FunctionTest | DesignTest): t is DesignTest {
  return 'ops' in t;
}

/** The example tests of a problem, in order, ready to show. */
export function examplesFor(problem: Problem): Example[] {
  const tests = (problem.tests ?? []).filter((t) => t.example === true);
  const names = argNames(problem.starter ?? '', problem.method ?? '');
  return tests.map((t) => {
    if (isDesignTest(t)) return { input: `${formatValue(t.ops)}\n${formatValue(t.args)}`, output: formatValue(t.expected) };
    // Fall back to arg1, arg2… if the starter's names don't line up with the test.
    const labels = names.length === t.args.length ? names : t.args.map((_, i) => `arg${i + 1}`);
    const kinds = problem.params ?? [];
    return { input: t.args.map((a, i) => formatArg(labels[i], kinds[i], a)).join(', '), output: formatValue(t.expected) };
  });
}
