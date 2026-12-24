// Runs a JavaScript test program (services/voice/app/harness.py), which is written for Node. A classic worker, used
// once: like Node's vm, scripts loaded with importScripts share top-level const and class, which eval doesn't do.
const print = (text) => postMessage({ type: "stdout", text });
const show = (v) => {
  if (typeof v === "string") return v;
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
};
for (const level of ["log", "info", "warn", "error", "debug"]) console[level] = (...args) => print(args.map(show).join(" ") + "\n");

const modules = {
  fs: { writeSync: (_fd, text) => print(text) },
  vm: {
    runInThisContext(code, options) {
      if (!options) return (0, eval)(code);
      const url = URL.createObjectURL(new Blob([`${code}\n//# sourceURL=${options.filename}`], { type: "text/javascript" }));
      try {
        importScripts(url);
      } catch (e) {
        if (e instanceof SyntaxError) e.message = e.message.replace(/^Failed to execute 'importScripts'.*?: /, "");
        throw e;
      } finally {
        URL.revokeObjectURL(url);
      }
    },
  },
};
self.require = (name) => {
  if (!modules[name]) throw new Error(`Cannot find module '${name}'`);
  return modules[name];
};

onmessage = ({ data }) => {
  try {
    (0, eval)(data.source);
    postMessage({ type: "done" });
  } catch (e) {
    postMessage({ type: "crashed", message: String(e) });
  }
};
postMessage({ type: "ready" });
