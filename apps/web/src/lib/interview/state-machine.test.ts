import { describe, expect, it } from "vitest";
import { initialMachine, interviewReducer, thinkingDelayMs, type InterviewEvent, type InterviewMachine } from "./state-machine";

const run = (events: InterviewEvent["type"][], from: InterviewMachine = initialMachine) =>
  events.reduce((m, type) => interviewReducer(m, { type } as InterviewEvent), from);

describe("interviewReducer", () => {
  it("runs a full turn: greet, listen, think, reply", () => {
    expect(run(["JOIN"]).state).toBe("speaking");
    expect(run(["JOIN", "SPEECH_END"]).state).toBe("listening");
    const answered = run(["JOIN", "SPEECH_END", "USER_START"]);
    expect(answered).toMatchObject({ state: "listening", userSpeaking: true, userHasAnswered: true });
    expect(run(["JOIN", "SPEECH_END", "USER_START", "USER_STOP"]).state).toBe("thinking");
    const replied = run(["JOIN", "SPEECH_END", "USER_START", "USER_STOP", "REPLY_READY"]);
    expect(replied).toMatchObject({ state: "speaking", turn: 2 });
  });

  it("does not reply to silence", () => {
    const m = run(["JOIN", "SPEECH_END", "USER_STOP"]);
    expect(m.state).toBe("listening");
  });

  it("treats talking over the interviewer as a barge-in", () => {
    const m = run(["JOIN", "USER_START"]);
    expect(m).toMatchObject({ state: "listening", interrupted: true, userHasAnswered: true });
  });

  it("goes back to listening if the candidate resumes while it is thinking", () => {
    expect(run(["JOIN", "SPEECH_END", "USER_START", "USER_STOP", "USER_START"]).state).toBe("listening");
  });

  it("lets the interviewer speak up while the candidate is coding quietly", () => {
    expect(run(["JOIN", "SPEECH_END", "REPLY_READY"])).toMatchObject({ state: "speaking", turn: 2 });
    const aloud = run(["JOIN", "SPEECH_END", "USER_START", "USER_PAUSE"]);
    expect(aloud).toMatchObject({ state: "listening", userSpeaking: false });
    expect(run(["USER_STOP"], aloud).state).toBe("listening");
  });

  it("ignores everything after END", () => {
    const ended = run(["JOIN", "END"]);
    expect(ended.state).toBe("ended");
    expect(run(["JOIN", "SPEECH_END"], ended)).toBe(ended);
  });

  it("ignores events that don't apply", () => {
    expect(run(["SPEECH_END", "USER_STOP", "REPLY_READY"])).toEqual(initialMachine);
  });
});

describe("thinkingDelayMs", () => {
  it("stays between 300 and 600 ms", () => {
    expect(thinkingDelayMs(() => 0)).toBe(300);
    expect(thinkingDelayMs(() => 0.999)).toBeLessThanOrEqual(600);
  });
});
