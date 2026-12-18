// Settings: sync with the Mac, the daily goal, which hint model the Mac uses,
// reopening the "already done" checklist, and how mock interviews run.

import { useEffect, useState } from 'preact/hooks';
import { settingsFrom, useKv } from '../app/hooks';
import { useServices } from '../app/services';
import type { SyncStatus } from '../store/syncClient';
import type { Settings } from '../domain/types';

const INTERVIEW_MINUTES: Settings['interviewMinutes'][] = [25, 35, 45];

type FetchFn = (url: string) => Promise<Response>;

const STATE_TEXT = { synced: 'Up to date with your Mac', pending: 'Changes waiting to sync', unreachable: 'Can’t reach your Mac right now. Your work is saved on this device.' };

export function SettingsScreen({ fetchFn = (url) => fetch(url) }: { fetchFn?: FetchFn }) {
  const { store, sync } = useServices();
  const kv = useKv();
  const [status, setStatus] = useState<SyncStatus | null>(sync?.status() ?? null);
  const [model, setModel] = useState<string | null | 'unreachable'>(null);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => (sync ? sync.onStatus(setStatus) : undefined), [sync]);
  useEffect(() => {
    fetchFn('/api/hint/model')
      .then(async (r) => (r.ok ? setModel((await r.json()).model) : setModel('unreachable')))
      .catch(() => setModel('unreachable'));
  }, []);

  if (!kv) return <div class="screen"><p class="muted">Loading…</p></div>;
  const settings = settingsFrom(kv);
  // Builds on what's in storage right now, not on what this screen last read, so two
  // quick changes in a row don't undo each other.
  const save = async (change: Partial<Settings>) => {
    const stored = await store.getKv<Partial<Settings>>('settings');
    await store.putKv('settings', { ...settingsFrom(null), ...(stored ?? {}), ...change });
  };

  return (
    <div class="screen settings-screen">
      <h1>Settings</h1>

      <section>
        <h2>Sync</h2>
        {sync && status ? (
          <>
            <p class={`sync-state is-${status.state}`}>{STATE_TEXT[status.state]}</p>
            <p class="muted">{status.lastSyncedAt ? `Last synced ${new Date(status.lastSyncedAt).toLocaleString()}` : 'Not synced yet'}</p>
            <button type="button" class="secondary" disabled={syncing}
                    onClick={async () => { setSyncing(true); await sync.syncNow(); setSyncing(false); }}>
              {syncing ? 'Syncing…' : 'Sync now'}
            </button>
          </>
        ) : <p class="muted">Sync isn’t running.</p>}
      </section>

      <section>
        <h2>Practice</h2>
        <label class="row">Daily goal
          <select value={String(settings.dailyGoal)}
                  onChange={(e) => void save({ dailyGoal: Number((e.target as HTMLSelectElement).value) })}>
            {[1, 2, 3, 4, 5].map((n) => <option value={String(n)}>{n} {n === 1 ? 'problem' : 'problems'} a day</option>)}
          </select>
        </label>
        <a class="button secondary" href="#/import">Mark problems you’ve already done</a>
      </section>

      <section>
        <h2>Interviews</h2>
        <label class="row">Interview length
          <select value={String(settings.interviewMinutes)}
                  onChange={(e) => void save({ interviewMinutes: Number((e.target as HTMLSelectElement).value) as Settings['interviewMinutes'] })}>
            {INTERVIEW_MINUTES.map((n) => <option value={String(n)}>{n} minutes</option>)}
          </select>
        </label>
        <label class="check">
          <input type="checkbox" checked={settings.interviewVoice}
                 onChange={(e) => void save({ interviewVoice: (e.target as HTMLInputElement).checked })} />
          Interviewer speaks out loud
        </label>
        <label class="check">
          <input type="checkbox" checked={settings.interviewRun}
                 onChange={(e) => void save({ interviewRun: (e.target as HTMLInputElement).checked })} />
          Allow running code during interviews
        </label>
      </section>

      <section>
        <h2>Hints</h2>
        {model === null ? <p class="muted">Checking…</p>
          : model === 'unreachable' ? <p class="muted">Can’t reach your Mac, so hints are off for now.</p>
          : <p>Your Mac answers hints with <code>{model}</code></p>}
      </section>
    </div>
  );
}
