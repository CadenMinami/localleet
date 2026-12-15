// Three pills across the top of the home screen: the streak (with the duck), XP
// and level, and today's goal. Tapping the streak opens a calendar of the last 12 weeks.

import { useState } from 'preact/hooks';
import { useServices } from '../app/services';
import type { Progress } from '../app/progress';
import { addDays } from '../domain/schedule';
import { Duck } from './Duck';

const WEEKS_SHOWN = 12;

// A small ring that fills up as today's goal gets closer.
const RING_RADIUS = 9;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function GoalRing({ fraction }: { fraction: number }) {
  return (
    <svg class="goal-ring" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <circle class="goal-ring-track" cx="12" cy="12" r={RING_RADIUS} />
      <circle class="goal-ring-fill" cx="12" cy="12" r={RING_RADIUS}
              stroke-dasharray={`${RING_LENGTH * fraction} ${RING_LENGTH}`} transform="rotate(-90 12 12)" />
    </svg>
  );
}

export function StreakHeader({ progress }: { progress: Progress }) {
  const { today } = useServices();
  const [showCalendar, setShowCalendar] = useState(false);
  const { streak, level, solvedToday, settings, duck } = progress;
  const goalMet = solvedToday >= settings.dailyGoal;
  const done = Math.min(solvedToday, settings.dailyGoal);

  return (
    <header class="streak-header">
      <button type="button" class="pill streak" aria-expanded={showCalendar} aria-label={`${streak.current} day streak, ${streak.freezes} ${streak.freezes === 1 ? 'freeze' : 'freezes'} held. Show calendar`}
              onClick={() => setShowCalendar((v) => !v)}>
        <Duck stage={duck.stage} mood={duck.mood} size={30} />
        <span class="streak-count">{streak.current}</span>
        {streak.freezes > 0 && <span class="freezes" title="Streak freezes held">❄ {streak.freezes}</span>}
      </button>

      <div class="pill xp" title={`Level ${level.level}, ${progress.totalXp} XP in total`}>
        <span class="xp-total"><span aria-hidden="true">⚡</span> {progress.totalXp}<span class="visually-hidden"> XP, level {level.level}</span></span>
        <span class="bar" role="progressbar" aria-label="Progress to next level" aria-valuemin={0} aria-valuemax={level.perLevel} aria-valuenow={level.intoLevel}>
          <span style={{ width: `${(level.intoLevel / level.perLevel) * 100}%` }} />
        </span>
      </div>

      <div class={`pill goal${goalMet ? ' is-met anim-pop' : ''}`} aria-label="Today's goal">
        <GoalRing fraction={settings.dailyGoal > 0 ? done / settings.dailyGoal : 1} />
        <span class="goal-count">{done} / {settings.dailyGoal}</span>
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
