import { prefersReducedMotion } from './motion';

afterEach(() => vi.unstubAllGlobals());

test('is false when the browser has no matchMedia (as in jsdom)', () => {
  vi.stubGlobal('matchMedia', undefined);
  expect(prefersReducedMotion()).toBe(false);
});

test('follows the reduced-motion media query', () => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }));
  expect(prefersReducedMotion()).toBe(true);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  expect(prefersReducedMotion()).toBe(false);
});
