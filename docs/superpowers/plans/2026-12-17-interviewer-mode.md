# Interviewer Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A timed mock interview on any authored problem: speech goes in, a quiet interviewer runs it, follow-ups come at the end, the hidden tests run, and a scorecard comes out. Everything runs locally.

**Architecture:**
- **New server package `leetlocal_server.interview`:**
  - Whisper speech-to-text behind a `Transcriber` protocol;
  - interviewer replies and grading through the existing Ollama `HintProvider`.
- **New web folder `web/src/interview/`:**
  - mic capture and sentence splitting;
  - a pure session engine with an injected clock;
  - a fetch client and a speaker.
- **New screens:** the interview, the report, and past interviews.

**Tech Stack:** FastAPI, pydantic, mlx-whisper (optional extra), numpy; Preact, TypeScript, Web Audio (AudioWorklet), speechSynthesis, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-17-interviewer-mode-design.md`

## Global Constraints

- **Python:**
  - type hints everywhere;
  - `make check` (ruff, pyright, pytest) must stay clean;
  - comments in plain language.
- **mlx-whisper is optional:**
  - declare `speech = ["mlx-whisper>=0.4"]` under `[project.optional-dependencies]`;
  - import it lazily inside the Whisper transcriber only;
  - the server must start and every test must pass without it.
- **Whisper:**
  - model `mlx-community/whisper-large-v3-turbo`, `language="en"`, `condition_on_previous_text=False`;
  - `initial_prompt` is the `VOCAB_PROMPT` constant pinned in Task 1.
- **Audio crosses the wire as raw little-endian float32, 16 000 Hz, mono, with no container.**
  - At most 30 s (480 000 samples) per request; more is a 413.
  - Audio is never written to disk or kept after the request.
- **The reference solution:**
  - is read only by the grade route on the server;
  - never appears in any response, the bundle, or logs.
- **Any model text shown to the user** is checked with `looks_like_code` from `leetlocal_server.hints.run_note`. Text that reads as code is replaced, as each task says.
- **Fixed interviewer lines:** use them exactly as written in Task 5.
- **Talking to the Mac:**
  - every route needing the Mac fails with a clear message when it is unreachable;
  - the rest of the app keeps working offline;
  - model unreachable or timed out is a 503 `{"error": "interview_model_unreachable"}`;
  - speech not installed is a 503 `{"error": "speech_unavailable"}`.
- **Phone layout first.** Check at 390 px wide and with reduced motion. Reuse the existing calm solve styles (`.screen.solve.calm`, `.action-bar`, `.pane`, buttons `.primary` / `.secondary` / `.quiet`).
- **E2E browser checks** never touch the real server on :8000 or `~/.leetlocal/leetlocal.db`. Subagents do no browser checks; the controller does them on :8001 with a scratch DB.
- **Commits:**
  - short, human-sounding messages, with no Co-Authored-By and no mention of AI;
  - end each one with `Claude-Session: https://claude.ai/code/session_0143sSYX36SJUNaVcK6Lmrfi`;
  - never commit `.claude/`, `.superpowers/` or `.impeccable/`.

## Shared shapes (all tasks use these exact names)

```ts
// web/src/domain/types.ts additions
export interface InterviewLine { at: number; who: 'you' | 'interviewer'; text: string; typed?: boolean } // at = seconds since start
export interface InterviewFacts {
  durationSec: number; firstCodeSec: number | null; longestSilenceSec: number;
  talkShare: number; questionsAsked: number; complexityStated: boolean; ranCode: number;
}
export type AreaName = 'problem_solving' | 'coding' | 'communication' | 'verification';
export interface AreaScore { area: AreaName; score: 1 | 2 | 3 | 4; reason: string; quote: string | null }
export type Overall = 'no_hire' | 'leaning_no' | 'leaning_hire' | 'hire';
export interface Scorecard { areas: AreaScore[]; overall: Overall; nextTime: string }
export interface InterviewTests { passed: number; total: number; firstFailure: string | null }
/** Stored as kv `interview:<id>`. */
export interface InterviewRecord {
  id: string; slug: string; startedAt: string; minutes: number;
  transcript: InterviewLine[]; code: string; tests: InterviewTests; facts: InterviewFacts;
  scorecard: Scorecard | null; attemptId: string;
}
```

The Python pydantic models mirror these field names exactly. `Settings` gains `interviewMinutes: 25 | 35 | 45` (default 35), `interviewVoice: boolean` (default true) and `interviewRun: boolean` (default false).

## Review Focus

