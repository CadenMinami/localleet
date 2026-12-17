# Live Visualizer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Visualize tab into a live view that replays the user's own code about half a second after they stop typing, with values physically moving between places, beside the editor on desktop.

**Architecture:** The Python tracer and `buildScene` stay. A new pure module (`domain/moves.ts`) compares two neighbouring scenes plus the source line that ran, and returns a list of moves and one narration sentence. The stage gets the demo's tile look and gives every drawn piece an address (`data-vz`). A flight layer captures where pieces are before a step, the stage draws the next step, and the layer flies copies between the old and new positions. A director replaces the fixed-timer player. A live hook records on a debounce through a runner that now runs one request at a time.

**Tech Stack:** Preact + TypeScript (strict), Vite, Vitest + jsdom + @testing-library/preact, CodeMirror 6, Pyodide in a Web Worker, Web Animations API.

**Spec:** `docs/superpowers/specs/2026-12-16-live-visualizer-design.md`. The approved look and motion is the throwaway demo at `/Users/caden/leetlocal/.claude/plans/live-visualizer-demo.html` (read it for colours, sizes and timings; do not copy it wholesale).

## Global Constraints

- Debounce before a live recording: 500 ms after the last edit.
- Live recordings time out after 3000 ms; Run and Submit keep their 10 000 ms limit (`RUN_TIMEOUT_MS`).
- Run and Submit must behave exactly as before: never delayed by more than one in-flight live recording, never reported as timed out because of one.
- A move whose source is unclear never flies; the value pops in where it lands.
- Speeds stay 0.5×, 1×, 2×. At 1×: flight 720 ms, pointer glide 500 ms, landing squash 450 ms, pause after a step 380 ms, rest at the end before looping 2500 ms. Every duration divides by the speed.
- Reduced motion (`prefersReducedMotion()`): no flights, no glides, no looping autoplay; steps change in place, narration still shows, stepping is by hand.
- Colours: moving values gold (`--gold`), pointer and the box it is on blue (`--blue`), the returned answer green (`--green`). Tiles have a darker bottom edge (`box-shadow: 0 5px 0 <edge>`).
- Font: `--font-ui: 'Avenir Next', Avenir, 'Nunito', system-ui, sans-serif` app-wide. Code font unchanged (IBM Plex Mono).
- Narration sentences (exact formats, values written Python-style with `formatValue` from `ui/visualizer/format.ts` semantics):
  - assignment from a place: `n takes nums[1]` / `best takes cur`
  - computed assignment: `need = 13 − 8 = 5` (operands in the order written, U+2212 minus sign for `-`)
  - other new value: `count = 3`
  - map store: `seen[8] = 1`
  - membership: `is 5 in seen? yes` / `is 5 in seen? no`
  - comparison: `compare nums[l] and nums[r]`
  - append/push: `push 4 onto stack`; pop: `pop 4 off stack`
  - swap: `swap nums[0] and nums[3]`
  - pointer move only: `i moves to 2`
  - return: `return [1, 3]`
  - fresh call: `call dfs(…)` with the function name; leaving a call: `back in twoSum`
  - nothing visible: empty string
- Phone layout (390 px wide) is the main one; check both widths.
- Must keep working offline; nothing here talks to the Mac.
- Comments: plain language. Commits: short, human, no AI mentions, no Co-Authored-By.
- Never touch `/Users/caden/leetlocal` outside this worktree, and never the real database `~/.leetlocal/leetlocal.db` or the server on port 8000.

## Review Focus

1. **Half-typed code while typing** (unclosed bracket, `whil`, a stray indent): the last good animation keeps playing with a quiet note; no error flashes on every keystroke. → Task 6 test `keeps the last good recording when the new code fails`.
2. **Pressing Submit while a live recording is still running**: Submit's result is correct and not "Time limit exceeded". → Task 1 test `a live trace that times out does not strand a queued run`.
3. **A step that changes several things at once** (tuple assignment `l, r = l + 1, r - 1`, `nums[i], nums[j] = nums[j], nums[i]`): swap is recognised; pointer moves glide; nothing flies from a wrong place. → Task 2 tests for swap and tuple pointer moves.
4. **Values that appear in more than one place** (`nums = [3, 3]`, `n` equals another variable): a flight comes from a place written on the line, never from an unrelated equal value. → Task 2 test `flies from the place named on the line, not another equal value`.
5. **Recursion** (a call and a return between two steps): no flights across frames, narration says `call dfs(…)` / `back in …`. → Task 2 test for frame changes.

