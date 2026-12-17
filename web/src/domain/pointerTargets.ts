// Reads the user's code to see which list or string each pointer is used to index,
// e.g. `t[r - 1]` means r points into t. The scene uses this to put arrows on the
// sequence the code really walks, not just the first one the number happens to fit.

/** Int variables with these names are drawn as arrows under a list (or string) they index into. */
export const POINTER_NAMES: ReadonlySet<string> = new Set(['i', 'j', 'k', 'l', 'r', 'left', 'right', 'lo', 'hi',
  'mid', 'start', 'end', 'p', 'q', 'slow', 'fast', 'idx']);

// Words that can sit right before a `[` without it being a subscript (`return [i, j]`).
const KEYWORDS = new Set(['and', 'as', 'assert', 'await', 'del', 'elif', 'else', 'for', 'from', 'if', 'import',
  'in', 'is', 'lambda', 'not', 'or', 'return', 'while', 'with', 'yield']);

type Token = { kind: 'name' | 'open' | 'close' | 'other'; text: string };

/** Maps each pointer-named variable to the sequences it indexes, in source order (innermost subscript first). */
export function pointerTargets(code: string): Map<string, string[]> {
  const targets = new Map<string, string[]>();
  const add = (pointer: string, seq: string) => {
    const list = targets.get(pointer) ?? [];
    if (!list.includes(seq)) list.push(seq);
    targets.set(pointer, list);
  };

  // One entry per open bracket: the sequence it subscripts, or null for anything else
  // (a list literal, a call's result, a paren).
  const open: (string | null)[] = [];
  let prev: Token | undefined;
  let lastClosed: string | null = null; // what the bracket just closed was subscripting
  for (const tok of tokens(code)) {
    if (tok.kind === 'open') {
      let owner: string | null = null;
      if (tok.text === '[') {
        if (prev?.kind === 'name' && !KEYWORDS.has(prev.text)) owner = prev.text;
        else if (prev?.kind === 'close' && prev.text === ']') owner = lastClosed; // grid[r][c]
      }
      open.push(owner);
    } else if (tok.kind === 'close') {
      lastClosed = open.pop() ?? null;
    } else if (tok.kind === 'name' && POINTER_NAMES.has(tok.text) && prev?.text !== '.') {
      // Innermost first: in cnt[nums[i]], i indexes nums; cnt is only a fallback.
      for (const owner of [...open].reverse()) if (owner) add(tok.text, owner);
    }
    prev = tok;
  }
  return targets;
}

/** Splits code into names and brackets, skipping strings and comments. */
function* tokens(code: string): Generator<Token> {
  let at = 0;
  while (at < code.length) {
    const ch = code[at];
    if (ch === '#') {
      const nl = code.indexOf('\n', at);
      at = nl === -1 ? code.length : nl;
    } else if (ch === '"' || ch === "'") {
      at = skipString(code, at);
      yield { kind: 'other', text: 'str' };
    } else if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_]\w*/.exec(code.slice(at))!;
      at += m[0].length;
      // A prefixed string like f"..." or rb'...': skip it as a string, not a name.
      if (/^[rRbBfFuU]{1,2}$/.test(m[0]) && (code[at] === '"' || code[at] === "'")) {
        at = skipString(code, at);
        yield { kind: 'other', text: 'str' };
      } else {
        yield { kind: 'name', text: m[0] };
      }
    } else if ('([{'.includes(ch)) {
      at++;
      yield { kind: 'open', text: ch };
    } else if (')]}'.includes(ch)) {
      at++;
      yield { kind: 'close', text: ch };
    } else if (/\s/.test(ch)) {
      at++;
    } else {
      at++;
      yield { kind: 'other', text: ch };
    }
  }
}

/** Returns the index just past the string that starts at `at` (single or triple quoted). */
function skipString(code: string, at: number): number {
  const q = code[at];
  const triple = code.startsWith(q.repeat(3), at);
  const end = triple ? q.repeat(3) : q;
  let i = at + end.length;
  while (i < code.length) {
    if (code[i] === '\\') { i += 2; continue; }
    if (code.startsWith(end, i)) return i + end.length;
    if (!triple && code[i] === '\n') return i; // unclosed one-line string: stop at the line end
    i++;
  }
  return code.length;
}
