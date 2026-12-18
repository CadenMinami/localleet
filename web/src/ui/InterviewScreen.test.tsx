import { act, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { InterviewScreen } from './InterviewScreen';
import { Services, type InterviewDeps } from '../app/services';
import { LocalStore } from '../store/db';
import { MicError } from '../interview/capture';
import type { TurnRequest } from '../interview/interviewClient';
import type { RunOutcome } from '../runner/client';
import type { Bundle, InterviewRecord, Problem, TestResult } from '../domain/types';

// The real editor needs a browser layout engine; a textarea stands in for it here.
vi.mock('./Editor', () => ({
  Editor: (props: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="Code" value={props.value}
      onInput={(e) => props.onChange((e.target as HTMLTextAreaElement).value)} />
  ),
}));

const problem: Problem = {
  slug: 'two-sum', title: 'Two Sum', unit: 'arrays-hashing', difficulty: 'easy', url: 'https://leetcode.com/problems/two-sum/',
  authored: true, statement: 'Find **two** indices.', constraints: ['2 <= n'], starter: 'class Solution:\n    pass\n',
  kind: 'function', method: 'twoSum', tests: [{ args: [[2, 7], 9], expected: [0, 1], example: true }],
};
const bundle: Bundle = { units: [{ slug: 'arrays-hashing', title: 'Arrays & Hashing' }], problems: [problem], judge: {} };

const pass = (i: number): TestResult => ({ index: i, passed: true, input: '[2, 7], 9', expected: '[0, 1]', actual: '[0, 1]', stdout: '', error: null });

interface Opts {
  status?: Awaited<ReturnType<InterviewDeps['status']>>;
  heard?: string[];
  turn?: (req: TurnRequest) => string | Promise<string>;
  mic?: 'ok' | 'denied' | 'unsupported';
  settings?: Record<string, unknown>;
  outcome?: RunOutcome;
  /** Stands in for the final run of every test, to hold it open. */
  runAll?: () => Promise<RunOutcome>;
  /** Stands in for loading Python. */
  warmUp?: () => Promise<void>;
  /** Replaces the queued `heard` answers, to hold a transcription open. */
  transcribe?: () => Promise<string>;
  /** Makes stopping the mic hand over one last sentence, as the real capture does. */
  stopFlushes?: boolean;
}

let n = 0;
async function setup(opts: Opts = {}) {
  const store = new LocalStore(`interview-${++n}`);
  if (opts.settings) await store.putKv('settings', opts.settings);
  const heard = [...(opts.heard ?? [])];
  const turns: TurnRequest[] = [];
  const runs: string[] = [];
  const spoken: string[] = [];
  let onSegment: ((audio: Float32Array, durationSec: number) => void) | null = null;
  const capture = { stop: vi.fn(() => { if (opts.stopFlushes) onSegment?.(new Float32Array(16000), 1); }) };
  const transcribeCalls = { count: 0 };
  const speaker = { speaking: false, say: vi.fn(async (text: string) => { spoken.push(text); }), cancel: vi.fn() };
  const interview: InterviewDeps = {
    status: async () => opts.status ?? { speech: true, model: 'm' },
    transcribe: async () => {
      transcribeCalls.count += 1;
      if (opts.transcribe && heard.length === 0) return opts.transcribe();
      return heard.shift() ?? '';
    },
    turn: async (req) => { turns.push(req); return opts.turn ? opts.turn(req) : 'unreachable'; },
    grade: async () => 'unreachable',
    startCapture: async (fn) => {
      if (opts.mic === 'denied' || opts.mic === 'unsupported') throw new MicError(opts.mic, 'no');
      onSegment = fn;
      return capture;
    },
    speaker,
  };
  const runner = {
    warmUp: opts.warmUp ?? (async () => {}),
    runTests: async (_c: string, _p: Problem, which: 'examples' | 'all') => {
      runs.push(which);
      if (which === 'all' && opts.runAll) return opts.runAll();
      return opts.outcome ?? { timedOut: false as const, results: [pass(0)] };
    },
    trace: async () => ({ timedOut: true as const }),
  };
  const view = render(
    <Services.Provider value={{ bundle, store, sync: null, runner, interview, today: () => '2026-12-17' }}>
      <InterviewScreen slug="two-sum" />
    </Services.Provider>,
  );
  /** Pretend the microphone finished a sentence. */
  const speak = async () => {
    await act(async () => { onSegment?.(new Float32Array(16000), 1); });
  };
  return { store, turns, runs, spoken, capture, speaker, speak, transcribeCalls, ...view };
}

/** Run the mic check (hearing the first queued line) and start the interview. */
async function startInterview(s: Awaited<ReturnType<typeof setup>>) {
  fireEvent.click(await screen.findByRole('button', { name: 'Start mic check' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Start interview' })).toBeTruthy());
  await s.speak();
  const start = await screen.findByRole('button', { name: 'Start interview' }) as HTMLButtonElement;
  await waitFor(() => expect(start.disabled).toBe(false));
  fireEvent.click(start);
  await screen.findByRole('timer');
}

afterEach(() => { location.hash = ''; });

/** A promise plus the function that settles it, to hold a fake reply open. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

/** Waits for the unmounted screen's cleanups, which Preact runs just after the next paint. */
async function afterCleanup(s: Awaited<ReturnType<typeof setup>>) {
  await waitFor(() => expect(s.capture.stop).toHaveBeenCalled());
}

/** Says "I'm done" and skips all three follow-ups, which ends the interview. */
async function finishInterview() {
  fireEvent.click(screen.getByRole('button', { name: "I'm done" }));
  for (let i = 0; i < 3; i++) fireEvent.click(await screen.findByRole('button', { name: 'Next question' }));
}

/** The one interview record in the store, if there is one. */
async function storedRecord(store: LocalStore): Promise<InterviewRecord | undefined> {
  return (await store.allKv()).find((r) => r.key.startsWith('interview:'))?.value as InterviewRecord | undefined;
}

test('says how to start the Mac when it cannot be reached', async () => {
  await setup({ status: 'unreachable' });
  expect(await screen.findByText('Mock interviews need your Mac. Start it with make serve, then try again.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Back' })).toBeTruthy();
});

test('says how to install speech when the Mac has none', async () => {
  await setup({ status: { speech: false, model: 'm' } });
  expect(await screen.findByText(/Speech isn't set up on the Mac\./)).toBeTruthy();
  expect(screen.getByText(".venv/bin/pip install -e '.[speech]'")).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
});

test('the mic check enables Start only after a sentence is heard', async () => {
  const s = await setup({ heard: ['testing one two'] });
  expect(await screen.findByText('Two Sum')).toBeTruthy();
  expect(screen.getByText(/35 minutes/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Start mic check' }));
  const start = await screen.findByRole('button', { name: 'Start interview' }) as HTMLButtonElement;
  expect(start.disabled).toBe(true);
  await s.speak();
  expect(await screen.findByText('I heard: testing one two')).toBeTruthy();
  expect(start.disabled).toBe(false);
});

test('a blocked microphone says how to allow it', async () => {
  await setup({ mic: 'denied' });
  fireEvent.click(await screen.findByRole('button', { name: 'Start mic check' }));
  expect(await screen.findByText('The browser blocked the microphone. Allow it for this site and try again.')).toBeTruthy();
});

test('a spoken question gets the interviewer answer in Talk', async () => {
  const s = await setup({ heard: ['hello', 'Can I assume the input has an answer?'], turn: () => 'Yes, exactly one answer.' });
  await startInterview(s);
  await s.speak();
  fireEvent.click(screen.getByRole('tab', { name: 'Talk' }));
  expect(await screen.findByText('Yes, exactly one answer.')).toBeTruthy();
  expect(screen.getByText('Can I assume the input has an answer?')).toBeTruthy();
  expect(s.turns[0]).toMatchObject({ mode: 'answer', title: 'Two Sum', question: 'Can I assume the input has an answer?', constraints: ['2 <= n'] });
  expect(s.spoken).toContain('Yes, exactly one answer.');
});

test('typing instead adds a line to the transcript', async () => {
  const s = await setup({ heard: ['hello'] });
  await startInterview(s);
  fireEvent.click(screen.getByRole('tab', { name: 'Talk' }));
  fireEvent.input(screen.getByLabelText('Type instead'), { target: { value: 'I will use a hash map' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  expect(await screen.findByText('I will use a hash map')).toBeTruthy();
  expect((screen.getByLabelText('Type instead') as HTMLInputElement).value).toBe('');
});

test('finishing runs every test, saves the attempt and record, and opens the report', async () => {
  const s = await setup({ heard: ['hello'], turn: (req) => (req.mode === 'edge_case' ? 'What if both numbers are equal?' : 'ok') });
  await startInterview(s);
  fireEvent.click(screen.getByRole('button', { name: "I'm done" }));
  fireEvent.click(screen.getByRole('tab', { name: 'Talk' }));
  expect(await screen.findByText("What's the time and space complexity of your solution?")).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Next question' }));
  expect(await screen.findByText('What if both numbers are equal?')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Next question' }));
  expect(await screen.findByText('How would you test this?')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Next question' }));

  await waitFor(() => expect(location.hash).toMatch(/^#\/report\//));
  const id = location.hash.slice('#/report/'.length);
  const [attempt] = await s.store.allAttempts();
  expect(attempt).toMatchObject({ problemSlug: 'two-sum', kind: 'solve', passed: true, rating: 'easy', maxHintLevel: 0, localDay: '2026-12-17' });
  const record = await s.store.getKv<InterviewRecord>(`interview:${id}`);
  expect(record).toMatchObject({ id, slug: 'two-sum', minutes: 35, scorecard: null, attemptId: attempt.id, tests: { passed: 1, total: 1, firstFailure: null } });
  expect(record?.transcript.at(-1)?.text).toBe("Thanks, that's everything I wanted to ask.");
  expect(s.runs).toEqual(['all']);
  expect(s.capture.stop).toHaveBeenCalled();
});

test('a timed-out final run counts as nothing passed', async () => {
  const s = await setup({ heard: ['hello'], outcome: { timedOut: true } });
  await startInterview(s);
  fireEvent.click(screen.getByRole('button', { name: "I'm done" }));
  for (let i = 0; i < 3; i++) fireEvent.click(await screen.findByRole('button', { name: 'Next question' }));
  await waitFor(() => expect(location.hash).toMatch(/^#\/report\//));
  const record = await s.store.getKv<InterviewRecord>(`interview:${location.hash.slice('#/report/'.length)}`);
  expect(record?.tests).toMatchObject({ passed: 0, firstFailure: expect.stringMatching(/time limit/i) });
  expect((await s.store.allAttempts())[0]).toMatchObject({ passed: false, rating: 'failed' });
});

test('the Run button only shows when the setting is on', async () => {
  const off = await setup({ heard: ['hello'] });
  await startInterview(off);
  expect(screen.queryByRole('button', { name: 'Run examples' })).toBeNull();
  off.unmount();

  const on = await setup({ heard: ['hello'], settings: { interviewRun: true } });
  await startInterview(on);
  fireEvent.click(await screen.findByRole('button', { name: 'Run examples' }));
  expect(await screen.findByText('1 of 1 examples passed')).toBeTruthy();
  expect(on.runs).toEqual(['examples']);
});

test('the back link asks before ending, and leaving stops the mic and voice', async () => {
  const s = await setup({ heard: ['hello'] });
  await startInterview(s);
  fireEvent.click(screen.getByRole('link', { name: 'End interview' }));
  expect(screen.getByText("End this interview? It won't be graded.")).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Keep going' }));
  expect(screen.queryByText("End this interview? It won't be graded.")).toBeNull();
  s.unmount();
  // Preact runs an unmounted screen's cleanups just after the next paint.
  await waitFor(() => expect(s.capture.stop).toHaveBeenCalled());
  expect(s.speaker.cancel).toHaveBeenCalled();
  // Leaving early keeps the interview as a draft for the history.
  await waitFor(async () => expect((await s.store.allKv()).some((r) => r.key.startsWith('interview:'))).toBe(true));
});

test('closing the tab saves a draft record', async () => {
  const s = await setup({ heard: ['hello'] });
  await startInterview(s);
  window.dispatchEvent(new Event('pagehide'));
  await waitFor(async () => {
    const keys = (await s.store.allKv()).map((r) => r.key).filter((k) => k.startsWith('interview:'));
    expect(keys).toHaveLength(1);
  });
  const draft = (await s.store.allKv()).find((r) => r.key.startsWith('interview:'))?.value as InterviewRecord;
  expect(draft).toMatchObject({ slug: 'two-sum', scorecard: null, attemptId: '', tests: { passed: 0, total: 0, firstFailure: null } });
});

test('a lost Mac mid-interview says so and keeps going', async () => {
  const s = await setup({ heard: ['hello', 'unreachable'] });
  await startInterview(s);
  await s.speak();
  expect(await screen.findByText("Lost the Mac; your speech isn't being heard.")).toBeTruthy();
  expect(screen.getByRole('timer')).toBeTruthy();
});

test('broken speech on the Mac mid-interview says so', async () => {
  const s = await setup({ heard: ['hello', 'unavailable'] });
  await startInterview(s);
  await s.speak();
  expect(await screen.findByText("Speech stopped working on the Mac; your speech isn't being heard.")).toBeTruthy();
  expect(screen.queryByText("Lost the Mac; your speech isn't being heard.")).toBeNull();
});

test('an answer that arrives after leaving is never spoken', async () => {
  const reply = deferred<string>();
  const s = await setup({ heard: ['hello', 'Can I sort the input?'], turn: () => reply.promise });
  await startInterview(s);
  await s.speak();
  await waitFor(() => expect(s.turns).toHaveLength(1));
  s.unmount();
  await afterCleanup(s);
  await act(async () => { reply.resolve('Sure, go ahead.'); });
  await new Promise((r) => setTimeout(r, 0));
  expect(s.speaker.say).not.toHaveBeenCalledWith('Sure, go ahead.', expect.anything());
});

test('leaving during the final test run still saves everything but stays put', async () => {
  const run = deferred<RunOutcome>();
  const s = await setup({ heard: ['hello'], runAll: () => run.promise });
  await startInterview(s);
  await finishInterview();
  await waitFor(() => expect(s.runs).toContain('all'));
  s.unmount();
  await afterCleanup(s);
  await act(async () => { run.resolve({ timedOut: false, results: [pass(0)] }); });
  await waitFor(async () => expect((await storedRecord(s.store))?.attemptId).toBeTruthy());
  const [attempt] = await s.store.allAttempts();
  expect((await storedRecord(s.store))).toMatchObject({ attemptId: attempt.id, tests: { passed: 1, total: 1 } });
  await new Promise((r) => setTimeout(r, 20));
  expect(location.hash).toBe('');
});

test('two quick taps on Try again store one attempt', async () => {
  const s = await setup({ heard: ['hello'] });
  vi.spyOn(s.store, 'addAttempt').mockRejectedValueOnce(new Error('disk full'));
  await startInterview(s);
  await finishInterview();
  const retry = await screen.findByRole('button', { name: 'Try again' });
  fireEvent.click(retry);
  fireEvent.click(retry);
  await waitFor(() => expect(location.hash).toMatch(/^#\/report\//));
  expect(await s.store.allAttempts()).toHaveLength(1);
});

test('leaving after the record failed to save still keeps the finished record', async () => {
  const s = await setup({ heard: ['hello'] });
  const putKv = s.store.putKv.bind(s.store);
  let failed = false;
  vi.spyOn(s.store, 'putKv').mockImplementation(async (key, value) => {
    // Turn down the first finished record (the one with an attempt id), once.
    if (!failed && key.startsWith('interview:') && (value as InterviewRecord).attemptId) {
      failed = true;
      throw new Error('disk full');
    }
    return putKv(key, value);
  });
  await startInterview(s);
  await finishInterview();
  await screen.findByRole('button', { name: 'Try again' });
  s.unmount();
  await afterCleanup(s);
  const [attempt] = await s.store.allAttempts();
  await waitFor(async () => expect(await storedRecord(s.store)).toMatchObject({
    attemptId: attempt.id, tests: { passed: 1, total: 1, firstFailure: null }, scorecard: null,
  }));
  expect(location.hash).toBe('');
});

test('a draft is saved as soon as the interview starts', async () => {
  const s = await setup({ heard: ['hello'] });
  await startInterview(s);
  await waitFor(async () => expect(await storedRecord(s.store)).toMatchObject({ slug: 'two-sum', attemptId: '', tests: { total: 0 } }));
});

test('every 15 seconds the draft catches up with the transcript and code', async () => {
  // Only intervals are faked, so storage and the test helpers keep their real timers.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const s = await setup({ heard: ['hello'] });
  await startInterview(s);
  await waitFor(async () => expect(await storedRecord(s.store)).toBeTruthy());
  fireEvent.click(screen.getByRole('tab', { name: 'Talk' }));
  fireEvent.input(screen.getByLabelText('Type instead'), { target: { value: 'I will use a hash map' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  fireEvent.input(screen.getByLabelText('Code'), { target: { value: 'class Solution:\n    seen = {}\n' } });
  await new Promise((r) => setTimeout(r, 20));
  expect((await storedRecord(s.store))?.transcript).toEqual([]);
  await act(async () => { vi.advanceTimersByTime(15_000); });
  await waitFor(async () => {
    const draft = await storedRecord(s.store);
    expect(draft?.transcript.map((l) => l.text)).toEqual(['I will use a hash map']);
    expect(draft?.code).toBe('class Solution:\n    seen = {}\n');
    expect(draft).toMatchObject({ scorecard: null, attemptId: '', tests: { passed: 0, total: 0, firstFailure: null } });
  });
});

test("when Python can't load, the interview is saved but not counted", async () => {
  const s = await setup({ heard: ['hello'], warmUp: async () => { throw new Error('Failed to fetch dynamically imported module pyodide.asm.mjs'); } });
  await startInterview(s);
  await finishInterview();
  await waitFor(() => expect(location.hash).toMatch(/^#\/report\//));
  expect(await s.store.allAttempts()).toHaveLength(0);
  expect(s.runs).not.toContain('all');
  expect(await storedRecord(s.store)).toMatchObject({
    attemptId: '', scorecard: null,
    tests: { passed: 0, total: 0, firstFailure: "Python couldn't run the tests on this device." },
  });
});

test('a crash from Python failing to load mid-run is not counted either', async () => {
  // Python seems fine at first, then the final run crashes loading it, and it won't load again.
  let warmUps = 0;
  const s = await setup({
    heard: ['hello'],
    outcome: { timedOut: false, results: [], crashed: 'TypeError: Failed to fetch dynamically imported module: /pyodide/pyodide.asm.mjs' },
    warmUp: async () => { if (++warmUps > 2) throw new Error('Failed to fetch'); },
  });
  await startInterview(s);
  await finishInterview();
  await waitFor(() => expect(location.hash).toMatch(/^#\/report\//));
  expect(await s.store.allAttempts()).toHaveLength(0);
  expect((await storedRecord(s.store))?.tests).toEqual({ passed: 0, total: 0, firstFailure: "Python couldn't run the tests on this device." });
});

test('a crash in your own code still counts when Python is fine', async () => {
  const s = await setup({ heard: ['hello'], outcome: { timedOut: false, results: [], crashed: 'pyodide: RecursionError' } });
  await startInterview(s);
  await finishInterview();
  await waitFor(() => expect(location.hash).toMatch(/^#\/report\//));
  expect((await s.store.allAttempts())[0]).toMatchObject({ passed: false, rating: 'failed' });
  expect((await storedRecord(s.store))?.tests.total).toBe(1);
});

test('speech still being written out when the interview ends makes it into the record', async () => {
  // One sentence is mid-transcription when the last follow-up is skipped, and stopping the
  // mic hands over one more. Both finish only after the third "Next question" tap.
  const late = [deferred<string>(), deferred<string>()];
  let next = 0;
  const s = await setup({ heard: ['hello'], transcribe: () => late[next++].promise, stopFlushes: true });
  await startInterview(s);
  await s.speak();
  await finishInterview();
  await waitFor(() => expect(s.capture.stop).toHaveBeenCalled());
  await act(async () => {
    late[0].resolve('I think the empty case returns nothing.');
    late[1].resolve('And I would test duplicates.');
  });
  await waitFor(() => expect(location.hash).toMatch(/^#\/report\//));
  const texts = (await storedRecord(s.store))?.transcript.map((l) => l.text) ?? [];
  expect(texts).toContain('I think the empty case returns nothing.');
  expect(texts).toContain('And I would test duplicates.');
});

test('audio that arrives after leaving is never sent to the Mac', async () => {
  const s = await setup({ heard: ['hello'] });
  await startInterview(s);
  s.unmount();
  await afterCleanup(s);
  const before = s.transcribeCalls.count;
  await s.speak();
  expect(s.transcribeCalls.count).toBe(before);
});

test('broken speech-to-text during the mic check says why', async () => {
  const s = await setup({ heard: ['unavailable'] });
  fireEvent.click(await screen.findByRole('button', { name: 'Start mic check' }));
  await waitFor(() => expect(screen.getByText('Listening… say something.')).toBeTruthy());
  await s.speak();
  expect(await screen.findByText('Speech-to-text failed on the Mac. The Whisper model may still need to download: run the server once while online.')).toBeTruthy();
  expect(screen.getByText('Listening… say something.')).toBeTruthy();
});

test('losing the Mac during the mic check says so', async () => {
  const s = await setup({ heard: ['unreachable'] });
  fireEvent.click(await screen.findByRole('button', { name: 'Start mic check' }));
  await waitFor(() => expect(screen.getByText('Listening… say something.')).toBeTruthy());
  await s.speak();
  expect(await screen.findByText('Lost the Mac. Is the server running?')).toBeTruthy();
});

test('Talk shows the interviewer thinking while the edge case loads', async () => {
  const edge = deferred<string>();
  const s = await setup({ heard: ['hello'], turn: (req) => (req.mode === 'edge_case' ? edge.promise : 'ok') });
  await startInterview(s);
  fireEvent.click(screen.getByRole('button', { name: "I'm done" }));
  fireEvent.click(screen.getByRole('tab', { name: 'Talk' }));
  await screen.findByText("What's the time and space complexity of your solution?");
  expect(screen.queryByText('Interviewer is thinking…')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Next question' }));
  expect(await screen.findByText('Interviewer is thinking…')).toBeTruthy();
  await act(async () => { edge.resolve('What if both numbers are equal?'); });
  expect(await screen.findByText('What if both numbers are equal?')).toBeTruthy();
  expect(screen.queryByText('Interviewer is thinking…')).toBeNull();
});
