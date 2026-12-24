"""Streaming chat completions from Groq (OpenAI-compatible API)."""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections.abc import AsyncIterator
from typing import Protocol

import httpx

log = logging.getLogger(__name__)
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
MAX_RATE_LIMIT_WAIT_S = 4.0
_RETRY_RE = re.compile(r"try again in ((?:\d+(?:\.\d+)?(?:ms|h|m|s))+)", re.IGNORECASE)
_PART_RE = re.compile(r"(\d+(?:\.\d+)?)(ms|h|m|s)", re.IGNORECASE)
_UNIT_S = {"ms": 0.001, "s": 1, "m": 60, "h": 3600}


def _retry_after_s(detail: str) -> float | None:
    """Groq says how long to wait, like "try again in 5.6s", "in 982.5ms" or "in 14m24s"."""
    m = _RETRY_RE.search(detail)
    if not m:
        return None
    return sum(float(v) * _UNIT_S[u.lower()] for v, u in _PART_RE.findall(m.group(1)))


class ChatLLM(Protocol):
    def stream(self, messages: list[dict]) -> AsyncIterator[str]: ...


class GroqLLM:
    def __init__(
        self,
        api_key: str,
        model: str,
        fallback_model: str | list[str] | None = None,
        client: httpx.AsyncClient | None = None,
        max_tokens: int = 320,
        temperature: float = 0.6,
    ):
        self.api_key = api_key
        self.max_tokens = max_tokens
        self.temperature = temperature
        self.model = model
        # One fallback or a chain of them; on the free tier each model has its own small quota.
        self.fallbacks = [fallback_model] if isinstance(fallback_model, str) else list(fallback_model or [])
        self.client = client or httpx.AsyncClient(timeout=httpx.Timeout(30.0, connect=5.0))
        # A model whose limit is used up for a while (say, its daily quota) is skipped until then,
        # so each reply doesn't pay for a request that is sure to fail.
        self.skip_until: dict[str, float] = {}

    async def aclose(self) -> None:
        await self.client.aclose()

    def _body(self, model: str, messages: list[dict]) -> dict:
        body = {
            "model": model,
            "messages": messages,
            "stream": True,
            "temperature": self.temperature,
            "max_tokens": self.max_tokens,
            # Some models start writing the candidate's next turn themselves; cut them off there.
            "stop": ["<candidate", "</candidate"],
        }
        if model.startswith("openai/gpt-oss"):
            body["reasoning_effort"] = "low"  # keep hidden reasoning short; latency matters more here
        elif model.startswith("qwen/"):
            body["reasoning_effort"] = "none"  # no thinking out loud
        return body

    async def stream(self, messages: list[dict]) -> AsyncIterator[str]:
        models = [self.model] + [m for m in self.fallbacks if m != self.model]
        now = time.monotonic()
        models = [m for m in models if self.skip_until.get(m, 0) <= now] or models[-1:]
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
                    wait = _retry_after_s(detail) if res.status_code == 429 else None
                    if wait is not None and wait > MAX_RATE_LIMIT_WAIT_S:
                        self.skip_until[model] = time.monotonic() + wait
                    if (retired or res.status_code == 429) and i + 1 < len(models):
                        log.warning("groq model %s unavailable (%s), falling back: %s", model, res.status_code, detail)
                        i += 1
                        continue
                    # Every model is rate limited, but only for a moment: wait once rather than drop the reply.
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
