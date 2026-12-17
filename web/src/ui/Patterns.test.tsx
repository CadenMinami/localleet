import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { Patterns } from './Patterns';
import { LastTime } from './LastTime';
import { ReviewSheet } from './ReviewSheet';
import { solve } from '../test/factories';
import { renderWith } from '../test/renderWith';
import { LocalStore } from '../store/db';
import type { RunNote } from '../domain/types';

function note(extra: Partial<RunNote>): RunNote {
  return {
    slug: 'p1', at: '2026-12-10T12:00:00.000Z', runKind: 'run', note: 'a note', tag: 'other',
    source: 'ai', code: '', failing: null, ...extra,
  };
}

const titles: Record<string, string> = { p1: 'Two Sum', p2: 'Valid Anagram' };
const titleOf = (slug: string) => titles[slug] ?? slug;

const chipNames = () => screen.getAllByRole('button').map((b) => b.textContent);

test('patterns counts tags across problems', () => {
  render(<Patterns titleOf={titleOf} notes={[
    note({ slug: 'p1', tag: 'off-by-one', at: '2026-12-10T12:00:03.000Z' }),
    note({ slug: 'p2', tag: 'off-by-one', at: '2026-12-10T12:00:02.000Z' }),
    note({ slug: 'p2', tag: 'other', at: '2026-12-10T12:00:01.000Z' }),
    note({ slug: 'p1', tag: 'off-by-one', at: '2026-12-10T12:00:00.000Z' }),
    note({ slug: 'p1', tag: 'edge-case', at: '2026-12-09T12:00:00.000Z' }),
    note({ slug: 'p2', tag: 'edge-case', at: '2026-12-08T12:00:00.000Z' }),
  ]} />);
  // Ordered by count, most first; tags with no notes don't get a chip.
  expect(chipNames()).toEqual(['Off-by-one · 3', 'Edge case · 2', 'Other · 1']);
  for (const chip of screen.getAllByRole('button')) expect(chip.getAttribute('aria-expanded')).toBe('false');
});

test('tapping a chip lists its notes newest first', () => {
  render(<Patterns titleOf={titleOf} notes={[
    note({ slug: 'p2', tag: 'edge-case', note: 'newest', at: '2026-12-12T12:00:00.000Z' }),
    note({ slug: 'p1', tag: 'edge-case', note: 'oldest', at: '2026-12-01T12:00:00.000Z' }),
    note({ slug: 'p1', tag: 'too-slow', note: 'slow one', at: '2026-12-05T12:00:00.000Z' }),
  ]} />);
  expect(screen.queryByText('newest')).toBeNull();
  const chip = screen.getByRole('button', { name: 'Edge case · 2' });
  fireEvent.click(chip);
  expect(chip.getAttribute('aria-expanded')).toBe('true');
  const items = screen.getAllByRole('listitem');
  expect(items).toHaveLength(2);
  expect(items[0].textContent).toContain('Valid Anagram');
  expect(items[0].textContent).toContain('newest');
  expect(items[1].textContent).toContain('Two Sum');
  expect(items[1].textContent).toContain('oldest');
  expect(screen.queryByText('slow one')).toBeNull();
  // Tapping again folds it back up.
  fireEvent.click(chip);
  expect(chip.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByText('newest')).toBeNull();
});

test('with no run notes the patterns row says so', () => {
  render(<Patterns titleOf={titleOf} notes={[]} />);
  expect(screen.queryAllByRole('button')).toHaveLength(0);
  expect(screen.getByText(/no failed runs yet/i)).toBeTruthy();
});

test('auto notes are labelled from the error', async () => {
  const auto = note({ tag: 'off-by-one', note: 'IndexError: an index went past the end.', source: 'auto' });
  const ai = note({ tag: 'edge-case', note: 'Forgot the empty list.', source: 'ai', at: '2026-12-09T12:00:00.000Z' });

  // In the patterns list.
  const { unmount } = render(<Patterns titleOf={titleOf} notes={[auto, ai]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Off-by-one · 1' }));
  expect(screen.getAllByText('from the error')).toHaveLength(1);
  // The model's note has no label.
  fireEvent.click(screen.getByRole('button', { name: 'Edge case · 1' }));
  expect(screen.getByText('Forgot the empty list.')).toBeTruthy();
  expect(screen.queryByText('from the error')).toBeNull();
  unmount();

  // Under "Last time".
  const attempt = solve({ problemSlug: 'p1', localDay: '2026-12-14' });
  const lastTime = render(<LastTime attempt={attempt} reflection={null} rating="easy" notes={[auto, ai]} />);
  expect(within(lastTime.container as HTMLElement).getAllByText('from the error')).toHaveLength(1);
  lastTime.unmount();

  // On the review sheet, the latest note shows in both the table and the cards.
  const store = new LocalStore('patterns-auto');
  await store.addAttempts([solve({ problemSlug: 'p1', localDay: '2026-12-01' })]);
  await store.putKv('runnote:p1:x', { ...auto, at: '2026-12-02T12:00:00.000Z' });
  renderWith(<ReviewSheet />, { store });
  await waitFor(() => expect(document.querySelector('.review-table')?.textContent).toContain('from the error'));
  expect(document.querySelector('.review-cards')?.textContent).toContain('from the error');
});
