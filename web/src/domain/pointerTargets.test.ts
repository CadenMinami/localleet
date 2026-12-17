import { pointerTargets } from './pointerTargets';

const asObject = (m: Map<string, string[]>): Record<string, string[]> => Object.fromEntries(m);

test('a pointer used as a plain index points at that sequence', () => {
  expect(asObject(pointerTargets('x = nums[mid]\n'))).toEqual({ mid: ['nums'] });
});

test('a pointer inside an index expression still counts', () => {
  expect(asObject(pointerTargets('if t[l] != t[r - 1]:\n    return False\n'))).toEqual({ l: ['t'], r: ['t'] });
});

test('nested grid subscripts give each pointer the grid', () => {
  expect(asObject(pointerTargets('grid[i][j] = 0\n'))).toEqual({ i: ['grid'], j: ['grid'] });
});

test('the sequence a pointer directly indexes comes before the ones around it', () => {
  expect(asObject(pointerTargets('x = nums[order[i]]\n'))).toEqual({ i: ['order', 'nums'] });
  expect(asObject(pointerTargets('cnt[nums[i]] += 1\n'))).toEqual({ i: ['nums', 'cnt'] });
});

test('names in comments and strings are ignored', () => {
  const code = '# use s[l] here\nmsg = "t[r]"\nx = nums[i]\n';
  expect(asObject(pointerTargets(code))).toEqual({ i: ['nums'] });
});

test('a pointer used on two sequences lists both, in source order', () => {
  const code = 'a = s[i]\nb = t[i]\nc = s[i]\n';
  expect(asObject(pointerTargets(code))).toEqual({ i: ['s', 't'] });
});

test('names that are not pointer-like are left out', () => {
  expect(asObject(pointerTargets('x = nums[total]\n'))).toEqual({});
});

test('list literals and slices with no subscripted name add nothing', () => {
  expect(asObject(pointerTargets('a = [i, j]\nb = f(x)[i]\n'))).toEqual({});
});
