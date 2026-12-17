import { act, fireEvent, render, screen } from '@testing-library/preact';
import { Visualizer } from './Visualizer';
import type { TraceOutcome } from '../../runner/client';
import type { Frame, Step, TraceResult, Value } from '../../domain/trace';
import type { Problem } from '../../domain/types';

const num = (v: number): Value => ({ t: 'num', v });
const frame = (name: string, depth: number, locals: Record<string, Value>): Frame => ({ name, depth, locals });
const step = (line: number, ...frames: Frame[]): Step => ({ line, event: 'line', frames });

const code = 'class Solution:\n    def f(self, n):\n        a = 1\n        b = 2\n        return a + b\n';

const problem: Problem = {
  slug: 'add', title: 'Add', unit: 'arrays-hashing', difficulty: 'easy', url: 'https://leetcode.com/problems/add/',
  authored: true, kind: 'function', method: 'f', starter: 'class Solution:\n    def f(self, n: int) -> int:\n        pass\n',
  tests: [
    { args: [1], expected: 3, example: true },
    { args: [2], expected: 3, example: true },
    { args: [9], expected: 3, example: false },
  ],
};

// Three steps on lines 3, 4, 5 of one call.
const threeSteps: TraceResult = {
  steps: [
    step(3, frame('f', 0, { n: num(1) })),
    step(4, frame('f', 0, { n: num(1), a: num(1) })),
    step(5, frame('f', 0, { n: num(1), a: num(1), b: num(2) })),
  ],
  heap: [{}, {}, {}],
};

/** A runner that answers every trace with `outcome`, and remembers what it was asked. */
function fakeRunner(outcome: TraceOutcome | Promise<TraceOutcome>) {
  const calls: { code: string; index: number }[] = [];
  return {
    calls,
    trace: (c: string, _p: Problem, index: number) => { calls.push({ code: c, index }); return Promise.resolve(outcome); },
  };
}

async function record(result: TraceResult = threeSteps, p: Problem = problem) {
  const runner = fakeRunner({ timedOut: false, result });
  const view = render(<Visualizer problem={p} code={code} runner={runner} />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Watch it run' })); });
  return { runner, ...view };
}

const readout = () => screen.getByText(/^Step \d+ of \d+/).textContent;

test('the step buttons move through the recording', async () => {
  await record();
  expect(readout()).toBe('Step 1 of 3 · line 3');
  fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
  expect(readout()).toBe('Step 2 of 3 · line 4');
  fireEvent.click(screen.getByRole('button', { name: 'Last step' }));
  expect(readout()).toBe('Step 3 of 3 · line 5');
  fireEvent.click(screen.getByRole('button', { name: 'Previous step' }));
  expect(readout()).toBe('Step 2 of 3 · line 4');
  fireEvent.click(screen.getByRole('button', { name: 'First step' }));
  expect(readout()).toBe('Step 1 of 3 · line 3');
});

test('the slider jumps to a step', async () => {
  await record();
  fireEvent.input(screen.getByRole('slider', { name: 'Step' }), { target: { value: '2' } });
  expect(readout()).toBe('Step 3 of 3 · line 5');
});

/** Moves fake time on, then lets the player draw what its loop set meanwhile. */
const tick = async (ms: number) => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
};

test('the player plays on its own, a beat per step, and starts over after a rest', async () => {
  vi.useFakeTimers();
  await record();
  expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
  await tick(380);
  expect(readout()).toBe('Step 2 of 3 · line 4');
  await tick(380);
  expect(readout()).toBe('Step 3 of 3 · line 5');
  await tick(2000);
  expect(readout()).toBe('Step 3 of 3 · line 5');
  await tick(500);
  expect(readout()).toBe('Step 1 of 3 · line 3');
});

test('at 2× Play steps every 190 ms', async () => {
  vi.useFakeTimers();
  await record();
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  fireEvent.click(screen.getByRole('radio', { name: '2×' }));
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  await tick(190);
  expect(readout()).toBe('Step 2 of 3 · line 4');
});

test('Pause stops the playback', async () => {
  vi.useFakeTimers();
  await record();
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  await tick(2000);
  expect(readout()).toBe('Step 1 of 3 · line 3');
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
});

test('the arrow keys step when the player has focus', async () => {
  await record();
  const next = screen.getByRole('button', { name: 'Next step' });
  fireEvent.keyDown(next, { key: 'ArrowRight' });
  fireEvent.keyDown(next, { key: 'ArrowRight' });
  expect(readout()).toBe('Step 3 of 3 · line 5');
  fireEvent.keyDown(next, { key: 'ArrowLeft' });
  expect(readout()).toBe('Step 2 of 3 · line 4');
});

test('the code strip highlights the current line', async () => {
  const { container } = await record();
  expect(container.querySelector('.vz-code .is-current')?.textContent).toContain('a = 1');
  fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
  expect(container.querySelector('.vz-code .is-current')?.textContent).toContain('b = 2');
});

test('the picked example is the one recorded, with the code it was given', async () => {
  const runner = fakeRunner({ timedOut: false, result: threeSteps });
  render(<Visualizer problem={problem} code={code} runner={runner} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Example 2' }));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Watch it run' })); });
  expect(runner.calls).toEqual([{ code, index: 1 }]);
});

