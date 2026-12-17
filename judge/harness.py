"""Runs a user's solution against a problem's test cases.

Standard library only: this file also runs inside the browser (Pyodide), where it
is the thing that grades the user. It never raises for bad user code; every
problem (syntax error, missing method, exception) becomes an error on the result.
"""
import sys
import contextlib
import importlib
import copy
import io
import json
import traceback
import typing
from typing import Any

from judge.compare import outputs_match, outputs_match_with_args
from judge import purecache, structures

# In the browser, make @cache / @lru_cache pure Python before any user code runs,
# so deep memoized recursion raises RecursionError instead of crashing Pyodide.
purecache.install_if_browser()

STDOUT_LIMIT = 10_000
SOURCE_NAME = "<solution>"

# LeetCode imports the everyday modules before your code runs, so solutions written
# for it use these without an import line. Each entry is a module and the names
# taken out of it; the module itself is available too (heapq.heappush, math.gcd).
PREIMPORTED: dict[str, tuple[str, ...]] = {
    "collections": ("defaultdict", "deque", "Counter", "OrderedDict"),
    "heapq": ("heappush", "heappop", "heapify", "heappushpop", "heapreplace", "nlargest", "nsmallest"),
    "bisect": ("bisect_left", "bisect_right", "insort", "insort_left", "insort_right"),
    "functools": ("cache", "lru_cache", "reduce", "cmp_to_key"),
    "itertools": ("accumulate", "combinations", "permutations", "product", "chain", "groupby", "zip_longest", "pairwise"),
    # Only the names that don't replace a built-in: math's pow would break pow(a, b, mod).
    "math": ("inf", "gcd", "lcm", "sqrt", "isqrt", "ceil", "floor", "log", "log2", "comb", "factorial"),
    "string": ("ascii_lowercase", "ascii_uppercase", "ascii_letters", "digits"),
    "operator": (),
    "random": (),
    "re": (),
    "sys": (),
}


def _preimported() -> dict[str, Any]:
    names: dict[str, Any] = {}
    for module_name, wanted in PREIMPORTED.items():
        module = importlib.import_module(module_name)
        names[module_name] = module
        names.update({name: getattr(module, name) for name in wanted})
    return names


# Names a LeetCode-style solution expects to exist without importing them.
PRELUDE: dict[str, Any] = {
    **_preimported(),
    **{name: getattr(typing, name) for name in ("List", "Optional", "Dict", "Set", "Tuple", "Deque", "DefaultDict", "Any")},
    "ListNode": structures.ListNode,
    "TreeNode": structures.TreeNode,
}

# Both Copy List with Random Pointer and Clone Graph call their node class `Node`.
# A problem only ever uses one of them, so the one it gets depends on its value kinds.
NODE_CLASSES = {"random_list": structures.RandomNode, "graph": structures.GraphNode}

# How test data (plain lists) becomes what the solution receives, and back.
# The `node` kind is missing here on purpose: it needs the tree it lives in (see _convert_args).
TO_SOLUTION: dict[str, Any] = {
    "plain": lambda v: v, "linked_list": structures.list_to_linked, "tree": structures.list_to_tree,
    "cycle_list": structures.cycle_list_to_nodes, "random_list": structures.random_list_to_nodes,
    "graph": structures.adjacency_to_graph, "linked_lists": structures.lists_to_linked_lists,
}
FROM_SOLUTION: dict[str, Any] = {
    "plain": lambda v: v, "linked_list": structures.linked_to_list, "tree": structures.tree_to_list,
    "random_list": structures.nodes_to_random_list, "graph": structures.graph_to_adjacency,
    "node": structures.node_value, "linked_lists": structures.linked_lists_to_lists,
}
# Kinds whose answer must be brand-new nodes, never ones from the input.
DEEP_COPY_KINDS = ("random_list", "graph")
NODE_KINDS = ("linked_list", "cycle_list", "tree", "random_list", "graph")


def prelude_for(problem: dict[str, Any]) -> dict[str, Any]:
    """PRELUDE, plus `Node` when the problem's values are random-pointer lists or graphs."""
    kinds = [*(problem.get("params") or []), problem.get("returns") or "plain"]
    names = dict(PRELUDE)
    for kind in kinds:
        if kind in NODE_CLASSES:
            names["Node"] = NODE_CLASSES[kind]
    return names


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


def _convert_args(params: list[str], args: list[Any]) -> list[Any]:
    """Turn test data into what the solution receives.

    A `node` arg is a value; it becomes the node holding that value in the first tree arg.
    """
    converted = [None if kind == "node" else TO_SOLUTION[kind](value) for kind, value in zip(params, args)]
    if "node" in params:
        tree = next((c for kind, c in zip(params, converted) if kind == "tree"), None)
        for i, (kind, value) in enumerate(zip(params, args)):
            if kind == "node":
                converted[i] = structures.find_tree_node(tree, value)
    return converted


def _input_nodes(params: list[str], converted: list[Any]) -> dict[int, Any]:
    """Every node the solution is given, by id. Taken before the solution runs, so
    cutting nodes loose from the input can't hide them; holding the nodes keeps
    their ids from being reused by new nodes."""
    return {id(n): n for k, c in zip(params, converted) if k in NODE_KINDS for n in structures.all_nodes(k, c)}


