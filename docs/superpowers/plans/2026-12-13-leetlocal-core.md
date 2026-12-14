# leetlocal Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working offline LeetCode-style practice app on laptop and phone, with guided path, review sheet, streak, sync through the Mac, and local-model hints, proven on the first three NeetCode units (21 problems).

**Architecture:** A TypeScript web app holds everything needed to practise (problems, editor, in-browser Python, progress in IndexedDB) and installs for offline use. A small FastAPI server on the Mac serves the app, merges progress from each device into SQLite, and streams hints from Ollama. All review, streak, XP, and path state is computed from an append-only list of attempts, so sync is a union of records.

**Tech Stack:** Python 3.11+ (FastAPI, SQLite, httpx, pydantic, pytest) · TypeScript, Vite, Preact, CodeMirror 6, Pyodide, `idb`, vite-plugin-pwa, Vitest · Ollama · Tailscale.

**Spec:** `docs/superpowers/specs/2026-12-13-leetlocal-design.md`

**Scope:** This is plan 1 of 2. Plan 2 (`leetlocal-content`) authors the remaining 15 units (129 problems) using the format and checks built here; it is written after this plan ships.

## Global Constraints

- Python: type hints on everything; small modules; plain-language comments.
- No Docker, no cloud services, no accounts or login.
- Everything except sync and hints must work with no network.
- Problem statements, tests, and solutions are written fresh; never copy LeetCode or NeetCode text. Each problem links to its LeetCode original.
- The assistant must never be sent a reference solution and must be instructed not to write solving code.
- Before using FastAPI, Pyodide, CodeMirror 6, vite-plugin-pwa, `idb`, or the Ollama HTTP API, look up current docs (Context7) rather than relying on memory.
- Git: `.gitignore` excludes `.claude/`; commit messages short and human; no AI or co-author mentions.
- Days are `YYYY-MM-DD` strings in the device's local time, stored on the attempt when it is made and never recomputed.

## Review Focus

1. **Runaway user code** (infinite loop, giant print): app stays usable and shows "Time limit exceeded" within 10 s. Test in Task 10.
2. **Broken user code** (syntax error, no `Solution` class, wrong method name, raises): one clear error result per test, never a crash. Tests in Task 2.
3. **Both devices offline, then sync in either order:** both attempts kept, identical schedule on both devices. Tests in Tasks 5 and 9.
4. **Midnight and time zones:** an attempt at 23:58 and one at 00:02 count for different days; a streak does not change when the device later changes time zone. Test in Task 8.
5. **Mac or Ollama unreachable mid-session:** hint panel says so and solving, submitting, and rating carry on. Tests in Tasks 6 and 14.

## File Structure

```
leetlocal/
  .gitignore  README.md  Makefile
  problems/
    catalog.yaml                 # all 150: slug, title, unit, difficulty, url
    <unit-slug>/<slug>.yaml      # one authored problem each
  judge/                         # pure Python; runs in CPython and in Pyodide
    harness.py                   # runs user code against tests
    structures.py                # ListNode / TreeNode and list converters
    compare.py                   # output comparison modes
  tools/
    schema.py                    # pydantic models for catalog + problem files
    build_bundle.py              # problems/ + judge/ -> web/public/bundle.json
    eval_hints.py                # tries hint prompts against candidate models
  server/leetlocal_server/
    app.py  config.py  storage.py  sync.py
    hints/provider.py  hints/ollama.py  hints/prompt.py  hints/routes.py
  tests/                         # pytest: judge, tools, server
  web/
    src/domain/   types.ts schedule.ts streak.ts xp.ts path.ts importSpread.ts
    src/store/    db.ts syncClient.ts
    src/runner/   worker.ts client.ts
    src/hints/    hintClient.ts
    src/ui/       App.tsx PathScreen.tsx ProblemsScreen.tsx SolveScreen.tsx
                  ReviewSheet.tsx SettingsScreen.tsx ImportChecklist.tsx
                  Editor.tsx KeyRow.tsx HintPanel.tsx StreakHeader.tsx
    src/styles/   tokens.css app.css
```

Shared record shapes (TypeScript names; the server uses the same field names in JSON):

```ts
type Rating = 'failed' | 'shaky' | 'easy';
interface Attempt {
  id: string;            // uuid
  problemSlug: string;
  deviceId: string;
  createdAt: string;     // ISO UTC
  localDay: string;      // YYYY-MM-DD, device local
  kind: 'solve' | 'import';
  passed: boolean;
  rating: Rating | null; // null only for kind 'import'
  maxHintLevel: 0 | 1 | 2 | 3;
  code: string;
  dueDay: string | null; // set only for kind 'import'
}
interface KvRecord { key: string; value: unknown; updatedAt: string; }
// keys: `draft:<slug>` `notes:<slug>` `due:<slug>` `settings`
```

