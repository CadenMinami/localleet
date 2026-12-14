import { fireEvent, screen } from '@testing-library/preact';
import { ProblemsScreen } from './ProblemsScreen';
import { imported } from '../test/factories';
import { renderWith } from '../test/renderWith';
import { LocalStore } from '../store/db';

test('lists every problem and filters by status', async () => {
  const store = new LocalStore('problems-1');
  await store.addAttempt(imported('p1', '2026-12-09'));
  renderWith(<ProblemsScreen />, { store });
  expect((await screen.findAllByRole('listitem')).length).toBe(6);
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'solved' } });
  expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([expect.stringContaining('p1')]);
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'unwritten' } });
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  expect(screen.queryByRole('link', { name: /q3/ })).toBeNull();
});

test('filters by unit and difficulty', async () => {
  renderWith(<ProblemsScreen />);
  await screen.findAllByRole('listitem');
  fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'u2' } });
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  fireEvent.change(screen.getByLabelText('Unit'), { target: { value: '' } });
  fireEvent.change(screen.getByLabelText('Difficulty'), { target: { value: 'medium' } });
  expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([expect.stringContaining('p3')]);
});
