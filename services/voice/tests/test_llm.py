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
