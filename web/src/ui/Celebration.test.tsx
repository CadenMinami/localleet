import { fireEvent, render, screen } from '@testing-library/preact';
import { Celebration } from './Celebration';

function show(onDone = vi.fn()) {
  const utils = render(
    <Celebration xp={15} streak={13} goal={{ done: 1, target: 1 }} title="Two Sum" passedText="9 of 9 tests" onDone={onDone} />,
  );
  return { ...utils, onDone };
}

/** Pretend the system asks for reduced motion (or not). */
function stubMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion: reduce'),
    media: query, onchange: null,
    addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  }));
}

test('shows Solved!, the XP earned, the streak and the goal', () => {
  show();
  expect(screen.getByRole('dialog', { name: 'Solved!' })).toBeTruthy();
  expect(screen.getByText('Solved!')).toBeTruthy();
  expect(screen.getByText('+15')).toBeTruthy();
  expect(screen.getByText('13')).toBeTruthy();
  expect(screen.getByText('1/1')).toBeTruthy();
  expect(screen.getByText('Two Sum · 9 of 9 tests')).toBeTruthy();
  expect(screen.getByRole('img', { name: /happy/ }).getAttribute('class')).toContain('anim-hop');
});

test('a click calls onDone once, even if clicked again', () => {
  const { onDone } = show();
  fireEvent.click(screen.getByRole('dialog'));
  fireEvent.click(screen.getByRole('dialog'));
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('any key press dismisses it', () => {
  const { onDone } = show();
  fireEvent.keyDown(document, { key: 'Enter' });
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('a bare modifier key (Shift, Control, Alt, Meta, CapsLock, Fn) does not dismiss it', () => {
  const { onDone } = show();
  for (const key of ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn']) fireEvent.keyDown(document, { key });
  expect(onDone).not.toHaveBeenCalled();
  fireEvent.keyDown(document, { key: 'a' });
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('it goes away on its own after 2600 ms', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const { onDone } = show();
  vi.advanceTimersByTime(2599);
  expect(onDone).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(onDone).toHaveBeenCalledTimes(1);
  // A click after the timer fired doesn't call it a second time.
  fireEvent.click(screen.getByRole('dialog'));
  expect(onDone).toHaveBeenCalledTimes(1);
});

test('after unmounting, the timer and key listener do nothing', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const { onDone, unmount } = show();
  unmount();
  vi.advanceTimersByTime(5000);
  fireEvent.keyDown(document, { key: 'Enter' });
  expect(onDone).not.toHaveBeenCalled();
});

test('with motion on, confetti flies', () => {
  stubMotion(false);
  const { container } = show();
  expect(container.querySelectorAll('.anim-confetti').length).toBeGreaterThan(0);
});

test('under reduced motion nothing animates and there is no confetti, but it still auto-dismisses', () => {
  stubMotion(true);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const { container, onDone } = show();
  expect(screen.getByText('+15')).toBeTruthy();
  const animated = [...container.querySelectorAll('*')].filter((el) =>
    (el.getAttribute('class') ?? '').split(/\s+/).some((c) => c.startsWith('anim-')));
  expect(animated).toEqual([]);
  expect(container.querySelector('.confetti')).toBeNull();
  vi.advanceTimersByTime(2600);
  expect(onDone).toHaveBeenCalledTimes(1);
});
