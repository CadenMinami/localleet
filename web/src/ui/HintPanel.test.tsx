import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { vi } from 'vitest';
import { HintPanel } from './HintPanel';
import type { HintRequest } from '../hints/hintClient';
import type { HintLevel, Problem } from '../domain/types';

const problem = { slug: 'two-sum', title: 'Two Sum', statement: 'Find two.' } as Problem;

function fakeStream(replies: string[][], log: HintRequest[] = []) {
  let call = 0;
  return async (req: HintRequest, onChunk: (s: string) => void) => {
    log.push(req);
    for (const c of replies[call++] ?? ['ok']) onChunk(c);
    return 'done' as const;
  };
}

test('chunks appear in order', async () => {
  render(<HintPanel problem={problem} code="" failingTest={null} onLevelShown={() => {}} stream={fakeStream([['Look ', 'at ', 'pairs.']])} />);
  fireEvent.click(screen.getByRole('button', { name: 'Nudge' }));
  expect(await screen.findByText('Look at pairs.')).toBeTruthy();
});

test('Approach and Outline unlock in order, and the highest level shown is reported', async () => {
  const levels: HintLevel[] = [];
  render(<HintPanel problem={problem} code="x" failingTest="Input: [3,3]" onLevelShown={(l) => levels.push(l)} stream={fakeStream([['a'], ['b'], ['c']])} />);
  const outline = screen.getByRole('button', { name: 'Outline' }) as HTMLButtonElement;
  const approach = screen.getByRole('button', { name: 'Approach' }) as HTMLButtonElement;
  expect(approach.disabled).toBe(true);
  expect(outline.disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Nudge' }));
  await waitFor(() => expect(approach.disabled).toBe(false));
  expect(outline.disabled).toBe(true);
  fireEvent.click(approach);
  await waitFor(() => expect(outline.disabled).toBe(false));
  fireEvent.click(outline);
  await waitFor(() => expect(levels).toEqual([1, 2, 3]));
});

test('the request carries the current code, the failing test and earlier replies', async () => {
  const log: HintRequest[] = [];
  render(<HintPanel problem={problem} code="my code" failingTest="Input: [3,3]" onLevelShown={() => {}} stream={fakeStream([['first reply'], ['second']], log)} />);
  fireEvent.click(screen.getByRole('button', { name: 'Nudge' }));
  await screen.findByText('first reply');
  fireEvent.input(screen.getByLabelText('Ask about your code'), { target: { value: 'why does it fail?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
  await screen.findByText('second');
  expect(log[0]).toMatchObject({ code: 'my code', failingTest: 'Input: [3,3]', level: 1, question: null });
  expect(log[1]).toMatchObject({ level: null, question: 'why does it fail?' });
  expect(log[1].history.map((m) => m.content)).toContain('first reply');
});

test('unreachable shows a plain message with retry', async () => {
  const offline = async () => 'unreachable' as const;
  render(<HintPanel problem={problem} code="" failingTest={null} onLevelShown={() => {}} stream={offline} />);
  fireEvent.click(screen.getByRole('button', { name: 'Nudge' }));
  expect(await screen.findByText('Hints need your Mac. Everything else still works.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});

test('HintPanel labels each question', async () => {
  render(<HintPanel problem={problem} code="" failingTest={null} onLevelShown={() => {}} stream={fakeStream([['hi']])} />);
  fireEvent.click(screen.getByRole('button', { name: 'Nudge' }));
  await screen.findByText('hi');
  expect(screen.getByText('You asked')).toBeTruthy();
  expect(screen.getByText('A nudge, please.')).toBeTruthy();
});

// The panel sits inside the hints pane, which is the thing that scrolls. Give the
// pane a fake scrollTo so the tests can see where it was asked to go.
function renderInPane(stream: ReturnType<typeof fakeStream>) {
  const pane = document.createElement('section');
  pane.className = 'pane pane-hints is-active';
  document.body.appendChild(pane);
  const paneScroll = vi.fn();
  pane.scrollTo = paneScroll as unknown as typeof pane.scrollTo;
  render(<HintPanel problem={problem} code="" failingTest={null} onLevelShown={() => {}} stream={stream} />, { container: pane });
  return paneScroll;
}

test('HintPanel scrolls only its pane to the newest reply, never the page', async () => {
  const intoView = vi.fn();
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = intoView;
  const pageScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  try {
    const paneScroll = renderInPane(fakeStream([['one ', 'two ', 'three'], ['next']]));
    fireEvent.click(screen.getByRole('button', { name: 'Nudge' }));
    await screen.findByText('one two three');
    // Once per reply, not once per streamed chunk.
    expect(paneScroll).toHaveBeenCalledTimes(1);
    expect(paneScroll).toHaveBeenCalledWith(expect.objectContaining({ top: expect.any(Number) }));
    fireEvent.click(screen.getByRole('button', { name: 'Approach' }));
    await screen.findByText('next');
    expect(paneScroll).toHaveBeenCalledTimes(2);
    // scrollIntoView would also move the document, pushing the header off screen.
    expect(intoView).not.toHaveBeenCalled();
    expect(pageScroll).not.toHaveBeenCalled();
  } finally {
    Element.prototype.scrollIntoView = original;
    pageScroll.mockRestore();
  }
});

test('the scroll is instant when reduced motion is asked for', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion: reduce'), media: query,
    addEventListener: () => {}, removeEventListener: () => {},
  }));
  try {
    const paneScroll = renderInPane(fakeStream([['quiet']]));
    fireEvent.click(screen.getByRole('button', { name: 'Nudge' }));
    await screen.findByText('quiet');
    expect(paneScroll).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }));
  } finally {
    vi.unstubAllGlobals();
  }
});
