// Solving one problem: read it, write code, run the examples, submit against every
// test. A pass is saved straight away (no extra tap) and celebrated; then the
// Reflection screen lets you change how it felt and note what tripped you up.

import { useEffect, useRef, useState } from 'preact/hooks';
import { ratingOverridesFrom, settingsFrom, useAttempts, useKv } from '../app/hooks';
import { interviewHref } from '../app/router';
import { useServices } from '../app/services';
import { suggestedRating } from '../domain/schedule';
import { solvesPerDay, streakState } from '../domain/streak';
import { attemptXp } from '../domain/xp';
import type { Attempt, HintLevel, Problem, Rating, TestResult } from '../domain/types';
import type { RunOutcome } from '../runner/client';
import { failedRun, runNotesFrom } from '../notes/runNotes';
import { Celebration } from './Celebration';
import { Editor, type EditorHandle } from './Editor';
import { Examples } from './Examples';
import { KeyRow } from './KeyRow';
import { LastTime, lastReflection, lastSessionNotes, latestSolve } from './LastTime';
import { Markdown } from './Markdown';
import { Reflection } from './Reflection';
import { Visualizer } from './visualizer/Visualizer';

type Tab = 'problem' | 'code' | 'visualize' | 'results' | 'hints';
type LeftTab = 'problem' | 'visualize' | 'hints';
type RunKind = 'run' | 'submit';

const DRAFT_SAVE_MS = 500;
const WIDE_QUERY = '(min-width: 900px)';
const TAB_LABELS: [Tab, string][] = [
  ['problem', 'Problem'], ['code', 'Code'], ['visualize', 'Visualize'], ['results', 'Results'], ['hints', 'Hints'],
];
// On a wide screen the left-column tabs come first and Code sits on the right.
// (Results is hidden there by the CSS: it always sits under the code.)
const WIDE_TAB_LABELS: [Tab, string][] = [
  ['problem', 'Problem'], ['visualize', 'Visualize'], ['hints', 'Hints'], ['code', 'Code'], ['results', 'Results'],
];

export interface HintSlotProps {
  problem: Problem;
  code: string;
  failingTest: string | null;
  onLevelShown: (level: HintLevel) => void;
}

interface Props {
  slug: string;
  /** The hint panel, supplied by the app so this screen works without a server. */
  renderHints?: (props: HintSlotProps) => preact.ComponentChildren;
}

/** A failed test in three short lines: what went in, what was wanted, what came out. */
export function describeFailure(r: TestResult): string {
  return `Input: ${r.input}\nExpected: ${r.expected}\nGot: ${r.error ?? r.actual}`;
}

