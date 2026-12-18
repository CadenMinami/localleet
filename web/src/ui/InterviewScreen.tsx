// A mock interview on one problem. It checks the Mac can hear you, runs a short mic
// check, then runs the live interview: you talk (or type) while you code, the
// interviewer answers questions and asks its wrap-up questions out loud, and the clock
// counts down. When it's over, every test runs, the attempt and the interview record
// are saved, and the report opens.
//
// The rules for when the interviewer speaks live in the engine; this screen only feeds
// it what happens (speech heard, code edited, a tick each second) and shows its state.

import { useEffect, useRef, useState } from 'preact/hooks';
import { settingsFrom, useKv } from '../app/hooks';
import { reportHref } from '../app/router';
import { useServices, type InterviewDeps } from '../app/services';
import { InterviewEngine } from '../interview/engine';
import { MicError } from '../interview/capture';
import { PYTHON_UNAVAILABLE } from '../interview/records';
import type { Attempt, InterviewRecord, InterviewTests, Problem, Settings } from '../domain/types';
import type { RunOutcome } from '../runner/client';
import { Editor, type EditorHandle } from './Editor';
import { Examples } from './Examples';
import { KeyRow } from './KeyRow';
import { Markdown } from './Markdown';
import { describeFailure } from './SolveScreen';

type Stage = 'checking' | 'unreachable' | 'nospeech' | 'ready' | 'live';
type Tab = 'problem' | 'code' | 'talk';
type MicState = 'listening' | 'muted' | 'sending';

const TABS: [Tab, string][] = [['problem', 'Problem'], ['code', 'Code'], ['talk', 'Talk']];
const BACK_HREF = '#/problems';
const DRAFT_EVERY_MS = 15_000;
const TICK_MS = 1000;
/** How often to look at whether the interviewer is talking (the speaker can't tell us). */
const MUTED_POLL_MS = 250;
/** The clock turns to its warning look at five minutes left. */
const LOW_SEC = 300;
/** How long to let the interviewer finish its last line before opening the report. */
const LAST_LINE_WAIT_MS = 6000;
/** How long the end waits for speech that is still being written out on the Mac. */
const LAST_SPEECH_WAIT_MS = 10_000;
/** A record that hasn't been tested yet. History reads `total: 0` as "Not finished". */
const NO_TESTS: InterviewTests = { passed: 0, total: 0, firstFailure: null };

const MIC_LABEL: Record<MicState, string> = {
  listening: 'Mic: listening',
  muted: 'Mic: muted while the interviewer talks',
  sending: 'Mic: sending what you said',
};

/** Why the mic check heard nothing back, when the Mac's speech-to-text didn't answer. */
const MIC_CHECK_LOST: Record<'mac' | 'speech', string> = {
  speech: 'Speech-to-text failed on the Mac. The Whisper model may still need to download: run the server once while online.',
  mac: 'Lost the Mac. Is the server running?',
};

const MIC_ERROR: Record<'denied' | 'unsupported', string> = {
  denied: 'The browser blocked the microphone. Allow it for this site and try again.',
  unsupported: "This browser can't record audio here. Use Chrome or Safari on the Mac.",
};

/** The final test run, boiled down for the record. A timeout or crash counts as nothing passing. */
export function testsFrom(result: RunOutcome, problem: Problem): InterviewTests {
  const total = problem.tests?.length ?? 0;
  if (result.timedOut) return { passed: 0, total, firstFailure: 'Time limit exceeded (10 s)' };
  if (result.crashed) return { passed: 0, total, firstFailure: `Python crashed: ${result.crashed}` };
  const failed = result.results.find((r) => !r.passed);
  return {
    passed: result.results.filter((r) => r.passed).length,
    total: result.results.length,
    firstFailure: failed ? describeFailure(failed) : null,
  };
}

/** A crash that reads like Python itself failed to load, not like the user's code. */
const LOAD_FAILURE = /Failed to fetch|pyodide|couldn't start/i;
/** What gets stored when Python never ran: nothing was tested, so nothing counts. */
const PYTHON_DOWN: InterviewTests = { passed: 0, total: 0, firstFailure: PYTHON_UNAVAILABLE };

