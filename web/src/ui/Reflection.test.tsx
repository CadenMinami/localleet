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
