// The code editor (CodeMirror 6), chosen because it handles phone touch and
// on-screen keyboards well. Parents can insert text or indent through `handle`,
// and mark the line the Visualize animation is on with `highlightLine`.

import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentLess, indentMore, indentWithTab } from '@codemirror/commands';
import {
  bracketMatching,
  defaultHighlightStyle,
  foldKeymap,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import { python } from '@codemirror/lang-python';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
  type DecorationSet,
} from '@codemirror/view';
import { editorTheme } from './editorTheme';

export interface EditorHandle {
  insert(text: string): void;
  indent(): void;
  dedent(): void;
}

interface Props {
  value: string;
  onChange: (code: string) => void;
  handle?: { current: EditorHandle | null };
  /** The line (counting from 1) the Visualize animation is on, or null for none. */
  highlightLine?: number | null;
}

// The running-line mark lives in the editor's own state rather than in the DOM, so
// CodeMirror redraws it correctly as you scroll. Setting it is a change of state
// only: the text, the cursor and the undo history are left alone.
const setRunningLine = StateEffect.define<number | null>();
const runningLineMark = Decoration.line({ class: 'cm-vz-line' });

function markFor(state: EditorState, line: number | null): DecorationSet {
  if (line === null || line < 1 || line > state.doc.lines) return Decoration.none;
  return Decoration.set([runningLineMark.range(state.doc.line(line).from)]);
}

const runningLine = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(marks, tr) {
    for (const effect of tr.effects) if (effect.is(setRunningLine)) return markFor(tr.state, effect.value);
    // Once the text changes the old line number may point somewhere else, so drop it.
    return tr.docChanged ? Decoration.none : marks;
  },
  provide: (field) => EditorView.decorations.from(field),
});

// CodeMirror's usual setup, written out so the fold arrows can be left off (they
// crowd the line numbers on a phone and these solutions are short anyway).
const setup: Extension[] = [
  lineNumbers(),
  highlightActiveLineGutter(),
  highlightSpecialChars(),
  history(),
  drawSelection(),
  dropCursor(),
  EditorState.allowMultipleSelections.of(true),
  indentOnInput(),
  ...editorTheme(),
  syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
  bracketMatching(),
  closeBrackets(),
  autocompletion(),
  rectangularSelection(),
  crosshairCursor(),
  highlightActiveLine(),
  highlightSelectionMatches(),
  keymap.of([
    ...closeBracketsKeymap,
    ...defaultKeymap,
    ...searchKeymap,
    ...historyKeymap,
    ...foldKeymap,
    ...completionKeymap,
  ]),
];

export function Editor({ value, onChange, handle, highlightLine = null }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const latestChange = useRef(onChange);
  latestChange.current = onChange;

  // A layout effect, so the editor is torn down the moment this unmounts (plain
  // effect cleanups wait until after the next paint).
  useLayoutEffect(() => {
    const editor = new EditorView({
      doc: value,
      parent: host.current!,
      extensions: [
        setup,
        python(),
        indentUnit.of('    '),
        keymap.of([indentWithTab]),
        runningLine,
        EditorView.contentAttributes.of({ 'aria-label': 'Code', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) latestChange.current(u.state.doc.toString());
        }),
      ],
    });
    view.current = editor;
    if (highlightLine !== null) editor.dispatch({ effects: setRunningLine.of(highlightLine) });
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

  // Move the running-line mark. No scrolling, so the view never jumps while you type.
  useEffect(() => {
    view.current?.dispatch({ effects: setRunningLine.of(highlightLine) });
  }, [highlightLine]);

  return <div class="editor" ref={host} />;
}
