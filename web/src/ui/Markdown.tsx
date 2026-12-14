// Renders the small amount of formatting statements and hints use: paragraphs,
// bullet lists ("- " or "* "), numbered lists, `code`, and **bold**. Builds elements directly (no raw HTML),
// so nothing in a statement can inject markup.

import type { ComponentChildren } from 'preact';

function inline(text: string): ComponentChildren[] {
  const out: ComponentChildren[] = [];
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*/g;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[1] !== undefined ? <code>{m[1]}</code> : <strong>{m[2]}</strong>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const BULLET = /^\s*[-*] /;
const NUMBERED = /^\s*\d+[.)] /;

type Block = { kind: 'p' | 'ul' | 'ol'; lines: string[] };

/** Group lines into paragraphs and lists. A blank line or a change of kind starts a new block. */
function blocks(text: string): Block[] {
  const out: Block[] = [];
  for (const line of text.trim().split('\n')) {
    if (!line.trim()) { out.push({ kind: 'p', lines: [] }); continue; }
    const kind = BULLET.test(line) ? 'ul' : NUMBERED.test(line) ? 'ol' : 'p';
    const last = out[out.length - 1];
    if (last && last.kind === kind && last.lines.length) last.lines.push(line);
    else out.push({ kind, lines: [line] });
  }
  return out.filter((b) => b.lines.length);
}

export function Markdown({ text }: { text: string }) {
  return (
    <>
      {blocks(text).map((b) => {
        if (b.kind === 'ul') return <ul>{b.lines.map((l) => <li>{inline(l.replace(BULLET, ''))}</li>)}</ul>;
        if (b.kind === 'ol') return <ol>{b.lines.map((l) => <li>{inline(l.replace(NUMBERED, ''))}</li>)}</ol>;
        return <p>{inline(b.lines.join(' '))}</p>;
      })}
    </>
  );
}
