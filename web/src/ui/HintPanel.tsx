// Hints when you're stuck, from the model on your Mac. Three levels, each unlocked
// by the one before: a nudge, the approach in words, then a pseudocode outline.
// You can also ask about your own code. It never hands over the answer.

import { useRef, useState } from 'preact/hooks';
import { streamHint, type ChatMessage, type HintRequest } from '../hints/hintClient';
import type { HintLevel } from '../domain/types';
import type { HintSlotProps } from './SolveScreen';
import { Markdown } from './Markdown';

type StreamFn = (req: HintRequest, onChunk: (s: string) => void, signal?: AbortSignal) => Promise<'done' | 'unreachable'>;

const LEVELS: { level: 1 | 2 | 3; label: string; asks: string }[] = [
  { level: 1, label: 'Nudge', asks: 'A nudge, please.' },
  { level: 2, label: 'Approach', asks: 'Explain the approach.' },
  { level: 3, label: 'Outline', asks: 'Give me the outline.' },
];

interface Exchange { asked: string; reply: string; level: HintLevel }

export function HintPanel({ problem, code, failingTest, onLevelShown, stream = streamHint }: HintSlotProps & { stream?: StreamFn }) {
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [shown, setShown] = useState<HintLevel>(0);
  const [busy, setBusy] = useState(false);
  const [unreachable, setUnreachable] = useState<null | { level: 1 | 2 | 3 | null; question: string | null }>(null);
  const [question, setQuestion] = useState('');
  const abort = useRef<AbortController | null>(null);

  const ask = async (level: 1 | 2 | 3 | null, q: string | null) => {
    setBusy(true);
    setUnreachable(null);
    const history: ChatMessage[] = exchanges.flatMap((e) => [
      { role: 'user' as const, content: e.asked }, { role: 'assistant' as const, content: e.reply },
    ]);
    const asked = level ? LEVELS[level - 1].asks : q ?? '';
    const index = exchanges.length;
    setExchanges((xs) => [...xs, { asked, reply: '', level: level ?? 0 }]);
    abort.current = new AbortController();
    const result = await stream(
      { title: problem.title, statement: problem.statement ?? '', code, failingTest, level, question: q, history },
      (chunk) => setExchanges((xs) => xs.map((x, i) => (i === index ? { ...x, reply: x.reply + chunk } : x))),
      abort.current.signal,
    );
    setBusy(false);
    if (result === 'unreachable') {
      setExchanges((xs) => xs.slice(0, index));
      setUnreachable({ level, question: q });
      return;
    }
    if (level && level > shown) {
      setShown(level);
      onLevelShown(level);
    }
  };

  const submitQuestion = (e: Event) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    setQuestion('');
    void ask(null, q);
  };

  return (
    <div class="hints">
      <div class="hint-levels" role="group" aria-label="Hint levels">
        {LEVELS.map(({ level, label }) => (
          <button type="button" class={shown >= level ? 'secondary is-used' : 'secondary'} disabled={busy || level > shown + 1}
                  onClick={() => void ask(level, null)}>{label}</button>
        ))}
      </div>
      <p class="muted hint-note">Each level unlocks the next. Using Outline means the attempt is suggested as Failed.</p>

      <ol class="exchanges" aria-live="polite">
        {exchanges.map((x) => (
          <li>
            <p class="asked">{x.asked}</p>
            <div class="reply">{x.reply ? <Markdown text={x.reply} /> : <p class="muted">Thinking…</p>}</div>
          </li>
        ))}
      </ol>

      {unreachable && (
        <div class="hint-offline">
          <p>Hints need your Mac. Everything else still works.</p>
          <button type="button" class="secondary" onClick={() => void ask(unreachable.level, unreachable.question)}>Try again</button>
        </div>
      )}

      <form class="ask" onSubmit={submitQuestion}>
        <label class="visually-hidden" for="hint-question">Ask about your code</label>
        <input id="hint-question" type="text" value={question} placeholder="Ask about your code"
               onInput={(e) => setQuestion((e.target as HTMLInputElement).value)} />
        <button type="submit" class="secondary" disabled={busy || !question.trim()}>Ask</button>
      </form>
    </div>
  );
}
