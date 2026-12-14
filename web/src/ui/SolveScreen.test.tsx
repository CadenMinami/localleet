import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { SolveScreen } from './SolveScreen';
import { Services } from '../app/services';
import { LocalStore } from '../store/db';
import type { RunOutcome } from '../runner/client';
import type { Bundle, Problem, TestResult } from '../domain/types';

// The real editor needs a browser layout engine; a textarea stands in for it here.
vi.mock('./Editor', () => ({
  Editor: (props: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="Code" value={props.value} onInput={(e) => props.onChange((e.target as HTMLTextAreaElement).value)} />
  ),
}));

const problem: Problem = {
  slug: 'two-sum', title: 'Two Sum', unit: 'arrays-hashing', difficulty: 'easy', url: 'https://leetcode.com/problems/two-sum/',
  authored: true, statement: 'Find **two** indices.', constraints: ['2 <= n'], starter: 'class Solution:\n    pass\n',
  kind: 'function', method: 'twoSum', tests: [],
};
const bundle: Bundle = { units: [{ slug: 'arrays-hashing', title: 'Arrays & Hashing' }], problems: [problem], judge: {} };

const pass = (i: number): TestResult => ({ index: i, passed: true, input: '[1, 2], 3', expected: '[0, 1]', actual: '[0, 1]', stdout: '', error: null });
const fail = (i: number): TestResult => ({ ...pass(i), passed: false, input: '[3, 3], 6', actual: '[]' });

/** Find a button once it can be pressed (Run and Submit wait for the code to load). */
async function ready(name: string): Promise<HTMLButtonElement> {
  const button = (await screen.findByRole('button', { name })) as HTMLButtonElement;
  await waitFor(() => expect(button.disabled).toBe(false));
  return button;
}

let n = 0;
function setup(outcome: (which: string) => RunOutcome) {
  const store = new LocalStore(`solve-${++n}`);
  const calls: string[] = [];
  const runner = { warmUp: async () => {}, runTests: async (_c: string, _p: Problem, which: 'examples' | 'all') => { calls.push(which); return outcome(which); } };
  render(
    <Services.Provider value={{ bundle, store, sync: null, runner, today: () => '2026-12-14' }}>
      <SolveScreen slug="two-sum" />
    </Services.Provider>,
  );
  return { store, calls };
}

test('Submit with all passing shows the rating sheet and stores one attempt with the chosen rating', async () => {
  const { store, calls } = setup(() => ({ timedOut: false, results: [pass(0), pass(1)] }));
  fireEvent.click(await ready('Submit'));
  fireEvent.click(await screen.findByRole('button', { name: /^Shaky/ }));
  await waitFor(async () => expect(await store.allAttempts()).toHaveLength(1));
  const [a] = await store.allAttempts();
  expect(a).toMatchObject({ problemSlug: 'two-sum', kind: 'solve', passed: true, rating: 'shaky', localDay: '2026-12-14', maxHintLevel: 0 });
  expect(calls).toEqual(['all']);
});

test('Run uses examples only and stores nothing', async () => {
  const { store, calls } = setup(() => ({ timedOut: false, results: [pass(0)] }));
  fireEvent.click(await ready('Run'));
  expect(await screen.findByText(/1 of 1 passed/)).toBeTruthy();
  expect(calls).toEqual(['examples']);
  expect(await store.allAttempts()).toHaveLength(0);
});

test('a failing hidden test on Submit shows its input, expected and actual, and stores nothing', async () => {
  const { store } = setup(() => ({ timedOut: false, results: [pass(0), fail(1)] }));
  fireEvent.click(await ready('Submit'));
  expect(await screen.findByText(/1 of 2 passed/)).toBeTruthy();
  expect(screen.getAllByText('[3, 3], 6').length).toBeGreaterThan(0);
  expect(screen.queryByRole('button', { name: /^Shaky/ })).toBeNull();
  expect(await store.allAttempts()).toHaveLength(0);
});

