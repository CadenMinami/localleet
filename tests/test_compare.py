"""Output comparison modes used by problems whose answers can come back in any order."""
from judge.compare import outputs_match, outputs_match_with_args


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


def test_topo_order_accepts_any_valid_order() -> None:
    args = [4, [[1, 0], [2, 0], [3, 1], [3, 2]]]
    assert outputs_match_with_args([0, 2, 1, 3], [0, 1, 2, 3], "topo_order", args)
    assert not outputs_match_with_args([0, 3, 1, 2], [0, 1, 2, 3], "topo_order", args)
    assert not outputs_match_with_args([0, 1, 2], [0, 1, 2, 3], "topo_order", args)
    assert not outputs_match_with_args([0, 1, 1, 3], [0, 1, 2, 3], "topo_order", args)
    assert not outputs_match_with_args([], [0, 1, 2, 3], "topo_order", args)
    assert not outputs_match_with_args(None, [0, 1, 2, 3], "topo_order", args)


def test_topo_order_impossible_means_empty() -> None:
    args = [2, [[1, 0], [0, 1]]]
    assert outputs_match_with_args([], [], "topo_order", args)
    assert not outputs_match_with_args([0, 1], [], "topo_order", args)


def test_alien_order_accepts_any_consistent_order() -> None:
    args = [["wrt", "wrf", "er", "ett", "rftt"]]
    assert outputs_match_with_args("wertf", "wertf", "alien_order", args)
    assert not outputs_match_with_args("wertff", "wertf", "alien_order", args)
    assert not outputs_match_with_args("ewrtf", "wertf", "alien_order", args)
    assert not outputs_match_with_args("wert", "wertf", "alien_order", args)
    # Letters with no ordering between them can go anywhere.
    assert outputs_match_with_args("zx", "xz", "alien_order", [["x", "z"]]) is False
    assert outputs_match_with_args("bac", "abc", "alien_order", [["ab", "c"]])
    assert not outputs_match_with_args(None, "abc", "alien_order", [["ab", "c"]])


def test_alien_order_impossible_means_empty() -> None:
    assert outputs_match_with_args("", "", "alien_order", [["abc", "ab"]])
    assert not outputs_match_with_args("abc", "", "alien_order", [["abc", "ab"]])


def test_plain_modes_still_work_through_the_arg_aware_path() -> None:
    assert outputs_match_with_args([2, 1], [1, 2], "unordered", [])


def test_arg_aware_modes_need_the_args() -> None:
    import pytest
    with pytest.raises(ValueError):
        outputs_match([0], [0], "topo_order")


def test_topo_order_with_eleven_or_more_courses() -> None:
    # Sorting by text would put 10 before 2; the check must be numeric.
    args = [12, [[i + 1, i] for i in range(11)]]
    assert outputs_match_with_args(list(range(12)), list(range(12)), "topo_order", args)
    assert outputs_match_with_args(list(range(11)), list(range(11)), "topo_order", [11, []])


def test_topo_order_rejects_bools_and_floats() -> None:
    assert not outputs_match_with_args([0.0, 1], [0, 1], "topo_order", [2, []])
    assert not outputs_match_with_args([True, 0], [0, 1], "topo_order", [2, []])
    assert not outputs_match_with_args([1, False], [0, 1], "topo_order", [2, []])


def test_alien_order_word_before_its_own_prefix_is_impossible() -> None:
    # Even if a test were authored with a non-empty expected, only "" can be right.
    assert not outputs_match_with_args("abc", "abc", "alien_order", [["abc", "ab"]])
    assert not outputs_match_with_args("cab", "cab", "alien_order", [["x", "abc", "ab"]])
