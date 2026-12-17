import { render } from '@testing-library/preact';
import { EditorView } from '@codemirror/view';
import { undoDepth } from '@codemirror/commands';
import { Editor, type EditorHandle } from './Editor';

// jsdom has no layout, and CodeMirror measures text ranges when the cursor moves;
// empty measurements are enough for these tests.
beforeAll(() => {
  const empty = { length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] } as unknown as DOMRectList;
  Range.prototype.getClientRects = () => empty;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

const code = 'a = 1\nb = 2\nc = 3';

function lines(container: Element): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('.cm-line')];
}

function viewOf(container: Element): EditorView {
  return EditorView.findFromDOM(container.querySelector<HTMLElement>('.cm-editor')!)!;
}

test('marks the running line, and only that line', () => {
  const { container } = render(<Editor value={code} onChange={() => {}} highlightLine={2} />);
  expect(lines(container).map((l) => l.classList.contains('cm-vz-line'))).toEqual([false, true, false]);
});

test('typing clears the mark', () => {
  const handle: { current: EditorHandle | null } = { current: null };
  const { container } = render(<Editor value={code} onChange={() => {}} highlightLine={2} handle={handle} />);
  handle.current!.insert('x');
  expect(container.querySelector('.cm-vz-line')).toBeNull();
});

test('null clears the mark, and marking never moves the cursor or adds an undo step', () => {
  const { container, rerender } = render(<Editor value={code} onChange={() => {}} highlightLine={null} />);
  const view = viewOf(container);
  view.dispatch({ selection: { anchor: 3 } });
  rerender(<Editor value={code} onChange={() => {}} highlightLine={3} />);
  expect(lines(container)[2].classList.contains('cm-vz-line')).toBe(true);
  expect(view.state.selection.main.head).toBe(3);
  expect(undoDepth(view.state)).toBe(0);
  rerender(<Editor value={code} onChange={() => {}} highlightLine={null} />);
  expect(container.querySelector('.cm-vz-line')).toBeNull();
});

test('a line past the end marks nothing', () => {
  const { container } = render(<Editor value={code} onChange={() => {}} highlightLine={9} />);
  expect(container.querySelector('.cm-vz-line')).toBeNull();
});

test('has no fold gutter', () => {
  const { container } = render(<Editor value={code} onChange={() => {}} />);
  expect(container.querySelector('.cm-foldGutter')).toBeNull();
});

test('wraps lines', () => {
  const { container } = render(<Editor value={code} onChange={() => {}} />);
  expect(container.querySelector('.cm-content')!.classList.contains('cm-lineWrapping')).toBe(true);
});

test('a wrapped line hangs four columns deeper than its own indentation', () => {
  const { container } = render(<Editor value={'class A:\n    def f(self, val=0,\n\tx = 1'} onChange={() => {}} />);
  const [top, indented, tabbed] = lines(container);
  // No indent: the continuation sits 4 columns in.
  expect(top.getAttribute('style')).toContain('padding-left: 4ch; text-indent: -4ch');
  // Four spaces of indent: the continuation sits at column 8, past the code.
  expect(indented.getAttribute('style')).toContain('padding-left: 8ch; text-indent: -8ch');
  // A tab counts as four columns.
  expect(tabbed.getAttribute('style')).toContain('padding-left: 8ch');
});

test('the hang follows edits to a line\'s indentation', () => {
  const { container } = render(<Editor value={'x = 1'} onChange={() => {}} />);
  const view = viewOf(container);
  view.dispatch({ changes: { from: 0, insert: '        ' } });
  expect(lines(container)[0].getAttribute('style')).toContain('padding-left: 12ch');
});

test('the indent hang and the running-line mark live together', () => {
  const { container } = render(<Editor value={'a = 1\n    b = 2'} onChange={() => {}} highlightLine={2} />);
  const second = lines(container)[1];
  expect(second.classList.contains('cm-vz-line')).toBe(true);
  expect(second.getAttribute('style')).toContain('padding-left: 8ch');
});
