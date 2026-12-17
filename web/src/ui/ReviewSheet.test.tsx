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

// The sheet renders both a table (wide screens) and cards (phones); CSS hides one.
// jsdom ignores media queries, so tests look inside one or the other explicitly.
const table = () => within(document.querySelector<HTMLElement>('.review-table')!);
const cards = () => within(document.querySelector<HTMLElement>('.review-cards')!);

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
  await screen.findByRole('table');
  const input = table().getByLabelText('Next due for p1');
  fireEvent.change(input, { target: { value: '2026-12-25' } });
  await waitFor(async () => expect(await store.getKv('due:p1')).toBe('2026-12-25'));
  renderWith(<ReviewSheet />, { store: new LocalStore('review-3') });
  await waitFor(() => expect(screen.getAllByLabelText('Next due for p1').some((el) => (el as HTMLInputElement).value === '2026-12-25')).toBe(true));
});

test('notes are saved per problem', async () => {
  const store = await seeded('review-4');
  renderWith(<ReviewSheet />, { store });
  await screen.findByRole('table');
  const notes = table().getByLabelText('Notes for p2');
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

test("the latest real attempt's reflection fills Tripped on and Missed", async () => {
  const store = await seeded('review-6');
  const older = solve({ problemSlug: 'p2', localDay: '2026-11-20', rating: 'failed' });
  await store.addAttempt(older);
  await store.putKv(`reflect:${older.id}`, { tags: ['pattern'], missed: 'old note', keyIdea: '' });
  // The p2 attempt from seeded() is the newest one; find it to reflect on it.
  const newest = (await store.allAttempts()).find((a) => a.problemSlug === 'p2' && a.localDay === '2026-12-01')!;
  await store.putKv(`reflect:${newest.id}`, { tags: ['edge-case'], missed: 'empty input', keyIdea: 'x' });
  renderWith(<ReviewSheet />, { store });
  await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(4));
  const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
  expect(headers.indexOf('Tripped on')).toBe(headers.indexOf('Notes') - 2);
  expect(headers.indexOf('Missed')).toBe(headers.indexOf('Notes') - 1);
  const p2 = screen.getAllByRole('row').find((r) => r.textContent?.includes('p2'))!;
  const cells = within(p2).getAllByRole('cell');
  expect(cells[headers.indexOf('Tripped on')].textContent).toBe('Edge case');
  expect(cells[headers.indexOf('Missed')].textContent).toBe('empty input');
});

test('a newer attempt with no note keeps the earlier note in Tripped on and Missed', async () => {
  const store = await seeded('review-7');
  const older = solve({ problemSlug: 'p2', localDay: '2026-11-20', rating: 'failed' });
  await store.addAttempt(older);
  await store.putKv(`reflect:${older.id}`, { tags: ['pattern'], missed: 'old note', keyIdea: '' });
  // The newest p2 attempt (from seeded) has an empty reflection, so it doesn't count.
  const newest = (await store.allAttempts()).find((a) => a.problemSlug === 'p2' && a.localDay === '2026-12-01')!;
  await store.putKv(`reflect:${newest.id}`, { tags: [], missed: '', keyIdea: '' });
  renderWith(<ReviewSheet />, { store });
  await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(4));
  const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
  const p2 = screen.getAllByRole('row').find((r) => r.textContent?.includes('p2'))!;
  const cells = within(p2).getAllByRole('cell');
  expect(cells[headers.indexOf('Tripped on')].textContent).toBe("Didn't see the pattern");
  expect(cells[headers.indexOf('Missed')].textContent).toBe('old note');
});

test('the review sheet uses the calm style', async () => {
  renderWith(<ReviewSheet />, { store: await seeded('review-calm') });
  const title = await screen.findByRole('heading', { name: 'Review sheet' });
  expect(title.closest('.screen')?.classList.contains('calm')).toBe(true);
});

test('cards show due date and notes for each problem', async () => {
  renderWith(<ReviewSheet />, { store: await seeded('review-cards-1') });
  await waitFor(() => expect(document.querySelectorAll('.review-cards li')).toHaveLength(3));
  for (const slug of ['p1', 'p2', 'q1']) {
    const card = [...document.querySelectorAll<HTMLElement>('.review-cards li')].find((li) => li.textContent?.includes(slug))!;
    expect(within(card).getByRole('link', { name: slug })).toBeTruthy();
    expect(within(card).getByLabelText(`Next due for ${slug}`)).toBeTruthy();
    expect(within(card).getByLabelText(`Notes for ${slug}`)).toBeTruthy();
  }
  const p2 = cards().getByLabelText('Next due for p2');
  expect(p2).toHaveProperty('value', '2026-12-04');
});

