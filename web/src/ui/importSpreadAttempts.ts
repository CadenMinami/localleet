// Turns ticked problems into "done before" records with spread-out review days.

import { spreadImports } from '../domain/importSpread';
import type { Attempt } from '../domain/types';

export function importSpread(slugsInPathOrder: string[], today: string, deviceId: string): Attempt[] {
  const due = spreadImports(slugsInPathOrder, today);
  const createdAt = new Date().toISOString();
  return slugsInPathOrder.map((slug) => ({
    id: crypto.randomUUID(), problemSlug: slug, deviceId, createdAt, localDay: today, kind: 'import',
    passed: true, rating: null, maxHintLevel: 0, code: '', dueDay: due[slug],
  }));
}
