# Common commands. Run `make test` before committing.
PY := .venv/bin/python

test:
	.venv/bin/pytest -q

.PHONY: test
