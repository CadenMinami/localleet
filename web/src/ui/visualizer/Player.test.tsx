import { act, fireEvent, render, screen } from '@testing-library/preact';
import { Player } from './Player';
import type { Frame, Step, Value } from '../../domain/trace';
import type { TraceSteps } from '../../domain/scene';

const num = (v: number): Value => ({ t: 'num', v });
const list = (...vs: number[]): Value => ({ t: 'list', items: vs.map(num) });
const dict = (): Value => ({ t: 'dict', entries: [] });
const frame = (locals: Record<string, Value>): Frame => ({ name: 'twoSum', depth: 0, locals });
const step = (line: number, locals: Record<string, Value>): Step => ({ line, event: 'line', frames: [frame(locals)] });

// Two Sum, two steps: the for-loop line runs and moves i to 1 and n to nums[1].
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
    step(4, { nums, target: num(13), seen: dict(), i: num(0), n: num(3) }),
    step(5, { nums, target: num(13), seen: dict(), i: num(1), n: num(8) }),
  ],
  heap: [{}, {}],
};

const readout = () => screen.getByText(/^Step \d+ of \d+/).textContent;
const bubble = (container: Element) => container.querySelector('.vz-say');
/** Moves fake time on and lets the player's awaited work run in between. The second
 *  act draws what the loop set after the first one had already drawn. */
const tick = async (ms: number) => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
};

function reducedMotion() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {},
  }));
}

beforeEach(() => { vi.useFakeTimers(); });

test('autoplays from the first step to the last, then rests and loops back', async () => {
  render(<Player result={twoSteps} code={code} />);
  expect(readout()).toBe('Step 1 of 2 · line 4');
  expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
  await tick(380);
  expect(readout()).toBe('Step 2 of 2 · line 5');
  await tick(2000);
  expect(readout()).toBe('Step 2 of 2 · line 5');
  await tick(500);
  expect(readout()).toBe('Step 1 of 2 · line 4');
});

test('the duck says what the step just did', async () => {
  const { container } = render(<Player result={twoSteps} code={code} autoplay={false} />);
  expect(bubble(container)?.textContent).toBe('');
  expect(bubble(container)?.getAttribute('aria-live')).toBe('polite');
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  await tick(380);
  expect(bubble(container)?.textContent).toBe('n takes nums[1]');
});

test('no piece is left hidden once a step has played', async () => {
  const { container } = render(<Player result={twoSteps} code={code} />);
  await tick(380);
  expect(container.querySelector('.vz-pending')).toBeNull();
  expect(container.querySelector('[data-vz="var:n"]')?.textContent).toContain('8');
});

test('tells the editor each line, and null when it goes away', async () => {
  const lines: (number | null)[] = [];
  const { unmount } = render(<Player result={twoSteps} code={code} onLine={(l) => lines.push(l)} />);
  await tick(380);
  expect(lines).toEqual([4, 5]);
  unmount();
  expect(lines).toEqual([4, 5, null]);
});

test('Next while playing pauses and shows the next step', async () => {
  const { container } = render(<Player result={twoSteps} code={code} />);
  fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
  await tick(0);
  expect(readout()).toBe('Step 2 of 2 · line 5');
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  expect(bubble(container)?.textContent).toBe('n takes nums[1]');
  await tick(5000);
  expect(readout()).toBe('Step 2 of 2 · line 5');
});

test('Previous jumps back and pauses', async () => {
  render(<Player result={twoSteps} code={code} />);
  await tick(380);
  fireEvent.click(screen.getByRole('button', { name: 'Previous step' }));
  expect(readout()).toBe('Step 1 of 2 · line 4');
  await tick(5000);
  expect(readout()).toBe('Step 1 of 2 · line 4');
});

test('autoplay off starts paused', async () => {
  render(<Player result={twoSteps} code={code} autoplay={false} />);
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  await tick(5000);
  expect(readout()).toBe('Step 1 of 2 · line 4');
});

test('with reduced motion it does not autoplay, and stepping still narrates', async () => {
  reducedMotion();
  const { container } = render(<Player result={twoSteps} code={code} />);
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  await tick(5000);
  expect(readout()).toBe('Step 1 of 2 · line 4');
  fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
  await tick(0);
  expect(readout()).toBe('Step 2 of 2 · line 5');
  expect(bubble(container)?.textContent).toBe('n takes nums[1]');
});

test('going out of sight pauses and clears any flight left on the stage', async () => {
  const { container, rerender } = render(<Player result={twoSteps} code={code} />);
  // A leftover overlay, as if a flight were mid-air.
  const overlay = document.createElement('div');
  overlay.className = 'vz-flights';
  container.querySelector('.stage')?.appendChild(overlay);
  rerender(<Player result={twoSteps} code={code} active={false} />);
  await tick(0);
  expect(container.querySelector('.vz-flights')).toBeNull();
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  await tick(5000);
  expect(readout()).toBe('Step 1 of 2 · line 4');
});

