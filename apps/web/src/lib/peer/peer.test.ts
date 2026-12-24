import { describe, expect, it } from "vitest";
import { iceServers } from "./ice";
import { parsePeerMessage, peerUrl, withLine, type PeerLine } from "./protocol";
import { interviewerStats, isPeerCode, parseNotes, parseScorecard } from "./types";

const CARD = {
  ratings: { answers: 3, depth: 2, structure: 4, communication: 1 },
  verdict: "yes",
  wentWell: " Clear story. ",
  workOn: "",
};

describe("parseScorecard", () => {
  it("accepts a full one and tidies it", () => {
    expect(parseScorecard({ ...CARD, extra: 1 })).toEqual({ ...CARD, wentWell: "Clear story." });
  });
  it.each([
    ["a missing rating", { ...CARD, ratings: { answers: 3 } }],
    ["a rating off the scale", { ...CARD, ratings: { ...CARD.ratings, depth: 5 } }],
    ["no decision", { ...CARD, verdict: "maybe" }],
    ["a comment that's too long", { ...CARD, workOn: "x".repeat(2001) }],
    ["nothing", null],
  ])("refuses %s", (_, card) => expect(parseScorecard(card)).toBeNull());
});

describe("interviewerStats", () => {
  it("counts the interviewer's share, questions and longest turn", () => {
    const got = interviewerStats([
      { speaker: "ai", text: "What did you build? And why?" },
      { speaker: "user", text: "word ".repeat(54) },
    ]);
    expect(got).toEqual({ talkPct: 10, questions: 2, longestTurnWords: 6 });
  });
  it("says nothing about a very short conversation", () => {
    expect(interviewerStats([{ speaker: "ai", text: "Hello?" }])).toBeNull();
  });
});

it("reads notes from the voice service and from the database alike", () => {
  const point = { kind: "strong", text: "Cut load time", quote: "two seconds" };
  const stored = [{ question: "Q", atMs: 5, points: [point], followUp: "How?" }];
  expect(parseNotes([{ question: "Q", at_ms: 5, points: [point, { kind: "x" }], follow_up: "How?" }, { points: [] }])).toEqual(stored);
  expect(parseNotes(stored)).toEqual(stored);
  expect(parseNotes(null)).toEqual([]);
});

it("continues a transcript line in place and keeps the order", () => {
  const line = (seq: number, text: string): PeerLine => ({ seq, role: "candidate", text, start_ms: 0, end_ms: 0 });
  const lines = [line(1, "a"), line(3, "c")];
  expect(withLine(lines, line(1, "a b")).map((l) => l.text)).toEqual(["a b", "c"]);
  expect(withLine(lines, line(2, "b")).map((l) => l.text)).toEqual(["a", "b", "c"]);
});

it("only takes invite codes that could be real", () => {
  expect(isPeerCode("abcd-efgh-jk23")).toBe(true);
  for (const bad of ["abcd-efgh", "ABCD-EFGH-JKMN", "../../etc/pass", "abcd-efgh-jk23/x"]) expect(isPeerCode(bad)).toBe(false);
});

it("uses a TURN relay only when there is one", () => {
  expect(iceServers({})).toHaveLength(1);
  expect(iceServers({ TURN_URL: "turn:a, turns:b", TURN_USERNAME: "u", TURN_CREDENTIAL: "p" })[1]).toEqual({
    urls: ["turn:a", "turns:b"], username: "u", credential: "p",
  });
});

it("builds the socket address and ignores junk", () => {
  expect(peerUrl("https://voice.example", "a b")).toBe("wss://voice.example/peer?ticket=a+b");
  expect(parsePeerMessage("{")).toBeNull();
  expect(parsePeerMessage('{"type":"started"}')).toEqual({ type: "started" });
});