---

### Task 1: One request at a time in the runner, with a short limit for live recordings

**Files:**
- Modify: `web/src/runner/client.ts`
- Test: `web/src/runner/client.test.ts`

**Interfaces:**
- Produces: `Runner.trace(code: string, problem: Problem, index: number, options?: { timeoutMs?: number; live?: boolean }): Promise<TraceOutcome>`. `live: true` marks a recording that may be dropped. A dropped live recording resolves to `{ timedOut: false, result: { error: 'superseded' } }`, exported as `SUPERSEDED: TraceResult`.
- Produces: `export const LIVE_TRACE_TIMEOUT_MS = 3000`.
- `runTests` and the existing `trace` signature (no options) behave as before.

Rules:
- Requests are sent to the worker one at a time, in order; each waits for the previous one to settle (answer, timeout, or crash). This is why a timeout can no longer strand another request: nothing else is in flight.
- While a request is waiting its turn, a newer `live` trace replaces any older waiting `live` trace (the older one resolves `SUPERSEDED`).
- When `runTests` is called, every waiting (not yet sent) `live` trace resolves `SUPERSEDED`.
- The timeout clock for a request starts when it is sent, not when it is queued.

- [ ] **Step 1: Write the failing tests** in `client.test.ts` using the existing fake-worker pattern there:
  - `runs one request at a time`: start a trace and a run together; the fake worker sees only one message until the first is answered.
  - `a live trace that times out does not strand a queued run`: with fake timers, start `trace(..., { live: true, timeoutMs: 3000 })` (worker never answers), then `runTests`; advance 3000 ms; the trace resolves `{ timedOut: true }`, a fresh worker is created, the run is sent to the fresh worker, answering it resolves the run with its results (not timed out).
  - `a newer live trace replaces an older waiting one`: while a run is in flight, queue live trace A then live trace B; A resolves `SUPERSEDED`; only B is sent after the run.
  - `a run drops waiting live traces`: while a live trace is in flight, queue live trace B, then call `runTests`; B resolves `SUPERSEDED`; the run is sent next.
  - `the timeout starts when the request is sent`: queue a run behind a slow (answered at 9 s) trace; the run is not timed out at 10 s after being queued.
- [ ] **Step 2:** Run `cd web && npx vitest run src/runner/client.test.ts`; expect the new tests to fail.
- [ ] **Step 3:** Implement a small queue in `Runner.request` (a promise chain plus a list of waiting live entries). Keep `replace()` as is.
- [ ] **Step 4:** Run the file again; all pass. Run `cd web && npx vitest run && npx tsc --noEmit`.
- [ ] **Step 5:** Commit: `git commit -m "run python requests one at a time"`

---

### Task 2: Work out what moved between two steps

**Files:**
- Create: `web/src/domain/moves.ts`
- Test: `web/src/domain/moves.test.ts`

**Interfaces:**
- Consumes: `Scene`, `SceneItem` from `domain/scene.ts` (unchanged).
- Produces:

```ts
/** Where a drawn piece lives on the stage. The stage writes these as data-vz attributes. */
export type Place =
  | { at: 'var'; name: string }                       // a plain variable's card
  | { at: 'cell'; name: string; index: number }       // one box of a list or string row
  | { at: 'index'; name: string; index: number }      // the index number under that box
  | { at: 'key'; name: string; key: string }          // a map key or set item (key = JSON of the key Value)
  | { at: 'value'; name: string; key: string }        // the value beside a map key
  | { at: 'whole'; name: string }                     // the whole drawing of a map, set, list or structure
  | { at: 'pointer'; name: string; pointer: string }  // a pointer badge on a list row
  | { at: 'return'; index?: number };                 // the returned value, or one box of a returned list

export type Move =
  | { kind: 'fly'; from: Place; to: Place; text: string }  // a copy of a value travels
  | { kind: 'enter'; to: Place }                           // a box drops in
  | { kind: 'leave'; from: Place; text: string }           // a box lifts off and fades
  | { kind: 'swap'; a: Place; b: Place }                   // two boxes trade places
  | { kind: 'look'; at: Place[] }                          // places light up together
  | { kind: 'find'; at: Place[]; found: Place | null }     // a membership test
  | { kind: 'glide'; pointer: Place; index: number }       // a pointer slides to a box
  | { kind: 'badge'; at: Place; text: string }             // a small sum shown over a card ("13 − 8")
  | { kind: 'land'; at: Place; tone: 'gold' | 'green' };   // a squash where something arrived

export interface StepMoves { moves: Move[]; say: string }

/** `ran` is the source text of the line that ran between `before` and `after` (before.line). */
export function buildMoves(before: Scene | null, after: Scene, ran: string): StepMoves;
export function placeKey(p: Place): string; // stable string form, used as the data-vz attribute value
```

