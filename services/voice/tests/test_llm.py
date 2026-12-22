import json

import httpx
import pytest

from app.llm import GroqLLM


def sse(*deltas):
    lines = [f"data: {json.dumps({'choices': [{'delta': {'content': d}}]})}" for d in deltas]
    return ("\n\n".join(lines + ["data: [DONE]"]) + "\n\n").encode()


@pytest.mark.asyncio
async def test_streams_deltas_and_falls_back_when_model_is_retired():
    seen = []

    def handler(req: httpx.Request):
        body = json.loads(req.content)
        seen.append(body["model"])
        assert req.headers["authorization"] == "Bearer k"
        if body["model"] == "old":
            return httpx.Response(404, json={"error": {"message": "The model `old` does not exist"}})
        assert body["reasoning_effort"] == "low"
        assert "<candidate" in body["stop"]
        return httpx.Response(200, content=sse("Hello", " there."))

    llm = GroqLLM("k", "old", "openai/gpt-oss-20b", client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    out = [d async for d in llm.stream([{"role": "user", "content": "hi"}])]
    assert out == ["Hello", " there."]
    assert seen == ["old", "openai/gpt-oss-20b"]


@pytest.mark.asyncio
async def test_raises_on_other_errors():
    client = httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(429, text="rate limited")))
    llm = GroqLLM("k", "m", None, client=client)
    with pytest.raises(RuntimeError, match="429"):
        _ = [d async for d in llm.stream([])]


@pytest.mark.asyncio
async def test_falls_back_when_the_main_model_is_rate_limited():
    def handler(req: httpx.Request):
        if json.loads(req.content)["model"] == "big":
            return httpx.Response(429, text="Rate limit reached for model big")
        return httpx.Response(200, content=sse("Okay."))

    llm = GroqLLM("k", "big", "small", client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    assert [d async for d in llm.stream([])] == ["Okay."]


@pytest.mark.asyncio
async def test_waits_briefly_when_every_model_is_rate_limited():
    calls = []

    def handler(req: httpx.Request):
        calls.append(json.loads(req.content)["model"])
        if len(calls) < 3:
            return httpx.Response(429, text="Rate limit reached. Please try again in 10ms. Need more tokens?")
        return httpx.Response(200, content=sse("Okay."))

    llm = GroqLLM("k", "big", "small", client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    assert [d async for d in llm.stream([])] == ["Okay."]
    assert calls == ["big", "small", "small"]
