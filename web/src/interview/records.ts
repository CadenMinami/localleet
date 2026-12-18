// Reading mock interview records back out of local storage, and picking a problem for
// "Random interview". Records arrive from storage and sync as plain JSON, so anything
// that doesn't look like a record is skipped instead of crashing a screen.

import type { AreaScore, InterviewRecord, KvRecord, Overall, Problem, Scorecard } from '../domain/types';

const KEY_PREFIX = 'interview:';
const OVERALLS: Overall[] = ['no_hire', 'leaning_no', 'leaning_hire', 'hire'];
const AREAS: AreaScore['area'][] = ['problem_solving', 'coding', 'communication', 'verification'];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isString = (v: unknown): v is string => typeof v === 'string';

/** A saved scorecard, or null when it's missing or not in the expected shape. */
function scorecardFrom(v: unknown): Scorecard | null {
  if (!isObject(v) || !OVERALLS.includes(v.overall as Overall) || !isString(v.nextTime) || !Array.isArray(v.areas)) return null;
  const areas = v.areas.filter((a): a is AreaScore =>
    isObject(a) && AREAS.includes(a.area as AreaScore['area']) && [1, 2, 3, 4].includes(a.score as number) &&
    isString(a.reason) && (a.quote === null || isString(a.quote)));
  return { overall: v.overall as Overall, nextTime: v.nextTime, areas };
}

/** One stored value as an interview record, or null if it isn't one. */
export function interviewFrom(v: unknown): InterviewRecord | null {
  if (!isObject(v)) return null;
  const { tests, facts } = v;
  if (!isString(v.id) || !isString(v.slug) || !isString(v.startedAt) || !isNumber(v.minutes) ||
      !Array.isArray(v.transcript) || !isString(v.code) || !isObject(tests) || !isObject(facts)) return null;
  if (!isNumber(tests.passed) || !isNumber(tests.total)) return null;
  if (!isNumber(facts.durationSec) || !isNumber(facts.longestSilenceSec) || !isNumber(facts.talkShare) ||
      !isNumber(facts.questionsAsked) || !isNumber(facts.ranCode)) return null;
  const transcript = v.transcript.filter((l): l is InterviewRecord['transcript'][number] =>
    isObject(l) && isNumber(l.at) && (l.who === 'you' || l.who === 'interviewer') && isString(l.text));
  return {
    ...(v as unknown as InterviewRecord),
    // Older or partly written records may lack these; fill them in so nothing reads "NaN".
    facts: {
      ...(facts as unknown as InterviewRecord['facts']),
      firstCodeSec: isNumber(facts.firstCodeSec) ? facts.firstCodeSec : null,
      complexityStated: typeof facts.complexityStated === 'boolean' ? facts.complexityStated : false,
    },
    transcript,
    attemptId: isString(v.attemptId) ? v.attemptId : '',
    scorecard: scorecardFrom(v.scorecard),
  };
}

/** Every interview in storage, newest first. Malformed values are skipped. */
export function interviewsFrom(kv: KvRecord[]): InterviewRecord[] {
  const out: InterviewRecord[] = [];
  for (const rec of kv) {
    if (!rec.key.startsWith(KEY_PREFIX)) continue;
    const record = interviewFrom(rec.value);
    if (record) out.push(record);
  }
  return out.sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0));
}

/** A problem for "Random interview": one you've never interviewed on, or any written one
 *  once you've done them all. Null when no problem is written yet. */
export function pickRandomInterview(problems: Problem[], records: InterviewRecord[], random: () => number = Math.random): Problem | null {
  const authored = problems.filter((p) => p.authored);
  if (authored.length === 0) return null;
  const done = new Set(records.map((r) => r.slug));
  const fresh = authored.filter((p) => !done.has(p.slug));
  const pool = fresh.length > 0 ? fresh : authored;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

/** The overall verdict in plain words. */
export const OVERALL_WORD: Record<Overall, string> = {
  no_hire: 'No hire',
  leaning_no: 'Leaning no',
  leaning_hire: 'Leaning hire',
  hire: 'Hire',
};

/** Stored as the first failure when Python never loaded on the device, so no test could run. */
export const PYTHON_UNAVAILABLE = "Python couldn't run the tests on this device.";

/** Python didn't load, so the interview ended but couldn't be tested, graded or counted. */
export const isPythonUnavailable = (record: InterviewRecord): boolean =>
  record.tests.total === 0 && record.tests.firstFailure === PYTHON_UNAVAILABLE;

/** A record still marked with no tests is a draft saved mid-interview (a closed or reloaded
 *  tab), unless it ended because Python couldn't run. */
export const isUnfinished = (record: InterviewRecord): boolean => record.tests.total === 0 && !isPythonUnavailable(record);

/** Only an interview whose tests actually ran can be graded. */
export const isGradable = (record: InterviewRecord): boolean => record.tests.total > 0;
