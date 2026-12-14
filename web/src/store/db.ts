// Everything the app remembers, stored on this device in IndexedDB (the browser's
// built-in database). It works with no connection. Each record carries a "sent" flag
// that stays false until the Mac confirms it has the record.

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Attempt, KvRecord } from '../domain/types';

interface StoredAttempt { id: string; attempt: Attempt; sent: boolean }
interface StoredKv extends KvRecord { sent: boolean }

interface Schema extends DBSchema {
  attempts: { key: string; value: StoredAttempt };
  kv: { key: string; value: StoredKv };
  meta: { key: string; value: unknown };
}

export type ChangeKind = 'attempt' | 'kv' | 'merge';
type Listener = (kind: ChangeKind) => void;

/** A timestamp strictly later than `previous`, so two quick edits never tie. */
function laterThan(previous: string | undefined): string {
  const now = new Date();
  if (previous && now.toISOString() <= previous) return new Date(Date.parse(previous) + 1).toISOString();
  return now.toISOString();
}

export class LocalStore {
  private readonly db: Promise<IDBPDatabase<Schema>>;
  private readonly listeners = new Set<Listener>();

  constructor(name = 'leetlocal') {
    this.db = openDB<Schema>(name, 1, {
      upgrade(db) {
        db.createObjectStore('attempts', { keyPath: 'id' });
        db.createObjectStore('kv', { keyPath: 'key' });
        db.createObjectStore('meta');
      },
    });
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(kind: ChangeKind): void {
    for (const fn of this.listeners) fn(kind);
  }

  // ---- attempts (added once, never changed) ----

  async addAttempt(attempt: Attempt): Promise<void> {
    if (await this.storeAttempt(attempt, false)) this.notify('attempt');
  }

  /** Several attempts in one go, e.g. the import checklist. */
  async addAttempts(attempts: Attempt[]): Promise<void> {
    let added = false;
    for (const a of attempts) added = (await this.storeAttempt(a, false)) || added;
    if (added) this.notify('attempt');
  }

  private async storeAttempt(attempt: Attempt, sent: boolean): Promise<boolean> {
    const db = await this.db;
    const tx = db.transaction('attempts', 'readwrite');
    const exists = await tx.store.get(attempt.id);
    if (!exists) await tx.store.put({ id: attempt.id, attempt, sent });
    await tx.done;
    return !exists;
  }

  async allAttempts(): Promise<Attempt[]> {
    return (await (await this.db).getAll('attempts')).map((r) => r.attempt);
  }

  async unsentAttempts(): Promise<Attempt[]> {
    return (await (await this.db).getAll('attempts')).filter((r) => !r.sent).map((r) => r.attempt);
  }

  async markAttemptsSent(ids: string[]): Promise<void> {
    const tx = (await this.db).transaction('attempts', 'readwrite');
    for (const id of ids) {
      const row = await tx.store.get(id);
      if (row) await tx.store.put({ ...row, sent: true });
    }
    await tx.done;
  }

  // ---- kv (one value per key, newest edit wins) ----

  async putKv(key: string, value: unknown): Promise<void> {
    const db = await this.db;
    const tx = db.transaction('kv', 'readwrite');
    const old = await tx.store.get(key);
    await tx.store.put({ key, value, updatedAt: laterThan(old?.updatedAt), sent: false });
    await tx.done;
    this.notify('kv');
  }

  async getKv<T>(key: string): Promise<T | undefined> {
    const row = await (await this.db).get('kv', key);
    return row ? (row.value as T) : undefined;
  }

  async allKv(): Promise<KvRecord[]> {
    return (await (await this.db).getAll('kv')).map(({ key, value, updatedAt }) => ({ key, value, updatedAt }));
  }

  async unsentKv(): Promise<KvRecord[]> {
    const rows = await (await this.db).getAll('kv');
    return rows.filter((r) => !r.sent).map(({ key, value, updatedAt }) => ({ key, value, updatedAt }));
  }

  /** Mark sent only if the value hasn't been edited again since it was sent. */
  async markKvSent(records: KvRecord[]): Promise<void> {
    const tx = (await this.db).transaction('kv', 'readwrite');
    for (const r of records) {
      const row = await tx.store.get(r.key);
      if (row && row.updatedAt === r.updatedAt) await tx.store.put({ ...row, sent: true });
    }
    await tx.done;
  }

  // ---- records arriving from the Mac ----

  async merge(attempts: Attempt[], kv: KvRecord[]): Promise<void> {
    let changed = false;
    for (const a of attempts) changed = (await this.storeAttempt(a, true)) || changed;
    const tx = (await this.db).transaction('kv', 'readwrite');
    for (const r of kv) {
      const local = await tx.store.get(r.key);
      if (!local || r.updatedAt > local.updatedAt) {
        await tx.store.put({ ...r, sent: true });
        changed = true;
      }
    }
    await tx.done;
    if (changed) this.notify('merge');
  }

  // ---- bookkeeping ----

  async getMeta<T>(key: string): Promise<T | undefined> {
    return (await (await this.db).get('meta', key)) as T | undefined;
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    await (await this.db).put('meta', value, key);
  }

  async deviceId(): Promise<string> {
    const existing = await this.getMeta<string>('deviceId');
    if (existing) return existing;
    const id = crypto.randomUUID();
    await this.setMeta('deviceId', id);
    return id;
  }
}
