// The little party after every test passes: the duck hops, confetti bursts,
// "Solved!" pops up, and the XP / streak / goal boxes rise in one after another.
// It goes away on its own after a moment, or straight away on any tap or key.

import { useEffect, useRef } from 'preact/hooks';
import { prefersReducedMotion } from '../app/motion';
import { duckStage } from '../domain/duck';
import { Duck } from './Duck';
import { isBareModifier } from './keys';

// How long the celebration stays up if nobody taps.
const AUTO_DISMISS_MS = 2600;

// Each confetti piece: its colour and where it flies to (from the duck).
export const CONFETTI: { color: string; x: number; y: number }[] = [
  { color: '#58cc02', x: -120, y: -110 }, { color: '#1cb0f6', x: 110, y: -130 },
  { color: '#ffc800', x: -60, y: -170 }, { color: '#ff4b4b', x: 70, y: -80 },
  { color: '#ce82ff', x: -140, y: -30 }, { color: '#58cc02', x: 140, y: -20 },
  { color: '#ffc800', x: 20, y: -180 }, { color: '#1cb0f6', x: -30, y: -120 },
];

interface Props {
  xp: number;
  streak: number;
  goal: { done: number; target: number };
  /** The problem's name, shown under "Solved!". */
  title: string;
  /** How many tests passed, e.g. "9 of 9 tests". */
  passedText: string;
  onDone: () => void;
}

export function Celebration({ xp, streak, goal, title, passedText, onDone }: Props) {
  // Checked once: the celebration is short, so it won't change mid-way.
  const still = useRef(prefersReducedMotion()).current;
  // The newest onDone, and whether it has been called yet (it must only run once).
  const done = useRef(onDone);
  done.current = onDone;
  const finished = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    done.current();
  };

  useEffect(() => {
    // Move focus here so screen readers announce it (the Submit button just vanished).
    box.current?.focus();
    const timer = setTimeout(finish, AUTO_DISMISS_MS);
    const onKey = (e: KeyboardEvent) => { if (!isBareModifier(e)) finish(); };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  // With reduced motion, leave every animation class off.
  const anim = (name: string) => (still ? '' : ` anim-${name}`);
  const stats: { label: string; value: string; tone: string }[] = [
    { label: 'XP', value: `+${xp}`, tone: 'xp' },
    { label: 'Streak', value: String(streak), tone: 'streak' },
    { label: 'Goal', value: `${goal.done}/${goal.target}`, tone: 'goal' },
  ];

  return (
    <div ref={box} tabIndex={-1} class="celebration" role="dialog" aria-modal="true" aria-label="Solved!" onClick={finish}>
      {/* Static confetti would just sit there, so under reduced motion there is none. */}
      {!still && (
        <div class="confetti" aria-hidden="true">
          {CONFETTI.map((c) => (
            <i class="anim-confetti" style={{ background: c.color, '--x': `${c.x}px`, '--y': `${c.y}px` }} />
          ))}
        </div>
      )}
      <Duck stage={duckStage(streak)} mood="happy" size={140} animate={still ? null : 'hop'} />
      <h1 class={`celebration-title${anim('pop')}`}>Solved!</h1>
      <p class="celebration-sub">{title} · {passedText}</p>
      <div class="celebration-stats">
        {stats.map((s, i) => (
          <div class={`stat stat-${s.tone}${anim('rise')}`} style={still ? undefined : { animationDelay: `${300 + i * 150}ms` }}>
            <b>{s.label}</b>
            <span>{s.value}</span>
          </div>
        ))}
      </div>
      <p class="celebration-hint">Tap anywhere to continue</p>
    </div>
  );
}