test('at 2× a step takes half as long', async () => {
  render(<Player result={twoSteps} code={code} autoplay={false} />);
  fireEvent.click(screen.getByRole('radio', { name: '2×' }));
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  await tick(190);
  expect(readout()).toBe('Step 2 of 2 · line 5');
});

test('the code strip can be left out', () => {
  const { container } = render(<Player result={twoSteps} code={code} showCode={false} />);
  expect(container.querySelector('.vz-code')).toBeNull();
});

test('coming back into sight plays again on its own', async () => {
  const { rerender } = render(<Player result={twoSteps} code={code} />);
  rerender(<Player result={twoSteps} code={code} active={false} />);
  await tick(0);
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  rerender(<Player result={twoSteps} code={code} active />);
  await tick(0);
  expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
  await tick(380);
  expect(readout()).toBe('Step 2 of 2 · line 5');
});

test('mounted out of sight, it starts playing once it comes into view', async () => {
  const { rerender } = render(<Player result={twoSteps} code={code} active={false} />);
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  rerender(<Player result={twoSteps} code={code} active />);
  await tick(0);
  expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();
});

test('coming back into sight stays paused with reduced motion or autoplay off', async () => {
  const { rerender } = render(<Player result={twoSteps} code={code} autoplay={false} active={false} />);
  rerender(<Player result={twoSteps} code={code} autoplay={false} active />);
  await tick(0);
  expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
});

test('the stage knows the chosen speed, so pointer slides keep pace', () => {
  const { container } = render(<Player result={twoSteps} code={code} autoplay={false} />);
  const stageBox = container.querySelector<HTMLElement>('.vz-stage-box');
  expect(stageBox?.style.getPropertyValue('--vz-speed')).toBe('1');
  fireEvent.click(screen.getByRole('radio', { name: '2×' }));
  expect(stageBox?.style.getPropertyValue('--vz-speed')).toBe('2');
  fireEvent.click(screen.getByRole('radio', { name: '0.5×' }));
  expect(stageBox?.style.getPropertyValue('--vz-speed')).toBe('0.5');
});

test('the duck stays quiet for screen readers while autoplaying, and speaks when paused', async () => {
  const { container } = render(<Player result={twoSteps} code={code} />);
  expect(bubble(container)?.getAttribute('aria-live')).toBe('off');
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  expect(bubble(container)?.getAttribute('aria-live')).toBe('polite');
});

/** True when `a` comes before `b` in the page. */
const before = (a: Element | null, b: Element | null) =>
  !!a && !!b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

test('on a phone the stage sits right under the duck, then the controls, then the code', () => {
  const { container } = render(<Player result={twoSteps} code={code} autoplay={false} />);
  const duck = container.querySelector('.vz-narrator');
  const stage = container.querySelector('.vz-stage-box');
  const transport = container.querySelector('.vz-transport');
  const slider = container.querySelector('.vz-slider');
  const readoutRow = container.querySelector('.vz-row');
  const strip = container.querySelector('.vz-code');
  expect(before(duck, stage)).toBe(true);
  expect(before(stage, transport)).toBe(true);
  expect(before(transport, slider)).toBe(true);
  expect(before(slider, readoutRow)).toBe(true);
  expect(before(readoutRow, strip)).toBe(true);
});

test('the call stack sits just above the stage', () => {
  const inner: Frame = { name: 'helper', depth: 1, locals: { x: num(1) } };
  const deep: TraceSteps = {
    steps: twoSteps.steps.map((s) => ({ ...s, frames: [...s.frames, inner] })),
    heap: [{}, {}],
  };
  const { container } = render(<Player result={deep} code={code} autoplay={false} />);
  const stack = container.querySelector('.vz-stack');
  expect(before(container.querySelector('.vz-narrator'), stack)).toBe(true);
  expect(before(stack, container.querySelector('.vz-stage-box'))).toBe(true);
  expect(before(stack, container.querySelector('.vz-transport'))).toBe(true);
});

test('with nothing to say the bubble keeps its place but is hidden, and the duck stays', async () => {
  const { container } = render(<Player result={twoSteps} code={code} autoplay={false} />);
  const pill = container.querySelector('.vz-bubble');
  expect(pill).not.toBeNull();
  expect(pill?.classList.contains('is-empty')).toBe(true);
  expect(container.querySelector('.vz-duck')).not.toBeNull();
  // The live region around it stays in the page so the next sentence is still heard.
  expect(bubble(container)?.getAttribute('aria-live')).toBe('polite');
  fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
  await tick(0);
  await tick(1000);
  expect(container.querySelector('.vz-bubble')?.classList.contains('is-empty')).toBe(false);
});