`placeKey` formats: `var:n`, `cell:nums:1`, `index:nums:1`, `key:seen:8`, `value:seen:8`, `whole:seen`, `pointer:nums:i`, `return`, `return:0`.

Rules (in this order; a step can produce several moves):
1. `before` is null, or the shown frame differs (name or depth): no moves; say `call <name>(…)` when `after` is deeper, `back in <name>` when shallower, else empty.
2. Pointer moves: every pointer whose index changed gets a `glide`. If that is the only change, say `<p> moves to <index>`.
3. Swap: an array where exactly two cells changed and their values traded → one `swap`, say `swap <name>[a] and <name>[b]`.
4. Push/pop: an array that grew by one at the end → `enter` on the new cell, plus a `fly` into it if a source is found (rule 7), say `push <v> onto <name>`; shrank by one at the end → `leave` from the old last cell, say `pop <v> off <name>`. Treat `append` the same way.
5. Map/set: a new key → `enter` on `key`, and `fly`s into `key` and `value` from sources (rule 7); say `seen[8] = 1` (set: `add 8 to seen`). A changed value under an existing key → `fly` into `value`.
6. Scalar: a new or changed variable `x` → `fly` into `var:x` from a source (rule 7), else `land` only; say per the Global Constraints formats.
7. **Finding a source** for a value `v` landing at `x`, using `ran`:
   - If `ran` assigns a single name or subscript (`x = y`, `x = nums[i]`, `seen[n] = i`, `for i, n in enumerate(nums)`) and the right side (or the loop item) is one name or one subscript whose value in `before` (or, for a loop variable, the current item) equals `v`: fly from that place. `enumerate(nums)`: the index comes from `index:nums:i`, the item from `cell:nums:i`.
   - Else if the right side is an expression of names and numbers (`target - n`, `l + r`, `count + 1`): fly from each named place that is drawn, add a `badge` with the expression with values substituted (`13 − 8`), and say `need = 13 − 8 = 5`.
   - Else: no fly. `land` only.
   - Never search the whole stage for an equal value.
8. Membership: `ran` contains `<expr> in <name>` (not `for … in`) and `<name>` is a drawn map or set → `find` with `at` = [place of the expression, `whole:<name>`] and `found` = the matching `key` place or null; say `is <v> in <name>? yes|no`.
9. Comparison: `ran` is `if`/`while`/`elif` with `<`, `>`, `<=`, `>=`, `==`, `!=` between two names or subscripts that are drawn → `look` at both; say `compare <a> and <b>`.
10. Return: `after.returned` set → `fly` from each place named in the return expression into `return` / `return:<i>` (green), then `land` green; say `return <value>`.
11. Every arrival (`fly` target or `enter`) is followed by a `land` at the same place (gold; green for the return).

Parsing is by small regexes on `ran` (strip a trailing comment, handle `a, b = c, d` as pairs). Keep it plain; anything not matched falls to "no fly".

