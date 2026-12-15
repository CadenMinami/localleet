import { argNames, examplesFor, formatValue } from './examples';
import type { Problem } from './types';

const validParens = 'class Solution:\n    def isValid(self, s: str) -> bool:\n        pass\n';
const twoSum = 'class Solution:\n    def twoSum(self, nums: List[int], target: int) -> List[int]:\n        pass\n';

const base: Problem = {
  slug: 'x', title: 'X', unit: 'stack', difficulty: 'easy', url: 'https://leetcode.com/problems/x/', authored: true,
};

test('argNames reads the parameter names after self', () => {
  expect(argNames(validParens, 'isValid')).toEqual(['s']);
  expect(argNames(twoSum, 'twoSum')).toEqual(['nums', 'target']);
});

test('argNames gives [] when the method is missing', () => {
  expect(argNames(validParens, 'twoSum')).toEqual([]);
  expect(argNames('', 'isValid')).toEqual([]);
});

test('argNames copes with default values and nested type brackets', () => {
  const starter = 'class Solution:\n    def f(self, grid: List[List[str]], k: int = 3) -> int:\n        pass\n';
  expect(argNames(starter, 'f')).toEqual(['grid', 'k']);
});

test('formatValue writes JSON-style values with no spaces after commas', () => {
  expect(formatValue('a"b')).toBe('"a\\"b"');
  expect(formatValue(true)).toBe('true');
  expect(formatValue(false)).toBe('false');
  expect(formatValue(null)).toBe('null');
  expect(formatValue([1, 2, 3])).toBe('[1,2,3]');
  expect(formatValue([['a', 'b'], []])).toBe('[["a","b"],[]]');
});

test('a function problem shows only its example tests, with argument names', () => {
  const p: Problem = {
    ...base, kind: 'function', method: 'isValid', starter: validParens,
    tests: [{ args: ['{[]}()'], expected: true, example: true }, { args: ['x'], expected: false, example: false }],
  };
  expect(examplesFor(p)).toEqual([{ input: 's = "{[]}()"', output: 'true' }]);
});

test('several arguments are joined with commas', () => {
  const p: Problem = {
    ...base, kind: 'function', method: 'twoSum', starter: twoSum,
    tests: [{ args: [[2, 7, 11, 15], 9], expected: [0, 1], example: true }],
  };
  expect(examplesFor(p)).toEqual([{ input: 'nums = [2,7,11,15], target = 9', output: '[0,1]' }]);
});

test('when the names cannot be found, arguments are called arg1, arg2…', () => {
  const p: Problem = {
    ...base, kind: 'function', method: 'twoSum', starter: '',
    tests: [{ args: [[1], 2], expected: [], example: true }],
  };
  expect(examplesFor(p)[0].input).toBe('arg1 = [1], arg2 = 2');
});

test('a design problem shows the ops on the first line and the args on the second', () => {
  const p: Problem = {
    ...base, kind: 'design', class_name: 'MinStack', starter: 'class MinStack:\n    pass\n',
    tests: [
      { ops: ['MinStack', 'push', 'getMin'], args: [[], [5], []], expected: [null, null, 5], example: true },
      { ops: ['MinStack'], args: [[]], expected: [null], example: false },
    ],
  };
  expect(examplesFor(p)).toEqual([{ input: '["MinStack","push","getMin"]\n[[],[5],[]]', output: '[null,null,5]' }]);
});

test('a problem with no tests has no examples', () => {
  expect(examplesFor(base)).toEqual([]);
});
