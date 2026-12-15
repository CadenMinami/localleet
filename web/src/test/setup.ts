import 'fake-indexeddb/auto';
import { cleanup } from '@testing-library/preact';

// After every test: unmount what it rendered (which also clears any timers and
// listeners those components set up), go back to real timers, and undo any
// stubbed globals like matchMedia, so nothing leaks into the next test.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
