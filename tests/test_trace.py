"""The tracer: records a solution running on one example, step by step."""
from typing import Any

from judge.trace import (
    INNER_FRAMES,
    MAX_ITEMS,
    MAX_STEPS,
    MAX_STR,
    OUTER_FRAMES,
    snapshot,
    trace_example,
)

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


def test_endless_recursion_stays_small_and_fast() -> None:
    import json
    import time
    code = "class Solution:\n    def f(self, nums):\n        return self.f(nums)\n"
    start = time.monotonic()
    result = trace_example(code, _one_arg("f"), 0)
    elapsed = time.monotonic() - start
    size = len(json.dumps(result, allow_nan=False))
    assert elapsed < 2.0
    assert size < 5_000_000
    deepest = max(result["steps"], key=lambda s: s["frames"][-1]["depth"])
    frames = deepest["frames"]
    assert len(frames) == OUTER_FRAMES + INNER_FRAMES
    # Depths stay true: the outer few, then a gap, then the innermost run.
    assert [f["depth"] for f in frames[:OUTER_FRAMES]] == list(range(OUTER_FRAMES))
    assert frames[-1]["depth"] == frames[OUTER_FRAMES]["depth"] + INNER_FRAMES - 1
    assert deepest["hiddenFrames"] == frames[OUTER_FRAMES]["depth"] - OUTER_FRAMES
    assert "RecursionError" in result["error"]


def test_long_string_is_cut() -> None:
    value = snapshot("x" * 500, {}, set())
    assert value == {"t": "str", "v": "x" * MAX_STR, "more": 500 - MAX_STR}


def test_except_exception_cannot_swallow_the_cap() -> None:
    code = ("class Solution:\n    def f(self, nums):\n        while True:\n"
            "            try:\n                pass\n            except Exception:\n                pass\n")
    result = trace_example(code, _one_arg("f"), 0)
    assert result["stopped"] == "cap" and len(result["steps"]) == MAX_STEPS


def test_unwinding_return_is_not_recorded() -> None:
    code = ("class Solution:\n    def f(self, nums):\n        return self.g(nums)\n"
            "    def g(self, nums):\n        return nums[9]\n")
    steps = trace_example(code, _one_arg("f"), 0)["steps"]
    assert [s["event"] for s in steps] == ["line", "line", "exception", "exception"]
    assert [len(s["frames"]) for s in steps[2:]] == [2, 1]


def test_caught_exception_then_normal_return() -> None:
    code = ("class Solution:\n    def f(self, nums):\n        try:\n            x = nums[9]\n"
            "        except IndexError:\n            x = -1\n        return x\n")
    result = trace_example(code, _one_arg("f"), 0)
    events = [s["event"] for s in result["steps"]]
    assert "exception" in events and events[-1] == "return"
    assert result["steps"][-1]["returned"] == {"t": "num", "v": -1}
    assert "error" not in result


def test_in_place_problem_traces_the_mutation() -> None:
    problem = {"kind": "function", "method": "reverseString", "compare": "exact", "in_place": 0,
               "tests": [{"args": [["a", "b"]], "expected": ["b", "a"], "example": True}]}
    code = "class Solution:\n    def reverseString(self, s):\n        s.reverse()\n"
    result = trace_example(code, problem, 0)
    last = result["steps"][-1]
    assert "error" not in result and last["event"] == "return"
    assert last["frames"][-1]["locals"]["s"]["items"] == [{"t": "str", "v": "b"}, {"t": "str", "v": "a"}]


def test_roundtrip_problem_traces_encode_and_decode() -> None:
    problem = {"kind": "function", "method": "encode", "roundtrip": "decode", "compare": "exact",
               "tests": [{"args": [["ab", "c"]], "expected": ["ab", "c"], "example": True}]}
    code = ("class Solution:\n    def encode(self, strs):\n        return '|'.join(strs)\n"
            "    def decode(self, s):\n        return s.split('|')\n")
    result = trace_example(code, problem, 0)
    names = [s["frames"][-1]["name"] for s in result["steps"]]
    assert "encode" in names and names[-1] == "decode"
    assert result["steps"][-1]["returned"] == {"t": "list", "items": [{"t": "str", "v": "ab"}, {"t": "str", "v": "c"}]}


