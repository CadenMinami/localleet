# Do a mock interview

How to practise a problem out loud against a clock and get a graded report.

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

It needs the Mac: speech is turned into text by [Whisper](https://github.com/ml-explore/mlx-examples/tree/main/whisper) running there, on Apple silicon only. With the Mac out of reach, the screen says "Mock interviews need your Mac" and the rest of the app carries on. Your audio is sent to the Mac a sentence at a time, turned into text, and thrown away. It is never saved, and nothing leaves your own devices. The browser only allows the microphone on `localhost` or over HTTPS, so on a phone you need the [Tailscale setup](phone-setup.md).

Speech needs one extra install, and the first interview downloads the Whisper model (about 1.6 GB):

```sh
.venv/bin/pip install -e '.[speech]'
```

To check the grader against three scripted interviews (strong, weak and silent), with Ollama running:

```sh
.venv/bin/python -m tools.eval_interview
```

It passes when the strong interview scores above the weak one, the weak one above the silent one, and the strong one comes out as a hire.

Design detail: [docs/superpowers/specs/2026-12-17-interviewer-mode-design.md](superpowers/specs/2026-12-17-interviewer-mode-design.md).

[Back to the README](../README.md)
