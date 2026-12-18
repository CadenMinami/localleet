import { screen } from '@testing-library/preact';
import { InterviewHistory } from './InterviewHistory';
import { LocalStore } from '../store/db';
import { interviewRecord } from '../test/factories';
import { renderWith } from '../test/renderWith';

test('one row per interview, newest first, each linking to its report', async () => {
  const store = new LocalStore('history-1');
  await store.putKv('interview:old', interviewRecord({
    id: 'old', slug: 'p2', startedAt: '2026-12-10T18:00:00.000Z',
    scorecard: { overall: 'hire', nextTime: 'x', areas: [] },
  }));
  await store.putKv('interview:new', interviewRecord({ id: 'new', slug: 'p1', startedAt: '2026-12-16T18:00:00.000Z' }));
  await store.putKv('interview:draft', interviewRecord({
    id: 'draft', slug: 'p3', startedAt: '2026-12-12T18:00:00.000Z',
    tests: { passed: 0, total: 0, firstFailure: null }, attemptId: '',
  }));
  await store.putKv('interview:broken', { nope: true });
  renderWith(<InterviewHistory />, { store });

  const links = await screen.findAllByRole('link', { name: /p\d/ });
  expect(links.map((a) => a.getAttribute('href'))).toEqual(['#/report/new', '#/report/draft', '#/report/old']);
  expect(links[0].textContent).toContain('Not graded');
  expect(links[0].textContent).toContain('4/5 tests');
  expect(links[1].textContent).toContain('Not finished');
  expect(links[1].textContent).not.toContain('tests');
  expect(links[2].textContent).toContain('Hire');
  expect(links[2].textContent).toContain('Dec 10');
});

test('empty history says so', async () => {
  renderWith(<InterviewHistory />);
  expect(await screen.findByText('No interviews yet.')).toBeTruthy();
});

test("an interview Python couldn't test shows as Not tested", async () => {
  const store = new LocalStore('history-python');
  await store.putKv('interview:py', interviewRecord({
    id: 'py', tests: { passed: 0, total: 0, firstFailure: "Python couldn't run the tests on this device." }, attemptId: '',
  }));
  renderWith(<InterviewHistory />, { store });
  const [row] = await screen.findAllByRole('link', { name: /p1/ });
  expect(row.textContent).toContain('Not tested');
  expect(row.textContent).not.toContain('Not graded');
  expect(row.textContent).not.toContain('Not finished');
});
