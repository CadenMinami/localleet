"""Speech to text on the Mac, using Whisper through mlx-whisper.

mlx-whisper is an optional extra (`pip install -e '.[speech]'`). Without it the server
still starts; it just reports that speech isn't available.
"""
import importlib.util
import threading
from typing import Any, Protocol

import numpy as np

WHISPER_MODEL = "mlx-community/whisper-large-v3-turbo"

# Fed to Whisper as earlier "context", so it spells interview words the way we expect.
VOCAB_PROMPT = (
    "A coding interview in Python. Terms: hash map, dictionary, set, array, linked list, binary tree, "
    "heap, min heap, max heap, deque, stack, queue, two pointers, sliding window, binary search, "
    "breadth first search, depth first search, BFS, DFS, recursion, memoize, dynamic programming, "
    "backtracking, trie, graph, edge case, O(n), O(n log n), O(1), big O."
)

# Things Whisper tends to "hear" in near silence (a breath, a key click). A reply that is
# exactly one of these, ignoring case and spaces, is treated as nothing said.
HALLUCINATIONS: frozenset[str] = frozenset(
    {"thank you.", "thank you", "thanks for watching!", "thanks for watching.", "you", "bye.", "."}
)


def drop_hallucination(text: str) -> str:
    """Return "" when the text is one of the known phantom phrases, else the text trimmed."""
    cleaned = text.strip()
    return "" if cleaned.lower() in HALLUCINATIONS else cleaned


class Transcriber(Protocol):
    def available(self) -> bool: ...

    def transcribe(self, audio: np.ndarray) -> str: ...


class WhisperTranscriber:
    """Runs Whisper locally. The model is loaded the first time it is used, not at startup."""

    def __init__(self) -> None:
        # MLX isn't safe to call from two threads at once, so only one transcription runs at a time.
        self._lock = threading.Lock()
        self._whisper: Any = None

    def available(self) -> bool:
        return importlib.util.find_spec("mlx_whisper") is not None

    def transcribe(self, audio: np.ndarray) -> str:
        with self._lock:
            if self._whisper is None:
                # Imported here so the server runs fine on machines without the speech extra.
                import mlx_whisper  # pyright: ignore[reportMissingImports]

                self._whisper = mlx_whisper
            result = self._whisper.transcribe(
                audio,
                path_or_hf_repo=WHISPER_MODEL,
                language="en",
                initial_prompt=VOCAB_PROMPT,
                condition_on_previous_text=False,
            )
        return str(result["text"]).strip()
