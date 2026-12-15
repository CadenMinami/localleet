// Home: the map. Reviews due today come first, then the units in roadmap order.
// It can be drawn two ways (picked with the switch at the top and remembered on
// this device): a winding path of chunky round nodes, or a card per unit with a
// grid of nodes. Units after the one you're working on fold into a single row.

import type { ComponentChildren, Ref } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useServices } from '../app/services';
import { useProgress, type Progress } from '../app/progress';
import { prefersReducedMotion } from '../app/motion';
import { getPref, MAP_VIEW_KEY, setPref, type MapView } from '../app/prefs';
import { solveHref } from '../app/router';
import type { PathUnit } from '../domain/path';
import { Duck } from './Duck';
import { Confetti, Milestones, useUnitBursts } from './Milestones';
import { StreakHeader } from './StreakHeader';

// How far each node sways from the centre line, in px, so the path winds.
const SWAY = 56;
const swayFor = (i: number) => Math.round(Math.sin(i * 0.95) * SWAY);

// Unit banners cycle through these colours, so neighbouring units look different.
const TONES = ['green', 'blue', 'purple', 'orange'] as const;
const toneFor = (unitIndex: number) => `tone-${TONES[unitIndex % TONES.length]}`;

// How a node looks. Same as its path status, plus "review" for anything due today.
type Look = 'done' | 'next' | 'review' | 'open' | 'locked' | 'unwritten';

const ICONS: Record<Look, string> = {
  done: '✓', next: '★', review: '↻', open: '★', locked: '★', unwritten: '…',
};

/** Everything both views need to draw a unit, worked out once per render. */
interface MapContext {
  progress: Progress;
  titles: Map<string, string>;
  due: Set<string>;
  // Where the page scrolls to on first load: the next node, or the current banner.
  focusRef: Ref<HTMLElement>;
  isFolded: (unit: PathUnit, index: number) => boolean;
  toggle: (slug: string) => void;
  expanded: Set<string>;
  // Units just finished, whose banner turns gold with a burst this time only.
  bursting: Set<string>;
}

// The class a just-finished unit gets: gold always, the burst only if motion is fine.
const burstClass = (ctx: MapContext, slug: string) =>
  ctx.bursting.has(slug) ? (prefersReducedMotion() ? ' is-burst' : ' is-burst anim-burst') : '';

function readView(): MapView {
  const saved = getPref<string>(MAP_VIEW_KEY, 'path');
  return saved === 'cards' ? 'cards' : 'path';
}

export function PathScreen() {
  const { bundle } = useServices();
  const progress = useProgress();
  const focusRef = useRef<HTMLElement>(null);
  const scrolled = useRef(false);
  const [view, setView] = useState<MapView>(readView);
  // Folded units the person has opened. Kept while the screen is open.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const bursting = useUnitBursts(progress);

  useEffect(() => {
    if (progress && !scrolled.current && focusRef.current?.scrollIntoView) {
      scrolled.current = true;
      focusRef.current.scrollIntoView({ block: 'center' });
    }
  }, [progress]);

  if (!progress) return <div class="screen"><p class="muted">Loading…</p></div>;
  const { path } = progress;
  const currentIndex = path.units.findIndex((u) => u.slug === path.currentUnitSlug);

  const chooseView = (next: MapView) => {
    setView(next);
    setPref(MAP_VIEW_KEY, next);
  };

  const ctx: MapContext = {
    progress,
    titles: new Map(bundle.problems.map((p) => [p.slug, p.title])),
    due: new Set(path.dueToday),
    focusRef,
    // Fold everything after the current unit, unless it has been opened.
    isFolded: (unit, index) => currentIndex >= 0 && index > currentIndex && !expanded.has(unit.slug),
    toggle: (slug) => setExpanded((old) => {
      const next = new Set(old);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    }),
    expanded,
    bursting,
  };

  return (
    <div class="screen path-screen">
      <Milestones progress={progress} />
      <StreakHeader progress={progress} />

      <ViewSwitch view={view} onChange={chooseView} />

      {path.dueToday.length > 0 && (
        <section class="due" aria-label="Due today">
          <h2>Due for review</h2>
          <ul>
            {path.dueToday.map((slug) => (
              <li><a href={solveHref(slug)}><span class="due-icon" aria-hidden="true">↻</span>{ctx.titles.get(slug)}</a></li>
            ))}
          </ul>
        </section>
      )}

      {view === 'path' ? <PathView ctx={ctx} /> : <CardsView ctx={ctx} />}

      {path.nextSlug === null && (
        <div class="path-end">
          {path.currentUnitSlug === null && <Duck stage={progress.duck.stage} mood={progress.duck.mood} size={72} />}
          <p class="muted">You’ve solved every written problem. More are on the way.</p>
        </div>
      )}
    </div>
  );
}