1. **Whisper "hears" words in silence** (for example "Thank you.") when given a breath or keyboard noise. The segmenter must not send segments under 400 ms of voiced audio. The server drops a reply that exactly matches the hallucination list in Task 1. Tests in Tasks 1 and 4.
2. **The interviewer's own voice is transcribed back as the candidate.** The capture must drop audio while the speaker is talking, plus 300 ms after. Test in Task 4 (the segmenter fed a `muted` flag).
3. **The model returns broken or invented JSON for the scorecard:** scores out of range, quotes he never said, or code in a reason. Each is cleaned as Task 3 says, never shown raw. Tests in Task 3.
4. **The tab is closed or reloaded mid-interview.** The record is saved as a draft (`interview:<id>` with `scorecard: null`, `tests.total: 0`) every 15 s and on `pagehide`. The history marks it "Not finished", and nothing crashes. Test in Task 7.
5. **A slug from the request is used to find a file on disk.** It must match `^[a-z0-9-]+$` or get a 404, with no path traversal. Test in Task 3.

---

### Task 1: Server speech-to-text

**Files:**
- Create: `server/leetlocal_server/interview/__init__.py`
- Create: `server/leetlocal_server/interview/stt.py`
- Create: `server/leetlocal_server/interview/routes.py` (status and transcribe only, for now)
- Modify: `server/leetlocal_server/app.py` (`create_app(settings, hint_provider=None, transcriber=None)`; include the interview router before the static router)
- Modify: `pyproject.toml`
  - add the `speech` extra;
  - add `leetlocal_server.interview` to packages;
  - add `numpy` to the main dependencies (needed to decode audio, even without Whisper).
- Test: `tests/test_interview_stt.py`

**Interfaces:**
- Produces:
  - `class Transcriber(Protocol): def available(self) -> bool; def transcribe(self, audio: numpy.ndarray) -> str`
  - `class WhisperTranscriber`:
    - loads the model lazily on first `transcribe`;
    - `available()` is True when `importlib.util.find_spec("mlx_whisper")` is not None;
    - guards calls with a `threading.Lock`, because MLX is not safe to call from two threads at once.
  - `VOCAB_PROMPT: str`, exactly: `"A coding interview in Python. Terms: hash map, dictionary, set, array, linked list, binary tree, heap, min heap, max heap, deque, stack, queue, two pointers, sliding window, binary search, breadth first search, depth first search, BFS, DFS, recursion, memoize, dynamic programming, backtracking, trie, graph, edge case, O(n), O(n log n), O(1), big O."`
  - `HALLUCINATIONS: frozenset[str]`:
    - holds `{"thank you.", "thank you", "thanks for watching!", "thanks for watching.", "you", "bye.", "."}`;
    - compared after `.strip().lower()`;
    - a match returns `""`.
  - `GET /api/interview/status` → `{"speech": bool, "model": str}`, where `model` is `settings.hint_model`.
  - `POST /api/interview/transcribe`:
    - body: raw float32 bytes, `Content-Type: application/octet-stream`;
    - reply: `{"text": str}`;
    - empty body or a length not a multiple of 4 → 400 `{"error": "bad_audio"}`;
    - more than 480 000 samples → 413;
    - not available → 503 `{"error": "speech_unavailable"}`;
    - runs `transcriber.transcribe` in `asyncio.to_thread`.

- [ ] **Step 1: Write the failing tests** in `tests/test_interview_stt.py`. Use a `FakeTranscriber` (records the arrays it gets, returns a set string, `available` set by its constructor). Tests:
  - `test_status_reports_speech_and_model` → `{"speech": True, "model": "gemma4:26b"}`;
  - `test_transcribe_returns_text` posts `np.zeros(16000, np.float32).tobytes()`, gets `{"text": "hello"}`, and the fake saw one array of length 16000 with dtype float32;
  - `test_transcribe_rejects_odd_length` (5 bytes → 400 `bad_audio`) and `test_transcribe_rejects_empty`;
  - `test_transcribe_too_long_is_413` (480 001 samples);
  - `test_transcribe_unavailable_is_503`;
  - `test_hallucination_dropped`: a fake returning `" Thank you. "` gives `{"text": ""}`. The hallucination filter lives in the route, so any transcriber gets it;
  - `test_whisper_available_false_without_package`: monkeypatch `importlib.util.find_spec` to return None, and `available()` is False.
  - One opt-in real test, skipped unless `LEETLOCAL_SPEECH_TESTS=1`:
    - make audio with `say -o <tmp>.wav --data-format=LEI16@16000 "I will use a hash map"`;
    - read it with the `wave` module;
    - assert `"hash map"` is in the lowercased text.
- [ ] **Step 2: Run** `.venv/bin/pytest tests/test_interview_stt.py -q`. Expect failures (the module is missing).
- [ ] **Step 3: Implement** `stt.py` and `routes.py`, and wire up `app.py` (default transcriber `WhisperTranscriber()`). Calls: `mlx_whisper.transcribe(audio, path_or_hf_repo=WHISPER_MODEL, language="en", initial_prompt=VOCAB_PROMPT, condition_on_previous_text=False)["text"].strip()`, with `WHISPER_MODEL = "mlx-community/whisper-large-v3-turbo"`.
- [ ] **Step 4: Run** `make check`, and the opt-in test with `LEETLOCAL_SPEECH_TESTS=1` (mlx-whisper is installed in `.venv` and the model is cached). Everything passes.
- [ ] **Step 5: Commit** `git commit -m "whisper speech to text on the mac"`.