export function SolveScreen({ slug, renderHints }: Props) {
  const { bundle, store, runner, runNoter, today } = useServices();
  const problem = bundle.problems.find((p) => p.slug === slug);

  const [code, setCode] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('problem');
  // Wide screens show two columns at once: Problem, Visualize or Hints on the left,
  // and the code with its results always on the right. This remembers what the
  // left column showed last, so Run (which picks Results) leaves it alone.
  const [leftTab, setLeftTab] = useState<LeftTab>('problem');
  const wide = useWide();
  // The line the Visualize animation is on, to mark in the editor on wide screens.
  const [runLine, setRunLine] = useState<number | null>(null);
  const [running, setRunning] = useState<RunKind | null>(null);
  const [outcome, setOutcome] = useState<{ kind: RunKind; result: RunOutcome } | null>(null);
  const [pythonError, setPythonError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Attempt | null>(null);
  // True between a passing save and the celebration being dismissed.
  const [celebrating, setCelebrating] = useState(false);
  const attempts = useAttempts();
  const kv = useKv();
  const [confirmGiveUp, setConfirmGiveUp] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [maxHint, setMaxHint] = useState<HintLevel>(0);
  const editor = useRef<EditorHandle | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set while an attempt is being stored, so a double tap can't store two.
  const saving = useRef(false);
  // Set while tests run. The `running` state only updates on the next render,
  // so a second quick click could slip past it; this ref can't.
  const runningNow = useRef(false);
  // The code from the last failed run on this problem since the screen opened, so the
  // run note can say what changed. Kept in memory only; a pass clears it.
  const previousCode = useRef<string | null>(null);
  // Whether a run note is still being written. The noter isn't reactive, so it tells us.
  const [notePending, setNotePending] = useState(() => runNoter?.pending() ?? false);
  useEffect(() => runNoter?.subscribe(() => setNotePending(runNoter.pending())), [runNoter]);

  // Load a saved draft if there is one; otherwise start from the blank starter code.
  useEffect(() => {
    if (!problem?.authored) return;
    void store.getKv<string | null>(`draft:${slug}`).then((draft) => setCode(typeof draft === 'string' ? draft : problem.starter ?? ''));
    void runner.warmUp().catch((err) => setPythonError(String(err)));
    previousCode.current = null;
  }, [slug]);

  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current); }, []);

  if (!problem) return <div class="screen empty-state"><p>There is no problem called “{slug}”.</p><a href="#/">Back to the path</a></div>;
  if (!problem.authored) {
    return (
      <div class="screen empty-state">
        <h1>{problem.title}</h1>
        <p>This problem hasn’t been written for leetlocal yet. You can still try it on LeetCode.</p>
        <a href={problem.url} target="_blank" rel="noreferrer">Open on LeetCode</a>
      </div>
    );
  }

  const onCodeChange = (next: string) => {
    setCode(next);
    // The editor drops its mark on any edit; forget the line too, so the same
    // line number coming back later still marks it again.
    setRunLine(null);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void store.putKv(`draft:${slug}`, next), DRAFT_SAVE_MS);
  };

  /** Switch tabs, and remember the choice for the left column on wide screens. */
  const pick = (name: Tab) => {
    setTab(name);
    if (name === 'problem' || name === 'visualize' || name === 'hints') setLeftTab(name);
  };

  const run = async (kind: RunKind) => {
    if (code === null || running || runningNow.current) return;
    runningNow.current = true;
    setRunning(kind);
    pick('results');
    let passedAll = false;
    try {
      const result = await runner.runTests(code, problem, kind === 'run' ? 'examples' : 'all');
      setOutcome({ kind, result });
      noteRun(kind, code, result);
      passedAll = kind === 'submit' && !result.timedOut && result.results.length > 0 && result.results.every((r) => r.passed);
    } catch (err) {
      setPythonError(String(err));
    } finally {
      runningNow.current = false;
      setRunning(null);
    }
    // A pass is saved right away, rated from the hints used; the Reflection lets them change it.
    if (passedAll) await record(true, suggestedRating(maxHint));
  };

  /** Leaves a note on a failed run (without waiting for it), and tracks the code it
   *  failed with. A run cancelled by a newer one counts as neither a pass nor a fail. */
  const noteRun = (kind: RunKind, ran: string, result: RunOutcome) => {
    if (!result.timedOut && result.crashed === 'superseded') return;
    if (!failedRun(result)) {
      previousCode.current = null;
      return;
    }
    void runNoter?.record({
      slug, title: problem.title, statement: problem.statement ?? '', code: ran,
      previousCode: previousCode.current, runKind: kind, outcome: result,
    });
    previousCode.current = ran;
  };

  const record = async (passed: boolean, chosen: Rating) => {
    if (saving.current) return;
    saving.current = true;
    setSaveError(false);
    let attempt: Attempt;
    try {
      attempt = {
        id: crypto.randomUUID(), problemSlug: slug, deviceId: await store.deviceId(), createdAt: new Date().toISOString(),
        localDay: today(), kind: 'solve', passed, rating: chosen, maxHintLevel: maxHint, code: code ?? '', dueDay: null,
      };
      await store.addAttempt(attempt);
    } catch {
      // Nothing was stored: say so, and let them submit or give up again.
      saving.current = false;
      setSaveError(true);
      return;
    }
    // The attempt is stored, so from here on it counts and can't be stored twice.
    // Clearing the draft is a nicety; if it fails the redo just opens with old code.
    if (saveTimer.current) clearTimeout(saveTimer.current);
    await store.putKv(`draft:${slug}`, null).catch(() => {});
    setConfirmGiveUp(false);
    setCelebrating(passed);
    setSaved(attempt);
  };

  // A pass gets its moment first: what it earned, the streak, and today's goal.
  if (saved && celebrating) {
    // The store refresh may or may not include the new attempt yet, so add it and
    // drop any copy by id.
    const all = [...(attempts ?? []).filter((a) => a.id !== saved.id), saved];
    const day = today();
    const passedCount = outcome && !outcome.result.timedOut ? outcome.result.results.length : 0;
    return (
      <Celebration
        xp={attemptXp(saved, problem.difficulty)}
        streak={streakState(all, settingsFrom(kv).dailyGoal, day).current}
        goal={{ done: solvesPerDay(all).get(day) ?? 0, target: settingsFrom(kv).dailyGoal }}
        title={problem.title}
        passedText={`${passedCount} of ${passedCount} tests`}
        onDone={() => setCelebrating(false)}
      />
    );
  }

  // Once saved, the attempt is done: reflect on it, then back to the path.
  if (saved) {
    return (
      <div class="screen reflect-screen">
        <Reflection attempt={saved} ratingFixed={!saved.passed} onContinue={() => { location.hash = '#/'; }} />
      </div>
    );
  }

  const results = outcome && !outcome.result.timedOut ? outcome.result.results : [];
  // What you wrote after your last real try at this problem, if anything.
  const last = attempts ? lastReflection(attempts, slug, kv) : null;
  // Notes left by failed runs in your last session on it. With no reflection to show,
  // the card is dated from the newest attempt instead.
  const lastNotes = attempts && kv ? lastSessionNotes(attempts, slug, runNotesFrom([...kv.values()], slug)) : [];
  const newestSolve = attempts ? latestSolve(attempts, slug) : undefined;
  const firstFailure = results.find((r) => !r.passed) ?? null;

  // The Visualize pane is in sight when its tab is picked on a phone, or when it is
  // the left column on a wide screen.
  const visualizeShown = wide ? leftTab === 'visualize' : tab === 'visualize';
  // Beside the editor, the editor itself marks the running line; on a phone the
  // player keeps its own code strip, since the editor is on another tab.
  const highlightLine = wide && visualizeShown ? runLine : null;
  const paneClass = (name: Tab) => `pane pane-${name}${tab === name ? ' is-active' : ''}${leftTab === name ? ' is-left-active' : ''}`;

  return (
    <div class="screen solve calm">
      <header class="solve-head">
        <a class="back" href="#/" aria-label="Back to the path">‹</a>
        <h1>{problem.title}</h1>
        <span class={`difficulty difficulty-${problem.difficulty}`}>{problem.difficulty}</span>
        {/* Short on a phone so the title keeps its room; the full words on wider screens. */}
        <a class="head-link quiet" href={interviewHref(problem.slug)} aria-label="Mock interview">
          <span class="head-link-short" aria-hidden="true">Interview</span>
          <span class="head-link-long" aria-hidden="true">Mock interview</span>
        </a>
      </header>

      <div class="solve-tabs" role="tablist" aria-label="Sections">
        {(wide ? WIDE_TAB_LABELS : TAB_LABELS).map(([name, label]) => (
          <button type="button" role="tab" aria-selected={tab === name} class={`tab-${name}${tab === name ? ' is-active' : ''}${name === leftTab ? ' is-left' : ''}${name === 'code' ? ' is-right' : ''}`}
            onClick={() => pick(name)}>
            {label}
          </button>
        ))}
      </div>

      <div class="solve-body">
        <section class={paneClass('problem')} aria-label="Problem">
          {last ? (
            <LastTime attempt={last.attempt} reflection={last.reflection} rating={last.rating}
                      notes={lastNotes} notesAttempt={newestSolve} />
          ) : newestSolve && lastNotes.length > 0 ? (
            <LastTime attempt={newestSolve} reflection={null} notes={lastNotes}
                      rating={ratingOverridesFrom(kv)[newestSolve.id] ?? newestSolve.rating} />
          ) : null}
          <div class="statement"><Markdown text={problem.statement ?? ''} /></div>
          <Examples problem={problem} />
          {problem.constraints?.length ? (
            <div class="constraints">
              <h2>Constraints</h2>
              <ul>{problem.constraints.map((c) => <li><code>{c}</code></li>)}</ul>
            </div>
          ) : null}
          <p class="source"><a href={problem.url} target="_blank" rel="noreferrer">Original on LeetCode</a></p>
        </section>

        <section class={paneClass('hints')} aria-label="Hints">
          {renderHints ? renderHints({
            problem, code: code ?? '', failingTest: firstFailure ? describeFailure(firstFailure) : null,
            onLevelShown: (level) => setMaxHint((m) => (level > m ? level : m)),
          }) : <p class="muted">Hints need your Mac.</p>}
        </section>

        <section class={paneClass('code')} aria-label="Code editor">
          {code === null ? <p class="muted">Loading…</p> : <Editor value={code} onChange={onCodeChange} handle={editor} highlightLine={highlightLine} />}
          <KeyRow editor={editor} />
        </section>

        <section class={paneClass('visualize')} aria-label="Visualize">
          {code === null ? <p class="muted">Loading…</p> : <Visualizer problem={problem} code={code} runner={runner} active={visualizeShown} busy={!!running}
            showCode={!wide} onLine={wide ? setRunLine : undefined} />}
        </section>

        <section class={paneClass('results')} aria-label="Results" aria-live="polite">
          <Results running={running} outcome={outcome} pythonError={pythonError} />
          {!running && outcome && notePending && <p class="muted">Writing a note…</p>}
        </section>
      </div>

      {saveError && <p class="error-text save-error" role="alert">Couldn't save this attempt on this device. Try again.</p>}
      <div class="action-bar">
        {confirmGiveUp ? (
          <>
            <span class="confirm-text">Count this attempt as failed?</span>
            <button type="button" class="quiet" onClick={() => setConfirmGiveUp(false)}>Keep trying</button>
            <button type="button" class="danger" onClick={() => void record(false, 'failed')}>Yes, count it as failed</button>
          </>
        ) : (
          <>
            <button type="button" class="quiet" onClick={() => setConfirmGiveUp(true)}>Give up</button>
            <span class="spacer" />
            <button type="button" class="secondary run" disabled={!!running || code === null} onClick={() => void run('run')}>
              {running === 'run' ? 'Running…' : 'Run'}
            </button>
            <button type="button" class="primary" disabled={!!running || code === null} onClick={() => void run('submit')}>
              {running === 'submit' ? 'Submitting…' : 'Submit'}
            </button>
          </>
        )}
      </div>

    </div>
  );
}

