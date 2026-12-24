import "@excalidraw/excalidraw/index.css";
import { exportToSvg, restoreElements } from "@excalidraw/excalidraw";
import type { BoardElement } from "@/lib/board/types";

export { CaptureUpdateAction, Excalidraw, MainMenu, convertToExcalidrawElements, exportToBlob, getSceneVersion } from "@excalidraw/excalidraw";

// Fonts come from our own server (see scripts/copy-runtimes.mjs) instead of a CDN. Read when a font is first needed.
window.EXCALIDRAW_ASSET_PATH = "/excalidraw/";

/** A saved drawing as a picture. */
export function drawingToSvg(elements: BoardElement[], dark: boolean): Promise<SVGSVGElement> {
  return exportToSvg({
    // Checked and completed by Excalidraw, so an old or damaged drawing can't break the page.
    elements: restoreElements(elements as unknown as Parameters<typeof restoreElements>[0], null),
    appState: { exportBackground: false, exportWithDarkMode: dark },
    files: null,
    exportPadding: 16,
  });
}
