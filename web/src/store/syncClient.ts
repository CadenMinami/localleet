// Keeps this device and the Mac in step whenever the Mac can be reached.
//
// Each sync sends everything not yet confirmed and receives everything new since the
// last sync (tracked by a "cursor" number the Mac hands out). If the Mac can't be
// reached nothing is lost: records simply stay pending until next time.

import type { Attempt, KvRecord } from '../domain/types';
import type { LocalStore } from './db';

export type SyncState = 'synced' | 'pending' | 'unreachable';
export interface SyncStatus { state: SyncState; lastSyncedAt: string | null }

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

const KV_DEBOUNCE_MS = 5000;
// After a failed sync, try again this often until the Mac answers. The browser's
// "online" event isn't enough: the network can be fine while the Mac is asleep.
const RETRY_MS = 30_000;

export class SyncClient {
  private current: SyncStatus = { state: 'pending', lastSyncedAt: null };
  private chain: Promise<unknown> = Promise.resolve();
  private readonly listeners = new Set<(s: SyncStatus) => void>();
  private kvTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly retryMs: number;

  constructor(
    private readonly store: LocalStore,
    private readonly fetchFn: FetchFn = (url, init) => fetch(url, init),
    private readonly url = '/api/sync',
    options: { retryMs?: number } = {},
  ) {
    this.retryMs = options.retryMs ?? RETRY_MS;
  }

  /** Cancels any waiting retry or debounce (used by tests and on teardown). */
  stop(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.kvTimer) clearTimeout(this.kvTimer);
    this.retryTimer = this.kvTimer = null;
  }

  private scheduleRetry(): void {
    if (this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.syncNow();
    }, this.retryMs);
  }

  status(): SyncStatus {
    return this.current;
  }

  onStatus(fn: (s: SyncStatus) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private setStatus(next: Partial<SyncStatus>): void {
    this.current = { ...this.current, ...next };
    for (const fn of this.listeners) fn(this.current);
  }

  /** Runs one sync. Calls made while one is running wait for it, then run in turn. */
  syncNow(): Promise<'synced' | 'unreachable'> {
    const run = this.chain.then(() => this.runOnce());
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async runOnce(): Promise<'synced' | 'unreachable'> {
    const attempts = await this.store.unsentAttempts();
    const kv = await this.store.unsentKv();
    const payload = {
      deviceId: await this.store.deviceId(),
      cursor: (await this.store.getMeta<number>('cursor')) ?? 0,
      attempts,
      kv,
    };
    let reply: { cursor: number; attempts: Attempt[]; kv: KvRecord[] };
    try {
      const response = await this.fetchFn(this.url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(`sync answered ${response.status}`);
      reply = await response.json();
    } catch {
      this.setStatus({ state: 'unreachable' });
      this.scheduleRetry();
      return 'unreachable';
    }
    await this.store.markAttemptsSent(attempts.map((a) => a.id));
    await this.store.markKvSent(kv);
    await this.store.merge(reply.attempts, reply.kv);
    await this.store.setMeta('cursor', reply.cursor);
    const lastSyncedAt = new Date().toISOString();
    await this.store.setMeta('lastSyncedAt', lastSyncedAt);
    const stillPending = (await this.store.unsentAttempts()).length + (await this.store.unsentKv()).length > 0;
    this.setStatus({ state: stillPending ? 'pending' : 'synced', lastSyncedAt });
    return 'synced';
  }

  /** Sync on open, when the connection returns, when the app comes back to the front, after changes,
   *  and every 30 s while the Mac can't be reached. */
  async startAutoSync(): Promise<void> {
    const last = await this.store.getMeta<string>('lastSyncedAt');
    if (last) this.setStatus({ lastSyncedAt: last });
    this.store.subscribe((kind) => {
      if (kind === 'merge') return;
      if (this.current.state === 'synced') this.setStatus({ state: 'pending' });
      if (kind === 'attempt') {
        void this.syncNow();
      } else {
        if (this.kvTimer) clearTimeout(this.kvTimer);
        this.kvTimer = setTimeout(() => void this.syncNow(), KV_DEBOUNCE_MS);
      }
    });
    window.addEventListener('online', () => void this.syncNow());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.syncNow();
    });
    void this.syncNow();
  }
}