def _size_and_time(code: str, problem: dict[str, Any]) -> tuple[dict[str, Any], int, float]:
    import json
    import time
    start = time.monotonic()
    result = trace_example(code, problem, 0)
    elapsed = time.monotonic() - start
    # Compact, the way the worker sends it.
    return result, len(json.dumps(result, allow_nan=False, separators=(",", ":"))), elapsed


def test_growing_nested_list_stays_small() -> None:
    # Each step adds a 100-long row, so the per-container caps alone keep 64x64 values a step.
    code = "class Solution:\n    def f(self, nums):\n        a = []\n        while True:\n            a.append([0] * 100)\n"
    result, size, elapsed = _size_and_time(code, _one_arg("f"))
    assert size < 5_000_000
    assert elapsed < 3.0
    assert result["stopped"] in ("cap", "size")


GRID_FILL_CODE = """
class Solution:
    def f(self, nums):
        grid = [[1] * 8 for _ in range(8)]
        seen = set()
        def dfs(r, c):
            if r < 0 or c < 0 or r >= 8 or c >= 8 or (r, c) in seen or grid[r][c] == 0:
                return
            seen.add((r, c))
            grid[r][c] = 2
            dfs(r + 1, c)
            dfs(r - 1, c)
            dfs(r, c + 1)
            dfs(r, c - 1)
        dfs(0, 0)
        return len(seen)
"""


def test_grid_flood_fill_with_nested_dfs_stays_small() -> None:
    # dfs sees grid and seen as closure variables, so every frame on the stack repeats them.
    result, size, elapsed = _size_and_time(GRID_FILL_CODE, _one_arg("f"))
    assert size < 5_000_000
    assert elapsed < 3.0
    # Early on, the grid is still drawn in full.
    first = next(s for s in result["steps"] if "grid" in s["frames"][-1]["locals"])
    grid = first["frames"][-1]["locals"]["grid"]
    assert len(grid["items"]) == 8 and all(len(row["items"]) == 8 for row in grid["items"])


def test_one_step_holds_at_most_the_value_budget() -> None:
    from judge.trace import STEP_VALUES
    code = ("class Solution:\n    def f(self, nums):\n        a = [[i] * 64 for i in range(64)]\n"
            "        b = [[i] * 64 for i in range(64)]\n        return 0\n")
    step = trace_example(code, _one_arg("f"), 0)["steps"][-1]

    def count(v: Any) -> int:
        if isinstance(v, dict):
            return (1 if "t" in v else 0) + sum(count(x) for x in v.values())
        if isinstance(v, list):
            return sum(count(x) for x in v)
        return 0
    assert count(step) <= STEP_VALUES + 5
    # What didn't fit in a is counted, not silently dropped; b found the step full and shows "…".
    local = step["frames"][-1]["locals"]
    a = local["a"]
    assert a.get("more", 0) > 0 or any(row.get("more", 0) > 0 for row in a["items"])
    assert local["b"] == {"t": "other", "repr": "…"}


def test_generator_yields_are_not_returns() -> None:
    # Each yield fires a "return" trace event; none of them is the function returning.
    code = ("class Solution:\n    def isPalindrome(self, s):\n"
            "        t = ''.join(c.lower() for c in s if c.isalnum())\n        return t == t[::-1]\n")
    problem = dict(PALINDROME, tests=[{"args": ["ab a"], "expected": True, "example": True}])
    steps = trace_example(code, problem, 0)["steps"]
    returns = [s for s in steps if s["event"] == "return"]
    assert [s["frames"][-1]["name"] for s in returns] == ["isPalindrome"]
    assert returns[0]["returned"] == {"t": "bool", "v": True}
    # The generator's own lines still show, with its loop variable.
    assert any(s["frames"][-1]["name"] == "<genexpr>" and "c" in s["frames"][-1]["locals"] for s in steps)


