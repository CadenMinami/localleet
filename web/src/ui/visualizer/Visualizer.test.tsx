import { act, fireEvent, render, screen } from '@testing-library/preact';
import { Visualizer } from './Visualizer';
import { SUPERSEDED, type TraceOptions, type TraceOutcome } from '../../runner/client';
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
  const calls: { code: string; index: number; options?: TraceOptions }[] = [];
  return {
    calls,
    trace: (c: string, _p: Problem, index: number, options?: TraceOptions) => {
      calls.push({ code: c, index, options });
      return Promise.resolve(outcome);
    },
  };
}

/** A runner whose replies the test hands out one at a time, in the order asked. */
function manualRunner() {
  const calls: { code: string; index: number }[] = [];
  const replies: ((o: TraceOutcome) => void)[] = [];
  return {
    calls,
    replies,
    trace: (c: string, _p: Problem, index: number) => {
      calls.push({ code: c, index });
      return new Promise<TraceOutcome>((r) => { replies.push(r); });
    },
  };
}

/** Moves fake time on, then lets the player draw what its loop set meanwhile. */
const tick = async (ms: number) => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
};

/** Shows the tab and waits out the pause before a recording, so it records once. */
async function record(result: TraceResult = threeSteps, p: Problem = problem) {
  vi.useFakeTimers();
  const runner = fakeRunner({ timedOut: false, result });
  const view = render(<Visualizer problem={p} code={code} runner={runner} />);
  await tick(500);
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

test('the player plays on its own, a beat per step, and starts over after a rest', async () => {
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
  await record();
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  fireEvent.click(screen.getByRole('radio', { name: '2×' }));
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  await tick(190);
  expect(readout()).toBe('Step 2 of 3 · line 4');
});

test('Pause stops the playback', async () => {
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

test('records 500 ms after the code changes, not before, as a live recording', async () => {
  const { runner, rerender } = await record();
  expect(runner.calls).toHaveLength(1);
  rerender(<Visualizer problem={problem} code={`${code}# edited\n`} runner={runner} />);
  await tick(499);
  expect(runner.calls).toHaveLength(1);
  await tick(1);
  expect(runner.calls).toHaveLength(2);
  expect(runner.calls[1].code).toContain('# edited');
  expect(runner.calls[1].options).toEqual({ live: true, timeoutMs: 3000 });
});

test('typing again restarts the wait, so only the last edit records', async () => {
  const { runner, rerender } = await record();
  rerender(<Visualizer problem={problem} code={`${code}#`} runner={runner} />);
  await tick(300);
  rerender(<Visualizer problem={problem} code={`${code}# x`} runner={runner} />);
  await tick(300);
  expect(runner.calls).toHaveLength(1);
  await tick(200);
  expect(runner.calls.map((c) => c.code)).toEqual([code, `${code}# x`]);
});

test('does not record while busy, and records once busy ends', async () => {
  vi.useFakeTimers();
  const runner = fakeRunner({ timedOut: false, result: threeSteps });
  const { rerender } = render(<Visualizer problem={problem} code={code} runner={runner} busy />);
  await tick(2000);
  expect(runner.calls).toHaveLength(0);
  rerender(<Visualizer problem={problem} code={code} runner={runner} busy={false} />);
  await tick(500);
  expect(runner.calls).toHaveLength(1);
  expect(readout()).toBe('Step 1 of 3 · line 3');
});

test('does not record while the tab is out of sight, and records once when it shows', async () => {
  vi.useFakeTimers();
  const runner = fakeRunner({ timedOut: false, result: threeSteps });
  const { rerender } = render(<Visualizer problem={problem} code={code} runner={runner} active={false} />);
  await tick(2000);
  expect(runner.calls).toHaveLength(0);
  rerender(<Visualizer problem={problem} code={code} runner={runner} active />);
  await tick(0);
  expect(runner.calls).toHaveLength(1);
  // Hiding and showing it again with the same code records nothing new.
  rerender(<Visualizer problem={problem} code={code} runner={runner} active={false} />);
  rerender(<Visualizer problem={problem} code={code} runner={runner} active />);
  await tick(2000);
  expect(runner.calls).toHaveLength(1);
});

test('the same code and example as the last recording does not record again', async () => {
  const { runner, rerender } = await record();
  rerender(<Visualizer problem={problem} code={`${code}#`} runner={runner} />);
  rerender(<Visualizer problem={problem} code={code} runner={runner} />);
  await tick(2000);
  expect(runner.calls).toHaveLength(1);
});

test('keeps the last good recording when the new code fails', async () => {
  vi.useFakeTimers();
  const runner = manualRunner();
  const { rerender } = render(<Visualizer problem={problem} code={code} runner={runner} />);
  await tick(500);
  await act(async () => { runner.replies[0]({ timedOut: false, result: threeSteps }); });
  expect(readout()).toBe('Step 1 of 3 · line 3');
  rerender(<Visualizer problem={problem} code={`${code}    whil`} runner={runner} />);
  await tick(500);
  await act(async () => { runner.replies[1]({ timedOut: false, result: { error: 'SyntaxError: ... (line 3)' } }); });
  expect(screen.getByText(/^Step \d+ of 3/)).toBeTruthy();
  expect(screen.getByText('Showing your last version that ran. SyntaxError: ... (line 3)')).toBeTruthy();
  // An older recording still plays, so this stays a quiet grey note.
  expect(screen.getByText('Showing your last version that ran. SyntaxError: ... (line 3)').classList.contains('error-text')).toBe(false);
  // The next good version replaces it and the note goes away.
  rerender(<Visualizer problem={problem} code={`${code}# fixed\n`} runner={runner} />);
  await tick(500);
  await act(async () => { runner.replies[2]({ timedOut: false, result: { ...threeSteps, steps: threeSteps.steps.slice(0, 2), heap: [{}, {}] } }); });
  expect(readout()).toBe('Step 1 of 2 · line 3');
  expect(screen.queryByText(/Showing your last version/)).toBeNull();
});

test('a timeout keeps the last recording and says why', async () => {
  vi.useFakeTimers();
  const runner = manualRunner();
  const { rerender } = render(<Visualizer problem={problem} code={code} runner={runner} />);
  await tick(500);
  await act(async () => { runner.replies[0]({ timedOut: false, result: threeSteps }); });
  rerender(<Visualizer problem={problem} code={`${code}# slow\n`} runner={runner} />);
  await tick(500);
  await act(async () => { runner.replies[1]({ timedOut: true }); });
  expect(screen.getByText(/^Step \d+ of 3/)).toBeTruthy();
  expect(screen.getByText('Your code took longer than 3 seconds here. Run it to see what happens.')).toBeTruthy();
});

test('a superseded result changes nothing', async () => {
  vi.useFakeTimers();
  const runner = manualRunner();
  const { rerender } = render(<Visualizer problem={problem} code={code} runner={runner} />);
  await tick(500);
  await act(async () => { runner.replies[0]({ timedOut: false, result: threeSteps }); });
  rerender(<Visualizer problem={problem} code={`${code}#`} runner={runner} />);
  await tick(500);
  const before = readout();
  await act(async () => { runner.replies[1]({ timedOut: false, result: SUPERSEDED }); });
  // The same player carries on where it was, rather than starting over.
  expect(readout()).toBe(before);
  expect(screen.queryByText(/superseded/)).toBeNull();
  expect(screen.queryByText(/Showing your last version/)).toBeNull();
});

test('a reply from an older request than the newest is ignored', async () => {
  vi.useFakeTimers();
  const runner = manualRunner();
  const { rerender } = render(<Visualizer problem={problem} code={code} runner={runner} />);
  await tick(500);
  rerender(<Visualizer problem={problem} code={`${code}#`} runner={runner} />);
  await tick(500);
  await act(async () => { runner.replies[1]({ timedOut: false, result: threeSteps }); });
  await act(async () => { runner.replies[0]({ timedOut: false, result: { error: 'old error' } }); });
  expect(readout()).toBe('Step 1 of 3 · line 3');
  expect(screen.queryByText(/old error/)).toBeNull();
});

test('a recording that never answers does not stop the next edit from recording', async () => {
  vi.useFakeTimers();
  const runner = manualRunner();
  const { rerender } = render(<Visualizer problem={problem} code={code} runner={runner} />);
  await tick(500);
  expect(screen.getByText('Recording…')).toBeTruthy();
  rerender(<Visualizer problem={problem} code={`${code}#`} runner={runner} />);
  await tick(500);
  expect(runner.calls).toHaveLength(2);
  await act(async () => { runner.replies[1]({ timedOut: false, result: threeSteps }); });
  expect(screen.queryByText('Recording…')).toBeNull();
  expect(readout()).toBe('Step 1 of 3 · line 3');
});

test('picking Example 2 records Example 2', async () => {
  const { runner } = await record();
  fireEvent.click(screen.getByRole('radio', { name: 'Example 2' }));
  await tick(500);
  expect(runner.calls.map((c) => c.index)).toEqual([0, 1]);
  expect(runner.calls[1].code).toBe(code);
});

test('while recording it says so', async () => {
  vi.useFakeTimers();
  const runner = { trace: () => new Promise<TraceOutcome>(() => {}) };
  render(<Visualizer problem={problem} code={code} runner={runner} />);
  await tick(500);
  expect(screen.getByText('Recording…')).toBeTruthy();
});

test('a timeout with nothing recorded yet says why', async () => {
  vi.useFakeTimers();
  const runner = fakeRunner({ timedOut: true });
  render(<Visualizer problem={problem} code={code} runner={runner} />);
  await tick(500);
  expect(screen.getByText('Your code took longer than 3 seconds here. Run it to see what happens.')).toBeTruthy();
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
  // Nothing older is playing, so it reads as an error (red), not a quiet note.
  expect(screen.getByText('SyntaxError: invalid syntax (line 2)').classList.contains('error-text')).toBe(true);
  expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
});

test('a design problem from the trace says it is coming later', async () => {
  await record({ unsupported: 'design' });
  expect(screen.getByText('Visualizing class problems is coming later.')).toBeTruthy();
});

test('a design problem says so up front and records nothing', async () => {
  const runner = fakeRunner({ timedOut: true });
  vi.useFakeTimers();
  render(<Visualizer problem={{ ...problem, kind: 'design' }} code={code} runner={runner} />);
  expect(screen.getByText('Visualizing class problems is coming later.')).toBeTruthy();
  await tick(2000);
  expect(runner.calls).toHaveLength(0);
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

test('picking another example clears the old recording', async () => {
  await record();
  fireEvent.click(screen.getByRole('radio', { name: 'Example 2' }));
  expect(screen.queryByText(/^Step \d+ of \d+/)).toBeNull();
});

test('the trace index counts only example tests, in order', async () => {
  const hiddenFirst: Problem = { ...problem, tests: [{ args: [9], expected: 3, example: false }, ...(problem.tests ?? []).slice(0, 2)] };
  vi.useFakeTimers();
  const runner = fakeRunner({ timedOut: false, result: threeSteps });
  render(<Visualizer problem={hiddenFirst} code={code} runner={runner} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Example 2' }));
  expect(screen.getByText('n = 2')).toBeTruthy();
  await tick(500);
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
  await tick(500);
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
  vi.useFakeTimers();
  const runner = fakeRunner({ timedOut: false, result });
  const { container } = render(<Visualizer problem={problem} code={palindrome} runner={runner} />);
  await tick(500);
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
  vi.useFakeTimers();
  const runner = fakeRunner({ timedOut: false, result });
  const { container, rerender } = render(<Visualizer problem={problem} code={recorded} runner={runner} />);
  await tick(500);
  rerender(<Visualizer problem={problem} code={edited} runner={runner} />);
  const rows = [...container.querySelectorAll('.vz-array')];
  expect(rows.map((r) => r.querySelector('.vz-label')?.textContent)).toEqual(['t']);
  expect(rows[0].querySelectorAll('.vz-pointer')).toHaveLength(2);
});

test('showCode={false} hides the code strip, and onLine hears the running line', async () => {
  vi.useFakeTimers();
  const lines: (number | null)[] = [];
  render(<Visualizer problem={problem} code={code} runner={fakeRunner({ timedOut: false, result: threeSteps })}
    showCode={false} onLine={(l) => lines.push(l)} />);
  await tick(500);
  expect(screen.queryByLabelText('Your code')).toBeNull();
  expect(lines[lines.length - 1]).toBe(3);
  fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
  expect(lines[lines.length - 1]).toBe(4);
});

test('lines from a recording of older code are reported as nothing running', async () => {
  vi.useFakeTimers();
  const lines: (number | null)[] = [];
  const runner = fakeRunner({ timedOut: false, result: threeSteps });
  const { rerender } = render(<Visualizer problem={problem} code={code} runner={runner} onLine={(l) => lines.push(l)} />);
  await tick(500);
  // Typed something; the old recording still plays until the new one is ready.
  rerender(<Visualizer problem={problem} code={code + '# more'} runner={runner} onLine={(l) => lines.push(l)} />);
  fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
  expect(lines[lines.length - 1]).toBeNull();
});