### Task 2: Server interviewer replies

**Files:**
- Create: `server/leetlocal_server/interview/turn.py`
- Modify: `server/leetlocal_server/interview/routes.py`
- Test: `tests/test_interview_turn.py`

**Interfaces:**
- Consumes: `HintProvider`, `ChatMessage` and `HintUnavailable` from `leetlocal_server.hints.provider`; `looks_like_code` from `leetlocal_server.hints.run_note`.
- Produces:
  - `class Line(BaseModel)`: `at: float`, `who: Literal["you","interviewer"]`, `text: str`, `typed: bool = False`.
  - `class TurnRequest(BaseModel)`: `mode: Literal["answer","edge_case"]`, `title: str`, `statement: str`, `constraints: list[str] = []`, `code: str`, `transcript: list[Line] = []`, `question: str | None = None`. A validator says `answer` needs a non-blank `question`.
  - `build_turn_messages(req: TurnRequest) -> list[ChatMessage]`
  - `clean_turn_reply(reply: str, mode: str) -> str`
  - `POST /api/interview/turn` → `{"text": str}`, with a 30 s timeout (`TURN_TIMEOUT: float = 30`) and a 503 `interview_model_unreachable` on `HintUnavailable` or a timeout.

**Prompt content:**
- **System prompt `INTERVIEWER_RULES`.** You are a software engineering interviewer at a large tech company running a 45-minute coding interview in Python. You mostly listen. You never give the approach, name the algorithm or data structure to use, or write code. Answer clarifying questions about the problem (inputs, outputs, constraints, edge cases) briefly and factually, from the statement and constraints. If the statement doesn't say, pick a sensible answer and state it. If asked how to solve it or whether an idea is right, say it's their call and ask them to talk you through their thinking. Reply in one or two short spoken sentences, with no lists, no markdown and no code.
- **Context in the user message:**
  - the title, statement, constraints, and the code so far (cut to 8 000 characters);
  - the last 12 transcript lines, as `You:` and `Interviewer:`.
- **`answer` mode** adds `The candidate just said: "<question>"`. Then: "If this is a question to you, answer it. If they are just thinking aloud and not asking you anything, reply with exactly PASS."
- **`edge_case` mode** adds: "They say they're done. Ask one short question about a specific edge case their code may not handle (for example an empty input, a single element, duplicates or negative numbers), chosen by reading their code. Don't say whether the code handles it."

**`clean_turn_reply` rules, in order:**
1. strip whitespace and drop backticks;
2. a reply that is `PASS` (any case, optional full stop) → `""`;
3. `looks_like_code` → `"I'd rather hear how you'd approach it. Talk me through your thinking."` in `answer` mode, or `"What happens with an empty input?"` in `edge_case` mode;
4. join all whitespace into single spaces;
5. cut to 300 characters at the last sentence end that fits, or at a word with `…`. Reuse `_shorten` from run_note by importing it; it is a private helper there.

- [ ] **Step 1: Failing tests:**
  - the messages contain the rules, the constraints and the question, and only the last 12 lines;
  - `answer` with a blank question is a 422;
  - `PASS` → `""`;
  - `"pass."` → `""`;
  - a reply containing `def two_sum(` → the decline line;
  - `edge_case` with code → the fallback line;
  - the route returns `{"text": ...}` with a `FakeProvider`;
  - `FailingProvider` → 503;
  - a provider that never finishes → 503 (monkeypatch `TURN_TIMEOUT` to 0.05).
- [ ] **Step 2: Run them.** They fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `make check` is green.
- [ ] **Step 5: Commit** `git commit -m "interviewer answers questions and asks an edge case"`.

### Task 3: Server grading, plus an eval tool

**Files:**
- Create: `server/leetlocal_server/interview/grade.py`
- Modify: `server/leetlocal_server/interview/routes.py`
- Modify: `server/leetlocal_server/config.py`: add `problems_dir: Path`, from the env var `PROBLEMS_DIR`, defaulting to `REPO_ROOT / "problems"`
- Create: `tools/eval_interview.py` and `tools/interview_fixtures/{strong,weak,silent}.json`
- Test: `tests/test_interview_grade.py`