def test_user_generator_function_yields_are_not_returns() -> None:
    code = ("class Solution:\n    def f(self, nums):\n        def gen():\n            for x in nums:\n"
            "                yield x * 2\n        return sum(gen())\n")
    steps = trace_example(code, _one_arg("f"), 0)["steps"]
    returns = [s for s in steps if s["event"] == "return"]
    assert len(returns) == 1 and returns[0]["returned"] == {"t": "num", "v": 12}


def test_comprehension_values_are_not_returns() -> None:
    code = "class Solution:\n    def f(self, nums):\n        return [x * 2 for x in nums]\n"
    steps = trace_example(code, _one_arg("f"), 0)["steps"]
    assert [s["frames"][-1]["name"] for s in steps if s["event"] == "return"] == ["f"]


def test_trace_survives_a_cycle_list() -> None:
    code = ("class Solution:\n    def hasCycle(self, head):\n        slow = fast = head\n"
            "        while fast and fast.next:\n            slow, fast = slow.next, fast.next.next\n"
            "            if slow is fast:\n                return True\n        return False")
    problem = {"kind": "function", "method": "hasCycle", "compare": "exact", "params": ["cycle_list"],
               "tests": [{"args": [{"values": [3, 2, 0, -4], "pos": 1}], "expected": True, "example": True}]}
    out = trace_example(code, problem, 0)
    assert "error" not in out and out["steps"][-1]["returned"] == {"t": "bool", "v": True}
    heap = out["heap"][0]
    assert len(heap) == 4 and any(n["next"] is not None for n in heap.values())


def test_trace_survives_random_lists_and_graphs() -> None:
    random_code = ("class Solution:\n    def copyRandomList(self, head):\n        old = {None: None}\n"
                   "        n = head\n        while n:\n            old[n] = Node(n.val)\n            n = n.next\n"
                   "        n = head\n        while n:\n            old[n].next, old[n].random = old[n.next], old[n.random]\n"
                   "            n = n.next\n        return old[head]")
    random_problem = {"kind": "function", "method": "copyRandomList", "compare": "exact",
                      "params": ["random_list"], "returns": "random_list",
                      "tests": [{"args": [[[1, 1], [2, 1]]], "expected": [[1, 1], [2, 1]], "example": True}]}
    out = trace_example(random_code, random_problem, 0)
    assert "error" not in out and out["steps"]
    graph_code = ("class Solution:\n    def cloneGraph(self, node):\n        seen = {}\n        def go(n):\n"
                  "            if n in seen: return seen[n]\n            seen[n] = Node(n.val)\n"
                  "            seen[n].neighbors = [go(x) for x in n.neighbors]\n            return seen[n]\n"
                  "        return go(node) if node else None")
    graph_problem = {"kind": "function", "method": "cloneGraph", "compare": "exact",
                     "params": ["graph"], "returns": "graph",
                     "tests": [{"args": [[[2], [1]]], "expected": [[2], [1]], "example": True}]}
    out = trace_example(graph_code, graph_problem, 0)
    assert "error" not in out and out["steps"]
    shown = out["steps"][0]["frames"][0]["locals"]["node"]
    assert shown == {"t": "other", "repr": "Node(1)"}


def test_trace_draws_each_list_in_a_list_of_linked_lists() -> None:
    code = ("class Solution:\n    def mergeKLists(self, lists):\n        vals = []\n        for head in lists:\n"
            "            while head:\n                vals.append(head.val)\n                head = head.next\n"
            "        return None")
    problem = {"kind": "function", "method": "mergeKLists", "compare": "exact", "params": ["linked_lists"],
               "returns": "linked_list",
               "tests": [{"args": [[[1, 4], [], [2]]], "expected": [1, 2, 4], "example": True}]}
    out = trace_example(code, problem, 0)
    assert "error" not in out
    shown = out["steps"][0]["frames"][0]["locals"]["lists"]
    assert shown["t"] == "list" and [i["t"] for i in shown["items"]] == ["node", "none", "node"]
