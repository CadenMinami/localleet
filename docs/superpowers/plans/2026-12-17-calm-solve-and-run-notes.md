# Calm Solve Screens + Run Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** make the code, hints and other "thinking" screens calm and readable. Then save a short note on every failed run so Caden can see his recurring mistakes.

**Architecture:**
- **Part 1** is CSS and CodeMirror work in the Preact app: a palette-based `HighlightStyle`, a calm style scoped with a `.calm` class on the thinking screens, contrast tokens, and a card layout on the phone Review sheet. It also changes the level-3 hint prompt on the server.
- **Part 2** adds a server route `POST /api/run-note`, which uses the existing Ollama hint provider. On the client it adds a note module (a fallback note built from the error, plus a queued upgrade to the AI note), stored as kv records `runnote:<slug>:<uuid>` that the existing sync carries. The notes appear in four places:
  - "Last time" on the Solve screen;
  - the Reflection;
  - the Review sheet;
  - a patterns row.

**Tech Stack:** Preact, TypeScript strict, Vite, Vitest (jsdom), CodeMirror 6 (`@codemirror/language` HighlightStyle, `@lezer/highlight` tags), FastAPI, pydantic, pytest.

**Specs:**
- `docs/superpowers/specs/2026-12-17-calm-solve-design.md` (Part 1)
- `docs/superpowers/specs/2026-12-17-run-notes-design.md` (Part 2, including its "Details settled after the builder check")

## Global Constraints

- **Repo:**
  - Work in `/Users/caden/leetlocal/.claude/worktrees/run-notes`, on branch `run-notes`.
  - Web commands run from `web/`.
  - Python uses `.venv/bin/pytest -q`.
- **Checks before each commit:**
  - `cd web && npx tsc --noEmit && npx vitest run` passes;
  - `.venv/bin/pytest -q` passes.
- **No browser checks by implementers.** `vite dev` and `vite preview` both proxy `/api` to the user's REAL server on :8000. Never run vite dev, vite preview, or any server, and never touch `~/.leetlocal/leetlocal.db`. The controller does all browser verification.
- **Commits:**
  - short and human-sounding;
  - no Co-Authored-By line and no mention of AI;
  - never commit `.claude/`, `.superpowers/` or `.impeccable/`.
- **Product rules:**
  - Hints and run notes must never contain working Python that solves the problem.
  - Reference solutions never reach the model or the bundle.
  - The app works offline: anything that needs the Mac fails with a clear message.
- **Layout:** the phone layout (390 px) is primary, and reduced motion must be respected. Any scrolling uses `behavior: 'auto'` when `prefers-reduced-motion: reduce` matches.
- **Comments:** plain language a person can follow.
- **Exact values:** colours and tokens are exactly as listed in the calm-solve spec's "Decided values" table.

## Review Focus

1. **Dark mode:** every editor token must be at or above 4.5:1. A test reads the `HighlightStyle` spec and checks each colour against `#1a2a31` and `#ffffff`.
2. **Python errors and timeouts:** a run that crashes with a Python error, or times out, must still make a note. A superseded or thrown run must make none.
3. **Offline:** with `/api/run-note` unreachable, the fallback note stays and nothing throws or blocks Run.
4. **Many quick runs:** only one request is in flight at a time, and only the newest waiting request is kept. Run is never slowed down.
5. **Review sheet on a phone:** editing a note or a due date in the card view saves exactly as the table does.

---

## Part 1: Calm and readable

### Task 1: Editor colours, wrapping, neutral active line, code chips

**Files:**
- Create: `web/src/ui/editorTheme.ts`, `web/src/ui/editorTheme.test.ts`
- Modify: `web/src/ui/Editor.tsx` (replace `basicSetup` with an explicit extension list without `foldGutter`; use `editorTheme`), `web/src/styles/tokens.css` (add `--code-line` and `--code-chip` in light and dark), `web/src/styles/app.css` (`.statement code` and `.reply code` use `--code-chip` plus a 1 px `--line` border)

**Interfaces:**
- Produces:
  - `export const CODE_COLORS: { light: Record<CodeToken, string>; dark: Record<CodeToken, string> }`, where `type CodeToken = 'keyword' | 'name' | 'literal' | 'comment'`;
  - `export function editorTheme(): Extension[]` (the highlight style plus the `EditorView.theme`).