// Two-option switch between the path and the cards. Real radio buttons under the
// hood, so arrow keys and screen readers work without extra code.
function ViewSwitch({ view, onChange }: { view: MapView; onChange: (v: MapView) => void }) {
  const options: { value: MapView; label: string }[] = [
    { value: 'path', label: 'Path' },
    { value: 'cards', label: 'Cards' },
  ];
  return (
    <div class="view-switch" role="radiogroup" aria-label="Map view">
      {options.map((o) => (
        <label class={view === o.value ? 'is-on' : ''}>
          <input type="radio" name="map-view" value={o.value} checked={view === o.value} onChange={() => onChange(o.value)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}

// ---------- the winding path ----------

function PathView({ ctx }: { ctx: MapContext }) {
  return <>{ctx.progress.path.units.map((unit, i) => <PathUnitView ctx={ctx} unit={unit} index={i} />)}</>;
}

function PathUnitView({ ctx, unit, index }: { ctx: MapContext; unit: PathUnit; index: number }) {
  const { path, duck } = ctx.progress;
  const solved = unit.nodes.filter((n) => n.status === 'done').length;
  const label = `Unit ${index + 1}: ${unit.title}`;

  // Past the current unit: one grey row that opens to show the trail.
  if (ctx.isFolded(unit, index) || ctx.expanded.has(unit.slug)) {
    const open = ctx.expanded.has(unit.slug);
    return (
      <section class="unit" aria-label={label}>
        <FoldRow unit={unit} index={index} solved={solved} open={open} onToggle={() => ctx.toggle(unit.slug)} />
        {open && <Trail ctx={ctx} unit={unit} index={index} />}
      </section>
    );
  }

  const isCurrent = unit.slug === path.currentUnitSlug;
  // With no next problem the duck waits by the current unit's banner instead.
  const duckHere = isCurrent && path.nextSlug === null;
  const note = unit.complete ? ' · complete!' : isCurrent ? ' · keep going!' : '';
  return (
    <section class="unit" aria-label={label}>
      <div class={`unit-banner ${toneFor(index)}${burstClass(ctx, unit.slug)}`} ref={duckHere ? (ctx.focusRef as Ref<HTMLDivElement>) : undefined}>
        {ctx.bursting.has(unit.slug) && <Confetti />}
        <div>
          <h2>{unit.title}</h2>
          <p>Unit {index + 1} · {solved} of {unit.nodes.length}{note}</p>
        </div>
        {duckHere && <span class="banner-duck anim-bob"><Duck stage={duck.stage} mood={duck.mood} size={56} /></span>}
      </div>
      <Trail ctx={ctx} unit={unit} index={index} />
    </section>
  );
}

function Trail({ ctx, unit, index }: { ctx: MapContext; unit: PathUnit; index: number }) {
  const { duck, path } = ctx.progress;
  return (
    <ol class="trail">
      {unit.nodes.map((node, i) => {
        const sway = swayFor(i + index * 3);
        const isNext = node.slug === path.nextSlug;
        return (
          <li class={`map-node ${lookFor(node.slug, node.status, ctx)}`} style={{ '--sway': `${sway}px` }}>
            <NodeButton ctx={ctx} slug={node.slug} status={node.status} withTitle />
            {isNext && (
              // The duck stands on the side of the node facing the middle of the screen.
              <span class={`node-duck ${sway > 0 ? 'on-left' : 'on-right'} anim-bob`}>
                <Duck stage={duck.stage} mood={duck.mood} size={60} />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

// ---------- the unit cards ----------

function CardsView({ ctx }: { ctx: MapContext }) {
  const { path, duck } = ctx.progress;
  const current = path.units.find((u) => u.slug === path.currentUnitSlug);
  const reviews = path.dueToday.length;
  const upNext = path.nextSlug
    ? ctx.titles.get(path.nextSlug) ?? path.nextSlug
    : current ? `finish ${current.title}` : 'nothing, all done!';
  return (
    <>
      <div class="up-next">
        <span class="anim-bob"><Duck stage={duck.stage} mood={duck.mood} size={54} /></span>
        <p>
          Up next: <strong>{upNext}</strong>
          {reviews > 0 && <span class="muted">{reviews === 1 ? '1 review waiting too' : `${reviews} reviews waiting too`}</span>}
        </p>
      </div>
      {path.units.map((unit, i) => <UnitCard ctx={ctx} unit={unit} index={i} />)}
    </>
  );
}

function UnitCard({ ctx, unit, index }: { ctx: MapContext; unit: PathUnit; index: number }) {
  const { path } = ctx.progress;
  const solved = unit.nodes.filter((n) => n.status === 'done').length;
  const label = `Unit ${index + 1}: ${unit.title}`;
  const isCurrent = unit.slug === path.currentUnitSlug;
  const share = unit.nodes.length ? solved / unit.nodes.length : 0;
  const foldable = ctx.isFolded(unit, index) || ctx.expanded.has(unit.slug);
  const open = !foldable || ctx.expanded.has(unit.slug);

  return (
    <section
      class={`unit-card ${toneFor(index)}${isCurrent ? ' is-current' : ''}${foldable ? ' is-folded' : ''}${burstClass(ctx, unit.slug)}`}
      aria-label={label}
      ref={isCurrent && path.nextSlug === null ? (ctx.focusRef as Ref<HTMLElement>) : undefined}
    >
      {ctx.bursting.has(unit.slug) && <Confetti />}
      {foldable ? (
        <FoldRow unit={unit} index={index} solved={solved} open={open} onToggle={() => ctx.toggle(unit.slug)} />
      ) : (
        <header>
          <h2>{unit.title}</h2>
          <p class="muted">{solved} of {unit.nodes.length} solved</p>
        </header>
      )}
      <div class="unit-bar" aria-hidden="true"><i style={{ width: `${Math.round(share * 100)}%` }} /></div>
      {open && (
        <ol class="node-grid">
          {unit.nodes.map((node) => (
            <li class={`map-node ${lookFor(node.slug, node.status, ctx)}`}>
              <NodeButton ctx={ctx} slug={node.slug} status={node.status} withTitle={false} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

// ---------- shared pieces ----------

// The grey "🔒 Graphs   2 / 13" row standing in for a folded unit. A unit that's
// already finished gets a tick instead of the lock.
function FoldRow({ unit, index, solved, open, onToggle }: {
  unit: PathUnit; index: number; solved: number; open: boolean; onToggle: () => void;
}) {
  const state = unit.complete ? 'complete' : `${solved} of ${unit.nodes.length} solved`;
  return (
    <button type="button" class="unit-fold" aria-expanded={open} aria-label={`Unit ${index + 1}: ${unit.title}, ${state}`} onClick={onToggle}>
      <span>{unit.complete ? '✓' : '🔒'} {unit.title}</span>
      <span>{solved} / {unit.nodes.length}</span>
    </button>
  );
}

function lookFor(slug: string, status: PathUnit['nodes'][number]['status'], ctx: MapContext): Look {
  // The suggested problem keeps its START look even if it's also due.
  if (status !== 'next' && status !== 'unwritten' && ctx.due.has(slug)) return 'review';
  return status;
}

// One round chunky node. Written problems are links; unwritten ones aren't.
function NodeButton({ ctx, slug, status, withTitle }: {
  ctx: MapContext; slug: string; status: PathUnit['nodes'][number]['status']; withTitle: boolean;
}) {
  const title = ctx.titles.get(slug) ?? slug;
  const look = lookFor(slug, status, ctx);
  const face = <span class="node-face" aria-hidden="true">{ICONS[look]}</span>;
  const caption = (extra?: ComponentChildren) => (
    <span class={withTitle ? 'node-title' : 'node-title is-small'}>{title}{extra}</span>
  );

  if (status === 'unwritten') {
    return (
      <span class="node-link" aria-disabled="true">
        {face}
        {caption(<span class="muted"> (coming soon)</span>)}
      </span>
    );
  }

  const isNext = look === 'next';
  const name = isNext ? `Start ${title}`
    : look === 'review' ? `${title}, due for review`
    : look === 'done' ? `${title}, solved`
    : title;
  return (
    <a class="node-link" href={solveHref(slug)} aria-label={name} ref={isNext ? (ctx.focusRef as Ref<HTMLAnchorElement>) : undefined}>
      {isNext && <span class="start-tag" aria-hidden="true"><span class="anim-bob">START</span></span>}
      <span class={isNext ? 'node-ring anim-pulse' : 'node-ring'}>{face}</span>
      {caption()}
    </a>
  );
}
