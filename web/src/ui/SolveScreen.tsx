// Solving one problem: read it, write code, run the examples, submit against every
// test, then say how it felt so the review schedule knows when to bring it back.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useAttempts } from '../app/hooks';
import { useServices } from '../app/services';
import { addDays, reviewState } from '../domain/schedule';
import type { Attempt, HintLevel, Problem, Rating, TestResult } from '../domain/types';
import type { RunOutcome } from '../runner/client';
import { Editor, type EditorHandle } from './Editor';
import { KeyRow } from './KeyRow';
import { Markdown } from './Markdown';

type Tab = 'problem' | 'code' | 'results' | 'hints';
type RunKind = 'run' | 'submit';

const DRAFT_SAVE_MS = 500;
const TAB_LABELS: [Tab, string][] = [['problem', 'Problem'], ['code', 'Code'], ['results', 'Results'], ['hints', 'Hints']];

const RATINGS: { rating: Rating; label: string; when: string }[] = [
  { rating: 'easy', label: 'Easy', when: 'In a week+' },
  { rating: 'shaky', label: 'Shaky', when: 'In 3 days' },
  { rating: 'failed', label: 'Failed', when: 'Tomorrow' },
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

function describeFailure(r: TestResult): string {
  return `Input: ${r.input}\nExpected: ${r.expected}\nGot: ${r.error ?? r.actual}`;
}

export function SolveScreen({ slug, renderHints }: Props) {
  const { bundle, store, runner, today } = useServices();
  const problem = bundle.problems.find((p) => p.slug === slug);
  const attempts = useAttempts();

  const [code, setCode] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('problem');
  const [running, setRunning] = useState<RunKind | null>(null);
  const [outcome, setOutcome] = useState<{ kind: RunKind; result: RunOutcome } | null>(null);
  const [pythonError, setPythonError] = useState<string | null>(null);
  const [rating, setRating] = useState<'asking' | null>(null);
  const [saved, setSaved] = useState<Attempt | null>(null);
  const [confirmGiveUp, setConfirmGiveUp] = useState(false);
  const [maxHint, setMaxHint] = useState<HintLevel>(0);
  const [showPast, setShowPast] = useState(false);
  const editor = useRef<EditorHandle | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load a saved draft if there is one; otherwise start from the blank starter code.
  useEffect(() => {
    if (!problem?.authored) return;
    void store.getKv<string | null>(`draft:${slug}`).then((draft) => setCode(typeof draft === 'string' ? draft : problem.starter ?? ''));
    void runner.warmUp().catch((err) => setPythonError(String(err)));
  }, [slug]);

  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current); }, []);

  const pastAttempts = useMemo(
    () => (attempts ?? []).filter((a) => a.problemSlug === slug && a.kind === 'solve' && a.code).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    [attempts, slug],
  );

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
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void store.putKv(`draft:${slug}`, next), DRAFT_SAVE_MS);
  };

  const run = async (kind: RunKind) => {
    if (code === null || running) return;
    setRunning(kind);
    setTab('results');
    try {
      const result = await runner.runTests(code, problem, kind === 'run' ? 'examples' : 'all');
      setOutcome({ kind, result });
      if (kind === 'submit' && !result.timedOut && result.results.length > 0 && result.results.every((r) => r.passed)) {
        setRating('asking');
      }
    } catch (err) {
      setPythonError(String(err));
    } finally {
      setRunning(null);
    }
  };

  const record = async (passed: boolean, chosen: Rating) => {
    const attempt: Attempt = {
      id: crypto.randomUUID(), problemSlug: slug, deviceId: await store.deviceId(), createdAt: new Date().toISOString(),
      localDay: today(), kind: 'solve', passed, rating: chosen, maxHintLevel: maxHint, code: code ?? '', dueDay: null,
    };
    await store.addAttempt(attempt);
    await store.putKv(`draft:${slug}`, null);
    setRating(null);
    setConfirmGiveUp(false);
    setSaved(attempt);
  };

  const results = outcome && !outcome.result.timedOut ? outcome.result.results : [];
  const firstFailure = results.find((r) => !r.passed) ?? null;
  // The store refresh may already include the saved attempt; count it once.
  const nextDue = saved && attempts
    ? reviewState([...attempts.filter((a) => a.problemSlug === slug && a.id !== saved.id), saved], null).dueDay
    : null;

  const leftTab: Tab = tab === 'hints' ? 'hints' : 'problem';
  const paneClass = (name: Tab) => `pane pane-${name}${tab === name ? ' is-active' : ''}${leftTab === name ? ' is-left-active' : ''}`;

  return (
    <div class="screen solve">
      <header class="solve-head">
        <a class="back" href="#/" aria-label="Back to the path">‹</a>
        <h1>{problem.title}</h1>
        <span class={`difficulty difficulty-${problem.difficulty}`}>{problem.difficulty}</span>
      </header>

      <div class="solve-tabs" role="tablist" aria-label="Sections">
        {TAB_LABELS.map(([name, label]) => (
          <button type="button" role="tab" aria-selected={tab === name} class={`tab-${name}${tab === name ? ' is-active' : ''}${name === leftTab ? ' is-left' : ''}`} onClick={() => setTab(name)}>
            {label}
          </button>
        ))}
      </div>

      <div class="solve-body">
        <section class={paneClass('problem')} aria-label="Problem">
          <div class="statement"><Markdown text={problem.statement ?? ''} /></div>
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
          {code === null ? <p class="muted">Loading…</p> : <Editor value={code} onChange={onCodeChange} handle={editor} />}
          <KeyRow editor={editor} />
        </section>

        <section class={paneClass('results')} aria-label="Results" aria-live="polite">
          <Results running={running} outcome={outcome} pythonError={pythonError} />
        </section>
      </div>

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
            <button type="button" class="secondary" disabled={!!running || code === null} onClick={() => void run('run')}>
              {running === 'run' ? 'Running…' : 'Run'}
            </button>
            <button type="button" class="primary" disabled={!!running || code === null} onClick={() => void run('submit')}>
              {running === 'submit' ? 'Submitting…' : 'Submit'}
            </button>
          </>
        )}
      </div>

      {rating === 'asking' && (
        <div class="sheet" role="dialog" aria-label="How did that feel?">
          <h2>All tests passed. How did that feel?</h2>
          <div class="rating-options">
            {RATINGS.map((r) => (
              <button type="button" class={`rating rating-${r.rating}${maxHint === 3 && r.rating === 'failed' ? ' is-suggested' : ''}`}
                      onClick={() => void record(true, r.rating)}>
                <span class="rating-label">{r.label}</span>
                <span class="rating-when">{r.when}</span>
              </button>
            ))}
          </div>
          {maxHint === 3 && <p class="muted">You used the full outline, so Failed is suggested. Pick whatever is true.</p>}
        </div>
      )}

      {saved && (
        <div class="sheet" role="dialog" aria-label="Saved">
          <h2>{saved.passed ? 'Saved.' : 'Counted as failed.'} {nextDue ? `Back on ${formatDay(nextDue, today())}.` : ''}</h2>
          <div class="sheet-actions">
            <a class="button primary" href="#/">Back to the path</a>
            {saved.passed && pastAttempts.length > 1 && (
              <button type="button" class="secondary" onClick={() => setShowPast((v) => !v)}>
                {showPast ? 'Hide past solutions' : 'Compare with past solutions'}
              </button>
            )}
            <button type="button" class="quiet" onClick={() => setSaved(null)}>Stay here</button>
          </div>
          {showPast && (
            <ol class="past">
              {pastAttempts.filter((a) => a.id !== saved.id).map((a) => (
                <li><p class="muted">{a.localDay}, rated {a.rating}</p><pre>{a.code}</pre></li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

function formatDay(day: string, today: string): string {
  if (day === addDays(today, 1)) return 'tomorrow';
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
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
        <p class="muted">Your code ran for too long. Look for a loop that never ends.</p>
      </div>
    );
  }
  if (outcome.result.crashed) {
    return (
      <div class="timeout">
        <h2>Python crashed</h2>
        <p class="muted">Usually this means recursion went too deep. Try an explicit stack, or a smaller recursion limit. Python has been restarted, so you can run again.</p>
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
