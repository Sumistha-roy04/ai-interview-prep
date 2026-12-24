import {
  MAX_COMPONENTS, MAX_CONNECTIONS, MAX_LABEL, MAX_NOTE, MAX_NOTES, MAX_STROKES, type BoardContent,
} from "./types";

/** The parts of an Excalidraw element this file needs. */
export type Drawn = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isDeleted?: boolean;
  /** Text elements. */
  text?: string;
  /** Set on text that belongs to a box or an arrow. */
  containerId?: string | null;
  /** Frames. */
  name?: string | null;
  /** Arrows and lines, relative to x and y. */
  points?: readonly (readonly [number, number])[];
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
  startArrowhead?: string | null;
  endArrowhead?: string | null;
};

const BOXES = new Set(["rectangle", "ellipse", "diamond", "frame"]);
/** How far from a box an arrow can end and still clearly mean that box. */
const REACH = 28;

const oneLine = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);
const area = (e: Drawn) => e.width * e.height;

function contains(outer: Drawn, inner: Drawn): boolean {
  return (
    inner.x >= outer.x && inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height
  );
}

function distance(e: Drawn, x: number, y: number): number {
  const dx = Math.max(e.x - x, 0, x - (e.x + e.width));
  const dy = Math.max(e.y - y, 0, y - (e.y + e.height));
  return Math.hypot(dx, dy);
}

const smallest = (boxes: Drawn[]): Drawn | undefined => boxes.reduce<Drawn | undefined>((a, b) => (a && area(a) <= area(b) ? a : b), undefined);

/**
 * Turns a drawing into boxes, arrows and notes. People don't draw tidily: names get typed next to a box's middle
 * instead of into it, and arrows stop short, so both are matched by position when Excalidraw hasn't linked them.
 */
export function readBoard(elements: readonly Drawn[]): BoardContent {
  const all = elements.filter((e) => !e.isDeleted);
  const texts = all.filter((e) => e.type === "text" && e.text?.trim());
  const bound = new Map(texts.flatMap((t) => (t.containerId ? [[t.containerId, t.text!] as const] : [])));
  const boxes = all.filter((e) => BOXES.has(e.type));
  const labels = new Map(boxes.map((b) => [b.id, bound.get(b.id) ?? (b.type === "frame" ? (b.name ?? "") : "")]));

  // Loose text lying in an unnamed box is its name, unless the box is a group around other boxes: then it's a title.
  const loose: Drawn[] = [];
  for (const t of texts.filter((t) => !t.containerId)) {
    const home = smallest(boxes.filter((b) => contains(b, t)));
    if (home && !labels.get(home.id)) labels.set(home.id, t.text!);
    else loose.push(t);
  }

  const lines = all.filter((e) => (e.type === "arrow" || e.type === "line") && (e.points?.length ?? 0) >= 2);
  // An arrow can also point at bare text, which makes that text a component.
  const targets = [...boxes, ...loose];
  const byId = new Map(targets.map((t) => [t.id, t]));
  const near = (x: number, y: number) => {
    const close = targets.filter((t) => distance(t, x, y) <= REACH);
    const best = Math.min(...close.map((t) => distance(t, x, y)));
    return smallest(close.filter((t) => distance(t, x, y) === best));
  };
  const linked = new Set<string>();
  const ends = lines.flatMap((l) => {
    const [first, last] = [l.points![0], l.points![l.points!.length - 1]];
    const from = byId.get(l.startBinding?.elementId ?? "") ?? near(l.x + first[0], l.y + first[1]);
    const to = byId.get(l.endBinding?.elementId ?? "") ?? near(l.x + last[0], l.y + last[1]);
    if (!from || !to || from === to) return [];
    linked.add(from.id).add(to.id);
    return [{ l, from, to }];
  });

  const nameOf = (e: Drawn) => oneLine(e.type === "text" ? e.text! : labels.get(e.id)!, MAX_LABEL);
  const inside = (e: Drawn) => {
    const group = smallest(boxes.filter((b) => b !== e && area(b) > area(e) && contains(b, e)));
    return group ? nameOf(group) : "";
  };
  const connections = ends.map(({ l, from, to }) => {
    const [atStart, atEnd] = [Boolean(l.startArrowhead), Boolean(l.endArrowhead)];
    const [source, target] = atStart && !atEnd ? [to, from] : [from, to];
    const label = oneLine(bound.get(l.id) ?? "", MAX_LABEL);
    return { source: nameOf(source), target: nameOf(target), ...(label ? { label } : {}), ...(atStart === atEnd ? { directed: false } : {}) };
  });

  return {
    components: targets
      .filter((t) => t.type !== "text" || linked.has(t.id))
      .slice(0, MAX_COMPONENTS)
      .map((t) => {
        const group = inside(t);
        return { label: nameOf(t), ...(group ? { inside: group } : {}) };
      }),
    connections: connections.slice(0, MAX_CONNECTIONS),
    notes: loose.filter((t) => !linked.has(t.id)).slice(0, MAX_NOTES).map((t) => oneLine(t.text!, MAX_NOTE)),
    strokes: Math.min(MAX_STROKES, all.filter((e) => e.type === "freedraw").length),
  };
}
