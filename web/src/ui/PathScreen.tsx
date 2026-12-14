// Home: the guided path. Reviews due today come first, then the 18 units in
// roadmap order, each a winding row of problems. The next problem is the big one.

import { useEffect, useRef } from 'preact/hooks';
import { useServices } from '../app/services';
import { useProgress } from '../app/progress';
import { solveHref } from '../app/router';
import type { PathUnit } from '../domain/path';
import { StreakHeader } from './StreakHeader';

// How far each node sways from the centre line, in px, so the path winds.
const SWAY = 56;
const swayFor = (i: number) => Math.round(Math.sin(i * 0.95) * SWAY);

export function PathScreen() {
  const { bundle } = useServices();
  const progress = useProgress();
  const nextRef = useRef<HTMLAnchorElement>(null);
  const scrolled = useRef(false);

  useEffect(() => {
    if (progress && !scrolled.current && nextRef.current?.scrollIntoView) {
      scrolled.current = true;
      nextRef.current.scrollIntoView({ block: 'center' });
    }
  }, [progress]);

  if (!progress) return <div class="screen"><p class="muted">Loading…</p></div>;
  const titles = new Map(bundle.problems.map((p) => [p.slug, p.title]));
  const { path } = progress;

  return (
    <div class="screen path-screen">
      <StreakHeader progress={progress} />

      {path.dueToday.length > 0 && (
        <section class="due" aria-label="Due today">
          <h2>Due for review</h2>
          <ul>
            {path.dueToday.map((slug) => (
              <li><a href={solveHref(slug)}><span class="due-dot" aria-hidden="true" />{titles.get(slug)}</a></li>
            ))}
          </ul>
        </section>
      )}

      {path.units.map((unit, unitIndex) => (
        <UnitTrail unit={unit} index={unitIndex} titles={titles} nextSlug={path.nextSlug} nextRef={nextRef} />
      ))}

      {path.nextSlug === null && <p class="muted path-end">You’ve reached the end of the written problems. More units are on the way.</p>}
    </div>
  );
}

function UnitTrail({ unit, index, titles, nextSlug, nextRef }: {
  unit: PathUnit; index: number; titles: Map<string, string>; nextSlug: string | null;
  nextRef: { current: HTMLAnchorElement | null };
}) {
  const solved = unit.nodes.filter((n) => n.status === 'done').length;
  return (
    <section class={`unit${unit.unlocked ? '' : ' is-locked'}`} aria-label={`Unit ${index + 1}: ${unit.title}`}>
      <header class="unit-head">
        <MasteryRing value={unit.mastery} />
        <div>
          <h2>{unit.title}</h2>
          <p class="muted">{solved} of {unit.nodes.length} solved{unit.unlocked ? '' : '. Finish the unit before to unlock'}</p>
        </div>
      </header>
      <ol class="trail">
        {unit.nodes.map((node, i) => {
          const title = titles.get(node.slug) ?? node.slug;
          const style = { '--sway': `${swayFor(i + index * 3)}px` };
          if (node.status === 'unwritten') {
            return (
              <li class="node unwritten" style={style} aria-disabled="true">
                <span class="dot" aria-hidden="true" />
                <span class="node-title">{title}<span class="muted"> (coming soon)</span></span>
              </li>
            );
          }
          const isNext = node.slug === nextSlug;
          return (
            <li class={`node ${node.status}`} style={style}>
              <a href={solveHref(node.slug)} ref={isNext ? nextRef : undefined} aria-label={isNext ? `Start ${title}` : `${title}${node.status === 'done' ? ', solved' : ''}`}>
                <span class="dot" aria-hidden="true">{node.status === 'done' ? '✓' : ''}</span>
                <span class="node-title">{title}</span>
              </a>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function MasteryRing({ value }: { value: number }) {
  const r = 18;
  const circumference = 2 * Math.PI * r;
  return (
    <svg class="mastery" viewBox="0 0 44 44" width="44" height="44" role="img" aria-label={`Mastery ${Math.round(value * 100)}%`}>
      <circle cx="22" cy="22" r={r} class="mastery-track" />
      {value > 0 && <circle cx="22" cy="22" r={r} class="mastery-fill" stroke-dasharray={`${value * circumference} ${circumference}`} transform="rotate(-90 22 22)" />}
    </svg>
  );
}
