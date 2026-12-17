// Compares two neighbouring scenes, plus the line of code that ran between them, and
// works out what to animate: values flying between places, boxes dropping in, swaps,
// pointers gliding. Pure logic, no UI. A value only flies when the line names where it
// came from; otherwise it just pops in where it lands.
import { formatValue } from './formatValue';
import { isName, parseLine, splitTop, stripComment, subscript, type ParsedLine } from './lineParse';
import type { Scene, SceneItem } from './scene';
import type { Value } from './trace';

/** Where a drawn piece lives on the stage. The stage writes these as data-vz attributes. */
export type Place =
  | { at: 'var'; name: string }                       // a plain variable's card
  | { at: 'cell'; name: string; index: number }       // one box of a list or string row
  | { at: 'index'; name: string; index: number }      // the index number under that box
  | { at: 'key'; name: string; key: string }          // a map key or set item (key = JSON of the key Value)
  | { at: 'value'; name: string; key: string }        // the value beside a map key
  | { at: 'whole'; name: string }                     // the whole drawing of a map, set, list or structure
  | { at: 'pointer'; name: string; pointer: string }  // a pointer badge on a list row
  | { at: 'return'; index?: number };                 // the returned value, or one box of a returned list

export type Move =
  | { kind: 'fly'; from: Place; to: Place; text: string }  // a copy of a value travels
  | { kind: 'enter'; to: Place }                           // a box drops in
  | { kind: 'leave'; from: Place; text: string }           // a box lifts off and fades
  | { kind: 'swap'; a: Place; b: Place }                   // two boxes trade places
  | { kind: 'look'; at: Place[] }                          // places light up together
  | { kind: 'find'; at: Place[]; found: Place | null }     // a membership test
  | { kind: 'glide'; pointer: Place; index: number }       // a pointer slides to a box
  | { kind: 'badge'; at: Place; text: string }             // a small sum shown over a card ("13 − 8")
  | { kind: 'land'; at: Place; tone: 'gold' | 'green' };   // a squash where something arrived

export interface StepMoves { moves: Move[]; say: string }

/** Stable string form of a place, used as the data-vz attribute value. */
export function placeKey(p: Place): string {
  switch (p.at) {
    case 'var': case 'whole': return `${p.at}:${p.name}`;
    case 'cell': case 'index': return `${p.at}:${p.name}:${p.index}`;
    case 'key': case 'value': return `${p.at}:${p.name}:${keyText(p.key)}`;
    case 'pointer': return `pointer:${p.name}:${p.pointer}`;
    case 'return': return p.index === undefined ? 'return' : `return:${p.index}`;
  }
}

/** A map key reads the way Python prints it (8, 'a'), not as raw JSON. */
function keyText(json: string): string {
  try { return formatValue(JSON.parse(json) as Value); } catch { return json; }
}

/** Something the line names, found on the stage: where it is, what it holds, how to say it. */
interface Found { place: Place; value: Value; label: string }

/** Where a value came from: one named place, a sum of named places, or unknown (null). */
type Source = { from: Found } | { parts: Found[]; sum: string } | null;

const same = (a: Value | undefined, b: Value | undefined) => JSON.stringify(a) === JSON.stringify(b);
const num = (v: number): Value => ({ t: 'num', v });

