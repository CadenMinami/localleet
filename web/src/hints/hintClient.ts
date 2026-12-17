// Asks the Mac for a hint and passes the reply along piece by piece as it's written.

export interface ChatMessage { role: 'user' | 'assistant'; content: string }

/** Matches the server's HintRequest. Never carries a reference solution. */
export interface HintRequest {
  title: string;
  statement: string;
  code: string;
  failingTest: string | null;
  level: 1 | 2 | 3 | null;
  question: string | null;
  history: ChatMessage[];
}

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export async function streamHint(
  req: HintRequest,
  onChunk: (text: string) => void,
  signal?: AbortSignal,
  fetchFn: FetchFn = (url, init) => fetch(url, init),
): Promise<'done' | 'unreachable'> {
  let response: Response;
  try {
    response = await fetchFn('/api/hint', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req), signal,
    });
  } catch {
    return 'unreachable';
  }
  if (!response.ok || !response.body) return 'unreachable';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      onChunk(decoder.decode(value, { stream: true }));
    }
  } catch {
    return 'unreachable';
  }
  return 'done';
}
