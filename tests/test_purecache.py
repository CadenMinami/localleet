"""The pure-Python functools cache the browser judge uses.

In the browser, CPython's C cache wrapper burns so much of the JavaScript stack
that a few hundred memoized calls kill Pyodide. The judge swaps in a pure-Python
wrapper there. These tests switch it on explicitly (CPython keeps the C one
unless asked) and check that it behaves like the real thing.
"""
import functools
import sys
import types
from collections.abc import Iterator

import pytest

from judge import purecache
from judge.harness import run_tests
from judge.trace import trace_example


@pytest.fixture
def pure() -> Iterator[None]:
    purecache.install()
    try:
        yield
    finally:
        purecache.uninstall()


def _is_pure(wrapper: object) -> bool:
    # A pure-Python wrapper is an ordinary function; the C one is its own type.
    return type(wrapper).__name__ == "function"


def test_cpython_keeps_the_c_cache_unless_asked() -> None:
    assert not _is_pure(functools.cache(lambda x: x))


def test_install_only_happens_in_the_browser(monkeypatch: pytest.MonkeyPatch) -> None:
    try:
        purecache.install_if_browser()
        assert not _is_pure(functools.cache(lambda x: x))
        monkeypatch.setattr(sys, "platform", "emscripten")
        purecache.install_if_browser()
        assert _is_pure(functools.cache(lambda x: x))
    finally:
        purecache.uninstall()
    assert not _is_pure(functools.cache(lambda x: x))


def test_every_spelling_of_the_decorator_is_pure(pure: None) -> None:
    from functools import cache, lru_cache  # imported by name after the patch

    def f(x: int) -> int:
        return x

    for wrapped in (cache(f), lru_cache(f), lru_cache(None)(f), lru_cache(maxsize=3)(f),
                    functools.cache(f), functools.lru_cache(maxsize=None)(f)):
        assert _is_pure(wrapped)
        assert wrapped(4) == 4
        assert wrapped.__name__ == "f"


def test_cache_info_and_cache_clear(pure: None) -> None:
    calls: list[int] = []

    @functools.cache
    def square(x: int) -> int:
        calls.append(x)
        return x * x

    assert [square(3), square(3), square(4)] == [9, 9, 16]
    assert calls == [3, 4]
    info = square.cache_info()
    assert (info.hits, info.misses, info.maxsize, info.currsize) == (1, 2, None, 2)
    square.cache_clear()
    assert square.cache_info().currsize == 0
    square(3)
    assert calls == [3, 4, 3]
    assert square.cache_parameters() == {"maxsize": None, "typed": False}


def test_bounded_cache_evicts_the_least_recently_used(pure: None) -> None:
    calls: list[int] = []

    @functools.lru_cache(maxsize=2)
    def f(x: int) -> int:
        calls.append(x)
        return x

    f(1), f(2), f(1), f(3)  # 2 is now the least recently used, so it goes
    f(1)
    f(2)
    assert calls == [1, 2, 3, 2]
    assert f.cache_info().currsize == 2


def test_zero_size_and_typed(pure: None) -> None:
    calls: list[object] = []

    @functools.lru_cache(maxsize=0)
    def never(x: int) -> int:
        calls.append(x)
        return x

    never(1), never(1)
    assert calls == [1, 1]

    @functools.lru_cache(maxsize=None, typed=True)
    def typed(x: object) -> object:
        calls.append(x)
        return x

    typed(1), typed(1.0)
    assert calls == [1, 1, 1, 1.0]


def test_cached_method_still_gets_self(pure: None) -> None:
    class Box:
        def __init__(self, n: int) -> None:
            self.n = n

        @functools.cache  # noqa: B019 - LeetCode solutions do this; it must still work
        def plus(self, x: int) -> int:
            return self.n + x

    assert Box(2).plus(3) == 5


# A natural top-down Coin Change: about 3 Python frames per level.
COIN_CHANGE = """
class Solution:
    def coinChange(self, coins: List[int], amount: int) -> int:
        @cache
        def best(left):
            if left == 0:
                return 0
            if left < 0:
                return inf
            return 1 + min(best(left - c) for c in coins)
        answer = best(amount)
        return -1 if answer == inf else answer
"""


def _coin_problem(amount: int, expected: int) -> dict[str, object]:
    return {"kind": "function", "method": "coinChange", "compare": "exact",
            "tests": [{"args": [[1], amount], "expected": expected, "example": True}]}


def test_memoized_recursion_300_deep_passes_at_the_default_limit(pure: None) -> None:
    assert sys.getrecursionlimit() == 1000
    [result] = run_tests(COIN_CHANGE, _coin_problem(300, 300), "all")
    assert result["passed"], result


def test_too_deep_is_a_normal_recursion_error(pure: None) -> None:
    [result] = run_tests(COIN_CHANGE, _coin_problem(2000, 2000), "all")
    assert not result["passed"]
    assert "RecursionError" in result["error"]


def test_trace_call_stack_skips_the_cache_wrapper(pure: None) -> None:
    code = """
class Solution:
    def climbStairs(self, n: int) -> int:
        @cache
        def ways(k):
            if k <= 1:
                return 1
            return ways(k - 1) + ways(k - 2)
        return ways(n)
"""
    problem = {"kind": "function", "method": "climbStairs", "compare": "exact",
               "tests": [{"args": [4], "expected": 5, "example": True}]}
    result = trace_example(code, problem, 0)
    assert "error" not in result
    deepest = max(len(step["frames"]) for step in result["steps"])
    # climbStairs, then ways(4), ways(3), ways(2), ways(1): the wrappers between them don't cut the stack.
    assert deepest == 5


def test_wrapper_frames_are_known_by_their_code_not_their_file_name(pure: None) -> None:
    seen: list[types.CodeType] = []

    @functools.cache
    def f(x: int) -> int:
        caller = sys._getframe(1)
        seen.append(caller.f_code)
        return x

    f(1)
    assert purecache.is_wrapper_code(seen[0])
    # Other code, even code that claims to come from purecache.py, is not a wrapper.
    assert not purecache.is_wrapper_code(f.__wrapped__.__code__)
    assert not purecache.is_wrapper_code(compile("pass", purecache.__file__, "exec"))