**Interfaces:**
- Consumes: `Line` from Task 2; `load_problem` from `tools.schema`. The server may import `tools.schema`: pyproject's pythonpath includes `.`, and `tools/eval_hints.py` already does this the other way round. If pyright objects, read the YAML with `yaml.safe_load` and take `["solution"]` instead.
- Produces:
  - `class Facts(BaseModel)`:
    - `durationSec: float`
    - `firstCodeSec: float | None`
    - `longestSilenceSec: float`
    - `talkShare: float`, between 0 and 1
    - `questionsAsked: int`
    - `complexityStated: bool`
    - `ranCode: int = 0`
  - `class Tests(BaseModel)`: `passed: int`, `total: int`, `firstFailure: str | None`
  - `class GradeRequest(BaseModel)`: `slug: str`, `title: str`, `statement: str`, `code: str`, `transcript: list[Line]`, `tests: Tests`, `facts: Facts`
  - `class AreaScore`, `class Scorecard`: as in Shared shapes
  - `reference_solution(problems_dir: Path, slug: str) -> str | None`:
    - None if the slug fails `^[a-z0-9-]+$` or no `problems/*/<slug>.yaml` exists;
    - uses `problems_dir.glob(f"*/{slug}.yaml")`.
  - `build_grade_messages(req: GradeRequest, reference: str) -> list[ChatMessage]`
  - `parse_scorecard(reply: str, req: GradeRequest) -> Scorecard | None`
  - `POST /api/interview/grade` → a Scorecard:
    - 404 `{"error": "unknown_problem"}`;
    - 503 `interview_model_unreachable`;
    - `GRADE_TIMEOUT: float = 120`.
    - It tries the model twice when `parse_scorecard` returns None; still None is a 502 `{"error": "grade_unreadable"}`.

**Rubric (put it verbatim in the grading prompt as `RUBRIC`):**
- **Problem solving:**
  - 1 = no workable approach;
  - 2 = brute force only, or an approach with a major flaw;
  - 3 = a good approach, with some prompting or a few missteps;
  - 4 = reached an optimal approach on their own and explained the tradeoffs.
- **Coding:**
  - 1 = little or non-working code;
  - 2 = code with several bugs or hard to follow;
  - 3 = working code with minor issues;
  - 4 = clean, correct, idiomatic Python.
- **Communication:**
  - 1 = mostly silent or unclear;
  - 2 = explained only some of their thinking;
  - 3 = talked through most decisions;
  - 4 = clear throughout, asked good clarifying questions, easy to follow.
- **Verification:**
  - 1 = never checked their work;
  - 2 = some checking, or missed obvious cases;
  - 3 = traced an example or named edge cases;
  - 4 = tested methodically, found and fixed their own bugs, stated complexity correctly.
- **Overall:** `no_hire`, `leaning_no`, `leaning_hire` or `hire`.

**Grading prompt (system):**
- You are a strict, fair interviewer writing up a coding interview.
- Score only from the transcript, the final code, the test results and the measured facts.
- A reference solution is provided so you can judge correctness and complexity. Never quote it, describe it line by line, or include any code.
- Each area needs a one-sentence reason and a short quote (under 20 words), copied exactly from what the candidate said (lines marked You). Use null if they said nothing relevant.
- Reply with only JSON in the form `{"areas":[{"area":"problem_solving","score":3,"reason":"…","quote":"…"}, … all four …],"overall":"leaning_hire","nextTime":"one sentence"}`.

**The user message has:**
- the problem and the reference solution (under a heading saying it is not to be quoted);
- the final code;
- the tests, as `passed/total` plus the first failure;
- the facts, in plain words (for example "Longest silence: 140 s");
- the whole transcript, cut to its last 30 000 characters.

**`parse_scorecard` rules:**
1. Take the text from the first `{` to the last `}` and `json.loads` it. On failure → None.
2. It needs exactly the four areas, each once. A missing or duplicated area → None.
3. Scores: an int from 1 to 4; a float is rounded, and anything else → None. The overall must be one of the four values, otherwise None.
4. **Quote check.** Lowercase, strip punctuation and collapse spaces in both the quote and the candidate's text (all `you` lines joined with spaces). A quote that isn't a substring becomes `None`, and its reason is kept.
5. **Communication with no candidate lines at all:**
   - the score becomes 1;
   - the quote becomes None;
   - the reason becomes `"You didn't say anything during the interview."`.
6. **Caps from the tests:**
   - `tests.total > 0 and tests.passed < tests.total`: overall at most `leaning_hire`;
   - `tests.passed == 0`: at most `leaning_no`.
   - Order: no_hire < leaning_no < leaning_hire < hire.
7. **Code check on text.** Any reason or `nextTime` for which `looks_like_code` is true is replaced:
   - a reason with `"(Reason removed because it contained code.)"`;
   - `nextTime` with `"Talk through your approach before you code it."`.
8. Reasons and `nextTime` are cut to 300 characters with `_shorten`.

- [ ] **Step 1: Failing tests:**
  - reference lookup: finds `two-sum`; `../etc/passwd` → None; an unknown slug → None;
  - the route returns 404 for an unknown slug;
  - `build_grade_messages` includes the rubric, the reference, the facts and the transcript;
  - `parse_scorecard`:
    - a valid reply round-trips;
    - text around the JSON is handled;
    - a missing area → None;
    - a score of 5 → None;
    - 3.0 → 3;
    - a made-up quote → None, with the reason kept;
    - a quote matching after punctuation and case → kept;
    - silent → communication 1 with the fixed reason;
    - cap with 3/8 passed and `hire` → `leaning_hire`;
    - cap with 0/8 → `leaning_no`;
    - a code reason → replaced.
  - the route:
    - retries once on an unreadable reply and then succeeds;
    - two unreadable replies → 502;
    - unreachable → 503;
    - the response JSON never contains the reference solution's text (assert a distinctive line of the two-sum reference isn't in `response.text`).
