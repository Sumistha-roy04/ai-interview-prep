"""One-shot Groq calls that return JSON matching a schema, for work done outside the live conversation.

Groq's free tier limits each model separately (requests per day, tokens per minute), so a call moves down the
same model chain as the interviewer, waits out a short per-minute limit, and says clearly when nothing is left.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time

import httpx

from .config import settings
from .llm import GROQ_URL, _retry_after_s

log = logging.getLogger(__name__)
MAX_WAIT_S = 45.0  # per-minute limits clear within a minute; daily ones don't
_skip_until: dict[str, float] = {}  # models whose quota is used up, shared by every call in this process


class QuotaExhausted(RuntimeError):
    def __init__(self, retry_after_s: float):
        super().__init__(f"every model is rate limited for {retry_after_s:.0f} s")
        self.retry_after_s = retry_after_s


def model_chain() -> list[str]:
    models = [settings.groq_model, settings.groq_fallback_model, settings.groq_spare_model]
    return list(dict.fromkeys(m for m in models if m))


def _body(model: str, messages: list[dict], name: str, schema: dict, max_tokens: int, temperature: float) -> dict:
    body = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "response_format": {"type": "json_schema", "json_schema": {"name": name, "strict": True, "schema": schema}},
    }
    if model.startswith("openai/gpt-oss"):
        body["reasoning_effort"] = "low"
    elif model.startswith("qwen/"):
        body["reasoning_effort"] = "none"
    return body


def _parse(res: httpx.Response) -> dict | None:
    try:
        choice = res.json()["choices"][0]
        data = json.loads(choice["message"]["content"])
    except (ValueError, KeyError, IndexError, TypeError):
        return None
    return data if isinstance(data, dict) else None


def _salvage(res: httpx.Response, schema: dict) -> dict | None:
    """The smaller models sometimes break the schema in a detail (an empty string where null belongs) and Groq
    rejects the whole reply with a 400, but includes it. Usable if it's JSON with every top-level field."""
    try:
        data = json.loads(res.json()["error"]["failed_generation"])
    except (ValueError, KeyError, TypeError):
        return None
    return data if isinstance(data, dict) and all(k in data for k in schema.get("required", [])) else None


def _problem(res: httpx.Response) -> str:
    """Groq's error message, without the reply it rejected: that can quote a resume or an interview."""
    return res.text.split('"failed_generation"')[0][:300]


async def complete_json(
    messages: list[dict],
    schema_name: str,
    schema: dict,
    max_tokens: int = 2000,
    temperature: float = 0.2,
    client: httpx.AsyncClient | None = None,
    models: list[str] | None = None,
    lenient: bool = False,
) -> tuple[dict, str]:
    """Returns (data, model used). Raises QuotaExhausted, or RuntimeError when no model gave usable JSON.

    With lenient=True a reply that only nearly matches the schema is accepted, so the caller must check every
    field itself. It saves a second request, which matters when there are 100 a day.
    """
    own_client = client is None
    client = client or httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=5.0))
    chain = models or model_chain()
    problem = "no model configured"
    try:
        for attempt in range(2):
            for model in chain:
                if _skip_until.get(model, 0) > time.monotonic():
                    continue
                try:
                    res = await client.post(
                        GROQ_URL,
                        headers={"Authorization": f"Bearer {settings.groq_api_key}"},
                        json=_body(model, messages, schema_name, schema, max_tokens, temperature),
                    )
                except httpx.HTTPError as e:
                    problem = f"{model}: {e!r}"
                    log.warning("groq json call failed: %s", problem)
                    continue
                if res.status_code == 200:
                    data = _parse(res)
                    if data is not None:
                        return data, model
                    problem = f"{model}: reply was not valid JSON"
                elif res.status_code == 429:
                    _skip_until[model] = time.monotonic() + (_retry_after_s(res.text) or 30.0)
                    problem = f"{model}: rate limited"
                else:
                    if lenient and res.status_code == 400 and (data := _salvage(res, schema)) is not None:
                        log.info("groq json call: %s missed the schema in a detail; using its reply", model)
                        return data, model
                    problem = f"{model}: {res.status_code} {_problem(res)}"
                    if res.status_code == 401:
                        raise RuntimeError("groq rejected the API key")
                log.warning("groq json call: %s", problem)
            if attempt == 0:
                now = time.monotonic()
                waits = [_skip_until[m] - now for m in chain if _skip_until.get(m, 0) > now]
                if len(waits) < len(chain):
                    continue  # something other than a limit went wrong: one more try straight away
                if min(waits) > MAX_WAIT_S:
                    break
                await asyncio.sleep(min(waits) + 0.2)
        now = time.monotonic()
        waits = [_skip_until.get(m, 0) - now for m in chain]
        if waits and min(waits) > 0:
            raise QuotaExhausted(min(waits))
        raise RuntimeError(f"groq json call failed: {problem}")
    finally:
        if own_client:
            await client.aclose()