test('editing a note in a card saves through the store', async () => {
  const store = await seeded('review-cards-2');
  renderWith(<ReviewSheet />, { store });
  await waitFor(() => expect(document.querySelector('.review-cards')).not.toBeNull());
  const notes = cards().getByLabelText('Notes for p2');
  fireEvent.input(notes, { target: { value: 'two pointers' } });
  fireEvent.blur(notes);
  await waitFor(async () => expect(await store.getKv('notes:p2')).toBe('two pointers'));
});

test('editing due date in a card saves', async () => {
  const store = await seeded('review-cards-3');
  renderWith(<ReviewSheet />, { store });
  await waitFor(() => expect(document.querySelector('.review-cards')).not.toBeNull());
  fireEvent.change(cards().getByLabelText('Next due for p1'), { target: { value: '2026-12-25' } });
  await waitFor(async () => expect(await store.getKv('due:p1')).toBe('2026-12-25'));
});

test('a card shows tripped-on tags as chips, and quiet placeholders when empty', async () => {
  const store = await seeded('review-cards-4');
  const newest = (await store.allAttempts()).find((a) => a.problemSlug === 'p2')!;
  await store.putKv(`reflect:${newest.id}`, { tags: ['edge-case', 'pattern'], missed: '', keyIdea: '' });
  renderWith(<ReviewSheet />, { store });
  await waitFor(() => expect(document.querySelectorAll('.review-cards li')).toHaveLength(3));
  const card = (slug: string) => [...document.querySelectorAll<HTMLElement>('.review-cards li')].find((li) => li.textContent?.includes(slug))!;
  const chips = [...card('p2').querySelectorAll('.tag-chip')].map((c) => c.textContent);
  expect(chips).toEqual(["Didn't see the pattern", 'Edge case']);
  expect(card('p1').textContent).toContain('Nothing noted');
});

test('the notes show how many run notes a problem has and the latest one', async () => {
  const store = await seeded('review-runnotes');
  const runNote = (at: string, note: string) => ({ slug: 'p2', at, runKind: 'run', note, tag: 'edge-case', source: 'ai', code: '', failing: null });
  await store.putKv('runnote:p2:a', runNote('2026-12-01T10:00:00.000Z', 'older note'));
  await store.putKv('runnote:p2:b', runNote('2026-12-01T11:00:00.000Z', 'Forgot the empty list.'));
  renderWith(<ReviewSheet />, { store });
  await waitFor(() => expect(table().getByText('Forgot the empty list.')).toBeTruthy());
  expect(cards().getByText('Forgot the empty list.')).toBeTruthy();
  expect(table().getAllByText('2 run notes')).toHaveLength(1);
  expect(cards().getAllByText('2 run notes')).toHaveLength(1);
  expect(table().queryByText('older note')).toBeNull();
  // The patterns row sits above the table and the cards.
  const patterns = screen.getByRole('button', { name: 'Edge case · 2' });
  expect(patterns.compareDocumentPosition(document.querySelector('.review-table')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('a note saved from the table shows in the card copy, so the card cannot save stale text over it', async () => {
  const store = await seeded('review-notes-sync');
  renderWith(<ReviewSheet />, { store });
  await screen.findByRole('table');
  const inTable = table().getByLabelText('Notes for p2') as HTMLInputElement;
  inTable.focus();
  fireEvent.input(inTable, { target: { value: 'sort first' } });
  fireEvent.blur(inTable);
  await waitFor(async () => expect(await store.getKv('notes:p2')).toBe('sort first'));
  const inCard = cards().getByLabelText('Notes for p2') as HTMLInputElement;
  await waitFor(() => expect(inCard.value).toBe('sort first'));
  // Typing in the card then builds on the saved text rather than an old copy.
  inCard.focus();
  fireEvent.input(inCard, { target: { value: 'sort first, then two pointers' } });
  fireEvent.blur(inCard);
  await waitFor(async () => expect(await store.getKv('notes:p2')).toBe('sort first, then two pointers'));
});
