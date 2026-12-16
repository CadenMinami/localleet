"""The tracer: records a solution running on one example, step by step."""
from typing import Any

from judge.trace import MAX_ITEMS, MAX_STEPS, snapshot, trace_example

PALINDROME_CODE = """
class Solution:
    def isPalindrome(self, s: str) -> bool:
        l, r = 0, len(s) - 1
        while l < r:
            if s[l] != s[r]:
                return False
            l += 1
            r -= 1
        return True
"""

PALINDROME = {"kind": "function", "method": "isPalindrome", "compare": "exact", "tests": [
    {"args": ["race a car"], "expected": False},
    {"args": ["aba"], "expected": True, "example": True},
]}

REVERSE_CODE = """
class Solution:
    def reverseList(self, head):
        prev, curr = None, head
        while curr:
            nxt = curr.next
            curr.next = prev
            prev = curr
            curr = nxt
        return prev
"""

REVERSE = {"kind": "function", "method": "reverseList", "compare": "exact",
           "params": ["linked_list"], "returns": "linked_list",
           "tests": [{"args": [[1, 2, 3]], "expected": [3, 2, 1], "example": True}]}

MAX_DEPTH_CODE = """
class Solution:
    def maxDepth(self, root):
        if not root:
            return 0
        return 1 + max(self.maxDepth(root.left), self.maxDepth(root.right))
"""

MAX_DEPTH = {"kind": "function", "method": "maxDepth", "compare": "exact", "params": ["tree"],
             "tests": [{"args": [[3, 9, 20, None, None, 15, 7]], "expected": 3, "example": True}]}

DESIGN = {"kind": "design", "class_name": "MinStack", "compare": "exact", "tests": [
    {"ops": ["MinStack"], "args": [[]], "expected": [None], "example": True}]}


def _one_arg(method: str) -> dict[str, Any]:
    """A plain one-argument problem whose only example is [1, 2, 3]."""
    return {"kind": "function", "method": method, "compare": "exact",
            "tests": [{"args": [[1, 2, 3]], "expected": None, "example": True}]}


def test_palindrome_steps_lines_and_return() -> None:
    result = trace_example(PALINDROME_CODE, PALINDROME, 0)
    steps = result["steps"]
    assert "stopped" not in result and "error" not in result
    assert len(result["heap"]) == len(steps)
    # Inside one loop pass, the body lines run top to bottom.
    loop_lines = [s["line"] for s in steps if s["event"] == "line"]
    assert loop_lines[1:5] == sorted(loop_lines[1:5])
    seen_both = [s for s in steps if {"l", "r"} <= s["frames"][-1]["locals"].keys()]
    assert seen_both
    assert seen_both[0]["frames"][-1]["locals"]["l"] == {"t": "num", "v": 0}
    assert seen_both[0]["frames"][-1]["locals"]["r"] == {"t": "num", "v": 2}
    assert "self" not in seen_both[0]["frames"][-1]["locals"]
    last = steps[-1]
    assert last["event"] == "return"
    assert last["returned"] == {"t": "bool", "v": True}


def test_infinite_loop_stops_at_the_cap() -> None:
    code = "class Solution:\n    def isPalindrome(self, s):\n        while True: pass\n"
    result = trace_example(code, PALINDROME, 0)
    assert result["stopped"] == "cap"
    assert len(result["steps"]) == MAX_STEPS == 2000


def test_reverse_list_records_nodes_and_aliasing() -> None:
    result = trace_example(REVERSE_CODE, REVERSE, 0)
    steps, heaps = result["steps"], result["heap"]
    assert any(n["kind"] == "list" for h in heaps for n in h.values())
    both = next(i for i, s in enumerate(steps) if {"head", "curr"} <= s["frames"][-1]["locals"].keys())
    local = steps[both]["frames"][-1]["locals"]
    # head and curr are the same node, so they get the same id.
    assert local["curr"]["t"] == "node" and local["curr"]["kind"] == "list"
    assert local["curr"]["id"] == local["head"]["id"]
    assert heaps[both][local["head"]["id"]]["val"] == {"t": "num", "v": 1}
    # Once prev points at a node, it is a list node too.
    later = [s["frames"][-1]["locals"] for s in steps if s["frames"][-1]["locals"].get("prev", {}).get("t") == "node"]
    assert later and later[0]["prev"]["kind"] == "list"
    # The returned head is 3 -> 2 -> 1.
    last, heap = steps[-1], heaps[-1]
    node, vals = last["returned"]["id"], []
    while node is not None:
        vals.append(heap[node]["val"]["v"])
        node = heap[node]["next"]
    assert vals == [3, 2, 1]


