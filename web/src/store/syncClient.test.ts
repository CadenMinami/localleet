import 'fake-indexeddb/auto';
import { LocalStore } from './db';
import { SyncClient } from './syncClient';
import { fakeServer } from '../test/fakeServer';
import { solve } from '../test/factories';

let n = 0;
const fresh = () => new LocalStore(`sync-db-${++n}`);

test('offline attempt stays pending, then is sent and confirmed', async () => {
  const server = fakeServer();
  const store = fresh();
  const client = new SyncClient(store, server.fetchFn);
  server.setUp(false);
  await store.addAttempt(solve({ id: 'x' }));
  expect(await client.syncNow()).toBe('unreachable');
  expect(await store.unsentAttempts()).toHaveLength(1);
  server.setUp(true);
  expect(await client.syncNow()).toBe('synced');
  expect(await store.unsentAttempts()).toHaveLength(0);
  expect(server.attemptIds()).toEqual(['x']);
  expect(client.status().state).toBe('synced');
  expect(client.status().lastSyncedAt).not.toBeNull();
});

test('failed sync leaves records pending and returns unreachable; nothing is lost', async () => {
  const store = fresh();
  const broken = new SyncClient(store, async () => new Response('nope', { status: 500 }));
  await store.addAttempt(solve());
  await store.putKv('draft:p1', 'code');
  expect(await broken.syncNow()).toBe('unreachable');
  expect(broken.status().state).toBe('unreachable');
  expect(await store.unsentAttempts()).toHaveLength(1);
  expect(await store.unsentKv()).toHaveLength(1);
});

test('attempts from the other device are merged without duplicates', async () => {
  const server = fakeServer();
  const laptop = fresh();
  const phone = fresh();
  await laptop.addAttempt(solve({ id: 'L' }));
  await new SyncClient(laptop, server.fetchFn).syncNow();
  const phoneClient = new SyncClient(phone, server.fetchFn);
  await phone.addAttempt(solve({ id: 'P' }));
  await phoneClient.syncNow();
  await phoneClient.syncNow();
  expect((await phone.allAttempts()).map((a) => a.id).sort()).toEqual(['L', 'P']);
  expect(await phone.unsentAttempts()).toHaveLength(0);
});

test('incoming older draft does not overwrite a newer local draft', async () => {
  const server = fakeServer();
  const laptop = fresh();
  const phone = fresh();
  await laptop.putKv('draft:p1', 'old');
  await new SyncClient(laptop, server.fetchFn).syncNow();
  await new Promise((r) => setTimeout(r, 5));
  await phone.putKv('draft:p1', 'new');
  // The phone has not sent yet, but receives the laptop's older value.
  const phoneClient = new SyncClient(phone, async (u, init) => {
    const body = JSON.parse(String(init?.body));
    return server.fetchFn(u, { ...init, body: JSON.stringify({ ...body, kv: [] }) });
  });
  await phoneClient.syncNow();
  expect(await phone.getKv('draft:p1')).toBe('new');
});

test('two stores syncing through a fake server in either order end with identical attempts', async () => {
  for (const order of [[0, 1], [1, 0]]) {
    const server = fakeServer();
    const stores = [fresh(), fresh()];
    const clients = stores.map((s) => new SyncClient(s, server.fetchFn));
    await stores[0].addAttempt(solve({ id: `a-${order}` }));
    await stores[1].addAttempt(solve({ id: `b-${order}` }));
    for (const i of order) await clients[i].syncNow();
    for (const i of order) await clients[i].syncNow();
    const ids = await Promise.all(stores.map(async (s) => (await s.allAttempts()).map((a) => a.id).sort()));
    expect(ids[0]).toEqual(ids[1]);
    expect(ids[0]).toHaveLength(2);
  }
});

test('an edit made while a sync is in flight stays pending', async () => {
  const server = fakeServer();
  const store = fresh();
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const slow = new SyncClient(store, async (u, init) => { await gate; return server.fetchFn(u, init); });
  await store.putKv('draft:p1', 'v1');
  const running = slow.syncNow();
  await new Promise((r) => setTimeout(r, 5));
  await store.putKv('draft:p1', 'v2');
  release();
  await running;
  const pending = await store.unsentKv();
  expect(pending.map((r) => r.value)).toEqual(['v2']);
});

test('after a failed sync it retries on its own until the Mac answers, then stops', async () => {
  const server = fakeServer();
  let calls = 0;
  const counting = (url: string, init?: RequestInit) => { calls++; return server.fetchFn(url, init); };
  const store = fresh();
  const client = new SyncClient(store, counting, '/api/sync', { retryMs: 20 });
  server.setUp(false);
  await store.addAttempt(solve({ id: 'late' }));
  expect(await client.syncNow()).toBe('unreachable');
  server.setUp(true); // the Mac wakes up; no 'online' event, no app switch
  await new Promise((r) => setTimeout(r, 150));
  expect(server.attemptIds()).toEqual(['late']);
  expect(client.status().state).toBe('synced');
  const settled = calls;
  await new Promise((r) => setTimeout(r, 100));
  expect(calls).toBe(settled); // no more retries once everything is through
  client.stop();
});
