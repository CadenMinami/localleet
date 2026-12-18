// Shapes shared across the app. Attempt and KvRecord match the server's /api/sync JSON exactly.

export type Rating = 'failed' | 'shaky' | 'easy';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type HintLevel = 0 | 1 | 2 | 3;

/** One submitted try at a problem (or one problem marked "done before" at import). Never edited. */
export interface Attempt {
  id: string;
  problemSlug: string;
  deviceId: string;
  createdAt: string; // ISO time in UTC
  localDay: string; // YYYY-MM-DD on the device's own calendar when it was made
  kind: 'solve' | 'import';
  passed: boolean;
  rating: Rating | null; // null only for imports
  maxHintLevel: HintLevel;
  code: string;
  dueDay: string | null; // only for imports: when its first review falls
}

/** What tripped you up on an attempt. */
export type TripTag = 'pattern' | 'edge-case' | 'off-by-one' | 'too-slow' | 'syntax' | 'nothing';

export const TRIP_TAGS: { tag: TripTag; label: string }[] = [
  { tag: 'pattern', label: "Didn't see the pattern" },
  { tag: 'edge-case', label: 'Edge case' },
  { tag: 'off-by-one', label: 'Off-by-one' },
  { tag: 'too-slow', label: 'Too slow' },
  { tag: 'syntax', label: 'Syntax / Python' },
  { tag: 'nothing', label: 'Nothing!' },
];

/** What a run note says went wrong. Same as the Reflection tags, minus "nothing", plus "other". */
export type RunNoteTag = Exclude<TripTag, 'nothing'> | 'other';

/** A 1–2 sentence note left by a failed Run or Submit, stored as `runnote:<slug>:<id>`.
 *  It starts as an 'auto' note built from the error and becomes 'ai' if the model answers. */
export interface RunNote {
  slug: string;
  at: string; // ISO time in UTC
  runKind: 'run' | 'submit';
  note: string;
  tag: RunNoteTag;
  source: 'ai' | 'auto';
  code: string;
  /** The first failing test, or null for a timeout or a crash. */
  failing: { input: string; expected: string; actual: string; error: string | null } | null;
}

/** A short note after an attempt: what tripped you, what you missed, the key idea. */
export interface Reflection {
  tags: TripTag[];
  missed: string;
  keyIdea: string;
}

/** Values where the newest edit wins: `draft:<slug>`, `notes:<slug>`, `due:<slug>`, `settings`,
 *  `rating:<attemptId>` (a rating changed after saving), `reflect:<attemptId>` (a Reflection)
 *  and `runnote:<slug>:<id>` (a RunNote). */
export interface KvRecord {
  key: string;
  value: unknown;
  updatedAt: string;
}

export interface Unit {
  slug: string;
  title: string;
}

export interface FunctionTest {
  args: unknown[];
  expected: unknown;
  example: boolean;
}

export interface DesignTest {
  ops: string[];
  args: unknown[][];
  expected: unknown[];
  example: boolean;
}

export interface Problem {
  slug: string;
  title: string;
  unit: string;
  difficulty: Difficulty;
  url: string;
  authored: boolean;
  // Present only when authored:
  statement?: string;
  constraints?: string[];
  starter?: string;
  kind?: 'function' | 'design';
  compare?: string;
  method?: string;
  class_name?: string;
  params?: string[];
  returns?: string;
  in_place?: number;
  roundtrip?: string;
  tests?: (FunctionTest | DesignTest)[];
}

export interface Bundle {
  units: Unit[];
  problems: Problem[];
  judge: Record<string, string>;
}

/** One test's outcome, as judge/harness.py reports it. */
export interface TestResult {
  index: number;
  passed: boolean;
  input: string;
  expected: string;
  actual: string;
  stdout: string;
  error: string | null;
}

/** One line said in a mock interview. `at` is seconds since the interview started;
 *  `typed` marks a line the candidate typed instead of saying. */
export interface InterviewLine { at: number; who: 'you' | 'interviewer'; text: string; typed?: boolean }

/** Plain measurements of an interview, worked out on the device and sent with the grade request. */
export interface InterviewFacts {
  durationSec: number;
  firstCodeSec: number | null;
  longestSilenceSec: number;
  talkShare: number;
  questionsAsked: number;
  complexityStated: boolean;
  ranCode: number;
}

export type AreaName = 'problem_solving' | 'coding' | 'communication' | 'verification';
export interface AreaScore { area: AreaName; score: 1 | 2 | 3 | 4; reason: string; quote: string | null }
export type Overall = 'no_hire' | 'leaning_no' | 'leaning_hire' | 'hire';
export interface Scorecard { areas: AreaScore[]; overall: Overall; nextTime: string }
export interface InterviewTests { passed: number; total: number; firstFailure: string | null }

/** Stored as kv `interview:<id>`. */
export interface InterviewRecord {
  id: string;
  slug: string;
  startedAt: string;
  minutes: number;
  transcript: InterviewLine[];
  code: string;
  tests: InterviewTests;
  facts: InterviewFacts;
  scorecard: Scorecard | null;
  attemptId: string;
}

export interface Settings {
  dailyGoal: number;
  importDone: boolean;
  /** How long a mock interview lasts. */
  interviewMinutes: 25 | 35 | 45;
  /** Whether the interviewer speaks its lines out loud. */
  interviewVoice: boolean;
  /** Whether a "Run examples" button shows during a mock interview. */
  interviewRun: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  dailyGoal: 1,
  importDone: false,
  interviewMinutes: 35,
  interviewVoice: true,
  interviewRun: false,
};
