# Common commands. Run `make test` before committing.
PY := .venv/bin/python

test:
	.venv/bin/pytest -q
	cd web && npx tsc --noEmit && npm test --silent

.PHONY: test

bundle:
	$(PY) -m tools.build_bundle

.PHONY: bundle

web-test:
	cd web && npm test --silent

.PHONY: web-test
