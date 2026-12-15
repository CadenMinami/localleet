import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/preact';
import { PathScreen } from './PathScreen';
import { imported, problem, solve } from '../test/factories';
import { renderWith } from '../test/renderWith';
import { LocalStore } from '../store/db';
import type { Bundle } from '../domain/types';

// The map view choice lives in localStorage; start every test on the default.
beforeEach(() => localStorage.clear());

// Three units; u2 and u3 each have an unwritten problem, so once a1 and b1 are
// solved there is no next problem and u2 is the first unit not yet complete.
function threeUnits(): Bundle {
  return {
    units: [{ slug: 'u1', title: 'Arrays' }, { slug: 'u2', title: 'Heaps' }, { slug: 'u3', title: 'Graphs' }],
    problems: [problem('a1', 'u1'), problem('b1', 'u2'), problem('b2', 'u2', false), problem('c1', 'u3', false)],
    judge: {},
  };
}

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
  // Unit 2 comes after the current unit, so it starts folded.
  fireEvent.click(await screen.findByRole('button', { name: /Unit 2/ }));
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

test('with every written problem solved, the duck sits by the first incomplete unit\'s banner', async () => {
  const store = new LocalStore('path-duck');
  for (const slug of ['a1', 'b1']) await store.addAttempt(imported(slug, '2026-12-20'));
  renderWith(<PathScreen />, { store, bundle: threeUnits() });
  const heaps = await screen.findByRole('region', { name: 'Unit 2: Heaps' });
  const banner = heaps.querySelector('.unit-banner') as HTMLElement;
  expect(within(banner).getByRole('img', { name: /^Duck/ })).toBeTruthy();
  const arrows = screen.getByRole('region', { name: 'Unit 1: Arrays' });
  expect(within(arrows).queryByRole('img', { name: /^Duck/ })).toBeNull();
});

test('units after the current one fold into one row that opens on click', async () => {
  renderWith(<PathScreen />);
  const folded = await screen.findByRole('button', { name: /Unit 2/ });
  expect(folded.textContent).toContain('🔒 Unit 2');
  expect(folded.textContent).toContain('0 / 3');
  expect(folded.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('link', { name: /q1/ })).toBeNull();
  fireEvent.click(folded);
  expect(folded.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByRole('link', { name: /q1/ })).toBeTruthy();
});

test('the cards view sticks after leaving and coming back', async () => {
  renderWith(<PathScreen />);
  const group = await screen.findByRole('radiogroup', { name: 'Map view' });
  expect((within(group).getByRole('radio', { name: 'Path' }) as HTMLInputElement).checked).toBe(true);
  fireEvent.click(within(group).getByRole('radio', { name: 'Cards' }));
  expect(document.querySelectorAll('.unit-card').length).toBe(2);
  expect(screen.getByText(/Up next/)).toBeTruthy();

  cleanup();
  renderWith(<PathScreen />);
  const again = await screen.findByRole('radio', { name: 'Cards' });
  expect((again as HTMLInputElement).checked).toBe(true);
  expect(document.querySelectorAll('.unit-card').length).toBe(2);
});

test('a problem due today shows as a review node', async () => {
  const store = new LocalStore('path-review');
  await store.addAttempt(imported('p2', '2026-12-01'));
  renderWith(<PathScreen />, { store });
  const unit = await screen.findByRole('region', { name: /Unit 1/ });
  const link = within(unit).getByRole('link', { name: /p2/ });
  expect(link.closest('li')!.classList.contains('review')).toBe(true);
});

test('a folded unit that is already complete shows a tick, not a lock', async () => {
  // u1 is current (p1 unsolved); u2 is fully solved but folded after it.
  const store = new LocalStore('path-fold-done');
  for (const slug of ['q1', 'q2', 'q3']) await store.addAttempt(imported(slug, '2026-12-20'));
  renderWith(<PathScreen />, { store });
  const folded = await screen.findByRole('button', { name: /Unit 2.*complete/ });
  expect(folded.textContent).toContain('✓ Unit 2');
  expect(folded.textContent).toContain('3 / 3');
  expect(folded.textContent).not.toContain('🔒');
});
