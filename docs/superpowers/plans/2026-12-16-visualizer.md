# Visualizer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** add a Visualize tab that records Caden's own solution running on an example and plays it back as an animated picture of its variables.

**Architecture:**
- A new stdlib-only tracer, `judge/trace.py`, runs the solution under `sys.settrace` inside the existing Pyodide worker and returns a JSON list of steps.
- On the page, pure TypeScript turns each step into a "scene" (shapes, pointers, what changed).
- Preact components draw the scene, and a player steps through it.

**Tech Stack:** Python 3.11 stdlib (`sys.settrace`), Pyodide, Preact + TypeScript, Vitest, pytest.

**Spec:** docs/superpowers/specs/2026-12-16-visualizer-design.md

## Global Constraints

- **Judge untouched:** `judge/harness.py`'s `run_tests` behaviour must not change.
  - Tracing is a separate function, `trace_example(code, problem, index)`.
  - Its caps: `MAX_STEPS = 2000`, `MAX_ITEMS = 64`, `MAX_DEPTH = 4`, `MAX_NODES = 64`.
- **Step JSON shape** (exact):
  - A step is `{"line": int, "event": "line"|"return"|"exception", "frames": [{"name": str, "depth": int, "locals": {name: Value}}], "returned"?: Value, "error"?: str}`.
  - `Value` is one of:
    - `{"t":"num"|"str"|"bool"|"none","v":...}`
    - `{"t":"list","items":[Value],"more"?:int}`
    - `{"t":"dict","entries":[[Value,Value]],"more"?:int}`
    - `{"t":"set","items":[Value],"more"?:int}`
    - `{"t":"node","kind":"list"|"tree","id":int}`
    - `{"t":"other","repr":str}`
  - Node graphs go once per step in `"heap": {id: {"kind":"list","val":Value,"next":id|null} | {"kind":"tree","val":Value,"left":id|null,"right":id|null}}`.
  - The result is `{"steps":[...], "heap":[...per step], "stopped"?: "cap" | "size", "error"?: str}`. (`"size"` was added in the fix wave: the recording passed `TOTAL_VALUES`; each step also has a shared `STEP_VALUES` budget.)
- **Function problems only:** for a design problem, `trace_example` returns `{"unsupported": "design"}`.
- **Python:** stdlib only, with type hints. **TypeScript:** strict. Comments are short and plain.
- **Look:**
  - The stage uses `--stage-bg` and `--stage-ink` tokens: dark chalkboard in both themes.
  - Highlights: gold = changed, blue = pointer, green = returned.
  - All motion is gated by `prefers-reduced-motion` (motion.css pattern / `prefersReducedMotion()`).
- **Controls:** ≥ 44 px tap targets.
- **Commits:** short, human messages, no AI or co-author trailer, never commit `.claude/` or `.superpowers/`.

## Review Focus

1. **Recursion** (tree DFS, backtracking): frames must nest and unwind correctly, and the stage must not flicker between frames on return.
2. **Aliasing:** two variables pointing at the same ListNode must label the same node, not draw two copies.
3. **Mutating in place** (`nums.sort()`, `nums[i] = x`): the change is highlighted on the right cell.
4. **Infinite loop or huge input:** the recording stops at the cap with the message, and the page never freezes.
5. **Code with a syntax error, or no Solution class:** you get a readable error, not an empty stage.

---

### Task 1: The tracer (`judge/trace.py`)

**Files:**
- Create: `judge/trace.py`
- Test: `tests/test_trace.py`

**Interfaces:**
- Produces: `trace_example(user_code: str, problem: dict, index: int) -> dict`, using the shape above.
  - `index` is into the `example: true` tests, in order.
  - It reuses `harness._load_solution`, `PRELUDE` and `TO_SOLUTION`. It records only frames whose `co_filename == SOURCE_NAME`.
- Also produces `snapshot(value, heap, seen) -> Value` (internal, tested).

- [ ] **Step 1: Failing tests.**
  - Two-pointer valid palindrome on `"aba"`:
    - the step lines are increasing within the loop;
    - `l` and `r` appear as `num`;
    - the last step is `event == "return"` with `returned == {"t":"bool","v":true}`.
  - `while True: pass` → `stopped == "cap"` and `len(steps) == 2000`.
  - Reverse a linked list:
    - `heap` has list nodes;
    - `prev` and `curr` are `{"t":"node","kind":"list"}`;
    - `curr` and `head` share the same id at step 1.
  - Recursive maxDepth on a tree: some step has `len(frames) >= 3`, with depths 0, 1, 2.
  - Code raising `IndexError` → the last step has `event == "exception"` and `error` contains `IndexError`.
  - Syntax error → `{"error": "SyntaxError: …"}` with no steps.
  - A design problem → `{"unsupported": "design"}`.
  - A list of 100 ints → `items` has length 64 and `more == 36`.
  - A dict holding itself → no crash.
