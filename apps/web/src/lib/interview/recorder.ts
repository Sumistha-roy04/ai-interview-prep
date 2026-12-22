import type { InterviewConfig } from "./modes";

export type SaveStatus = "off" | "saving" | "saved" | "error";
type PendingTurn = {
  seq: number;
  speaker: "ai" | "user";
  text: string;
  startMs: number;
  endMs: number;
  questionBankId?: string;
};

/**
 * Saves the transcript of one interview through /api/interviews. If saving isn't configured
 * (no database yet) it switches itself off and the interview carries on unsaved.
 */
export class InterviewRecorder {
  private id: string | null = null;
  private token: string | null = null;
  private seq = 0;
  private t0 = 0;
  private queue: PendingTurn[] = [];
  private flushing: Promise<void> = Promise.resolve();
  status: SaveStatus = "off";

  // Wrapped so fetch is never called with the recorder as `this` (browsers throw "Illegal invocation").
  constructor(
    private onStatus: (s: SaveStatus) => void = () => {},
    private fetchImpl: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  async start(config: InterviewConfig): Promise<boolean> {
    this.t0 = Date.now();
    try {
      const res = await this.fetchImpl("/api/interviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      if (!res.ok) return this.set("off"), false;
      const body = (await res.json()) as { id: string; token: string };
      this.id = body.id;
      this.token = body.token;
      this.set("saved");
      return true;
    } catch {
      this.set("off");
      return false;
    }
  }

  /**
   * Records one turn. `startedAt` is a Date.now() timestamp; it is stored relative to the interview start.
   * `questionBankId` is the main question the turn belongs to, as the voice service reports it.
   */
  add(speaker: "ai" | "user", text: string, startedAt: number, questionBankId?: string | null, endedAt = Date.now()) {
    if (!this.id || !text.trim()) return;
    const startMs = Math.max(0, startedAt - this.t0);
    this.queue.push({
      seq: ++this.seq,
      speaker,
      text: text.slice(0, 4000),
      startMs,
      endMs: Math.max(startMs, endedAt - this.t0),
      ...(questionBankId ? { questionBankId } : {}),
    });
    this.flush();
  }

  async end(questionIds: string[] = []) {
    if (!this.id) return;
    await this.flush();
    await this.post("end", { questionIds }).catch(() => this.set("error"));
  }

  flush(): Promise<void> {
    this.flushing = this.flushing.then(async () => {
      if (!this.queue.length) return;
      const batch = this.queue.splice(0, 20);
      this.set("saving");
      try {
        await this.post("turns", { turns: batch });
        this.set(this.queue.length ? "saving" : "saved");
      } catch {
        this.queue.unshift(...batch); // retried with the next turn; the server ignores duplicate seqs
        this.set("error");
      }
    });
    return this.flushing;
  }

  private async post(path: string, body: unknown) {
    const res = await this.fetchImpl(`/api/interviews/${this.id}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-interview-token": this.token! },
      body: JSON.stringify(body),
      keepalive: true,
    });
    if (!res.ok) throw new Error(`save failed: ${res.status}`);
  }

  private set(s: SaveStatus) {
    this.status = s;
    this.onStatus(s);
  }
}
