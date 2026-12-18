"""Hint source backed by a model running locally in Ollama."""
import json
from collections.abc import AsyncIterator

import httpx

from leetlocal_server.hints.provider import ChatMessage, HintUnavailable

# A local model can take a while to load into memory on the first request.
TIMEOUT = httpx.Timeout(connect=5.0, read=120.0, write=10.0, pool=5.0)


class OllamaProvider:
    def __init__(self, base_url: str, model: str, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self.base_url = base_url.rstrip("/")
        self.model = model
        self._transport = transport

    async def stream(self, messages: list[ChatMessage]) -> AsyncIterator[str]:
        # think=False skips the model's hidden reasoning, which makes short hints much faster.
        payload = {"model": self.model, "messages": messages, "stream": True, "think": False}
        try:
            async with (
                httpx.AsyncClient(timeout=TIMEOUT, transport=self._transport) as client,
                client.stream("POST", f"{self.base_url}/api/chat", json=payload) as response,
            ):
                if response.status_code != 200:
                    detail = (await response.aread()).decode(errors="replace")
                    raise HintUnavailable(f"Ollama answered {response.status_code}: {detail}")
                async for line in response.aiter_lines():
                    if not line.strip():
                        continue
                    # A garbled line means the reply can't be trusted, so treat it like no reply.
                    try:
                        content = json.loads(line).get("message", {}).get("content", "")
                    except json.JSONDecodeError as exc:
                        raise HintUnavailable(f"Ollama sent a line that isn't JSON: {exc}") from exc
                    if content:
                        yield content
        except httpx.HTTPError as exc:
            raise HintUnavailable(str(exc)) from exc
