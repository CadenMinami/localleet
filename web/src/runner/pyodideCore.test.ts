// @vitest-environment node
// Runs the real judge inside real Pyodide, the same way the browser worker does.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPyodide } from 'pyodide';
import { installJudge, runInPyodide } from './pyodideCore';

const bundle = JSON.parse(readFileSync(join(__dirname, '../../public/bundle.json'), 'utf8'));
const twoSum = bundle.problems.find((p: { slug: string }) => p.slug === 'two-sum');
const minStack = bundle.problems.find((p: { slug: string }) => p.slug === 'min-stack');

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