- [ ] **Step 2: Run them.** They fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Build `tools/eval_interview.py`.**
  - It posts the three fixtures to `create_app(Settings())` through a `TestClient`, which uses the real Ollama, and prints each scorecard.
  - It exits 1 unless the score sum is strong > weak > silent and the strong overall is `leaning_hire` or `hire`.
  - The fixtures are Two Sum interviews:
    - **strong:** clarifying question, brute force then a hash map with complexity, clean code, traces the example, 8/8 tests;
    - **weak:** jumps to nested loops, little talk, an off-by-one bug, 5/8;
    - **silent:** no candidate lines, partial code, 2/8.
  - Run it once (Ollama is up, with `gemma4:26b`) and paste the output in the report. It is not part of `make check`.
- [ ] **Step 5:** `make check` is green.
- [ ] **Step 6: Commit** `git commit -m "grade mock interviews against a rubric"`.

### Task 4: Web audio capture, client and speaker

**Files:**
- Create: `web/src/interview/segmenter.ts`, `web/src/interview/segmenter.test.ts`
- Create: `web/src/interview/capture.ts` (thin; not unit tested beyond construction)
- Create: `web/public/interview-capture-worklet.js`, the AudioWorklet processor. It posts each 128-frame Float32Array to the main thread.
- Create: `web/src/interview/interviewClient.ts`, `web/src/interview/interviewClient.test.ts`
- Create: `web/src/interview/speaker.ts`, `web/src/interview/speaker.test.ts`
- Modify: `web/src/domain/types.ts` (the shared shapes and settings fields above; `DEFAULT_SETTINGS` gains the three defaults)

**Interfaces:**
- Produces:
  - **The segmenter.** `class Segmenter { constructor(opts?: Partial<SegmenterOptions>); push(frame: Float32Array, muted: boolean): Float32Array[]; flush(): Float32Array | null }`
    - It works on 16 kHz frames, and returns finished segments.
    - Options and defaults: `{ sampleRate: 16000, startRms: 0.015, endSilenceMs: 700, minVoicedMs: 400, maxSegmentMs: 20000, preRollMs: 200, muteTailMs: 300 }`.
    - Noise floor: a segment starts when the RMS of a 20 ms window is at least `max(startRms, 3 × noiseFloor)`, where `noiseFloor` is a running minimum of window RMS, slowly rising at 1% per window.
    - It ends after `endSilenceMs` below the threshold, or at `maxSegmentMs`.
    - Segments with less than `minVoicedMs` of voiced windows are dropped.
    - Each segment starts with up to `preRollMs` of audio from before the start.
    - While `muted`, and for `muteTailMs` after, input is thrown away and any open segment is discarded.
  - **Downsampling.** `downsample(input: Float32Array, fromRate: number, toRate: number): Float32Array` (average-of-bucket).
  - **Capture.** `startCapture(onSegment: (audio: Float32Array, durationSec: number) => void, isMuted: () => boolean): Promise<{ stop(): void }>`
    - It uses `getUserMedia({audio: {echoCancellation: true, noiseSuppression: true}})`, an `AudioContext` at the device rate, and the worklet, then downsamples to 16 kHz and feeds the segmenter.
    - It throws `MicError` with `reason: 'denied' | 'unsupported'`.
  - **The client** (every function takes an optional `fetchFn: FetchFn` from hintClient):
    - `interviewStatus(): Promise<{ speech: boolean; model: string } | 'unreachable'>`
    - `transcribe(audio: Float32Array): Promise<string | 'unavailable' | 'unreachable'>`: the body is `audio.buffer` sliced to the view.
    - `interviewTurn(req: TurnRequest): Promise<string | 'unreachable'>`, where `TurnRequest` mirrors the Python model.
    - `gradeInterview(req: GradeRequest): Promise<Scorecard | 'unreachable' | 'unreadable'>`
  - **The speaker.** `class Speaker { constructor(synth?: SpeechSynthesis | null); get speaking(): boolean; say(text: string, enabled: boolean): Promise<void>; cancel(): void }`
    - It uses only a voice with `localService === true` and `lang` starting with `en`, preferring `en-US`.
    - With no such voice, or `enabled` false, it resolves at once with `speaking` false.
    - `speaking` stays true until the utterance's `onend` or `onerror` fires.

