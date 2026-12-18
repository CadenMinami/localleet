# Interviewer mode: design

Approved by Caden on Dec 17 2026 ("ok implement"), from the plan page `.claude/plans/interviewer-mode.html`.

## Intent

Practise the real thing. Solve a problem out loud against a clock, with an interviewer who mostly listens, then get an honest read on how it went, backed by your own words. Everything stays on the Mac.

## Why

Caden is on the Google track. Solving silently in the app is a different skill from solving out loud while someone watches. He asked for the version "most accurate to an actual interview", where the interviewer mainly listens.

## Goals

- A timed mock interview on any authored problem: speech in, a quiet interviewer, follow-ups at the end, hidden tests, a scorecard.
- Speech-to-text runs on the Mac (mlx-whisper, `mlx-community/whisper-large-v3-turbo`). Nothing goes to Google or any other outside service.
- The scorecard separates what was measured (by code) from what was judged (by the model), and every judged score quotes his own words.
- Past interviews are saved and listed.

## Non-goals

- Phone use. The mic needs localhost or HTTPS, so it waits on the paused Tailscale work. The screen is still built phone-first so it works there later.
- A talkative interviewer, or one that coaches. That is what hints are for.
- Saving audio.
- Calibrated hiring decisions. The scorecard is a practice signal.

## Anti-goals (a failure even if it technically works)

- The interviewer hands over the approach or writes code.
- The scorecard invents quotes, or scores a silent run the same as a strong one.
- The reference solution reaches the browser.
- The rest of the app stops working offline.

## Approaches considered

1. **Grade at the end only.** You talk alone and get graded at the end. It is the simplest, but there are no clarifying questions or follow-ups, so it is unlike a real interview.
2. **Live, mostly listening (chosen).** It answers questions, nudges after a long silence, warns about time, and asks follow-ups at the end. The rules decide when it speaks; the model only decides what to say. This is the closest to a real interview that a local model can do reliably.
3. **Free conversation.** The model decides when to talk. Small local models talk too much and can't reliably stay quiet, and it is harder to test.

## Decided

- No Run button during the interview by default (Google interviews have none). A setting turns it back on. The hidden tests always run at the end.
- The interviewer speaks with a browser voice that runs on the device (only voices with `localService === true`) and also shows as text. A setting mutes it. The mic ignores audio while it speaks.
- Speech is split into sentences in the browser by silence. Each one is sent to the Mac as raw 16 kHz mono float32, so the server needs no ffmpeg.
- The Whisper word list (`initial_prompt`) primes coding terms. The Dec 17 spike measured 0.27 s per sentence; the list fixed "breadth first search", "deque" and "edge case".
- The grader gets the reference solution, read from disk on the Mac. It is never quoted, and any write-up containing code is thrown away.
- A finished interview is stored as an attempt: passed when every hidden test passes. So it counts for the streak and the review schedule.
- A typed-question box is a fallback for when Whisper mishears.

## Rubric

Four areas, each scored 1 to 4: Problem solving, Coding, Communication, Verification. Then an overall result (No hire, Leaning no, Leaning hire, Hire), capped by the tests. The anchors are in the plan, Task 3.

## Left to the builder

- The exact layout and wording within the existing calm style.
- The voice-activity thresholds, tuned against the real mic.
