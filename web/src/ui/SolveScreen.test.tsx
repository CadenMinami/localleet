import { act, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { SolveScreen } from './SolveScreen';
import { Services } from '../app/services';
import { LocalStore } from '../store/db';
import type { RunOutcome, TraceOutcome } from '../runner/client';
import type { Bundle, Problem, TestResult } from '../domain/types';
import { RunNoter } from '../notes/runNotes';
import type { FetchFn } from '../hints/hintClient';

// The real editor needs a browser layout engine; a textarea stands in for it here.
vi.mock('./Editor', () => ({
  Editor: (props: { value: string; onChange: (v: string) => void; highlightLine?: number | null }) => (
    <textarea aria-label="Code" value={props.value} data-highlight={props.highlightLine ?? ''}
      onInput={(e) => props.onChange((e.target as HTMLTextAreaElement).value)} />
  ),
}));

const problem: Problem = {
  slug: 'two-sum', title: 'Two Sum', unit: 'arrays-hashing', difficulty: 'easy', url: 'https://leetcode.com/problems/two-sum/',
  authored: true, statement: 'Find **two** indices.', constraints: ['2 <= n'], starter: 'class Solution:\n    pass\n',
  kind: 'function', method: 'twoSum', tests: [],
};
// A second problem with example and hidden tests, for the worked examples.
const parens: Problem = {
  slug: 'valid-parentheses', title: 'Valid Parentheses', unit: 'stack', difficulty: 'easy', url: 'https://leetcode.com/problems/valid-parentheses/',
  authored: true, statement: 'Check the brackets.', constraints: ['1 <= s.length'], kind: 'function', method: 'isValid',
  starter: 'class Solution:\n    def isValid(self, s: str) -> bool:\n        pass\n',
  tests: [
    { args: ['{[]}()'], expected: true, example: true },
    { args: ['(]'], expected: false, example: true },
    { args: ['hidden-case'], expected: false, example: false },
  ],
};
const bundle: Bundle = { units: [{ slug: 'arrays-hashing', title: 'Arrays & Hashing' }], problems: [problem, parens], judge: {} };

const pass = (i: number): TestResult => ({ index: i, passed: true, input: '[1, 2], 3', expected: '[0, 1]', actual: '[0, 1]', stdout: '', error: null });
const fail = (i: number): TestResult => ({ ...pass(i), passed: false, input: '[3, 3], 6', actual: '[]' });

/** Find a button once it can be pressed (Run and Submit wait for the code to load). */
async function ready(name: string): Promise<HTMLButtonElement> {
  const button = (await screen.findByRole('button', { name })) as HTMLButtonElement;
  await waitFor(() => expect(button.disabled).toBe(false));
  return button;
}

// By default the Mac never answers a run-note request, so the plain note stays.
const silentFetch: FetchFn = () => new Promise<Response>(() => {});

let n = 0;
function setup(
  outcome: (which: string) => RunOutcome, slug = 'two-sum', traceOutcome: TraceOutcome = { timedOut: true },
  fetchFn: FetchFn = silentFetch,
) {
  const store = new LocalStore(`solve-${++n}`);
  const runNoter = new RunNoter(store, fetchFn);
  const calls: string[] = [];
  const traced: string[] = [];
  const runner = {
    warmUp: async () => {},
    runTests: async (_c: string, _p: Problem, which: 'examples' | 'all') => { calls.push(which); return outcome(which); },
    trace: async (c: string) => { traced.push(c); return traceOutcome; },
  };
  const { unmount } = render(
    <Services.Provider value={{ bundle, store, sync: null, runner, runNoter, today: () => '2026-12-14' }}>
      <SolveScreen slug={slug} />
    </Services.Provider>,
  );
  return { store, calls, traced, unmount };
}

/** Tap away the pass celebration so the Reflection shows. */
async function dismissCelebration() {
  fireEvent.click(await screen.findByRole('dialog', { name: 'Solved!' }));
}

/** Pass a Submit, wait until the attempt is stored, and get past the celebration;
 *  returns that attempt. */
async function passAndSave(store: LocalStore) {
  fireEvent.click(await ready('Submit'));
  await waitFor(async () => expect(await store.allAttempts()).toHaveLength(1));
  await dismissCelebration();
  return (await store.allAttempts())[0];
}

test('a passing Submit saves at once with the suggested rating and says so', async () => {
  const { store, calls } = setup(() => ({ timedOut: false, results: [pass(0), pass(1)] }));
  const a = await passAndSave(store);
  expect(a).toMatchObject({ problemSlug: 'two-sum', kind: 'solve', passed: true, rating: 'easy', localDay: '2026-12-14', maxHintLevel: 0 });
  expect(await screen.findByText(/Saved to your review sheet/)).toBeTruthy();
  expect(calls).toEqual(['all']);
});

test('changing the rating writes an override and does not add an attempt', async () => {
  const { store } = setup(() => ({ timedOut: false, results: [pass(0)] }));
  const a = await passAndSave(store);
  fireEvent.click(await screen.findByRole('button', { name: /^Shaky/ }));
  await waitFor(async () => expect(await store.getKv(`rating:${a.id}`)).toBe('shaky'));
  expect(await store.allAttempts()).toHaveLength(1);
});

test('a reflection is saved shortly after the last change', async () => {
  const { store } = setup(() => ({ timedOut: false, results: [pass(0)] }));
  const a = await passAndSave(store);
  fireEvent.input(await screen.findByLabelText('What did you miss?'), { target: { value: 'empty input' } });
  fireEvent.click(screen.getByRole('button', { name: 'Edge case' }));
  expect(await store.getKv(`reflect:${a.id}`)).toBeUndefined();
  await waitFor(async () => expect(await store.getKv(`reflect:${a.id}`)).toEqual({ tags: ['edge-case'], missed: 'empty input', keyIdea: '' }));
});

test('a reflection typed just before leaving is still saved', async () => {
  const { store, unmount } = setup(() => ({ timedOut: false, results: [pass(0)] }));
  const a = await passAndSave(store);
  fireEvent.input(await screen.findByLabelText('Key idea to remember'), { target: { value: 'two pointers' } });
  unmount();
  await waitFor(async () => expect(await store.getKv(`reflect:${a.id}`)).toEqual({ tags: [], missed: '', keyIdea: 'two pointers' }));
});

test('two quick Submit clicks still store one attempt', async () => {
  const { store } = setup(() => ({ timedOut: false, results: [pass(0)] }));
  const submit = await ready('Submit');
  fireEvent.click(submit);
  fireEvent.click(submit);
  await dismissCelebration();
  await screen.findByText(/Saved to your review sheet/);
  await new Promise((r) => setTimeout(r, 50));
  expect(await store.allAttempts()).toHaveLength(1);
});

test('two quick Submit clicks run the tests only once', async () => {
  const { calls } = setup(() => ({ timedOut: false, results: [pass(0)] }));
  const submit = await ready('Submit');
  // Both clicks land before Preact re-renders, so the button isn't disabled yet.
  act(() => {
    submit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    submit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await dismissCelebration();
  expect(calls).toEqual(['all']);
});

test('if storing the attempt fails, the user is told and can submit again', async () => {
  const { store } = setup(() => ({ timedOut: false, results: [pass(0)] }));
  vi.spyOn(store, 'addAttempt').mockRejectedValueOnce(new Error('disk full'));
  fireEvent.click(await ready('Submit'));
  expect(await screen.findByText("Couldn't save this attempt on this device. Try again.")).toBeTruthy();
  expect(await store.allAttempts()).toHaveLength(0);
  fireEvent.click(await ready('Submit'));
  await dismissCelebration();
  expect(await screen.findByText(/Saved to your review sheet/)).toBeTruthy();
  expect(await store.allAttempts()).toHaveLength(1);
});

test('if only clearing the draft fails, the attempt still counts once and the reflection shows', async () => {
  const { store } = setup(() => ({ timedOut: false, results: [pass(0)] }));
  const realPutKv = store.putKv.bind(store);
  vi.spyOn(store, 'putKv').mockImplementation((key, value) =>
    key.startsWith('draft:') && value === null ? Promise.reject(new Error('disk full')) : realPutKv(key, value));
  fireEvent.click(await ready('Submit'));
  await dismissCelebration();
  expect(await screen.findByText(/Saved to your review sheet/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Submit' })).toBeNull();
  expect(await store.allAttempts()).toHaveLength(1);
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

test('Give up stores a failed attempt and opens the reflection with the rating fixed', async () => {
  const { store } = setup(() => ({ timedOut: false, results: [] }));
  fireEvent.click(await screen.findByRole('button', { name: 'Give up' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Yes, count it as failed' }));
  await waitFor(async () => expect(await store.allAttempts()).toHaveLength(1));
  expect((await store.allAttempts())[0]).toMatchObject({ passed: false, rating: 'failed' });
  expect(await screen.findByText(/Counted as failed/)).toBeTruthy();
  // Giving up is not a win, so there is no celebration.
  expect(screen.queryByText('Solved!')).toBeNull();
  for (const name of [/^Easy/, /^Shaky/, /^Failed/]) {
    expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true);
  }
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
  const runner = { warmUp: async () => {}, runTests: async () => ({ timedOut: true }) as RunOutcome, trace: async () => ({ timedOut: true as const }) };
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

test('the header links to a mock interview on this problem', async () => {
  setup(() => ({ timedOut: true }));
  expect((await screen.findByRole('link', { name: 'Mock interview' })).getAttribute('href')).toBe('#/interview/two-sum');
});

test('the statement renders with formatting and links to the original', async () => {
  setup(() => ({ timedOut: true }));
  expect((await screen.findByText('two')).tagName).toBe('STRONG');
  expect(screen.getByRole('link', { name: /LeetCode/ }).getAttribute('href')).toBe(problem.url);
});

test('when hints are unreachable, Run and Submit still work', async () => {
  const { HintPanel } = await import('./HintPanel');
  const store = new LocalStore(`solve-${++n}`);
  const runner = { warmUp: async () => {}, runTests: async () => ({ timedOut: false, results: [pass(0)] }) as RunOutcome, trace: async () => ({ timedOut: true as const }) };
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

test('the reflection shows the real next review day, and it moves when the rating changes', async () => {
  const { store } = setup(() => ({ timedOut: false, results: [pass(0)] }));
  await passAndSave(store);
  // A first Easy is 7 days out.
  expect(await screen.findByText(/Back on .*Dec 21/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /^Failed/ }));
  expect(await screen.findByText('Back tomorrow')).toBeTruthy();
});

test('a Python crash is explained, not shown as "0 of 0 passed"', async () => {
  setup(() => ({ timedOut: false, results: [], crashed: 'RangeError: Maximum call stack size exceeded' }));
  fireEvent.click(await ready('Run'));
  expect(await screen.findByText(/Python crashed/)).toBeTruthy();
  expect(screen.getByText(/deeper than the browser can handle.*bottom-up loop or an explicit stack/)).toBeTruthy();
  expect(screen.queryByText(/recursion limit/)).toBeNull();
  expect(screen.queryByText(/0 of 0 passed/)).toBeNull();
});

test('a pass celebrates first, with the XP, streak and goal, then shows the reflection', async () => {
  const { store } = setup(() => ({ timedOut: false, results: [pass(0), pass(1)] }));
  fireEvent.click(await ready('Submit'));
  expect(await screen.findByText('Solved!')).toBeTruthy();
  // Easy, no hints: 10 x 1.5. First solve today: streak 1, goal 1 of 1.
  expect(screen.getByText('+15')).toBeTruthy();
  expect(screen.getByText('1/1')).toBeTruthy();
  expect(screen.getByText('Two Sum · 2 of 2 tests')).toBeTruthy();
  expect(screen.queryByText(/Saved to your review sheet/)).toBeNull();
  await waitFor(async () => expect(await store.allAttempts()).toHaveLength(1));
  await dismissCelebration();
  expect(await screen.findByText(/Saved to your review sheet/)).toBeTruthy();
  expect(screen.queryByText('Solved!')).toBeNull();
});

test('the celebration counts earlier solves and the streak from before today', async () => {
  const store = new LocalStore(`solve-${++n}`);
  const earlier = (id: string, localDay: string) => ({ id, problemSlug: 'x', deviceId: 'd', createdAt: `${localDay}T09:00:00.000Z`, localDay,
    kind: 'solve' as const, passed: true, rating: 'easy' as const, maxHintLevel: 0 as const, code: '', dueDay: null });
  await store.addAttempt(earlier('y1', '2026-12-12'));
  await store.addAttempt(earlier('y2', '2026-12-13'));
  await store.addAttempt(earlier('t1', '2026-12-14'));
  await store.putKv('settings', { dailyGoal: 1, importDone: true });
  const runner = { warmUp: async () => {}, runTests: async () => ({ timedOut: false, results: [pass(0)] }) as RunOutcome, trace: async () => ({ timedOut: true as const }) };
  render(<Services.Provider value={{ bundle, store, sync: null, runner, today: () => '2026-12-14' }}><SolveScreen slug="two-sum" /></Services.Provider>);
  fireEvent.click(await ready('Submit'));
  await screen.findByText('Solved!');
  // Dec 12, 13 and 14 all met the goal of 1: a 3-day streak. Two solves today,
  // counting the new one only once.
  expect(screen.getByText('3')).toBeTruthy();
  expect(screen.getByText('2/1')).toBeTruthy();
});

test('the Problem tab opens with what you wrote last time', async () => {
  const { store } = setup(() => ({ timedOut: true }));
  const id = 'earlier';
  await store.addAttempt({
    id, problemSlug: 'two-sum', deviceId: 'd', createdAt: '2026-12-10T12:00:00.000Z', localDay: '2026-12-10',
    kind: 'solve', passed: true, rating: 'shaky', maxHintLevel: 0, code: '', dueDay: null,
  });
  await store.putKv(`reflect:${id}`, { tags: ['edge-case'], missed: 'empty input', keyIdea: 'check length first' });
  await store.putKv(`rating:${id}`, 'easy');
  const problemPane = screen.getByRole('region', { name: 'Problem' });
  await waitFor(() => expect(problemPane.textContent).toContain('📝 Last time (Dec 10 · Easy)'));
  expect(problemPane.firstElementChild!.className).toBe('last-time');
  expect(problemPane.textContent).toContain('Edge case');
  expect(problemPane.textContent).toContain('empty input');
});

test('a later attempt with no reflection does not hide the earlier Last time card', async () => {
  const { store } = setup(() => ({ timedOut: true }));
  const base = { problemSlug: 'two-sum', deviceId: 'd', kind: 'solve' as const, passed: true, maxHintLevel: 0 as const, code: '', dueDay: null };
  await store.addAttempt({ ...base, id: 'noted', createdAt: '2026-12-10T12:00:00.000Z', localDay: '2026-12-10', rating: 'shaky' });
  await store.addAttempt({ ...base, id: 'quick', createdAt: '2026-12-13T12:00:00.000Z', localDay: '2026-12-13', rating: 'easy' });
  await store.putKv('reflect:noted', { tags: ['edge-case'], missed: 'empty input', keyIdea: '' });
  const problemPane = screen.getByRole('region', { name: 'Problem' });
  await waitFor(() => expect(problemPane.textContent).toContain('📝 Last time (Dec 10 · Shaky)'));
  expect(problemPane.textContent).toContain('empty input');
});

test('the Problem pane shows worked examples between the statement and the constraints', async () => {
  setup(() => ({ timedOut: true }), 'valid-parentheses');
  const problemPane = screen.getByRole('region', { name: 'Problem' });
  expect(problemPane.textContent).toContain('Example 1');
  expect(problemPane.textContent).toContain('Example 2');
  expect(problemPane.textContent).toContain('s = "{[]}()"');
  expect(problemPane.textContent).toContain('Output: true');
  // Hidden tests stay hidden.
  expect(problemPane.textContent).not.toContain('hidden-case');
  expect(problemPane.textContent).not.toContain('Example 3');
  const order = [...problemPane.children].map((el) => el.className);
  expect(order.indexOf('statement')).toBeLessThan(order.indexOf('examples'));
  expect(order.indexOf('examples')).toBeLessThan(order.indexOf('constraints'));
});

test('a problem with no example tests shows no Examples section', () => {
  setup(() => ({ timedOut: true }));
  expect(screen.getByRole('region', { name: 'Problem' }).querySelector('.examples')).toBeNull();
});

test('the Visualize tab records the code as it is in the editor now', async () => {
  const { traced } = setup(() => ({ timedOut: true }), 'valid-parentheses');
  const code = await screen.findByLabelText('Code');
  fireEvent.input(code, { target: { value: 'class Solution: live edit' } });
  fireEvent.click(screen.getByRole('tab', { name: 'Visualize' }));
  expect(await screen.findByText('Your code took longer than 3 seconds here. Run it to see what happens.')).toBeTruthy();
  expect(traced).toEqual(['class Solution: live edit']);
});

/** Pretend the screen is at least 900 px wide (the two-column layout). */
function wideScreen() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 900px)', media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
}

// One step on line 3 of the parentheses starter code.
const oneStep: TraceOutcome = {
  timedOut: false,
  result: { steps: [{ line: 3, event: 'line', frames: [{ name: 'isValid', depth: 0, locals: {} }] }], heap: [{}] },
};

const pane = (name: string) => screen.getByRole('region', { name });
const tabNames = () => screen.getAllByRole('tab').map((t) => t.textContent);

test('wide: Visualize takes the left column and the code editor stays', async () => {
  wideScreen();
  setup(() => ({ timedOut: true }), 'valid-parentheses');
  await screen.findByLabelText('Code');
  fireEvent.click(screen.getByRole('tab', { name: 'Visualize' }));
  expect(pane('Visualize').classList.contains('is-left-active')).toBe(true);
  expect(pane('Problem').classList.contains('is-left-active')).toBe(false);
  expect(pane('Code editor').querySelector('textarea')).toBeTruthy();
  expect(pane('Code editor').parentElement!.classList.contains('shows-visualize')).toBe(false);
});

test('wide: the tabs read Problem, Visualize, Hints, then Code', () => {
  wideScreen();
  setup(() => ({ timedOut: true }));
  expect(tabNames()).toEqual(['Problem', 'Visualize', 'Hints', 'Code', 'Results']);
});

test('wide: Run leaves the left column alone', async () => {
  wideScreen();
  setup(() => ({ timedOut: false, results: [pass(0)] }), 'valid-parentheses');
  fireEvent.click(screen.getByRole('tab', { name: 'Visualize' }));
  fireEvent.click(await ready('Run'));
  await screen.findByText(/1 of 1 passed/);
  expect(pane('Visualize').classList.contains('is-left-active')).toBe(true);
});

test('wide: the running line shows in the editor, not in a code strip', async () => {
  wideScreen();
  setup(() => ({ timedOut: true }), 'valid-parentheses', oneStep);
  const code = await screen.findByLabelText('Code');
  fireEvent.click(screen.getByRole('tab', { name: 'Visualize' }));
  await waitFor(() => expect(code.getAttribute('data-highlight')).toBe('3'), { timeout: 2000 });
  expect(screen.queryByLabelText('Your code')).toBeNull();
  // Back to the problem: Visualize is out of sight, so nothing is marked.
  fireEvent.click(screen.getByRole('tab', { name: 'Problem' }));
  expect(code.getAttribute('data-highlight')).toBe('');
});

test('narrow: Visualize is a tab like before, with its own code strip and no editor mark', async () => {
  setup(() => ({ timedOut: true }), 'valid-parentheses', oneStep);
  expect(tabNames()).toEqual(['Problem', 'Code', 'Visualize', 'Results', 'Hints']);
  const code = await screen.findByLabelText('Code');
  fireEvent.click(screen.getByRole('tab', { name: 'Visualize' }));
  expect(pane('Visualize').classList.contains('is-active')).toBe(true);
  expect(pane('Code editor').classList.contains('is-active')).toBe(false);
  expect(await screen.findByLabelText('Your code', {}, { timeout: 2000 })).toBeTruthy();
  expect(code.getAttribute('data-highlight')).toBe('');
});

test('the solve screen uses the calm style', async () => {
  setup(() => ({ timedOut: false, results: [pass(0)] }));
  const tabs = await screen.findByRole('tablist', { name: 'Sections' });
  expect(tabs.closest('.screen')?.classList.contains('calm')).toBe(true);
});

test('Run is marked so the calm style keeps its raised edge', async () => {
  setup(() => ({ timedOut: false, results: [pass(0)] }));
  expect((await ready('Run')).classList.contains('run')).toBe(true);
});

// ---- run notes ----

/** The run-note keys stored for a problem. */
async function runNoteKeys(store: LocalStore, slug = 'two-sum') {
  return (await store.allKv()).filter((r) => r.key.startsWith(`runnote:${slug}:`) && r.value !== null);
}

test('a failed run saves a run note', async () => {
  const { store } = setup(() => ({ timedOut: false, results: [fail(0)] }));
  fireEvent.click(await ready('Run'));
  await screen.findByText(/0 of 1 passed/);
  await waitFor(async () => expect(await runNoteKeys(store)).toHaveLength(1));
  expect((await runNoteKeys(store))[0].value).toMatchObject({ slug: 'two-sum', runKind: 'run', source: 'auto' });
});

test('a passing run saves no note', async () => {
  const { store } = setup(() => ({ timedOut: false, results: [pass(0)] }));
  fireEvent.click(await ready('Run'));
  await screen.findByText(/1 of 1 passed/);
  await new Promise((r) => setTimeout(r, 50));
  expect(await runNoteKeys(store)).toHaveLength(0);
});

test('a thrown run saves no note', async () => {
  const { store } = setup(() => { throw new Error('worker gone'); });
  fireEvent.click(await ready('Run'));
  await screen.findByText(/Python couldn.t start/);
  await new Promise((r) => setTimeout(r, 50));
  expect(await runNoteKeys(store)).toHaveLength(0);
});

test('Run stays enabled while a note is being written', async () => {
  setup(() => ({ timedOut: false, results: [fail(0)] }));
  fireEvent.click(await ready('Run'));
  await screen.findByText(/0 of 1 passed/);
  expect(await screen.findByText('Writing a note…')).toBeTruthy();
  expect((screen.getByRole('button', { name: 'Run' }) as HTMLButtonElement).disabled).toBe(false);
});

test('the writing line goes away once the note is written', async () => {
  const fetchFn: FetchFn = async () => new Response(JSON.stringify({ note: 'Wrong order.', tag: 'pattern' }), { status: 200 });
  setup(() => ({ timedOut: false, results: [fail(0)] }), 'two-sum', undefined, fetchFn);
  fireEvent.click(await ready('Run'));
  await screen.findByText(/0 of 1 passed/);
  await waitFor(() => expect(screen.queryByText('Writing a note…')).toBeNull());
});

test('second failed run sends the first run\'s code as previousCode', async () => {
  const bodies: Record<string, unknown>[] = [];
  const fetchFn: FetchFn = async (_url, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ note: 'n', tag: 'other' }), { status: 200 });
  };
  setup(() => ({ timedOut: false, results: [fail(0)] }), 'two-sum', undefined, fetchFn);
  fireEvent.click(await ready('Run'));
  await waitFor(() => expect(bodies).toHaveLength(1));
  expect(bodies[0]).toMatchObject({ previousCode: null, code: 'class Solution:\n    pass\n', title: 'Two Sum', statement: 'Find **two** indices.' });
  fireEvent.input(screen.getByLabelText('Code'), { target: { value: 'second try' } });
  fireEvent.click(await ready('Run'));
  await waitFor(() => expect(bodies).toHaveLength(2));
  expect(bodies[1]).toMatchObject({ previousCode: 'class Solution:\n    pass\n', code: 'second try' });
});

test('a passing run clears the previous code', async () => {
  const bodies: Record<string, unknown>[] = [];
  const fetchFn: FetchFn = async (_url, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ note: 'n', tag: 'other' }), { status: 200 });
  };
  let results = [fail(0)];
  setup(() => ({ timedOut: false, results }), 'two-sum', undefined, fetchFn);
  fireEvent.click(await ready('Run'));
  await waitFor(() => expect(bodies).toHaveLength(1));
  results = [pass(0)];
  fireEvent.click(await ready('Run'));
  await screen.findByText(/1 of 1 passed/);
  results = [fail(0)];
  fireEvent.click(await ready('Run'));
  await waitFor(() => expect(bodies).toHaveLength(2));
  expect(bodies[1]).toMatchObject({ previousCode: null });
});
