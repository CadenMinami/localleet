"""Judge support for the problem shapes that aren't a plain function call."""
from judge import harness
from judge.harness import run_tests
from judge.structures import (
    GraphNode,
    RandomNode,
    adjacency_to_graph,
    cycle_list_to_nodes,
    graph_to_adjacency,
    linked_lists_to_lists,
    linked_to_list,
    list_to_linked,
    list_to_tree,
    lists_to_linked_lists,
    nodes_to_random_list,
    random_list_to_nodes,
    tree_to_list,
)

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


# --- Linked lists with a cycle (Linked List Cycle) ---

HAS_CYCLE = {"kind": "function", "method": "hasCycle", "compare": "exact", "params": ["cycle_list"],
             "tests": [{"args": [{"values": [3, 2, 0, -4], "pos": 1}], "expected": True, "example": True},
                       {"args": [{"values": [1, 2], "pos": -1}], "expected": False, "example": True},
                       {"args": [{"values": [], "pos": -1}], "expected": False, "example": False},
                       {"args": [{"values": [1], "pos": 0}], "expected": True, "example": False}]}
FLOYD = ("class Solution:\n    def hasCycle(self, head):\n        slow = fast = head\n"
         "        while fast and fast.next:\n            slow, fast = slow.next, fast.next.next\n"
         "            if slow is fast:\n                return True\n        return False")


def test_cycle_list_tail_points_at_pos() -> None:
    assert all(r["passed"] for r in run_tests(FLOYD, HAS_CYCLE, "all"))


def test_cycle_list_builder_links_the_tail_back() -> None:
    head = cycle_list_to_nodes({"values": [3, 2, 0, -4], "pos": 1})
    assert head is not None and head.next is not None
    tail = head.next.next.next
    assert tail is not None and tail.val == -4 and tail.next is head.next
    assert cycle_list_to_nodes({"values": [], "pos": -1}) is None


def test_cycle_list_input_is_shown_with_its_pos() -> None:
    r = run_tests(FLOYD, HAS_CYCLE, "all")[0]
    assert r["input"] == "[3, 2, 0, -4], pos = 1"


# --- Lists with random pointers (Copy List with Random Pointer) ---

RANDOM_COPY = """
class Solution:
    def copyRandomList(self, head):
        copies = {None: None}
        node = head
        while node:
            copies[node] = Node(node.val)
            node = node.next
        node = head
        while node:
            copies[node].next = copies[node.next]
            copies[node].random = copies[node.random]
            node = node.next
        return copies[head]
"""
RANDOM_PROBLEM = {"kind": "function", "method": "copyRandomList", "compare": "exact",
                  "params": ["random_list"], "returns": "random_list",
                  "tests": [{"args": [[[7, None], [13, 0], [11, 4], [10, 2], [1, 0]]],
                             "expected": [[7, None], [13, 0], [11, 4], [10, 2], [1, 0]], "example": True},
                            {"args": [[]], "expected": [], "example": False}]}


def test_random_list_round_trip() -> None:
    value = [[7, None], [13, 0], [11, 4], [10, 2], [1, 0]]
    assert nodes_to_random_list(random_list_to_nodes(value)) == value
    assert random_list_to_nodes([]) is None and nodes_to_random_list(None) == []


def test_random_list_deep_copy_passes() -> None:
    assert all(r["passed"] for r in run_tests(RANDOM_COPY, RANDOM_PROBLEM, "all"))


def test_random_list_returning_input_nodes_fails_clearly() -> None:
    same = "class Solution:\n    def copyRandomList(self, head): return head"
    r = run_tests(same, RANDOM_PROBLEM, "all")[0]
    assert not r["passed"] and "copy" in (r["error"] or "")


def test_random_list_cannot_dodge_the_copy_check_by_cutting_the_input_off() -> None:
    # Only the head is new; the rest of the input list hangs off it, and the
    # input head is cut loose so a walk from it no longer reaches those nodes.
    dodge = """
class Solution:
    def copyRandomList(self, head):
        if not head:
            return None
        new = Node(head.val, head.next, None)
        n = head.next
        while n:
            if n.random is head:
                n.random = new
            n = n.next
        head.next = None
        return new
"""
    r = run_tests(dodge, RANDOM_PROBLEM, "all")[0]
    assert not r["passed"] and "copy" in (r["error"] or "")


def test_random_list_works_with_a_node_class_the_user_wrote() -> None:
    own = "class Node:\n    def __init__(self, x, next=None, random=None):\n        self.val, self.next, self.random = x, next, random\n" + RANDOM_COPY
    assert all(r["passed"] for r in run_tests(own, RANDOM_PROBLEM, "all"))


