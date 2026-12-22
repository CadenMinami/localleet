import { fireEvent, render, screen } from '@testing-library/preact';
import { StreakHeader } from './StreakHeader';
import { Services } from '../app/services';
import type { Progress } from '../app/progress';
import { DEFAULT_SETTINGS } from '../domain/types';
import { levelFor } from '../domain/xp';
import { smallBundle } from '../test/factories';

// A 12-day streak with today's goal already met, built by hand so the header
// can be tested on its own.
function progressFixture(): Progress {
  return {
    attempts: [],
    settings: { ...DEFAULT_SETTINGS, dailyGoal: 1 },
    path: { units: [], dueToday: [], nextSlug: null, currentUnitSlug: null },
    streak: { current: 12, freezes: 0, metToday: true, days: { '2026-12-10': 'met', '2026-12-12': 'frozen', '2026-12-14': 'met' } },
    solvedToday: 1,
    totalXp: 340,
    level: levelFor(340),
    duck: { stage: 'duck', mood: 'happy' },
  };
}

beforeEach(() => localStorage.clear());

function renderHeader() {
  const runner = { warmUp: async () => {}, runTests: async () => ({ timedOut: true as const }), trace: async () => ({ timedOut: true as const }) };
  return render(
    <Services.Provider value={{ bundle: smallBundle(), store: null as never, sync: null, runner, today: () => '2026-12-14' }}>
      <StreakHeader progress={progressFixture()} />
    </Services.Provider>,
  );
}

test('the header shows the duck, the streak, and a met goal; the streak opens the calendar', () => {
  const { container } = renderHeader();
  expect(screen.getByRole('img', { name: 'Duck: duck, happy' })).toBeTruthy();
  expect(screen.getByText('12')).toBeTruthy();
  expect(container.querySelector('.goal')!.classList.contains('is-met')).toBe(true);

  expect(screen.queryByLabelText('Streak calendar')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /12 day streak/ }));
  expect(screen.getByLabelText('Streak calendar')).toBeTruthy();
});

test('the calendar shows this month, marks the days, and steps back no further than the first practised month', () => {
  renderHeader();
  fireEvent.click(screen.getByRole('button', { name: /12 day streak/ }));
  expect(screen.getByRole('heading', { name: 'December 2026' })).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Monday, December 14: goal met' })).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Saturday, December 12: freeze used' })).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Sunday, December 13: missed' })).toBeTruthy();
  // Days before the first practised day, and days still to come, are not called missed.
  expect(screen.getByRole('img', { name: 'Wednesday, December 9' })).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Tuesday, December 15' })).toBeTruthy();
  expect(screen.getByText('12 days')).toBeTruthy();
  // The only marked day is in December, so there is nothing earlier or later to show.
  expect((screen.getByRole('button', { name: 'Previous month' }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: 'Next month' }) as HTMLButtonElement).disabled).toBe(true);
});

test('the calendar stays open the next time the header is shown', () => {
  const first = renderHeader();
  fireEvent.click(screen.getByRole('button', { name: /12 day streak/ }));
  first.unmount();
  renderHeader();
  expect(screen.getByLabelText('Streak calendar')).toBeTruthy();
});
