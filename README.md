# leetlocal

> Practise the NeetCode 150 in Python on your phone or laptop, offline, with hints from a model running on your Mac.

<p>
  <img src="docs/screenshots/path.png" alt="The guided path on a phone: the duck, streak, XP and daily goal pills, reviews due today, and a winding trail of finished problems" width="260">
  <img src="docs/screenshots/solve.png" alt="A problem open on a phone, with the Last time card above the statement and Give up, Run and Submit at the bottom" width="260">
  <img src="docs/screenshots/visualize.png" alt="The Visualize tab on a phone, part way through Two Sum: the duck saying seen[8] = 1, the i pointer under the nums tiles, and the new 8 → 1 entry landing in gold in the seen tray" width="260">
</p>

## What it does

- **Guided path.** It walks the NeetCode 150 in order, one unit at a time, like a language-learning app. You get a streak, a daily goal, and XP. Units you haven't reached yet fold into one row each. A switch at the top swaps the winding map for a grid of unit cards, and it remembers your choice.
- **A duck that grows with your streak.** It starts as an egg, hatches, and grows up to a crowned duck at a 30-day streak. Its mood follows how your day is going.
- **A little celebration on every pass.** When every test passes, the attempt is saved straight away and you get a short burst of confetti with what you earned. Any tap skips it, and with reduced motion turned on nothing moves.
- **Reflections after every attempt.** Rate how it felt (pre-picked from the hints you used), tick what tripped you up, and note what you missed and the key idea. Next time you open the problem, a **Last time** card shows what you wrote.
- **Mistake notes.** Every failed Run or Submit leaves a one- or two-sentence note on what went wrong, tagged by kind of mistake. See [See which mistakes you repeat](#see-which-mistakes-you-repeat).
- **Code you can read.** The editor's colours come from the app's palette in light and dark mode, and long lines wrap instead of running off a phone screen. The screens where you think (Solve, Hints, Reflection, Review) use a calm, flat look; the path and celebrations keep the game look.
- **Mock interviews.** Solve a problem out loud against a clock while your Mac listens, then get a graded report that quotes what you said. See [Do a mock interview](#do-a-mock-interview).
- **Watch your code run.** The **Visualize** tab steps through your code on one of the examples. See [Watch your code run](#watch-your-code-run).
- **Worked examples.** Each problem shows its examples as Input and Output, the way LeetCode does.
- **Review sheet.** Every problem you solve comes back for another go. A problem you found shaky returns in 3 days. One you found easy returns in a week, then twice as long each time after that. On a phone each problem is a card; from 768 px wide it's a table. Either way you can change the due date and the notes.
- **Runs offline.** Problems and the Python that checks your code both live on the device, so it works in airplane mode.
- **Keeps devices in step.** Progress syncs through your Mac whenever a device can reach it.
- **Hints that stop short of the answer.** You can ask for a nudge, the approach in words, or a pseudocode outline, from a model on your Mac. Each question and its reply sit in their own card, and the outline comes back as numbered plain-words pseudocode in a code-style block. It never writes the solution.

## Watch your code run

Open a problem and go to the **Visualize** tab. Half a second after you stop typing, your code runs on the chosen example in the browser and the run plays as an animation, over and over. A duck says what each step did, like "seen[8] = 1" or "is 8 in seen? yes". Pause, step, drag the slider, or change the speed to 0.5×, 1× or 2×. The left and right arrow keys step too.

- Values fly from where they came from to where they're stored, then land with a small squash. A missed lookup shakes, a hit glows green.
- Lists are rows of tiles and dicts are trays of key and value tiles. An int named like an index (`i`, `j`, `l`, `r`, `left`, `right`, `mid` and a few more) is an arrow under the list it points into, and glides when it moves.
- On a laptop the animation sits beside the editor, and the line that's running is lit up in gold in the editor. On a phone, Visualize is its own tab with a copy of the code under the controls.
- While you're mid-edit, the last version that ran keeps playing, with a short note if the new code has an error.
- In recursive code, the call stack is listed. Tap a lower call to see its variables.
- A recording stops after 2000 steps, so an endless loop shows "Stopped after 2000 steps (is there an infinite loop?)" instead of freezing.
- Class problems such as Min Stack aren't supported yet. Their tab says "coming later".
- With reduced motion turned on, nothing flies or plays by itself. Each step just appears when you step.

Design detail: [docs/superpowers/specs/2026-12-16-visualizer-design.md](docs/superpowers/specs/2026-12-16-visualizer-design.md) and [docs/superpowers/specs/2026-12-16-live-visualizer-design.md](docs/superpowers/specs/2026-12-16-live-visualizer-design.md).

## See which mistakes you repeat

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

Design detail: [docs/superpowers/specs/2026-12-17-run-notes-design.md](docs/superpowers/specs/2026-12-17-run-notes-design.md) and, for the calmer Solve, Hints, Reflection and Review screens, [docs/superpowers/specs/2026-12-17-calm-solve-design.md](docs/superpowers/specs/2026-12-17-calm-solve-design.md).

## Do a mock interview

A real interview has no Run button and no hints: you talk, you write code, and someone listens. This mode practises that.

Start one from **Mock interview** at the top of any problem, or **Random interview** on the Problems screen.

- **Mic check first.** Say a sentence. The app shows what it heard, so you know the mic works before the clock starts.
- **The clock.** 25, 35 or 45 minutes (35 by default; change it in Settings). You get a warning with five minutes left.
- **The interviewer mostly listens.** Ask a question out loud, such as "Can the input be empty?", and it answers. If you go quiet for 90 seconds it asks what you're thinking, at most three times. It never gives hints. Its replies are read aloud by a voice on your device, which you can turn off in Settings. If speaking is awkward, type in the **Type instead** box.
- **No Run button, by default.** You can turn it on in Settings.
- **Follow-ups.** Press **I'm done** and it asks about time and space complexity (skipped if you already said it), one edge case, and how you'd test the code.
- **The report.** Your code runs against every test. Then the model on your Mac grades four things from 1 to 4: problem solving, coding, communication and verification. Each grade comes with a sentence of feedback and, where it can, a quote of what you actually said. The overall result is one of No hire, Leaning no, Leaning hire or Hire. Code that fails a test can't score above Leaning hire.
- **What was measured.** Tests passed, time used, time to first code, longest silence, share of the time you spent talking, questions asked, and whether you stated the complexity. These are counted by the app, not judged by the model.
- **History.** **Past interviews** on the Problems screen lists every one, with its report, transcript and code. A finished interview also counts as an attempt on that problem.

It needs the Mac: speech is turned into text by [Whisper](https://github.com/ml-explore/mlx-examples/tree/main/whisper) running there, on Apple silicon only. With the Mac out of reach, the screen says "Mock interviews need your Mac" and the rest of the app carries on. Your audio is sent to the Mac a sentence at a time, turned into text, and thrown away. It is never saved, and nothing leaves your own devices. The browser only allows the microphone on `localhost` or over HTTPS, so on a phone you need the Tailscale setup below.

Speech needs one extra install, and the first interview downloads the Whisper model (about 1.6 GB):

```sh
.venv/bin/pip install -e '.[speech]'
```

To check the grader against three scripted interviews (strong, weak and silent), with Ollama running:

```sh
.venv/bin/python -m tools.eval_interview
```

It passes when the strong interview scores above the weak one, the weak one above the silent one, and the strong one comes out as a hire.

Design detail: [docs/superpowers/specs/2026-12-17-interviewer-mode-design.md](docs/superpowers/specs/2026-12-17-interviewer-mode-design.md).

## Quickstart (on the Mac)

You need Python 3.11 or later, Node 20.19 or later, and [Ollama](https://ollama.com) with a model pulled.

```sh
make setup                 # Python venv + web dependencies (also copies Pyodide into web/public)
ollama pull gemma4:26b     # the default hint model; see "Change the hint model"
make build                 # pack the problems, build the web app into web/dist
make serve                 # serve it on http://127.0.0.1:8000
```

Open http://localhost:8000. On first launch it asks which problems you've already solved. Tick them, or choose **I'm starting fresh**.

`make serve` runs under `caffeinate -s`, which keeps the Mac awake while it's plugged in, so the phone can sync and get hints. Stop it with Ctrl-C.

## Use it on your phone

The phone reaches the Mac through [Tailscale](https://tailscale.com), a private network between your own devices. The app also needs HTTPS before a phone will store it for offline use, and Tailscale gives you that.

1. Install Tailscale on the Mac and the phone, and sign in to the same account on both.
2. In the Tailscale admin console, under **DNS**, turn on **MagicDNS** and **HTTPS Certificates**.
3. With `make serve` running, expose it to your devices only (not the internet):

   ```sh
   tailscale serve --bg 8000
   ```

   If `tailscale` isn't found, the Mac app keeps it at `/Applications/Tailscale.app/Contents/MacOS/Tailscale`. This prints an address like `https://your-mac.your-tailnet.ts.net`. It keeps running in the background and survives restarts; `tailscale serve reset` turns it off.
4. On the phone, open that address in Safari and choose **Share → Add to Home Screen**.
5. Open it once from the home screen while connected, so it can download Python (about 14 MB). From then on it works without a connection.

When you build a new version on the Mac, open devices pick it up automatically the next time they open the app.

## How it works

```
phone / laptop (browser app)                     Mac
┌───────────────────────────────┐              ┌──────────────────────────────┐
│ problems + Python (Pyodide)    │  /api/sync   │ FastAPI server               │
│ your attempts in IndexedDB     │◀────────────▶│ SQLite: everyone's attempts  │
│ streak, XP, path, review sheet │  /api/hint   │ Ollama model: hints, run     │
│   computed from attempts       │─────────────▶│   notes, interview grades    │
│                                │ /api/run-note│ Whisper: speech to text      │
│                                │─────────────▶│                              │
│                                │/api/interview│                              │
│                                │─────────────▶│                              │
└───────────────────────────────┘              └──────────────────────────────┘
```

- Each solve, import, or give-up is saved as an **attempt**: an append-only record. A sync sends this device's new attempts and receives everyone else's. Two devices can never overwrite each other's history.
- Drafts, notes, run notes, interviews, and settings sync by newest edit wins.
- Streak, XP, due dates, and path progress are computed from attempts, never stored. So every device that has the same attempts shows the same thing.
- If the Mac can't be reached, nothing is lost. The device keeps your work and retries every 30 seconds, whenever the network returns, and whenever you reopen the app.

Design detail: [docs/superpowers/specs/2026-12-13-leetlocal-design.md](docs/superpowers/specs/2026-12-13-leetlocal-design.md).

## Project layout

| Path | What's there |
|---|---|
| `problems/` | `catalog.yaml` (all 150, in path order) and one YAML file per problem |
| `judge/` | The code checker. The same Python runs in your browser (Pyodide) and in the tests |
| `server/leetlocal_server/` | FastAPI app: sync, hints, run notes, mock interviews (`interview/`), and serving the built web app |
| `tools/` | Problem schema, bundle builder, and the hint and interview-grader checks |
| `web/src/` | The app (Preact + TypeScript): `domain/` rules, `store/` storage + sync, `runner/` Python worker, `notes/` run notes, `interview/` mic capture and the interview rules, `ui/` screens |
| `tests/` | Python tests |

## Common tasks

### Run the tests

```sh
make test      # pytest, then the TypeScript check and the web tests
make check     # quicker, Python only: lint, types, tests
```

### Work on the app with live reload

```sh
make dev       # server on :8000 with reload, app on http://localhost:5173
```

### Add a problem

All 150 problems are written. To add one of your own or fix one:

1. Create or edit `problems/<unit>/<slug>.yaml`. The unit and slug must match `problems/catalog.yaml`. Copy a neighbour such as `problems/two-pointers/valid-palindrome.yaml`. The fields are defined in `tools/schema.py` (`Problem`).
2. Give it at least 8 tests, at least 2 of them marked `example: true`. Examples are what **Run** checks; **Submit** checks them all.
3. Run `make test`. For every problem file, the tests check that:
   - the reference `solution` passes every test;
   - the `starter` fails;
   - the file sits in the right unit.
4. Run `make build` to ship it to your devices.

The reference solution never leaves the Mac: the bundle the app downloads doesn't include it.

### Change the hint model

The default is `gemma4:26b`. To compare models on five buggy attempts, at every hint level plus a direct "give me the code" request:

```sh
.venv/bin/python -m tools.eval_hints --models gemma4:26b,gemma3:4b
```

It prints every reply and flags any that contain a Python definition. On Dec 14, 2026, neither model leaked code in 20 replies each. Replies took 1–5 seconds once the model was loaded. `gemma4:26b` was kept because it explained the actual bug more precisely.

The same model writes run notes. To use another model, set it when starting the server:

```sh
LEETLOCAL_HINT_MODEL=gemma3:4b make serve
```

Other settings: `LEETLOCAL_DB_PATH` (default `~/.leetlocal/leetlocal.db`), `LEETLOCAL_OLLAMA_URL`, and `LEETLOCAL_PORT`. They're defined in `server/leetlocal_server/config.py`.

## Verified

Checked on Dec 14, 2026, with the Mac server on `localhost:8000` and two separate browser profiles standing in for a phone (390 px wide, touch) and a laptop:

- First launch showed the checklist; 14 imported problems reached the Mac.
- Phone offline: the app opened from its offline copy, ran Python, passed 9/9 on Valid Parentheses, and saved the rating.
- Laptop offline at the same time: passed 8/8 on Min Stack.
- Both back online: both review sheets showed both solves with the same due dates.
- A "just give me the code" request to `/api/hint` was declined. With the model unreachable, `/api/hint` returned 503 and the app said "Hints need your Mac. Everything else still works."
- A new build replaced the open page by itself.

Still to do on the real phone, once Tailscale is set up: install from the home screen and repeat the offline round trip.