/** True when the two-column layout is on (matches the 900px breakpoint in app.css). */
function isWide(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(WIDE_QUERY).matches;
}

/** isWide(), kept up to date as the window is resized or the phone turned. */
function useWide(): boolean {
  const [wide, setWide] = useState(isWide);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(WIDE_QUERY);
    const update = () => setWide(query.matches);
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return wide;
}

function Results({ running, outcome, pythonError }: {
  running: RunKind | null;
  outcome: { kind: RunKind; result: RunOutcome } | null;
  pythonError: string | null;
}) {
  if (pythonError) return <p class="error-text">Python couldn’t start on this device ({pythonError}). Reload the app to try again.</p>;
  if (running) return <p class="muted">{running === 'run' ? 'Running the examples…' : 'Running every test…'}</p>;
  if (!outcome) return <p class="muted">Run checks the examples. Submit checks every test.</p>;
  if (outcome.result.timedOut) {
    return (
      <div class="timeout">
        <h2>Time limit exceeded (10 s)</h2>
        <p class="muted">Your code ran for too long. Look for a loop or a recursion that never ends.</p>
      </div>
    );
  }
  if (outcome.result.crashed) {
    return (
      <div class="timeout">
        <h2>Python crashed</h2>
        <p class="muted">Usually this means recursion went deeper than the browser can handle. Try a bottom-up loop or an explicit stack instead. Python has been restarted, so you can run again.</p>
      </div>
    );
  }
  const results = outcome.result.results;
  const passed = results.filter((r) => r.passed).length;
  const ordered = [...results.filter((r) => !r.passed), ...results.filter((r) => r.passed)];
  return (
    <div class="results">
      <h2 class={passed === results.length ? 'all-passed' : 'some-failed'}>
        {passed} of {results.length} passed{outcome.kind === 'submit' ? ' (every test)' : ' (examples)'}
      </h2>
      <ol class="test-list">
        {ordered.map((r) => (
          <li class={r.passed ? 'test passed' : 'test failed'}>
            <details open={!r.passed && r === ordered[0]}>
              <summary>{r.passed ? 'Passed' : r.error ? 'Error' : 'Wrong answer'}: test {r.index + 1}</summary>
              <dl>
                <dt>Input</dt><dd><code>{r.input}</code></dd>
                <dt>Expected</dt><dd><code>{r.expected}</code></dd>
                {r.error ? <><dt>Error</dt><dd><code class="error-text">{r.error}</code></dd></> : <><dt>Your output</dt><dd><code>{r.actual}</code></dd></>}
                {r.stdout ? <><dt>Printed</dt><dd><pre>{r.stdout}</pre></dd></> : null}
              </dl>
            </details>
          </li>
        ))}
      </ol>
    </div>
  );
}