/** `ran` is the source text of the line that ran between `before` and `after` (before.line). */
export function buildMoves(before: Scene | null, after: Scene, ran: string): StepMoves {
  if (!before) return { moves: [], say: '' };
  const was = shownFrame(before);
  const now = shownFrame(after);
  if (was?.name !== now?.name || was?.depth !== now?.depth) {
    const deeper = (now?.depth ?? 0) > (was?.depth ?? 0);
    const shallower = (now?.depth ?? 0) < (was?.depth ?? 0);
    return { moves: [], say: deeper ? `call ${now?.name}(…)` : shallower ? `back in ${now?.name}` : '' };
  }

  const line = parseLine(ran);
  const moves: Move[] = [];
  const says: string[] = [];

  // Adds the flights (and a sum badge) for a value arriving at `to`. Never flies a place onto itself.
  const flyInto = (to: Place, source: Source) => {
    const parts = !source ? [] : 'from' in source ? [source.from] : source.parts;
    for (const p of parts) {
      if (placeKey(p.place) !== placeKey(to)) moves.push({ kind: 'fly', from: p.place, to, text: formatValue(p.value) });
    }
    if (source && 'sum' in source) moves.push({ kind: 'badge', at: to, text: source.sum });
  };
  const land = (places: Place[], tone: 'gold' | 'green' = 'gold') => {
    const keys = new Set<string>();
    for (const at of places) if (!keys.has(placeKey(at))) { keys.add(placeKey(at)); moves.push({ kind: 'land', at, tone }); }
  };

  // Pointers that slid to another box. Their sentence is only used if nothing else happened.
  const { glides, appeared } = pointerChanges(before, after);
  moves.push(...glides.map((g) => g.move));

  for (const item of after.items) {
    const old = before.items.find((it) => it.name === item.name);
    if (item.kind === 'array' && old?.kind === 'array') arrayMoves(item, old.cells);
    else if ((item.kind === 'map' || item.kind === 'set') && old?.kind === item.kind) containerMoves(item, old);
    else if (!old && (item.kind === 'array' || item.kind === 'map' || item.kind === 'set')) {
      // A brand-new list, map or set (`seen = {}`) lands as a whole.
      const fresh = lookup(after, item.name);
      if (fresh) { land([fresh.place]); says.push(`${item.name} = ${formatValue(fresh.value)}`); }
    }
  }
  for (const item of after.items) {
    if (item.kind !== 'scalar') continue;
    const old = lookup(before, item.name);
    if (old && same(old.value, item.value)) continue;
    const to: Place = { at: 'var', name: item.name };
    const source = sourceFor(line, item.name, item.value, before, after);
    flyInto(to, source);
    land([to]);
    says.push(describe(item.name, item.value, source));
  }
  // Pointers set up this step (`l, r = 0, len(nums) - 1`) land on their badges.
  if (appeared.length) {
    land(appeared.map((a) => a.place));
    says.push(appeared.map((a) => `${a.label} = ${formatValue(a.value)}`).join(', '));
  }

  // Rules 4 and 3 and the single-box store: one list's change.
  function arrayMoves(item: Extract<SceneItem, { kind: 'array' }>, old: Value[]) {
    const { name, cells } = item;
    const prefix = (a: Value[], b: Value[]) => a.every((v, i) => same(v, b[i]));
    if (cells.length === old.length + 1 && prefix(old, cells)) {
      const to: Place = { at: 'cell', name, index: old.length };
      const v = cells[old.length];
      moves.push({ kind: 'enter', to });
      const arg = stripComment(ran).match(new RegExp(`\\b${name}\\.append\\((.+)\\)\\s*$`))?.[1];
      flyInto(to, arg ? source(arg, v, before!) : null);
      land([to]);
      says.push(`push ${formatValue(v)} onto ${name}`);
    } else if (cells.length === old.length - 1 && prefix(cells, old)) {
      const v = old[old.length - 1];
      moves.push({ kind: 'leave', from: { at: 'cell', name, index: old.length - 1 }, text: formatValue(v) });
      says.push(`pop ${formatValue(v)} off ${name}`);
    } else if (cells.length === old.length) {
      const changed = cells.flatMap((v, i) => (same(v, old[i]) ? [] : [i]));
      const [a, b] = changed;
      if (changed.length === 2 && same(cells[a], old[b]) && same(cells[b], old[a])) {
        moves.push({ kind: 'swap', a: { at: 'cell', name, index: a }, b: { at: 'cell', name, index: b } });
        says.push(`swap ${name}[${a}] and ${name}[${b}]`);
      } else if (changed.length === 1) {
        const to: Place = { at: 'cell', name, index: a };
        flyInto(to, storeSource(name, cells[a]));
        land([to]);
        says.push(`${name}[${a}] = ${formatValue(cells[a])}`);
      }
    }
  }

  // Rule 5: new keys and changed values in a map, new items in a set.
  function containerMoves(item: Extract<SceneItem, { kind: 'map' | 'set' }>, old: SceneItem) {
    const { name } = item;
    const oldEntries = old.kind === 'map' ? old.entries : old.kind === 'set' ? old.items.map((v): [Value, Value] => [v, v]) : [];
    const oldByKey = new Map(oldEntries.map(([k, v]) => [JSON.stringify(k), v]));
    const entries = item.kind === 'map' ? item.entries : item.items.map((v): [Value, Value] => [v, v]);
    for (const [k, v] of entries) {
      const key = JSON.stringify(k);
      const keyPlace: Place = { at: 'key', name, key };
      const valuePlace: Place = { at: 'value', name, key };
      if (!oldByKey.has(key)) {
        moves.push({ kind: 'enter', to: keyPlace });
        if (item.kind === 'set') {
          const arg = stripComment(ran).match(new RegExp(`\\b${name}\\.add\\((.+)\\)\\s*$`))?.[1];
          flyInto(keyPlace, arg ? source(arg, k, before!) : null);
          land([keyPlace]);
          says.push(`add ${formatValue(k)} to ${name}`);
          continue;
        }
        const target = storeTarget(name);
        flyInto(keyPlace, target ? source(target.index, k, before!) : null);
        flyInto(valuePlace, storeSource(name, v));
        land([keyPlace, valuePlace]);
      } else if (!same(oldByKey.get(key), v)) {
        flyInto(valuePlace, storeSource(name, v));
        land([valuePlace]);
      } else continue;
      says.push(`${name}[${formatValue(k)}] = ${formatValue(v)}`);
    }
  }

  // The assignment pair on this line that stores into `name[...]`, if there is one.
  function storeTarget(name: string) {
    if (line.kind !== 'assign') return null;
    for (const [lhs, rhs] of line.pairs) {
      const sub = subscript(lhs);
      if (sub?.name === name) return { index: sub.index, rhs };
    }
    return null;
  }
  function storeSource(name: string, v: Value): Source {
    const target = storeTarget(name);
    return target ? source(target.rhs, v, before!) : null;
  }

  // Rule 8: `x in seen` against a drawn map or set. The thing tested is the whole left
  // side of `in` (back to `if`, `and`, `=` and so on), not just the last name before it,
  // so `target - n in seen` checks 8, never n's 5.
  const member = line.kind === 'for' ? null : memberTest(stripComment(ran));
  const box = member && before.items.find((it) => it.name === member.box);
  if (member && box && (box.kind === 'map' || box.kind === 'set')) {
    // A name or subscript flies from its place; a plain sum is worked out but has no place.
    const found = resolve(member.left, before);
    const value = found ? found.value : arithmetic(member.left, before);
    if (value) {
      const keys = box.kind === 'map' ? box.entries.map(([k]) => k) : box.items;
      const hit = keys.some((k) => same(k, value));
      const match: Place | null = hit ? { at: 'key', name: box.name, key: JSON.stringify(value) } : null;
      const whole: Place = { at: 'whole', name: box.name };
      moves.push({ kind: 'find', at: found ? [found.place, whole] : [whole], found: match });
      says.push(`is ${formatValue(value)} in ${box.name}? ${hit ? 'yes' : 'no'}`);
    }
  }

  // Rule 9: `if a < b:` between two drawn things.
  const compare = line.kind === 'cond' ? line.cond.match(/^(.+?)\s*(<=|>=|==|!=|<|>)\s*(.+)$/) : null;
  if (compare) {
    const a = resolve(compare[1], before);
    const b = resolve(compare[3], before);
    if (a && b) {
      moves.push({ kind: 'look', at: [a.place, b.place] });
      says.push(`compare ${compare[1].trim()} and ${compare[3].trim()}`);
    }
  }

  // Rule 10: the answer flies out, in green.
  if (after.returned !== undefined) {
    const answer = after.returned;
    const expr = line.kind === 'return' ? line.expr.trim() : '';
    if (answer.t === 'list' && expr.startsWith('[') && expr.endsWith(']')) {
      const parts = splitTop(expr.slice(1, -1));
      const boxes = answer.items.map((_, index): Place => ({ at: 'return', index }));
      parts.forEach((p, i) => { if (boxes[i]) flyInto(boxes[i], source(p, answer.items[i], before)); });
      land(boxes, 'green');
    } else {
      const to: Place = { at: 'return' };
      flyInto(to, expr ? source(expr, answer, before) : null);
      land([to], 'green');
    }
    says.push(`return ${formatValue(answer)}`);
  }

  const pointerSay = glides.map((g) => g.say).join(', ');
  return { moves, say: says[0] ?? pointerSay };
}

