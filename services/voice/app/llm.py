"""Streaming chat completions from Groq (OpenAI-compatible API)."""

from __future__ import annotations

import json
import logging
from collections.abc import AsyncIterator
from typing import Protocol

import httpx

log = logging.getLogger(__name__)
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"


class ChatLLM(Protocol):
    def stream(self, messages: list[dict]) -> AsyncIterator[str]: ...


class GroqLLM:
    def __init__(self, api_key: str, model: str, fallback_model: str | None = None, client: httpx.AsyncClient | None = None):
        self.api_key = api_key
        self.model = model
        self.fallback_model = fallback_model
        self.client = client or httpx.AsyncClient(timeout=httpx.Timeout(30.0, connect=5.0))

    def _body(self, model: str, messages: list[dict]) -> dict:
        body = {
            "model": model,
            "messages": messages,
            "stream": True,
            "temperature": 0.6,
            "max_tokens": 220,
            # Some models start writing the candidate's next turn themselves; cut them off there.
            "stop": ["<candidate", "</candidate"],
        }
        if model.startswith("openai/gpt-oss"):
            body["reasoning_effort"] = "low"  # keep hidden reasoning short; latency matters more here
        return body

    async def stream(self, messages: list[dict]) -> AsyncIterator[str]:
        models = [self.model] + ([self.fallback_model] if self.fallback_model else [])
        for i, model in enumerate(models):
            async with self.client.stream(
                "POST", GROQ_URL, headers={"Authorization": f"Bearer {self.api_key}"}, json=self._body(model, messages)
            ) as res:
                if res.status_code != 200:
                    detail = (await res.aread()).decode(errors="replace")[:300]
                    # Retired or unknown model: try the fallback once. Anything else is a real error.
                    if res.status_code in (400, 404) and "model" in detail.lower() and i + 1 < len(models):
                        log.warning("groq model %s unavailable, falling back: %s", model, detail)
                        continue
                    raise RuntimeError(f"groq error {res.status_code}: {detail}")
                async for line in res.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    data = line[6:].strip()
                    if data == "[DONE]":
                        return
                    delta = json.loads(data)["choices"][0].get("delta", {}).get("content")
                    if delta:
                        yield delta
                return