- [ ] **Step 1: Write the failing tests**, each building two small `Scene`s by hand (use `buildScene` on a tiny hand-written `TraceSteps` where easier) and asserting the exact `moves` and `say`:
  - Two Sum, `for i, n in enumerate(nums):` → `glide` of `i` to 1, `fly` `cell:nums:1`→`var:n` text `8`, `land var:n`; say `n takes nums[1]`.
  - `need = target - n` → `fly var:target→var:need`, `fly var:n→var:need`, `badge var:need "13 − 8"`, `land`; say `need = 13 − 8 = 5`.
  - `if need in seen:` miss → `find` with `found: null`, say `is 10 in seen? no`; hit → `found` = `key:seen:8`, say `is 8 in seen? yes`.
  - `seen[n] = i` → `enter key:seen:8`, `fly var:n→key:seen:8`, `fly var:i→value:seen:8` (i drawn as pointer: source is `pointer:nums:i`), `land`; say `seen[8] = 1`.
  - `return [seen[need], i]` → two green flies into `return:0` and `return:1`; say `return [1, 3]`.
  - `flies from the place named on the line, not another equal value`: `nums = [3, 3]`, `n = nums[1]` → the fly comes from `cell:nums:1`.
  - `nums[i], nums[j] = nums[j], nums[i]` → one `swap`; say `swap nums[0] and nums[3]`.
  - `l, r = l + 1, r - 1` → two `glide`s, no flies.
  - `stack.append(x)` → `enter cell:stack:2`, `fly var:x→cell:stack:2`; `stack.pop()` → `leave cell:stack:2`.
  - `count = foo(bar)` (unclear) → no `fly`, only `land var:count`; say `count = 3`.
  - Frame change → no moves, say `call dfs(…)`; back → `back in twoSum`.
  - `if nums[l] < nums[r]:` with l = 0 and r = 3 → `look` at `cell:nums:0` and `cell:nums:3` (the boxes those pointers are on); say `compare nums[l] and nums[r]`.
- [ ] **Step 2:** `cd web && npx vitest run src/domain/moves.test.ts` → fails (module missing).
- [ ] **Step 3:** Implement `moves.ts`. Keep helpers small; one file is fine if it stays under ~350 lines, otherwise split parsing into `domain/lineParse.ts`.
- [ ] **Step 4:** Tests pass; `npx tsc --noEmit` clean.
- [ ] **Step 5:** Commit: `git commit -m "work out what moved between two steps"`

---

### Task 3: The tile look, addressable pieces, and Avenir Next

**Files:**
- Modify: `web/src/styles/visualizer.css`, `web/src/styles/tokens.css` (font), `web/src/ui/visualizer/Stage.tsx`, `ArrayView.tsx`, `MapView.tsx`, `ScalarView.tsx`, `LinkedView.tsx`, `TreeView.tsx`
- Test: `web/src/ui/visualizer/Stage.test.tsx` (update and extend)

**Interfaces:**
- Consumes: `placeKey` from Task 2.
- Produces: every drawn piece carries `data-vz="<placeKey>"`: scalar card `var:x`, its value element `var:x` is on the card; each array box `cell:<name>:<i>`, each index label `index:<name>:<i>`, each pointer badge `pointer:<name>:<p>`; each map key `key:<name>:<json>` and its value `value:<name>:<json>`; each set item `key:<name>:<json>`; each drawing `whole:<name>`; the return area `return`, and each box of a returned list `return:<i>`.
- Produces: `Stage` props become `{ scene: Scene; hidden?: ReadonlySet<string> }`. Pieces whose `placeKey` is in `hidden` render with `visibility: hidden` (class `vz-pending`), so the flight layer can land on them before they show.

Look (match the demo; values are in the demo file):
- Stage: deep board `#141a2b` with a faint 22 px dot grid, 22 px radius.
- Array boxes and scalar cards: solid tile `#2a3654` with `box-shadow: 0 5px 0 #1a2238`, 14 px radius, white bold text. Scalar card: small name (code font, muted) above a big value.
- The box a pointer is on: blue tile, lifted 5 px. Pointer: blue pill badge with a small triangle above, gliding by `transform`.
- Map/set: a dark inset tray (`#0e1320`); each entry a key tile with the value on a darker badge beside it.
- Return: green tiles.
- Changed this step (existing `changed` flags): gold tile (`--gold`, dark text) briefly, not an outline.
- Linked lists and trees: same tile colours; existing layout.
- Long values keep the existing `cellWidth` widening.
- `--font-ui` changes to `'Avenir Next', Avenir, 'Nunito', system-ui, sans-serif` in `tokens.css`. Keep the Nunito imports in `main.tsx` as the fallback.
- Reduced motion: no lift transitions.

