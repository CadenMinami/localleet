import type { DueOverride } from '../domain/schedule';
// Hooks that keep a screen in step with the local store: they re-read whenever
// anything is saved on this device or arrives from the Mac.

import { useEffect, useState } from 'preact/hooks';
import { useServices } from './services';
import { DEFAULT_SETTINGS, type Attempt, type KvRecord, type Rating, type Reflection, type Settings, type TripTag, TRIP_TAGS } from '../domain/types';

export function useAttempts(): Attempt[] | null {
  const { store } = useServices();
  const [attempts, setAttempts] = useState<Attempt[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void store.allAttempts().then((xs) => live && setAttempts(xs));
    load();
    const stop = store.subscribe(load);
    return () => { live = false; stop(); };
  }, [store]);
  return attempts;
}

export function useKv(): Map<string, KvRecord> | null {
  const { store } = useServices();
  const [kv, setKv] = useState<Map<string, KvRecord> | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void store.allKv().then((xs) => live && setKv(new Map(xs.map((r) => [r.key, r]))));
    load();
    const stop = store.subscribe(load);
    return () => { live = false; stop(); };
  }, [store]);
  return kv;
}

export function settingsFrom(kv: Map<string, KvRecord> | null): Settings {
  return { ...DEFAULT_SETTINGS, ...((kv?.get('settings')?.value as Partial<Settings> | undefined) ?? {}) };
}

/** Manual due dates from the review sheet, keyed by problem slug. */
export function dueOverridesFrom(kv: Map<string, KvRecord> | null): Record<string, DueOverride> {
  const out: Record<string, DueOverride> = {};
  for (const [key, rec] of kv ?? []) {
    if (key.startsWith('due:') && typeof rec.value === 'string' && rec.value) {
      out[key.slice(4)] = { day: rec.value, setAt: rec.updatedAt };
    }
  }
  return out;
}

const RATINGS: Rating[] = ['failed', 'shaky', 'easy'];

/** Ratings changed after saving, keyed by attempt id. Unknown values are ignored. */
export function ratingOverridesFrom(kv: Map<string, KvRecord> | null): Record<string, Rating> {
  const out: Record<string, Rating> = {};
  for (const [key, rec] of kv ?? []) {
    if (key.startsWith('rating:') && RATINGS.includes(rec.value as Rating)) out[key.slice(7)] = rec.value as Rating;
  }
  return out;
}

/** Reflections, keyed by attempt id. Missing or malformed fields fall back to empty. */
export function reflectionsFrom(kv: Map<string, KvRecord> | null): Record<string, Reflection> {
  const known = new Set<string>(TRIP_TAGS.map((t) => t.tag));
  const out: Record<string, Reflection> = {};
  for (const [key, rec] of kv ?? []) {
    if (!key.startsWith('reflect:') || typeof rec.value !== 'object' || rec.value === null) continue;
    const v = rec.value as Partial<Reflection>;
    out[key.slice(8)] = {
      tags: Array.isArray(v.tags) ? (v.tags.filter((t) => known.has(t)) as TripTag[]) : [],
      missed: typeof v.missed === 'string' ? v.missed : '',
      keyIdea: typeof v.keyIdea === 'string' ? v.keyIdea : '',
    };
  }
  return out;
}
