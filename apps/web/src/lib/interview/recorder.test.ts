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

  const report = {
    scored: true,
    overall: 60,
    answers: [{ seqs: [2], overall: 60 }],
  };

  it("keeps turns that arrive before the session exists, and scores the saved transcript after the end", async () => {
    const calls: { url: string; body: string }[] = [];
    let open!: () => void;
    const created = new Promise<void>((resolve) => (open = resolve));
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body ?? "") });
      if (url === "/api/interviews") {
        await created;
        return json(201, { id: "abc", token: "tok" });
      }
      return json(200, url.endsWith("/report") ? report : {});
    });
    const r = new InterviewRecorder(undefined, fetchImpl as unknown as typeof fetch);
    void r.start(cfg);
    r.add("ai", "Hi, I'm Maya", Date.now());
    const [first, second] = [r.evaluate(), r.evaluate()];
    void r.end(["be-project-1"]);
    open();
    expect((await first).scored).toBe(true);
    expect(await second).toBe(await first);
    expect(calls.map((c) => c.url)).toEqual([
      "/api/interviews",
      "/api/interviews/abc/turns",
      "/api/interviews/abc/end",
      "/api/interviews/abc/report",
    ]);
  });

  it("sends the transcript itself when the interview isn't saved, and can retry after a spent quota", async () => {
    let quota = true;
    const bodies: string[] = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      if (url === "/api/interviews") return json(503);
      expect(url).toBe("/api/report");
      bodies.push(String(init.body));
      return quota ? json(429, { error: "quota", retryAfterS: 600 }) : json(200, report);
    });
    const r = new InterviewRecorder(undefined, fetchImpl as unknown as typeof fetch);
    await r.start(cfg);
    r.add("user", "My answer", Date.now(), "be-project-1");
    await r.end(["be-project-1"]);
    await expect(r.evaluate()).rejects.toMatchObject({ kind: "quota", retryAfterS: 600 });
    quota = false;
    expect((await r.evaluate()).scored).toBe(true);
    expect(JSON.parse(bodies[1])).toMatchObject({ config: cfg, questionIds: ["be-project-1"], turns: [{ seq: 1, text: "My answer" }] });
  });
});
