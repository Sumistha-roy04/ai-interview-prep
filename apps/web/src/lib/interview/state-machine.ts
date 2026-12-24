/**
 * Interviewer turn-taking state machine.
 *
 *   idle ──JOIN──▶ speaking (greeting)
 *   speaking ──SPEECH_END──▶ listening
 *   listening ──USER_START──▶ listening (userSpeaking = true, avatar nods)
 *   listening ──USER_STOP──▶ thinking          (only after the user actually said something)
 *   thinking ──REPLY_READY──▶ speaking
 *   listening ──REPLY_READY──▶ speaking        (the interviewer speaks up unprompted: a hint, a time check)
 *   listening ──USER_PAUSE──▶ listening        (thinking aloud while coding; no reply is coming)
 *   speaking ──USER_START (barge-in)──▶ listening
 *   any ──END──▶ ended
 *
 * It is a pure reducer so the room UI, the avatar and (week 3) the voice agent share one source of truth.
 */
export type InterviewerState = "idle" | "speaking" | "listening" | "thinking" | "ended";

export type InterviewEvent =
  | { type: "JOIN" }
  | { type: "SPEECH_END" }
  | { type: "USER_START" }
  | { type: "USER_STOP" }
  | { type: "USER_PAUSE" }
  | { type: "REPLY_READY" }
  | { type: "END" };

export type InterviewMachine = {
  state: InterviewerState;
  /** True while voice activity is detected from the candidate's mic. */
  userSpeaking: boolean;
  /** Whether the candidate has spoken since the interviewer last finished talking. */
  userHasAnswered: boolean;
  /** Set when the candidate interrupted the interviewer; the UI uses it to stop audio. */
  interrupted: boolean;
  turn: number;
};

export const initialMachine: InterviewMachine = {
  state: "idle",
  userSpeaking: false,
  userHasAnswered: false,
  interrupted: false,
  turn: 0,
};

export function interviewReducer(m: InterviewMachine, e: InterviewEvent): InterviewMachine {
  if (m.state === "ended") return m;
  if (e.type === "END") return { ...m, state: "ended", userSpeaking: false };

  switch (m.state) {
    case "idle":
      return e.type === "JOIN" ? { ...m, state: "speaking", turn: 1, interrupted: false } : m;

    case "speaking":
      if (e.type === "SPEECH_END") return { ...m, state: "listening", userHasAnswered: false, interrupted: false };
      if (e.type === "USER_START")
        return { ...m, state: "listening", userSpeaking: true, userHasAnswered: true, interrupted: true };
      return m;

    case "listening":
      if (e.type === "USER_START") return { ...m, userSpeaking: true, userHasAnswered: true };
      if (e.type === "USER_PAUSE") return { ...m, userSpeaking: false, userHasAnswered: false };
      if (e.type === "REPLY_READY") return { ...m, state: "speaking", turn: m.turn + 1, userSpeaking: false, interrupted: false };
      if (e.type === "USER_STOP")
        return m.userHasAnswered ? { ...m, state: "thinking", userSpeaking: false } : { ...m, userSpeaking: false };
      return m;

    case "thinking":
      if (e.type === "REPLY_READY") return { ...m, state: "speaking", turn: m.turn + 1, interrupted: false };
      if (e.type === "USER_START") return { ...m, state: "listening", userSpeaking: true };
      return m;
  }
}

/** A short "thinking" beat before replying (300 to 600 ms) hides model latency and feels human. */
export function thinkingDelayMs(random: () => number = Math.random): number {
  return Math.round(300 + random() * 300);
}
