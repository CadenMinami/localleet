import { screen, waitFor, within } from '@testing-library/preact';
import { PathScreen } from './PathScreen';
import { imported, solve } from '../test/factories';
import { renderWith } from '../test/renderWith';
import { LocalStore } from '../store/db';

test('due reviews render before units', async () => {
  const store = new LocalStore('path-due');
  await store.addAttempt(imported('p2', '2026-12-01'));
  renderWith(<PathScreen />, { store });
  const due = await screen.findByRole('region', { name: 'Due today' });
  const unit = screen.getByRole('region', { name: /Unit 1/ });
  expect(due.compareDocumentPosition(unit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(due).getByRole('link', { name: /p2/ }).getAttribute('href')).toBe('#/solve/p2');
});

test('the next node links to the next problem', async () => {
  renderWith(<PathScreen />);
  const next = await screen.findByRole('link', { name: /Start p1/ });
  expect(next.getAttribute('href')).toBe('#/solve/p1');
});

test('unwritten nodes are not links', async () => {
  renderWith(<PathScreen />);
  await screen.findByRole('region', { name: /Unit 2/ });
  expect(screen.queryByRole('link', { name: /q3/ })).toBeNull();
  expect(screen.getByText(/q3/).closest('[aria-disabled="true"]')).not.toBeNull();
});

test('header shows 0 / 1 then 1 / 1 after a passed attempt', async () => {
  const { store } = renderWith(<PathScreen />);
  expect(await screen.findByText('0 / 1')).toBeTruthy();
  await store.addAttempt(solve({ problemSlug: 'p1', localDay: '2026-12-01' }));
  await waitFor(() => expect(screen.getByText('1 / 1')).toBeTruthy());
  expect(screen.getByLabelText(/1 day streak/)).toBeTruthy();
});

test('nothing due shows no due section', async () => {
  renderWith(<PathScreen />);
  await screen.findByRole('region', { name: /Unit 1/ });
  expect(screen.queryByRole('region', { name: 'Due today' })).toBeNull();
});
