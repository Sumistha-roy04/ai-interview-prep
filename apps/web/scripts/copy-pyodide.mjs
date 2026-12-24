// Puts the files Pyodide loads at run time under public/, so Python runs in the browser without a CDN.
import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const from = dirname(createRequire(import.meta.url).resolve("pyodide/package.json"));
const to = join(import.meta.dirname, "..", "public", "pyodide");
mkdirSync(to, { recursive: true });
for (const file of ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "pyodide-lock.json", "python_stdlib.zip"]) {
  cpSync(join(from, file), join(to, file));
}
