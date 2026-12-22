# Everyday commands. Run from the repo root.
#   make setup   one-time: Python and web dependencies
#   make build   pack the problems and build the web app
#   make serve   run the Mac server on port 8000 (keeps the Mac awake while it runs)
#   make install-service    run the server in the background from now on, with no terminal
#   make uninstall-service  stop doing that
#   make dev     live-reloading app on :5173 plus the server on :8000
#   make test    every test (Python and web)
#   make check   quick Python checks: lint, types, tests (a few seconds)
PY := .venv/bin/python

setup:
	python3 -m venv .venv
	.venv/bin/pip install -q -e '.[dev]'
	cd web && npm install

bundle:
	$(PY) -m tools.build_bundle

build: bundle
	cd web && npm run build

# caffeinate -s stops the Mac sleeping (while plugged in) for as long as the server runs.
serve:
	caffeinate -s .venv/bin/uvicorn --factory leetlocal_server.app:create_default_app --app-dir server --host 127.0.0.1 --port 8000

# The server started at login by launchd, the macOS background-program manager.
# After a new 'make build' nothing else is needed: it serves the new files straight away.
install-service:
	scripts/service.sh install

uninstall-service:
	scripts/service.sh uninstall

dev: bundle
	# The server runs in the background and is stopped when you quit Vite (Ctrl-C).
	.venv/bin/uvicorn --factory leetlocal_server.app:create_default_app --app-dir server --host 127.0.0.1 --port 8000 --reload & trap "kill $$!" EXIT; cd web && npx vite

test:
	.venv/bin/pytest -q
	cd web && npx tsc --noEmit && npm test --silent

check:
	.venv/bin/ruff check server tools tests
	.venv/bin/pyright
	$(PY) -m pytest -q

web-test:
	cd web && npm test --silent

.PHONY: setup bundle build serve install-service uninstall-service dev test check web-test
