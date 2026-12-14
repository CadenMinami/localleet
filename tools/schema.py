"""Data shapes for the problem catalog and the individual problem files.

The catalog lists all 150 problems so the path and import checklist can show
every one, even before its full problem file has been written.
"""
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel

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
