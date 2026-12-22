import { describe, expect, it } from "vitest";
import { parseTurns, savingEnabled, sessionToken, verifySessionToken } from "./persistence";
import { parseConfig } from "./modes";

const SECRET = "x".repeat(32);
const ID = "4f1c2b8e-0a5d-4c1e-9f2a-1234567890ab";

describe("session tokens", () => {
  it("verifies its own token and rejects others", () => {
    const t = sessionToken(ID, SECRET);
    expect(verifySessionToken(ID, t, SECRET)).toBe(true);
    expect(verifySessionToken("4f1c2b8e-0a5d-4c1e-9f2a-1234567890ac", t, SECRET)).toBe(false);
    expect(verifySessionToken(ID, t, "y".repeat(32))).toBe(false);
    expect(verifySessionToken(ID, undefined, SECRET)).toBe(false);
    expect(verifySessionToken(ID, "short", SECRET)).toBe(false);
  });

  it("is only enabled with a database URL and a long secret", () => {
    expect(savingEnabled({ DATABASE_URL: "postgres://x", INTERVIEW_TOKEN_SECRET: SECRET } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(savingEnabled({ DATABASE_URL: "postgres://x", INTERVIEW_TOKEN_SECRET: "short" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(savingEnabled({ INTERVIEW_TOKEN_SECRET: SECRET } as unknown as NodeJS.ProcessEnv)).toBe(false);
  });
});

describe("parseTurns", () => {
  const ok = { seq: 1, speaker: "user", text: " Hello ", startMs: 0, endMs: 1200 };
  it("accepts and trims valid turns", () => {
    expect(parseTurns({ turns: [ok] })).toEqual([{ ...ok, text: "Hello" }]);
  });
  it.each([
    { turns: [] },
    { turns: [{ ...ok, speaker: "admin" }] },
    { turns: [{ ...ok, text: "  " }] },
    { turns: [{ ...ok, endMs: -1 }] },
    { turns: [{ ...ok, startMs: 2000 }] },
    { turns: [{ ...ok, seq: 1.5 }] },
    { turns: [{ ...ok, text: "a".repeat(4001) }] },
    { turns: Array(21).fill(ok) },
    null,
  ])("rejects %j", (body) => expect(parseTurns(body)).toBeNull());
});

describe("parseConfig", () => {
  it("accepts known modes", () =>
    expect(parseConfig({ company: "amazon", round: "system_design", difficulty: 4 })).toEqual({
      company: "amazon", round: "system_design", difficulty: 4,
    }));
  it.each([{ company: "netflix", round: "behavioral" }, { company: "google", round: "x" }, { company: "google", round: "coding", difficulty: 9 }])(
    "rejects %j",
    (v) => expect(parseConfig(v)).toBeNull(),
  );
});

describe("turn question ids", () => {
  it("keeps valid bank ids and rejects malformed ones", () => {
    const base = { seq: 1, speaker: "user", text: "hi", startMs: 0, endMs: 10 };
    expect(parseTurns({ turns: [{ ...base, questionBankId: "te-os-3" }] })?.[0].questionBankId).toBe("te-os-3");
    expect(parseTurns({ turns: [{ ...base, questionBankId: null }] })?.[0].questionBankId).toBeUndefined();
    expect(parseTurns({ turns: [{ ...base, questionBankId: "DROP TABLE" }] })).toBeNull();
  });
});