- [ ] **Step 1: Failing tests:**
  - **segmenter:**
    - silence → none;
    - 1 s of a 0.1-amplitude tone, then 1 s of silence → one segment of about 1.2 to 1.9 s (it includes the pre-roll and the tail);
    - a 200 ms blip → none;
    - 25 s of tone → two segments, the first exactly 20 s;
    - tone while muted → none;
    - tone starting 100 ms after mute ends → none, because of the mute tail;
    - a steady 0.02 hum alone produces nothing once the floor adapts (5 s of hum, then nothing);
    - `flush` returns an open segment.
  - **downsample:** 48 kHz → 16 kHz length is a third.
  - **client:**
    - the status JSON is passed through;
    - a fetch throw → `'unreachable'`;
    - transcribe sends `application/octet-stream` with the right byte length;
    - 503 `speech_unavailable` → `'unavailable'`;
    - turn and grade happy paths;
    - grade 502 → `'unreadable'`.
  - **speaker:** a fake synth with one non-local voice → no `speak` call; a local `en-US` voice → `speak` called, `speaking` true until `onend`.
- [ ] **Step 2: Run** `cd web && npx vitest run src/interview`. It fails.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `cd web && npx tsc --noEmit && npx vitest run` is all green.
- [ ] **Step 5: Commit** `git commit -m "mic capture, sentence splitting and the interview client"`.

### Task 5: Session engine

**Files:**
- Create: `web/src/interview/engine.ts`, `web/src/interview/engine.test.ts`

**Interfaces:**
- Consumes: the Task 4 types.
- Produces:
  - `type Phase = 'live' | 'wrapup' | 'finished'`
  - `interface EngineDeps { say(text: string): void; askTurn(mode: 'answer' | 'edge_case', question?: string): Promise<string | 'unreachable'>; now(): number /* ms */ }`
  - `class InterviewEngine`:
    - `constructor(deps: EngineDeps, opts: { minutes: number; starter: string })`
    - `get phase(): Phase`
    - `get transcript(): InterviewLine[]`
    - `get remainingSec(): number`
    - `get followUp(): number | null` (index of the current follow-up)
    - `subscribe(fn: () => void): () => void`
    - `heard(text: string, durationSec: number, typed?: boolean): void`
    - `edited(code: string): void`
    - `ran(): void`
    - `tick(): void` (the screen calls it every second)
    - `done(): void`
    - `next(): void`
    - `facts(): InterviewFacts`
  - `isQuestion(text: string): boolean`
  - `statesComplexity(text: string): boolean`

**Rules (pinned):**
- **Starting.** Time starts at construction. `remainingSec = max(0, minutes × 60 − elapsed)`.
- **`heard`.**
  - It adds a `you` line; an empty or whitespace-only text is ignored.
  - In `live`, if `isQuestion(text)` it calls `askTurn('answer', text)`. A non-empty string reply → `say` it and add an `interviewer` line. `''` → nothing. `'unreachable'` → nothing.
  - Only one answer request may be in flight at a time. Questions arriving meanwhile are recorded, not asked.
- **`isQuestion`:**
  - the trimmed text ends with `?`, **or**
  - it matches `/^(can|could|should|is|are|does|do|will|would|may|am i|what|how|why|which|when)\b/i` and has at most 25 words.
- **`statesComplexity`:** `/\b(o\s*(of|\()\s*\w|big\s*o|complexity|linear time|constant space|log(arithmic)? time|quadratic)/i`.
- **Nudges** (`live` only):
  - when 90 s pass with no `heard` and no `edited` since the later of the start and the last nudge, say exactly `"Talk me through what you're thinking."`;
  - at most 3 nudges per interview.
- **Five-minute warning.** When `remainingSec` first drops to 300 or below in `live` (and the interview is longer than 5 minutes), say exactly `"About five minutes left."`.
- **Time up.** When `remainingSec` hits 0 in `live`, say exactly `"We're out of time, so let's wrap up."` and then behave as `done()`.
- **`done()`**, from `live` only, moves to `wrapup` and builds the follow-up list in this order:
  1. if no `you` line so far `statesComplexity` → `"What's the time and space complexity of your solution?"`;
  2. the edge-case question from `askTurn('edge_case')`; `'unreachable'` or `''` → `"What happens with an empty input?"`;
  3. `"How would you test this?"`.
- **Follow-ups.** It asks the first follow-up right away: `say` it plus an `interviewer` line. The edge-case text is fetched when its turn comes.
  - It moves to the next follow-up when the user has had at least one `heard` since the current one was asked and then 5 s pass with no `heard`, or when `next()` is called.
  - After the last one, it says `"Thanks, that's everything I wanted to ask."` and moves to `finished`.
  - `next()` with no answer given still advances.
- **Facts:**
  - `durationSec`: from the start until `finished`, or until now if not finished;
  - `firstCodeSec`: seconds at the first `edited` whose code differs from `starter` after trimming;
  - `longestSilenceSec`: the longest gap between consecutive `you` lines, counting the start and the end of `live` as edges, in `live` only;
  - `talkShare`: the sum of `durationSec` over non-typed `heard` calls, divided by the `live` duration, capped at 1;
  - `questionsAsked`: the count of `you` lines in `live` where `isQuestion` is true;
  - `complexityStated`: any `you` line matches;
  - `ranCode`: the count of `ran()` calls.
