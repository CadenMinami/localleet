"""Data shapes for the problem catalog and the individual problem files.

The catalog lists all 150 problems so the path and import checklist can show
every one, even before its full problem file has been written.
"""
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, model_validator

Difficulty = Literal["easy", "medium", "hard"]


class Unit(BaseModel):
    slug: str
    title: str


class CatalogEntry(BaseModel):
    slug: str
    title: str
    unit: str
    difficulty: Difficulty
    url: str


class Catalog(BaseModel):
    units: list[Unit]
    problems: list[CatalogEntry]


def load_catalog(path: Path) -> Catalog:
    """Read catalog.yaml. Units appear in path order; problems carry their unit's slug."""
    raw = yaml.safe_load(path.read_text())
    problems = [
        CatalogEntry(slug=p["slug"], title=p["title"], unit=u["slug"],
                     difficulty=p["difficulty"], url=f"https://leetcode.com/problems/{p['slug']}/")
        for u in raw["units"] for p in u["problems"]
    ]
    units = [Unit(slug=u["slug"], title=u["title"]) for u in raw["units"]]
    return Catalog(units=units, problems=problems)


# How to write a problem file's test values and answers (the YAML authoring format).
#
# params: one kind per argument; returns: the kind of the answer. Tests are written
# in plain YAML values; the judge converts them to and from what the solution sees.
#   plain        - left as is (the default)
#   linked_list  - [1, 2, 3] <-> ListNode chain
#   linked_lists - [[1, 4, 5], [], [2]] <-> a list of ListNode heads ([] = None)
#   tree         - LeetCode level order [3, 9, 20, null, null, 15, 7] <-> TreeNode
#   cycle_list   - {values: [3, 2, 0, -4], pos: 1}: a ListNode chain whose tail links
#                  back to node `pos` (-1 = no cycle). Arguments only.
#   random_list  - [[7, null], [13, 0]]: [val, index of the random node or null] <-> Node
#                  with val/next/random. As `returns`, the answer must be all-new nodes.
#   graph        - [[2, 4], [1, 3], [2, 4], [1, 3]]: entry i lists node i+1's neighbours
#                  ([] = no graph) <-> Node(val, neighbors), given as node 1. As `returns`,
#                  the answer must be all-new nodes.
#   node         - a value, as an argument it becomes the node with that value in the
#                  first `tree` argument (values must be unique). As `returns`, the
#                  returned node is shown as its value.
# random_list and graph problems get the matching class as `Node` in user code.
#
# compare: how the answer is checked.
#   exact, unordered, unordered_nested, float - see judge/compare.py
#   topo_order   - args [numCourses, prerequisites]; expected is one valid order, or [] when
#                  impossible. Any order taking each course after its prerequisites passes.
#   alien_order  - args [words]; expected is one valid letter order, or "" when impossible.
#
# Other shapes:
#   in_place: i       - the answer is argument i after the call (any kind with a reverse,
#                       e.g. linked_list or a plain 2-D list); expected is what it should become.
#   roundtrip: name   - call `method`, which must return a string, then `name` on a fresh
#                       object; the result is converted with `returns`. With `class_name: Codec`
#                       (function problems default to `Solution`) this covers codec classes.
Compare = Literal["exact", "unordered", "unordered_nested", "float", "topo_order", "alien_order"]
ValueKind = Literal["plain", "linked_list", "linked_lists", "tree", "cycle_list", "random_list", "graph", "node"]


class Problem(BaseModel):
    """One authored problem file. Field names match what judge.harness.run_tests reads."""

    model_config = ConfigDict(extra="forbid")

    slug: str
    statement: str
    constraints: list[str]
    starter: str
    solution: str
    kind: Literal["function", "design"]
    compare: Compare = "exact"
    method: str | None = None
    class_name: str | None = None
    params: list[ValueKind] | None = None
    returns: ValueKind | None = None
    in_place: int | None = None
    roundtrip: str | None = None
    tests: list[dict[str, Any]]

    @model_validator(mode="after")
    def _check_shape(self) -> "Problem":
        if self.kind == "function" and not self.method:
            raise ValueError("function problems need a method name")
        if self.kind == "design" and not self.class_name:
            raise ValueError("design problems need a class_name")
        if self.returns == "cycle_list":
            raise ValueError("cycle_list can only be an argument kind")
        params = self.params or []
        if "node" in params and ("tree" not in params or params.index("tree") > params.index("node")):
            raise ValueError("a node argument needs a tree argument before it")
        if self.kind == "design" and self.compare in ("topo_order", "alien_order"):
            raise ValueError(f"{self.compare} works only for function problems")
        for i, test in enumerate(self.tests):
            needed = {"ops", "args", "expected", "example"} if self.kind == "design" else {"args", "expected", "example"}
            if set(test) != needed:
                raise ValueError(f"test {i} must have exactly the keys {sorted(needed)}")
        return self


def load_problem(path: Path) -> Problem:
    return Problem.model_validate(yaml.safe_load(path.read_text()))
