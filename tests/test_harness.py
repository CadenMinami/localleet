"""The judge runs user code against a problem's tests and reports each result without ever raising."""
from judge.harness import run_tests

TWO_SUM = {"kind": "function", "method": "twoSum", "compare": "exact",
           "tests": [{"args": [[2, 7, 11, 15], 9], "expected": [0, 1], "example": True},
                     {"args": [[3, 3], 6], "expected": [0, 1], "example": False}]}
GOOD = (
    "class Solution:\n"
    "    def twoSum(self, nums, target):\n"
    "        seen = {}\n"
    "        for i, n in enumerate(nums):\n"
    "            if target - n in seen: return [seen[target - n], i]\n"
    "            seen[n] = i\n"
)


def test_good_solution_passes_all() -> None:
    assert [r["passed"] for r in run_tests(GOOD, TWO_SUM, "all")] == [True, True]


def test_examples_only_runs_example_tests() -> None:
    assert len(run_tests(GOOD, TWO_SUM, "examples")) == 1


def test_wrong_answer_reports_actual() -> None:
    r = run_tests("class Solution:\n    def twoSum(self, nums, target): return []", TWO_SUM, "all")[0]
    assert r["passed"] is False and r["actual"] == "[]" and r["error"] is None


def test_syntax_error_is_reported_per_test_not_raised() -> None:
    rs = run_tests("class Solution:\n  def twoSum(self", TWO_SUM, "all")
    assert len(rs) == 2 and all("SyntaxError" in r["error"] for r in rs)


def test_missing_class_and_missing_method_and_exception() -> None:
    assert "Solution" in run_tests("x = 1", TWO_SUM, "all")[0]["error"]
    assert "twoSum" in run_tests("class Solution: pass", TWO_SUM, "all")[0]["error"]
    raising = "class Solution:\n    def twoSum(self, a, b): return 1/0"
    assert "ZeroDivisionError" in run_tests(raising, TWO_SUM, "all")[0]["error"]


def test_print_is_captured_and_args_not_shared_between_tests() -> None:
    code = "class Solution:\n    def twoSum(self, nums, target):\n        print('hi'); nums.clear(); return [0, 1]"
    rs = run_tests(code, TWO_SUM, "all")
    assert rs[0]["stdout"] == "hi\n" and rs[1]["input"].startswith("[3, 3]")


def test_input_shows_original_args_even_if_user_mutates_them() -> None:
    code = "class Solution:\n    def twoSum(self, nums, target):\n        nums.clear(); return [0, 1]"
    assert run_tests(code, TWO_SUM, "all")[0]["input"] == "[2, 7, 11, 15], 9"


def test_huge_print_output_is_capped() -> None:
    code = "class Solution:\n    def twoSum(self, nums, target):\n        print('x' * 50000); return [0, 1]"
    assert len(run_tests(code, TWO_SUM, "examples")[0]["stdout"]) <= 10_100


def test_leetcode_style_type_annotations_work() -> None:
    code = ("class Solution:\n    def twoSum(self, nums: List[int], target: int) -> Optional[List[int]]:\n"
            "        return [0, 1]")
    assert run_tests(code, TWO_SUM, "examples")[0]["error"] is None


def test_recursion_limit_set_by_one_run_does_not_carry_into_the_next() -> None:
    import sys
    default = sys.getrecursionlimit()
    raiser = ("import sys\nsys.setrecursionlimit(50)\n"
              "class Solution:\n    def twoSum(self, nums, target):\n        return [0, 1]\n")
    run_tests(raiser, TWO_SUM, "examples")
    assert sys.getrecursionlimit() == default


def test_leetcode_preimported_names_work_without_an_import() -> None:
    # LeetCode imports the everyday modules for you, so people leave the imports out.
    code = (
        "class Solution:\n"
        "    def twoSum(self, nums, target):\n"
        "        seen = defaultdict(int)\n"
        "        best = inf\n"
        "        heap = [3, 1]; heapify(heap); heapq.heappush(heap, 0)\n"
        "        q = deque([1]); c = Counter(nums)\n"
        "        bisect_left([1, 2], 2); math.gcd(4, 6); collections.OrderedDict()\n"
        "        @cache\n"
        "        def f(i): return i\n"
        "        accumulate(nums); f(1); assert pow(2, 3, 5) == 3\n"
        "        for i, n in enumerate(nums):\n"
        "            if target - n in seen: return [seen[target - n], i]\n"
        "            seen[n] = i\n"
    )
    assert [r["error"] for r in run_tests(code, TWO_SUM, "all")] == [None, None]
    assert all(r["passed"] for r in run_tests(code, TWO_SUM, "all"))
