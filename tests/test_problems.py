"""Every authored problem must be sound: its reference solution passes, blank starter code fails."""
from pathlib import Path

import pytest

from judge.harness import run_tests
from tools.build_bundle import build
from tools.schema import load_catalog, load_problem

AUTHORED = sorted(Path("problems").glob("*/*.yaml"))


def test_first_three_units_are_fully_authored() -> None:
    cat = load_catalog(Path("problems/catalog.yaml"))
    want = {p.slug for p in cat.problems if p.unit in ("arrays-hashing", "two-pointers", "stack")}
    assert want <= {p.stem for p in AUTHORED} and len(want) == 21


def test_each_problem_file_sits_in_its_catalog_unit() -> None:
    units = {p.slug: p.unit for p in load_catalog(Path("problems/catalog.yaml")).problems}
    for path in AUTHORED:
        assert units[path.stem] == path.parent.name and load_problem(path).slug == path.stem


@pytest.mark.parametrize("path", AUTHORED, ids=lambda p: p.stem)
def test_problem_has_worked_examples(path: Path) -> None:
    # The Problem pane shows tests marked `example: true` as worked examples, so every
    # problem needs at least two, and the flag must be a real yes/no (not "yes" or 1).
    p = load_problem(path)
    flags = [t["example"] for t in p.tests]
    assert all(isinstance(f, bool) for f in flags), path.stem
    assert flags.count(True) >= 2, f"{path.stem} has {flags.count(True)} example tests"


def test_bundle_carries_what_the_examples_need() -> None:
    # The app builds the examples from the starter, the method name and the example flags.
    authored = [p for p in build(Path("."))["problems"] if p["authored"]]
    assert authored
    for p in authored:
        assert p["starter"] and all("example" in t for t in p["tests"]), p["slug"]
        assert p["method"] if p["kind"] == "function" else p["class_name"], p["slug"]


@pytest.mark.parametrize("path", AUTHORED, ids=lambda p: p.stem)
def test_problem_is_sound(path: Path) -> None:
    p = load_problem(path)
    assert sum(t["example"] for t in p.tests) >= 2 and len(p.tests) >= 8
    results = run_tests(p.solution, p.model_dump(), "all")
    assert all(r["passed"] for r in results), [r for r in results if not r["passed"]][:1]
    assert not all(r["passed"] for r in run_tests(p.starter, p.model_dump(), "all"))
    assert "leetcode.com" not in p.statement