- [ ] **Step 1: Write failing tests** in `Stage.test.tsx`: a scene with scalar `n`, list `nums` with pointer `i`, dict `seen`, and a returned list renders elements with `data-vz` values `var:n`, `cell:nums:0`, `index:nums:0`, `pointer:nums:i`, `key:seen:3`, `value:seen:3`, `whole:seen`, `return:0`; and passing `hidden={new Set(['var:n'])}` gives that element the `vz-pending` class.
- [ ] **Step 2:** Run them, see them fail.
- [ ] **Step 3:** Implement the attributes, the `hidden` prop, and the restyle. Update existing assertions that depended on old markup only where the markup really changed.
- [ ] **Step 4:** `cd web && npx vitest run && npx tsc --noEmit` all pass.
- [ ] **Step 5:** Commit: `git commit -m "tile look for the visualizer, and avenir next"`

---

### Task 4: The flight layer

**Files:**
- Create: `web/src/ui/visualizer/flights.ts`
- Test: `web/src/ui/visualizer/flights.test.ts`

**Interfaces:**
- Consumes: `Move`, `Place`, `placeKey` (Task 2); `data-vz` attributes and `vz-pending` (Task 3).
- Produces:

```ts
/** Where each source piece is now, read before the next step is drawn (sources may vanish). */
export function captureSources(stage: HTMLElement, moves: Move[]): Map<string, DOMRect>;
/** Places that should stay hidden until something lands on them (fly/enter targets). */
export function pendingPlaces(moves: Move[]): Set<string>;
/** Plays the moves over the freshly drawn stage. Resolves when everything has landed. */
export function playMoves(stage: HTMLElement, moves: Move[], sources: Map<string, DOMRect>,
  opts: { speed: number; motion: boolean; onLanded?: (place: string) => void }): Promise<void>;
```

Behaviour:
- Ghosts are absolutely positioned inside an overlay `div.vz-flights` that `playMoves` appends to `stage` (stage is `position: relative`), so they scroll with the stage; positions are computed relative to the stage's rect.
- `fly`: gold tile ghost (green for `return*` targets) with the move's text, from the source rect to the target's rect, along an arc (rise ~34 px at the middle), 720 ms ÷ speed, easing `cubic-bezier(.35,.05,.25,1)`; the source element gets class `vz-lift` while it flies. On arrival call `onLanded(targetKey)`.
- Flies that start together run together (all `fly` moves of a step start at once; `badge`s show while they fly).
- `enter`: target scales in from 0.6 with the squash. `leave`: a ghost at the captured rect lifts 20 px and fades, 450 ms.
- `swap`: two ghosts cross on arcs in opposite directions.
- `glide`: no work here (CSS transition on the pointer).
- `look`: both places get `vz-look` (blue ring) for 550 ms. `find`: `vz-look` on all, then `found` gets `vz-found` (green) or the `whole` place gets `vz-shake`.
- `land`: class `vz-land` (squash keyframes, 450 ms), gold or green tone.
- Missing elements (a place not drawn, a cut-short list) are skipped silently.
- `motion: false` or no `Element.prototype.animate` (jsdom): do nothing but call `onLanded` for every target, and resolve.

- [ ] **Step 1: Failing tests** (jsdom): with `motion: false`, `playMoves` resolves and calls `onLanded` for each fly/enter target; `pendingPlaces` returns fly and enter targets only; `captureSources` returns rects for fly/leave/swap sources that exist and skips missing ones; with a stubbed `Element.prototype.animate` returning `{ finished: Promise.resolve() }`, a `fly` creates one ghost in `.vz-flights` with the move's text and removes it after landing.
- [ ] **Step 2:** Run, see them fail.
- [ ] **Step 3:** Implement; CSS for `.vz-flights`, `.vz-ghost`, `.vz-lift`, `.vz-look`, `.vz-found`, `.vz-shake`, `.vz-land`, `.vz-badge` goes in `visualizer.css`.
- [ ] **Step 4:** Tests and type check pass.
- [ ] **Step 5:** Commit: `git commit -m "fly values between places on the stage"`

---

### Task 5: The director and the narrator