- [ ] **Step 1: write the failing tests** in `editorTheme.test.ts`:
  - `every code colour reaches 4.5:1 on its background`: each `CODE_COLORS.light` value is at least 4.5 against `#ffffff`, and each `dark` value is at least 4.5 against `#1a2a31`. Use a small WCAG contrast helper written in the test.
  - `uses the spec colours`: `CODE_COLORS.light.keyword === '#8331c4'`, `dark.keyword === '#d6a8ff'`, `light.name === '#0a6a9c'`, `dark.name === '#7fd3ff'`, `light.literal === '#a0520a'`, `dark.literal === '#ffc56b'`, `light.comment === '#6b7780'`, `dark.comment === '#93a6b0'`.
  - In `Editor.test.tsx`, add `has no fold gutter`: after mounting, `.cm-foldGutter` is absent.
  - In `Editor.test.tsx`, add `wraps lines`: `.cm-lineWrapping` is present on `.cm-content`.
- [ ] **Step 2:** run `npx vitest run src/ui/editorTheme.test.ts src/ui/Editor.test.tsx`. It should FAIL.
- [ ] **Step 3: implement.**
  - Build the highlight style with `HighlightStyle.define`:
    - keyword: `tags.keyword`, `tags.controlKeyword`, `tags.definitionKeyword`, `tags.operatorKeyword`, `tags.moduleKeyword`;
    - name: `tags.definition(tags.variableName)`, `tags.function(tags.definition(tags.variableName))`, `tags.definition(tags.className)`;
    - literal: `tags.string`, `tags.number`, `tags.bool`, `tags.null`;
    - comment: `tags.comment`.
  - Make the colours switch with the theme by setting each colour to a CSS variable (`--code-keyword` and so on) defined in `tokens.css` for light and dark. `CODE_COLORS` holds the same literal values the CSS uses, and a comment says to keep them in sync.
  - Add `syntaxHighlighting(style)` before the default fallback.
  - Use `EditorView.lineWrapping`, with a hanging indent through `.cm-line { padding-left: 2ch; text-indent: -2ch }`.
  - Set `.cm-activeLine` and `.cm-activeLineGutter` to transparent, and to `var(--code-line)` only under `&.cm-focused`.
  - Keep everything else `basicSetup` gave apart from `foldGutter`:
    - line numbers;
    - history;
    - `drawSelection`;
    - `indentOnInput`;
    - bracket matching;
    - `closeBrackets`;
    - autocompletion;
    - `highlightActiveLine`;
    - the keymaps.
  - Keep the `runningLine` StateField.
- [ ] **Step 4:** rerun the tests, then run the full web suite and tsc. All should PASS.
- [ ] **Step 5:** commit with the message "readable editor colours, wrap long lines".

### Task 2: Hint replies as cards, real pseudocode for Outline