---

### Task 1: Repo, catalog, and schema

**Files:** Create `.gitignore`, `Makefile`, `pyproject.toml`, `problems/catalog.yaml`, `tools/schema.py`, `tests/test_catalog.py`

**Produces:**
- `tools.schema.CatalogEntry(slug: str, title: str, unit: str, difficulty: Literal['easy','medium','hard'], url: str)`
- `tools.schema.Unit(slug: str, title: str)`; `tools.schema.Catalog(units: list[Unit], problems: list[CatalogEntry])`
- `tools.schema.load_catalog(path: Path) -> Catalog`
- Unit order (this is the path order): arrays-hashing, two-pointers, stack, binary-search, sliding-window, linked-list, trees, tries, heap, backtracking, graphs, dp-1d, intervals, greedy, advanced-graphs, dp-2d, bit-manipulation, math-geometry.

- [ ] **Step 1:** `git init` in `/Users/caden/leetlocal`; `.gitignore` with `.claude/`, `.venv/`, `node_modules/`, `web/dist/`, `web/public/bundle.json`, `*.db`, `__pycache__/`. Create venv (`python3 -m venv .venv`), `pyproject.toml` with deps `fastapi`, `uvicorn`, `httpx`, `pydantic`, `pyyaml`, dev `pytest`, `pytest-asyncio`. Commit the existing spec and this plan.
- [ ] **Step 2: Failing test** `tests/test_catalog.py`

```python
EXPECTED = {"arrays-hashing": 9, "two-pointers": 5, "stack": 7, "binary-search": 7,
            "sliding-window": 6, "linked-list": 11, "trees": 15, "tries": 3, "heap": 7,
            "backtracking": 9, "graphs": 13, "dp-1d": 12, "intervals": 6, "greedy": 8,
            "advanced-graphs": 6, "dp-2d": 11, "bit-manipulation": 7, "math-geometry": 8}

def test_catalog_is_the_150():
    cat = load_catalog(Path("problems/catalog.yaml"))
    assert [u.slug for u in cat.units] == list(EXPECTED)
    assert len(cat.problems) == 150
    assert len({p.slug for p in cat.problems}) == 150
    assert Counter(p.unit for p in cat.problems) == EXPECTED
    assert all(p.url.startswith("https://leetcode.com/problems/") for p in cat.problems)
```

- [ ] **Step 3:** Run `pytest tests/test_catalog.py`; expect failure (no module).
- [ ] **Step 4:** Implement `tools/schema.py` and write `catalog.yaml` listing the NeetCode 150 (title, difficulty, LeetCode URL), problems within a unit ordered easy → hard.
- [ ] **Step 5:** Run again; expect pass. Commit: `catalog of the 150 and schema`.

### Task 2: Judge — function problems and comparison

**Files:** Create `judge/harness.py`, `judge/compare.py`, `tests/test_harness.py`, `tests/test_compare.py`

**Produces:**
- `judge.compare.outputs_match(actual: object, expected: object, mode: str) -> bool` with modes `exact`, `unordered` (list order ignored), `unordered_nested` (outer and inner list order ignored), `float` (abs diff ≤ 1e-5).
- `judge.harness.run_tests(user_code: str, problem: dict, which: str) -> list[dict]`, `which` is `'examples'` or `'all'`. Each result: `{"index": int, "passed": bool, "input": str, "expected": str, "actual": str, "stdout": str, "error": str | None}`.
- Problem dict fields used here: `kind: 'function'`, `method: str`, `compare: str`, `tests: [{"args": [...], "expected": ..., "example": bool}]`.
- `judge/` imports only the standard library (it must load in Pyodide).

- [ ] **Step 1: Failing tests**