/** Seconds as m:ss, rounded up so a fresh 35-minute interview reads 35:00. */
function clock(sec: number): string {
  const whole = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

/** The pass count after "Run examples". */
function runSummary(result: RunOutcome): string {
  if (result.timedOut) return 'Time limit exceeded';
  if (result.crashed) return 'Python crashed';
  const passed = result.results.filter((r) => r.passed).length;
  return `${passed} of ${result.results.length} examples passed`;
}

/** Resolves when `p` does, or after `ms`, whichever comes first. */
function atMost(p: Promise<void>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    void p.finally(() => { clearTimeout(timer); resolve(); });
  });
}

export function InterviewScreen({ slug }: { slug: string }) {
  const services = useServices();
  const problem = services.bundle.problems.find((p) => p.slug === slug);
  if (!problem) return <div class="screen empty-state"><p>There is no problem called “{slug}”.</p><a href={BACK_HREF}>Back to problems</a></div>;
  if (!problem.authored) {
    return (
      <div class="screen empty-state">
        <h1>{problem.title}</h1>
        <p>This problem hasn’t been written for leetlocal yet, so it can’t be a mock interview.</p>
        <a href={BACK_HREF}>Back to problems</a>
      </div>
    );
  }
  return <Interview problem={problem} deps={services.interview ?? null} />;
}

