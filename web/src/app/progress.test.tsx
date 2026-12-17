import 'fake-indexeddb/auto';
import { act, render, screen } from '@testing-library/preact';
import { Services } from './services';
import { useProgress } from './progress';
import { LocalStore } from '../store/db';
import { smallBundle, solve } from '../test/factories';

function Probe() {
  const p = useProgress();
  return <p>{p ? `today ${p.solvedToday}` : 'loading'}</p>;
}

test('a screen left open overnight moves to the new day when the app comes back to the front', async () => {
  const store = new LocalStore('progress-day');
  await store.addAttempt(solve({ localDay: '2026-12-14', createdAt: '2026-12-14T20:00:00.000Z' }));
  let day = '2026-12-14';
  const runner = { warmUp: async () => {}, runTests: async () => ({ timedOut: true as const }), trace: async () => ({ timedOut: true as const }) };
  render(
    <Services.Provider value={{ bundle: smallBundle(), store, sync: null, runner, today: () => day }}>
      <Probe />
    </Services.Provider>,
  );
  expect(await screen.findByText('today 1')).toBeTruthy();
  day = '2026-12-15'; // midnight passes; nothing is saved or synced
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(await screen.findByText('today 0')).toBeTruthy();
});

function DuckProbe() {
  const p = useProgress();
  return <p>{p ? `duck ${p.duck.stage} ${p.duck.mood}` : 'loading'}</p>;
}

test('the duck gets sleepy at 8pm without a reload', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date(2026, 11, 14, 19, 30));
    const store = new LocalStore('progress-hour');
    const runner = { warmUp: async () => {}, runTests: async () => ({ timedOut: true as const }), trace: async () => ({ timedOut: true as const }) };
    render(
      <Services.Provider value={{ bundle: smallBundle(), store, sync: null, runner, today: () => '2026-12-14' }}>
        <DuckProbe />
      </Services.Provider>,
    );
    expect(await screen.findByText('duck egg waiting')).toBeTruthy();
    vi.setSystemTime(new Date(2026, 11, 14, 20, 5));
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(await screen.findByText('duck egg sleepy')).toBeTruthy();
  } finally {
    vi.useRealTimers();
  }
});
