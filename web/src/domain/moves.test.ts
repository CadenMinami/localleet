import { buildMoves, placeKey, type Move, type Place } from './moves';
import { buildScene, type Scene, type TraceSteps } from './scene';
import type { Frame, Step, Value } from './trace';

// Small builders so each test reads like the code it describes.
const num = (v: number): Value => ({ t: 'num', v });
const list = (...xs: number[]): Value => ({ t: 'list', items: xs.map(num) });
const dict = (...pairs: [number, number][]): Value => ({ t: 'dict', entries: pairs.map(([k, v]) => [num(k), num(v)]) });
const frame = (locals: Record<string, Value>, depth = 0, name = 'twoSum'): Frame => ({ name, depth, locals });
const step = (...frames: Frame[]): Step => ({ line: 1, event: 'line', frames });

/** The scenes one step apart, built the way the player builds them. */
function scenes(before: Step, after: Step): [Scene, Scene] {
  const trace: TraceSteps = { steps: [before, after], heap: [{}, {}] };
  return [buildScene(trace, 0), buildScene(trace, 1)];
}

/** Two steps in the same call, with only the locals changing. */
function moves(before: Record<string, Value>, after: Record<string, Value>, ran: string, returned?: Value) {
  const last = step(frame(after));
  if (returned) { last.event = 'return'; last.returned = returned; }
  const [a, b] = scenes(step(frame(before)), last);
  const result = buildMoves(a, b, ran);
  return { moves: result.moves.map(show), say: result.say };
}

// One line of text per move, so a test can list every field it expects.
const k = placeKey;
function show(m: Move): string {
  switch (m.kind) {
    case 'fly': return `fly ${k(m.from)} -> ${k(m.to)} ${m.text}`;
    case 'enter': return `enter ${k(m.to)}`;
    case 'leave': return `leave ${k(m.from)} ${m.text}`;
    case 'swap': return `swap ${k(m.a)} ${k(m.b)}`;
    case 'look': return `look ${m.at.map(k).join(' ')}`;
    case 'find': return `find ${m.at.map(k).join(' ')} found ${m.found ? k(m.found) : 'null'}`;
    case 'glide': return `glide ${k(m.pointer)} ${m.index}`;
    case 'badge': return `badge ${k(m.at)} ${m.text}`;
    case 'land': return `land ${k(m.at)} ${m.tone}`;
  }
}

// A Two Sum run: nums = [3, 8, 1, 5], target = 13.
const nums = list(3, 8, 1, 5);
const target = num(13);

test('placeKey writes every kind of place as a short stable string', () => {
  const key = JSON.stringify(num(8));
  const places: Place[] = [
    { at: 'var', name: 'n' }, { at: 'cell', name: 'nums', index: 1 }, { at: 'index', name: 'nums', index: 1 },
    { at: 'key', name: 'seen', key }, { at: 'value', name: 'seen', key }, { at: 'whole', name: 'seen' },
    { at: 'pointer', name: 'nums', pointer: 'i' }, { at: 'return' }, { at: 'return', index: 0 },
  ];
  expect(places.map(placeKey)).toEqual([
    'var:n', 'cell:nums:1', 'index:nums:1', 'key:seen:8', 'value:seen:8', 'whole:seen',
    'pointer:nums:i', 'return', 'return:0',
  ]);
});

test('enumerate: the pointer glides and the item flies out of its box', () => {
  const r = moves(
    { nums, target, seen: dict([3, 0]), i: num(0), n: num(3) },
    { nums, target, seen: dict([3, 0]), i: num(1), n: num(8) },
    'for i, n in enumerate(nums):',
  );
  expect(r.moves).toEqual(['glide pointer:nums:i 1', 'fly cell:nums:1 -> var:n 8', 'land var:n gold']);
  expect(r.say).toBe('n takes nums[1]');
});

test('a computed value flies in from each name and shows the sum', () => {
  const r = moves(
    { nums, target, seen: dict([3, 0]), i: num(1), n: num(8) },
    { nums, target, seen: dict([3, 0]), i: num(1), n: num(8), need: num(5) },
    'need = target - n  # what we still need',
  );
  expect(r.moves).toEqual([
    'fly var:target -> var:need 13', 'fly var:n -> var:need 8', 'badge var:need 13 − 8', 'land var:need gold',
  ]);
  expect(r.say).toBe('need = 13 − 8 = 5');
});

test('a membership miss finds nothing', () => {
  const locals = { nums, target, seen: dict([3, 0]), i: num(1), n: num(3), need: num(10) };
  const r = moves(locals, locals, 'if need in seen:');
  expect(r.moves).toEqual(['find var:need whole:seen found null']);
  expect(r.say).toBe('is 10 in seen? no');
});