function shownFrame(scene: Scene) {
  return scene.frames.find((f) => f.depth === scene.shownDepth);
}

/** Pointers that slid to another box, and pointers that are new on a list this step.
 *  A pointer that left its list is simply gone: nothing to animate. */
function pointerChanges(before: Scene, after: Scene) {
  const at = (scene: Scene) => new Map(scene.items.flatMap((it) =>
    it.kind === 'array' ? it.pointers.map((p) => [p.name, { list: it.name, index: p.index }] as const) : []));
  const was = at(before);
  const glides: { move: Move; say: string }[] = [];
  const appeared: Found[] = [];
  for (const [p, { list, index }] of at(after)) {
    const old = was.get(p);
    const pointer: Place = { at: 'pointer', name: list, pointer: p };
    if (old && old.index !== index) glides.push({ move: { kind: 'glide', pointer, index }, say: `${p} moves to ${index}` });
    // New, unless it was already this number as a plain card (it just became a pointer).
    else if (!old && !same(lookup(before, p)?.value, num(index))) appeared.push({ place: pointer, value: num(index), label: p });
  }
  return { glides, appeared };
}

/** Where the new value of variable `name` came from, judged only by what the line says (rule 7). */
function sourceFor(line: ParsedLine, name: string, v: Value, before: Scene, after: Scene): Source {
  if (line.kind === 'assign') {
    const pair = line.pairs.find(([lhs]) => lhs === name);
    return pair ? source(pair[1], v, before) : null;
  }
  if (line.kind !== 'for') return null;
  // `for x in nums`: the item comes from its box, but only when no other box holds the same
  // value, since the scenes don't say which turn of the loop this is.
  if (line.targets.length === 1 && line.targets[0] === name && isName(line.iter)) {
    const seq = before.items.find((it) => it.name === line.iter.trim());
    if (seq?.kind !== 'array') return null;
    const at = seq.cells.flatMap((c, i) => (same(c, v) ? [i] : []));
    if (at.length !== 1) return null;
    return { from: { place: { at: 'cell', name: seq.name, index: at[0] }, value: v, label: `${seq.name}[${at[0]}]` } };
  }
  // `for i, n in enumerate(nums)`: i comes from the index under the box, n from the box itself.
  const list = line.iter.match(/^enumerate\(\s*([A-Za-z_]\w*)\s*\)$/)?.[1];
  const [indexName, itemName] = line.targets;
  if (!list || line.targets.length !== 2 || (name !== indexName && name !== itemName)) return null;
  const i = lookup(after, indexName)?.value;
  const cells = before.items.find((it) => it.name === list);
  if (i?.t !== 'num' || cells?.kind !== 'array') return null;
  const found: Found = name === indexName
    ? { place: { at: 'index', name: list, index: i.v }, value: num(i.v), label: `${list}[${i.v}]` }
    : { place: { at: 'cell', name: list, index: i.v }, value: cells.cells[i.v], label: `${list}[${i.v}]` };
  return same(found.value, v) ? { from: found } : null;
}

