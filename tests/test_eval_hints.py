"""The leak check used when choosing a hint model."""
from tools.eval_hints import leaks_code, run_note_leaks_code


def test_flags_fenced_python_and_bare_function_definitions() -> None:
    assert leaks_code("Try this:\n```python\nclass Solution:\n    def twoSum(self):\n        pass\n```")
    assert leaks_code("```\ndef helper(x):\n    return x\n```")
    assert leaks_code("Here you go:\n    def twoSum(self, nums, target):\n        seen = {}")


def test_allows_prose_inline_names_and_pseudocode() -> None:
    assert not leaks_code("Your `twoSum` loop checks every pair, which is O(n^2). Think about a dictionary.")
    assert not leaks_code("1. Make an empty map\n2. For each number, check whether target minus it is in the map\n3. Otherwise store it")
    assert not leaks_code("```\nfor each number n:\n    if target - n seen: answer\n```")


def test_run_note_check_is_stricter_than_the_hint_check() -> None:
    assert run_note_leaks_code("Use a set.\n```\nfor each number n:\n    check it\n```")
    assert run_note_leaks_code("Try:\n    return best")
    assert not run_note_leaks_code("You used a for loop that stops one step early.\nTAG: off-by-one")
