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
    streak: { current: 12, freezes: 0, metToday: true, days: { '2026-12-14': 'met' } },
    solvedToday: 1,
    totalXp: 340,
    level: levelFor(340),
    duck: { stage: 'duck', mood: 'happy' },
  };
}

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

  expect(screen.queryByLabelText('Last 12 weeks')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /12 day streak/ }));
  expect(screen.getByLabelText('Last 12 weeks')).toBeTruthy();
});
