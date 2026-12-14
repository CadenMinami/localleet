// An in-memory copy of the Mac server's /api/sync behaviour, for testing the client.
import type { Attempt, KvRecord } from '../domain/types';

export function fakeServer() {
  let seq = 0;
  const attempts = new Map<string, { seq: number; body: Attempt }>();
  const kv = new Map<string, { seq: number; body: KvRecord }>();
  let up = true;
  const calls: unknown[] = [];

  const fetchFn = async (_url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    if (!up) throw new TypeError('Failed to fetch');
    const req = JSON.parse(String(init?.body));
    calls.push(req);
    for (const a of req.attempts as Attempt[]) if (!attempts.has(a.id)) attempts.set(a.id, { seq: ++seq, body: a });
    for (const r of req.kv as KvRecord[]) {
      const old = kv.get(r.key);
      if (!old || r.updatedAt > old.body.updatedAt) kv.set(r.key, { seq: ++seq, body: r });
    }
    const after = <T>(m: Map<string, { seq: number; body: T }>) =>
      [...m.values()].filter((x) => x.seq > req.cursor).sort((a, b) => a.seq - b.seq).map((x) => x.body);
    return new Response(JSON.stringify({ cursor: seq, attempts: after(attempts), kv: after(kv) }), { status: 200 });
  };
  return {
    fetchFn,
    calls,
    setUp(value: boolean) { up = value; },
    attemptIds: () => [...attempts.keys()].sort(),
  };
}
