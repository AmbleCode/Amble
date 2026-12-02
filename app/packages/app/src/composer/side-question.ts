/** `/btw <question>` is answered out of band; it never enters the conversation timeline. */
const SIDE_QUESTION = /^\s*\/btw(?:\s+([\s\S]*))?$/u;

export function parseSideQuestionText(text: string): string | null {
  const match = SIDE_QUESTION.exec(text);
  return match ? (match[1] ?? "").trim() : null;
}

export interface SideAnswer {
  agentId: string;
  question: string;
  answer: string;
}

export function readSideAnswer(result: unknown): string | undefined {
  if (typeof result !== "object" || result === null || !("sideAnswer" in result)) return undefined;
  const { sideAnswer } = result;
  return typeof sideAnswer === "string" ? sideAnswer : undefined;
}