**Files:**
- Modify:
  - `web/src/ui/HintPanel.tsx` (each exchange is an `<li class="exchange">` card with a small "You asked" label; scroll the newest reply's top into view when it starts);
  - `web/src/ui/Markdown.tsx` (render fenced code blocks as `<pre class="code-block"><code>`, keeping the text exactly, with no HTML injection);
  - `web/src/styles/app.css` (`.exchange` card: surface background, 1 px `--line` border, `--radius-control`, no press edge; `.reply` weight 500, `max-width: 60ch`; `.code-block` uses `--font-code`, `--code-size`, the `--code-chip` background, and scrolls sideways);
  - `server/leetlocal_server/hints/prompt.py` (level 3 instruction).
- Test: `web/src/ui/Markdown.test.tsx`, `web/src/ui/HintPanel.test.tsx`, `tests/test_hints.py`.

- [ ] **Step 1: write the failing tests.**
  - `Markdown renders a fenced block as pre`: the input ``"Steps:\n```\nfor each n:\n    check seen\n```"`` produces a `pre.code-block` whose `textContent` is `"for each n:\n    check seen"`, and no stray backticks appear.
  - `Markdown escapes html inside a fenced block`: `<b>` shows as text.
  - `HintPanel scrolls the newest reply into view`: spy on `Element.prototype.scrollIntoView`. It is called once a reply starts streaming, with `block: 'start'`.
  - `HintPanel labels each question`: "You asked" is visible.
  - In Python, `test_outline_asks_for_fenced_pseudocode`: `LEVEL_INSTRUCTIONS[3]` contains "fenced" and "pseudocode", and still says not Python.
- [ ] **Step 2:** run the tests. They should FAIL.
- [ ] **Step 3: implement.**
  - The level-3 text is: "Give a numbered pseudocode outline of an approach that solves this problem within its constraints. Put the outline in one fenced code block, written as plain-words pseudocode with indentation for loops and branches, not Python. Keep it to the steps; leave the coding to them."
  - The `SYSTEM_RULES` line "Do not use code blocks, except for pseudocode when you are asked for an outline" stays.
- [ ] **Step 4:** rerun the tests, then the full web and Python suites. All should PASS.
- [ ] **Step 5:** commit with the message "hint replies as cards, outline as pseudocode".

### Task 3: Readable labels on bright fills

**Files:**
- Modify:
  - `web/src/styles/tokens.css`: add `--on-bright: #2b2b2b`. In light mode, set `--blue-text` to `#075f8a` only for the active nav label, through a new token `--nav-active-text`.
  - `web/src/styles/app.css`: `.primary`, the `.blue`/`.chip` fills, `.unit-banner` text, and any other white-on-green/blue/purple/orange text use `var(--on-bright)`, with `text-shadow` removed. Red keeps white if `--on-bright` on `#ff4b4b` is under 4.5:1. The active nav label uses `--nav-active-text`.
- Test: `web/src/styles/contrast.test.ts`.

- [ ] **Step 1: write the failing test.** `labels on bright fills reach 4.5:1`: read `tokens.css` as text (`fs.readFileSync`), parse `--on-bright` and the fills `--green`, `--blue`, `--purple`, `--orange`, and assert each pair is at least 4.5. Also assert `--nav-active-text` on `--blue-wash` (light) is at least 4.5.
- [ ] **Step 2:** run it. It should FAIL, because the tokens are missing.
- [ ] **Step 3:** implement. Grep `app.css` for `color: #fff`, `color: white` and `--accent-ink` to find every white label on a bright fill. Point `--accent-ink` at `--on-bright`.
- [ ] **Step 4:** run the full suite. It should PASS.
- [ ] **Step 5:** commit with the message "dark labels on bright buttons and banners".

### Task 4: The calm style on the thinking screens

**Files:**
- Modify:
  - `web/src/ui/SolveScreen.tsx`, `web/src/ui/Reflection.tsx`, `web/src/ui/ReviewSheet.tsx`: add `calm` to each screen's root class.
  - `web/src/styles/app.css`: add a `/* Calm screens */` section scoped under `.calm`.
- Test: `web/src/ui/SolveScreen.test.tsx`, `Reflection.test.tsx`, `ReviewSheet.test.tsx` (each asserts the root has class `calm`).

Rules inside `.calm`:
- `h1` is `var(--text-xl)` at weight 700, and `h2` is `var(--text-lg)` at weight 700. This fixes the flat scale, since `h2` is now larger than body text.
- Labels and tabs use weight 600, and tab text is not uppercase.
- Body and statement text uses weight 500.
- Cards, inputs, selects, `.secondary` and `.chip` have no bottom press edge (`box-shadow: none`, and `border-bottom-width` equal to the other borders) and are flat.
- `.primary` (Run, Submit, Save) keeps its press edge.
- The `.solve-tabs` active underline uses `--ink`, not green.
- The Visualize stage keeps its own look.

Do not change any selector outside `.calm`, so Path, Home and the celebration stay as they are.

- [ ] Step 1: write the failing tests (the root has `calm`).
- [ ] Step 2: run them. They should FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: run the full suite. It should PASS.
- [ ] Step 5: commit with the message "calmer look on the solve, reflection and review screens".

### Task 5: Review sheet as cards on a phone

**Files:**
- Modify: `web/src/ui/ReviewSheet.tsx` (render both a `<table class="review-table">` and a `<ul class="review-cards">` from the same rows; CSS shows the cards below 768 px and the table from 768 px up), `web/src/styles/app.css`.
- Test: `web/src/ui/ReviewSheet.test.tsx`.

Each card shows:
- the title, as a link to solve;
- the difficulty;
- the next due date, using the same editable control and handler as the table cell;
- the "tripped on" tags as small chips;
- notes, using the same `NotesCell` and save path.

- [ ] **Step 1: write the failing tests.**
  - `cards show due date and notes for each problem`: there is one `.review-cards li` per row, and each contains the title, a due control and a notes input.
  - `editing a note in a card saves through the store`: typing and blurring calls `store.putKv('notes:<slug>', text)`, exactly as the table does.
  - `editing due date in a card saves`: it uses the same expectation the existing due-date test uses for the table.
- [ ] **Step 2:** run the tests. They should FAIL.
- [ ] **Step 3:** implement. Share the cell components between the table and the cards; do not duplicate the save logic.
- [ ] **Step 4:** run the full suite. It should PASS.
- [ ] **Step 5:** commit with the message "review sheet as cards on the phone".

---

## Part 2: Run notes

### Task 6: The `/api/run-note` route

**Files:**
- Create: `server/leetlocal_server/hints/run_note.py` (request model, prompt builder, tag parsing), `tests/test_run_note.py`
- Modify: `server/leetlocal_server/hints/routes.py` (add the route) or a new router registered in `app.py`

**Interfaces:**
- Request:

  ```
  RunNoteRequest(
    title: str, statement: str, code: str,
    previousCode: str | None = None,
    failingTest: str | None = None,
    error: str | None = None,
    failedCount: int = 1,
  )
  ```

  Code is capped at 8,000 characters; `error` and `failingTest` at 1,000 each (pydantic `max_length`, or truncation by the validator).
- Response: `{"note": str, "tag": "pattern" | "edge-case" | "off-by-one" | "too-slow" | "syntax" | "other"}`, or 503 `{"error": "hint_model_unreachable"}`.
- The provider is the existing `request.app.state.hint_provider`, which returns streamed chunks. Join all the chunks.

- [ ] **Step 1: write the failing tests**, using the fake provider pattern from `tests/test_hints.py`:
  - `test_run_note_returns_note_and_tag`: the fake model replies `"You returned inside the loop, so only the first pair was checked.\nTAG: pattern"`, and the response is `{"note": "You returned inside the loop, so only the first pair was checked.", "tag": "pattern"}`.
  - `test_unknown_tag_becomes_other`: the reply `TAG: banana` gives `other`.
  - `test_missing_tag_becomes_other`.
  - `test_note_capped_at_300_chars`.
  - `test_unreachable_model_is_503`.
  - `test_prompt_never_includes_reference_solution`: the built messages contain only the request fields, and the system text includes the `SYSTEM_RULES` "never write Python that solves" line.
  - `test_prompt_includes_previous_code_when_given`.
  - `test_long_code_is_truncated_to_8000`.
- [ ] **Step 2:** run `.venv/bin/pytest tests/test_run_note.py -q`. It should FAIL.
- [ ] **Step 3: implement.** The prompt is `SYSTEM_RULES` plus the following instruction: "In one or two sentences, name the mistake in their thinking that made this run fail (not just the symptom). If previous code is given and the same mistake repeats, say so. Then on its own last line write `TAG: ` and one of: pattern, edge-case, off-by-one, too-slow, syntax, other." The server timeout is the provider's own.
- [ ] **Step 4:** run the full Python suite. It should PASS.
- [ ] **Step 5:** commit with the message "server route for run notes".

### Task 7: The run-note module (fallback, storage, queue)

**Files:**
- Create: `web/src/notes/runNotes.ts`, `web/src/notes/runNotes.test.ts`
- Modify: `web/src/domain/types.ts` (add `RunNote` and `RunNoteTag = TripTag | 'other'`, without `'nothing'`)

**Interfaces:**
- `export interface RunNote { slug: string; at: string; runKind: 'run' | 'submit'; note: string; tag: RunNoteTag; source: 'ai' | 'auto'; code: string; failing: { input: string; expected: string; actual: string; error: string | null } | null }`
- `export function failedRun(outcome: RunOutcome): boolean`. This is true for `timedOut`, for `crashed` other than `'superseded'`, or when any result has `passed === false`. It is false for `crashed === 'superseded'` and for all-passed results.
- `export function fallbackNote(outcome: RunOutcome): { note: string; tag: RunNoteTag; failing: RunNote['failing'] }`:
  - a timeout gives "Ran too long; it may loop forever or be too slow for the input." with the tag too-slow;
  - a SyntaxError or IndentationError (in a crash or in the first failing result's error) gives "Python couldn't read it: <first line of error>." with the tag syntax;
  - an IndexError gives "<first line of error>: an index went past the end." with the tag off-by-one;
  - any other error gives "<first line of error>." with the tag other;
  - a wrong answer gives "Test <index+1> returned <actual>, expected <expected>." with the tag other.

  Each value is truncated to 80 characters.
- `export class RunNoter { constructor(store: Pick<Store,'putKv'>, fetchFn?: FetchFn); record(args: { slug: string; title: string; statement: string; code: string; previousCode: string | null; runKind: 'run'|'submit'; outcome: RunOutcome }): Promise<string /* kv key */>; pending(): boolean }`
  - It saves the fallback at once under `runnote:<slug>:<uuid>`, then queues the AI upgrade.
  - One request is in flight at a time. When a new record arrives while one is in flight, it replaces any queued (not yet sent) job, and the replaced job keeps its fallback.
  - On a 200 response it does `putKv` with the same key and `source: 'ai'`.
  - On a network error or non-200 it keeps the fallback. It never throws to the caller.
  - Input caps match the server's (8,000 / 1,000), applied before sending.
- `export function runNotesFrom(kv: KvRecord[], slug?: string): RunNote[]` returns notes sorted newest first.

- [ ] **Step 1: write failing tests** for each bullet above. These include:
  - `superseded makes no note`;
  - `timeout note is too-slow`;
  - `offline keeps fallback and resolves` (the fetch rejects);
  - `newest queued job replaces older queued job` (three quick records produce exactly two fetches, for the first and the third);
  - `ai reply overwrites same key with source ai`.
- [ ] **Step 2:** run them. They should FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run the full suite. It should PASS.
- [ ] **Step 5:** commit with the message "run notes: fallback text and the ai upgrade queue".

### Task 8: Make a note on every failed run

**Files:**
- Modify: `web/src/ui/SolveScreen.tsx` (in `run()`, after `setOutcome`, when `failedRun(result)`, call `noter.record(...)` without awaiting it; keep `previousCode` in a ref, cleared on pass and on mount; show a muted "Writing a note…" line in Results while `noter.pending()`).
- Test: `web/src/ui/SolveScreen.test.tsx`.

- [ ] **Step 1: write failing tests.**
  - `a failed run saves a run note`: the fake runner returns one failing result, and a `runnote:two-sum:*` kv key appears.
  - `a passing run saves no note`.
  - `a thrown run saves no note`.
  - `Run stays enabled while a note is being written`: the fetch never resolves, and Run is clickable again right after the result.
  - `second failed run sends the first run's code as previousCode`.
- [ ] **Step 2:** run them. They should FAIL.
- [ ] **Step 3:** implement. Create the `RunNoter` once per app, with the same store, so the queue is shared.
- [ ] **Step 4:** run the full suite. It should PASS.
- [ ] **Step 5:** commit with the message "save a note on every failed run".

### Task 9: Show the notes (Last time, Reflection, Review, patterns)

**Files:**
- Modify:
  - `web/src/ui/LastTime.tsx`: list the notes between the last two attempts, at most 3 with "+N more".
  - `web/src/ui/Reflection.tsx`: "N runs failed this time", listing the notes made since the previous attempt. Pre-tick their tags in the local `tags` state. Never pre-tick `other`. Never touch saved Reflections.
  - `web/src/ui/ReviewSheet.tsx`: the Notes cell and card show the count of run notes plus the latest one; add a patterns row above the table and cards.
  - `web/src/styles/app.css`.
- Create: `web/src/ui/Patterns.tsx`, `web/src/ui/Patterns.test.tsx`

Patterns row:
- one chip per tag that has notes, labelled `<TRIP_TAGS label or "Other"> · <count>`, ordered by count, descending;
- tapping a chip toggles an inline list of that tag's notes, newest first, each showing its problem title;
- the chip has `aria-expanded`.

Auto notes carry a muted "from the error" label wherever they are shown.

- [ ] **Step 1: write failing tests.**
  - `patterns counts tags across problems`.
  - `tapping a chip lists its notes newest first`.
  - `reflection pre-ticks run-note tags but not other`.
  - `reflection shows how many runs failed this time`.
  - `last time lists notes from the last session`.
  - `auto notes are labelled from the error`.
- [ ] **Step 2:** run them. They should FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run the full suite. It should PASS.
- [ ] **Step 5:** commit with the message "show run notes and mistake patterns".

### Task 10: README

**Files:** modify `README.md`.

Add a short "Mistake notes" section, and update the description of the Solve screen and Review sheet to match. Every claim must match the code.

- [ ] Commit with the message "readme: mistake notes and calmer solve screen".
