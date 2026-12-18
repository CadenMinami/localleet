import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, screen, waitFor } from '@testing-library/preact';
import { InterviewReport } from './InterviewReport';
import type { InterviewDeps } from '../app/services';
import type { GradeRequest } from '../interview/interviewClient';
import { LocalStore } from '../store/db';
import { interviewRecord } from '../test/factories';
import { renderWith } from '../test/renderWith';
import type { InterviewRecord, Scorecard } from '../domain/types';

const scorecard: Scorecard = {
  overall: 'leaning_hire',
  nextTime: 'Say the complexity before you start coding.',
  areas: [
    { area: 'problem_solving', score: 3, reason: 'You found the hash map idea quickly.', quote: 'I will use a hash map.' },
    { area: 'coding', score: 4, reason: 'Clean and correct.', quote: null },
    { area: 'communication', score: 2, reason: 'Long quiet stretches.', quote: null },
    { area: 'verification', score: 3, reason: 'You traced one example.', quote: null },
  ],
};

type GradeResult = Awaited<ReturnType<InterviewDeps['grade']>>;

let n = 0;
async function setup(record: unknown, results: (GradeResult | Promise<GradeResult>)[] = [scorecard]) {
  const store = new LocalStore(`report-${++n}`);
  const id = (record as InterviewRecord | null)?.id ?? 'missing';
  if (record) await store.putKv(`interview:${id}`, record);
  const requests: GradeRequest[] = [];
  const queue = [...results];
  const interview: InterviewDeps = {
    status: async () => ({ speech: true, model: 'm' }),
    transcribe: async () => '',
    turn: async () => 'unreachable',
    grade: vi.fn(async (req: GradeRequest) => { requests.push(req); return queue.shift() ?? 'unreachable'; }),
    startCapture: async () => ({ stop: () => {} }),
    speaker: { speaking: false, say: async () => {}, cancel: () => {} },
  };
  const view = renderWith(<InterviewReport id={id} />, { store, interview });
  return { ...view, requests, interview };
}

test('the measured facts always show', async () => {
  await setup(interviewRecord({ scorecard, facts: { ...interviewRecord().facts, ranCode: 3 } }));
  expect(await screen.findByText('4/5')).toBeTruthy();
  expect(screen.getByText('31:20 of 35:00')).toBeTruthy();
  expect(screen.getByText('3:12')).toBeTruthy();
  expect(screen.getByText('1:15')).toBeTruthy();
  expect(screen.getByText('42%')).toBeTruthy();
  expect(screen.getByText('Questions asked').nextElementSibling?.textContent).toBe('2');
  expect(screen.getByText('Complexity stated').nextElementSibling?.textContent).toBe('Yes');
  expect(screen.getByText('Runs').nextElementSibling?.textContent).toBe('3');
});

test('runs are left out when the code was never run', async () => {
  await setup(interviewRecord({ scorecard }));
  await screen.findByText('4/5');
  expect(screen.queryByText('Runs')).toBeNull();
});

test('grades once on open, saves the scorecard and shows it', async () => {
  const { store, requests, interview } = await setup(interviewRecord());
  expect(await screen.findByText('Writing up your interview…')).toBeTruthy();
  expect(await screen.findByText('Leaning hire')).toBeTruthy();
  await waitFor(async () => expect((await store.getKv<InterviewRecord>('interview:i1'))?.scorecard).toEqual(scorecard));
  // The store refresh after saving must not trigger another grade.
  await new Promise((r) => setTimeout(r, 50));
  expect(interview.grade).toHaveBeenCalledTimes(1);
  expect(requests[0]).toMatchObject({ slug: 'p1', title: 'p1', statement: '', code: 'class Solution:\n    pass\n', tests: { passed: 4, total: 5 } });
  expect(requests[0].transcript).toHaveLength(2);
  expect(requests[0].facts.durationSec).toBe(1880);
  // The scorecard: four areas with scores, the quote, and next time.
  expect(screen.getByText('Problem solving')).toBeTruthy();
  expect(screen.getByText('Coding')).toBeTruthy();
  expect(screen.getByText('Communication')).toBeTruthy();
  expect(screen.getByText('Verification')).toBeTruthy();
  expect(screen.getByText('2/4')).toBeTruthy();
  expect(screen.getByText(/I will use a hash map\./, { selector: 'blockquote, blockquote *' })).toBeTruthy();
  expect(screen.getByText(/Next time: Say the complexity/)).toBeTruthy();
});

test('a null quote shows no quote', async () => {
  await setup(interviewRecord({ scorecard }));
  await screen.findByText('Leaning hire');
  // Only problem solving has a quote.
  expect(document.querySelectorAll('blockquote')).toHaveLength(1);
});

test('unreachable says so, and Grade it tries again', async () => {
  const { store, interview } = await setup(interviewRecord(), ['unreachable', scorecard]);
  expect(await screen.findByText("The Mac couldn't grade this. Your interview is saved.")).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Grade it' }));
  expect(await screen.findByText('Leaning hire')).toBeTruthy();
  expect(interview.grade).toHaveBeenCalledTimes(2);
  await waitFor(async () => expect((await store.getKv<InterviewRecord>('interview:i1'))?.scorecard).toEqual(scorecard));
});