- [ ] **Step 2:** `.venv/bin/pytest tests/test_trace.py -q`. Expected: FAIL (the module is missing).
- [ ] **Step 3: Implement.**
  - The trace function returns itself for `<solution>` frames only, and records on `line`, `return` and `exception`.
  - Locals are snapshotted per frame, skipping `self` and dunder names.
  - The frame stack is built by walking `f_back` while the frame is a `<solution>` frame.
  - Raise an internal `_StopTrace` at the cap.
  - `sys.settrace(None)` goes in `finally`.
- [ ] **Step 4:** `.venv/bin/pytest -q`. Expected: PASS, including the existing judge tests.
- [ ] **Step 5:** `git commit -m "record a step-by-step trace of a solution"`

### Task 2: Run traces in the worker

**Files:**
- Modify: `web/src/runner/pyodideCore.ts`, `worker.ts`, `client.ts`
- Modify: the bundle or judge file list, so `trace.py` ships to the browser (find where `harness.py` is listed).
- Create: `web/src/domain/trace.ts` (the TS types for the step JSON above, exactly)
- Test: `web/src/runner/pyodideCore.test.ts`, `client.test.ts`

**Interfaces:**
- `traceInPyodide(py, code, problem, index): TraceResult`
- `Runner.trace(code, problem, index): Promise<TraceOutcome>`, where `TraceOutcome = {timedOut:false; result: TraceResult} | {timedOut:true}`. It uses the same 10 s timeout and worker reset as `runTests`.
- `TraceResult` is the union of `{steps, heap, stopped?, error?}`, `{error}` and `{unsupported:'design'}`.

- [ ] **Step 1: Failing tests.**
  - The real-Pyodide test traces valid-palindrome example 0 and gets a `return` last step.
  - `client.test` checks that a fake worker answering `trace` resolves, and that a silent worker times out and restarts.
- [ ] **Step 2:** run `npx vitest run src/runner`. Expected: FAIL.
- [ ] **Step 3:** implement, with a new worker message `{type:'trace', id, code, problem, index}`. The reply reuses `result`-style routing.
- [ ] **Step 4:** run `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** `git commit -m "run traces in the python worker"`

### Task 3: Turn steps into scenes

**Files:**
- Create: `web/src/domain/scene.ts`
- Test: `web/src/domain/scene.test.ts`

**Interfaces:**
- `buildScene(result: TraceResult & {steps}, stepIndex: number, frameDepth?: number): Scene`
- `Scene = { line: number; frames: {name,depth}[]; shownDepth: number; items: SceneItem[]; returned?: Value; error?: string; caption: string }`
- `SceneItem` is a discriminated union, and each item has `changed: boolean`:
  - `{kind:'array', name, cells: Value[], more?, pointers: {name, index}[]}`
  - `{kind:'map', name, entries}`
  - `{kind:'set', name, items}`
  - `{kind:'scalar', name, value}`
  - `{kind:'linked', name, nodes: {id, val}[], pointers: {name, id}[]}`
  - `{kind:'tree', name, nodes: {id, val, x, depth}[], edges: [id,id][], pointers}`

Rules:
- **Pointers.** An int scalar becomes a pointer of a list when `0 <= value < len` and its name is one of `i j k l r left right lo hi mid start end p q slow fast idx`.
  - If there are several lists, pick the first list (by local order) that it fits; that variable is then not drawn as a scalar.
  - A node-valued variable becomes a pointer on the linked or tree item that contains that id. The first variable holding a given root/head draws the structure; the other variables only label it.
- **Changes.** `changed` compares against the same frame at the previous step, using a deep compare of the snapshot (for a node, compare the heap content reachable from it).
- **Tree layout.** `x` comes from an in-order index; `depth` is the level.
- **Caption.** The text description, e.g. `"Line 5 · l = 0, r = 2"`. It lists changed scalars first, at most 4.

- [ ] **Step 1: Failing tests.**
  - Each rule above gets one test: pointer attach, a non-pointer int staying a scalar, aliasing, changed flags, tree layout x order, and caption text.
  - `frameDepth` selects a lower frame.
- [ ] **Step 2:** run them; they fail.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** `git commit -m "turn trace steps into scenes"`

### Task 4: Draw the scene

**Files:**
- Create: `web/src/ui/visualizer/Stage.tsx`, `ArrayView.tsx`, `MapView.tsx`, `LinkedView.tsx`, `TreeView.tsx`, `ScalarView.tsx`
- Create: `web/src/styles/visualizer.css` (imported in main.tsx after motion.css)
- Modify: `web/src/styles/tokens.css` (add `--stage-bg: #1b1f2a`, `--stage-ink: #f1f3f8`, `--stage-line: #3a4152`, in both themes)
- Test: `web/src/ui/visualizer/Stage.test.tsx`

