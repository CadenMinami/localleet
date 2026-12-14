# leetlocal — design

Date: 2026-12-13 · Status: awaiting Caden's approval · Working name: `leetlocal`

## Intent

A private LeetCode-style practice tool Caden runs himself: solve Python problems
on laptop or phone with no connection, get hints (not answers) when stuck, and be
made to redo problems until they stick.

## Goals

- Solve problems end to end with no network: read the problem, write Python, run
  it against tests, see results. Works on both laptop and phone.
- A review sheet that schedules redos, so problems come back until they are solid.
- A guided path through the NeetCode 150, so opening the app answers "what do I
  do next", with a streak and light game elements that reward showing up.
- Start from Caden's real position: about 75 problems already done on neetcode.io.
- An assistant that gives graded hints and never hands over the solution.
- Progress stays in step between laptop and phone.
- Simple, clean UI that is comfortable on a phone, not just tolerable.

## Non-goals (v1)

- Languages other than Python.
- Multiple users, accounts, or login. Tailscale is the only access control.
- Importing problems from leetcode.com or submitting to it.
- Hearts/lives (locking practice works against the goal) and leagues (one user).
- Bringing over old solution code or solve dates. neetcode.io has no export, and
  redos start from blank code anyway.
- Hints while the phone cannot reach the Mac. (Possible later: short pre-written
  hints stored with each problem.)
- Docker or cloud hosting. Ollama cannot use the Mac's GPU from inside a
  container, and one small server does not need one.

## Anti-goals

- An assistant that writes the solution. That defeats the reason for the app.
- A phone experience that is a shrunken desktop page.
- Any feature that only works online other than sync and hints.
- Losing progress because two devices were offline at the same time.
- Game elements that reward farming easy problems or punish asking for a hint.
- Opening the app on day one to 75 reviews due at once.

## Constraints

- The Mac is an M4 Max with 36 GB of memory. Ollama is installed (models present:
  `gemma3:4b`, `gemma4:26b`). Tailscale is not installed yet. Node 22 and Python
  3.13 are present; the server targets Python 3.11+.
- Phones only allow an installable offline app from a secure (https) address.
  Tailscale provides that address for the Mac, so it is required setup on both
  the Mac and the phone.
- LeetCode's problem text is copyrighted, so statements are written in our own
  words and link to the original.

## Approaches

| | A. Mac is the home base (chosen) | B. Cloud is the home base | C. No server |
|---|---|---|---|
| Sync | Small server on the Mac holds the master copy | Firestore | Manual export/import |
| Hints | Local model through Ollama | Claude | Hosted model, key in browser |
| Trade-off | Free and private; weaker hints; Mac must be awake | Best hints, works anywhere; not local | Simplest; sync is a chore |

Caden picked A: it matches "fully local". C was dropped because he asked for
connected progress.

## How it fits together

```
 Phone (installed app)          Laptop browser
   problems, editor,              same app
   Python runner, progress
        |  when reachable (home Wi-Fi or Tailscale)  |
        +-------------------+------------------------+
                            v
              Mac: small Python server
        serves the app · stores master progress · asks Ollama for hints
```

Each device is complete by itself. The Mac is only needed for sync and hints.

### The app (in the browser)

*Claude's calls.* TypeScript, built with Vite, as an installable offline web app.

- **Editor:** CodeMirror 6, because it handles phone touch and keyboards well
  (Monaco does not). On the phone, a row of keys above the keyboard for
  indent, dedent, and common symbols (`: ( ) [ ] = _`).
- **Running code:** Pyodide (Python compiled to run in the browser) inside a
  background worker. If a run exceeds a time limit, the worker is killed and
  restarted, so an infinite loop cannot freeze the app. Pyodide is stored for
  offline use at install time.
- **Storage:** IndexedDB on the device for progress and in-progress code.
- **Screens:**
  - *Path* (home): the guided trail described below, with streak, level, and
    today's goal across the top.
  - *Problems*: all 150, filterable by unit, difficulty, status, for jumping
    around outside the path.
  - *Solve*: statement, editor, test results, hint panel. Side by side on a
    laptop; on the phone, tabs (Problem / Code / Results / Hints) with a fixed
    Run button.
  - *Review sheet*: the table described below.
  - *Settings*: sync status, last synced time, hint model.

### Problems

*Claude's calls.* One file per problem in the repo, bundled into the app:
statement, pattern, difficulty, link to the LeetCode original, starter code in
LeetCode's `class Solution` shape, test cases (some shown as examples, the rest
run on Submit), how to compare output (exact, or order does not matter), and a
reference solution.

- A check runs every reference solution against its own tests, so a problem
  with wrong tests cannot ship.
- The set is the NeetCode 150: the same problems, grouped into the same 18
  units as the NeetCode roadmap. Only the list and grouping are reused; every
  statement, test, and solution is written fresh. This is the largest part of
  the build, so it is done unit by unit: the app is built and proven against
  the first three units, then the remaining units are filled in. Adding a
  problem is adding a file.
- A few problems need more than a function call (design problems such as LRU
  Cache or Min Stack, which are tested as a sequence of method calls, and
  problems that change their input in place). The problem format supports
  these from the start.
- Problems whose inputs are linked lists or trees get small helper code that
  builds them from plain lists, as LeetCode does.

### Review sheet

*Caden asked for a built-in spreadsheet that makes him redo questions. The
columns and scheduling are Claude's proposal.*

