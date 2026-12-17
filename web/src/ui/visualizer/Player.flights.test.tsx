// The director's side of a flight. Here playMoves is a stand-in this test finishes (or
// fails) by hand, so we can look at the player while values are "in the air".
import { act, fireEvent, render, screen } from '@testing-library/preact';
import { Player } from './Player';
import { playMoves } from './flights';
import type { Frame, Step, Value } from '../../domain/trace';
import type { TraceSteps } from '../../domain/scene';

vi.mock('./flights', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./flights')>()),
  playMoves: vi.fn(),
}));

type Opts = Parameters<typeof playMoves>[3];
/** Each call to playMoves: the options it got, and how to end it. */
let flights: { opts: Opts; land: () => void; fail: () => void }[] = [];

const num = (v: number): Value => ({ t: 'num', v });
const list = (...vs: number[]): Value => ({ t: 'list', items: vs.map(num) });
const frame = (locals: Record<string, Value>): Frame => ({ name: 'twoSum', depth: 0, locals });
const step = (line: number, locals: Record<string, Value>): Step => ({ line, event: 'line', frames: [frame(locals)] });

const code = [
  'class Solution:',
  '    def twoSum(self, nums, target):',
  '        seen = {}',
  '        for i, n in enumerate(nums):',
  '            need = target - n',
].join('\n');
const nums = list(3, 8, 1, 5);
const twoSteps: TraceSteps = {
  steps: [
    step(4, { nums, target: num(13), i: num(0), n: num(3) }),
    step(5, { nums, target: num(13), i: num(1), n: num(8) }),
  ],
  heap: [{}, {}],
};

const readout = () => screen.getByText(/^Step \d+ of \d+/).textContent;
const say = (c: Element) => c.querySelector('.vz-say')?.textContent;
const tick = async (ms: number) => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
};

beforeEach(() => {
  vi.useFakeTimers();
  flights = [];
  vi.mocked(playMoves).mockImplementation((_stage, _moves, _sources, opts) => new Promise<void>((resolve, reject) => {
    flights.push({ opts, land: resolve, fail: () => reject(new Error('animate broke')) });
  }));
});

test('pieces stay hidden while the values fly, and show once they land', async () => {
  const { container } = render(<Player result={twoSteps} code={code} />);
  await tick(380);
  expect(flights).toHaveLength(1);
  expect(readout()).toBe('Step 2 of 2 · line 5');
  expect(container.querySelector('[data-vz="var:n"]')?.classList.contains('vz-pending')).toBe(true);
  await tick(5000); // a long flight: nothing is shown early
  expect(container.querySelector('.vz-pending')).not.toBeNull();
  expect(say(container)).toBe('');

  flights[0].land();
  await tick(0);
  expect(container.querySelector('.vz-pending')).toBeNull();
  expect(say(container)).toBe('n takes nums[1]');
});

test('if the animation fails, every piece still shows', async () => {
  const { container } = render(<Player result={twoSteps} code={code} />);
  await tick(380);
  flights[0].fail();
  await tick(0);
  expect(container.querySelector('.vz-pending')).toBeNull();
  expect(say(container)).toBe('n takes nums[1]');
});

test('Pause mid-flight stops the flight, shows everything, and the duck matches the step', async () => {
  const { container } = render(<Player result={twoSteps} code={code} />);
  await tick(380);
  const overlay = document.createElement('div');
  overlay.className = 'vz-flights';
  container.querySelector('.stage')?.appendChild(overlay);

  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  await tick(0);
  expect(flights[0].opts.signal?.aborted).toBe(true);
  expect(container.querySelector('.vz-flights')).toBeNull();
  expect(container.querySelector('.vz-pending')).toBeNull();
  expect(readout()).toBe('Step 2 of 2 · line 5');
  expect(say(container)).toBe('n takes nums[1]');
  // The cancelled flight finishing late changes nothing.
  flights[0].land();
  await tick(5000);
  expect(say(container)).toBe('n takes nums[1]');
  expect(readout()).toBe('Step 2 of 2 · line 5');
});

test('going out of sight mid-flight aborts it', async () => {
  const { container, rerender } = render(<Player result={twoSteps} code={code} />);
  await tick(380);
  rerender(<Player result={twoSteps} code={code} active={false} />);
  await tick(0);
  expect(flights[0].opts.signal?.aborted).toBe(true);
  expect(container.querySelector('.vz-pending')).toBeNull();
  expect(say(container)).toBe('n takes nums[1]');
});

test('unmounting mid-flight aborts it', async () => {
  const { unmount } = render(<Player result={twoSteps} code={code} />);
  await tick(380);
  unmount();
  expect(flights[0].opts.signal?.aborted).toBe(true);
});

test('Next plays its step at twice the chosen speed', async () => {
  render(<Player result={twoSteps} code={code} autoplay={false} />);
  fireEvent.click(screen.getByRole('radio', { name: '0.5×' }));
  fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
  await tick(0);
  expect(flights[0].opts.speed).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: 'First step' }));
  expect(flights[0].opts.signal?.aborted).toBe(true);
  fireEvent.click(screen.getByRole('radio', { name: '2×' }));
  fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
  await tick(0);
  expect(flights[1].opts.speed).toBe(4);
});
