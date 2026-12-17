// Hints when you're stuck, from the model on your Mac. Three levels, each unlocked
// by the one before: a nudge, the approach in words, then a pseudocode outline.
// You can also ask about your own code. It never hands over the answer.

import { useEffect, useRef, useState } from 'preact/hooks';
import { streamHint, type ChatMessage, type HintRequest } from '../hints/hintClient';
import type { HintLevel } from '../domain/types';
import type { HintSlotProps } from './SolveScreen';
import { Markdown } from './Markdown';
import { prefersReducedMotion } from '../app/motion';

type StreamFn = (req: HintRequest, onChunk: (s: string) => void, signal?: AbortSignal) => Promise<'done' | 'unreachable'>;

const LEVELS: { level: 1 | 2 | 3; label: string; asks: string }[] = [
  { level: 1, label: 'Nudge', asks: 'A nudge, please.' },
  { level: 2, label: 'Approach', asks: 'Explain the approach.' },
  { level: 3, label: 'Outline', asks: 'Give me the outline.' },
];

interface Exchange { asked: string; reply: string; level: HintLevel }

// The box the hints scroll inside: the solve screen's pane, or failing that the
// nearest parent that scrolls on its own. Never the page itself.
function scrollingPane(from: HTMLElement): HTMLElement | null {
  const pane = from.closest<HTMLElement>('.pane');
  if (pane) return pane;
  for (let el = from.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(el).overflowY)) return el;
  }
  return null;
}

export function HintPanel({ problem, code, failingTest, onLevelShown, stream = streamHint }: HintSlotProps & { stream?: StreamFn }) {
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [shown, setShown] = useState<HintLevel>(0);
  const [busy, setBusy] = useState(false);
  const [unreachable, setUnreachable] = useState<null | { level: 1 | 2 | 3 | null; question: string | null }>(null);
  const [question, setQuestion] = useState('');
  const abort = useRef<AbortController | null>(null);
  const newestReply = useRef<HTMLDivElement | null>(null);
  // How many replies we've already scrolled to, so streaming chunks don't keep yanking the page.
  const scrolledTo = useRef(0);

  // When the newest reply gets its first words, bring its top into view once.
  useEffect(() => {
    // A failed request removes its exchange, so a retry counts as new again.
    scrolledTo.current = Math.min(scrolledTo.current, exchanges.length);
    const newest = exchanges[exchanges.length - 1];
    if (!newest?.reply || scrolledTo.current >= exchanges.length) return;
    scrolledTo.current = exchanges.length;
    const reply = newestReply.current;
    const pane = reply && scrollingPane(reply);
    if (!reply || !pane) return;
    // Scroll the pane itself rather than using scrollIntoView, which also scrolls the
    // whole page and pushes the app header off the top of a phone screen.
    const top = pane.scrollTop + reply.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    pane.scrollTo?.({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [exchanges]);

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
          <button type="button" class={shown >= level ? 'blue is-used' : 'blue'} disabled={busy || level > shown + 1}
                  onClick={() => void ask(level, null)}>{label}</button>
        ))}
      </div>
      <p class="muted hint-note">Each level unlocks the next. Using Outline means the attempt is suggested as Failed.</p>

      <ol class="exchanges" aria-live="polite">
        {exchanges.map((x, i) => (
          <li class="exchange">
            <p class="asked-label">You asked</p>
            <p class="asked">{x.asked}</p>
            <div class="reply" ref={i === exchanges.length - 1 ? newestReply : undefined}>{x.reply ? <Markdown text={x.reply} /> : <p class="muted">Thinking…</p>}</div>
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
