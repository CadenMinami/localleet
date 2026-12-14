import { streamHint, type HintRequest } from './hintClient';

const req: HintRequest = { title: 'Two Sum', statement: 's', code: 'c', failingTest: null, level: 1, question: null, history: [] };

function streamingResponse(chunks: string[]): Response {
  const body = new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(new TextEncoder().encode(c));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
}

test('chunks arrive in order and the request is posted as JSON', async () => {
  const seen: string[] = [];
  let sent: unknown = null;
  const result = await streamHint(req, (c) => seen.push(c), undefined, async (_u, init) => {
    sent = JSON.parse(String(init?.body));
    return streamingResponse(['Think ', 'about ', 'a map.']);
  });
  expect(result).toBe('done');
  expect(seen.join('')).toBe('Think about a map.');
  expect(sent).toMatchObject({ title: 'Two Sum', level: 1 });
});

test('a 503 or a network failure is reported as unreachable', async () => {
  const unavailable = async () => new Response(JSON.stringify({ error: 'hint_model_unreachable' }), { status: 503 });
  expect(await streamHint(req, () => {}, undefined, unavailable)).toBe('unreachable');
  expect(await streamHint(req, () => {}, undefined, async () => { throw new TypeError('offline'); })).toBe('unreachable');
});
