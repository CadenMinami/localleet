"""The one interface every hint source implements.

Only Ollama exists today. A hosted model could be added later as another class with
the same `stream` method, and nothing else in the server would change.
"""
from collections.abc import AsyncIterator
from typing import Protocol, TypedDict


class ChatMessage(TypedDict):
    role: str  # "system", "user", or "assistant"
    content: str


class HintUnavailable(Exception):
    """The model could not be reached or refused the request."""


class HintProvider(Protocol):
    def stream(self, messages: list[ChatMessage]) -> AsyncIterator[str]:
        """Yield the reply a piece at a time."""
        ...