def test_recursion_nests_frames() -> None:
    result = trace_example(MAX_DEPTH_CODE, MAX_DEPTH, 0)
    deep = [s for s in result["steps"] if len(s["frames"]) >= 3]
    assert deep
    assert [f["depth"] for f in deep[0]["frames"][:3]] == [0, 1, 2]
    assert all(f["name"] == "maxDepth" for f in deep[0]["frames"])
    root = deep[0]["frames"][0]["locals"]["root"]
    assert root["t"] == "node" and root["kind"] == "tree"
    assert result["steps"][-1]["returned"] == {"t": "num", "v": 3}


def test_exception_is_the_last_step() -> None:
    code = "class Solution:\n    def isPalindrome(self, s):\n        x = []\n        return x[5]\n"
    result = trace_example(code, PALINDROME, 0)
    last = result["steps"][-1]
    assert last["event"] == "exception"
    assert "IndexError" in last["error"]
    assert "IndexError" in result["error"]


def test_syntax_error_has_no_steps() -> None:
    result = trace_example("class Solution:\n    def isPalindrome(self, s)\n", PALINDROME, 0)
    assert result["error"].startswith("SyntaxError: ")
    assert "steps" not in result


def test_design_problems_are_unsupported() -> None:
    assert trace_example("class MinStack: pass", DESIGN, 0) == {"unsupported": "design"}


def test_missing_solution_is_a_readable_error() -> None:
    result = trace_example("x = 1", PALINDROME, 0)
    assert result["steps"] == [] and "Solution" in result["error"]


def test_big_list_is_capped() -> None:
    value = snapshot(list(range(100)), {}, set())
    assert len(value["items"]) == MAX_ITEMS == 64
    assert value["more"] == 36
    assert value["items"][0] == {"t": "num", "v": 0}


def test_dict_holding_itself_does_not_crash() -> None:
    d: dict[str, Any] = {"a": 1}
    d["self"] = d
    value = snapshot(d, {}, set())
    assert value["t"] == "dict"
    assert [k["v"] for k, _ in value["entries"]] == ["a", "self"]
    # The tracer copes too.
    code = "class Solution:\n    def f(self, nums):\n        d = {}\n        d['me'] = d\n        return len(d)\n"
    assert trace_example(code, _one_arg("f"), 0)["steps"][-1]["returned"] == {"t": "num", "v": 1}


def test_value_kinds() -> None:
    heap: dict[int, Any] = {}
    assert snapshot("hi", heap, set()) == {"t": "str", "v": "hi"}
    assert snapshot(None, heap, set()) == {"t": "none", "v": None}
    assert snapshot(2.5, heap, set()) == {"t": "num", "v": 2.5}
    assert snapshot((1,), heap, set()) == {"t": "list", "items": [{"t": "num", "v": 1}]}
    assert snapshot({7}, heap, set()) == {"t": "set", "items": [{"t": "num", "v": 7}]}
    assert snapshot(float("inf"), heap, set())["t"] == "other"
    assert snapshot(object(), heap, set())["t"] == "other"
    deep = snapshot([[[[[1]]]]], heap, set())
    assert deep["items"][0]["items"][0]["items"][0]["items"][0]["t"] == "other"


def test_looped_linked_list_is_cycle_safe() -> None:
    code = ("class Solution:\n    def f(self, nums):\n        a = ListNode(1)\n"
            "        a.next = a\n        return a\n")
    result = trace_example(code, _one_arg("f"), 0)
    returned = result["steps"][-1]["returned"]
    assert result["heap"][-1][returned["id"]]["next"] == returned["id"]


def test_long_linked_list_heap_is_capped() -> None:
    problem = dict(REVERSE, tests=[{"args": [list(range(200))], "expected": [], "example": True}])
    result = trace_example("class Solution:\n    def reverseList(self, head):\n        return head\n", problem, 0)
    assert len(result["heap"][-1]) == 64


def test_tracing_is_switched_off_afterwards() -> None:
    import sys
    before = sys.gettrace()
    trace_example(PALINDROME_CODE, PALINDROME, 0)
    trace_example("class Solution:\n    def isPalindrome(self, s):\n        while True: pass\n", PALINDROME, 0)
    assert sys.gettrace() is before
