// @vitest-environment node
// Runs the real judge inside real Pyodide, the same way the browser worker does.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPyodide } from 'pyodide';
import { installJudge, runInPyodide, traceInPyodide } from './pyodideCore';

const bundle = JSON.parse(readFileSync(join(__dirname, '../../public/bundle.json'), 'utf8'));
const twoSum = bundle.problems.find((p: { slug: string }) => p.slug === 'two-sum');
const minStack = bundle.problems.find((p: { slug: string }) => p.slug === 'min-stack');
const palindrome = bundle.problems.find((p: { slug: string }) => p.slug === 'valid-palindrome');

const py = (async () => {
  const pyodide = await loadPyodide({ indexURL: join(__dirname, '../../node_modules/pyodide') });
  installJudge(pyodide, bundle.judge);
  return pyodide;
})();

// Loading Pyodide takes a few seconds, more on a busy machine. Wait for it here,
// with plenty of time, so the first test isn't charged for it against its 5 s limit.
beforeAll(() => py, 60_000);

const GOOD = 'class Solution:\n    def twoSum(self, nums: List[int], target: int) -> List[int]:\n' +
  '        seen = {}\n        for i, n in enumerate(nums):\n            if target - n in seen: return [seen[target - n], i]\n' +
  '            seen[n] = i\n';

test('a correct solution passes every test inside Pyodide', async () => {
  const results = runInPyodide(await py, GOOD, twoSum, 'all');
  expect(results.length).toBe(twoSum.tests.length);
  expect(results.every((r) => r.passed)).toBe(true);
});

test('examples only, and errors come back as data', async () => {
  expect(runInPyodide(await py, GOOD, twoSum, 'examples')).toHaveLength(2);
  const [r] = runInPyodide(await py, 'class Solution:\n  def twoSum(self', twoSum, 'examples');
  expect(r.error).toContain('SyntaxError');
});

test('design problems and print output work', async () => {
  const [r] = runInPyodide(await py, 'class MinStack:\n    def __init__(self): print("made")', minStack, 'examples');
  expect(r.passed).toBe(false);
  expect(r.stdout).toBe('made\n');
});

test('names defined by one run are gone in the next', async () => {
  runInPyodide(await py, 'LEFTOVER = 1\nclass Solution: pass', twoSum, 'examples');
  const [r] = runInPyodide(await py, 'class Solution:\n    def twoSum(self, n, t): return [LEFTOVER]', twoSum, 'examples');
  expect(r.error).toContain('NameError');
});

const PALINDROME = 'class Solution:\n    def isPalindrome(self, s: str) -> bool:\n' +
  '        t = [c.lower() for c in s if c.isalnum()]\n        return t == t[::-1]\n';

test('a trace of example 0 records steps and ends with the return', async () => {
  const result = traceInPyodide(await py, PALINDROME, palindrome, 0);
  if (!('steps' in result)) throw new Error(`expected steps, got ${JSON.stringify(result)}`);
  expect(result.steps.length).toBeGreaterThan(1);
  expect(result.heap).toHaveLength(result.steps.length);
  const last = result.steps[result.steps.length - 1];
  expect(last.event).toBe('return');
  expect(last.returned).toEqual({ t: 'bool', v: true });
  expect(last.frames[0].locals.s).toMatchObject({ t: 'str' });
});

test('a trace of broken code or a design problem comes back as data', async () => {
  expect(traceInPyodide(await py, 'class Solution:\n  def f(self', palindrome, 0)).toEqual({ error: expect.stringContaining('SyntaxError') });
  expect(traceInPyodide(await py, 'class MinStack: pass', minStack, 0)).toEqual({ unsupported: 'design' });
});