**Files:**
- Modify: `web/src/ui/visualizer/Player.tsx` (becomes the director)
- Create: `web/src/ui/visualizer/Narrator.tsx`
- Test: `web/src/ui/visualizer/Player.test.tsx` (create, or extend `Visualizer.test.tsx` if player tests live there)

**Interfaces:**
- Consumes: `buildScene`, `pointerTargets` (existing); `buildMoves` (Task 2); `Stage` with `hidden` (Task 3); `captureSources`, `pendingPlaces`, `playMoves` (Task 4).
- Produces: `Player` props `{ result: TraceSteps; code: string; active?: boolean; autoplay?: boolean; onLine?: (line: number | null) => void; showCode?: boolean }`.
  - `autoplay` (default true): start playing on mount; at the last step rest 2500 ms ÷ speed and start again from step 0, until unmounted.
  - `onLine(line)`: called with the current step's line whenever it changes, and `null` on unmount (the editor highlight uses it).
  - `showCode` (default true): render the existing small code strip.
- `Narrator({ say }: { say: string })`: the duck (reuse the shape and colours from the demo's SVG: yellow round body, orange beak, one eye) beside a white speech bubble; empty `say` hides the bubble. The bubble is `aria-live="polite"`.

Behaviour:
- Playing step k → k+1: `moves = buildMoves(scene(k), scene(k+1), sourceLine(code, scene(k).line))`; `sources = captureSources(stage, moves)`; render scene k+1 with `hidden = pendingPlaces(moves)`; await `playMoves(...)`, revealing each place as `onLanded` fires; set the narration; wait 380 ms ÷ speed; continue.
- A step with no moves and empty `say` takes 380 ms ÷ speed.
- Stepping by hand (prev/next/slider/arrow keys) pauses, jumps straight to the step with no hidden pieces; Next plays that one step's moves at 2× speed.
- Leaving `active`, or unmounting, cancels any flight in progress (remove ghosts) and pauses.
- Reduced motion: `autoplay` is ignored (starts paused at step 0), no flights, narration still updates.
- Keep: transport buttons (aria-disabled pattern), slider, speed radios, call stack, `Step N of M · line L` readout, the existing step-cap and error messages.

- [ ] **Step 1: Failing tests** with a hand-made two-step Two Sum recording and fake timers, `playMoves` running in jsdom's no-animate mode:
  - autoplays from step 0 to the last step and loops back to step 0 after the rest;
  - shows the narration for the step it just played (`n takes nums[1]`);
  - calls `onLine` with each step's line, and `null` on unmount;
  - Next while playing pauses and shows the next step;
  - with reduced motion (stub `matchMedia`), it does not autoplay.
- [ ] **Step 2:** Run, see them fail.
- [ ] **Step 3:** Implement. Keep the loop in one effect driven by a cancel token; no fixed `setTimeout` per step beyond the waits listed.
- [ ] **Step 4:** All web tests and type check pass.
- [ ] **Step 5:** Commit: `git commit -m "play steps as moves, with the duck narrating"`

---

### Task 6: Live recording

**Files:**
- Create: `web/src/ui/visualizer/useLiveTrace.ts`
- Modify: `web/src/ui/visualizer/Visualizer.tsx`, `web/src/ui/SolveScreen.tsx` (pass `busy` while Run/Submit run)
- Test: `web/src/ui/visualizer/Visualizer.test.tsx`

**Interfaces:**
- Consumes: `Runner.trace(..., { live: true, timeoutMs: LIVE_TRACE_TIMEOUT_MS })`, `SUPERSEDED` (Task 1); `Player` (Task 5).
- `TraceRunner` interface gains the optional options argument.
- Produces: `useLiveTrace(args: { code: string; problem: Problem; example: number; runner: TraceRunner; enabled: boolean; busy: boolean }): { last: { result: TraceSteps; code: string; id: number } | null; note: string | null; recording: boolean }`.
- `Visualizer` props gain `busy?: boolean`; the "Watch it run" button and the idle hint are removed.

Behaviour:
- Records 500 ms after `code` or `example` last changed, only while `enabled` (the pane is in sight) and not `busy`. Also records once when it becomes enabled with code it hasn't recorded yet.
- A result with steps replaces `last` (new `id`, so the Player restarts) and clears `note`.
- A result with no steps, an error, a timeout, or `stopped` keeps `last` and sets `note`:
  - load/syntax error or error with no steps: `Showing your last version that ran. <error>`; if there is no `last`: just the error.
  - timed out: `Your code took longer than 3 seconds here. Run it to see what happens.`
  - `SUPERSEDED`: ignored entirely.
  - The existing `stopped: 'cap'` / `'size'` messages stay, shown with the new recording.
- Results from an older request than the newest are ignored (keep the `latest` counter idea).
- Same code + same example as `last` does not re-record.
- Design problems: unchanged "coming later" message. No examples: unchanged message.

- [ ] **Step 1: Failing tests** with a fake runner and fake timers:
  - records 500 ms after the code changes, not before;
  - does not record while `busy`, and records once `busy` ends;
  - does not record while not `enabled`;
  - `keeps the last good recording when the new code fails`: first code records steps; new code returns `{ error: 'SyntaxError: ... (line 3)' }`; the player still shows and the note reads `Showing your last version that ran. SyntaxError: ... (line 3)`;
  - a superseded result changes nothing;
  - picking Example 2 records Example 2.
- [ ] **Step 2:** Run, see them fail.
- [ ] **Step 3:** Implement the hook and wire it into `Visualizer`; `SolveScreen` passes `busy={!!running}`.
- [ ] **Step 4:** All web tests and type check pass.
- [ ] **Step 5:** Commit: `git commit -m "record live as you type"`

---

### Task 7: Side by side on desktop, and the running line in the editor

**Files:**
- Modify: `web/src/ui/SolveScreen.tsx`, `web/src/ui/Editor.tsx`, `web/src/styles/app.css`, `web/src/styles/visualizer.css`
- Test: `web/src/ui/SolveScreen.test.tsx`, `web/src/ui/Editor.test.tsx` (create if missing)

**Interfaces:**
- Consumes: `Player`'s `onLine` and `showCode` (Task 5), `Visualizer` (Task 6). This task adds `onLine?` and `showCode?` props to `Visualizer` and passes them through to `Player`.
- Produces: `Editor` prop `highlightLine?: number | null`: a full-width line decoration (class `cm-vz-line`: gold wash with a 4 px gold left edge) on that line; cleared on any document change, and when the prop becomes null.

Behaviour:
- Desktop (≥ 900 px): tabs read Problem · Visualize · Hints on the left and Code on the right. Visualize lives in the left column (grid column 1, full height); Code and Results stay in the right column at all times. `leftTab` becomes `'problem' | 'visualize' | 'hints'`; `rightTab` goes away. Run still switches the phone view to Results, and on desktop leaves the left column alone.
- Desktop: `Player` gets `showCode={false}` and `onLine` sets the editor's `highlightLine`. Phone: `showCode` stays true and no editor highlight.
- The Visualize pane counts as in sight when its tab is picked on a phone, or when it is the left tab on desktop (keep `isWide()`, and also listen for the media query changing).
- At 390 px nothing overflows sideways.

- [ ] **Step 1: Failing tests:**
  - SolveScreen (wide: stub `matchMedia('(min-width: 900px)')` true): picking Visualize keeps the Code editor rendered and visible-class, and Visualize takes the left column (has `is-left-active`);
  - SolveScreen (narrow): Visualize is a tab like before;
  - Editor: with `highlightLine={2}` the second line has `cm-vz-line`; typing removes it.
- [ ] **Step 2:** Run, see them fail.
- [ ] **Step 3:** Implement (a CodeMirror `StateField` + `StateEffect` for the line decoration).
- [ ] **Step 4:** All web tests, type check, and `make build` pass.
- [ ] **Step 5:** Commit: `git commit -m "visualize beside the editor on desktop"`

---

## After the tasks (controller, not a task)

Browser check on a scratch copy of the database and a second server on port 8001 (`LEETLOCAL_DB_PATH`, `LEETLOCAL_PORT`), at 1280 px and 390 px, and with reduced motion emulated: Two Sum typed from blank, Valid Palindrome, Daily Temperatures, Generate Parentheses, a syntax error mid-typing, `while True: pass`, Submit pressed during a live recording. Update `docs/screenshots/visualize.png` and the README's "Watch your code run" section.
