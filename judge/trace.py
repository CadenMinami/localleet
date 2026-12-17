"""Records a user's solution running on one example, one step at a time.

The Visualize tab plays these steps back as an animation. Each step says which
line ran and what every variable held at that moment. Standard library only:
this file also runs inside the browser (Pyodide), next to harness.py.

The judge (run_tests) is untouched; tracing is a separate entry point.
"""
import contextlib
import copy
from collections import deque
import inspect
import math
import sys
import types
from typing import Any

from judge import harness, purecache, structures

MAX_STEPS = 2000  # longest recording; an endless loop stops here
MAX_ITEMS = 64  # items kept from any one list, dict or set
MAX_DEPTH = 4  # how deep nested containers are followed
MAX_NODES = 64  # list/tree nodes kept per step
REPR_LIMIT = 80  # longest text shown for a value we can't draw
MAX_STR = 200  # longest string kept; the rest is counted in "more"
INNER_FRAMES = 30  # deep recursion keeps this many innermost calls...
OUTER_FRAMES = 3  # ...plus this many outermost; the middle is counted in "hiddenFrames"
STEP_VALUES = 1500  # values kept in one step, shared by every frame; past it, lists are cut short
TOTAL_VALUES = 200_000  # values kept in the whole recording (~4 MB of JSON); past it, it stops early
CHARS_PER_VALUE = 10  # text costs one extra value per this many characters
CUT = "…"
# Generators (including generator expressions) fire a "return" event on every yield,
# so their returns aren't real returns. List comprehensions are inlined since 3.12.
_GENERATOR_FLAGS = inspect.CO_GENERATOR | inspect.CO_COROUTINE | inspect.CO_ASYNC_GENERATOR

Value = dict[str, Any]
Heap = dict[int, dict[str, Any]]


class _StopTrace(BaseException):
    """Raised inside the solution to end a recording that hit MAX_STEPS.

    A BaseException, so a plain `except Exception` in the user's code can't swallow it.
    """


class Budget:
    """How many more values this step may keep. Every value snapped spends some.

    Without it, a 2-D list keeps 64x64 values in every frame on every step, and one
    recording can reach hundreds of MB, freezing the page while it's copied over.
    """

    def __init__(self, left: int = STEP_VALUES) -> None:
        self.left = left

    def spend(self, cost: int = 1) -> None:
        self.left -= cost


class NodeIds:
    """Gives every list/tree node a small number that stays the same for the whole recording.

    It keeps each node alive, so Python can't hand a freed node's id() to a new one.
    """

    def __init__(self) -> None:
        self._ids: dict[int, int] = {}
        self._keep: list[Any] = []

    def of(self, node: Any) -> int:
        key = id(node)
        if key not in self._ids:
            self._ids[key] = len(self._ids) + 1
            self._keep.append(node)
        return self._ids[key]


def _node_kind(value: Any) -> str | None:
    """'list' for a linked-list node, 'tree' for a tree node, else None.

    Matches by shape too, so a ListNode class the user wrote themselves still counts.
    """
    if isinstance(value, structures.ListNode):
        return "list"
    if isinstance(value, structures.TreeNode):
        return "tree"
    if isinstance(value, type):
        return None
    try:
        has = vars(value)
    except TypeError:
        return None
    if "val" in has and "next" in has:
        return "list"
    if "val" in has and "left" in has and "right" in has:
        return "tree"
    return None