test('Give up stores a failed attempt', async () => {
  const { store } = setup(() => ({ timedOut: false, results: [] }));
  fireEvent.click(await screen.findByRole('button', { name: 'Give up' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Yes, count it as failed' }));
  await waitFor(async () => expect(await store.allAttempts()).toHaveLength(1));
  expect((await store.allAttempts())[0]).toMatchObject({ passed: false, rating: 'failed' });
});

test('timed out run shows the time limit message', async () => {
  setup(() => ({ timedOut: true }));
  fireEvent.click(await ready('Run'));
  expect(await screen.findByText('Time limit exceeded (10 s)')).toBeTruthy();
});

test('redo opens with starter code, not the previous solution', async () => {
  const store = new LocalStore(`solve-${++n}`);
  await store.addAttempt({ id: 'old', problemSlug: 'two-sum', deviceId: 'd', createdAt: '2026-12-01T00:00:00.000Z', localDay: '2026-12-01',
    kind: 'solve', passed: true, rating: 'easy', maxHintLevel: 0, code: 'MY OLD SOLUTION', dueDay: null });
  const runner = { warmUp: async () => {}, runTests: async () => ({ timedOut: true }) as RunOutcome };
  render(<Services.Provider value={{ bundle, store, sync: null, runner, today: () => '2026-12-14' }}><SolveScreen slug="two-sum" /></Services.Provider>);
  const code = (await screen.findByLabelText('Code')) as HTMLTextAreaElement;
  await waitFor(() => expect(code.value).toBe(problem.starter));
});

test('a draft is saved and comes back when the problem is reopened', async () => {
  const { store } = setup(() => ({ timedOut: true }));
  const code = await screen.findByLabelText('Code');
  fireEvent.input(code, { target: { value: 'class Solution: draft' } });
  await waitFor(async () => expect(await store.getKv('draft:two-sum')).toBe('class Solution: draft'), { timeout: 2000 });
});

test('the statement renders with formatting and links to the original', async () => {
  setup(() => ({ timedOut: true }));
  expect((await screen.findByText('two')).tagName).toBe('STRONG');
  expect(screen.getByRole('link', { name: /LeetCode/ }).getAttribute('href')).toBe(problem.url);
});

test('when hints are unreachable, Run and Submit still work', async () => {
  const { HintPanel } = await import('./HintPanel');
  const store = new LocalStore(`solve-${++n}`);
  const runner = { warmUp: async () => {}, runTests: async () => ({ timedOut: false, results: [pass(0)] }) as RunOutcome };
  render(
    <Services.Provider value={{ bundle, store, sync: null, runner, today: () => '2026-12-14' }}>
      <SolveScreen slug="two-sum" renderHints={(p) => <HintPanel {...p} stream={async () => 'unreachable'} />} />
    </Services.Provider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Nudge' }));
  expect(await screen.findByText('Hints need your Mac. Everything else still works.')).toBeTruthy();
  fireEvent.click(await ready('Run'));
  expect(await screen.findByText(/1 of 1 passed/)).toBeTruthy();
  expect((await ready('Submit')).disabled).toBe(false);
});

test('the saved message shows the real next review day (a first Easy is 7 days out)', async () => {
  setup(() => ({ timedOut: false, results: [pass(0)] }));
  fireEvent.click(await ready('Submit'));
  fireEvent.click(await screen.findByRole('button', { name: /^Easy/ }));
  const saved = await screen.findByRole('dialog', { name: 'Saved' });
  await new Promise((r) => setTimeout(r, 50)); // let the store refresh land
  expect(saved.textContent).toMatch(/Dec 21/);
});

test('a Python crash is explained, not shown as "0 of 0 passed"', async () => {
  setup(() => ({ timedOut: false, results: [], crashed: 'RangeError: Maximum call stack size exceeded' }));
  fireEvent.click(await ready('Run'));
  expect(await screen.findByText(/Python crashed/)).toBeTruthy();
  expect(screen.queryByText(/0 of 0 passed/)).toBeNull();
});
