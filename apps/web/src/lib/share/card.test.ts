import { expect, it } from "vitest";
import { cardTitle, cleanShareName, linkedInUrl, SLUG } from "./card";

it("keeps a shared name to letters and simple punctuation", () => {
  expect(cleanShareName("  Asha  O’Rao-Das Jr. ")).toBe("Asha O’Rao-Das Jr.");
  expect(cleanShareName("आशा राव")).toBe("आशा राव");
  expect(cleanShareName("https://evil.example/<b>x</b>")).toBe("httpsevil.examplebxb");
  expect(cleanShareName("a".repeat(99))).toHaveLength(60);
  expect([cleanShareName(" <> "), cleanShareName(5), cleanShareName(undefined)]).toEqual([null, null, null]);
});

it("names the interview without the round's extra detail", () => {
  expect(cardTitle({ round: "coding", persona: "normal" })).toBe("Coding interview");
  expect(cardTitle({ round: "technical", persona: "stress" })).toBe("Technical stress interview");
});

it("makes a LinkedIn link that keeps the whole address", () => {
  expect(linkedInUrl("https://a.co/share/x?y=1&z=2")).toBe("https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fa.co%2Fshare%2Fx%3Fy%3D1%26z%3D2");
});

it("only accepts slugs we could have made", () => {
  expect(SLUG.test("DRScotypPt7_zklpbXDoCw")).toBe(true);
  expect(SLUG.test("../../etc/passwd-long-enough")).toBe(false);
});