**Interfaces:**
- `<Stage scene={Scene} />`
- What it draws:
  - **Array:** cells as boxes with an index below each; pointer arrows under their cell, labelled with the name.
  - **Linked:** nodes joined by arrows, with pointer labels above.
  - **Tree:** SVG with nodes at (x, depth) and edges between them.
  - **Map:** key → value chips. **Scalar:** `name = value` pills.
- Changed items or cells get `is-changed` (gold pulse). Returned values get `is-returned` (green).
- Pointers move with a CSS `transform` transition, keyed by name so they slide. All of that motion goes away under reduced motion.
- `role="img"`, with `aria-label` set to the scene caption.

- [ ] **Step 1: Failing tests.**
  - An array scene draws its cells in order, and an `l` pointer under cell 0.
  - A changed cell has `is-changed`.
  - A linked scene draws 3 nodes and 2 arrows.
  - A tree scene draws 3 circles and 2 edges.
  - The scene's `aria-label` equals its caption.
  - Under reduced motion, no `anim-*` class and no transition class is applied.
- [ ] **Step 2:** run them; they fail.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** `git commit -m "draw arrays, maps, lists and trees"`

### Task 5: The player and the Visualize tab

**Files:**
- Create: `web/src/ui/visualizer/Visualizer.tsx`, `Player.tsx`
- Modify: `web/src/ui/SolveScreen.tsx`. Add a `'visualize'` tab labelled "Visualize" after Code.
  - On desktop it sits in the right column with Code and Results.
  - It reads the current editor code, not the saved draft.
- Test: `web/src/ui/visualizer/Visualizer.test.tsx`, plus one case in `SolveScreen.test.tsx`

**Interfaces:**
- `<Visualizer problem code runner />`. It shows a "Watch it run" primary button, then the example picker, then the player.
- Player controls:
  - ⏮ / ◀ / ▶⏸ / ▶ / ⏭, with aria-labels First step / Previous step / Play / Pause / Next step / Last step;
  - a step slider with `aria-label="Step"`;
  - a speed radiogroup with 0.5× / 1× / 2×;
  - Left and Right arrow keys step when the player has focus.
- Play advances one step every 600 ms ÷ speed and stops at the end.
- Code strip: the current code, read-only, with the current `line` highlighted and scrolled into view.
- Call stack: shown when there is more than one frame. Tapping a frame sets `frameDepth`.
- Messages:
  - while recording: "Recording…";
  - on timeout: "Took longer than 10 seconds, so the recording stopped.";
  - `stopped: 'cap'`: "Stopped after 2000 steps (is there an infinite loop?)";
  - `error` with no steps: the error text;
  - `unsupported`: "Visualizing class problems is coming later."
- Re-recording happens only when "Watch it run" is pressed again; editing code doesn't auto-run.

- [ ] **Step 1: Failing tests.** Use a fake runner returning a canned trace.
  - Next/Prev/First/Last change the "Step n of N · line L" readout.
  - Play reaches the end. Use fake timers; nothing awaits IndexedDB here.
  - The arrow keys step.
  - Each message above appears for its case.
  - The SolveScreen Visualize tab renders the Visualizer.
- [ ] **Step 2:** run them; they fail.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** `git commit -m "visualize tab with a step player"`

### Task 6: Polish and verify end to end

**Files:**
- Modify: `web/src/styles/visualizer.css`, `README.md`
- Add: `docs/screenshots/visualize.png`

- [ ] **Step 1: Motion polish.**
  - Changed cells pulse gold for 300 ms.
  - Pointers slide over 250 ms with ease-out.
  - New list or tree nodes fade and scale in.
  - None of this happens under reduced motion.
- [ ] **Step 2: End to end on a scratch DB copy and a second server on :8001.** Never use the real :8000 or `~/.leetlocal/leetlocal.db`. At 390 px and at desktop width:
  1. Valid Palindrome (two pointers): `l` and `r` slide.
  2. Daily Temperatures (stack): the stack list grows and shrinks, and `i` slides.
  3. Generate Parentheses (recursion): the call stack shows depth, and tapping a lower frame shows it.
  (Linked lists and trees aren't authored yet, since only the first three units exist, so `LinkedView` and `TreeView` are verified by Task 1 and Task 4 tests until Plan 2 adds those units.)
  4. An infinite loop gives the cap message.
  5. A syntax error gives the error text.
  6. Min Stack gives "coming later".
  7. Dark mode, then reduced motion.
- [ ] **Step 3:** take the screenshot and update the README.
- [ ] **Step 4:** `git commit -m "polish the visualizer"`
