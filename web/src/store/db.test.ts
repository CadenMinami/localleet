import 'fake-indexeddb/auto';
import { LocalStore } from './db';
import { solve } from '../test/factories';

let n = 0;
const fresh = () => new LocalStore(`test-db-${++n}`);

test('attempts are stored once and read back', async () => {
  const s = fresh();
  const a = solve();
  await s.addAttempt(a);
  await s.addAttempt(a);
  expect(await s.allAttempts()).toEqual([a]);
});

test('kv values round-trip and stamp updatedAt', async () => {
  const s = fresh();
  await s.putKv('notes:p1', 'hash map');
  expect(await s.getKv('notes:p1')).toBe('hash map');
  const [rec] = await s.unsentKv();
  expect(rec.key).toBe('notes:p1');
  expect(rec.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
});

test('device id is created once and kept', async () => {
  const s = fresh();
  const id = await s.deviceId();
  expect(await s.deviceId()).toBe(id);
  expect(id).toMatch(/[0-9a-f-]{36}/);
});

test('subscribers hear about changes', async () => {
  const s = fresh();
  let calls = 0;
  const stop = s.subscribe(() => { calls += 1; });
  await s.addAttempt(solve());
  await s.putKv('x', 1);
  stop();
  await s.putKv('x', 2);
  expect(calls).toBe(2);
});

test('data persists across store instances with the same name', async () => {
  const a = new LocalStore('persist-db');
  await a.addAttempt(solve({ id: 'kept' }));
  const b = new LocalStore('persist-db');
  expect((await b.allAttempts()).map((x) => x.id)).toEqual(['kept']);
});