def _other(value: Any, budget: Budget) -> Value:
    try:
        text = repr(value)
    except Exception:  # noqa: BLE001 - a broken __repr__ shouldn't break the recording
        text = f"<{type(value).__name__}>"
    if len(text) > REPR_LIMIT:
        text = text[:REPR_LIMIT] + CUT
    budget.spend(len(text) // CHARS_PER_VALUE)
    return {"t": "other", "repr": text}


def _add_nodes(start: Any, heap: Heap, ids: NodeIds, budget: Budget) -> None:
    """Put the node graph reachable from `start` into this step's heap (at most MAX_NODES)."""
    waiting = [start]
    added: list[int] = []
    while waiting:
        node = waiting.pop(0)
        node_id = ids.of(node)
        if node_id in heap:
            continue  # already drawn, which also stops cycles
        if len(heap) >= MAX_NODES:
            break
        kind = _node_kind(node)
        entry: dict[str, Any] = {"kind": kind, "val": None}
        heap[node_id] = entry
        added.append(node_id)
        links = ("next",) if kind == "list" else ("left", "right")
        for link in links:
            child = getattr(node, link, None)
            if _node_kind(child) is not None:
                entry[link] = ids.of(child)
                waiting.append(child)
            else:
                entry[link] = None
        entry["val"] = _snap(getattr(node, "val", None), heap, set(), ids, 1, budget)
    # Past the cap some links point at nodes we never stored; cut them off.
    for node_id in added:
        entry = heap[node_id]
        for link in ("next", "left", "right"):
            if entry.get(link) is not None and entry[link] not in heap:
                entry[link] = None


def _snap(value: Any, heap: Heap, seen: set[int], ids: NodeIds, depth: int, budget: Budget) -> Value:
    if budget.left <= 0:
        return {"t": "other", "repr": CUT}  # this step is full; the rest is shown as "…"
    budget.spend()
    if value is None:
        return {"t": "none", "v": None}
    if isinstance(value, bool):
        return {"t": "bool", "v": value}
    if isinstance(value, int):
        return {"t": "num", "v": int(value)}
    if isinstance(value, float):
        # JSON has no infinity or NaN, so those are shown as text.
        return {"t": "num", "v": value} if math.isfinite(value) else _other(value, budget)
    if isinstance(value, str):
        kept = value[:MAX_STR]
        budget.spend(len(kept) // CHARS_PER_VALUE)
        if len(value) > MAX_STR:
            return {"t": "str", "v": kept, "more": len(value) - MAX_STR}
        return {"t": "str", "v": value}
    kind = _node_kind(value)
    if kind is not None:
        _add_nodes(value, heap, ids, budget)
        return {"t": "node", "kind": kind, "id": ids.of(value)}
    is_container = isinstance(value, (list, tuple, dict, set, frozenset, deque))
    if not is_container:
        return _other(value, budget)
    # Too deep, or a container that holds itself: show "…" instead of following it.
    if depth >= MAX_DEPTH or id(value) in seen:
        return {"t": "other", "repr": CUT}
    seen.add(id(value))
    try:
        # Items are kept until MAX_ITEMS or the step's budget runs out; "more" counts the rest.
        if isinstance(value, dict):
            pairs = list(value.items())
            entries: list[list[Value]] = []
            for k, v in pairs[:MAX_ITEMS]:
                if budget.left <= 0:
                    break
                entries.append([_snap(k, heap, seen, ids, depth + 1, budget),
                                _snap(v, heap, seen, ids, depth + 1, budget)])
            out: Value = {"t": "dict", "entries": entries}
            total, kept_count = len(pairs), len(entries)
        else:
            items = list(value)
            if isinstance(value, (set, frozenset)):
                with contextlib.suppress(TypeError):
                    items = sorted(items)  # a steady order, so sets don't shuffle between steps
            tag = "set" if isinstance(value, (set, frozenset)) else "list"
            kept_items: list[Value] = []
            for v in items[:MAX_ITEMS]:
                if budget.left <= 0:
                    break
                kept_items.append(_snap(v, heap, seen, ids, depth + 1, budget))
            out = {"t": tag, "items": kept_items}
            total, kept_count = len(items), len(kept_items)
    finally:
        seen.discard(id(value))
    if total > kept_count:
        out["more"] = total - kept_count
    return out


def snapshot(value: Any, heap: Heap, seen: set[int], ids: NodeIds | None = None,
             budget: Budget | None = None) -> Value:
    """A JSON-ready picture of `value` (see the Value shapes in the visualizer plan).

    Nodes it meets are written into `heap`. `seen` holds the containers being
    looked at right now, so a container inside itself becomes "…" instead of looping.
    `budget` is shared by everything in one step; without one, a fresh step's worth is used.
    """
    return _snap(value, heap, seen, ids or NodeIds(), 0, budget or Budget())


def _describe_raise(frame: types.FrameType, exc: BaseException) -> str:
    message = str(exc)
    if len(message) > MAX_STR:
        message = message[:MAX_STR] + CUT
    return f"{type(exc).__name__}: {message} (line {frame.f_lineno})"


def _worth_showing(name: str, value: Any) -> bool:
    """Skip self, dunder names, compiler-made names like '.0', and functions/classes/modules."""
    if name == "self" or name.startswith("__") or not name.isidentifier():
        return False
    return not isinstance(value, (types.FunctionType, types.MethodType, types.ModuleType, type))


class _Recorder:
    """The sys.settrace hook. It only watches frames from the user's code."""

    def __init__(self) -> None:
        self.steps: list[dict[str, Any]] = []
        self.heaps: list[Heap] = []
        self.ids = NodeIds()
        self.stopped: str | None = None  # "cap" after MAX_STEPS, "size" after TOTAL_VALUES
        self.spent = 0  # values kept so far, across every step
        # Frames an exception is passing through; their "return" event is the
        # unwind, not a real return, so it isn't recorded.
        self._unwinding: set[int] = set()

    def on_call(self, frame: types.FrameType, event: str, arg: Any) -> Any:
        if frame.f_code.co_filename == harness.SOURCE_NAME:
            return self.on_event
        return None

    def on_event(self, frame: types.FrameType, event: str, arg: Any) -> Any:
        if event == "line":
            self._unwinding.discard(id(frame))
            self._record(frame, "line")
        elif event == "return":
            if id(frame) in self._unwinding:
                self._unwinding.discard(id(frame))
            elif frame.f_code.co_flags & _GENERATOR_FLAGS:
                pass  # a yield (or the generator finishing), not a value handed back to a caller
            else:
                self._record(frame, "return", returned=arg)
        elif event == "exception":
            self._unwinding.add(id(frame))
            self._record(frame, "exception", error=_describe_raise(frame, arg[1]))
        return self.on_event

    def _frames(self, top: types.FrameType, heap: Heap, budget: Budget) -> tuple[list[dict[str, Any]], int]:
        """The call stack, outermost first, and how many middle frames were left out.

        Deep recursion keeps only the outermost OUTER_FRAMES and innermost
        INNER_FRAMES calls; each kept frame still has its true depth.
        The innermost call (the one shown first) is snapped first, so it gets
        the step's budget before the calls waiting on it do.
        """
        stack: list[types.FrameType] = []
        frame: types.FrameType | None = top
        while frame is not None:
            filename = frame.f_code.co_filename
            if filename == harness.SOURCE_NAME:
                stack.append(frame)
            elif not purecache.is_wrapper_frame(filename):
                break  # out of the user's code; a cache wrapper in between is looked past
            frame = frame.f_back
        stack.reverse()  # outermost call first, at depth 0
        kept = list(enumerate(stack))
        hidden = len(stack) - OUTER_FRAMES - INNER_FRAMES
        if hidden > 0:
            kept = kept[:OUTER_FRAMES] + kept[-INNER_FRAMES:]
        frames = [{
            "name": f.f_code.co_name,
            "depth": depth,
            "locals": {name: snapshot(value, heap, set(), self.ids, budget)
                       for name, value in list(f.f_locals.items()) if _worth_showing(name, value)},
        } for depth, f in reversed(kept)]
        frames.reverse()
        return frames, max(hidden, 0)

    def _record(self, frame: types.FrameType, event: str, returned: Any = None, error: str | None = None) -> None:
        if len(self.steps) >= MAX_STEPS or self.spent >= TOTAL_VALUES:
            self.stopped = "cap" if len(self.steps) >= MAX_STEPS else "size"
            raise _StopTrace
        heap: Heap = {}
        budget = Budget()
        # The returned value is what the step is about, so it is snapped first.
        shown_return = snapshot(returned, heap, set(), self.ids, budget) if event == "return" else None
        frames, hidden = self._frames(frame, heap, budget)
        self.spent += STEP_VALUES - budget.left
        step: dict[str, Any] = {"line": frame.f_lineno, "event": event, "frames": frames}
        if hidden:
            step["hiddenFrames"] = hidden
        if shown_return is not None:
            step["returned"] = shown_return
        if error is not None:
            step["error"] = error
        self.steps.append(step)
        self.heaps.append(heap)


def trace_example(user_code: str, problem: dict[str, Any], index: int) -> dict[str, Any]:
    """Record the solution running on example number `index` (counting only example tests).

    Returns {"steps", "heap", "stopped"?, "error"?} ("stopped" is "cap" after
    MAX_STEPS steps, or "size" once TOTAL_VALUES values were kept), or {"error"} when the code
    doesn't load, or {"unsupported": "design"} for class-design problems.
    """
    if problem["kind"] == "design":
        return {"unsupported": "design"}
    examples = [t for t in problem["tests"] if t.get("example")]
    if not 0 <= index < len(examples):
        return {"error": f"There is no example {index + 1}"}
    namespace, load_error = harness._load_solution(user_code, harness.prelude_for(problem))
    if namespace is None:
        return {"error": load_error}

    recorder = _Recorder()
    error: str | None = None
    previous = sys.gettrace()
    limit = sys.getrecursionlimit()
    args = copy.deepcopy(examples[index]["args"])
    try:
        # Prints are swallowed; the recording doesn't show them.
        with contextlib.redirect_stdout(harness._CappedBuffer()):
            sys.settrace(recorder.on_call)
            try:
                harness._call_function(namespace, problem, args)
            finally:
                sys.settrace(previous)
    except _StopTrace:
        pass
    except BaseException as exc:  # noqa: BLE001 - user code failing is part of the recording
        error = harness._describe_error(exc)
    finally:
        sys.setrecursionlimit(limit)

    result: dict[str, Any] = {"steps": recorder.steps, "heap": recorder.heaps}
    if recorder.stopped:
        result["stopped"] = recorder.stopped
    if error is not None:
        result["error"] = error
    return result
