// The mistake patterns row on the review sheet: one chip per kind of mistake your failed
// runs were tagged with, counted across every problem, so the ones that keep coming back
// stand out. Tapping a chip opens that tag's notes right below it, newest first.

import { useState } from 'preact/hooks';
import { TRIP_TAGS, type RunNote, type RunNoteTag } from '../domain/types';
import { RunNoteText } from './LastTime';

/** A tag's readable name: the same words as the Reflection's tags, plus "Other". */
function tagLabel(tag: RunNoteTag): string {
  return TRIP_TAGS.find((t) => t.tag === tag)?.label ?? 'Other';
}

interface Props {
  /** Every run note, newest first. */
  notes: RunNote[];
  /** A problem's title from its slug. */
  titleOf: (slug: string) => string;
}

export function Patterns({ notes, titleOf }: Props) {
  const [open, setOpen] = useState<RunNoteTag | null>(null);

  // Notes grouped by tag. A Map keeps first-seen order, and the sort below is stable,
  // so tags with the same count stay in a steady order.
  const byTag = new Map<RunNoteTag, RunNote[]>();
  for (const n of notes) byTag.set(n.tag, [...(byTag.get(n.tag) ?? []), n]);
  const groups = [...byTag].sort((a, b) => b[1].length - a[1].length);

  return (
    <section class="patterns" aria-label="Mistake patterns">
      <h2>Mistake patterns</h2>
      {groups.length === 0 ? (
        <p class="muted">No failed runs yet. Their notes are counted here by kind of mistake.</p>
      ) : (<>
        <div class="pattern-chips">
          {groups.map(([tag, list]) => (
            <button type="button" class={`pattern-chip${open === tag ? ' is-open' : ''}`}
                    aria-expanded={open === tag} aria-controls={open === tag ? `pattern-${tag}` : undefined}
                    onClick={() => setOpen((o) => (o === tag ? null : tag))}>
              {tagLabel(tag)} · {list.length}
            </button>
          ))}
        </div>
        {open && byTag.has(open) && (
          <ul class="pattern-notes" id={`pattern-${open}`}>
            {byTag.get(open)!.map((n) => (
              <li>
                <span class="pattern-problem">{titleOf(n.slug)}</span>
                <span class="pattern-note"><RunNoteText note={n} /></span>
              </li>
            ))}
          </ul>
        )}
      </>)}
    </section>
  );
}
