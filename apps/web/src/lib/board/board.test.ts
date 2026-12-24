import { describe, expect, it } from "vitest";
import { freeSpot } from "./free-spot";
import { readBoard, type Drawn } from "./read-board";
import { EMPTY_BOARD, MAX_DRAWING_CHARS, isBlank, parseBoard } from "./types";

const box = (id: string, x: number, y: number, o: Partial<Drawn> = {}): Drawn => ({ id, type: "rectangle", x, y, width: 100, height: 60, ...o });
const text = (id: string, s: string, x: number, y: number, containerId?: string): Drawn => ({ id, type: "text", text: s, x, y, width: 40, height: 20, containerId });
const arrow = (id: string, from: [number, number], to: [number, number], o: Partial<Drawn> = {}): Drawn => ({
  id, type: "arrow", x: from[0], y: from[1], width: 0, height: 0, points: [[0, 0], [to[0] - from[0], to[1] - from[1]]], endArrowhead: "arrow", ...o,
});

describe("readBoard", () => {
  it("reads named boxes and the arrows attached to them", () => {
    const b = readBoard([
      box("a", 0, 0), text("ta", "Client", 10, 10, "a"), box("b", 300, 0), text("tb", "API\nserver", 310, 10, "b"),
      arrow("x", [0, 900], [0, 950], { startBinding: { elementId: "a" }, endBinding: { elementId: "b" } }), text("tx", "HTTPS", 0, 0, "x"),
    ]);
    expect(b).toEqual({
      components: [{ label: "Client" }, { label: "API server" }],
      connections: [{ source: "Client", target: "API server", label: "HTTPS" }],
      notes: [], strokes: 0,
    });
  });

  it("matches untidy names and arrows by where they are", () => {
    const b = readBoard([
      box("a", 0, 0), text("ta", "Queue", 20, 20), box("b", 300, 0), text("tb", "Worker", 320, 20), arrow("x", [115, 30], [280, 30]),
    ]);
    expect(b.components.map((c) => c.label)).toEqual(["Queue", "Worker"]);
    expect(b.connections).toEqual([{ source: "Queue", target: "Worker" }]);
    expect(b.notes).toEqual([]);
  });

  it("knows which way an arrow points", () => {
    const boxes = [box("a", 0, 0), text("ta", "A", 5, 5, "a"), box("b", 300, 0), text("tb", "B", 305, 5, "b")];
    const read = (o: Partial<Drawn>) => readBoard([...boxes, arrow("x", [100, 30], [300, 30], o)]).connections[0];
    expect(read({ startArrowhead: "arrow", endArrowhead: null })).toEqual({ source: "B", target: "A" });
    expect(read({ startArrowhead: "arrow" })).toEqual({ source: "A", target: "B", directed: false });
    expect(read({ type: "line", endArrowhead: null })).toMatchObject({ directed: false });
  });

  it("sees groups, titles, bare text with arrows, notes and freehand", () => {
    const b = readBoard([
      box("g", -50, -50, { width: 400, height: 300 }), text("tg", "Region", -40, -45, "g"),
      box("a", 0, 0), text("ta", "API", 10, 10, "a"),
      text("s3", "S3", 500, 0), arrow("x", [100, 30], [500, 10]),
      text("n", "100M links a month", 0, 600), { ...box("f", 0, 700), type: "freedraw" }, box("gone", 0, 800, { isDeleted: true }),
    ]);
    expect(b.components).toEqual([{ label: "Region" }, { label: "API", inside: "Region" }, { label: "S3" }]);
    expect(b.connections).toEqual([{ source: "API", target: "S3" }]);
    expect(b.notes).toEqual(["100M links a month"]);
    expect(b.strokes).toBe(1);
  });

  it("ignores an arrow that goes nowhere", () =>
    expect(readBoard([box("a", 0, 0), arrow("x", [100, 30], [600, 600])]).connections).toEqual([]));

  it("is always accepted by parseBoard, however much is drawn", () => {
    const many = Array.from({ length: 200 }, (_, i) => [box(`b${i}`, i * 200, 0), text(`t${i}`, "x".repeat(500), 0, 0, `b${i}`), text(`n${i}`, "y".repeat(500), i * 200, 5000)]).flat();
    expect(parseBoard(readBoard(many))).not.toBeNull();
  });
});

describe("parseBoard", () => {
  const drawing = { ...EMPTY_BOARD, components: [{ label: "API" }], event: "final" as const };
  it("keeps the drawing but not links, pictures or web pages", () => {
    const elements = [{ type: "rectangle", link: "https://evil.example" }, { type: "image" }, { type: "embeddable" }, { type: "text", isDeleted: true }];
    expect(parseBoard({ ...drawing, elements })?.elements).toEqual([{ type: "rectangle", link: null }]);
  });
  it.each([
    null,
    {},
    { ...drawing, components: [{ label: 5 }] },
    { ...drawing, components: Array(61).fill({ label: "a" }) },
    { ...drawing, notes: ["x".repeat(201)] },
    { ...drawing, strokes: -1 },
    { ...drawing, event: "run" },
    { ...drawing, elements: "x" },
    { ...drawing, elements: [{ type: "text", text: "x".repeat(MAX_DRAWING_CHARS) }] },
  ])("rejects a malformed board (%#)", (v) => expect(parseBoard(v)).toBeNull());
  it("knows a blank board", () => {
    expect(isBlank(EMPTY_BOARD)).toBe(true);
    expect(isBlank(drawing)).toBe(false);
  });
});

describe("freeSpot", () => {
  const size = { width: 170, height: 80 };
  const view = { x: 0, y: 110, width: 540, height: 280 };
  it("never puts a new part on top of another, even when the visible board is full", () => {
    const parts: { x: number; y: number; width: number; height: number }[] = [];
    const inView = Array.from({ length: 8 }, () => {
      const { inView, ...at } = freeSpot(parts, view, size, 60);
      parts.push({ ...at, ...size });
      return inView;
    });
    const overlap = parts.some((a, i) => parts.some((b, j) => i < j && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height));
    expect(overlap).toBe(false);
    expect(inView).toEqual([true, true, true, true, false, false, false, false]);
  });
});
