# leetlocal

## Commands
- Quick check after Python changes: `make check` (lint, types, tests)
- One Python test: `.venv/bin/pytest tests/test_hints.py -q -k name`
- Everything, including the web app: `make test`
- Web types only: `cd web && npx tsc --noEmit`

## Gotchas
- After editing `problems/` or `judge/`, run `make bundle`. The web app reads the packed `web/public/bundle.json`, not the source files.
- The reference solutions must never reach the bundle, and hints must never contain working code.
- The app has to keep working offline. Anything that needs the Mac must fail with a clear message.
- The phone layout is the main one. Check UI changes at 390 px wide, and with reduced motion on.
- `tools/eval_hints.py` needs Ollama running and takes a few minutes, so it isn't part of the tests.