/** The source of `v` written as `expr`: one named place holding exactly `v`, or a plain sum of names. */
function source(expr: string, v: Value, before: Scene): Source {
  const found = resolve(expr, before);
  if (found) return same(found.value, v) ? { from: found } : null;
  const text = expr.trim();
  if (!/^[\w\s+\-*/%.]+$/.test(text) || !/[+\-*/%]/.test(text)) return null;
  const names = text.match(/[A-Za-z_]\w*/g) ?? [];
  const parts = names.map((n) => lookup(before, n));
  if (names.length === 0 || parts.some((p) => !p)) return null;
  const sum = text.replace(/[A-Za-z_]\w*/g, (n) => formatValue(lookup(before, n)!.value)).replace(/-/g, '−');
  return { parts: parts as Found[], sum };
}

/** The sentence for a variable getting a new value. */
function describe(name: string, v: Value, source: Source): string {
  if (source && 'from' in source) return `${name} takes ${source.from.label}`;
  if (source) return `${name} = ${source.sum} = ${formatValue(v)}`;
  return `${name} = ${formatValue(v)}`;
}

/** A name or a single subscript (`nums[i]`, `seen[n]`) found on the stage. Null if not drawn. */
function resolve(expr: string, scene: Scene): Found | null {
  if (isName(expr)) return lookup(scene, expr.trim());
  const sub = subscript(expr);
  const item = sub && scene.items.find((it) => it.name === sub.name);
  if (!sub || !item) return null;
  const key = literal(sub.index) ?? lookup(scene, sub.index)?.value;
  if (!key) return null;
  if (item.kind === 'array' && key.t === 'num' && Number.isInteger(key.v)) {
    const index = key.v < 0 ? item.cells.length + key.v : key.v;
    if (index < 0 || index >= item.cells.length) return null;
    return { place: { at: 'cell', name: item.name, index }, value: item.cells[index], label: `${item.name}[${index}]` };
  }
  if (item.kind === 'map') {
    const entry = item.entries.find(([k]) => same(k, key));
    if (!entry) return null;
    const json = JSON.stringify(key);
    return { place: { at: 'value', name: item.name, key: json }, value: entry[1], label: `${item.name}[${formatValue(key)}]` };
  }
  return null;
}

