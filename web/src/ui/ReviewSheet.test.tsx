import { fireEvent, screen, waitFor, within } from '@testing-library/preact';
import { ReviewSheet } from './ReviewSheet';
import { imported, solve } from '../test/factories';
import { renderWith } from '../test/renderWith';
import { LocalStore } from '../store/db';

async function seeded(name: string) {
  const store = new LocalStore(name);
  await store.addAttempts([
    imported('p1', '2026-12-09'),
    solve({ problemSlug: 'p2', localDay: '2026-12-01', rating: 'shaky', maxHintLevel: 2 }),
    imported('q1', '2026-12-03'),
  ]);
  return store;
}

const rowNames = () => screen.getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[0].textContent);

test('one row per attempted problem with its schedule', async () => {
  renderWith(<ReviewSheet />, { store: await seeded('review-1') });
  await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(4));
  const p2 = screen.getAllByRole('row').find((r) => r.textContent?.includes('p2'))!;
  expect(within(p2).getByLabelText('Next due for p2')).toHaveProperty('value', '2026-12-04');
  expect(p2.textContent).toContain('Shaky');
  expect(p2.textContent).toContain('Approach');
});

test('sort by next due orders rows', async () => {
  renderWith(<ReviewSheet />, { store: await seeded('review-2') });
  await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(4));
  fireEvent.click(screen.getByRole('button', { name: /Next due/ }));
  expect(rowNames()).toEqual(['q1', 'p2', 'p1']);
  fireEvent.click(screen.getByRole('button', { name: /Next due/ }));
  expect(rowNames()).toEqual(['p1', 'p2', 'q1']);
});

test("editing a due date changes that row's next due and survives reload", async () => {
  const store = await seeded('review-3');
  renderWith(<ReviewSheet />, { store });
  const input = await screen.findByLabelText('Next due for p1');
  fireEvent.change(input, { target: { value: '2026-12-25' } });
  await waitFor(async () => expect(await store.getKv('due:p1')).toBe('2026-12-25'));
  renderWith(<ReviewSheet />, { store: new LocalStore('review-3') });
  await waitFor(() => expect(screen.getAllByLabelText('Next due for p1').some((el) => (el as HTMLInputElement).value === '2026-12-25')).toBe(true));
});

test('notes are saved per problem', async () => {
  const store = await seeded('review-4');
  renderWith(<ReviewSheet />, { store });
  const notes = await screen.findByLabelText('Notes for p2');
  fireEvent.input(notes, { target: { value: 'sort first' } });
  fireEvent.blur(notes);
  await waitFor(async () => expect(await store.getKv('notes:p2')).toBe('sort first'));
});

test('due-only filter hides rows not due yet', async () => {
  renderWith(<ReviewSheet />, { store: await seeded('review-5'), today: '2026-12-05' });
  await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(4));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Due only' }));
  expect(rowNames()).toEqual(['p2', 'q1']);
});