function Interview({ problem, deps }: { problem: Problem; deps: InterviewDeps | null }) {
  const { store, runner, today } = useServices();
  const kv = useKv();
  const settings = settingsFrom(kv);
  // The engine's callbacks outlive this render, so they read settings through a ref.
  const settingsRef = useRef<Settings>(settings);
  settingsRef.current = settings;

  const [stage, setStage] = useState<Stage>('checking');
  const [checkTry, setCheckTry] = useState(0);

  // Mic check.
  const [micStarting, setMicStarting] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [micError, setMicError] = useState<'denied' | 'unsupported' | null>(null);
  const [heardText, setHeardText] = useState<string | null>(null);

  // Live interview.
  const [engine, setEngine] = useState<InterviewEngine | null>(null);
  const [, setVersion] = useState(0);
  const [code, setCode] = useState(problem.starter ?? '');
  const [tab, setTab] = useState<Tab>('problem');
  const [seenLines, setSeenLines] = useState(0);
  const [typed, setTyped] = useState('');
  // Why speech isn't getting through right now: the Mac can't be reached, or its speech-to-text broke.
  const [lost, setLost] = useState<'mac' | 'speech' | null>(null);
  const [sending, setSending] = useState(0);
  const [muted, setMuted] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [running, setRunning] = useState(false);
  const [runText, setRunText] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const mounted = useRef(true);
  const capture = useRef<{ stop(): void } | null>(null);
  const engineRef = useRef<InterviewEngine | null>(null);
  const codeRef = useRef(code);
  const editor = useRef<EditorHandle | null>(null);
  const transcriptEnd = useRef<HTMLLIElement | null>(null);
  // The record's fixed parts, set when the interview starts.
  const session = useRef<{ id: string; startedAt: string; minutes: number } | null>(null);
  // Set once the interview has ended, so drafts stop.
  const ended = useRef(false);
  // Set once the finished record is built. Speech still being written out when the interview
  // ends keeps reaching the transcript until then, so your last answer isn't lost.
  const recordBuilt = useRef(false);
  // Transcriptions still on their way back from the Mac, so the end can wait for them.
  const pending = useRef(new Set<Promise<unknown>>());
  // The final test results and the stored attempt, kept so a failed save can be retried
  // without running the tests or storing the attempt twice.
  /** The final run. `counted` is false when Python never ran, so no attempt is stored. */
  const finalTests = useRef<{ tests: InterviewTests; passed: boolean; code: string; counted: boolean } | null>(null);
  const savedAttempt = useRef<Attempt | null>(null);
  // Whether the finished record (the one pointing at the attempt) is stored.
  const recordSaved = useRef(false);
  // Set while a save runs, so a double tap on Try again can't store two attempts.
  const savingNow = useRef(false);
  const lastSay = useRef<Promise<void>>(Promise.resolve());
  const runningNow = useRef(false);

  // Ask the Mac whether speech is set up (again on Retry).
  useEffect(() => {
    let live = true;
    setStage('checking');
    if (!deps) {
      setStage('unreachable');
      return;
    }
    void deps.status().then((status) => {
      if (!live) return;
      if (status === 'unreachable') setStage('unreachable');
      else setStage(status.speech ? 'ready' : 'nospeech');
    });
    void runner.warmUp().catch(() => undefined);
    return () => { live = false; };
  }, [checkTry]);

  // Leaving the screen lets go of the mic and the voice. An interview left before the
  // end is kept as a draft, so the history can show it as not finished. One that ended
  // but whose record failed to save is written as it stands, with its real test results.
  useEffect(() => () => {
    mounted.current = false;
    capture.current?.stop();
    capture.current = null;
    deps?.speaker.cancel();
    saveDraft();
    saveFinishedOnLeave();
  }, []);

  /** One finished sentence from the mic: write it out, then hand it to the mic check or the engine. */
  const onSegment = async (audio: Float32Array, durationSec: number) => {
    // Once you've left, no audio goes to the Mac at all.
    if (!deps || !mounted.current || recordBuilt.current) return;
    setSending((n) => n + 1);
    let text: string;
    const request = deps.transcribe(audio);
    pending.current.add(request);
    try {
      text = await request;
    } catch {
      text = 'unreachable';
    } finally {
      pending.current.delete(request);
      setSending((n) => n - 1);
    }
    if (!mounted.current || recordBuilt.current) return;
    if (text === 'unreachable' || text === 'unavailable') {
      setLost(text === 'unavailable' ? 'speech' : 'mac');
      return;
    }
    setLost(null);
    const clean = text.trim();
    if (!clean) return;
    if (engineRef.current) engineRef.current.heard(clean, durationSec);
    else setHeardText(clean);
  };

  const startMic = async () => {
    if (!deps || micStarting || capture.current) return;
    setMicStarting(true);
    setMicError(null);
    try {
      const started = await deps.startCapture((audio, sec) => void onSegment(audio, sec), () => deps.speaker.speaking);
      if (!mounted.current) {
        started.stop();
        return;
      }
      capture.current = started;
      setMicOn(true);
    } catch (err) {
      setMicError(err instanceof MicError ? err.reason : 'unsupported');
    } finally {
      setMicStarting(false);
    }
  };

  /** The record as it stands now. */
  const recordNow = (tests: InterviewTests, attemptId: string, finalCode: string): InterviewRecord | null => {
    const e = engineRef.current;
    const s = session.current;
    if (!e || !s) return null;
    return {
      id: s.id, slug: problem.slug, startedAt: s.startedAt, minutes: s.minutes,
      transcript: e.transcript, code: finalCode, tests, facts: e.facts(), scorecard: null, attemptId,
    };
  };

  /** Saves the unfinished interview, so a closed tab doesn't lose it. */
  function saveDraft() {
    if (ended.current) return;
    const draft = recordNow(NO_TESTS, '', codeRef.current);
    if (draft) void store.putKv(`interview:${draft.id}`, draft).catch(() => {});
  }

  /** On leaving: if the finished record wasn't stored (a save failed), store it. That needs the
   *  attempt it points at, unless Python never ran, in which case there is no attempt. */
  function saveFinishedOnLeave() {
    const done = finalTests.current;
    const attempt = savedAttempt.current;
    if (!done || (done.counted && !attempt) || recordSaved.current || savingNow.current) return;
    const record = recordNow(done.tests, attempt?.id ?? '', done.code);
    if (record) void store.putKv(`interview:${record.id}`, record).catch(() => {});
  }

  const begin = () => {
    if (!deps || engineRef.current) return;
    const minutes = settingsRef.current.interviewMinutes;
    const e = new InterviewEngine({
      say: (text) => {
        // A reply that lands after you've left the screen stays quiet.
        if (!mounted.current) return;
        lastSay.current = deps.speaker.say(text, settingsRef.current.interviewVoice).catch(() => {});
      },
      askTurn: (mode, question) => deps.turn({
        mode, title: problem.title, statement: problem.statement ?? '', constraints: problem.constraints ?? [],
        code: codeRef.current, transcript: engineRef.current?.transcript ?? [],
        ...(question !== undefined ? { question } : {}),
      }),
      now: () => Date.now(),
    }, { minutes, starter: problem.starter ?? '' });
    session.current = { id: crypto.randomUUID(), startedAt: new Date().toISOString(), minutes };
    engineRef.current = e;
    // A first draft straight away, so even a tab closed in the first seconds is kept.
    saveDraft();
    setEngine(e);
    setStage('live');
  };

  // Keep the screen in step with the engine, and finish once it says so.
  useEffect(() => {
    if (!engine) return;
    return engine.subscribe(() => {
      setVersion((v) => v + 1);
      if (engine.phase === 'finished') void finish();
    });
  }, [engine]);

  // The clock: the engine does everything time-based on each tick.
  useEffect(() => {
    if (!engine) return;
    const timer = setInterval(() => {
      engine.tick();
      setVersion((v) => v + 1);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [engine]);

  // Drafts: every 15 seconds, and when the tab is closed or hidden for good.
  useEffect(() => {
    if (!engine) return;
    const timer = setInterval(saveDraft, DRAFT_EVERY_MS);
    window.addEventListener('pagehide', saveDraft);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', saveDraft);
    };
  }, [engine]);

  // The mic dot shows "muted" while the interviewer talks; the speaker isn't reactive, so look often.
  useEffect(() => {
    if (!micOn || !deps) return;
    const timer = setInterval(() => setMuted(deps.speaker.speaking), MUTED_POLL_MS);
    return () => clearInterval(timer);
  }, [micOn]);

  const lines = engine?.transcript ?? [];

  // Newest line in view, and lines on the Talk tab count as read once it's open.
  useEffect(() => {
    transcriptEnd.current?.scrollIntoView?.({ block: 'end' });
    if (tab === 'talk' && seenLines !== lines.length) setSeenLines(lines.length);
  }, [lines, tab]);

  /** The end: stop listening, run every test, then save the attempt and the record. */
  async function finish() {
    if (ended.current) return;
    ended.current = true;
    setFinishing(true);
    setConfirmLeave(false);
    // Stopping the mic hands over whatever you were still saying. Give it, and anything
    // else still being written out, a moment to reach the transcript.
    capture.current?.stop();
    capture.current = null;
    await atMost(Promise.allSettled([...pending.current]).then(() => {}), LAST_SPEECH_WAIT_MS);
    const finalCode = codeRef.current;
    // Python failing to load is the device's fault, not yours, so check it loads first.
    const pythonLoads = () => runner.warmUp().then(() => true, () => false);
    let tests: InterviewTests = PYTHON_DOWN;
    if (await pythonLoads()) {
      try {
        const outcome = await runner.runTests(finalCode, problem, 'all');
        // A crash that looks like Python failing to load only counts as that if Python
        // really won't load now; otherwise it's a crash in your code like any other.
        const loadCrash = !outcome.timedOut && !!outcome.crashed && LOAD_FAILURE.test(outcome.crashed) && !(await pythonLoads());
        tests = loadCrash ? PYTHON_DOWN : testsFrom(outcome, problem);
      } catch (err) {
        tests = { passed: 0, total: problem.tests?.length ?? 0, firstFailure: String(err) };
      }
    }
    const passed = tests.total > 0 && tests.passed === tests.total && tests.firstFailure === null;
    finalTests.current = { tests, passed, code: finalCode, counted: tests !== PYTHON_DOWN };
    recordBuilt.current = true;
    await save();
  }

  /** Stores the attempt, then the record that points at it, then opens the report. */
  async function save() {
    const done = finalTests.current;
    const s = session.current;
    if (!done || !s || savingNow.current) return;
    savingNow.current = true;
    setSaveError(false);
    try {
      if (done.counted && !savedAttempt.current) {
        const attempt: Attempt = {
          id: crypto.randomUUID(), problemSlug: problem.slug, deviceId: await store.deviceId(),
          createdAt: new Date().toISOString(), localDay: today(), kind: 'solve', passed: done.passed,
          rating: done.passed ? 'easy' : 'failed', maxHintLevel: 0, code: done.code, dueDay: null,
        };
        await store.addAttempt(attempt);
        savedAttempt.current = attempt;
      }
      const record = recordNow(done.tests, savedAttempt.current?.id ?? '', done.code);
      if (record) await store.putKv(`interview:${s.id}`, record);
      recordSaved.current = true;
    } catch {
      if (mounted.current) setSaveError(true);
      return;
    } finally {
      savingNow.current = false;
    }
    // Everything is saved. If you already left, don't drag you to the report.
    if (!mounted.current) return;
    // Let the interviewer finish its goodbye before the report opens.
    await atMost(lastSay.current, LAST_LINE_WAIT_MS);
    if (mounted.current) location.hash = reportHref(s.id);
  }

  const onCodeChange = (next: string) => {
    codeRef.current = next;
    setCode(next);
    engineRef.current?.edited(next);
  };

  const runExamples = async () => {
    if (runningNow.current) return;
    runningNow.current = true;
    setRunning(true);
    try {
      const result = await runner.runTests(codeRef.current, problem, 'examples');
      setRunText(runSummary(result));
      engineRef.current?.ran();
    } catch {
      setRunText("Python couldn't run the examples");
    } finally {
      runningNow.current = false;
      setRunning(false);
    }
  };

  const sendTyped = (e: Event) => {
    e.preventDefault();
    const text = typed.trim();
    if (!text || !engineRef.current) return;
    engineRef.current.heard(text, 0, true);
    setTyped('');
  };

  const lostLine = lost === 'mac' ? <p class="interview-lost" role="alert">Lost the Mac; your speech isn't being heard.</p>
    : lost === 'speech' ? <p class="interview-lost" role="alert">Speech stopped working on the Mac; your speech isn't being heard.</p>
    : null;

  if (stage === 'checking') {
    return <div class="screen calm interview-gate"><p class="muted">Checking your Mac…</p></div>;
  }
  if (stage === 'unreachable' || stage === 'nospeech') {
    return (
      <div class="screen calm empty-state interview-gate">
        <h1>{problem.title}</h1>
        {stage === 'unreachable'
          ? <p>Mock interviews need your Mac. Start it with make serve, then try again.</p>
          : <p>Speech isn't set up on the Mac. Run <code>.venv/bin/pip install -e '.[speech]'</code> there, then restart the server.</p>}
        <div class="gate-actions">
          <button type="button" class="secondary" onClick={() => setCheckTry((n) => n + 1)}>Retry</button>
          <a href={BACK_HREF}>Back</a>
        </div>
      </div>
    );
  }

  if (stage === 'ready' || !engine) {
    return (
      <div class="screen calm interview-gate">
        <a class="back" href={BACK_HREF} aria-label="Back to problems">‹</a>
        <section class="mic-check" aria-label="Mic check">
          <p class="mic-check-kicker muted">Mock interview · {settings.interviewMinutes} minutes</p>
          <h1>{problem.title}</h1>
          <span class={`difficulty difficulty-${problem.difficulty}`}>{problem.difficulty}</span>
          <p>Talk through your thinking as you code, like a real interview. First, say a sentence so we know the mic works.</p>
          {micError && <p class="error-text" role="alert">{MIC_ERROR[micError]}</p>}
          {heardText ? <p class="mic-heard">I heard: {heardText}</p>
            : micOn ? <p class="muted">Listening… say something.</p> : null}
          {lost && <p class="interview-lost" role="alert">{MIC_CHECK_LOST[lost]}</p>}
          <div class="gate-actions">
            <button type="button" class="secondary" disabled={micStarting || micOn} onClick={() => void startMic()}>Start mic check</button>
            {(micOn || heardText) && (
              <button type="button" class="primary" disabled={!heardText} onClick={begin}>Start interview</button>
            )}
          </div>
        </section>
      </div>
    );
  }

  const remaining = engine.remainingSec;
  const micState: MicState = muted ? 'muted' : sending > 0 ? 'sending' : 'listening';
  const unread = tab !== 'talk' && lines.slice(seenLines).some((l) => l.who === 'interviewer');
  const paneClass = (name: Tab) => `pane pane-${name}${tab === name ? ' is-active' : ''}`;

  return (
    <div class="screen solve calm interview">
      <header class="solve-head">
        <a class="back" href={BACK_HREF} aria-label="End interview"
          onClick={(e) => { e.preventDefault(); if (!finishing) setConfirmLeave(true); }}>‹</a>
        <h1>{problem.title}</h1>
        <span role="timer" aria-label="Time left" class={`interview-clock${remaining <= LOW_SEC ? ' is-low' : ''}`}>{clock(remaining)}</span>
        <span class={`mic-dot is-${micState}`} title={MIC_LABEL[micState]}>
          <span class="visually-hidden">{MIC_LABEL[micState]}</span>
        </span>
      </header>
      {lostLine}

      <div class="solve-tabs" role="tablist" aria-label="Sections">
        {TABS.map(([name, label]) => (
          <button type="button" role="tab" aria-selected={tab === name} class={`tab-${name}${tab === name ? ' is-active' : ''}`}
            onClick={() => setTab(name)}>
            {label}
            {name === 'talk' && unread && <span class="unread-dot" aria-hidden="true" />}
          </button>
        ))}
      </div>

      <div class="solve-body">
        <section class={paneClass('problem')} aria-label="Problem">
          <div class="statement"><Markdown text={problem.statement ?? ''} /></div>
          <Examples problem={problem} />
          {problem.constraints?.length ? (
            <div class="constraints">
              <h2>Constraints</h2>
              <ul>{problem.constraints.map((c) => <li><code>{c}</code></li>)}</ul>
            </div>
          ) : null}
        </section>

        <section class={paneClass('talk')} aria-label="Talk">
          <ol class="transcript" aria-live="polite">
            {lines.length === 0 && <li class="transcript-empty muted">Think out loud. What you say shows up here.</li>}
            {lines.map((line, i) => (
              <li class={`line line-${line.who}`} ref={i === lines.length - 1 ? transcriptEnd : undefined}>
                <span class="line-who">{line.who === 'you' ? (line.typed ? 'You (typed)' : 'You') : 'Interviewer'}</span>
                <p>{line.text}</p>
              </li>
            ))}
          </ol>
          {engine.thinking && <p class="interview-thinking muted" role="status">Interviewer is thinking…</p>}
          <form class="type-instead" onSubmit={sendTyped}>
            <label for="type-instead" class="visually-hidden">Type instead</label>
            <input id="type-instead" type="text" placeholder="Type instead" autocomplete="off" value={typed}
              onInput={(e) => setTyped((e.target as HTMLInputElement).value)} />
            <button type="submit" class="secondary" disabled={!typed.trim()}>Send</button>
          </form>
        </section>

        <section class={paneClass('code')} aria-label="Code editor">
          <Editor value={code} onChange={onCodeChange} handle={editor} />
          <KeyRow editor={editor} />
        </section>
      </div>

      {saveError && <p class="error-text save-error" role="alert">Couldn't save this interview on this device.</p>}
      <div class="action-bar">
        {confirmLeave ? (
          <>
            <span class="confirm-text">End this interview? It won't be graded.</span>
            <button type="button" class="quiet" onClick={() => setConfirmLeave(false)}>Keep going</button>
            <button type="button" class="danger" onClick={() => { location.hash = BACK_HREF; }}>End it</button>
          </>
        ) : finishing ? (
          <>
            <span class="confirm-text">{saveError ? 'Your interview is still here.' : 'Running every test and saving…'}</span>
            {saveError && <button type="button" class="primary" onClick={() => void save()}>Try again</button>}
          </>
        ) : engine.phase === 'live' ? (
          <>
            {settings.interviewRun && (
              <button type="button" class="secondary run" disabled={running} onClick={() => void runExamples()}>
                {running ? 'Running…' : 'Run examples'}
              </button>
            )}
            {runText && <span class="run-summary" role="status">{runText}</span>}
            <span class="spacer" />
            <button type="button" class="primary" onClick={() => engine.done()}>I'm done</button>
          </>
        ) : (
          <>
            <span class="spacer" />
            <button type="button" class="primary" onClick={() => engine.next()}>Next question</button>
          </>
        )}
      </div>
    </div>
  );
}