test('a membership hit points at the matching key', () => {
  const locals = { nums, target, seen: dict([3, 0], [8, 1]), i: num(3), n: num(5), need: num(8) };
  const r = moves(locals, locals, 'if need in seen:');
  expect(r.moves).toEqual(['find var:need whole:seen found key:seen:8']);
  expect(r.say).toBe('is 8 in seen? yes');
});

test('a membership test on an expression checks the real value, not the last name', () => {
  // `target - n` is 13 - 5 = 8, which is in seen. Checking only `n` would wrongly say "is 5 in seen? no".
  const locals = { nums, target, seen: dict([8, 1]), i: num(3), n: num(5) };
  const r = moves(locals, locals, 'if target - n in seen:');
  expect(r.moves).toEqual(['find whole:seen found key:seen:8']);
  expect(r.say).toBe('is 8 in seen? yes');
});

test('a membership test on an expression it cannot work out shows no find at all', () => {
  const locals = { nums, target, seen: dict([8, 1]), i: num(3), n: num(5) };
  const r = moves(locals, locals, 'if abs(n) in seen:');
  expect(r.moves).toEqual([]);
});

test('a membership test after not/and still finds the plain name', () => {
  const locals = { nums, target, seen: dict([8, 1]), i: num(3), n: num(8) };
  const r = moves(locals, locals, 'if i > 0 and n not in seen:');
  expect(r.moves[0]).toBe('find var:n whole:seen found key:seen:8');
});

test('a map store drops in a key, with the key and value flying from the line', () => {
  const r = moves(
    { nums, target, seen: dict([3, 0]), i: num(1), n: num(8), need: num(5) },
    { nums, target, seen: dict([3, 0], [8, 1]), i: num(1), n: num(8), need: num(5) },
    'seen[n] = i',
  );
  expect(r.moves).toEqual([
    'enter key:seen:8', 'fly var:n -> key:seen:8 8', 'fly pointer:nums:i -> value:seen:8 1',
    'land key:seen:8 gold', 'land value:seen:8 gold',
  ]);
  expect(r.say).toBe('seen[8] = 1');
});

test('a return flies each part of the answer into its box, in green', () => {
  const locals = { nums, target, seen: dict([3, 0], [8, 1], [1, 2]), i: num(3), n: num(5), need: num(8) };
  const r = moves(locals, locals, 'return [seen[need], i]', list(1, 3));
  expect(r.moves).toEqual([
    'fly value:seen:8 -> return:0 1', 'fly pointer:nums:i -> return:1 3', 'land return:0 green', 'land return:1 green',
  ]);
  expect(r.say).toBe('return [1, 3]');
});

test('flies from the place named on the line, not another equal value', () => {
  const r = moves({ nums: list(3, 3), m: num(3) }, { nums: list(3, 3), m: num(3), n: num(3) }, 'n = nums[1]');
  expect(r.moves).toEqual(['fly cell:nums:1 -> var:n 3', 'land var:n gold']);
  expect(r.say).toBe('n takes nums[1]');
});

test('a plain copy from another variable says it takes that name', () => {
  const r = moves({ cur: num(4), best: num(2) }, { cur: num(4), best: num(4) }, 'best = cur');
  expect(r.moves).toEqual(['fly var:cur -> var:best 4', 'land var:best gold']);
  expect(r.say).toBe('best takes cur');
});

test('a tuple swap of two boxes is one swap', () => {
  const r = moves(
    { nums: list(1, 2, 3, 4), i: num(0), j: num(3) },
    { nums: list(4, 2, 3, 1), i: num(0), j: num(3) },
    'nums[i], nums[j] = nums[j], nums[i]',
  );
  expect(r.moves).toEqual(['swap cell:nums:0 cell:nums:3']);
  expect(r.say).toBe('swap nums[0] and nums[3]');
});

test('moving two pointers at once glides both and flies nothing', () => {
  const r = moves(
    { nums: list(1, 2, 3, 4), l: num(0), r: num(3) },
    { nums: list(1, 2, 3, 4), l: num(1), r: num(2) },
    'l, r = l + 1, r - 1',
  );
  expect(r.moves).toEqual(['glide pointer:nums:l 1', 'glide pointer:nums:r 2']);
  expect(r.say).toBe('l moves to 1, r moves to 2');
});

test('a single pointer move says where it went', () => {
  const r = moves({ nums: list(1, 2, 3), i: num(0) }, { nums: list(1, 2, 3), i: num(2) }, 'i += 2');
  expect(r.moves).toEqual(['glide pointer:nums:i 2']);
  expect(r.say).toBe('i moves to 2');
});

test('append drops a new box in and flies the value into it', () => {
  const r = moves({ stack: list(1, 2), x: num(4) }, { stack: list(1, 2, 4), x: num(4) }, 'stack.append(x)');
  expect(r.moves).toEqual(['enter cell:stack:2', 'fly var:x -> cell:stack:2 4', 'land cell:stack:2 gold']);
  expect(r.say).toBe('push 4 onto stack');
});

