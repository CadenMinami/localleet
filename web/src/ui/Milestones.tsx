// Two milestone moments on the path. "Your duck grew!" fills the screen the first
// time the duck reaches a new stage. A unit you just finished gets its banner
// turned gold with a burst of confetti, once. Both remember what was already shown
// in this device's prefs, so they never repeat.

import { useEffect, useRef, useState } from 'preact/hooks';
import { getPref, setPref } from '../app/prefs';
import { prefersReducedMotion } from '../app/motion';
import type { Progress } from '../app/progress';
import { STAGE_ORDER, type DuckStage } from '../domain/duck';
import { CONFETTI } from './Celebration';
import { Duck } from './Duck';
import { isBareModifier } from './keys';

const STAGE_SEEN_KEY = 'duckStageSeen';
const UNITS_KEY = 'unitsCelebrated';

// What the duck has become, said under "Your duck grew!".
const STAGE_NEWS: Record<DuckStage, string> = {
  egg: "It's an egg again.",
  cracked: "It's hatching!",
  duckling: "It's a duckling now!",
  duck: "It's a grown-up duck!",
  crowned: 'It earned a crown!',
};

/** The last stage this device celebrated. Anything unreadable counts as the egg. */
function stageSeen(): DuckStage {
  const saved = getPref<string>(STAGE_SEEN_KEY, 'egg');
  return STAGE_ORDER.includes(saved as DuckStage) ? (saved as DuckStage) : 'egg';
}

/** Confetti flying out from the middle of whatever it sits in. Nothing at all
 *  under reduced motion, since still confetti would just look like litter. */
export function Confetti() {
  const still = useRef(prefersReducedMotion()).current;
  if (still) return null;
  return (
    <div class="confetti" aria-hidden="true">
      {CONFETTI.map((c) => (
        <i class="anim-confetti" style={{ background: c.color, '--x': `${c.x}px`, '--y': `${c.y}px` }} />
      ))}
    </div>
  );
}

/** Units that were finished since this device last looked, so their banners can
 *  burst. Each one is recorded straight away, so it bursts only this once. On the
 *  very first run, every unit that's already complete is recorded quietly instead. */
export function useUnitBursts(progress: Progress | null): Set<string> {
  const [bursting, setBursting] = useState<Set<string>>(() => new Set());
  const complete = progress ? progress.path.units.filter((u) => u.complete).map((u) => u.slug) : null;
  // A plain string, so the effect only re-runs when the set of finished units changes.
  const key = complete?.join('|') ?? null;

  useEffect(() => {
    if (!complete) return;
    const saved = getPref<unknown>(UNITS_KEY, null);
    if (!Array.isArray(saved)) {
      setPref(UNITS_KEY, complete);
      return;
    }
    const fresh = complete.filter((slug) => !saved.includes(slug));
    if (fresh.length === 0) return;
    setPref(UNITS_KEY, [...saved, ...fresh]);
    setBursting((old) => new Set([...old, ...fresh]));
  }, [key]);

  return bursting;
}

/** The full-screen "Your duck grew!" moment. Renders nothing most of the time. */
export function Milestones({ progress }: { progress: Progress }) {
  const stage = progress.duck.stage;
  const [grewTo, setGrewTo] = useState<DuckStage | null>(null);

  useEffect(() => {
    const seen = STAGE_ORDER.indexOf(stageSeen());
    const now = STAGE_ORDER.indexOf(stage);
    if (now > seen) setGrewTo(stage);
    // The streak broke and the duck shrank: just remember that, no fuss.
    else if (now < seen) setPref(STAGE_SEEN_KEY, stage);
  }, [stage]);

  if (!grewTo) return null;
  return (
    <DuckGrew
      stage={grewTo}
      onDone={() => {
        setPref(STAGE_SEEN_KEY, grewTo);
        setGrewTo(null);
      }}
    />
  );
}

function DuckGrew({ stage, onDone }: { stage: DuckStage; onDone: () => void }) {
  // Same pattern as the pass celebration: checked once, dismissed only once.
  const still = useRef(prefersReducedMotion()).current;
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
    // Focus it so screen readers announce it; any key moves on, like a tap.
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (!isBareModifier(e)) finish(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div ref={box} tabIndex={-1} class="celebration duck-grew" role="dialog" aria-modal="true" aria-label="Your duck grew!" onClick={finish}>
      <Confetti />
      <Duck stage={stage} mood="happy" size={160} animate={still ? null : 'hop'} />
      <h1 class={`celebration-title${still ? '' : ' anim-pop'}`}>Your duck grew!</h1>
      <p class="celebration-sub">
        {STAGE_NEWS[stage]}{stage === 'crowned' ? '' : " Keep your streak going to see what's next."}
      </p>
      <p class="celebration-hint">Tap anywhere to continue</p>
    </div>
  );
}