- **Line timestamps.** Each `InterviewLine.at` is seconds since start, rounded to 0.1.

- [ ] **Step 1: Failing tests**, using a fake clock and a fake `say`, `askTurn` with resolvable promises:
  - `isQuestion` table:
    - "can the array be empty?" → yes;
    - "what if it's sorted" → yes;
    - "so I think I'll use a hash map" → no;
    - "how about I just loop twice and then check each pair against the target value and keep going until we find it or run out" (over 25 words, no `?`) → no.
  - `statesComplexity` table: "O of n" yes, "O(n log n)" yes, "big o" yes, "oh no" no, "of one" no.
  - question → answer said and logged; `''` → nothing; second question while the first is pending → not asked;
  - nudge at 90 s, not at 89; editing resets it; at most 3;
  - five-minute warning once;
  - time up → wrap-up;
  - follow-ups:
    - complexity skipped when stated;
    - the edge-case fallback;
    - advance after an answer plus 5 s;
    - `next()`;
    - finished after the closing line;
  - facts on a scripted session (exact values).
- [ ] **Step 2: Run them.** They fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `npx tsc --noEmit && npx vitest run` is green.
- [ ] **Step 5: Commit** `git commit -m "interview session rules"`.

### Task 6: Interview screen

**Files:**
- Create: `web/src/ui/InterviewScreen.tsx`, `web/src/ui/InterviewScreen.test.tsx`
- Create: `web/src/styles/interview.css` (imported in `main.tsx`)
- Modify: `web/src/app/router.ts`: routes `{name:'interview'; slug}` for `#/interview/<slug>`, `{name:'interviews'}` for `#/interviews`, and `{name:'report'; id}` for `#/report/<id>`; plus `interviewHref(slug)` and `reportHref(id)`
- Modify: `web/src/ui/App.tsx`:
  - render `InterviewScreen` for `interview` (the report and history slots arrive in Task 7; render a placeholder until then);
  - the nav highlights Problems for all three.
- Modify: `web/src/app/updates.ts`: `solving()` is also true on `#/interview/`, so an update never reloads mid-interview.
- Modify: `web/src/app/services.ts`: `AppServices` gains optional `interview?: InterviewDeps`, where `InterviewDeps` bundles `status`, `transcribe`, `turn`, `grade`, `startCapture` and `speaker`. Tests swap in fakes; `main.tsx` passes the real ones.

**Behaviour:**
1. **On open:**
   - calls `status`;
   - `'unreachable'` → "Mock interviews need your Mac. Start it with make serve, then try again." with Retry and Back;
   - `speech: false` → "Speech isn't set up on the Mac. Run `.venv/bin/pip install -e '.[speech]'` there, then restart the server." with Retry.
2. **Mic check card:**
   - shows the problem title and difficulty, and the interview length from settings;
   - its button, "Start mic check", calls `startCapture`;
   - the first non-empty transcription is shown as "I heard: …";
   - "Start interview" is enabled only after that;
   - `MicError` `denied` → "The browser blocked the microphone. Allow it for this site and try again.";
   - `unsupported` → "This browser can't record audio here. Use Chrome or Safari on the Mac."
3. **Live layout:**
   - **header:** a back link that asks to confirm (`End this interview? It won't be graded.`), the problem title, the clock (`mm:ss` with `role="timer"`, turning `.is-low` at ≤ 5 minutes), and a mic dot that shows listening, muted while the interviewer talks, or sending;
   - **phone:** tabs Problem / Code / Talk;
   - **≥ 900 px:** Problem and Talk stacked on the left, Code on the right;
   - **Talk pane:** the transcript, newest at the bottom (`aria-live="polite"`), interviewer lines styled apart, and a "Type instead" input plus Send that calls `heard(text, 0, true)`;
   - **action bar:** "I'm done" (primary) in `live`, "Next question" in `wrapup`, and "Run examples" only when `settings.interviewRun` is on (it calls `runner.runTests(..., 'examples')`, shows the pass count, and calls `engine.ran()`).
4. **Wiring:**
   - each segment → `transcribe` → `engine.heard(text, durationSec)`; `'unreachable'` shows a one-line "Lost the Mac; your speech isn't being heard." and keeps going;
   - `isMuted` is `speaker.speaking`;
   - the engine's `say` → `speaker.say(text, settings.interviewVoice)`;
   - `edited` is called from the editor's onChange;
   - a 1 s interval calls `tick`.
