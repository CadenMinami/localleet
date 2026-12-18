// Past interviews: one row per saved interview, newest first, each opening its report.

import { useKv } from '../app/hooks';
import { useServices } from '../app/services';
import { reportHref } from '../app/router';
import { OVERALL_WORD, interviewsFrom, isGradable, isPythonUnavailable, isUnfinished } from '../interview/records';
import type { InterviewRecord } from '../domain/types';
import { dateOf } from './InterviewReport';

/** The verdict tag on a row: the overall word once graded, or why there isn't one. */
function verdictOf(record: InterviewRecord): string {
  if (isUnfinished(record)) return 'Not finished';
  // Python never ran, so there was nothing to test or grade.
  if (isPythonUnavailable(record)) return 'Not tested';
  return record.scorecard ? OVERALL_WORD[record.scorecard.overall] : 'Not graded';
}

export function InterviewHistory() {
  const { bundle } = useServices();
  const kv = useKv();
  if (!kv) return <div class="screen"><p class="muted">Loading…</p></div>;
  const records = interviewsFrom([...kv.values()]);
  const titleOf = new Map(bundle.problems.map((p) => [p.slug, p.title]));

  return (
    <div class="screen interview-history">
      <header class="report-head">
        <a class="back" href="#/problems" aria-label="Back to problems">‹</a>
        <h1>Past interviews</h1>
      </header>
      {records.length === 0 ? <p class="muted">No interviews yet.</p> : (
        <ul class="problem-list">
          {records.map((r) => (
            <li>
              <a href={reportHref(r.id)}>
                <span class="problem-title">{titleOf.get(r.slug) ?? r.slug}</span>
                <span class="problem-meta">
                  {dateOf(r.startedAt)}{!isGradable(r) ? '' : `, ${r.tests.passed}/${r.tests.total} tests`}
                </span>
                <span class={`status verdict-${r.scorecard?.overall ?? (isUnfinished(r) ? 'unfinished' : 'ungraded')}`}>{verdictOf(r)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
