"""Linked-list and tree node classes, and converters to and from plain lists.

Tests are written with plain lists (as LeetCode shows them); these turn them into
the node objects a solution receives, and turn returned nodes back into lists.
Standard library only: this file also runs inside the browser (Pyodide).
"""
from collections import deque
from typing import Any, Optional

MAX_NODES = 100_000  # stops a looped list from hanging the judge


class ListNode:
    def __init__(self, val: Any = 0, next: "Optional[ListNode]" = None) -> None:
        self.val = val
        self.next = next

    def __repr__(self) -> str:
        return f"ListNode({self.val})"


class TreeNode:
    def __init__(self, val: Any = 0, left: "Optional[TreeNode]" = None,
                 right: "Optional[TreeNode]" = None) -> None:
        self.val = val
        self.left = left
        self.right = right

    def __repr__(self) -> str:
        return f"TreeNode({self.val})"


def list_to_linked(values: list[Any]) -> Optional[ListNode]:
    head: Optional[ListNode] = None
    for value in reversed(values):
        head = ListNode(value, head)
    return head


def linked_to_list(node: Optional[ListNode]) -> list[Any]:
    out: list[Any] = []
    while node is not None:
        if not isinstance(node, ListNode):
            raise TypeError(f"expected a ListNode, got {type(node).__name__}")
        if len(out) >= MAX_NODES:
            raise ValueError("returned list never ends (it has a cycle)")
        out.append(node.val)
        node = node.next
    return out


def list_to_tree(values: list[Any]) -> Optional[TreeNode]:
    """Build a tree from LeetCode's level-order list, where None marks a missing child."""
    if not values or values[0] is None:
        return None
    root = TreeNode(values[0])
    waiting = deque([root])
    i = 1
    while waiting and i < len(values):
        parent = waiting.popleft()
        for side in ("left", "right"):
            if i < len(values) and values[i] is not None:
                child = TreeNode(values[i])
                setattr(parent, side, child)
                waiting.append(child)
            i += 1
    return root


def tree_to_list(root: Optional[TreeNode]) -> list[Any]:
    """The reverse of list_to_tree, with trailing None values trimmed."""
    out: list[Any] = []
    waiting: deque[Optional[TreeNode]] = deque([root] if root is not None else [])
    while waiting:
        node = waiting.popleft()
        if node is None:
            out.append(None)
            continue
        if not isinstance(node, TreeNode):
            raise TypeError(f"expected a TreeNode, got {type(node).__name__}")
        if len(out) >= MAX_NODES:
            raise ValueError("returned tree is too large or loops back on itself")
        out.append(node.val)
        waiting.append(node.left)
        waiting.append(node.right)
    while out and out[-1] is None:
        out.pop()
    return out