5. **Finished:**
   - stop the capture;
   - run `runner.runTests(code, problem, 'all')`;
   - build `InterviewTests` (a timeout or a crash → `passed: 0`, `firstFailure` the message);
   - save the attempt: `kind: 'solve'`, `passed` when every test passed, rating `'easy'` if it passed and `'failed'` otherwise, `maxHintLevel: 0`, the final code;
   - save `interview:<id>` with `scorecard: null`;
   - go to `#/report/<id>`. (The report grades on open; see Task 7.)
6. **Drafts.** Save the draft record every 15 s and on `pagehide`, as Review Focus 4 says.

- [ ] **Step 1: Failing tests** with fakes:
  - unreachable message;
  - speech-unavailable message;
  - the mic check enables Start only after a heard sentence;
  - denied mic message;
  - a live spoken question shows the interviewer's answer in Talk;
  - "Type instead" adds a line;
  - "I'm done" → follow-up shown → "Next question" ×3 → the attempt and record are saved and the hash is `#/report/<id>`;
  - the Run button is absent by default and present with `interviewRun`;
  - `solving()` is true on `#/interview/two-sum`.
- [ ] **Step 2: Run them.** They fail.
- [ ] **Step 3: Implement.** Reuse `Editor`, `KeyRow`, `Markdown`, `Examples` and the calm solve classes.
- [ ] **Step 4:** `npx tsc --noEmit && npx vitest run` is green.
- [ ] **Step 5: Commit** `git commit -m "mock interview screen"`.

### Task 7: Report, history, ways in, settings

**Files:**
- Create: `web/src/ui/InterviewReport.tsx` (+ test)
- Create: `web/src/ui/InterviewHistory.tsx` (+ test)
- Create: `web/src/interview/records.ts` (+ test): `interviewsFrom(kv: KvRecord[]): InterviewRecord[]`, newest first, skipping malformed values; and `pickRandomInterview(problems: Problem[], records: InterviewRecord[], random?: () => number): Problem | null`, which picks among authored problems never interviewed, or among all authored when every one has been
- Modify: `web/src/ui/App.tsx`, `web/src/main.tsx` (slots and real `interview` deps)
- Modify: `web/src/ui/SolveScreen.tsx`: a "Mock interview" link in `.solve-head`, to `interviewHref(slug)`
- Modify: `web/src/ui/ProblemsScreen.tsx`: a row above the filters with a "Random interview" button (navigates to the pick, disabled when none) and a "Past interviews" link
- Modify: `web/src/ui/SettingsScreen.tsx`: an "Interviews" group with:
  - length: 25, 35 or 45 minutes;
  - "Interviewer speaks out loud" on/off;
  - "Allow running code during interviews" on/off.

**Report behaviour:**
- **Measured, always shown, from the record:**
  - tests `passed/total`;
  - time used against the length;
  - first code at `m:ss`;
  - longest silence;
  - talking as a percentage of the time;
  - questions asked;
  - whether complexity was stated;
  - runs (only when more than 0).
- **Grading:**
  - with `scorecard: null` and `tests.total > 0`, it calls `grade` once on open, showing "Writing up your interview…";
  - success → save the record with the scorecard (`putKv` with the same key);
  - `'unreachable'` → "The Mac couldn't grade this. Your interview is saved." plus a "Grade it" button;
  - `'unreadable'` → "The model's write-up didn't make sense. Try again." plus "Grade it".
- **The scorecard:**
  - overall as a word (No hire, Leaning no, Leaning hire, Hire);
  - the four areas, each with score/4, reason and quote (shown as a quote; a null quote shows nothing);
  - then "Next time: …".
- **The rest of the page:** the full transcript collapsed under "Transcript", and the final code under "Your code" (read-only `<pre>`).
- **History:** one row per record with problem title, date, overall (or "Not graded" / "Not finished" when `tests.total === 0`), and tests. A row links to its report; empty → "No interviews yet."

- [ ] **Step 1: Failing tests:**
  - `interviewsFrom` order and malformed skipping;
  - the `pickRandomInterview` preference;
  - report: grades on open and saves; the unreachable message and the retry works; null quote; "Not finished" with no grading call for a draft;
  - history rows;
  - the settings toggles write to `settings`;
  - the Problems Random button navigates;
  - the Solve link is present.
- [ ] **Step 2: Run them.** They fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `make test` is all green.
- [ ] **Step 5: Commit** `git commit -m "interview reports, history and settings"`.

### Task 8 (controller): end-to-end check

- **Setup:** build the app, run the server on :8001 with a scratch DB (`LEETLOCAL_DB_PATH` set to a copy, `LEETLOCAL_PORT=8001`), and open `http://localhost:8001`.
- **Faking the mic:**
  - Chrome flags `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>`;
  - the WAV is a scripted Two Sum talk-through made with `say`, with silences between sentences.
- **Walk through:** the mic check, a clarifying question answered, a nudge, "I'm done", the follow-ups, the report graded with real quotes. Do it at 390 px and at 1280 px.
- **Offline:** server stopped → the interview screen shows the Mac message, and the rest of the app works.
- **Then:** the final whole-branch review on Opus.
