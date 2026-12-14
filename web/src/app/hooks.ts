import type { DueOverride } from '../domain/schedule';
// Hooks that keep a screen in step with the local store: they re-read whenever
// anything is saved on this device or arrives from the Mac.

import { useEffect, useState } from 'preact/hooks';
import { useServices } from './services';
import { DEFAULT_SETTINGS, type Attempt, type KvRecord, type Settings } from '../domain/types';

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
