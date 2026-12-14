// Renders the small amount of formatting problem statements use: paragraphs,
// "- " bullet lists, `code`, and **bold**. Builds elements directly (no raw HTML),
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

export function Markdown({ text }: { text: string }) {
  const blocks = text.trim().split(/\n\s*\n/);
  return (
    <>
      {blocks.map((block) => {
        const lines = block.split('\n');
        if (lines.every((l) => l.startsWith('- '))) {
          return <ul>{lines.map((l) => <li>{inline(l.slice(2))}</li>)}</ul>;
        }
        return <p>{inline(lines.join(' '))}</p>;
      })}
    </>
  );
}