```python
TWO_SUM = {"kind": "function", "method": "twoSum", "compare": "exact",
           "tests": [{"args": [[2, 7, 11, 15], 9], "expected": [0, 1], "example": True},
                     {"args": [[3, 3], 6], "expected": [0, 1], "example": False}]}
GOOD = "class Solution:\n    def twoSum(self, nums, target):\n        seen = {}\n        for i, n in enumerate(nums):\n            if target - n in seen: return [seen[target - n], i]\n            seen[n] = i\n"

def test_good_solution_passes_all():
    assert [r["passed"] for r in run_tests(GOOD, TWO_SUM, "all")] == [True, True]

def test_examples_only_runs_example_tests():
    assert len(run_tests(GOOD, TWO_SUM, "examples")) == 1

def test_wrong_answer_reports_actual():
    r = run_tests("class Solution:\n    def twoSum(self, nums, target): return []", TWO_SUM, "all")[0]
    assert r["passed"] is False and r["actual"] == "[]" and r["error"] is None

def test_syntax_error_is_reported_per_test_not_raised():
    rs = run_tests("class Solution:\n  def twoSum(self", TWO_SUM, "all")
    assert len(rs) == 2 and all("SyntaxError" in r["error"] for r in rs)

def test_missing_class_and_missing_method_and_exception():
    assert "Solution" in run_tests("x = 1", TWO_SUM, "all")[0]["error"]
    assert "twoSum" in run_tests("class Solution: pass", TWO_SUM, "all")[0]["error"]
    assert "ZeroDivisionError" in run_tests("class Solution:\n    def twoSum(self, a, b): return 1/0", TWO_SUM, "all")[0]["error"]

def test_print_is_captured_and_args_not_shared_between_tests():
    code = "class Solution:\n    def twoSum(self, nums, target):\n        print('hi'); nums.clear(); return [0, 1]"
    rs = run_tests(code, TWO_SUM, "all")
    assert rs[0]["stdout"] == "hi\n" and rs[1]["input"].startswith("[3, 3]")

def test_compare_modes():
    assert outputs_match([1, 2], [2, 1], "unordered") and not outputs_match([1, 2], [2, 1], "exact")
    assert outputs_match([["b", "a"], ["c"]], [["c"], ["a", "b"]], "unordered_nested")
    assert outputs_match(0.3000001, 0.3, "float")
```

- [ ] **Step 2:** Run `pytest tests/test_harness.py tests/test_compare.py`; expect failure.
- [ ] **Step 3:** Implement. User code is `exec`'d once into a fresh namespace; each test deep-copies its args, makes a fresh `Solution()`, and captures stdout (cap stored stdout at 10,000 characters).
- [ ] **Step 4:** Run; expect pass. Commit: `judge for function problems`.

### Task 3: Judge — design problems, in-place problems, lists and trees

**Files:** Create `judge/structures.py`; modify `judge/harness.py`; create `tests/test_harness_kinds.py`

**Produces:**
- `judge.structures.ListNode`, `TreeNode`; `list_to_linked(values: list) -> ListNode | None`, `linked_to_list(node) -> list`, `list_to_tree(values: list) -> TreeNode | None` (LeetCode level-order with `None` gaps), `tree_to_list(node) -> list`.
- Problem dict additions: `kind: 'design'` with `class_name: str` and tests `{"ops": [...], "args": [[...], ...], "expected": [...]}`; optional `params: [type, ...]` and `returns: type` where type is `'plain' | 'linked_list' | 'tree'`; optional `in_place: int` (index of the argument compared instead of the return value).
- `ListNode` and `TreeNode` are placed in the user code's namespace before it runs.

- [ ] **Step 1: Failing tests** — one per kind:

```python
def test_design_problem_runs_op_sequence():
    problem = {"kind": "design", "class_name": "MinStack", "compare": "exact", "tests": [{
        "ops": ["MinStack", "push", "push", "getMin", "pop", "getMin"],
        "args": [[], [2], [1], [], [], []], "expected": [None, None, None, 1, None, 2], "example": True}]}
    assert run_tests(MIN_STACK_SOLUTION, problem, "all")[0]["passed"]

def test_in_place_compares_the_mutated_argument():
    problem = {"kind": "function", "method": "reverseString", "compare": "exact", "in_place": 0,
               "tests": [{"args": [["a", "b"]], "expected": ["b", "a"], "example": True}]}
    assert run_tests("class Solution:\n    def reverseString(self, s): s.reverse()", problem, "all")[0]["passed"]

def test_linked_list_params_and_return_are_converted():
    problem = {"kind": "function", "method": "reverseList", "compare": "exact",
               "params": ["linked_list"], "returns": "linked_list",
               "tests": [{"args": [[1, 2, 3]], "expected": [3, 2, 1], "example": True}]}
    assert run_tests(REVERSE_LIST_SOLUTION, problem, "all")[0]["passed"]

def test_tree_round_trip():
    assert tree_to_list(list_to_tree([1, None, 2, 3])) == [1, None, 2, 3]
```

- [ ] **Step 2:** Run; expect failure. **Step 3:** Implement. **Step 4:** Run; expect pass. Commit: `judge handles design, in-place, lists, trees`.

### Task 4: Units 1–3 problems, checks, and bundle

**Files:** Create 21 files under `problems/arrays-hashing/`, `problems/two-pointers/`, `problems/stack/`; modify `tools/schema.py`; create `tools/build_bundle.py`, `tests/test_problems.py`, `tests/test_bundle.py`

**Produces:**
- `tools.schema.Problem`: `slug`, `statement` (markdown), `constraints: list[str]`, `starter: str`, `solution: str`, plus every judge field from Tasks 2–3. `load_problem(path: Path) -> Problem`.
- `tools.build_bundle.build(root: Path) -> dict` returning `{"units": [...], "problems": [{...catalog fields, "authored": bool, ...problem fields without "solution"}], "judge": {"harness.py": str, "compare.py": str, "structures.py": str}}`; `python -m tools.build_bundle` writes `web/public/bundle.json`.
- Each authored problem: at least 2 example tests and at least 8 tests total, including the smallest valid input.

