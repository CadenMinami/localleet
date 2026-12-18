import { fireEvent, screen } from '@testing-library/preact';
import { ProblemsScreen } from './ProblemsScreen';
import { imported, interviewRecord, problem } from '../test/factories';
import { waitFor } from '@testing-library/preact';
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

test('Random interview opens an authored problem not yet interviewed', async () => {
  const store = new LocalStore('problems-random');
  for (const slug of ['p1', 'p2', 'p3', 'q1']) await store.putKv(`interview:${slug}`, interviewRecord({ id: slug, slug }));
  location.hash = '#/problems';
  renderWith(<ProblemsScreen />, { store });
  const button = await screen.findByRole('button', { name: 'Random interview' });
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button);
  expect(location.hash).toBe('#/interview/q2');
  expect(screen.getByRole('link', { name: 'Past interviews' }).getAttribute('href')).toBe('#/interviews');
});

test('Random interview is off when nothing is written yet', async () => {
  renderWith(<ProblemsScreen />, { bundle: { units: [{ slug: 'u2', title: 'Unit 2' }], problems: [problem('q3', 'u2', false)], judge: {} } });
  expect(((await screen.findByRole('button', { name: 'Random interview' })) as HTMLButtonElement).disabled).toBe(true);
});
