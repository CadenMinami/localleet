"""How a returned answer is compared with the expected one.

Standard library only: this file also runs inside the browser (Pyodide).
"""
import json
from typing import Any, Callable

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

    topo_order and alien_order need the test's arguments; use outputs_match_with_args.
    """
    if mode in ARG_MODES:
        raise ValueError(f"compare mode {mode} needs the test args; call outputs_match_with_args")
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


def _valid_topo_order(actual: object, args: list[Any]) -> bool:
    """Course Schedule II: every course exactly once, and each [a, b] pair has b before a."""
    count, prerequisites = args[0], args[1]
    if not isinstance(actual, list) or len(actual) != count:
        return False
    # Real ints only: True == 1 and 0.0 == 0 in Python, but they aren't course numbers.
    if not all(type(c) is int for c in actual) or set(actual) != set(range(count)):
        return False
    position = {course: i for i, course in enumerate(actual)}
    return all(position[b] < position[a] for a, b in prerequisites)


def _valid_alien_order(actual: object, args: list[Any]) -> bool:
    """Alien Dictionary: each letter once, agreeing with what every adjacent pair of words implies."""
    words: list[str] = args[0]
    letters = {ch for word in words for ch in word}
    if not isinstance(actual, str) or len(actual) != len(set(actual)) or set(actual) != letters:
        return False
    position = {ch: i for i, ch in enumerate(actual)}
    for first, second in zip(words, words[1:]):
        for a, b in zip(first, second):
            if a != b:
                if position[a] > position[b]:
                    return False
                break
        else:
            if len(first) > len(second):
                return False  # a word before its own start can't be sorted in any order
    return True


# Modes that judge the answer against the test's arguments rather than one expected value.
# The expected value in the test is one valid answer, or the "impossible" marker ([] or "").
ARG_MODES: dict[str, tuple[object, Callable[[object, list[Any]], bool]]] = {"topo_order": ([], _valid_topo_order), "alien_order": ("", _valid_alien_order)}


def outputs_match_with_args(actual: object, expected: object, mode: str, args: list[Any]) -> bool:
    """outputs_match, plus the modes that need the test's arguments.

    topo_order  - args [numCourses, prerequisites]; any order that takes every course
                  after its prerequisites. Expected [] means impossible: only [] passes.
    alien_order - args [words]; any letter order consistent with the sorted words.
                  Expected "" means impossible: only "" passes.
    """
    if mode not in ARG_MODES:
        return outputs_match(actual, expected, mode)
    impossible, check = ARG_MODES[mode]
    if expected == impossible:
        return actual == impossible
    return check(actual, args)
