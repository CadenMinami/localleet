"""The problem-file schema accepts the newer value kinds and rejects misuses of them."""
from typing import Any

import pytest
from pydantic import ValidationError

from tools.schema import Problem

BASE: dict[str, Any] = {"slug": "x", "statement": "s", "constraints": [], "starter": "", "solution": "",
                        "kind": "function", "method": "f",
                        "tests": [{"args": [1], "expected": 1, "example": True}]}


def test_new_kinds_and_modes_are_accepted() -> None:
    Problem.model_validate({**BASE, "params": ["tree", "node", "node"], "returns": "node"})
    Problem.model_validate({**BASE, "params": ["cycle_list"]})
    Problem.model_validate({**BASE, "params": ["graph"], "returns": "graph"})
    Problem.model_validate({**BASE, "params": ["random_list"], "returns": "random_list"})
    Problem.model_validate({**BASE, "compare": "topo_order"})
    Problem.model_validate({**BASE, "compare": "alien_order"})


def test_function_problems_may_name_their_class() -> None:
    p = Problem.model_validate({**BASE, "class_name": "Codec", "method": "serialize", "roundtrip": "deserialize",
                                "params": ["tree"], "returns": "tree"})
    assert p.class_name == "Codec"


@pytest.mark.parametrize("bad", [
    {"returns": "cycle_list"},
    {"params": ["node", "tree"]},
    {"params": ["plain", "node"]},
])
def test_misused_kinds_are_rejected(bad: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        Problem.model_validate({**BASE, **bad})


def test_linked_lists_kind_is_accepted() -> None:
    Problem.model_validate({**BASE, "params": ["linked_lists"], "returns": "linked_list"})
