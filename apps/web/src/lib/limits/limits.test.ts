import { describe, expect, it } from "vitest";
import { readJson } from "@/lib/read-json";
import { addressOf, MemoryCounter, waitFor, waitText } from "./window";

describe("limits", () => {
  it("allows the limit, then says how long to wait, then starts again", () => {
    let now = 0;
    const c = new MemoryCounter(() => now);
    const rule = { max: 2, seconds: 60 };
    const go = (key: string) => waitFor(c.hit(key, rule.seconds), rule, now);
    expect([go("a"), go("a"), go("a")]).toEqual([null, null, 60]);
    expect(go("b")).toBeNull();
    now = 30_000;
    expect(go("a")).toBe(30);
    now = 60_000;
    expect(go("a")).toBeNull();
  });

  it("goes by the address the nearest proxy saw, not one the visitor made up", () => {
    expect(addressOf(new Headers({ "x-forwarded-for": "1.1.1.1, 9.9.9.9" }))).toBe("9.9.9.9");
    expect(addressOf(new Headers())).toBe("unknown");
  });

  it("puts waits in words", () => {
    expect([5, 61, 5400, 86_400].map(waitText)).toEqual(["a minute", "2 minutes", "2 hours", "24 hours"]);
  });
});

describe("readJson", () => {
  const post = (body: BodyInit, headers?: HeadersInit) => new Request("http://x", { method: "POST", body, headers });

  it("reads JSON up to the limit", async () => {
    expect(await readJson(post('{"a":"é"}'), 100)).toEqual({ a: "é" });
    expect(await readJson(post(JSON.stringify("x".repeat(200))), 100)).toBeNull();
  });

  it("stops reading a body that gives no length or lies about it", async () => {
    let sent = 0;
    const endless = new ReadableStream({
      pull(c) {
        sent++;
        c.enqueue(new Uint8Array(1000));
      },
    });
    const request = new Request("http://x", { method: "POST", body: endless, duplex: "half" } as RequestInit);
    expect(await readJson(request, 5000)).toBeNull();
    expect(sent).toBeLessThan(10);
  });

  it("gives null for anything that isn't JSON", async () => {
    expect(await readJson(post("nope"), 100)).toBeNull();
    expect(await readJson(new Request("http://x"), 100)).toBeNull();
  });
});
