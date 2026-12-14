"""Runs a user's solution against a problem's test cases.

Standard library only: this file also runs inside the browser (Pyodide), where it
is the thing that grades the user. It never raises for bad user code; every
problem (syntax error, missing method, exception) becomes an error on the result.
"""
import contextlib
import copy
import io
import json
import traceback
from typing import Any

from judge.compare import outputs_match

STDOUT_LIMIT = 10_000
SOURCE_NAME = "<solution>"


def show(value: Any) -> str:
    """Display a value the way LeetCode does (JSON-like: [1, 2], "abc", null)."""
    try:
        return json.dumps(value)
    except (TypeError, ValueError):
        return repr(value)


def _describe_error(exc: BaseException) -> str:
    """One readable line for the user, pointing at their line number when we can."""
    if isinstance(exc, SyntaxError):
        return f"SyntaxError: {exc.msg} (line {exc.lineno})"
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if f.filename == SOURCE_NAME]
    where = f" (line {frames[-1].lineno})" if frames else ""
    return f"{type(exc).__name__}: {exc}{where}"


class _CappedBuffer(io.StringIO):
    """Collects print output but stops storing after STDOUT_LIMIT characters."""

    def write(self, s: str) -> int:
        room = STDOUT_LIMIT - self.tell()
        if room > 0:
            super().write(s[:room])
        return len(s)


def _load_solution(user_code: str, extra_names: dict[str, Any]) -> tuple[dict[str, Any] | None, str | None]:
    namespace: dict[str, Any] = {"__name__": "solution", **extra_names}
    try:
        exec(compile(user_code, SOURCE_NAME, "exec"), namespace)
    except BaseException as exc:  # noqa: BLE001 - any failure in user code is reported, not raised
        return None, _describe_error(exc)
    return namespace, None


def _call_function(namespace: dict[str, Any], problem: dict[str, Any], args: list[Any]) -> Any:
    solution_class = namespace.get("Solution")
    if solution_class is None:
        raise NameError("No class named Solution was defined")
    method_name = problem["method"]
    method = getattr(solution_class(), method_name, None)
    if method is None:
        raise AttributeError(f"Solution has no method {method_name}")
    return method(*args)


def run_tests(user_code: str, problem: dict[str, Any], which: str) -> list[dict[str, Any]]:
    """Run the example tests (which='examples') or every test (which='all')."""
    tests = [t for t in problem["tests"] if which == "all" or t.get("example")]
    namespace, load_error = _load_solution(user_code, {})
    results = []
    for index, test in enumerate(tests):
        args = test["args"]
        result: dict[str, Any] = {
            "index": index, "passed": False, "input": ", ".join(show(a) for a in args),
            "expected": show(test["expected"]), "actual": "", "stdout": "", "error": load_error,
        }
        if namespace is not None:
            buffer = _CappedBuffer()
            try:
                with contextlib.redirect_stdout(buffer):
                    actual = _call_function(namespace, problem, copy.deepcopy(args))
                result["actual"] = show(actual)
                result["passed"] = outputs_match(actual, test["expected"], problem.get("compare", "exact"))
            except BaseException as exc:  # noqa: BLE001
                result["error"] = _describe_error(exc)
            result["stdout"] = buffer.getvalue()
        results.append(result)
    return results
