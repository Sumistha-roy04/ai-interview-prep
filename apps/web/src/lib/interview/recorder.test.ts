import { describe, expect, it, vi } from "vitest";
import { InterviewRecorder } from "./recorder";

const cfg = { company: "google", round: "behavioral", difficulty: 3 } as const;
const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

describe("InterviewRecorder", () => {
  it("switches off when saving is not configured", async () => {
    const fetchImpl = vi.fn(async () => json(503, { saving: false }));
    const r = new InterviewRecorder(undefined, fetchImpl as unknown as typeof fetch);
    expect(await r.start(cfg)).toBe(false);
    r.add("user", "hello", Date.now());
    await r.flush();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(r.status).toBe("off");
  });

  it("sends numbered turns with the token and retries failed batches", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    let fail = true;
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url === "/api/interviews") return json(201, { id: "abc", token: "tok" });
      if (url.endsWith("/turns") && fail) {
        fail = false;
        return json(500);
      }
      return json(200);
    });
    const r = new InterviewRecorder(undefined, fetchImpl as unknown as typeof fetch);
    await r.start(cfg);
    const t = Date.now();
    r.add("ai", "Hi there", t); // first POST fails, the next flush retries it
    r.add("user", "Hello", t);
    await r.flush();
    await r.end(["be-project-1"]);

    const turnCalls = calls.filter((c) => c.url.endsWith("/turns"));
    const seqs = turnCalls.slice(1).flatMap((c) => JSON.parse(c.init.body as string).turns.map((x: { seq: number }) => x.seq));
    expect(turnCalls.length).toBeGreaterThan(1);
    expect(seqs.sort()).toEqual([1, 2]);
    expect((turnCalls[0].init.headers as Record<string, string>)["x-interview-token"]).toBe("tok");
    expect(calls.at(-1)!.url).toBe("/api/interviews/abc/end");
    expect(r.status).toBe("saved");
  });
});