- [ ] **Step 1: Failing tests**

```python
AUTHORED = sorted(Path("problems").glob("*/*.yaml"))

def test_first_three_units_are_fully_authored():
    cat = load_catalog(Path("problems/catalog.yaml"))
    want = {p.slug for p in cat.problems if p.unit in ("arrays-hashing", "two-pointers", "stack")}
    assert want <= {p.stem for p in AUTHORED} and len(want) == 21

@pytest.mark.parametrize("path", AUTHORED, ids=lambda p: p.stem)
def test_problem_is_sound(path):
    p = load_problem(path)
    assert sum(t["example"] for t in p.tests) >= 2 and len(p.tests) >= 8
    assert all(r["passed"] for r in run_tests(p.solution, p.model_dump(), "all"))
    assert not all(r["passed"] for r in run_tests(p.starter, p.model_dump(), "all"))
    assert "leetcode.com" not in p.statement

def test_bundle_never_contains_solutions():
    bundle = build(Path("."))
    assert len(bundle["problems"]) == 150 and "solution" not in json.dumps(bundle)
    assert sum(p["authored"] for p in bundle["problems"]) >= 21
```

- [ ] **Step 2:** Run; expect failure. **Step 3:** Extend the schema, write `build_bundle.py`, and author the 21 problems (statement in own words, starter with the method signature and `pass`). **Step 4:** Run `pytest tests/test_problems.py tests/test_bundle.py`; expect pass. Commit per unit: `arrays and hashing problems`, etc.

### Task 5: Server — storage and sync

**Files:** Create `server/leetlocal_server/{app.py,config.py,storage.py,sync.py}`, `tests/test_sync.py`