A sortable, filterable table, one row per attempted problem: problem, pattern,
difficulty, attempts, last solved, how the last attempt felt, next due date,
and a free-text notes cell.

After each Submit that passes (or giving up), Caden rates the attempt:

| Rating | Comes back in |
|---|---|
| Failed / needed full hints | 1 day |
| Shaky | 3 days |
| Easy | 2× the previous gap, starting at 7 days |

The due date can be overridden by hand in the table. A redo starts from blank
starter code, with past solutions viewable only after submitting.

### Guided path

*Caden asked for a Duolingo-style guided path based on the NeetCode 150. The
details are Claude's proposal.*

- The home screen is a trail of 18 units in NeetCode roadmap order. The
  roadmap is a tree with branches; the trail flattens it into one line that
  never puts a unit before the ones it depends on.
- Each unit is a row of problem nodes, easiest first. Tapping the next node
  opens it. A unit is complete when every problem in it has been solved once;
  completing it unlocks the next.
- Due reviews appear at the top of the trail as today's first stops, so
  redoing old problems comes before new ones.
- Each unit shows a mastery ring that fills as its problems reach "easy" on
  the review sheet, not merely "solved once".
- Nothing is hard-locked: any problem can be opened from the Problems list.

### Streak and game elements

*Caden asked for a streak tracker and Duolingo-like feel. The rules are
Claude's proposal.*

- **Daily goal:** one solved problem (new or review) by default; adjustable.
- **Streak:** consecutive days the goal was met, with a calendar of past days.
  Days are counted in the device's local time.
- **Streak freeze:** one earned per 7-day run, at most two held, spent
  automatically on a missed day.
- **XP and levels:** more for harder problems, a bonus for solving with no
  hints, less after a level-3 hint. Reviews earn XP too.
- All of this is worked out from the recorded attempts, so it syncs with no
  extra data and cannot drift between devices.

### Bringing in existing progress

*Caden is about 75 problems into the roadmap, tracked on neetcode.io.*

- On first launch, a checklist shows all 150 grouped by unit; ticking a
  problem marks it "done before". It can be reopened later from Settings.
- neetcode.io offers no export. To save Caden the ticking, Claude can read his
  neetcode.io progress page once in his own logged-in browser, with his
  go-ahead, and produce a file the checklist loads as its starting ticks. He
  confirms before it is applied.
- "Done before" problems count as solved on the path, so he lands at his real
  position. They earn no XP or streak.
- They are all scheduled for review, spread out at a few per day, earliest
  units first, so the backlog is worked through over several weeks.

### Hints

*Caden asked for useful hints, not the whole answer. The levels are Claude's
proposal.*

- Three levels, asked for one at a time: (1) a nudge toward the idea, (2) the
  approach in words, (3) a pseudocode outline. Plus free-form questions.
- The assistant is sent the problem, Caden's current code, and the latest
  failing test, so hints are about his attempt, not generic.
- It is instructed not to write Python solving the problem. It may point at a
  specific bug in his code.
- Using hints is recorded on the attempt and shown in the review sheet.
- The server streams the reply so it appears as it is written.
- The hint source sits behind one small interface with Ollama as the only
  implementation in v1, so a hosted model can be added later without touching
  anything else.
- Model: chosen by the builder from what runs well in 36 GB, by trying real
  hint requests on a few problems. `gemma4:26b` is the starting candidate since
  it is already downloaded.

### The Mac server

*Claude's calls.* Python, FastAPI, SQLite, fully type-hinted, small modules
(app serving, sync, hints, storage), each with tests.

- Serves the built app.
- `sync`: accepts a device's new records and returns the ones it is missing.
- `hint`: forwards to Ollama and streams the answer back.
- Reached at `localhost` on the Mac and at the Tailscale https address from the
  phone. Started with one command; a note in the README covers keeping it
  running and keeping the Mac awake.

### Sync

*Claude's calls.* Designed so two devices that were both offline never lose work.

- **Attempts** (a run that was submitted, with code, result, rating, hints
  used, time) are only ever added, never edited. Each has a unique id. Sync is
  "send what you have that I don't". Nothing can conflict.
- **Review schedule** is worked out from the attempts, so it never needs
  syncing separately.
- **In-progress code, notes, and manual due-date overrides** are one value per
  problem; the most recently edited copy wins.
- Sync runs on app open, after each submit, and when the connection comes back.
  The UI shows "synced", "pending", or "Mac unreachable"; it never blocks use.

## Testing and proof it works

- Server: unit tests for sync merging and the hint route (with a fake model).
- Problems: every reference solution passes its tests; a wrong solution fails.
- App: tests for the scheduling rules, streak and freeze rules, XP, unit
  unlocking, the import spread, and the runner's timeout.
- End to end, before calling it done: on the real phone, install the app, turn
  on airplane mode, solve and submit a problem; turn the connection back on and
  see it appear in the laptop's review sheet; ask for a hint on each level and
  confirm no solution code comes back.

## Left to the builder

- Exact visual design (direction: quiet, lots of space, one accent colour,
  light and dark).
- The problem file format details, and the exact flattened unit order.
- XP amounts, level thresholds, and how many imported reviews fall due per day.
- Time limit for a run, and the exact model after trying candidates.
- Database table layout and the sync message shapes.

## Setup Caden will need to do

- Install Tailscale on the Mac and phone and sign in (needs his account).
- Add the app to the phone's home screen once, while connected.