test('an unreadable write-up says so, with Grade it', async () => {
  await setup(interviewRecord(), ['unreadable']);
  expect(await screen.findByText("The model's write-up didn't make sense. Try again.")).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Grade it' })).toBeTruthy();
});

test('an already graded record is not graded again', async () => {
  const { interview } = await setup(interviewRecord({ scorecard }));
  expect(await screen.findByText('Leaning hire')).toBeTruthy();
  expect(interview.grade).not.toHaveBeenCalled();
});

test('a draft from a closed tab shows Not finished and is never graded', async () => {
  const draft = interviewRecord({ tests: { passed: 0, total: 0, firstFailure: null }, attemptId: '', scorecard: null });
  const { interview } = await setup(draft);
  expect(await screen.findByText('Not finished')).toBeTruthy();
  expect(screen.queryByText('Writing up your interview…')).toBeNull();
  await new Promise((r) => setTimeout(r, 50));
  expect(interview.grade).not.toHaveBeenCalled();
  // The transcript and code are still there to look back on.
  expect(screen.getByText('Transcript')).toBeTruthy();
  expect(screen.getByText('Your code')).toBeTruthy();
});

test('the transcript is collapsed and the code is read-only', async () => {
  await setup(interviewRecord({ scorecard }));
  const summary = await screen.findByText('Transcript');
  expect((summary.closest('details') as HTMLDetailsElement).open).toBe(false);
  expect(screen.getByText('Walk me through your idea.')).toBeTruthy();
  expect(document.querySelector('pre')?.textContent).toBe('class Solution:\n    pass\n');
});

test('the transcript summary says Show, then Hide once opened', async () => {
  await setup(interviewRecord({ scorecard }));
  const details = (await screen.findByText('Transcript')).closest('details') as HTMLDetailsElement;
  const summary = details.querySelector('summary') as HTMLElement;
  expect(summary.textContent).toContain('Show');
  details.open = true;
  await act(async () => { details.dispatchEvent(new Event('toggle')); });
  expect(summary.textContent).toContain('Hide');
  expect(summary.textContent).not.toContain('Show');
});

test('the transcript has a visible marker and the code keeps its indentation', () => {
  const css = readFileSync(join(__dirname, '../styles/interview.css'), 'utf8');
  const rule = (selector: string) => css.match(new RegExp(`${selector.replace(/[.[\]:]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? '';
  // Long lines scroll sideways instead of wrapping, which would break Python's indentation.
  expect(rule('.report-code')).toMatch(/white-space:\s*pre;/);
  expect(rule('.report-code')).toMatch(/overflow-x:\s*auto;/);
  expect(rule('.report-code')).toMatch(/font-size:\s*var\(--code-size\);/);
  // The summary draws its own chevron, since display: flex hides the browser's.
  expect(rule('.report-transcript summary::before')).toMatch(/content:/);
});

test('an unknown id says so and links to past interviews', async () => {
  await setup(null);
  expect(await screen.findByText("There's no interview with that id.")).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Past interviews' }).getAttribute('href')).toBe('#/interviews');
});

test("when Python couldn't run, the report says so and doesn't grade", async () => {
  const rec = interviewRecord({ tests: { passed: 0, total: 0, firstFailure: "Python couldn't run the tests on this device." }, attemptId: '' });
  const { interview } = await setup(rec);
  expect(await screen.findByText("Python couldn't run the tests on this device, so this interview wasn't graded or counted. Reload the app and try again.")).toBeTruthy();
  expect(screen.queryByText('Not finished')).toBeNull();
  await new Promise((r) => setTimeout(r, 50));
  expect(interview.grade).not.toHaveBeenCalled();
});

test('a scorecard that arrives after leaving is still saved', async () => {
  let reply!: (r: GradeResult) => void;
  const pending = new Promise<GradeResult>((r) => { reply = r; });
  const { store, unmount, interview } = await setup(interviewRecord(), [pending]);
  await waitFor(() => expect(interview.grade).toHaveBeenCalled());
  unmount();
  reply(scorecard);
  await waitFor(async () => expect((await store.getKv<InterviewRecord>('interview:i1'))?.scorecard).toEqual(scorecard));
});

test('a write-up that fails to save says so', async () => {
  let reply!: (r: GradeResult) => void;
  const pending = new Promise<GradeResult>((r) => { reply = r; });
  const { store } = await setup(interviewRecord(), [pending]);
  await screen.findByText('Writing up your interview…');
  vi.spyOn(store, 'putKv').mockRejectedValue(new Error('disk full'));
  reply(scorecard);
  expect(await screen.findByText("Couldn't save this write-up on this device.")).toBeTruthy();
  // The scorecard itself still shows.
  expect(screen.getByText('Leaning hire')).toBeTruthy();
});

test('a stored record missing first code and complexity never shows NaN', async () => {
  const { firstCodeSec: _a, complexityStated: _b, ...facts } = interviewRecord().facts;
  await setup({ ...interviewRecord({ scorecard }), facts });
  expect(await screen.findByText('No code written')).toBeTruthy();
  expect(screen.getByText('Complexity stated').nextElementSibling?.textContent).toBe('No');
  expect(document.body.textContent).not.toContain('NaN');
});
