// Runs a Python test program (services/voice/app/harness.py) with Pyodide. A module worker, kept between runs.
import { loadPyodide } from "/pyodide/pyodide.mjs";

const decoder = new TextDecoder();
const write = (buffer) => {
  postMessage({ type: "stdout", text: decoder.decode(buffer, { stream: true }) });
  return buffer.length;
};

const ready = loadPyodide({ indexURL: "/pyodide/" });
ready.then(
  (py) => {
    py.setStdout({ write });
    py.setStderr({ write });
    // The browser's stack is smaller than a real one, and overflowing it kills Pyodide instead of raising RecursionError.
    py.runPython("import sys\n_limit = sys.setrecursionlimit\nsys.setrecursionlimit = lambda n: _limit(min(n, 2500))");
    postMessage({ type: "ready" });
  },
  (e) => postMessage({ type: "failed", message: String(e) }),
);

onmessage = async ({ data }) => {
  const py = await ready;
  const globals = py.globals.get("dict")();
  try {
    py.runPython(data.source, { globals });
    postMessage({ type: "done" });
  } catch (e) {
    const message = e instanceof RangeError ? "Your code called itself too many times." : String(e).trim().split("\n").at(-1);
    postMessage({ type: "crashed", message });
  } finally {
    globals.destroy();
  }
};
