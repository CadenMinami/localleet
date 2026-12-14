"""The catalog must list exactly the NeetCode 150, grouped into the 18 roadmap units in path order."""
from collections import Counter
from pathlib import Path

from tools.schema import load_catalog

EXPECTED = {"arrays-hashing": 9, "two-pointers": 5, "stack": 7, "binary-search": 7,
            "sliding-window": 6, "linked-list": 11, "trees": 15, "tries": 3, "heap": 7,
            "backtracking": 9, "graphs": 13, "dp-1d": 12, "intervals": 6, "greedy": 8,
            "advanced-graphs": 6, "dp-2d": 11, "bit-manipulation": 7, "math-geometry": 8}


def test_catalog_is_the_150() -> None:
    cat = load_catalog(Path("problems/catalog.yaml"))
    assert [u.slug for u in cat.units] == list(EXPECTED)
    assert len(cat.problems) == 150
    assert len({p.slug for p in cat.problems}) == 150
    assert Counter(p.unit for p in cat.problems) == EXPECTED
    assert all(p.url.startswith("https://leetcode.com/problems/") for p in cat.problems)


def test_problems_within_a_unit_go_easy_to_hard() -> None:
    order = {"easy": 0, "medium": 1, "hard": 2}
    cat = load_catalog(Path("problems/catalog.yaml"))
    for unit in cat.units:
        levels = [order[p.difficulty] for p in cat.problems if p.unit == unit.slug]
        assert levels == sorted(levels), unit.slug
