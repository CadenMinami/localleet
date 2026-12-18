// Talks to the Mac's /api/interview routes: is speech set up, turn audio into text, ask the
// interviewer for a line, and grade a finished interview. Any failure to reach the Mac (or a
// reply we can't use) comes back as a plain word, never an exception, so the screen can say
// what went wrong and the rest of the app keeps working.

import type { AreaScore, InterviewFacts, InterviewLine, InterviewTests, Scorecard } from '../domain/types';
import type { FetchFn } from '../hints/hintClient';
import { timeoutSignal } from '../notes/runNotes';

/** How long to wait on each route before giving up. Grading thinks the longest: the server
 *  allows 150 s across its retries (GRADE_DEADLINE in server/.../interview/routes.py), so we
 *  wait a little longer than that and always hear its answer. */
const TURN_TIMEOUT_MS = 30_000;
const GRADE_TIMEOUT_MS = 170_000;
const TRANSCRIBE_TIMEOUT_MS = 20_000;
const STATUS_TIMEOUT_MS = 5_000;

/** Matches the server's TurnRequest. `question` is what the candidate just said ('answer' mode). */
export interface TurnRequest {
  mode: 'answer' | 'edge_case';
  title: string;
  statement: string;
  constraints: string[];
  code: string;
  transcript: InterviewLine[];
  question?: string;
}

/** Matches the server's GradeRequest. The reference solution is added on the Mac, never here. */
export interface GradeRequest {
  slug: string;
  title: string;
  statement: string;
  code: string;
  transcript: InterviewLine[];
  tests: InterviewTests;
  facts: InterviewFacts;
}

const defaultFetch: FetchFn = (url, init) => fetch(url, init);

/** Fetches, turning a network error or timeout into null. */
async function tryFetch(fetchFn: FetchFn, url: string, init: RequestInit): Promise<Response | null> {
  try {
    return await fetchFn(url, init);
  } catch {
    return null;
  }
}

/** Reads a JSON body, or null if it isn't JSON. */
async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function errorOf(body: unknown): unknown {
  return (body as { error?: unknown } | null)?.error;
}

function textOf(body: unknown): string | null {
  const text = (body as { text?: unknown } | null)?.text;
  return typeof text === 'string' ? text : null;
}

function postJson(body: unknown, ms: number): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: timeoutSignal(ms),
  };
}

/** Whether the Mac can turn speech into text, and which model the interviewer uses. */
export async function interviewStatus(
  fetchFn: FetchFn = defaultFetch,
): Promise<{ speech: boolean; model: string } | 'unreachable'> {
  const response = await tryFetch(fetchFn, '/api/interview/status', { signal: timeoutSignal(STATUS_TIMEOUT_MS) });
  if (!response?.ok) return 'unreachable';
  const body = (await readJson(response)) as { speech?: unknown; model?: unknown } | null;
  if (typeof body?.speech !== 'boolean' || typeof body.model !== 'string') return 'unreachable';
  return { speech: body.speech, model: body.model };
}

/** Sends one stretch of 16 kHz mono audio to be written out as text.
 *  'unavailable' means speech-to-text isn't installed on the Mac. */
export async function transcribe(
  audio: Float32Array,
  fetchFn: FetchFn = defaultFetch,
): Promise<string | 'unavailable' | 'unreachable'> {
  // The wire format is the raw float32 bytes, little-endian, which is how every browser we
  // run on stores them. Slice out just this view's bytes, in case it sits inside a bigger buffer.
  const body = audio.buffer.slice(audio.byteOffset, audio.byteOffset + audio.byteLength) as ArrayBuffer;
  const response = await tryFetch(fetchFn, '/api/interview/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body,
    signal: timeoutSignal(TRANSCRIBE_TIMEOUT_MS),
  });
  if (!response) return 'unreachable';
  if (response.ok) return textOf(await readJson(response)) ?? 'unreachable';
  if (response.status === 503) {
    // Not installed, or installed but crashed on this audio: either way the Mac answered,
    // and speech-to-text isn't working there, which is different from "can't reach the Mac".
    const error = errorOf(await readJson(response));
    if (error === 'speech_unavailable' || error === 'speech_failed') return 'unavailable';
  }
  // A 400 (bad audio) or 413 (too long) can't happen with audio from our own segmenter, so
  // there is nothing more useful to tell the user than "the Mac didn't take it".
  return 'unreachable';
}

/** Asks the interviewer for its next line. */
export async function interviewTurn(
  req: TurnRequest,
  fetchFn: FetchFn = defaultFetch,
): Promise<string | 'unreachable'> {
  const response = await tryFetch(fetchFn, '/api/interview/turn', postJson(req, TURN_TIMEOUT_MS));
  if (!response?.ok) return 'unreachable';
  return textOf(await readJson(response)) ?? 'unreachable';
}

/** Asks the Mac to grade a finished interview.
 *  'unreadable' means the model answered but its scorecard couldn't be made sense of. */
export async function gradeInterview(
  req: GradeRequest,
  fetchFn: FetchFn = defaultFetch,
): Promise<Scorecard | 'unreachable' | 'unreadable'> {
  const response = await tryFetch(fetchFn, '/api/interview/grade', postJson(req, GRADE_TIMEOUT_MS));
  if (!response) return 'unreachable';
  if (!response.ok) {
    // Only our own server's 502 means "the model answered but made no sense". A bare 502 from
    // something in between (a proxy page, say) is just the Mac not being reachable.
    if (response.status === 502 && errorOf(await readJson(response)) === 'grade_unreadable') return 'unreadable';
    // A 404 (unknown problem) only happens if the bundle and the Mac disagree; like a 503 (model
    // down), the user can only try again later, so it reads as "couldn't reach the Mac".
    return 'unreachable';
  }
  const card = await readJson(response);
  return isScorecard(card) ? card : 'unreadable';
}

const AREAS: readonly string[] = ['problem_solving', 'coding', 'communication', 'verification'];
const OVERALLS: readonly string[] = ['no_hire', 'leaning_no', 'leaning_hire', 'hire'];

/** True when the body really has the Scorecard shape (the server already cleaned the values). */
function isScorecard(body: unknown): body is Scorecard {
  const card = body as Partial<Scorecard> | null;
  if (!card || typeof card !== 'object') return false;
  if (typeof card.overall !== 'string' || !OVERALLS.includes(card.overall)) return false;
  if (typeof card.nextTime !== 'string' || !Array.isArray(card.areas)) return false;
  return card.areas.every((a: unknown) => {
    const area = a as Partial<AreaScore> | null;
    return !!area && typeof area === 'object'
      && typeof area.area === 'string' && AREAS.includes(area.area)
      && (area.score === 1 || area.score === 2 || area.score === 3 || area.score === 4)
      && typeof area.reason === 'string'
      && (area.quote === null || typeof area.quote === 'string');
  });
}
