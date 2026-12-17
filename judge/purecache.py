"""A pure-Python stand-in for functools' C cache wrapper, used in the browser.

In Pyodide, each call through CPython's C `_lru_cache_wrapper` uses a big slice of
the browser's JavaScript stack, so a few hundred levels of `@cache` recursion kill
Python outright ("Maximum call stack size exceeded"). Pure-Python frames are cheap
there, so swapping in this wrapper lets memoized recursion run until Python's own
recursion limit, which raises a normal RecursionError instead of crashing.

`functools.lru_cache` (and `functools.cache`, which calls it) looks up
`_lru_cache_wrapper` in the functools module every time it decorates something,
so replacing that one name covers every spelling: `@cache`, `@lru_cache`,
`@lru_cache(None)`, `@lru_cache(maxsize=...)`, imported by name or not.

On normal CPython (the local tests) nothing changes unless `install()` is called.
"""
import functools
import sys
import types
from collections import OrderedDict
from collections.abc import Callable
from typing import Any

_original: Any = None


def _lru_cache_wrapper(user_function: Callable[..., Any], maxsize: int | None, typed: bool,
                       cache_info_type: Any) -> Callable[..., Any]:
    """Same contract as CPython's: returns the caching function, with cache_info and cache_clear."""
    make_key: Any = getattr(functools, "_make_key")
    missing = object()
    hits = misses = 0
    store: OrderedDict[Any, Any] = OrderedDict()

    if maxsize == 0:
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            # No caching at all: just count the call.
            nonlocal misses
            misses += 1
            return user_function(*args, **kwargs)
    elif maxsize is None:
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            # Unbounded: remember everything.
            nonlocal hits, misses
            key = make_key(args, kwargs, typed)
            result = store.get(key, missing)
            if result is not missing:
                hits += 1
                return result
            misses += 1
            result = user_function(*args, **kwargs)
            store[key] = result
            return result
    else:
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            # Bounded: a hit moves to the back; when full, the front (least recently used) goes.
            nonlocal hits, misses
            key = make_key(args, kwargs, typed)
            if key in store:
                hits += 1
                store.move_to_end(key)
                return store[key]
            misses += 1
            result = user_function(*args, **kwargs)
            store[key] = result
            if len(store) > maxsize:
                store.popitem(last=False)
            return result

    def cache_info() -> Any:
        return cache_info_type(hits, misses, maxsize, len(store))

    def cache_clear() -> None:
        nonlocal hits, misses
        store.clear()
        hits = misses = 0

    setattr(wrapper, "cache_info", cache_info)
    setattr(wrapper, "cache_clear", cache_clear)
    return wrapper


def install() -> None:
    """Make functools use the pure-Python wrapper. Safe to call more than once."""
    global _original
    if _original is None:
        _original = getattr(functools, "_lru_cache_wrapper")
    setattr(functools, "_lru_cache_wrapper", _lru_cache_wrapper)


def uninstall() -> None:
    """Put functools' own wrapper back (used by tests)."""
    global _original
    if _original is not None:
        setattr(functools, "_lru_cache_wrapper", _original)
        _original = None


def install_if_browser() -> None:
    """Install only under Pyodide, where the C wrapper crashes on deep recursion."""
    if sys.platform == "emscripten":
        install()


# The code objects of the three wrapper functions defined inside _lru_cache_wrapper.
# Every caching function made from it runs one of these, so a frame running one is a
# wrapper frame. (Matching on the file name is fragile: inside Pyodide it may differ.)
_WRAPPER_CODES = frozenset(
    c for c in _lru_cache_wrapper.__code__.co_consts if isinstance(c, types.CodeType) and c.co_name == "wrapper"
)


def is_wrapper_code(code: types.CodeType) -> bool:
    """True for this module's caching wrapper, which the tracer looks past."""
    return code in _WRAPPER_CODES