# --- Graphs (Clone Graph) ---

CLONE = """
class Solution:
    def cloneGraph(self, node):
        copies = {}
        def clone(n):
            if n in copies:
                return copies[n]
            copies[n] = Node(n.val)
            copies[n].neighbors = [clone(x) for x in n.neighbors]
            return copies[n]
        return clone(node) if node else None
"""
GRAPH_PROBLEM = {"kind": "function", "method": "cloneGraph", "compare": "exact",
                 "params": ["graph"], "returns": "graph",
                 "tests": [{"args": [[[2, 4], [1, 3], [2, 4], [1, 3]]], "expected": [[2, 4], [1, 3], [2, 4], [1, 3]],
                            "example": True},
                           {"args": [[[]]], "expected": [[]], "example": False},
                           {"args": [[]], "expected": [], "example": False}]}


def test_graph_round_trip() -> None:
    adj = [[2, 4], [1, 3], [2, 4], [1, 3]]
    assert graph_to_adjacency(adjacency_to_graph(adj)) == adj
    assert adjacency_to_graph([]) is None and graph_to_adjacency(None) == []
    assert graph_to_adjacency(adjacency_to_graph([[]])) == [[]]


def test_graph_clone_passes_and_reusing_nodes_fails() -> None:
    assert all(r["passed"] for r in run_tests(CLONE, GRAPH_PROBLEM, "all"))
    same = "class Solution:\n    def cloneGraph(self, node): return node"
    r = run_tests(same, GRAPH_PROBLEM, "all")[0]
    assert not r["passed"] and "copy" in (r["error"] or "")


def test_graph_cannot_dodge_the_copy_check_by_emptying_the_input_node() -> None:
    # Only node 1 is new; the rest is the input graph, and the input node 1 is emptied.
    dodge = """
class Solution:
    def cloneGraph(self, node):
        if not node:
            return None
        new = Node(node.val, list(node.neighbors))
        for nb in node.neighbors:
            nb.neighbors = [new if x is node else x for x in nb.neighbors]
        node.neighbors = []
        return new
"""
    r = run_tests(dodge, GRAPH_PROBLEM, "all")[0]
    assert not r["passed"] and "copy" in (r["error"] or "")


def test_node_name_depends_on_the_problem_kinds() -> None:
    graph_names = harness.prelude_for(GRAPH_PROBLEM)
    random_names = harness.prelude_for(RANDOM_PROBLEM)
    assert graph_names["Node"] is GraphNode and random_names["Node"] is RandomNode
    assert "Node" not in harness.prelude_for({"kind": "function", "method": "f"})


# --- A node inside the first tree (LCA of a BST) ---

LCA = """
class Solution:
    def lowestCommonAncestor(self, root, p, q):
        while root:
            if p.val < root.val and q.val < root.val:
                root = root.left
            elif p.val > root.val and q.val > root.val:
                root = root.right
            else:
                return root
"""
LCA_PROBLEM = {"kind": "function", "method": "lowestCommonAncestor", "compare": "exact",
               "params": ["tree", "node", "node"], "returns": "node",
               "tests": [{"args": [[6, 2, 8, 0, 4, 7, 9, None, None, 3, 5], 2, 8], "expected": 6, "example": True},
                         {"args": [[6, 2, 8, 0, 4, 7, 9, None, None, 3, 5], 2, 4], "expected": 2, "example": True}]}


def test_node_args_are_nodes_from_the_first_tree() -> None:
    assert all(r["passed"] for r in run_tests(LCA, LCA_PROBLEM, "all"))
    identity = ("class Solution:\n    def lowestCommonAncestor(self, root, p, q):\n"
                "        return p if root.left is p or root.right is p else root")
    assert [r["passed"] for r in run_tests(identity, LCA_PROBLEM, "all")] == [False, True]


# --- in_place on linked lists and grids ---

def test_in_place_linked_list() -> None:
    problem = {"kind": "function", "method": "reorderList", "compare": "exact", "in_place": 0,
               "params": ["linked_list"],
               "tests": [{"args": [[1, 2, 3, 4]], "expected": [1, 4, 2, 3], "example": True}]}
    code = ("class Solution:\n    def reorderList(self, head):\n        nodes = []\n        while head:\n"
            "            nodes.append(head); head = head.next\n        order = []\n        i, j = 0, len(nodes) - 1\n"
            "        while i <= j:\n            order.append(nodes[i])\n            if i != j: order.append(nodes[j])\n"
            "            i += 1; j -= 1\n        for a, b in zip(order, order[1:]): a.next = b\n        order[-1].next = None")
    assert run_tests(code, problem, "all")[0]["passed"]


