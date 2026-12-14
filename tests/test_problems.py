"""Every authored problem must be sound: its reference solution passes, blank starter code fails."""
from pathlib import Path

import pytest

from judge.harness import run_tests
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
def test_problem_is_sound(path: Path) -> None:
    p = load_problem(path)
    assert sum(t["example"] for t in p.tests) >= 2 and len(p.tests) >= 8
    results = run_tests(p.solution, p.model_dump(), "all")
    assert all(r["passed"] for r in results), [r for r in results if not r["passed"]][:1]
    assert not all(r["passed"] for r in run_tests(p.starter, p.model_dump(), "all"))
    assert "leetcode.com" not in p.statement