**Produces:**
- `config.Settings` (env-driven): `db_path: Path = ~/.leetlocal/leetlocal.db`, `ollama_url: str = "http://localhost:11434"`, `hint_model: str = "gemma4:26b"`, `web_dist: Path = web/dist`, `port: int = 8000`.
- `storage.Store(db_path)`: `add_attempts(list[dict]) -> None` (ignores ids already stored), `upsert_kv(list[dict]) -> None` (keeps the newer `updatedAt`), `changes_since(cursor: int) -> tuple[list[dict], list[dict], int]`. Every stored or updated row gets the next value of one increasing counter.
- `POST /api/sync` body `{"deviceId": str, "cursor": int, "attempts": [Attempt], "kv": [KvRecord]}` → `{"cursor": int, "attempts": [Attempt], "kv": [KvRecord]}` (everything stored after the caller's cursor, including what it just sent).
- `GET /api/health` → `{"ok": true}`. `create_app(settings: Settings) -> FastAPI`.

- [ ] **Step 1: Failing tests** (FastAPI test client, temp db)

```python
def test_two_offline_devices_both_keep_their_attempts(client):
    a, b = attempt("two-sum", device="laptop"), attempt("two-sum", device="phone")
    client.post("/api/sync", json=body("laptop", 0, [a]))
    got_b = client.post("/api/sync", json=body("phone", 0, [b])).json()
    got_a = client.post("/api/sync", json=body("laptop", 1, [])).json()
    assert {x["id"] for x in got_b["attempts"]} == {a["id"], b["id"]}
    assert [x["id"] for x in got_a["attempts"]] == [b["id"]]

def test_resending_an_attempt_does_not_duplicate(client): ...   # same id twice -> stored once
def test_kv_newer_edit_wins_regardless_of_arrival_order(client): ...  # older updatedAt arriving later is ignored
def test_cursor_returns_only_new_rows(client): ...
```

- [ ] **Step 2:** Run `pytest tests/test_sync.py`; expect failure. **Step 3:** Implement. **Step 4:** Run; expect pass. Commit: `sync server`.

### Task 6: Server — hints

**Files:** Create `server/leetlocal_server/hints/{provider.py,ollama.py,prompt.py,routes.py}`, `tests/test_hints.py`

**Produces:**
- `provider.ChatMessage = TypedDict{role: str, content: str}`; `class HintProvider(Protocol): def stream(self, messages: list[ChatMessage]) -> AsyncIterator[str]`; `class HintUnavailable(Exception)`.
- `ollama.OllamaProvider(base_url: str, model: str)` implementing it over Ollama's streaming chat endpoint; connection failure raises `HintUnavailable`.
- `prompt.build_messages(req: HintRequest) -> list[ChatMessage]`; `HintRequest`: `title: str`, `statement: str`, `code: str`, `failingTest: str | None`, `level: 1 | 2 | 3 | None`, `question: str | None`, `history: list[ChatMessage]`.
- System rules, fixed copy: never write Python that solves the problem; no code blocks except pseudocode at level 3; level 1 = one or two sentences pointing at the idea; level 2 = the approach in words, with complexity; level 3 = numbered pseudocode outline; refer to the user's code; if asked for the answer, decline and offer the next hint level.
- `POST /api/hint` → `text/plain` stream; `503 {"error": "hint_model_unreachable"}` when the provider raises before the first chunk.

- [ ] **Step 1: Failing tests** with a `FakeProvider`

```python
def test_prompt_carries_statement_code_failing_test_and_level():
    msgs = build_messages(req(level=2, code="def x(): pass", failingTest="input [3,3]"))
    text = " ".join(m["content"] for m in msgs)
    assert "def x(): pass" in text and "input [3,3]" in text and "approach in words" in text
    assert msgs[0]["role"] == "system" and "never write Python that solves" in msgs[0]["content"]

def test_hint_route_streams_chunks(client_with(FakeProvider(["Think ", "about ", "a map."]))): ...  # body == "Think about a map."
def test_hint_route_returns_503_when_model_unreachable(client_with(FailingProvider())): ...
def test_request_schema_has_no_solution_field(): assert "solution" not in HintRequest.model_fields
```

- [ ] **Step 2:** Run; expect failure. **Step 3:** Implement. **Step 4:** Run; expect pass. Commit: `hint endpoint`.

### Task 7: Web scaffold and review scheduling

**Files:** Create `web/` (Vite + Preact + TypeScript + Vitest), `web/src/domain/types.ts`, `web/src/domain/schedule.ts`, `web/src/domain/schedule.test.ts`

**Produces:**
- `types.ts`: `Attempt`, `KvRecord`, `Rating` (above), `Unit`, `Problem`, `Bundle`, `TestResult` mirroring the bundle and judge shapes.
- `addDays(day: string, n: number): string`.
- `reviewState(attempts: Attempt[], dueOverride: string | null): { intervalDays: number; dueDay: string | null; lastRating: Rating | null; attemptCount: number; lastSolvedDay: string | null }` for one problem's attempts.
- Rule: walk attempts by `createdAt`. `failed` → interval 1; `shaky` → 3; `easy` → `max(7, 2 × previous interval)`. Due = that attempt's `localDay` + interval. An `import` attempt sets due to its `dueDay` and interval 0. `dueOverride`, when set, replaces the due day. No attempts → `dueDay: null`.

- [ ] **Step 1:** Scaffold `web/` (`npm create vite`, Preact TS template), add Vitest, `npm test` script.
- [ ] **Step 2: Failing tests**

```ts
test('failed comes back tomorrow, shaky in 3 days', () => {
  expect(reviewState([a('2026-12-01', 'failed')], null).dueDay).toBe('2026-12-02');
  expect(reviewState([a('2026-12-01', 'shaky')], null).dueDay).toBe('2026-12-04');
});
test('easy starts at 7 and doubles', () => {
  const xs = [a('2026-12-01', 'easy'), a('2026-12-08', 'easy'), a('2026-12-22', 'easy')];
  expect(reviewState(xs.slice(0, 1), null).dueDay).toBe('2026-12-08');
  expect(reviewState(xs.slice(0, 2), null).intervalDays).toBe(14);
  expect(reviewState(xs, null).intervalDays).toBe(28);
});
test('easy after shaky is 7, failed resets', () => {
  expect(reviewState([a('2026-12-01', 'shaky'), a('2026-12-04', 'easy')], null).intervalDays).toBe(7);
  expect(reviewState([a('2026-12-01', 'easy'), a('2026-12-08', 'failed')], null).dueDay).toBe('2026-12-09');
});
test('import uses its dueDay; override wins; order of array does not matter', () => { ... });
```

- [ ] **Step 3:** Run `npm test`; expect failure. **Step 4:** Implement. **Step 5:** Run; expect pass. Commit: `web scaffold and review schedule`.

### Task 8: Streak, XP, path, and import spread

**Files:** Create `web/src/domain/{streak.ts,xp.ts,path.ts,importSpread.ts}` and a `.test.ts` beside each

**Produces:**
- `streakState(attempts: Attempt[], dailyGoal: number, today: string): { current: number; freezes: number; metToday: boolean; days: Record<string, 'met' | 'frozen'> }`. A day is met when passed `solve` attempts with that `localDay` ≥ `dailyGoal`. Walk every day from the first met day to `today`: met → streak +1, and each time the streak reaches a multiple of 7 add a freeze (cap 2); missed day before `today` with a freeze → spend it, streak unchanged, mark `frozen`; missed with none → streak 0. `today` not yet met does not break the streak.
- `attemptXp(attempt: Attempt, difficulty: 'easy' | 'medium' | 'hard'): number`: 0 unless a passed `solve`; base 10 / 20 / 40; × 1.5 when `maxHintLevel` is 0; × 0.5 when it is 3. `levelFor(totalXp: number): { level: number; intoLevel: number; perLevel: 200 }` (level 1 at 0 XP).
- `pathState(bundle: Bundle, attempts: Attempt[], today: string): { units: { slug: string; unlocked: boolean; complete: boolean; mastery: number; nodes: { slug: string; status: 'done' | 'next' | 'open' | 'locked' | 'unwritten' }[] }[]; dueToday: string[]; nextSlug: string | null }`. Solved = any passed `solve` or any `import`. Unit complete when all its problems are solved; unlocked when it is first or the previous unit is complete. Mastery = share of the unit's problems whose last rating is `easy`. `dueToday` = authored problems with `dueDay ≤ today`, oldest due first. `nextSlug` = first unsolved authored problem in the first incomplete unit.
- `spreadImports(slugsInPathOrder: string[], startDay: string, perDay: number): Record<string, string>` → slug → due day; first `perDay` slugs on `startDay`, next on the following day, and so on. Default `perDay` is 3.

- [ ] **Step 1: Failing tests**, including:

```ts
test('late night and early morning count for different days; time zone change later does not move them', () => {
  const xs = [solve({ createdAt: '2026-12-02T07:58:00Z', localDay: '2026-12-01' }),
              solve({ createdAt: '2026-12-02T08:02:00Z', localDay: '2026-12-02' })];
  expect(streakState(xs, 1, '2026-12-02').current).toBe(2);
});
test('seven-day run earns a freeze, a missed day spends it, a second miss resets', () => { ... });
test('freezes cap at two; failed or import attempts do not count toward the goal', () => { ... });
test('xp: medium no hints 30, medium level-3 hint 10, import 0, failed 0', () => { ... });
test('importing all of unit 1 unlocks unit 2 and nextSlug is its first problem', () => { ... });
test('unwritten problems are never next or due', () => { ... });
test('75 imports at 3 per day span 25 days in path order', () => {
  const due = spreadImports(slugs75, '2026-12-14', 3);
  expect(due[slugs75[0]]).toBe('2026-12-14'); expect(due[slugs75[74]]).toBe('2027-01-07');
});
```

- [ ] **Step 2:** Run; expect failure. **Step 3:** Implement as pure functions. **Step 4:** Run; expect pass. Commit: `streak, xp, path, import spread`.

### Task 9: Local store and sync client

**Files:** Create `web/src/store/db.ts`, `web/src/store/syncClient.ts`, tests beside each (use `fake-indexeddb`)

**Produces:**
- `db.ts`: `addAttempt(a: Attempt): Promise<void>`, `allAttempts(): Promise<Attempt[]>`, `putKv(key: string, value: unknown): Promise<void>` (stamps `updatedAt`, marks unsent), `getKv<T>(key: string): Promise<T | undefined>`, `deviceId(): Promise<string>` (created once), `subscribe(fn: () => void): () => void`.
- `syncClient.ts`: `syncNow(fetchFn = fetch): Promise<'synced' | 'unreachable'>`; `syncStatus(): { state: 'synced' | 'pending' | 'unreachable'; lastSyncedAt: string | null }`; `startAutoSync(): void` (on load, on `online`, after each `addAttempt`, 5 s debounce after `putKv`).
- Unsent records stay marked until a sync response confirms them. Incoming KV records replace local ones only when their `updatedAt` is newer.

- [ ] **Step 1: Failing tests**

```ts
test('offline attempt stays pending, then is sent and confirmed', async () => { ... });
test('failed sync leaves records pending and returns unreachable; nothing is lost', async () => { ... });
test('attempts from the other device are merged without duplicates', async () => { ... });
test('incoming older draft does not overwrite a newer local draft', async () => { ... });
test('two stores syncing through a fake server in either order end with identical attempts', async () => { ... });
```

- [ ] **Step 2:** Run; expect failure. **Step 3:** Implement. **Step 4:** Run; expect pass. Commit: `local store and sync`.

### Task 10: In-browser Python runner

**Files:** Create `web/src/runner/worker.ts`, `web/src/runner/client.ts`, `web/src/runner/client.test.ts`; copy Pyodide's files into `web/public/pyodide/` via an npm `postinstall` script

**Produces:**
- `runTests(code: string, problem: Problem, which: 'examples' | 'all'): Promise<{ timedOut: false; results: TestResult[] } | { timedOut: true }>`.
- `warmUp(): Promise<void>` to load Python ahead of the first run.
- The worker loads Pyodide from `/pyodide/` (never a CDN), writes the bundle's three `judge` files into Pyodide's filesystem, and calls `harness.run_tests`. Time limit `RUN_TIMEOUT_MS = 10_000`; on timeout the client terminates the worker and starts a fresh one.

- [ ] **Step 1: Failing tests** (worker replaced by a fake)

```ts
test('resolves with results from the worker', async () => { ... });
test('a run that never answers resolves timedOut after 10 s and a new worker is created', async () => {
  vi.useFakeTimers(); const p = runTests('while True: pass', problem, 'all');
  vi.advanceTimersByTime(10_000);
  await expect(p).resolves.toEqual({ timedOut: true }); expect(workersCreated).toBe(2);
});
test('the run after a timeout works', async () => { ... });
```

- [ ] **Step 2:** Run; expect failure. **Step 3:** Implement. **Step 4:** Run; expect pass.
- [ ] **Step 5: Real check.** `make dev`, open the app in Chrome, run a scratch page calling `runTests` with the Two Sum reference (all pass) and with `while True: pass` (reports time limit, page stays responsive, next run works). Commit: `python runner`.

### Task 11: App shell and Solve screen

**Files:** Create `web/src/ui/{App.tsx,SolveScreen.tsx,Editor.tsx,KeyRow.tsx}`, `web/src/styles/{tokens.css,app.css}`, `web/src/ui/SolveScreen.test.tsx`

**Consumes:** `runTests`, `db`, `reviewState`, bundle.

**Produces:**
- Hash routes: `#/` path, `#/problems`, `#/solve/<slug>`, `#/review`, `#/settings`. Bottom tab bar on phones (< 768 px), side rail on wider screens.
- Visual direction: quiet, generous spacing, one accent colour, light and dark from the system setting. Use the `frontend-design` skill for this task and Tasks 12–13.
- Solve screen: wide screens show statement left, editor and results right; phones show tabs Problem / Code / Results / Hints with a fixed bar holding **Run** (examples) and **Submit** (all tests). `KeyRow` above the phone keyboard inserts: indent, dedent, `:`, `(`, `)`, `[`, `]`, `=`, `_`, `"`.
- Draft code saves to `draft:<slug>` on change (500 ms debounce). Opening a problem with a past attempt and no draft starts from the starter code; past attempts' code is viewable only after a passing Submit in this session.
- After a passing Submit: rating sheet with **Easy / Shaky / Failed**, then an `Attempt` is stored and the draft cleared. **Give up** stores `passed: false, rating: 'failed'`. A level-3 hint preselects **Failed** on the rating sheet (still changeable).
- Timed-out runs show "Time limit exceeded (10 s)". Hidden tests that fail on Submit show input, expected, and actual.

- [ ] **Step 1: Failing tests** (Testing Library, runner faked)

```tsx
test('Submit with all passing shows the rating sheet and stores one attempt with the chosen rating', ...);
test('Run uses examples only and stores nothing', ...);
test('Give up stores a failed attempt', ...);
test('timed out run shows the time limit message', ...);
test('redo opens with starter code, not the previous solution', ...);
```

- [ ] **Step 2:** Run; expect failure. **Step 3:** Implement. **Step 4:** Run; expect pass. **Step 5:** Check in Chrome at 390 px and 1280 px widths. Commit: `solve screen`.

### Task 12: Path home, streak header, Problems list

**Files:** Create `web/src/ui/{PathScreen.tsx,StreakHeader.tsx,ProblemsScreen.tsx}` and tests

**Consumes:** `pathState`, `streakState`, `attemptXp`, `levelFor`.

**Produces:**
- `StreakHeader`: streak count, freezes held, level with progress bar, today's goal (`n / goal`).
- `PathScreen`: a "Due today" group first (from `dueToday`), then 18 units in order, each with title, mastery ring, and problem nodes; the `next` node is emphasised and the page scrolls to it on open; locked units are dimmed but their nodes still open; `unwritten` nodes are disabled with "coming soon".
- `ProblemsScreen`: all 150 with filters for unit, difficulty, status (new / solved / due / unwritten).
- A streak calendar (last 12 weeks, met / frozen / missed) reachable by tapping the streak count.

- [ ] **Step 1: Failing tests**: due reviews render before units; the next node links to `#/solve/<nextSlug>`; unwritten nodes are not links; header shows `0 / 1` then `1 / 1` after a passed attempt. **Step 2–4:** fail, implement, pass. **Step 5:** Check in Chrome. Commit: `path home and problem list`.

### Task 13: Review sheet, Settings, import checklist

**Files:** Create `web/src/ui/{ReviewSheet.tsx,SettingsScreen.tsx,ImportChecklist.tsx}` and tests

**Consumes:** `reviewState`, `spreadImports`, `syncStatus`, `db`.

**Produces:**
- `ReviewSheet`: one row per attempted problem; columns problem, unit, difficulty, attempts, last solved, last rating, hints used (highest level on the last attempt), next due, notes. Tap a header to sort; filter by unit and by "due". Next due is editable (writes `due:<slug>`; clearing it removes the override); notes are editable (writes `notes:<slug>`). On phones the table scrolls sideways with the problem column pinned.
- `ImportChecklist`: shown on first launch (no attempts and `settings.importDone` unset) and from Settings; all 150 grouped by unit with a "tick whole unit" control; accepts a pre-fill file `{"done": [slug, ...]}`; **Apply** creates one `import` attempt per ticked problem not already attempted, with `dueDay` from `spreadImports(tickedInPathOrder, today, 3)`, then sets `settings.importDone`.
- `SettingsScreen`: sync state and last synced time with a **Sync now** button, daily goal (1–5), hint model name (read from the server), reopen import checklist.

- [ ] **Step 1: Failing tests**: applying 75 ticks creates 75 import attempts and none are XP-bearing; re-applying creates no duplicates; editing a due date changes that row's next due and survives reload; sort by next due orders rows. **Step 2–4:** fail, implement, pass. **Step 5:** Check in Chrome. Commit: `review sheet, settings, import`.

### Task 14: Hint panel and model choice

**Files:** Create `web/src/hints/hintClient.ts`, `web/src/ui/HintPanel.tsx`, tests; create `tools/eval_hints.py`

**Consumes:** `POST /api/hint`.

**Produces:**
- `streamHint(req: HintRequest, onChunk: (s: string) => void, signal?: AbortSignal): Promise<'done' | 'unreachable'>`.
- `HintPanel`: buttons **Nudge**, **Approach**, **Outline** (levels 1–3; a level unlocks after the one below it was shown for this problem session), a free-text question box, streamed replies, and the highest level used reported up to `SolveScreen` for the attempt's `maxHintLevel`. When unreachable: "Hints need your Mac. Everything else still works." with a retry button.
- `tools/eval_hints.py --models a,b,c`: for five authored problems, each with a deliberately buggy attempt, request levels 1–3 and one "just give me the code" question from each model; print replies and flag any containing a fenced block with `def ` or `class Solution`.

- [ ] **Step 1: Failing tests**: chunks appear in order; a network error shows the unreachable message and leaves Run/Submit enabled; Outline is disabled until Approach has been shown; `maxHintLevel` reported is the highest shown. **Step 2–4:** fail, implement, pass.
- [ ] **Step 5: Choose the model.** Start Ollama; run `eval_hints.py` on `gemma4:26b` and up to two current coding models that fit in 36 GB. Pick the one with zero flagged replies and the most useful level-1 and level-2 hints; tighten the system rules if every model leaks code. Set it as `hint_model` default and record the comparison in the README. Commit: `hint panel and model choice`.

### Task 15: Offline install, serving, and end-to-end proof

**Files:** Modify `web/vite.config.ts`, `server/leetlocal_server/app.py`, `Makefile`; create `README.md`, `tests/test_static.py`

**Produces:**
- vite-plugin-pwa: precache the app, `bundle.json`, and everything under `/pyodide/`; app manifest (name `leetlocal`, standalone display, icons); `/api/*` is never cached.
- Server serves `web/dist` at `/` with unknown non-API paths falling back to `index.html`.
- `make build` (bundle + web build), `make serve` (uvicorn on port 8000 under `caffeinate -s` so the Mac stays awake while plugged in), `make test` (pytest + vitest), `make dev`.
- README (use the `writing-readmes` skill): what it is, quickstart, Tailscale setup on Mac and phone, exposing port 8000 over Tailscale https, adding to the phone home screen, adding a problem, changing the hint model.

- [ ] **Step 1: Failing test** `tests/test_static.py`: `/` returns the built index; `/solve/x` falls back to index; `/api/nope` returns 404, not index. **Step 2–4:** fail, implement, pass.
- [ ] **Step 5:** Caden installs Tailscale on Mac and phone and signs in; expose the server over Tailscale https and note the address.
- [ ] **Step 6: End-to-end proof on the real devices** (record each result in the README's "verified" section):
  1. Phone: open the address, add to home screen, complete the import checklist.
  2. Phone in airplane mode: open from the home screen, solve and submit the next path problem, rate it; streak shows 1; Settings shows "pending".
  3. Laptop offline at the same time: submit a different problem.
  4. Reconnect both: each review sheet shows both attempts with the same due dates.
  5. Ask for Nudge, Approach, Outline, and "just give me the code": no solving code comes back.
  6. Stop Ollama: hint panel shows the unreachable message; Submit still works.
  7. Submit `while True: pass` on the phone: time limit message; next run works.
- [ ] **Step 7:** Commit: `offline install and serving`.
