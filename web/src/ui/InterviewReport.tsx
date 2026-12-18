// The write-up after a mock interview. The measured facts (tests, time, talking, and so
// on) come straight from the saved record and always show. The scorecard comes from the
// Mac's model: if the record hasn't been graded yet, the page asks for it once when it
// opens and saves the answer into the record, so it only has to happen once.

import { useEffect, useRef, useState } from 'preact/hooks';
import { useKv } from '../app/hooks';
import { useServices } from '../app/services';
import { OVERALL_WORD, interviewFrom, isGradable, isPythonUnavailable, isUnfinished } from '../interview/records';
import type { AreaName, InterviewFacts, InterviewRecord, Scorecard } from '../domain/types';

type Grading = 'idle' | 'grading' | 'unreachable' | 'unreadable';

const HISTORY_HREF = '#/interviews';

const AREA_NAME: Record<AreaName, string> = {
  problem_solving: 'Problem solving',
  coding: 'Coding',
  communication: 'Communication',
  verification: 'Verification',
};

const GRADE_ERROR: Record<'unreachable' | 'unreadable', string> = {
  unreachable: "The Mac couldn't grade this. Your interview is saved.",
  unreadable: "The model's write-up didn't make sense. Try again.",
};

/** Seconds as m:ss, for example 192 → 3:12. */
export function minSec(sec: number): string {
  const whole = Math.max(0, Math.round(sec));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function InterviewReport({ id }: { id: string }) {
  const kv = useKv();
  if (!kv) return <div class="screen"><p class="muted">Loading…</p></div>;
  const record = interviewFrom(kv.get(`interview:${id}`)?.value);
  if (!record) {
    return (
      <div class="screen empty-state">
        <p>There's no interview with that id.</p>
        <a href={HISTORY_HREF}>Past interviews</a>
      </div>
    );
  }
  return <Report record={record} />;
}

function Report({ record }: { record: InterviewRecord }) {
  const { bundle, store, interview } = useServices();
  const problem = bundle.problems.find((p) => p.slug === record.slug);
  const title = problem?.title ?? record.slug;
  const unfinished = isUnfinished(record);
  const noPython = isPythonUnavailable(record);
  const gradable = isGradable(record);

  // The scorecard just graded here shows straight away, before the store catches up.
  const [fresh, setFresh] = useState<Scorecard | null>(null);
  const [grading, setGrading] = useState<Grading>('idle');
  const [saveFailed, setSaveFailed] = useState(false);
  const scorecard = record.scorecard ?? fresh;
  // Grading takes a while and costs the Mac real work, so it starts at most once per
  // open, however many times this re-renders (the save itself causes one).
  const askedOnOpen = useRef(false);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const grade = async () => {
    setGrading('grading');
    const result = interview
      ? await interview.grade({
          slug: record.slug, title, statement: problem?.statement ?? '', code: record.code,
          transcript: record.transcript, tests: record.tests, facts: record.facts,
        })
      : 'unreachable';
    if (result === 'unreachable' || result === 'unreadable') {
      if (mounted.current) setGrading(result);
      return;
    }
    if (mounted.current) {
      setFresh(result);
      setGrading('idle');
    }
    // Saved even if you've already left: the Mac did the work, so keep what it wrote.
    try {
      await store.putKv(`interview:${record.id}`, { ...record, scorecard: result });
    } catch {
      if (mounted.current) setSaveFailed(true);
    }
  };

  useEffect(() => {
    if (askedOnOpen.current || record.scorecard || !gradable) return;
    askedOnOpen.current = true;
    void grade();
  }, [record.scorecard, gradable]);

  return (
    <div class="screen calm interview-report">
      <header class="report-head">
        <a class="back" href={HISTORY_HREF} aria-label="Back to past interviews">‹</a>
        <div>
          <h1>{title}</h1>
          <p class="muted">{dateOf(record.startedAt)}, {record.minutes} minutes</p>
        </div>
      </header>

      {noPython ? (
        <section class="report-card report-note">
          <p>Python couldn't run the tests on this device, so this interview wasn't graded or counted. Reload the app and try again.</p>
        </section>
      ) : unfinished ? (
        <section class="report-card report-note">
          <h2>Not finished</h2>
          <p>This interview stopped before the tests ran, so it wasn’t graded.</p>
        </section>
      ) : scorecard ? (
        <>
          {saveFailed ? <p class="error-text" role="alert">Couldn't save this write-up on this device.</p> : null}
          <ScorecardView scorecard={scorecard} />
        </>
      ) : grading === 'unreachable' || grading === 'unreadable' ? (
        <section class="report-card report-note" role="status">
          <p>{GRADE_ERROR[grading]}</p>
          <button type="button" class="secondary" onClick={() => void grade()}>Grade it</button>
        </section>
      ) : (
        <section class="report-card report-note" role="status">
          <p class="report-writing">Writing up your interview…</p>
        </section>
      )}

      <section class="report-card">
        <h2>What was measured</h2>
        <Facts record={record} facts={record.facts} />
      </section>

      <TranscriptCard record={record} />

      <section class="report-card">
        <h2>Your code</h2>
        <pre class="report-code">{record.code}</pre>
      </section>
    </div>
  );
}

/** The whole conversation, folded away until asked for. The summary says Show or Hide so it
 *  reads as something to tap, not a heading. */
function TranscriptCard({ record }: { record: InterviewRecord }) {
  const [open, setOpen] = useState(false);
  return (
    <details class="report-card report-transcript" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <span>Transcript</span>
        <span class="report-toggle">{open ? 'Hide' : 'Show'}</span>
      </summary>
      {record.transcript.length === 0 ? <p class="muted">Nothing was said.</p> : (
        <ol class="report-lines">
          {record.transcript.map((line) => (
            <li class={`line line-${line.who}`}>
              <span class="line-who">{line.who === 'you' ? 'You' : 'Interviewer'}, {minSec(line.at)}{line.typed ? ', typed' : ''}</span>
              <p>{line.text}</p>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

function ScorecardView({ scorecard }: { scorecard: Scorecard }) {
  return (
    <section class="report-card report-scorecard">
      <p class="report-overall-label">Overall</p>
      <p class={`report-overall overall-${scorecard.overall}`}>{OVERALL_WORD[scorecard.overall]}</p>
      <ul class="report-areas">
        {scorecard.areas.map((a) => (
          <li>
            <div class="report-area-head">
              <h3>{AREA_NAME[a.area]}</h3>
              <span class="report-score">{a.score}/4</span>
            </div>
            <p>{a.reason}</p>
            {a.quote ? <blockquote>“{a.quote}”</blockquote> : null}
          </li>
        ))}
      </ul>
      <p class="report-next">Next time: {scorecard.nextTime}</p>
    </section>
  );
}

function Facts({ record, facts }: { record: InterviewRecord; facts: InterviewFacts }) {
  const rows: [string, string][] = [
    ['Tests passed', !isGradable(record) ? 'Not run' : `${record.tests.passed}/${record.tests.total}`],
    ['Time used', `${minSec(facts.durationSec)} of ${minSec(record.minutes * 60)}`],
    ['First code', facts.firstCodeSec === null ? 'No code written' : minSec(facts.firstCodeSec)],
    ['Longest silence', minSec(facts.longestSilenceSec)],
    ['Talking', `${Math.round(facts.talkShare * 100)}%`],
    ['Questions asked', String(facts.questionsAsked)],
    ['Complexity stated', facts.complexityStated ? 'Yes' : 'No'],
  ];
  if (facts.ranCode > 0) rows.push(['Runs', String(facts.ranCode)]);
  return (
    <dl class="report-facts">
      {rows.map(([label, value]) => (
        <div>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A start time as a short local date, like "Dec 15, 2026". */
export function dateOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
