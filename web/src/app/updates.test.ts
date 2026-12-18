import { reloadWhenSafe } from './updates';

afterEach(() => { location.hash = ''; });

test('a new version reloads straight away when no problem is open', () => {
  location.hash = '#/review';
  const reload = vi.fn();
  reloadWhenSafe(reload);
  expect(reload).toHaveBeenCalledTimes(1);
});

test('a new version waits while a problem is open, then reloads on leaving it', () => {
  location.hash = '#/solve/two-sum';
  const reload = vi.fn();
  reloadWhenSafe(reload);
  expect(reload).not.toHaveBeenCalled();
  location.hash = '#/solve/valid-anagram';
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  expect(reload).not.toHaveBeenCalled(); // still solving, just a different problem
  location.hash = '#/';
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  expect(reload).toHaveBeenCalledTimes(1);
});

test('a new version waits during a mock interview too', () => {
  location.hash = '#/interview/two-sum';
  const reload = vi.fn();
  reloadWhenSafe(reload);
  expect(reload).not.toHaveBeenCalled();
  location.hash = '#/report/abc';
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  expect(reload).toHaveBeenCalledTimes(1);
});
