import { describe, expect, it } from "vitest";
import { DEMO_SCRIPT, isLastLine, lineForTurn } from "./demo-script";
import { formatDuration } from "./format";

describe("demo script", () => {
  it("opens with a greeting and ends with a close", () => {
    expect(lineForTurn(1)?.phase).toBe("greeting");
    expect(lineForTurn(DEMO_SCRIPT.length)?.phase).toBe("close");
    expect(isLastLine(DEMO_SCRIPT.length)).toBe(true);
  });
  it("returns null outside the script", () => {
    expect(lineForTurn(0)).toBeNull();
    expect(lineForTurn(DEMO_SCRIPT.length + 1)).toBeNull();
  });
});

describe("formatDuration", () => {
  it.each([
    [0, "00:00"],
    [75_000, "01:15"],
    [3_725_000, "1:02:05"],
    [-5, "00:00"],
  ])("%d ms -> %s", (ms, out) => expect(formatDuration(ms)).toBe(out));
});
