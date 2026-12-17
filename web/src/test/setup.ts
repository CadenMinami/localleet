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

// Preact runs an unmounted component's effect cleanups shortly after the next
// paint (about 35 ms later here). Wait that out at the end of each file, so those
// cleanups run while the fake browser still exists instead of after it is gone.
afterAll(() => new Promise<void>((resolve) => { setTimeout(resolve, 50); }));
