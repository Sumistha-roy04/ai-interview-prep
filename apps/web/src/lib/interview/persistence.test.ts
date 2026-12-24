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
  it("takes the language, English for older clients, and refuses others", () => {
    const base = { company: "google", round: "hr" };
    expect(parseConfig(base)?.language).toBe("en");
    expect(parseConfig({ ...base, language: "hi" })?.language).toBe("hi");
    expect(parseConfig({ ...base, language: "fr" })).toBeNull();
  });
  it("accepts known modes", () =>
    expect(parseConfig({ company: "amazon", round: "system_design", difficulty: 4 })).toEqual({
      company: "amazon", round: "system_design", difficulty: 4, persona: "normal", language: "en",
    }));
  it.each([{ company: "netflix", round: "behavioral" }, { company: "google", round: "x" }, { company: "google", round: "hr", persona: "rude" }, { company: "google", round: "coding", difficulty: 9 }])(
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

describe("code snapshots", () => {
  const base = { seq: 1, speaker: "user", text: "Ran the code", startMs: 0, endMs: 10 };
  const code = { language: "python", code: "x = 1", event: "run", tests: { passed: 2, total: 6 } };
  it("keeps a valid snapshot and drops unknown fields", () => {
    expect(parseTurns({ turns: [{ ...base, code: { ...code, extra: 1 } }] })?.[0].code).toEqual(code);
    expect(parseTurns({ turns: [{ ...base, code: null }] })?.[0].code).toBeUndefined();
  });
  it.each([{ language: "cobol" }, { code: "a".repeat(8001) }, { tests: { passed: 7, total: 6 } }, { event: "x" }, { hint: { level: 0, total: 3 } }])(
    "rejects %j",
    (bad) => expect(parseTurns({ turns: [{ ...base, code: { ...code, ...bad } }] })).toBeNull(),
  );
});

describe("whiteboard snapshots", () => {
  const base = { seq: 1, speaker: "user", text: "Final whiteboard.", startMs: 0, endMs: 10 };
  const board = { components: [{ label: "API" }], connections: [], notes: [], strokes: 0, event: "final" };
  it("keeps a valid board and rejects a malformed one", () => {
    expect(parseTurns({ turns: [{ ...base, board }] })?.[0].board).toEqual(board);
    expect(parseTurns({ turns: [{ ...base, board: null }] })?.[0].board).toBeUndefined();
    expect(parseTurns({ turns: [{ ...base, board: { ...board, strokes: "many" } }] })).toBeNull();
  });
});
