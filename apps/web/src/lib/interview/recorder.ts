import type { BoardSnapshot } from "@/lib/board/types";
import type { BodyReport } from "@/lib/body/types";
import type { CodeSnapshot } from "@/lib/coding/types";
import { parseEvaluation, type Evaluation } from "@/lib/report/types";
import type { VoiceReport } from "@/lib/voice/delivery";
import type { InterviewConfig } from "./modes";

export type SaveStatus = "off" | "saving" | "saved" | "error";
type PendingTurn = {
  seq: number;
  speaker: "ai" | "user";
  text: string;
  startMs: number;
  endMs: number;
  questionBankId?: string;
  code?: CodeSnapshot;
  board?: BoardSnapshot;
};
/** What was in the shared editor or on the whiteboard when a turn happened. */
export type Work = Pick<PendingTurn, "code" | "board">;

/** Why an analysis couldn't be made just now. `quota`: the model's free daily allowance is used up. */
export class EvaluationError extends Error {
  constructor(
    readonly kind: "quota" | "unavailable",
    readonly retryAfterS: number | null = null,
  ) {
    super(kind);
  }
}

/**
 * Saves the transcript of one interview through /api/interviews. If saving isn't configured
 * (no database yet) it switches itself off and the interview carries on unsaved.
 */
export class InterviewRecorder {
  private id: string | null = null;
  private token: string | null = null;
  private owned = false;
  private seq = 0;
  /** When the interview began; every turn's time counts from here. */
  readonly t0 = Date.now();
  private queue: PendingTurn[] = [];
  private log: PendingTurn[] = []; // the whole interview, so it can be analysed even when saving is off
  private config: InterviewConfig | null = null;
  private questionIds: string[] = [];
  private body: BodyReport | null = null;
  private voice: VoiceReport | null = null;
  private starting: Promise<unknown> = Promise.resolve();
  private markEnded!: () => void;
  private readonly ended = new Promise<void>((resolve) => (this.markEnded = resolve));
  private evaluation: Promise<Evaluation> | null = null;
  private flushing: Promise<void> = Promise.resolve();
  status: SaveStatus = "off";

  // Wrapped so fetch is never called with the recorder as `this` (browsers throw "Illegal invocation").
  constructor(
    private onStatus: (s: SaveStatus) => void = () => {},
    private fetchImpl: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  /** Whether the interview is saved to an account, so its analysis can be opened (or made) later. */
  get canReopen(): boolean {
    return this.owned && this.queue.length === 0;
  }

  /** The saved interview's id once it has ended, or null when it isn't saved to an account. */
  async savedId(): Promise<string | null> {
    await this.ended;
    return this.owned ? this.id : null;
  }

  start(config: InterviewConfig): Promise<boolean> {
    this.config = config;
    const started = this.create(config);
    this.starting = started;
    return started;
  }

  private async create(config: InterviewConfig): Promise<boolean> {
    try {
      const res = await this.fetchImpl("/api/interviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      if (!res.ok) return this.turnOff();
      const body = (await res.json()) as { id: string; token: string; owned?: boolean };
      this.id = body.id;
      this.owned = body.owned === true;
      this.token = body.token;
      this.set("saved");
      void this.flush(); // turns recorded while the session was being created
      return true;
    } catch {
      return this.turnOff();
    }
  }

  private turnOff(): false {
    this.queue = [];
    this.set("off");
    return false;
  }

  /**
   * Records one turn. `startedAt` is a Date.now() timestamp; it is stored relative to the interview start.
   * `questionBankId` is the main question the turn belongs to, as the voice service reports it.
   */
  add(speaker: "ai" | "user", text: string, startedAt: number, questionBankId?: string | null, work: Work = {}, endedAt = Date.now()) {
    if (!text.trim()) return;
    const startMs = Math.max(0, startedAt - this.t0);
    const turn: PendingTurn = {
      seq: ++this.seq,
      speaker,
      text: text.slice(0, 4000),
      startMs,
      endMs: Math.max(startMs, endedAt - this.t0),
      ...(questionBankId ? { questionBankId } : {}),
      ...work,
    };
    this.log.push(turn);
    this.queue.push(turn);
    void this.flush();
  }

  async end(questionIds: string[] = [], body: BodyReport | null = null, voice: VoiceReport | null = null) {
    this.questionIds = questionIds;
    this.body = body;
    this.voice = voice;
    await this.starting;
    if (this.id) {
      await this.flush();
      await this.post("end", { questionIds, body, voice }).catch(() => this.set("error"));
    }
    this.markEnded();
  }

  /** Scores the interview once it has ended. Safe to call twice: a running or finished analysis is reused. */
  evaluate(): Promise<Evaluation> {
    this.evaluation ??= this.requestEvaluation().catch((e) => {
      this.evaluation = null; // let the candidate try again
      throw e;
    });
    return this.evaluation;
  }

  private async requestEvaluation(): Promise<Evaluation> {
    await this.ended;
    // The saved transcript is the source of truth; send ours only when it didn't all reach the database.
    const saved = this.id !== null && this.queue.length === 0;
    const res = await this.fetchImpl(saved ? `/api/interviews/${this.id}/report` : "/api/report", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(saved ? { "x-interview-token": this.token! } : {}) },
      ...(saved ? {} : { body: JSON.stringify({ config: this.config, questionIds: this.questionIds, turns: this.log }) }),
    }).catch(() => {
      throw new EvaluationError("unavailable");
    });
    const evaluation = await readEvaluation(res);
    // An unsaved interview's camera and voice numbers never went to the server.
    return evaluation.scored ? { ...evaluation, body: evaluation.body ?? this.body, voice: evaluation.voice ?? this.voice } : evaluation;
  }

  flush(): Promise<void> {
    this.flushing = this.flushing.then(async () => {
      while (this.id && this.queue.length) {
        const batch = this.queue.splice(0, 20);
        this.set("saving");
        try {
          await this.post("turns", { turns: batch });
          this.set(this.queue.length ? "saving" : "saved");
        } catch {
          this.queue.unshift(...batch); // retried with the next turn; the server ignores duplicate seqs
          this.set("error");
          return;
        }
      }
    });
    return this.flushing;
  }

  private async post(path: string, body: unknown) {
    const payload = JSON.stringify(body);
    const res = await this.fetchImpl(`/api/interviews/${this.id}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-interview-token": this.token! },
      body: payload,
      // Lets the last turns finish saving after the page closes. Browsers refuse it above 64 KB, which code and drawings can reach.
      keepalive: payload.length < 20_000,
    });
    if (!res.ok) throw new Error(`save failed: ${res.status}`);
  }

  private set(s: SaveStatus) {
    this.status = s;
    this.onStatus(s);
  }
}

/** Reads a report endpoint's reply, turning failures into something the page can explain. */
export async function readEvaluation(res: Response): Promise<Evaluation> {
  const body: unknown = await res.json().catch(() => null);
  const evaluation = res.ok ? parseEvaluation(body) : null;
  if (evaluation) return evaluation;
  const retry = (body as { retryAfterS?: unknown } | null)?.retryAfterS;
  throw new EvaluationError(res.status === 429 ? "quota" : "unavailable", typeof retry === "number" ? retry : null);
}
