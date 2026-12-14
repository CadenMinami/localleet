"""Output comparison modes used by problems whose answers can come back in any order."""
from judge.compare import outputs_match


def test_exact_and_unordered() -> None:
    assert outputs_match([1, 2], [2, 1], "unordered") and not outputs_match([1, 2], [2, 1], "exact")


def test_unordered_nested_ignores_inner_and_outer_order() -> None:
    assert outputs_match([["b", "a"], ["c"]], [["c"], ["a", "b"]], "unordered_nested")
    assert not outputs_match([["a"], ["c"]], [["c"], ["a", "b"]], "unordered_nested")


def test_float_tolerance() -> None:
    assert outputs_match(0.3000001, 0.3, "float") and not outputs_match(0.31, 0.3, "float")


def test_unordered_keeps_duplicates_and_handles_unhashable() -> None:
    assert not outputs_match([1, 1, 2], [1, 2, 2], "unordered")
    assert outputs_match([[1, 2], [3]], [[3], [1, 2]], "unordered")


def test_unordered_rejects_non_lists_without_raising() -> None:
    assert not outputs_match(None, [1], "unordered") and not outputs_match(5, [[1]], "unordered_nested")