def test_in_place_grid() -> None:
    problem = {"kind": "function", "method": "rotate", "compare": "exact", "in_place": 0,
               "tests": [{"args": [[[1, 2], [3, 4]]], "expected": [[3, 1], [4, 2]], "example": True}]}
    code = "class Solution:\n    def rotate(self, m):\n        m[:] = [list(r) for r in zip(*m[::-1])]"
    assert run_tests(code, problem, "all")[0]["passed"]
    wrong = "class Solution:\n    def rotate(self, m):\n        return [list(r) for r in zip(*m[::-1])]"
    assert not run_tests(wrong, problem, "all")[0]["passed"]


# --- Codec classes (Serialize and Deserialize Binary Tree) ---

TREE_CODEC = {"kind": "function", "class_name": "Codec", "method": "serialize", "roundtrip": "deserialize",
              "params": ["tree"], "returns": "tree", "compare": "exact",
              "tests": [{"args": [[1, 2, 3, None, None, 4, 5]], "expected": [1, 2, 3, None, None, 4, 5], "example": True},
                        {"args": [[]], "expected": [], "example": False}]}
TREE_CODEC_CODE = """
class Codec:
    def serialize(self, root):
        out = []
        def walk(n):
            if not n:
                out.append("#"); return
            out.append(str(n.val)); walk(n.left); walk(n.right)
        walk(root)
        return ",".join(out)

    def deserialize(self, data):
        parts = iter(data.split(","))
        def build():
            v = next(parts)
            if v == "#":
                return None
            n = TreeNode(int(v)); n.left = build(); n.right = build()
            return n
        return build()
"""


def test_codec_class_and_roundtrip_returns_kind() -> None:
    assert all(r["passed"] for r in run_tests(TREE_CODEC_CODE, TREE_CODEC, "all"))
    assert "Codec" in (run_tests(CODEC, TREE_CODEC, "all")[0]["error"] or "")


def test_codec_cannot_hand_back_the_original_tree() -> None:
    cheat = ("saved = []\nclass Codec:\n    def serialize(self, root):\n        saved.append(root); return ''\n"
             "    def deserialize(self, data): return saved[-1]")
    r = run_tests(cheat, TREE_CODEC, "all")[0]
    assert not r["passed"] and "copy" in (r["error"] or "")


def test_topo_order_and_alien_order_use_the_args() -> None:
    topo = {"kind": "function", "method": "findOrder", "compare": "topo_order",
            "tests": [{"args": [4, [[1, 0], [2, 0], [3, 1], [3, 2]]], "expected": [0, 1, 2, 3], "example": True}]}
    code = "class Solution:\n    def findOrder(self, n, pre): return [0, 2, 1, 3]"
    assert run_tests(code, topo, "all")[0]["passed"]
    bad = "class Solution:\n    def findOrder(self, n, pre): return [1, 0, 2, 3]"
    assert not run_tests(bad, topo, "all")[0]["passed"]


# --- A list of linked lists (Merge k Sorted Lists) ---

MERGE_K = {"kind": "function", "method": "mergeKLists", "compare": "exact",
           "params": ["linked_lists"], "returns": "linked_list",
           "tests": [{"args": [[[1, 4, 5], [1, 3, 4], [2, 6]]], "expected": [1, 1, 2, 3, 4, 4, 5, 6], "example": True},
                     {"args": [[]], "expected": [], "example": True},
                     {"args": [[[]]], "expected": [], "example": False}]}
MERGE_K_CODE = ("class Solution:\n    def mergeKLists(self, lists):\n        vals = []\n        for head in lists:\n"
                "            while head:\n                vals.append(head.val); head = head.next\n"
                "        dummy = tail = ListNode()\n        for v in sorted(vals):\n"
                "            tail.next = ListNode(v); tail = tail.next\n        return dummy.next")


def test_linked_lists_param_gives_a_list_of_heads() -> None:
    assert all(r["passed"] for r in run_tests(MERGE_K_CODE, MERGE_K, "all"))
    heads = lists_to_linked_lists([[1, 2], []])
    assert len(heads) == 2 and heads[1] is None and linked_to_list(heads[0]) == [1, 2]
    assert linked_lists_to_lists(heads) == [[1, 2], []]
    shape = "class Solution:\n    def mergeKLists(self, lists): print(type(lists).__name__, lists)"
    assert run_tests(shape, MERGE_K, "all")[2]["stdout"] == "list [None]\n"