test('pop lifts the last box off', () => {
  const r = moves({ stack: list(1, 2, 4) }, { stack: list(1, 2) }, 'stack.pop()');
  expect(r.moves).toEqual(['leave cell:stack:2 4']);
  expect(r.say).toBe('pop 4 off stack');
});

test('a value from an unclear source only lands where it is', () => {
  const r = moves({ bar: num(1) }, { bar: num(1), count: num(3) }, 'count = foo(bar)');
  expect(r.moves).toEqual(['land var:count gold']);
  expect(r.say).toBe('count = 3');
});

test('a value on a line that names a different value does not fly', () => {
  // `n = nums[0]` but n became 8: the line does not explain it, so nothing flies.
  const r = moves({ nums, m: num(8) }, { nums, m: num(8), n: num(8) }, 'n = nums[0]');
  expect(r.moves).toEqual(['land var:n gold']);
  expect(r.say).toBe('n = 8');
});

test('storing into one box of a list flies the value in', () => {
  const r = moves({ dp: list(1, 0), x: num(5) }, { dp: list(1, 5), x: num(5) }, 'dp[1] = x');
  expect(r.moves).toEqual(['fly var:x -> cell:dp:1 5', 'land cell:dp:1 gold']);
  expect(r.say).toBe('dp[1] = 5');
});

test('a comparison looks at the boxes the pointers are on', () => {
  const locals = { nums: list(4, 2, 3, 1), l: num(0), r: num(3) };
  const r = moves(locals, locals, 'if nums[l] < nums[r]:');
  expect(r.moves).toEqual(['look cell:nums:0 cell:nums:3']);
  expect(r.say).toBe('compare nums[l] and nums[r]');
});

test('stepping into a call moves nothing and names the call', () => {
  const outer = frame({ nums, target });
  const [a, b] = scenes(step(outer), step(outer, frame({ node: num(0) }, 1, 'dfs')));
  expect(buildMoves(a, b, 'dfs(0)')).toEqual({ moves: [], say: 'call dfs(…)' });
});

test('coming back out of a call moves nothing and names where we are', () => {
  const outer = frame({ nums, target });
  const [a, b] = scenes(step(outer, frame({ node: num(0) }, 1, 'dfs')), step(outer));
  expect(buildMoves(a, b, 'return 1')).toEqual({ moves: [], say: 'back in twoSum' });
});

test('the very first step has nothing to compare against', () => {
  const [, b] = scenes(step(frame({ nums })), step(frame({ nums })));
  expect(buildMoves(null, b, '')).toEqual({ moves: [], say: '' });
});

test('two pointers set up at once each land on their badge', () => {
  const r = moves({ nums: list(1, 2, 3, 4, 5) }, { nums: list(1, 2, 3, 4, 5), l: num(0), r: num(4) },
    'l, r = 0, len(nums) - 1');
  expect(r.moves).toEqual(['land pointer:nums:l gold', 'land pointer:nums:r gold']);
  expect(r.say).toBe('l = 0, r = 4');
});

test('a pointer set up alone lands on its badge', () => {
  const r = moves({ nums: list(1, 2, 3) }, { nums: list(1, 2, 3), i: num(0) }, 'i = 0');
  expect(r.moves).toEqual(['land pointer:nums:i gold']);
  expect(r.say).toBe('i = 0');
});

test('a pointer walking off its list moves nothing', () => {
  const r = moves({ nums: list(1, 2), x: num(9) }, { nums: list(1, 2), x: num(9) }, 'del i');
  expect(r).toEqual({ moves: [], say: '' });
  const gone = moves({ nums: list(1, 2), i: num(1) }, { nums: list(1, 2) }, 'del i');
  expect(gone).toEqual({ moves: [], say: '' });
});

test('a plain for loop flies the item out of its box when it is the only one like it', () => {
  const r = moves({ nums: list(3, 7, 2), x: num(3) }, { nums: list(3, 7, 2), x: num(7) }, 'for x in nums:');
  expect(r.moves).toEqual(['fly cell:nums:1 -> var:x 7', 'land var:x gold']);
  expect(r.say).toBe('x takes nums[1]');
});

test('a plain for loop does not fly a value that sits in more than one box', () => {
  const r = moves({ nums: list(3, 7, 3), x: num(7) }, { nums: list(3, 7, 3), x: num(3) }, 'for x in nums:');
  expect(r.moves).toEqual(['land var:x gold']);
  expect(r.say).toBe('x = 3');
});

test('a brand-new map or list lands as a whole and is named', () => {
  const map = moves({ nums, target }, { nums, target, seen: { t: 'dict', entries: [] } }, 'seen = {}');
  expect(map.moves).toEqual(['land whole:seen gold']);
  expect(map.say).toBe('seen = {}');
  const stack = moves({ x: num(1) }, { x: num(1), stack: list() }, 'stack = []');
  expect(stack.moves).toEqual(['land whole:stack gold']);
  expect(stack.say).toBe('stack = []');
});
