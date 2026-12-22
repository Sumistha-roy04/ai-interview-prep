import json

import httpx
import pytest

from app import llm_json
from app.llm_json import QuotaExhausted, complete_json

SCHEMA = {"type": "object", "properties": {}, "required": [], "additionalProperties": False}


@pytest.fixture(autouse=True)
def fresh_limits(monkeypatch):
    monkeypatch.setattr(llm_json, "_skip_until", {})


def client_for(*responses):
    calls = []
    queue = list(responses)

    def handler(req):
        body = json.loads(req.content)
        calls.append(body)
        return queue.pop(0)

    return httpx.AsyncClient(transport=httpx.MockTransport(handler)), calls


def ok(content='{"a": 1}'):
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


def limited(wait):
    return httpx.Response(429, text=f"Rate limit reached. Please try again in {wait}.")


async def run(client, models=("openai/gpt-oss-120b", "qwen/q")):
    return await complete_json([], "x", SCHEMA, client=client, models=list(models))


@pytest.mark.asyncio
async def test_asks_for_strict_json_and_moves_down_the_chain():
    client, calls = client_for(limited("20m"), ok())
    assert await run(client) == ({"a": 1}, "qwen/q")
    assert calls[0]["response_format"]["json_schema"]["strict"] is True
    assert [c["reasoning_effort"] for c in calls] == ["low", "none"]
    client, calls = client_for(ok())
    await run(client)
    assert [c["model"] for c in calls] == ["qwen/q"]  # the spent model isn't asked again


@pytest.mark.asyncio
async def test_waits_out_a_minute_limit_but_not_a_daily_one():
    client, calls = client_for(limited("10ms"), limited("20m"), ok())
    assert (await run(client))[1] == "openai/gpt-oss-120b"
    llm_json._skip_until.clear()
    client, calls = client_for(limited("30m"), limited("20m"))
    with pytest.raises(QuotaExhausted) as e:
        await run(client)
    assert 1190 < e.value.retry_after_s <= 1200 and len(calls) == 2


@pytest.mark.asyncio
async def test_bad_json_is_retried_then_reported():
    client, calls = client_for(ok("not json"), ok("[]"), ok("nope"), ok())
    assert (await run(client))[0] == {"a": 1}
    client, _ = client_for(*[httpx.Response(500, text="boom")] * 4)
    with pytest.raises(RuntimeError, match="boom"):
        await run(client)


@pytest.mark.asyncio
async def test_a_near_miss_is_used_only_when_the_caller_checks_fields_itself():
    schema = {**SCHEMA, "required": ["a"]}

    def missed(text):
        return httpx.Response(400, json={"error": {"message": "does not match", "failed_generation": text}})

    client, calls = client_for(missed('{"a": ""}'))
    got = await complete_json([], "x", schema, client=client, models=["m"], lenient=True)
    assert got == ({"a": ""}, "m") and len(calls) == 1
    client, _ = client_for(missed('{"a": ""}'), ok())
    assert (await run(client))[1] == "qwen/q"
    client, _ = client_for(missed('{"a": [cut off'), ok())
    got = await complete_json([], "x", schema, client=client, models=["m", "n"], lenient=True)
    assert got == ({"a": 1}, "n")
