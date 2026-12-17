# Run notes: a sentence for every failed run

**Intent:** every failed Run or Submit leaves a one-to-two sentence note on what Caden got wrong, tagged by kind of mistake. Across problems he can then see which mistakes keep coming back and work on those before an interview, where there is no Run button.

## Why

In an interview you trace the code in your head before anyone runs it. So each failed Run is a mistake that head-tracing should have caught. Today the app records nothing about Runs. The only notes are what he types into the Reflection after Submit, and by then most of the small mistakes along the way are forgotten.

## Goals

- After any Run or Submit that doesn't pass everything, a note is saved for that problem automatically, with no typing.
- A note is one or two plain sentences naming the mistake in his thinking, not just the symptom. Example: "You returned inside the loop, so only the first pair was ever checked." A symptom would be "Example 2 returned [0, 0]."
- Each note gets one tag:
  - pattern
  - edge-case
  - off-by-one
  - too-slow
  - syntax
  - other

  The first five are the Reflection's existing trip tags. `other` covers mistakes that fit none of them.
- He can read a problem's notes on that problem and on the Review sheet. He can also see counts by tag across all problems, plus the latest notes under each tag.
- It works offline: with no model reachable, he still gets a note built from the error itself.

## Non-goals

- Grading him, or showing the notes while he's still solving. They're for looking back.
- Notes for passing runs.
- Editing or deleting notes in this first version.
- Retrying a failed AI note later.

## Anti-goals

These would make it a failure even if it technically worked:

- A note that gives away the solution. The hint rules apply: no Python that solves the problem.
- Run or Submit becoming slower or blocked while the note is written.
- A wrong or vague note stated with confidence ("There was an error in your code").
- Any change to existing notes, Reflections or attempts.

## Approaches

The approach is **A, with B as its fallback**; Caden picked it on Dec 17.

- **A: the local model writes the note.** It uses the same Ollama model and server as the hints. It sees the problem, his code, the failing test or error, and his code from the previous failed run. That lets it name the thinking mistake and notice when he repeats one. The cost is a few seconds per note and needing the server.
- **B: the app writes the note from the error.** It builds a sentence from the result, such as "Line 7: IndexError …" or "Example 2 returned X, expected Y". It's instant and offline, but it only describes the symptom.
- **Rejected: Caden writes them himself.** That is what the Reflection already does, and he asked for it to be automatic.

## Design

1. **When a note is made.** After a Run or Submit where:
   - any test failed, or
   - Python raised an error (including a syntax error), or
   - the run timed out.

   A run that was superseded or cancelled makes no note.
2. **Fallback first, then upgrade.** The app saves the B note at once. It then asks the server for the A note in the background and replaces the B note when the answer arrives. If the server is unreachable or the request fails, the B note stays.
3. **Storage.** Each note is its own kv record keyed `runnote:<slug>:<uuid>`, so the existing sync carries it with no server schema change. Because each key holds one note, two devices can never overwrite each other's notes. The value is:

   ```
   {
     slug, at (ISO), runKind ('run' | 'submit'),
     note, tag,
     source ('ai' | 'auto'),
     failing: { input, expected, actual, error } | null
   }
   ```
4. **Server.** A new route, `POST /api/run-note`.
   - **Request:** `{title, statement, code, previousCode?, failingTest?, error?}`.
   - **Response:** `{note, tag}`.
   - **Prompt:** uses the hint `SYSTEM_RULES` (never write solving code), plus "one or two sentences, name the mistake in their thinking, then a tag from this list". It is not streamed. The server checks the tag against the list (anything else becomes `other`) and caps the note at about 300 characters.
   - **Errors:** 503 when the model is unreachable, the same as hints.
5. **B tags.** The app assigns tags itself:
   - SyntaxError or IndentationError → syntax
   - timed out → too-slow
   - IndexError → off-by-one
   - anything else → other
6. **Where notes show:**
   - **Solve screen:** under "Last time", the notes from his most recent session on that problem.
   - **Reflection after Submit:** "3 runs failed this time", listing their notes. Their tags are pre-ticked in "What tripped you up?", and he can untick them.
   - **Review sheet:** the Notes column shows how many run notes the problem has and the latest one.
   - **Patterns view:** a small section listing counts by tag across all problems, newest first. Tapping a tag lists its notes with the problem names. It goes on the Review sheet screen as my call, because that's where he already looks back.

## Details settled after the builder check (my calls)

1. **Failing test.**
   - The note is about the first failing test.
   - Submit tests are all visible on the results screen already (none are hidden), so sending one to the model leaks nothing he can't already see.
   - If several tests fail, the request includes the count, so the model knows the mistake may be broader.
2. **Previous code.**
   - `previousCode` is the code from the last failed run on this problem since the solve screen opened. It is kept in memory only.
   - It is omitted after a pass and when the screen is first opened.
   - The note value also stores `code`, so that later features can use it. It is not displayed.
3. **Session.** A session runs from opening the solve screen to the next saved attempt or leaving the screen. In stored data, the session is every note made since the problem's previous attempt `createdAt`, or since the beginning if there is none. "This time" in the Reflection means notes since the previous attempt. "Last time" on the Solve screen means notes between the last two attempts.
4. **Upgrade.**
   - The A note overwrites the same key with a newer `updatedAt`. Existing last-write-wins sync handles this.
   - If the app closes mid-request, the B note stays for good, with no retry.
   - If the Reflection is already open when an A note lands, ticks it already made stay as they are.
5. **Cancelled runs.**
   - A run makes no note when `runTests` throws (the SolveScreen catch branch).
   - It also makes no note when it returns `crashed: 'superseded'`.
   - `timedOut: true` counts as a failed run (too-slow), and `crashed` with a Python error counts as a failed run.
6. **Reflection ticks.**
   - Run-note tags pre-tick the Reflection's existing `tags` state. They are saved with the Reflection only if he saves it, which is the same as ticking them himself.
   - `other` has no Reflection tag and is not pre-ticked.
   - Existing saved Reflections are never touched.
7. **Patterns section.**
   - It always shows on the Review sheet screen, above the table, as one row of tag chips with counts, ordered by count.
   - Tapping a chip expands, in place, that tag's notes, newest first, each with its problem name. Tapping again collapses it.
8. **Showing the source.**
   - Auto notes carry a small muted "from the error" label, so a symptom-only note isn't read as the model's judgment.
   - A note waiting for its A version shows "writing a note…" only in the results panel.
9. **Request limits.**
   - Only one run-note request is in flight at a time. While one is running, only the newest waiting request is kept. Older waiting ones stay as their B note.
   - The server timeout is 60 s, matching the hint provider's first-load allowance or less.
10. **Input size.** Code is truncated to 8,000 characters, and the error and actual output to 1,000 characters each, on the client before sending. The server enforces the same caps.
11. **Notes per action.** There is one note per Run or Submit action that fails. A Run followed by a failing Submit makes two notes.

## Constraints

- It must keep working offline (project rule).
- Reference solutions never reach the model or the bundle.
- Phone width (390 px) and reduced motion are the main checks.
- E2E tests run only on the :8001 scratch DB.

## Left to the builder

- Exact copy and layout of the patterns section, following the existing look.
- How many of the latest notes to show in each place.
- How the B sentence is worded for each error type.
