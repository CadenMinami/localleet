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


Compare = Literal["exact", "unordered", "unordered_nested", "float"]
ValueKind = Literal["plain", "linked_list", "tree"]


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
        for i, test in enumerate(self.tests):
            needed = {"ops", "args", "expected", "example"} if self.kind == "design" else {"args", "expected", "example"}
            if set(test) != needed:
                raise ValueError(f"test {i} must have exactly the keys {sorted(needed)}")
        return self


def load_problem(path: Path) -> Problem:
    return Problem.model_validate(yaml.safe_load(path.read_text()))
