// How code looks in the editor: a small, calm set of syntax colours that stay
// readable in both light and dark mode, long lines that wrap, and a faint
// current-line band that only shows while you're typing.

import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import { tags } from '@lezer/highlight';

export type CodeToken = 'keyword' | 'name' | 'literal' | 'comment';

// The real colours live in tokens.css as --code-keyword, --code-name,
// --code-literal and --code-comment, so they switch with the theme. These are the
// same values, kept here so a test can check their contrast. Keep the two in sync.
export const CODE_COLORS: { light: Record<CodeToken, string>; dark: Record<CodeToken, string> } = {
  light: { keyword: '#8331c4', name: '#0a6a9c', literal: '#a0520a', comment: '#6b7780' },
  dark: { keyword: '#d6a8ff', name: '#7fd3ff', literal: '#ffc56b', comment: '#93a6b0' },
};

// Only four kinds of thing get a colour; everything else stays in the normal ink.
const codeStyle = HighlightStyle.define([
  {
    tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword, tags.operatorKeyword, tags.moduleKeyword],
    color: 'var(--code-keyword)',
    fontWeight: '600',
  },
  {
    tag: [tags.definition(tags.variableName), tags.function(tags.definition(tags.variableName)), tags.definition(tags.className)],
    color: 'var(--code-name)',
  },
  { tag: [tags.string, tags.number, tags.bool, tags.null], color: 'var(--code-literal)' },
  { tag: tags.comment, color: 'var(--code-comment)', fontStyle: 'italic' },
]);

const look = EditorView.theme({
  '&': { height: '100%', fontSize: 'var(--code-size)', backgroundColor: 'var(--surface)', color: 'var(--ink)' },
  '.cm-scroller': { fontFamily: 'var(--font-code)', lineHeight: '1.6' },
  '.cm-gutters': { backgroundColor: 'var(--surface)', color: 'var(--muted)', border: 'none' },
  // A wrapped line's continuation sits two characters in, so it reads as part of
  // the line above rather than a new line.
  '.cm-line': { paddingLeft: '2ch', textIndent: '-2ch' },
  // The current-line band is hidden unless the editor has focus, so a page you're
  // only reading isn't striped.
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'transparent' },
  '&.cm-focused .cm-activeLine, &.cm-focused .cm-activeLineGutter': { backgroundColor: 'var(--code-line)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor': { borderLeftColor: 'var(--ink)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'var(--selection) !important' },
});

/** The editor's colours and layout. Put it before any fallback highlighter. */
export function editorTheme(): Extension[] {
  return [syntaxHighlighting(codeStyle), EditorView.lineWrapping, look];
}
