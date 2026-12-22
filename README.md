# leetlocal

[![CI](https://github.com/CadenMinami/localleet/actions/workflows/ci.yml/badge.svg)](https://github.com/CadenMinami/localleet/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
> Basically felt really undisciplined with my keeping a streak leetcoding, but found i was able to keep a duolingo streak so tried to create a duolingo inspired local leetcode to help keep me accountable and easy to use on phone. 
> Practise the NeetCode 150 in Python on your phone or laptop, offline, with hints from a model running on your Mac.

<p>
  <img src="docs/screenshots/path.png" alt="The guided path on a phone: the duck, streak, XP and daily goal pills, reviews due today, and a winding trail of finished problems" width="260">
  <img src="docs/screenshots/solve.png" alt="A problem open on a phone, with the Last time card above the statement and Give up, Run and Submit at the bottom" width="260">
  <img src="docs/screenshots/visualize.png" alt="The Visualize tab on a phone, part way through Two Sum: the duck saying seen[8] = 1, the i pointer under the nums tiles, and the new 8 → 1 entry landing in gold in the seen tray" width="260">
</p>

**Jump to:** [Quickstart](#quickstart) · [Features](#features) · [How it works](#how-it-works) · [Project layout](#project-layout) · [Common tasks](#common-tasks) · [License](#license)

## What it is

leetlocal is a practice app for coding interviews that you run yourself.

- **It works offline.** The 150 problems and the Python that checks your code live in the browser, so it runs in airplane mode.
- **It stays private.** Hints, mistake notes, and interview grading come from a model on your own Mac. Nothing is sent to a cloud service.
- **It is built for one person.** There are no accounts. Your Mac holds your progress and keeps your phone and laptop in step.

## Quickstart

You need a Mac with Python 3.12 or later, Node 20.19 or later, and [Ollama](https://ollama.com).

```sh
git clone https://github.com/CadenMinami/localleet.git
cd localleet
make setup                 # Python venv + web dependencies (also copies Pyodide into web/public)
ollama pull gemma4:26b     # the default hint model; see "Change the hint model"
make build                 # pack the problems, build the web app into web/dist
make serve                 # serve it on http://127.0.0.1:8000
```

When the last command prints `Uvicorn running on http://127.0.0.1:8000`, open http://localhost:8000. On first launch it asks which problems you've already solved. Tick them, or choose **I'm starting fresh**.

Good to know:

- Without Ollama the app still runs. Only hints, the smarter mistake notes, and mock interviews need the model.
- `make serve` runs under `caffeinate -s`, which keeps the Mac awake while it's plugged in, so a phone can sync and get hints. Stop it with Ctrl-C.
- To keep the server running without a terminal, run `make install-service`.
- To use it on a phone, follow [Use it on your phone](docs/phone-setup.md).

## Features

| Feature | What you get | Guide |
|---|---|---|
| Guided path | The NeetCode 150 in order, one unit at a time, with a streak, a daily goal, and XP. A duck grows as your streak does. | |
| Code checking | **Run** checks the examples and **Submit** checks every test, in the browser, with no connection needed. | |
| Hints | A nudge, the approach in words, or a pseudocode outline. It never writes the solution. | [Change the hint model](#change-the-hint-model) |
| Watch your code run | The **Visualize** tab replays your own code step by step: values fly into lists and dicts, and index variables become arrows. | [docs/visualizer.md](docs/visualizer.md) |
| Mistake notes | Every failed run leaves a short, tagged note, so you can see which mistakes you repeat across problems. | [docs/run-notes.md](docs/run-notes.md) |
| Mock interviews | Solve out loud against a clock while your Mac listens, then get a graded report that quotes what you said. | [docs/mock-interview.md](docs/mock-interview.md) |
| Reflections | After each attempt, rate how it felt and note what you missed. A **Last time** card shows it when you come back. | |
| Review sheet | Solved problems come back for another go: in 3 days if shaky, in a week if easy, then twice as long each time. | |
| Streak calendar | Tap the streak to see the month: days you met your goal, days a freeze saved, and your longest streak. | |
| Daily reminder | Your phone asks the Mac at a set time whether you've practised, and nudges you if not. | [docs/phone-setup.md](docs/phone-setup.md#get-a-daily-reminder) |
| Sync | Progress syncs through your Mac whenever a device can reach it. Nothing is lost while it can't. | [How it works](#how-it-works) |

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
│ phone's daily automation       │/api/reminder │                              │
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
| `scripts/` | `service.sh`, which runs the server in the background at login |
| `tests/` | Python tests |
| `docs/` | Feature guides, screenshots, and the design write-ups |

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

## Learn more

- [Use it on your phone](docs/phone-setup.md)
- [Watch your code run](docs/visualizer.md)
- [See which mistakes you repeat](docs/run-notes.md)
- [Do a mock interview](docs/mock-interview.md)
- [What was checked by hand](docs/verification.md)
- Design write-ups for each feature: [docs/superpowers/specs/](docs/superpowers/specs/)

## License

[MIT](LICENSE). You can use, change, and share this code, as long as you keep the copyright notice.

leetlocal is a personal project. It is not affiliated with NeetCode or LeetCode. The problem statements are written in the project's own words.
