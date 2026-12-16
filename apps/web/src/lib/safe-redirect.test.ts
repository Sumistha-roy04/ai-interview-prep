import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-redirect";

describe("safeNextPath", () => {
  it("keeps same-site paths", () => expect(safeNextPath("/dashboard?x=1")).toBe("/dashboard?x=1"));
  it.each([null, "", "https://evil.com", "//evil.com", "/\\evil.com"])("rejects %s", (v) =>
    expect(safeNextPath(v)).toBe("/dashboard"),
  );
});
