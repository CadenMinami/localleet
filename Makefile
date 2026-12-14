# Common commands. Run `make test` before committing.
PY := .venv/bin/python

test:
	.venv/bin/pytest -q

.PHONY: test

bundle:
	$(PY) -m tools.build_bundle

.PHONY: bundle
