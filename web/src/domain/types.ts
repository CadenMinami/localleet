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

/** A short note after an attempt: what tripped you, what you missed, the key idea. */
export interface Reflection {
  tags: TripTag[];
  missed: string;
  keyIdea: string;
}

/** Values where the newest edit wins: `draft:<slug>`, `notes:<slug>`, `due:<slug>`, `settings`,
 *  `rating:<attemptId>` (a rating changed after saving) and `reflect:<attemptId>` (a Reflection). */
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

export interface Settings {
  dailyGoal: number;
  importDone: boolean;
}

export const DEFAULT_SETTINGS: Settings = { dailyGoal: 1, importDone: false };
