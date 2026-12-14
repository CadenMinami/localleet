"""Judge support for the problem shapes that aren't a plain function call."""
from judge.harness import run_tests
from judge.structures import linked_to_list, list_to_linked, list_to_tree, tree_to_list

MIN_STACK_SOLUTION = """
class MinStack:
    def __init__(self):
        self.items = []
    def push(self, val):
        low = min(val, self.items[-1][1]) if self.items else val
        self.items.append((val, low))
    def pop(self):
        self.items.pop()
    def top(self):
        return self.items[-1][0]
    def getMin(self):
        return self.items[-1][1]
"""

REVERSE_LIST_SOLUTION = """
class Solution:
    def reverseList(self, head):
        prev = None
        while head:
            head.next, prev, head = prev, head, head.next
        return prev
"""

MIN_STACK = {"kind": "design", "class_name": "MinStack", "compare": "exact", "tests": [{
    "ops": ["MinStack", "push", "push", "getMin", "pop", "getMin"],
    "args": [[], [2], [1], [], [], []], "expected": [None, None, None, 1, None, 2], "example": True}]}


def test_design_problem_runs_op_sequence() -> None:
    assert run_tests(MIN_STACK_SOLUTION, MIN_STACK, "all")[0]["passed"]


def test_design_problem_wrong_output_and_missing_method_are_reported() -> None:
    broken = MIN_STACK_SOLUTION.replace("return self.items[-1][1]", "return 0")
    r = run_tests(broken, MIN_STACK, "all")[0]
    assert r["passed"] is False and r["error"] is None and "getMin" in r["input"]
    no_get_min = MIN_STACK_SOLUTION.replace("def getMin", "def get_min")
    assert "getMin" in run_tests(no_get_min, MIN_STACK, "all")[0]["error"]
    assert "MinStack" in run_tests("class Other: pass", MIN_STACK, "all")[0]["error"]


def test_design_float_compare_applies_to_each_output() -> None:
    problem = {"kind": "design", "class_name": "Avg", "compare": "float", "tests": [{
        "ops": ["Avg", "add", "mean"], "args": [[], [1], []], "expected": [None, None, 1.0000001],
        "example": True}]}
    code = "class Avg:\n    def __init__(self): self.v=[]\n    def add(self, x): self.v.append(x)\n    def mean(self): return sum(self.v)/len(self.v)"
    assert run_tests(code, problem, "all")[0]["passed"]


def test_in_place_compares_the_mutated_argument() -> None:
    problem = {"kind": "function", "method": "reverseString", "compare": "exact", "in_place": 0,
               "tests": [{"args": [["a", "b"]], "expected": ["b", "a"], "example": True}]}
    assert run_tests("class Solution:\n    def reverseString(self, s): s.reverse()", problem, "all")[0]["passed"]
    assert not run_tests("class Solution:\n    def reverseString(self, s): return s[::-1]", problem, "all")[0]["passed"]


def test_linked_list_params_and_return_are_converted() -> None:
    problem = {"kind": "function", "method": "reverseList", "compare": "exact",
               "params": ["linked_list"], "returns": "linked_list",
               "tests": [{"args": [[1, 2, 3]], "expected": [3, 2, 1], "example": True},
                         {"args": [[]], "expected": [], "example": False}]}
    rs = run_tests(REVERSE_LIST_SOLUTION, problem, "all")
    assert [r["passed"] for r in rs] == [True, True] and rs[0]["actual"] == "[3, 2, 1]"


def test_returning_the_wrong_type_for_a_list_problem_is_an_error_not_a_crash() -> None:
    problem = {"kind": "function", "method": "f", "compare": "exact",
               "params": ["linked_list"], "returns": "linked_list",
               "tests": [{"args": [[1]], "expected": [1], "example": True}]}
    r = run_tests("class Solution:\n    def f(self, head): return 5", problem, "all")[0]
    assert r["passed"] is False and r["error"] is not None


def test_tree_params_and_return() -> None:
    problem = {"kind": "function", "method": "invertTree", "compare": "exact",
               "params": ["tree"], "returns": "tree",
               "tests": [{"args": [[2, 1, 3]], "expected": [2, 3, 1], "example": True}]}
    code = ("class Solution:\n    def invertTree(self, root):\n        if root:\n"
            "            root.left, root.right = self.invertTree(root.right), self.invertTree(root.left)\n        return root")
    assert run_tests(code, problem, "all")[0]["passed"]


def test_tree_round_trip() -> None:
    assert tree_to_list(list_to_tree([1, None, 2, 3])) == [1, None, 2, 3]
    assert tree_to_list(list_to_tree([3, 9, 20, None, None, 15, 7])) == [3, 9, 20, None, None, 15, 7]
    assert tree_to_list(list_to_tree([])) == [] and list_to_tree([]) is None


def test_linked_round_trip() -> None:
    assert linked_to_list(list_to_linked([1, 2, 3])) == [1, 2, 3] and list_to_linked([]) is None


ROUNDTRIP = {"kind": "function", "method": "encode", "roundtrip": "decode", "compare": "exact",
             "tests": [{"args": [["a#", "", "b"]], "expected": ["a#", "", "b"], "example": True}]}
CODEC = ("import json\nclass Solution:\n    def encode(self, strs): return json.dumps(strs)\n"
         "    def decode(self, s): return json.loads(s)")


def test_roundtrip_decodes_what_encode_returned() -> None:
    assert run_tests(CODEC, ROUNDTRIP, "all")[0]["passed"]


def test_roundtrip_encode_must_return_a_string_and_decode_uses_a_fresh_object() -> None:
    returns_list = "class Solution:\n    def encode(self, strs): return strs\n    def decode(self, s): return s"
    assert "string" in run_tests(returns_list, ROUNDTRIP, "all")[0]["error"]
    remembers = ("class Solution:\n    def encode(self, strs):\n        self.saved = strs; return ''\n"
                 "    def decode(self, s): return self.saved")
    assert not run_tests(remembers, ROUNDTRIP, "all")[0]["passed"]


def test_optional_fields_set_to_none_mean_defaults() -> None:
    problem = {"kind": "function", "method": "f", "compare": "exact", "params": None, "returns": None,
               "in_place": None, "roundtrip": None,
               "tests": [{"args": [1], "expected": 1, "example": True}]}
    assert run_tests("class Solution:\n    def f(self, x): return x", problem, "all")[0]["passed"]