test('editing the code does not record again until Watch it run is pressed', async () => {
  const { runner, rerender } = await record();
  rerender(<Visualizer problem={problem} code={`${code}# edited\n`} runner={runner} />);
  expect(runner.calls).toHaveLength(1);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Watch it run' })); });
  expect(runner.calls).toHaveLength(2);
  expect(runner.calls[1].code).toContain('# edited');
});

test('while recording it says so', async () => {
  const runner = { trace: () => new Promise<TraceOutcome>(() => {}) };
  render(<Visualizer problem={problem} code={code} runner={runner} />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Watch it run' })); });
  expect(screen.getByText('Recording…')).toBeTruthy();
});

test('a timeout says the recording stopped', async () => {
  const runner = fakeRunner({ timedOut: true });
  render(<Visualizer problem={problem} code={code} runner={runner} />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Watch it run' })); });
  expect(screen.getByText('Took longer than 10 seconds, so the recording stopped.')).toBeTruthy();
});

test('a recording cut short for size says so, and the steps still play', async () => {
  await record({ ...threeSteps, stopped: 'size' });
  expect(screen.getByText('Stopped early: the recording got too big to play back smoothly.')).toBeTruthy();
  expect(readout()).toBe('Step 1 of 3 · line 3');
});

test('hitting the step cap says so, and the steps still play', async () => {
  await record({ ...threeSteps, stopped: 'cap' } as TraceResult);
  expect(screen.getByText('Stopped after 2000 steps (is there an infinite loop?)')).toBeTruthy();
  expect(readout()).toBe('Step 1 of 3 · line 3');
});

test('an error after the steps (judge-side) shows next to the player', async () => {
  const { container } = await record({ ...threeSteps, error: 'TypeError: encode must return a string' });
  expect(screen.getByText('TypeError: encode must return a string')).toBeTruthy();
  expect(container.querySelector('.vz-message.error-text')).toBeTruthy();
  expect(readout()).toBe('Step 1 of 3 · line 3');
});

test("an error the last step already shows isn't repeated above the player", async () => {
  const failing: Step = { ...step(5, frame('f', 0, { n: num(1) })), event: 'exception', error: 'IndexError: list index out of range (line 5)' };
  const { container } = await record({ ...threeSteps, steps: [...threeSteps.steps.slice(0, 2), failing], error: 'IndexError: list index out of range' });
  expect(container.querySelector('.vz-message.error-text')).toBeNull();
  expect(readout()).toBe('Step 1 of 3 · line 3');
});

test('an error before any step shows the error text', async () => {
  await record({ error: 'SyntaxError: invalid syntax (line 2)' });
  expect(screen.getByText('SyntaxError: invalid syntax (line 2)')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
});

test('a design problem from the trace says it is coming later', async () => {
  await record({ unsupported: 'design' });
  expect(screen.getByText('Visualizing class problems is coming later.')).toBeTruthy();
});

test('a design problem says so up front', () => {
  const runner = fakeRunner({ timedOut: true });
  render(<Visualizer problem={{ ...problem, kind: 'design' }} code={code} runner={runner} />);
  expect(screen.getByText('Visualizing class problems is coming later.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Watch it run' })).toBeNull();
});

test('the call stack shows with more than one frame, and tapping one shows it', async () => {
  const deep: TraceResult = {
    steps: [{
      line: 3, event: 'line', hiddenFrames: 5,
      frames: [frame('f', 0, { n: num(10) }), frame('go', 6, { x: num(77) })],
    }],
    heap: [{}],
  };
  await record(deep);
  const stack = screen.getByRole('list', { name: 'Call stack' });
  expect(stack.textContent).toContain('… 5 more calls …');
  // The innermost call is drawn first.
  expect(screen.getByRole('img').getAttribute('aria-label')).toContain('x = 77');
  fireEvent.click(screen.getByRole('button', { name: /^f/ }));
  expect(screen.getByRole('img').getAttribute('aria-label')).toContain('n = 10');
});

test('one frame shows no call stack', async () => {
  await record();
  expect(screen.queryByRole('list', { name: 'Call stack' })).toBeNull();
});

test('the example picker is locked while recording, so a reply lands under its own example', async () => {
  let reply: (o: TraceOutcome) => void = () => {};
  const runner = { trace: () => new Promise<TraceOutcome>((r) => { reply = r; }) };
  render(<Visualizer problem={problem} code={code} runner={runner} />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Watch it run' })); });
  const second = screen.getByRole('radio', { name: 'Example 2' }) as HTMLInputElement;
  expect(second.disabled).toBe(true);
  await act(async () => { reply({ timedOut: false, result: threeSteps }); });
  expect((screen.getByRole('radio', { name: 'Example 1' }) as HTMLInputElement).checked).toBe(true);
  expect(readout()).toBe('Step 1 of 3 · line 3');
});

test('"Watch it run" keeps keyboard focus while recording, and ignores presses until done', async () => {
  let reply: (o: TraceOutcome) => void = () => {};
  const calls: number[] = [];
  const runner = { trace: (_c: string, _p: Problem, i: number) => { calls.push(i); return new Promise<TraceOutcome>((r) => { reply = r; }); } };
  render(<Visualizer problem={problem} code={code} runner={runner} />);
  const watch = screen.getByRole('button', { name: 'Watch it run' }) as HTMLButtonElement;
  watch.focus();
  await act(async () => { fireEvent.click(watch); });
  expect(watch.disabled).toBe(false);
  expect(watch.getAttribute('aria-disabled')).toBe('true');
  expect(document.activeElement).toBe(watch);
  await act(async () => { fireEvent.click(watch); });
  expect(calls).toHaveLength(1);
  await act(async () => { reply({ timedOut: false, result: threeSteps }); });
  expect(watch.getAttribute('aria-disabled')).toBe('false');
  expect(readout()).toBe('Step 1 of 3 · line 3');
});

test('picking another example clears the old recording', async () => {
  await record();
  fireEvent.click(screen.getByRole('radio', { name: 'Example 2' }));
  expect(screen.queryByText(/^Step \d+ of \d+/)).toBeNull();
});

test('the trace index counts only example tests, in order', async () => {
  const hiddenFirst: Problem = { ...problem, tests: [{ args: [9], expected: 3, example: false }, ...(problem.tests ?? []).slice(0, 2)] };
  const runner = fakeRunner({ timedOut: false, result: threeSteps });
  render(<Visualizer problem={hiddenFirst} code={code} runner={runner} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Example 2' }));
  expect(screen.getByText('n = 2')).toBeTruthy();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Watch it run' })); });
  expect(runner.calls[0].index).toBe(1);
});

test('the step buttons stay focusable at the ends, so the arrow keys keep working', async () => {
  await record();
  const next = screen.getByRole('button', { name: 'Next step' }) as HTMLButtonElement;
  next.focus();
  fireEvent.keyDown(next, { key: 'ArrowRight' });
  fireEvent.keyDown(next, { key: 'ArrowRight' });
  expect(readout()).toBe('Step 3 of 3 · line 5');
  expect(next.disabled).toBe(false);
  expect(next.getAttribute('aria-disabled')).toBe('true');
  expect(document.activeElement).toBe(next);
  fireEvent.click(next); // does nothing at the end
  expect(readout()).toBe('Step 3 of 3 · line 5');
  fireEvent.keyDown(next, { key: 'ArrowLeft' });
  expect(readout()).toBe('Step 2 of 3 · line 4');
  expect((screen.getByRole('button', { name: 'First step' }) as HTMLButtonElement).disabled).toBe(false);
});

test('playback pauses when the tab is hidden', async () => {
  vi.useFakeTimers();
  const runner = fakeRunner({ timedOut: false, result: threeSteps });
  const { rerender } = render(<Visualizer problem={problem} code={code} runner={runner} active />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Watch it run' })); });
  expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
  rerender(<Visualizer problem={problem} code={code} runner={runner} active={false} />);
  await tick(2000);
  expect(readout()).toBe('Step 1 of 3 · line 3');
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
});

test('the player points arrows at the sequence the recorded code indexes', async () => {
  const str = (v: string): Value => ({ t: 'str', v });
  const palindrome = 'class Solution:\n    def f(self, s):\n        t = s.lower()\n        l, r = 0, len(t)\n        return t[l] == t[r - 1]\n';
  const result: TraceResult = {
    steps: [step(5, frame('f', 0, { s: str('Ab'), t: str('ab'), l: num(0), r: num(2) }))],
    heap: [{}],
  };
  const runner = fakeRunner({ timedOut: false, result });
  const { container } = render(<Visualizer problem={problem} code={palindrome} runner={runner} />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Watch it run' })); });
  const rows = [...container.querySelectorAll('.vz-array')];
  expect(rows.map((r) => r.querySelector('.vz-label')?.textContent)).toEqual(['t']);
  expect(rows[0].querySelectorAll('.vz-pointer')).toHaveLength(2);
});

test('editing the code after recording does not move the arrows', async () => {
  const str = (v: string): Value => ({ t: 'str', v });
  const recorded = 'class Solution:\n    def f(self, s):\n        t = s.lower()\n        l, r = 0, len(t)\n        return t[l] == t[r - 1]\n';
  const edited = recorded.replace('t[l] == t[r - 1]', 's[l] == s[r - 1]');
  const result: TraceResult = {
    steps: [step(5, frame('f', 0, { s: str('Ab'), t: str('ab'), l: num(0), r: num(2) }))],
    heap: [{}],
  };
  const runner = fakeRunner({ timedOut: false, result });
  const { container, rerender } = render(<Visualizer problem={problem} code={recorded} runner={runner} />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Watch it run' })); });
  rerender(<Visualizer problem={problem} code={edited} runner={runner} />);
  const rows = [...container.querySelectorAll('.vz-array')];
  expect(rows.map((r) => r.querySelector('.vz-label')?.textContent)).toEqual(['t']);
  expect(rows[0].querySelectorAll('.vz-pointer')).toHaveLength(2);
});
