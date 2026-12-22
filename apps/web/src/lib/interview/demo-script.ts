/**
 * Scripted interviewer lines for the week 2 room demo. The real interview flow
 * (question bank, company modes, follow-ups from the LLM) replaces this in weeks 3 and 4,
 * but the shape stays: greeting, "tell me about yourself", main questions, your questions, close.
 */
export type ScriptLine = { id: string; text: string; phase: "greeting" | "intro" | "question" | "your-questions" | "close" };

export const DEMO_SCRIPT: ScriptLine[] = [
  {
    id: "greeting",
    phase: "greeting",
    text: "Hi, I'm {name}, and I'll be your interviewer today. Thanks for making the time. To start, could you tell me a little about yourself?",
  },
  {
    id: "project",
    phase: "question",
    text: "Thanks, that's helpful. Tell me about a project you're proud of. What was your role, and what was the hardest part?",
  },
  {
    id: "conflict",
    phase: "question",
    text: "Got it. Now, can you describe a time you disagreed with a teammate? How did you handle it, and what was the outcome?",
  },
  {
    id: "your-questions",
    phase: "your-questions",
    text: "Great. We're almost out of time. Do you have any questions for me?",
  },
  {
    id: "close",
    phase: "close",
    text: "Thanks so much for your time today. It was great talking with you. You'll get your feedback report shortly. Take care!",
  },
];

export function lineForTurn(turn: number, script: ScriptLine[] = DEMO_SCRIPT, name = "Maya"): ScriptLine | null {
  if (turn < 1 || turn > script.length) return null;
  const line = script[turn - 1];
  return { ...line, text: line.text.replace("{name}", name) };
}

export function isLastLine(turn: number, script: ScriptLine[] = DEMO_SCRIPT): boolean {
  return turn === script.length;
}
