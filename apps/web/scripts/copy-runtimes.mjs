// Puts the files Pyodide, MediaPipe and Excalidraw load at run time under public/, so they work without a CDN.
import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const { resolve } = createRequire(import.meta.url);

function copy(from, name, files) {
  const to = join(import.meta.dirname, "..", "public", name);
  mkdirSync(to, { recursive: true });
  for (const file of files) cpSync(join(from, file), join(to, file));
}

copy(dirname(resolve("pyodide/package.json")), "pyodide", [
  "pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "pyodide-lock.json", "python_stdlib.zip",
]);
copy(dirname(resolve("@mediapipe/tasks-vision")), "mediapipe", [
  "vision_bundle.mjs", "wasm/vision_wasm_module_internal.js", "wasm/vision_wasm_module_internal.wasm",
]);

// Excalidraw's fonts, except Xiaolai: 13 MB of Chinese characters, still loaded from a CDN if someone types them.
const excalidraw = join(dirname(resolve("@excalidraw/excalidraw")), "fonts");
cpSync(excalidraw, join(import.meta.dirname, "..", "public", "excalidraw", "fonts"), {
  recursive: true,
  filter: (from) => !from.includes("Xiaolai"),
});
