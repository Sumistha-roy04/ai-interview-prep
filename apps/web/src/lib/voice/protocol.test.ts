import { describe, expect, it } from "vitest";
import { medianLatencyMs, parseServerMessage, sessionUrl, type TurnMetrics } from "./protocol";

const m = (total_ms: number | null, interrupted = false, tts_first_audio_ms: number | null = null): TurnMetrics => ({
  type: "metrics", turn: 1, eot_ms: null, llm_first_token_ms: null, first_sentence_ms: null,
  tts_first_audio_ms, total_ms, sentences: 1, interrupted,
});

describe("voice protocol", () => {
  it("builds ws and wss URLs", () => {
    expect(sessionUrl("http://localhost:8000")).toBe("ws://localhost:8000/session");
    expect(sessionUrl("https://voice.example.com")).toBe("wss://voice.example.com/session");
    expect(sessionUrl("http://localhost:8000", { company: "amazon", round: "coding", difficulty: 2, persona: "stress" })).toBe(
      "ws://localhost:8000/session?company=amazon&round=coding&difficulty=2&persona=stress",
    );
  });

  it("parses only JSON objects with a type", () => {
    expect(parseServerMessage('{"type":"interrupt"}')).toEqual({ type: "interrupt" });
    expect(parseServerMessage("nope")).toBeNull();
    expect(parseServerMessage('{"a":1}')).toBeNull();
    expect(parseServerMessage(new ArrayBuffer(2))).toBeNull();
  });

  it("computes the median latency, skipping interrupted turns", () => {
    expect(medianLatencyMs([])).toBeNull();
    expect(medianLatencyMs([m(1200), m(900), m(5000, true), m(1500)])).toBe(1200);
    expect(medianLatencyMs([m(1000), m(null, false, 800)])).toBe(900);
    expect(medianLatencyMs([m(1000), { ...m(null, false, 300), interjection: true }])).toBe(1000);
  });
});
