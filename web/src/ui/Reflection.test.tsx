import { fireEvent, screen, waitFor } from '@testing-library/preact';
import { Reflection } from './Reflection';
import { solve } from '../test/factories';
import { renderWith } from '../test/renderWith';
import { LocalStore } from '../store/db';

let n = 0;

/** A store holding the given attempts, with the last one being "this" attempt. */
async function seeded(...attempts: ReturnType<typeof solve>[]) {
  const store = new LocalStore(`reflect-${++n}`);
  await store.addAttempts(attempts);
  return store;
}

test('the effective rating is pre-selected, and re-choosing the original writes it back', async () => {
  const a = solve({ rating: 'easy', localDay: '2026-12-01' });
  const store = await seeded(a);
  renderWith(<Reflection attempt={a} ratingFixed={false} onContinue={() => {}} />, { store });
  const easy = await screen.findByRole('button', { name: /^Easy/ });
  expect(easy.getAttribute('aria-pressed')).toBe('true');
  // Nothing changed yet, so nothing is written.
  await new Promise((r) => setTimeout(r, 30));
  expect(await store.getKv(`rating:${a.id}`)).toBeUndefined();

  fireEvent.click(screen.getByRole('button', { name: /^Shaky/ }));
  await waitFor(async () => expect(await store.getKv(`rating:${a.id}`)).toBe('shaky'));
  fireEvent.click(easy);
  await waitFor(async () => expect(await store.getKv(`rating:${a.id}`)).toBe('easy'));
});

test('a saved rating override is what shows as selected', async () => {
  const a = solve({ rating: 'easy' });
  const store = await seeded(a);
  await store.putKv(`rating:${a.id}`, 'failed');
  renderWith(<Reflection attempt={a} ratingFixed={false} onContinue={() => {}} />, { store });
  await waitFor(() => expect(screen.getByRole('button', { name: /^Failed/ }).getAttribute('aria-pressed')).toBe('true'));
});

test('a reflection already written for this attempt is loaded back', async () => {
  const a = solve();
  const store = await seeded(a);
  await store.putKv(`reflect:${a.id}`, { tags: ['off-by-one'], missed: 'the end index', keyIdea: 'half-open ranges' });
  renderWith(<Reflection attempt={a} ratingFixed={false} onContinue={() => {}} />, { store });
  await waitFor(() => expect((screen.getByLabelText('What did you miss?') as HTMLTextAreaElement).value).toBe('the end index'));
  expect((screen.getByLabelText('Key idea to remember') as HTMLTextAreaElement).value).toBe('half-open ranges');
  expect(screen.getByRole('button', { name: 'Off-by-one' }).getAttribute('aria-pressed')).toBe('true');
});

test('older solves can be compared, and Continue is called', async () => {
  const old = solve({ localDay: '2026-11-20', code: 'OLD CODE' });
  const a = solve({ localDay: '2026-12-01', code: 'NEW CODE' });
  const store = await seeded(old, a);
  const onContinue = vi.fn();
  renderWith(<Reflection attempt={a} ratingFixed={false} onContinue={onContinue} />, { store });
  fireEvent.click(await screen.findByRole('button', { name: 'Compare with past solutions' }));
  expect(screen.getByText('OLD CODE')).toBeTruthy();
  expect(screen.queryByText('NEW CODE')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /continue/i }));
  expect(onContinue).toHaveBeenCalled();
});

test('with no older solves there is nothing to compare', async () => {
  const a = solve({ code: 'ONLY' });
  const store = await seeded(a);
  renderWith(<Reflection attempt={a} ratingFixed={false} onContinue={() => {}} />, { store });
  await screen.findByText(/Back on/);
  expect(screen.queryByRole('button', { name: 'Compare with past solutions' })).toBeNull();
});

test('the reflection uses the calm style', async () => {
  const a = solve({ code: 'ONLY' });
  const store = await seeded(a);
  renderWith(<Reflection attempt={a} ratingFixed={false} onContinue={() => {}} />, { store });
  const question = await screen.findByRole('heading', { name: 'How did it feel?' });
  expect(question.closest('.reflection')?.classList.contains('calm')).toBe(true);
});

