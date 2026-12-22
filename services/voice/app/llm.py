"""Streaming chat completions from Groq (OpenAI-compatible API)."""

from __future__ import annotations

import asyncio
import json
import logging
import re
from collections.abc import AsyncIterator
from typing import Protocol

import httpx

log = logging.getLogger(__name__)
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
MAX_RATE_LIMIT_WAIT_S = 4.0
_RETRY_RE = re.compile(r"try again in (\d+(?:\.\d+)?)(ms|s)\b", re.IGNORECASE)


def _retry_after_s(detail: str) -> float | None:
    """Groq says how long to wait, like "Please try again in 5.6s" or "in 982.5ms"."""
    m = _RETRY_RE.search(detail)
    if not m:
        return None
    value = float(m.group(1))
    return value / 1000 if m.group(2).lower() == "ms" else value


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
            "max_tokens": 320,
            # Some models start writing the candidate's next turn themselves; cut them off there.
            "stop": ["<candidate", "</candidate"],
        }
        if model.startswith("openai/gpt-oss"):
            body["reasoning_effort"] = "low"  # keep hidden reasoning short; latency matters more here
        return body

    async def stream(self, messages: list[dict]) -> AsyncIterator[str]:
        models = [self.model] + ([self.fallback_model] if self.fallback_model else [])
        waited = False
        i = 0
        while i < len(models):
            model = models[i]
            async with self.client.stream(
                "POST", GROQ_URL, headers={"Authorization": f"Bearer {self.api_key}"}, json=self._body(model, messages)
            ) as res:
                if res.status_code != 200:
                    detail = (await res.aread()).decode(errors="replace")[:300]
                    # Retired or unknown model, or this model's rate limit is hit (each model has its own):
                    # try the fallback once. Anything else is a real error.
                    retired = res.status_code in (400, 404) and "model" in detail.lower()
                    if (retired or res.status_code == 429) and i + 1 < len(models):
                        log.warning("groq model %s unavailable (%s), falling back: %s", model, res.status_code, detail)
                        i += 1
                        continue
                    # Every model is rate limited, but only for a moment: wait once rather than drop the reply.
                    wait = _retry_after_s(detail) if res.status_code == 429 else None
                    if wait is not None and wait <= MAX_RATE_LIMIT_WAIT_S and not waited:
                        log.warning("groq rate limited on every model, retrying in %.1fs", wait)
                        waited = True
                        await asyncio.sleep(wait)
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
