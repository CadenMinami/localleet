import { gradeInterview, interviewStatus, interviewTurn, transcribe, type GradeRequest, type TurnRequest } from './interviewClient';
import type { Scorecard } from '../domain/types';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const throwing = () => Promise.reject(new TypeError('Failed to fetch'));

const turnReq: TurnRequest = {
  mode: 'answer', title: 'Two Sum', statement: 'Find two numbers.', constraints: ['n >= 2'],
  code: 'def f(): pass', transcript: [{ at: 3, who: 'you', text: 'Can the input be empty?' }],
  question: 'Can the input be empty?',
};

const gradeReq: GradeRequest = {
  slug: 'two-sum', title: 'Two Sum', statement: 'Find two numbers.', code: 'def f(): pass',
  transcript: [{ at: 3, who: 'you', text: 'I will use a hash map.' }],
  tests: { passed: 3, total: 3, firstFailure: null },
  facts: {
    durationSec: 600, firstCodeSec: 120, longestSilenceSec: 40, talkShare: 0.6,
    questionsAsked: 2, complexityStated: true, ranCode: 3,
  },
};

const card: Scorecard = {
  areas: [{ area: 'coding', score: 3, reason: 'Clean.', quote: null }],
  overall: 'leaning_hire',
  nextTime: 'State the complexity earlier.',
};

describe('interviewStatus', () => {
  it('passes the status JSON through', async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => json(200, { speech: true, model: 'qwen' }));
    expect(await interviewStatus(fetchFn)).toEqual({ speech: true, model: 'qwen' });
    expect(fetchFn.mock.calls[0][0]).toBe('/api/interview/status');
  });

  it('is unreachable when fetch throws', async () => {
    expect(await interviewStatus(throwing)).toBe('unreachable');
  });
});

describe('transcribe', () => {
  it('sends raw float32 bytes as application/octet-stream', async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => json(200, { text: 'hello' }));
    // A view into the middle of a bigger buffer: only the view's bytes should be sent.
    const big = new Float32Array(100);
    const audio = big.subarray(10, 60);
    expect(await transcribe(audio, fetchFn)).toBe('hello');
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('/api/interview/transcribe');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/octet-stream');
    expect((init?.body as ArrayBuffer).byteLength).toBe(50 * 4);
  });

  it('says unavailable when speech is not installed', async () => {
    const fetchFn = async () => json(503, { error: 'speech_unavailable' });
    expect(await transcribe(new Float32Array(10), fetchFn)).toBe('unavailable');
  });

  it('is unreachable when fetch throws', async () => {
    expect(await transcribe(new Float32Array(10), throwing)).toBe('unreachable');
  });

  it('says unavailable when Whisper fails on the Mac', async () => {
    const fetchFn = async () => json(503, { error: 'speech_failed' });
    expect(await transcribe(new Float32Array(10), fetchFn)).toBe('unavailable');
  });

  it('treats a 413 as unreachable', async () => {
    expect(await transcribe(new Float32Array(10), async () => json(413, { error: 'audio_too_long' }))).toBe('unreachable');
  });
});

describe('interviewTurn', () => {
  it('returns the interviewer text and posts the request as JSON', async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => json(200, { text: 'Yes, it can be empty.' }));
    expect(await interviewTurn(turnReq, fetchFn)).toBe('Yes, it can be empty.');
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('/api/interview/turn');
    expect(JSON.parse(init?.body as string)).toEqual(turnReq);
  });

  it('is unreachable on a 503', async () => {
    expect(await interviewTurn(turnReq, async () => json(503, { error: 'interview_model_unreachable' }))).toBe('unreachable');
  });

  it('is unreachable when fetch throws', async () => {
    expect(await interviewTurn(turnReq, throwing)).toBe('unreachable');
  });
});

describe('gradeInterview', () => {
  it('waits 170 s, longer than the server\'s 150 s grading deadline', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    try {
      await gradeInterview(gradeReq, async () => json(200, card));
      expect(timeout).toHaveBeenCalledWith(170_000);
    } finally {
      timeout.mockRestore();
    }
  });

  it('returns the scorecard', async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => json(200, card));
    expect(await gradeInterview(gradeReq, fetchFn)).toEqual(card);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('/api/interview/grade');
    expect(JSON.parse(init?.body as string)).toEqual(gradeReq);
  });

  it('says unreadable on a 502', async () => {
    expect(await gradeInterview(gradeReq, async () => json(502, { error: 'grade_unreadable' }))).toBe('unreadable');
  });

  it('is unreachable on a bare 502 that did not come from our server', async () => {
    const html = async () => new Response('<html>Bad Gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } });
    expect(await gradeInterview(gradeReq, html)).toBe('unreachable');
  });

  it('says unreadable when a 200 does not hold a scorecard', async () => {
    expect(await gradeInterview(gradeReq, async () => json(200, {}))).toBe('unreadable');
    expect(await gradeInterview(gradeReq, async () => new Response('not json', { status: 200 }))).toBe('unreadable');
    const badArea = { ...card, areas: [{ area: 'coding', score: 'high', reason: 'x', quote: null }] };
    expect(await gradeInterview(gradeReq, async () => json(200, badArea))).toBe('unreadable');
  });

  it('is unreachable on a 503, a 404 or a throw', async () => {
    expect(await gradeInterview(gradeReq, async () => json(503, { error: 'interview_model_unreachable' }))).toBe('unreachable');
    expect(await gradeInterview(gradeReq, async () => json(404, { error: 'unknown_problem' }))).toBe('unreachable');
    expect(await gradeInterview(gradeReq, throwing)).toBe('unreachable');
  });
});
