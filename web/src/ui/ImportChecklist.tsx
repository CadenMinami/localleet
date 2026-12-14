// First launch: tick the problems already done elsewhere (e.g. on neetcode.io).
// They count as solved on the path, earn no XP, and come back for review a few
// per day, earliest units first.

import { useEffect, useState } from 'preact/hooks';
import { settingsFrom, useAttempts, useKv } from '../app/hooks';
import { useServices } from '../app/services';
import { importSpread } from './importSpreadAttempts';
import { groupBySlug, isSolved } from '../domain/path';

export function ImportChecklist({ onDone }: { onDone: () => void }) {
  const { bundle, store, today } = useServices();
  const attempts = useAttempts();
  const kv = useKv();
  const [ticked, setTicked] = useState<Set<string> | null>(null);
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Start with whatever is already solved ticked, and keep it ticked after saving.
  useEffect(() => {
    if (!attempts) return;
    const bySlug = groupBySlug(attempts);
    const solved = bundle.problems.filter((p) => isSolved(bySlug.get(p.slug))).map((p) => p.slug);
    setTicked((current) => new Set([...(current ?? []), ...solved]));
  }, [attempts]);

  if (!ticked || !attempts || !kv) return <div class="screen"><p class="muted">Loading…</p></div>;

  const toggle = (slugs: string[], on: boolean) => {
    const next = new Set(ticked);
    for (const s of slugs) on ? next.add(s) : next.delete(s);
    setTicked(next);
  };

  const finish = async (slugsToImport: string[]) => {
    setSaving(true);
    const deviceId = await store.deviceId();
    await store.addAttempts(importSpread(slugsToImport, today(), deviceId));
    await store.putKv('settings', { ...settingsFrom(kv), importDone: true });
    setSaving(false);
    onDone();
  };

  const save = () => {
    const already = groupBySlug(attempts);
    const order = bundle.units.flatMap((u) => bundle.problems.filter((p) => p.unit === u.slug)).map((p) => p.slug);
    void finish(order.filter((s) => ticked.has(s) && !already.has(s)));
  };

  const loadFile = async (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const names: unknown = JSON.parse(await file.text()).done;
      const list = Array.isArray(names) ? names.map(String) : [];
      const known = new Set(bundle.problems.map((p) => p.slug));
      const matched = list.filter((s) => known.has(s));
      toggle(matched, true);
      const missed = list.length - matched.length;
      setFileNote(missed ? `${missed} ${missed === 1 ? 'name' : 'names'} in the file didn’t match a problem and ${missed === 1 ? 'was' : 'were'} skipped.` : null);
    } catch {
      setFileNote('That file isn’t a list of done problems. It should look like {"done": ["two-sum", ...]}.');
    }
  };

  return (
    <div class="screen import-screen">
      <h1>What have you already done?</h1>
      <p>Tick the problems you’ve solved before. They’ll count as done on the path and come back for review three a day, earliest units first.</p>
      <label class="file-pick">Load a list of done problems
        <input type="file" accept="application/json,.json" onChange={(e) => void loadFile(e)} />
      </label>
      {fileNote && <p class="muted">{fileNote}</p>}

      {bundle.units.map((unit) => {
        const problems = bundle.problems.filter((p) => p.unit === unit.slug);
        const all = problems.every((p) => ticked.has(p.slug));
        return (
          <fieldset class="import-unit">
            <legend>
              <label><input type="checkbox" checked={all} aria-label={`All of ${unit.title}`}
                            onChange={() => toggle(problems.map((p) => p.slug), !all)} /> {unit.title}</label>
            </legend>
            {problems.map((p) => (
              <label class="import-item">
                <input type="checkbox" checked={ticked.has(p.slug)} aria-label={p.title} onChange={() => toggle([p.slug], !ticked.has(p.slug))} />
                {p.title}
              </label>
            ))}
          </fieldset>
        );
      })}

      <div class="import-bar">
        <span>{ticked.size} ticked</span>
        <button type="button" class="quiet" disabled={saving} onClick={() => void finish([])}>Skip, I’m starting fresh</button>
        <button type="button" class="primary" disabled={saving || ticked.size === 0} onClick={save}>Save {ticked.size} as done</button>
      </div>
    </div>
  );
}
