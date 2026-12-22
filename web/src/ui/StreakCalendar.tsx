// The streak as a month calendar: one square per day, weekday letters on top,
// arrows to look back at earlier months, and three numbers underneath.

import { useState } from 'preact/hooks';
import {
  WEEKDAY_LETTERS, addMonths, dayTitle, daysMetIn, firstMonth, longestStreak, monthGrid, monthOf, monthTitle,
  type DayMark,
} from '../domain/calendar';

interface Props {
  days: Record<string, DayMark>;
  today: string;
  current: number;
}

const MARK_WORDS: Record<DayMark, string> = { met: 'goal met', frozen: 'freeze used' };

type DayState = DayMark | 'pending' | 'missed' | 'outside';

// Days after today, and days before you ever practised, are 'outside': they are
// drawn plain, because calling them missed would be unfair.
function stateOf(day: string, mark: DayMark | undefined, today: string, firstDay: string | null): DayState {
  if (mark) return mark;
  if (day === today) return 'pending';
  if (day > today || firstDay === null || day < firstDay) return 'outside';
  return 'missed';
}

function describe(day: string, state: DayState): string {
  if (state === 'outside') return dayTitle(day);
  if (state === 'pending') return `${dayTitle(day)}: today, not done yet`;
  if (state === 'missed') return `${dayTitle(day)}: missed`;
  return `${dayTitle(day)}: ${MARK_WORDS[state]}`;
}

export function StreakCalendar({ days, today, current }: Props) {
  const thisMonth = monthOf(today);
  const [month, setMonth] = useState(thisMonth);
  // You can go back as far as your first practised day, and never past this month.
  const earliest = firstMonth(days) ?? thisMonth;
  const firstDay = Object.keys(days).sort()[0] ?? null;
  const dayCount = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

  return (
    <section class="calendar" aria-label="Streak calendar">
      <div class="calendar-head">
        <button type="button" class="calendar-step" aria-label="Previous month"
                disabled={month <= earliest} onClick={() => setMonth(addMonths(month, -1))}>‹</button>
        <h2 class="calendar-title" aria-live="polite">{monthTitle(month)}</h2>
        <button type="button" class="calendar-step" aria-label="Next month"
                disabled={month >= thisMonth} onClick={() => setMonth(addMonths(month, 1))}>›</button>
      </div>

      <div class="calendar-grid">
        {WEEKDAY_LETTERS.map((letter) => <span class="calendar-weekday" aria-hidden="true">{letter}</span>)}
        {monthGrid(month).flat().map((day) => {
          if (!day) return <span class="cell is-blank" aria-hidden="true" />;
          const mark = days[day];
          const state = stateOf(day, mark, today, firstDay);
          return (
            <span class={`cell ${state}${day === today ? ' is-today' : ''}`} role="img" aria-label={describe(day, state)}>
              <span aria-hidden="true">{mark === 'frozen' ? '❄' : Number(day.slice(8))}</span>
            </span>
          );
        })}
      </div>

      <dl class="calendar-stats">
        <div><dt>Current streak</dt><dd>{dayCount(current)}</dd></div>
        <div><dt>Longest streak</dt><dd>{dayCount(longestStreak(days))}</dd></div>
        <div><dt>This month</dt><dd>{dayCount(daysMetIn(month, days))}</dd></div>
      </dl>

      <p class="calendar-key">
        <span class="cell met" aria-hidden="true" /> goal met
        <span class="cell frozen" aria-hidden="true"><span>❄</span></span> freeze used
      </p>
    </section>
  );
}