def _check_new_nodes(kind: str, returned: Any, given: dict[int, Any]) -> None:
    """Fail when the answer reuses any node from the input (the problem asks for a copy)."""
    for node in structures.all_nodes(kind, returned):
        if id(node) in given:
            raise ValueError(f"the answer must be a copy, but it reuses the input's node {node.val!r}")


def _call_function(namespace: dict[str, Any], problem: dict[str, Any], args: list[Any]) -> Any:
    class_name = problem.get("class_name") or "Solution"
    solution_class = namespace.get(class_name)
    if solution_class is None:
        raise NameError(f"No class named {class_name} was defined")
    method_name = problem["method"]
    method = getattr(solution_class(), method_name, None)
    if method is None:
        raise AttributeError(f"{class_name} has no method {method_name}")
    params = problem.get("params") or ["plain"] * len(args)
    returns = problem.get("returns") or "plain"
    converted = _convert_args(params, args)
    roundtrip = problem.get("roundtrip")
    # Only copy-style answers are checked against the input's nodes.
    given = _input_nodes(params, converted) if roundtrip or returns in DEEP_COPY_KINDS else {}
    returned = method(*converted)
    if roundtrip:
        # Encode/decode problems: decode on a fresh object, so nothing can be remembered in between.
        if not isinstance(returned, str):
            raise TypeError(f"{method_name} must return a string, got {type(returned).__name__}")
        decoded = getattr(solution_class(), roundtrip)(returned)
        # Rebuilding must make new nodes, not hand back the originals kept somewhere.
        _check_new_nodes(returns, decoded, given)
        return FROM_SOLUTION[returns](decoded)
    in_place = problem.get("in_place")
    if in_place is not None:
        # The answer is the argument the solution was told to modify.
        return FROM_SOLUTION[params[in_place]](converted[in_place])
    if returns in DEEP_COPY_KINDS:
        _check_new_nodes(returns, returned, given)
    return FROM_SOLUTION[returns](returned)


def _run_design(namespace: dict[str, Any], problem: dict[str, Any], test: dict[str, Any]) -> list[Any]:
    """Build the class with the first op's args, then call each later op as a method."""
    class_name = problem["class_name"]
    cls = namespace.get(class_name)
    if cls is None:
        raise NameError(f"No class named {class_name} was defined")
    ops, all_args = test["ops"], copy.deepcopy(test["args"])
    instance = cls(*all_args[0])
    outputs: list[Any] = [None]
    for op, args in zip(ops[1:], all_args[1:]):
        method = getattr(instance, op, None)
        if method is None:
            raise AttributeError(f"{class_name} has no method {op}")
        outputs.append(method(*args))
    return outputs


def _design_outputs_match(actual: list[Any], expected: list[Any], mode: str) -> bool:
    if len(actual) != len(expected):
        return False
    return all(a is None if e is None else outputs_match(a, e, mode) for a, e in zip(actual, expected))


def _describe_input(problem: dict[str, Any], test: dict[str, Any]) -> str:
    if problem["kind"] == "design":
        return f"{show(test['ops'])}\n{show(test['args'])}"
    params = problem.get("params") or []
    shown = []
    for i, arg in enumerate(test["args"]):
        if i < len(params) and params[i] == "cycle_list":
            # Shown the LeetCode way: the values, then where the tail links back to.
            shown.append(f"{show(arg['values'])}, pos = {arg.get('pos', -1)}")
        else:
            shown.append(show(arg))
    return ", ".join(shown)


def run_tests(user_code: str, problem: dict[str, Any], which: str) -> list[dict[str, Any]]:
    """Run the example tests (which='examples') or every test (which='all')."""
    # User code may raise the recursion limit (a common LeetCode habit); put it back
    # afterwards so one run can't change the next.
    limit = sys.getrecursionlimit()
    try:
        return _run_tests(user_code, problem, which)
    finally:
        sys.setrecursionlimit(limit)


def _run_tests(user_code: str, problem: dict[str, Any], which: str) -> list[dict[str, Any]]:
    tests = [t for t in problem["tests"] if which == "all" or t.get("example")]
    namespace, load_error = _load_solution(user_code, prelude_for(problem))
    mode = problem.get("compare") or "exact"
    results = []
    for index, test in enumerate(tests):
        result: dict[str, Any] = {
            "index": index, "passed": False, "input": _describe_input(problem, test),
            "expected": show(test["expected"]), "actual": "", "stdout": "", "error": load_error,
        }
        if namespace is not None:
            buffer = _CappedBuffer()
            try:
                with contextlib.redirect_stdout(buffer):
                    if problem["kind"] == "design":
                        actual = _run_design(namespace, problem, test)
                    else:
                        actual = _call_function(namespace, problem, copy.deepcopy(test["args"]))
                result["actual"] = show(actual)
                if problem["kind"] == "design":
                    result["passed"] = _design_outputs_match(actual, test["expected"], mode)
                else:
                    result["passed"] = outputs_match_with_args(actual, test["expected"], mode, test["args"])
            except BaseException as exc:  # noqa: BLE001
                result["error"] = _describe_error(exc)
            result["stdout"] = buffer.getvalue()
        results.append(result)
    return results
