// The guided path: 18 units in roadmap order, each a row of problems.
//
// A problem is "solved" once it has a passing attempt or was marked done before.
// A unit unlocks when the one before it is complete. Nothing is truly locked:
// a locked problem can still be opened, it just isn't suggested yet.

import { reviewState, type DueOverride } from './schedule';
import type { Attempt, Bundle, Rating } from './types';

export type NodeStatus = 'done' | 'next' | 'open' | 'locked' | 'unwritten';

export interface PathUnit {
  slug: string;
  title: string;
  unlocked: boolean;
  complete: boolean;
  mastery: number; // 0..1, share of the unit's problems last rated easy
  nodes: { slug: string; status: NodeStatus }[];
}

export interface PathState {
  units: PathUnit[];
  dueToday: string[];
  nextSlug: string | null;
  // The unit you're working through: the one holding nextSlug, or (when every
  // written problem is solved) the first unit that isn't complete yet.
  currentUnitSlug: string | null;
}

export function groupBySlug(attempts: Attempt[]): Map<string, Attempt[]> {
  const groups = new Map<string, Attempt[]>();
  for (const a of attempts) {
    const list = groups.get(a.problemSlug);
    if (list) list.push(a);
    else groups.set(a.problemSlug, [a]);
  }
  return groups;
}

export function isSolved(attempts: Attempt[] | undefined): boolean {
  return (attempts ?? []).some((a) => a.kind === 'import' || a.passed);
}

export function pathState(bundle: Bundle, attempts: Attempt[], today: string,
                          dueOverrides: Record<string, DueOverride> = {},
                          ratingOverrides: Record<string, Rating> = {}): PathState {
  const bySlug = groupBySlug(attempts);
  const authored = new Set(bundle.problems.filter((p) => p.authored).map((p) => p.slug));
  // Suggest the first unsolved problem that has been written, in path order.
  const pathOrder = bundle.units.flatMap((u) => bundle.problems.filter((p) => p.unit === u.slug));
  const next = pathOrder.find((p) => p.authored && !isSolved(bySlug.get(p.slug)));
  const nextSlug = next ? next.slug : null;

  let previousComplete = true;
  const units: PathUnit[] = bundle.units.map((unit) => {
    const problems = bundle.problems.filter((p) => p.unit === unit.slug);
    const unlocked = previousComplete;
    const complete = problems.every((p) => isSolved(bySlug.get(p.slug)));
    previousComplete = complete;
    const easy = problems.filter((p) => reviewState(bySlug.get(p.slug) ?? [], null, ratingOverrides).lastRating === 'easy').length;
    const nodes = problems.map((p) => {
      let status: NodeStatus;
      if (isSolved(bySlug.get(p.slug))) status = 'done';
      else if (!p.authored) status = 'unwritten';
      else if (p.slug === nextSlug) status = 'next';
      else status = unlocked ? 'open' : 'locked';
      return { slug: p.slug, status };
    });
    return { slug: unit.slug, title: unit.title, unlocked, complete, mastery: problems.length ? easy / problems.length : 0, nodes };
  });

  const due: { slug: string; day: string; order: number }[] = [];
  pathOrder.forEach((p, order) => {
    if (!authored.has(p.slug)) return;
    const { dueDay } = reviewState(bySlug.get(p.slug) ?? [], dueOverrides[p.slug] ?? null, ratingOverrides);
    if (dueDay && dueDay <= today) due.push({ slug: p.slug, day: dueDay, order });
  });
  due.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.order - b.order));
  const nextUnit = next ? next.unit : units.find((u) => !u.complete)?.slug;
  return { units, dueToday: due.map((d) => d.slug), nextSlug, currentUnitSlug: nextUnit ?? null };
}
