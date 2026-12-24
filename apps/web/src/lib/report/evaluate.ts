import "server-only";
import { isBlank, type BoardSnapshot } from "@/lib/board/types";
import type { TurnInput } from "@/lib/interview/persistence";
import type { ResumeQuestionContext } from "@/lib/resume/questions";
import { voiceService } from "@/lib/voice/service";
import { parseEvaluation, type Evaluation } from "./types";

export type EvaluationInput = {
  company: string;
  round: string;
  difficulty: number;
  persona: string;
  language: string;
  questionIds: string[];
  turns: TurnInput[];
  /** Questions that aren't in the bank, such as those written from a resume. */
  questionContext?: ResumeQuestionContext[];
};

export type EvaluationResult =
  | { ok: true; evaluation: Evaluation }
  | { ok: false; error: "quota"; retryAfterS: number | null }
  | { ok: false; error: "unavailable" };

/** Sends a finished transcript to the voice service, which holds the model key, and returns the scores. */
export async function evaluateInterview(input: EvaluationInput): Promise<EvaluationResult> {
  try {
    const res = await voiceService("/evaluate", {
      company: input.company,
      round: input.round,
      difficulty: input.difficulty,
      persona: input.persona,
      language: input.language,
      question_ids: input.questionIds.slice(0, 10),
      question_context: input.questionContext ?? [],
      turns: input.turns.map((t) => ({
        seq: t.seq,
        speaker: t.speaker,
        text: t.text,
        start_ms: t.startMs,
        end_ms: t.endMs,
        question_id: t.questionBankId ?? null,
        code: t.code ?? null,
        board: t.board ? withoutDrawing(t.board) : null,
      })),
    });
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after"));
      return { ok: false, error: "quota", retryAfterS: wait > 0 ? wait : null };
    }
    const evaluation = res.ok ? parseEvaluation(await res.json()) : null;
    if (evaluation?.scored) {
      // The voice service judges the board from its contents; the drawing itself stays here.
      const last = input.turns.findLast((t) => t.board?.event === "final")?.board;
      if (last?.elements && !isBlank(last)) evaluation.board = { review: evaluation.board?.review ?? null, elements: last.elements };
    }
    if (evaluation) return { ok: true, evaluation };
    console.error(`evaluation failed: voice service replied ${res.status}`);
  } catch (e) {
    console.error("evaluation failed:", e);
  }
  return { ok: false, error: "unavailable" };
}

function withoutDrawing(board: BoardSnapshot) {
  return { ...board, elements: undefined };
}

export function evaluationResponse(result: EvaluationResult): Response {
  if (result.ok) return Response.json(result.evaluation);
  if (result.error === "quota") {
    return Response.json({ error: "quota", retryAfterS: result.retryAfterS }, { status: 429 });
  }
  return Response.json({ error: "unavailable" }, { status: 502 });
}
