// The code editor (CodeMirror 6), chosen because it handles phone touch and
// on-screen keyboards well. Parents can insert text or indent through `handle`.

import { useEffect, useRef } from 'preact/hooks';
import { EditorView, basicSetup } from 'codemirror';
import { indentLess, indentMore, indentWithTab } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { python } from '@codemirror/lang-python';
import { keymap } from '@codemirror/view';

export interface EditorHandle {
  insert(text: string): void;
  indent(): void;
  dedent(): void;
}

interface Props {
  value: string;
  onChange: (code: string) => void;
  handle?: { current: EditorHandle | null };
}

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: 'var(--code-size)', backgroundColor: 'var(--surface)', color: 'var(--ink)' },
  '.cm-scroller': { fontFamily: 'var(--font-code)', lineHeight: '1.6' },
  '.cm-gutters': { backgroundColor: 'var(--surface)', color: 'var(--muted)', border: 'none' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'var(--accent-wash)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor': { borderLeftColor: 'var(--ink)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'var(--selection) !important' },
});

export function Editor({ value, onChange, handle }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const latestChange = useRef(onChange);
  latestChange.current = onChange;

  useEffect(() => {
    const editor = new EditorView({
      doc: value,
      parent: host.current!,
      extensions: [
        basicSetup,
        python(),
        indentUnit.of('    '),
        keymap.of([indentWithTab]),
        theme,
        EditorView.contentAttributes.of({ 'aria-label': 'Code', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) latestChange.current(u.state.doc.toString());
        }),
      ],
    });
    view.current = editor;
    if (handle) {
      handle.current = {
        insert: (text) => { editor.dispatch(editor.state.replaceSelection(text)); editor.focus(); },
        indent: () => { indentMore(editor); editor.focus(); },
        dedent: () => { indentLess(editor); editor.focus(); },
      };
    }
    return () => editor.destroy();
  }, []);

  // Replace the text when the parent loads different code (e.g. a saved draft).
  useEffect(() => {
    const editor = view.current;
    if (editor && editor.state.doc.toString() !== value) {
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } });
    }
  }, [value]);

  return <div class="editor" ref={host} />;
}
