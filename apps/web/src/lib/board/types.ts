/** What can be read from a whiteboard without looking at it. Mirrors Board in services/voice/app/whiteboard.py. */
export type BoardContent = {
  /** Boxes; an empty label means nobody has named it. `inside`: the bigger box it's drawn in. */
  components: { label: string; inside?: string }[];
  /** `directed` is false for a plain line or an arrow at both ends. */
  connections: { source: string; target: string; label?: string; directed?: boolean }[];
  /** Text that isn't on a box or an arrow. */
  notes: string[];
  /** Freehand strokes, which only a picture shows. */
  strokes: number;
};

/** One Excalidraw element, as saved. Only Excalidraw itself looks inside. */
export type BoardElement = { type: string; [key: string]: unknown };

/** The board at one moment. Saved with the transcript turn it belongs to (turns.board_snapshot). */
export type BoardSnapshot = BoardContent & {
  /** Set on the turn the app adds at the end, which isn't something the candidate said. */
  event?: "final";
  /** How the interviewer last read the drawing itself. */
  seen?: string;
  /** The drawing, on the final snapshot only. */
  elements?: BoardElement[];
};

export const EMPTY_BOARD: BoardContent = { components: [], connections: [], notes: [], strokes: 0 };

export const MAX_LABEL = 80;
export const MAX_NOTE = 200;
export const MAX_COMPONENTS = 60;
export const MAX_CONNECTIONS = 100;
export const MAX_NOTES = 30;
export const MAX_STROKES = 10_000;
export const MAX_SEEN = 600;
/** The final drawing as JSON. A busy board is about 60,000; very long handwriting can be more. */
export const MAX_DRAWING_CHARS = 400_000;

/** Pictures and web pages aren't part of a design, and could load something from elsewhere. */
const DRAWN = new Set(["rectangle", "diamond", "ellipse", "arrow", "line", "freedraw", "text", "frame"]);

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const isShort = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;

export function isBlank(b: BoardContent): boolean {
  return !b.components.length && !b.connections.length && !b.notes.length && !b.strokes;
}

/** The elements that may be saved and drawn again, without links. Null if there's too much or it isn't a drawing. */
export function parseElements(v: unknown): BoardElement[] | null {
  if (!Array.isArray(v)) return null;
  const elements = v
    .filter((e): e is BoardElement => isObject(e) && typeof e.type === "string" && DRAWN.has(e.type) && e.isDeleted !== true)
    .map((e) => ({ ...e, link: null }));
  return JSON.stringify(elements).length <= MAX_DRAWING_CHARS ? elements : null;
}

/** Validates a snapshot from the browser or the database. Null if it's malformed. */
export function parseBoard(v: unknown): BoardSnapshot | null {
  if (!isObject(v)) return null;
  const { components, connections, notes, strokes, event, seen, elements } = v;
  if (!Array.isArray(components) || components.length > MAX_COMPONENTS) return null;
  if (!Array.isArray(connections) || connections.length > MAX_CONNECTIONS) return null;
  if (!Array.isArray(notes) || notes.length > MAX_NOTES || !notes.every((n) => isShort(n, MAX_NOTE))) return null;
  if (!Number.isInteger(strokes) || (strokes as number) < 0 || (strokes as number) > MAX_STROKES) return null;
  if (event !== undefined && event !== "final") return null;
  if (seen !== undefined && !isShort(seen, MAX_SEEN)) return null;
  const out: BoardSnapshot = { components: [], connections: [], notes: notes as string[], strokes: strokes as number };
  for (const c of components) {
    if (!isObject(c) || !isShort(c.label, MAX_LABEL) || (c.inside !== undefined && !isShort(c.inside, MAX_LABEL))) return null;
    out.components.push({ label: c.label, ...(c.inside ? { inside: c.inside } : {}) });
  }
  for (const c of connections) {
    if (!isObject(c) || !isShort(c.source, MAX_LABEL) || !isShort(c.target, MAX_LABEL)) return null;
    if (c.label !== undefined && !isShort(c.label, MAX_LABEL)) return null;
    out.connections.push({
      source: c.source, target: c.target,
      ...(c.label ? { label: c.label } : {}),
      ...(c.directed === false ? { directed: false } : {}),
    });
  }
  if (event) out.event = event;
  if (seen) out.seen = seen as string;
  if (elements !== undefined) {
    const parsed = parseElements(elements);
    if (!parsed) return null;
    out.elements = parsed;
  }
  return out;
}
