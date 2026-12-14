// Keys that are awkward to reach on a phone keyboard, shown just above it.
// Pressing one keeps the keyboard open (the editor keeps focus).

import type { EditorHandle } from './Editor';

const SYMBOLS = [':', '(', ')', '[', ']', '=', '_', '"'];

export function KeyRow({ editor }: { editor: { current: EditorHandle | null } }) {
  const press = (action: () => void) => (e: PointerEvent) => {
    e.preventDefault(); // stops the button stealing focus from the editor
    action();
  };
  return (
    <div class="key-row" role="toolbar" aria-label="Coding keys">
      <button type="button" aria-label="Indent" onPointerDown={press(() => editor.current?.indent())}>⇥</button>
      <button type="button" aria-label="Dedent" onPointerDown={press(() => editor.current?.dedent())}>⇤</button>
      {SYMBOLS.map((s) => (
        <button type="button" onPointerDown={press(() => editor.current?.insert(s))}>{s}</button>
      ))}
    </div>
  );
}