function runNote(extra: Record<string, unknown>) {
  return { slug: 'p1', at: '2026-12-05T10:00:00.000Z', runKind: 'run', note: 'a note', tag: 'other', source: 'ai', code: '', failing: null, ...extra };
}

/** An older attempt on Dec 1 and this one on Dec 5, with notes before and after the older one. */
async function withNotes() {
  const previous = solve({ problemSlug: 'p1', localDay: '2026-12-01' });
  const a = solve({ problemSlug: 'p1', localDay: '2026-12-05', passed: false, rating: 'failed' });
  const store = await seeded(previous, a);
  await store.putKv('runnote:p1:old', runNote({ at: '2026-11-30T10:00:00.000Z', tag: 'too-slow', note: 'old slow note' }));
  await store.putKv('runnote:p1:n1', runNote({ at: '2026-12-05T10:00:00.000Z', tag: 'edge-case', note: 'Missed the empty list.' }));
  await store.putKv('runnote:p1:n2', runNote({ at: '2026-12-05T10:01:00.000Z', tag: 'other', note: 'Test 2 returned 3, expected 4.', source: 'auto' }));
  await store.putKv('runnote:p2:x', runNote({ slug: 'p2', at: '2026-12-05T10:00:00.000Z', tag: 'syntax', note: 'other problem' }));
  return { a, store };
}

test('reflection pre-ticks run-note tags but not other', async () => {
  const { a, store } = await withNotes();
  renderWith(<Reflection attempt={a} ratingFixed onContinue={() => {}} />, { store });
  const edge = screen.getByRole('button', { name: 'Edge case' });
  await waitFor(() => expect(edge.getAttribute('aria-pressed')).toBe('true'));
  // Notes from before the previous attempt, or from another problem, don't count.
  expect(screen.getByRole('button', { name: 'Too slow' }).getAttribute('aria-pressed')).toBe('false');
  expect(screen.getByRole('button', { name: 'Syntax / Python' }).getAttribute('aria-pressed')).toBe('false');
  const pressed = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true' && b.classList.contains('trip-tag'));
  expect(pressed.map((b) => b.textContent)).toEqual(['Edge case']);
  // Pre-ticking alone writes nothing; it is saved only with the Reflection.
  await new Promise((r) => setTimeout(r, 30));
  expect(await store.getKv(`reflect:${a.id}`)).toBeUndefined();
  // Unticking sticks, even when the store refreshes afterwards.
  fireEvent.click(edge);
  expect(edge.getAttribute('aria-pressed')).toBe('false');
  await store.putKv('runnote:p1:n3', runNote({ at: '2026-12-05T10:02:00.000Z', tag: 'edge-case' }));
  await new Promise((r) => setTimeout(r, 30));
  expect(edge.getAttribute('aria-pressed')).toBe('false');
});

test('a saved reflection is not changed by run notes', async () => {
  const { a, store } = await withNotes();
  await store.putKv(`reflect:${a.id}`, { tags: ['pattern'], missed: 'kept', keyIdea: '' });
  renderWith(<Reflection attempt={a} ratingFixed onContinue={() => {}} />, { store });
  await waitFor(() => expect((screen.getByLabelText('What did you miss?') as HTMLTextAreaElement).value).toBe('kept'));
  expect(screen.getByRole('button', { name: 'Edge case' }).getAttribute('aria-pressed')).toBe('false');
  expect(await store.getKv(`reflect:${a.id}`)).toEqual({ tags: ['pattern'], missed: 'kept', keyIdea: '' });
});

test('reflection shows how many runs failed this time', async () => {
  const { a, store } = await withNotes();
  renderWith(<Reflection attempt={a} ratingFixed onContinue={() => {}} />, { store });
  expect(await screen.findByText('2 runs failed this time')).toBeTruthy();
  expect(screen.getByText('Missed the empty list.')).toBeTruthy();
  expect(screen.getByText('Test 2 returned 3, expected 4.')).toBeTruthy();
  expect(screen.queryByText('old slow note')).toBeNull();
  expect(screen.getByText('from the error')).toBeTruthy();
});

