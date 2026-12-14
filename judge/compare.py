"""How a returned answer is compared with the expected one.

Standard library only: this file also runs inside the browser (Pyodide).
"""
import json
from typing import Any

FLOAT_TOLERANCE = 1e-5


def _key(value: Any) -> str:
    # A stable text form so lists of lists (which can't go in a set) can be sorted.
    return json.dumps(value, sort_keys=True, default=repr)


def _sorted_copy(values: list[Any]) -> list[Any]:
    return sorted(values, key=_key)


def outputs_match(actual: object, expected: object, mode: str) -> bool:
    """True when `actual` counts as the right answer under the problem's comparison mode.

    exact            - must be equal
    unordered        - same items, any order (duplicates still count)
    unordered_nested - a list of lists; order ignored both inside and outside
    float            - numbers within 1e-5
    """
    if mode == "exact":
        return actual == expected
    if mode == "float":
        try:
            return abs(float(actual) - float(expected)) <= FLOAT_TOLERANCE  # type: ignore[arg-type]
        except (TypeError, ValueError):
            return False
    if not isinstance(actual, list) or not isinstance(expected, list):
        return False
    if mode == "unordered":
        return _sorted_copy(actual) == _sorted_copy(expected)
    if mode == "unordered_nested":
        if not all(isinstance(x, list) for x in actual):
            return False
        inner_a = [_sorted_copy(x) for x in actual]
        inner_e = [_sorted_copy(x) for x in expected]  # type: ignore[arg-type]
        return _sorted_copy(inner_a) == _sorted_copy(inner_e)
    raise ValueError(f"unknown compare mode: {mode}")
