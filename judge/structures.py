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


def lists_to_linked_lists(lists: list[list[Any]]) -> list[Optional[ListNode]]:
    """Merge k Sorted Lists input: each inner list becomes a linked list ([] becomes None)."""
    return [list_to_linked(values) for values in lists]


def linked_lists_to_lists(heads: list[Any]) -> list[list[Any]]:
    """The reverse of lists_to_linked_lists."""
    if not isinstance(heads, list):
        raise TypeError(f"expected a list of ListNodes, got {type(heads).__name__}")
    return [linked_to_list(head) for head in heads]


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


def cycle_list_to_nodes(value: dict[str, Any]) -> Optional[ListNode]:
    """Linked List Cycle input: {"values": [...], "pos": i}. The tail links back to node `pos` (-1 = no cycle)."""
    nodes = [ListNode(v) for v in value["values"]]
    for a, b in zip(nodes, nodes[1:]):
        a.next = b
    pos = value.get("pos", -1)
    if nodes and pos is not None and 0 <= pos < len(nodes):
        nodes[-1].next = nodes[pos]
    return nodes[0] if nodes else None


class RandomNode:
    """The node of Copy List with Random Pointer. User code sees it as `Node`."""

    def __init__(self, x: Any = 0, next: "Optional[RandomNode]" = None,
                 random: "Optional[RandomNode]" = None) -> None:
        self.val = x
        self.next = next
        self.random = random

    def __repr__(self) -> str:
        return f"Node({self.val})"


def random_list_to_nodes(pairs: list[list[Any]]) -> Optional[RandomNode]:
    """[[val, index of random node or None], ...] -> the head of a list of RandomNodes."""
    nodes = [RandomNode(val) for val, _ in pairs]
    for a, b in zip(nodes, nodes[1:]):
        a.next = b
    for node, (_, target) in zip(nodes, pairs):
        node.random = None if target is None else nodes[target]
    return nodes[0] if nodes else None


def _list_nodes(head: Any) -> list[Any]:
    """Every node along the `next` links, stopping with an error if the list never ends."""
    nodes: list[Any] = []
    while head is not None:
        if len(nodes) >= MAX_NODES:
            raise ValueError("returned list never ends (it has a cycle)")
        nodes.append(head)
        head = getattr(head, "next", None)
    return nodes


def nodes_to_random_list(head: Any) -> list[list[Any]]:
    """The reverse of random_list_to_nodes. Works on any node with val/next/random."""
    nodes = _list_nodes(head)
    index = {id(n): i for i, n in enumerate(nodes)}
    out: list[list[Any]] = []
    for node in nodes:
        if not hasattr(node, "val") or not hasattr(node, "random"):
            raise TypeError(f"expected a Node with val, next and random, got {type(node).__name__}")
        target = node.random
        if target is not None and id(target) not in index:
            raise ValueError(f"the random pointer of node {node.val!r} points outside the returned list")
        out.append([node.val, None if target is None else index[id(target)]])
    return out


class GraphNode:
    """The node of Clone Graph. User code sees it as `Node`."""

    def __init__(self, val: Any = 0, neighbors: "Optional[list[GraphNode]]" = None) -> None:
        self.val = val
        self.neighbors = neighbors if neighbors is not None else []

    def __repr__(self) -> str:
        return f"Node({self.val})"


def adjacency_to_graph(adjacency: list[list[int]]) -> Optional[GraphNode]:
    """Clone Graph input: entry i lists the neighbours of node i+1 (1-indexed). Gives node 1, or None for []."""
    nodes = [GraphNode(i + 1) for i in range(len(adjacency))]
    for node, neighbours in zip(nodes, adjacency):
        node.neighbors = [nodes[n - 1] for n in neighbours]
    return nodes[0] if nodes else None


def graph_nodes(start: Any) -> list[Any]:
    """Every node reachable from `start` through `neighbors`, breadth first."""
    if start is None:
        return []
    seen = {id(start)}
    order = [start]
    waiting = deque([start])
    while waiting:
        node = waiting.popleft()
        neighbours = getattr(node, "neighbors", None)
        if not isinstance(neighbours, list):
            raise TypeError(f"expected a Node with val and neighbors, got {type(node).__name__}")
        for n in neighbours:
            if n is not None and id(n) not in seen:
                if len(order) >= MAX_NODES:
                    raise ValueError("returned graph is too large")
                seen.add(id(n))
                order.append(n)
                waiting.append(n)
    return order


def graph_to_adjacency(start: Any) -> list[list[Any]]:
    """The reverse of adjacency_to_graph. Node values must be 1..n with no repeats."""
    nodes = graph_nodes(start)
    by_val: dict[Any, Any] = {}
    for node in nodes:
        if node.val in by_val:
            raise ValueError(f"two different nodes have the value {node.val!r}")
        by_val[node.val] = node
    if set(by_val) != set(range(1, len(nodes) + 1)):
        raise ValueError(f"node values should be 1 to {len(nodes)}, got {sorted(by_val, key=repr)}")
    return [[n.val for n in by_val[v].neighbors] for v in range(1, len(nodes) + 1)]


def tree_nodes(root: Any) -> list[Any]:
    """Every node of a tree (stops at MAX_NODES, so a looped tree can't hang)."""
    out: list[Any] = []
    waiting = deque([root] if root is not None else [])
    while waiting and len(out) < MAX_NODES:
        node = waiting.popleft()
        out.append(node)
        for child in (getattr(node, "left", None), getattr(node, "right", None)):
            if child is not None:
                waiting.append(child)
    return out


def find_tree_node(root: Optional[TreeNode], value: Any) -> Optional[TreeNode]:
    """The node holding `value` (values are unique in the problems that use this). None for None."""
    if value is None:
        return None
    for node in tree_nodes(root):
        if node.val == value:
            return node
    raise ValueError(f"test data error: no node with value {value!r} in the tree")


def node_value(node: Any) -> Any:
    """A returned tree node, shown as its value (LeetCode does the same)."""
    if node is None:
        return None
    if not hasattr(node, "val"):
        raise TypeError(f"expected a TreeNode, got {type(node).__name__}")
    return node.val


def all_nodes(kind: str, value: Any) -> list[Any]:
    """Every node object in a converted value of the given kind (used for the deep-copy check)."""
    if kind == "random_list":
        return _list_nodes(value)
    if kind == "graph":
        return graph_nodes(value)
    if kind == "tree":
        return tree_nodes(value)
    if kind in ("linked_list", "cycle_list"):
        nodes: list[Any] = []
        seen: set[int] = set()
        while value is not None and id(value) not in seen and len(nodes) < MAX_NODES:
            seen.add(id(value))
            nodes.append(value)
            value = getattr(value, "next", None)
        return nodes
    return []
