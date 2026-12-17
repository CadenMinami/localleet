"""The bundle is the single file the app loads: all 150 problems and the judge, never a solution."""
import json
from pathlib import Path

from tools.build_bundle import build
from tools.schema import load_problem


def test_bundle_never_contains_solutions() -> None:
    bundle = build(Path("."))
    text = json.dumps(bundle)
    assert len(bundle["problems"]) == 150
    assert all("solution" not in p for p in bundle["problems"])
    for path in Path("problems").glob("*/*.yaml"):
        assert json.dumps(load_problem(path).solution)[1:-1] not in text, path.stem
    assert sum(p["authored"] for p in bundle["problems"]) >= 21


def test_bundle_carries_units_in_order_and_the_judge_files() -> None:
    bundle = build(Path("."))
    assert bundle["units"][0]["slug"] == "arrays-hashing" and len(bundle["units"]) == 18
    assert set(bundle["judge"]) == {"harness.py", "compare.py", "structures.py", "trace.py"}
    two_sum = next(p for p in bundle["problems"] if p["slug"] == "two-sum")
    assert two_sum["unit"] == "arrays-hashing" and two_sum["method"] == "twoSum" and two_sum["tests"]
    unwritten = next(p for p in bundle["problems"] if p["slug"] == "n-queens")
    assert unwritten["authored"] is False and "tests" not in unwritten
