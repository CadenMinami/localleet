"""Packs the catalog, the authored problems, and the judge into web/public/bundle.json.

The app loads this one file and works offline from it. Reference solutions are
left out on purpose: neither the app nor the hint model should ever see them.

Run: python -m tools.build_bundle
"""
import json
from pathlib import Path
from typing import Any

from tools.schema import load_catalog, load_problem

JUDGE_FILES = ("harness.py", "compare.py", "structures.py", "trace.py", "purecache.py")


def build(root: Path) -> dict[str, Any]:
    catalog = load_catalog(root / "problems" / "catalog.yaml")
    authored = {p.stem: p for p in (root / "problems").glob("*/*.yaml")}
    problems = []
    for entry in catalog.problems:
        record: dict[str, Any] = {**entry.model_dump(), "authored": entry.slug in authored}
        if entry.slug in authored:
            details = load_problem(authored[entry.slug]).model_dump(exclude_none=True, exclude={"solution", "slug"})
            record.update(details)
        problems.append(record)
    judge = {name: (root / "judge" / name).read_text() for name in JUDGE_FILES}
    return {"units": [u.model_dump() for u in catalog.units], "problems": problems, "judge": judge}


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    out = root / "web" / "public" / "bundle.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    bundle = build(root)
    out.write_text(json.dumps(bundle, separators=(",", ":")))
    written = sum(p["authored"] for p in bundle["problems"])
    print(f"wrote {out} ({written} of {len(bundle['problems'])} problems authored)")


if __name__ == "__main__":
    main()