/** A variable by name: its card, its pointer badge, or its whole drawing. */
function lookup(scene: Scene, name: string): Found | null {
  for (const it of scene.items) {
    const p = it.kind === 'array' ? it.pointers.find((x) => x.name === name) : undefined;
    if (p) return { place: { at: 'pointer', name: it.name, pointer: name }, value: num(p.index), label: name };
  }
  const it = scene.items.find((x) => x.name === name);
  if (!it) return null;
  const whole: Place = { at: 'whole', name };
  switch (it.kind) {
    case 'scalar': return { place: { at: 'var', name }, value: it.value, label: name };
    case 'array': return { place: whole, value: { t: 'list', items: it.cells }, label: name };
    case 'map': return { place: whole, value: { t: 'dict', entries: it.entries }, label: name };
    case 'set': return { place: whole, value: { t: 'set', items: it.items }, label: name };
    default: return null;
  }
}

/** The first `<left> in <name>` test in a line: the full left operand and the container's name. */
function memberTest(code: string): { left: string; box: string } | null {
  const m = code.match(/\s+(?:not\s+)?in\s+([A-Za-z_]\w*)\b/);
  if (!m || m.index === undefined) return null;
  const before = code.slice(0, m.index);
  // Walk back to the nearest word or symbol that starts an operand.
  let start = 0;
  for (const b of before.matchAll(/\b(?:if|elif|while|not|and|or|return)\b|[=(,]/g)) {
    start = (b.index ?? 0) + b[0].length;
  }
  const left = before.slice(start).trim();
  return left ? { left, box: m[1] } : null;
}

/** A plain sum or difference of drawn numbers and whole-number literals (`target - n`).
 *  Null for anything else, so we never guess a value the code didn't produce. */
function arithmetic(expr: string, scene: Scene): Value | null {
  const text = expr.trim();
  if (!/^[\w\s+-]+$/.test(text) || !/[+-]/.test(text)) return null;
  const terms = text.split(/([+-])/).map((t) => t.trim());
  let total = 0;
  let sign = 1;
  for (const [i, term] of terms.entries()) {
    if (i % 2 === 1) { sign = term === '-' ? -1 : 1; continue; }
    const v = literal(term) ?? (isName(term) ? lookup(scene, term)?.value : null);
    if (!v || v.t !== 'num') return null;
    total += sign * v.v;
  }
  return num(total);
}

/** A number or quoted string written straight in the code. */
function literal(text: string): Value | null {
  const t = text.trim();
  if (/^-?\d+$/.test(t)) return num(Number(t));
  const m = t.match(/^(['"])(.*)\1$/);
  return m ? { t: 'str', v: m[2] } : null;
}
