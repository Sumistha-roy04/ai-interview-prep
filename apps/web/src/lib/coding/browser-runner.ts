/** What a run printed and how it stopped. The voice service reads the test results out of `stdout`. */
export type LocalRun = { status: "finished" | "timeout" | "crashed" | "failed"; stdout: string; message: string };
export type LocalLanguage = "python" | "javascript";

const RUN_LIMIT_MS = 8000;
const LOAD_LIMIT_MS = 30_000; // Python is about 13 MB the first time, then cached
const MAX_STDOUT = 200_000;

/**
 * Runs Python and JavaScript test programs in a web worker on the candidate's own computer: instant, free, and an
 * endless loop only costs a worker. Python's worker is kept warm, because starting it takes a few seconds.
 */
export class BrowserRunner {
  private python: { worker: Worker; ready: Promise<boolean> } | null = null;

  constructor(private readonly runLimitMs = RUN_LIMIT_MS) {}

  /** Starts loading Python, so the first run doesn't wait for it. */
  warmUp() {
    this.python ??= start("python");
  }

  async run(language: LocalLanguage, source: string): Promise<LocalRun> {
    if (language === "python") this.warmUp();
    const slot = language === "python" ? this.python! : start("javascript");
    const drop = () => {
      slot.worker.terminate();
      if (this.python === slot) this.python = null;
    };
    if (!(await slot.ready)) {
      drop();
      return { status: "failed", stdout: "", message: "" };
    }
    const result = await new Promise<LocalRun>((resolve) => {
      let stdout = "";
      const finish = (status: LocalRun["status"], message = "") => {
        clearTimeout(timer);
        resolve({ status, stdout, message });
      };
      const timer = setTimeout(() => finish("timeout"), this.runLimitMs);
      slot.worker.onmessage = ({ data }) => {
        if (data.type === "stdout") {
          stdout += data.text;
          if (stdout.length > MAX_STDOUT) finish("crashed", "Your code printed too much.");
        } else if (data.type === "done") finish("finished");
        else finish("crashed", data.message);
      };
      slot.worker.onerror = (e) => finish("crashed", e.message);
      slot.worker.postMessage({ source });
    });
    if (language === "javascript" || result.status !== "finished") drop();
    return { ...result, stdout: result.stdout.slice(0, MAX_STDOUT) };
  }

  dispose() {
    this.python?.worker.terminate();
    this.python = null;
  }
}

function start(language: LocalLanguage): { worker: Worker; ready: Promise<boolean> } {
  const worker = new Worker(`/runner/${language}.js`, { type: language === "python" ? "module" : "classic" });
  const ready = new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), LOAD_LIMIT_MS);
    const settle = (ok: boolean) => {
      clearTimeout(timer);
      resolve(ok);
    };
    worker.onmessage = ({ data }) => settle(data.type === "ready");
    worker.onerror = () => settle(false);
  });
  return { worker, ready };
}
