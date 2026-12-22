# See which mistakes you repeat

How leetlocal writes a short note after every failed run, and where those notes show up.

In an interview there's no Run button, so every failed run is a mistake worth remembering. You don't type anything: a note is saved for you.

- **When a note is made.** After a Run or Submit where a test failed, Python raised an error, or the run timed out. A run cancelled by a newer one makes no note. A Run and then a failing Submit make two notes.
- **How it's written.** The app saves a plain note from the error straight away, like "Test 2 returned [0, 0], expected [0, 1]." It then asks the model on your Mac for a better one in the background. That note names the mistake in your thinking, and says so if your last failed run since you opened the problem made the same one. It replaces the plain note when it arrives. While it's being written, the results say "Writing a note…". Run and Submit never wait for it.
- **Offline.** If the Mac can't be reached, the plain note stays, with a small "from the error" label so you don't read a symptom as advice. It isn't retried later.
- **Tags.** Each note gets one tag: Didn't see the pattern, Edge case, Off-by-one, Too slow, Syntax / Python, or Other. The plain note picks its own: a syntax or indentation error is Syntax / Python, a timeout is Too slow, an `IndexError` is Off-by-one, and anything else is Other.
- **Where you see them:**
  - **Last time** on the Solve screen lists the notes from your last session on that problem (up to 3, then "+N more").
  - The **Reflection** after Submit says how many runs failed this time and lists their notes. Their tags come pre-ticked under what tripped you up; untick any that don't fit. Other has no tag there, so it ticks nothing.
  - The **Review sheet** shows each problem's run-note count and its newest note.
  - **Mistake patterns**, at the top of the Review sheet, is a row of tags with counts across every problem, most common first. Tap one to see its notes, newest first, with the problem names. Tap it again to close.
- **No answers.** The model gets the same rules as hints: it sees your code and the failure, never the reference solution, and it doesn't write code that solves the problem. Notes are capped at 300 characters.

Notes sync like the rest of your work. Each one is its own record, so two devices never overwrite each other's. You can't edit or delete them yet.

Design detail: [docs/superpowers/specs/2026-12-17-run-notes-design.md](superpowers/specs/2026-12-17-run-notes-design.md) and, for the calmer Solve, Hints, Reflection and Review screens, [docs/superpowers/specs/2026-12-17-calm-solve-design.md](superpowers/specs/2026-12-17-calm-solve-design.md).

[Back to the README](../README.md)
