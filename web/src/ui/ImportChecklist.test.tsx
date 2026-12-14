import { fireEvent, screen, waitFor } from '@testing-library/preact';
import { ImportChecklist } from './ImportChecklist';
import { problem } from '../test/factories';
import { renderWith } from '../test/renderWith';
import { attemptXp } from '../domain/xp';
import type { Bundle } from '../domain/types';

/** 150 problems across 15 units of 10, all authored. */
function bigBundle(): Bundle {
  const units = Array.from({ length: 15 }, (_, u) => ({ slug: `u${u}`, title: `Unit ${u}` }));
  const problems = units.flatMap((u, ui) => Array.from({ length: 10 }, (_, i) => problem(`p${ui * 10 + i}`, u.slug)));
  return { units, problems, judge: {} };
}

test('applying 75 ticks creates 75 import attempts spread 3 a day, none worth XP, and marks import done', async () => {
  const done = vi.fn();
  const { store } = renderWith(<ImportChecklist onDone={done} />, { bundle: bigBundle(), today: '2026-12-14' });
  for (let u = 0; u < 7; u++) fireEvent.click(await screen.findByRole('checkbox', { name: `All of Unit ${u}` }));
  for (let i = 70; i < 75; i++) fireEvent.click(screen.getByRole('checkbox', { name: `p${i}` }));
  expect(screen.getByRole('button', { name: 'Save 75 as done' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Save 75 as done' }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  const attempts = await store.allAttempts();
  expect(attempts).toHaveLength(75);
  expect(attempts.every((a) => a.kind === 'import' && attemptXp(a, 'hard') === 0)).toBe(true);
  const due = Object.fromEntries(attempts.map((a) => [a.problemSlug, a.dueDay]));
  expect(due.p0).toBe('2026-12-14');
  expect(due.p74).toBe('2027-01-07');
  expect(await store.getKv('settings')).toMatchObject({ importDone: true });
});

test('re-applying creates no duplicates', async () => {
  const { store } = renderWith(<ImportChecklist onDone={() => {}} />, { bundle: bigBundle() });
  fireEvent.click(await screen.findByRole('checkbox', { name: 'p0' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save 1 as done' }));
  await waitFor(async () => expect(await store.allAttempts()).toHaveLength(1));
  // Already-imported problems come back ticked and are not added again.
  await waitFor(() => expect((screen.getByRole('checkbox', { name: 'p0' }) as HTMLInputElement).checked).toBe(true));
  fireEvent.click(screen.getByRole('button', { name: 'Save 1 as done' }));
  await new Promise((r) => setTimeout(r, 50));
  expect(await store.allAttempts()).toHaveLength(1);
});

test('a pre-fill file ticks the listed problems and reports unknown names', async () => {
  renderWith(<ImportChecklist onDone={() => {}} />, { bundle: bigBundle() });
  const input = await screen.findByLabelText('Load a list of done problems');
  const file = new File([JSON.stringify({ done: ['p3', 'p4', 'not-a-problem'] })], 'done.json', { type: 'application/json' });
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save 2 as done' })).toBeTruthy());
  expect(screen.getByText(/1 name in the file didn’t match/)).toBeTruthy();
});

test('skipping marks import done without adding anything', async () => {
  const done = vi.fn();
  const { store } = renderWith(<ImportChecklist onDone={done} />, { bundle: bigBundle() });
  fireEvent.click(await screen.findByRole('button', { name: 'I’m starting fresh' }));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(await store.allAttempts()).toHaveLength(0);
  expect(await store.getKv('settings')).toMatchObject({ importDone: true });
});
