// Streak, freezes, level and today's goal, across the top of the home screen.
// Tapping the streak opens a calendar of the last 12 weeks.

import { useState } from 'preact/hooks';
import { useServices } from '../app/services';
import type { Progress } from '../app/progress';
import { addDays } from '../domain/schedule';

const WEEKS_SHOWN = 12;

function Flame({ lit }: { lit: boolean }) {
  return (
    <svg class={`flame${lit ? ' is-lit' : ''}`} viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-6 1-9.5z" />
    </svg>
  );
}

export function StreakHeader({ progress }: { progress: Progress }) {
  const { today } = useServices();
  const [showCalendar, setShowCalendar] = useState(false);
  const { streak, level, solvedToday, settings } = progress;
  const goalMet = solvedToday >= settings.dailyGoal;

  return (
    <header class="streak-header">
      <button type="button" class="streak" aria-expanded={showCalendar} aria-label={`${streak.current} day streak, ${streak.freezes} ${streak.freezes === 1 ? 'freeze' : 'freezes'} held. Show calendar`}
              onClick={() => setShowCalendar((v) => !v)}>
        <Flame lit={streak.metToday} />
        <span class="streak-count">{streak.current}</span>
        {streak.freezes > 0 && <span class="freezes" title="Streak freezes held">❄ {streak.freezes}</span>}
      </button>

      <div class="level" title={`${progress.totalXp} XP in total`}>
        <span>Level {level.level}</span>
        <span class="bar" role="progressbar" aria-label="Progress to next level" aria-valuemin={0} aria-valuemax={level.perLevel} aria-valuenow={level.intoLevel}>
          <span style={{ width: `${(level.intoLevel / level.perLevel) * 100}%` }} />
        </span>
      </div>

      <div class={`goal${goalMet ? ' is-met' : ''}`} aria-label="Today's goal">
        <span class="goal-count">{Math.min(solvedToday, settings.dailyGoal)} / {settings.dailyGoal}</span>
        <span class="goal-label">today</span>
      </div>

      {showCalendar && <StreakCalendar days={streak.days} today={today()} />}
    </header>
  );
}

function StreakCalendar({ days, today }: { days: Record<string, 'met' | 'frozen'>; today: string }) {
  // Columns are weeks (oldest on the left); rows are days, ending today.
  const total = WEEKS_SHOWN * 7;
  const cells = Array.from({ length: total }, (_, i) => addDays(today, i - total + 1));
  return (
    <div class="calendar" aria-label="Last 12 weeks">
      {cells.map((day) => (
        <span class={`cell ${days[day] ?? 'missed'}${day === today ? ' is-today' : ''}`} title={`${day}: ${days[day] ?? 'missed'}`} />
      ))}
      <p class="calendar-key"><span class="cell met" /> goal met <span class="cell frozen" /> freeze used</p>
    </div>
  );
}