test('with no failed runs, the reflection says nothing about them', async () => {
  const a = solve();
  const store = await seeded(a);
  renderWith(<Reflection attempt={a} ratingFixed={false} onContinue={() => {}} />, { store });
  await screen.findByText(/Back on/);
  expect(screen.queryByText(/failed this time/)).toBeNull();
});

const tripTag = (name: string) => screen.getByRole('button', { name });

test('Continue saves the pre-ticked tags as if they had been ticked by hand', async () => {
  const { a, store } = await withNotes();
  const onContinue = vi.fn();
  renderWith(<Reflection attempt={a} ratingFixed onContinue={onContinue} />, { store });
  await waitFor(() => expect(tripTag('Edge case').getAttribute('aria-pressed')).toBe('true'));
  fireEvent.click(screen.getByRole('button', { name: /continue/i }));
  expect(onContinue).toHaveBeenCalled();
  await waitFor(async () => expect(await store.getKv(`reflect:${a.id}`)).toEqual({ tags: ['edge-case'], missed: '', keyIdea: '' }));
});

test('leaving the screen saves the pre-ticked tags too', async () => {
  const { a, store } = await withNotes();
  const { unmount } = renderWith(<Reflection attempt={a} ratingFixed onContinue={() => {}} />, { store });
  await waitFor(() => expect(tripTag('Edge case').getAttribute('aria-pressed')).toBe('true'));
  unmount();
  await waitFor(async () => expect(await store.getKv(`reflect:${a.id}`)).toEqual({ tags: ['edge-case'], missed: '', keyIdea: '' }));
});

test('an untick before Continue is what gets saved', async () => {
  const { a, store } = await withNotes();
  renderWith(<Reflection attempt={a} ratingFixed onContinue={() => {}} />, { store });
  await waitFor(() => expect(tripTag('Edge case').getAttribute('aria-pressed')).toBe('true'));
  fireEvent.click(tripTag('Edge case'));
  fireEvent.click(screen.getByRole('button', { name: /continue/i }));
  await waitFor(async () => expect(await store.getKv(`reflect:${a.id}`)).toEqual({ tags: [], missed: '', keyIdea: '' }));
});

test('Continue never overwrites a reflection that was already saved', async () => {
  const { a, store } = await withNotes();
  const saved = { tags: ['pattern'], missed: 'kept', keyIdea: '' };
  await store.putKv(`reflect:${a.id}`, saved);
  const { unmount } = renderWith(<Reflection attempt={a} ratingFixed onContinue={() => {}} />, { store });
  await waitFor(() => expect((screen.getByLabelText('What did you miss?') as HTMLTextAreaElement).value).toBe('kept'));
  fireEvent.click(screen.getByRole('button', { name: /continue/i }));
  unmount();
  await new Promise((r) => setTimeout(r, 30));
  expect(await store.getKv(`reflect:${a.id}`)).toEqual(saved);
});

test('tags from run notes that arrive or change later are ticked too, until he edits', async () => {
  const { a, store } = await withNotes();
  renderWith(<Reflection attempt={a} ratingFixed onContinue={() => {}} />, { store });
  await waitFor(() => expect(tripTag('Edge case').getAttribute('aria-pressed')).toBe('true'));
  // The model's note replaces the plain 'other' note for the newest run.
  await store.putKv('runnote:p1:n2', runNote({ at: '2026-12-05T10:01:00.000Z', tag: 'pattern', note: 'Wrong idea.' }));
  await waitFor(() => expect(tripTag("Didn't see the pattern").getAttribute('aria-pressed')).toBe('true'));
  expect(tripTag('Edge case').getAttribute('aria-pressed')).toBe('true');
  // Once he changes a tick himself, new notes stop adding tags.
  fireEvent.click(tripTag('Edge case'));
  await store.putKv('runnote:p1:n3', runNote({ at: '2026-12-05T10:02:00.000Z', tag: 'too-slow' }));
  await new Promise((r) => setTimeout(r, 30));
  expect(tripTag('Too slow').getAttribute('aria-pressed')).toBe('false');
});
