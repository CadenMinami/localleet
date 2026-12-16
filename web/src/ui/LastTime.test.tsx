import { render, screen } from '@testing-library/preact';
import { LastTime, lastReflection, latestReflected } from './LastTime';
import { kvMap, solve, imported } from '../test/factories';

const attempt = solve({ problemSlug: 'p1', localDay: '2026-12-14', rating: 'easy' });
const reflection = { tags: ['edge-case' as const, 'off-by-one' as const], missed: 'Forgot the empty string', keyIdea: 'Two pointers from both ends' };

test('shows the date and rating, what tripped you up, and what you missed', () => {
  render(<LastTime attempt={attempt} reflection={reflection} rating="easy" />);
  expect(screen.getByText('📝 Last time (Dec 14 · Easy)')).toBeTruthy();
  expect(screen.getByText('Edge case, Off-by-one')).toBeTruthy();
  expect(screen.getByText('Forgot the empty string')).toBeTruthy();
});

test('the key idea sits inside a closed details, behind a tap', () => {
  const { container } = render(<LastTime attempt={attempt} reflection={reflection} rating="easy" />);
  const details = container.querySelector('details')!;
  expect(details.open).toBe(false);
  expect(details.querySelector('summary')!.textContent).toBe('Key idea (tap to show)');
  expect(details.textContent).toContain('Two pointers from both ends');
});

test('an empty reflection shows nothing', () => {
  const { container } = render(<LastTime attempt={attempt} reflection={{ tags: [], missed: '  ', keyIdea: '' }} rating="easy" />);
  expect(container.textContent).toBe('');
});

test('lastReflection picks the newest real attempt and its effective rating, skipping imports', () => {
  const older = solve({ problemSlug: 'p1', localDay: '2026-12-10', rating: 'failed' });
  const newer = solve({ problemSlug: 'p1', localDay: '2026-12-14', rating: 'shaky' });
  const imp = { ...imported('p1', '2026-12-20'), createdAt: '2026-12-30T00:00:00.000Z' };
  const other = solve({ problemSlug: 'p2', localDay: '2026-12-15' });
  const kv = kvMap({
    [`reflect:${older.id}`]: { tags: ['pattern'], missed: 'old', keyIdea: '' },
    [`reflect:${newer.id}`]: { tags: [], missed: 'new', keyIdea: '' },
    [`rating:${newer.id}`]: 'easy',
  });
  const found = lastReflection([older, imp, newer, other], 'p1', kv)!;
  expect(found.attempt.id).toBe(newer.id);
  expect(found.reflection.missed).toBe('new');
  expect(found.rating).toBe('easy');
});

test('a quick redo with no notes still shows the earlier note, with its own date and rating', () => {
  const older = solve({ problemSlug: 'p1', localDay: '2026-12-10', rating: 'failed' });
  const blank = solve({ problemSlug: 'p1', localDay: '2026-12-12', rating: 'easy' });
  const newest = solve({ problemSlug: 'p1', localDay: '2026-12-14', rating: 'easy' });
  const kv = kvMap({
    [`reflect:${older.id}`]: { tags: ['pattern'], missed: 'old', keyIdea: '' },
    [`reflect:${blank.id}`]: { tags: [], missed: '  ', keyIdea: '' },
    [`rating:${older.id}`]: 'shaky',
  });
  const found = lastReflection([older, blank, newest], 'p1', kv)!;
  expect(found.attempt.id).toBe(older.id);
  expect(found.reflection.missed).toBe('old');
  expect(found.rating).toBe('shaky');
});

test('latestReflected picks the newest attempt with a note and ignores imports', () => {
  const oldest = solve({ problemSlug: 'p1', localDay: '2026-12-08' });
  const middle = solve({ problemSlug: 'p1', localDay: '2026-12-10' });
  const newest = solve({ problemSlug: 'p1', localDay: '2026-12-14' });
  const imp = { ...imported('p1', '2026-12-20'), createdAt: '2026-12-30T00:00:00.000Z' };
  const kv = kvMap({
    [`reflect:${oldest.id}`]: { tags: ['pattern'], missed: 'oldest', keyIdea: '' },
    [`reflect:${middle.id}`]: { tags: [], missed: '', keyIdea: 'middle idea' },
    [`reflect:${imp.id}`]: { tags: [], missed: 'from an import', keyIdea: '' },
  });
  // Shuffled on purpose: the order in the list must not matter.
  const found = latestReflected([newest, oldest, imp, middle], 'p1', kv)!;
  expect(found.attempt.id).toBe(middle.id);
  expect(found.reflection.keyIdea).toBe('middle idea');
});

test('nothing to show when no real attempt has a note', () => {
  const a = solve({ problemSlug: 'p1', localDay: '2026-12-10' });
  const kv = kvMap({ [`reflect:${a.id}`]: { tags: [], missed: '', keyIdea: ' ' } });
  expect(lastReflection([a], 'p1', kv)).toBeNull();
  expect(lastReflection([], 'p1', kv)).toBeNull();
  expect(latestReflected([a], 'p1', null)).toBeNull();
});
