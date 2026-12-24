type Box = { x: number; y: number; width: number; height: number };

const MARGIN = 10;

/**
 * The first place, reading left to right, where a new part of this size doesn't cover anything. When the visible part of
 * the board is full it carries on below, and `inView` is false.
 */
export function freeSpot(drawn: readonly Box[], view: Box, size: { width: number; height: number }, gap: number): { x: number; y: number; inView: boolean } {
  const columns = Math.max(1, Math.floor((view.width - gap) / (size.width + gap)));
  for (let i = 0; ; i++) {
    const x = view.x + gap + (i % columns) * (size.width + gap);
    const y = view.y + Math.floor(i / columns) * (size.height + gap);
    const taken = drawn.some(
      (e) => e.x < x + size.width + MARGIN && e.x + e.width > x - MARGIN && e.y < y + size.height + MARGIN && e.y + e.height > y - MARGIN,
    );
    // Always ends: there is nothing left to cover below the lowest thing drawn.
    if (!taken) return { x, y, inView: y + size.height <= view.y + view.height };
  }
}
