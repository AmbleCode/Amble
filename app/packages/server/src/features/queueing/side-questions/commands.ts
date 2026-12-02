export function parseSideQuestion(prompt: unknown): string | undefined {
  if (typeof prompt !== "string") return undefined;
  const match = /^\s*\/btw(?:\s+([\s\S]*))?$/u.exec(prompt);
  if (!match) return undefined;
  const question = (match[1] ?? "").trim();
  if (!question || question.length > 4000) throw new Error("SIDE_QUESTION_INVALID");
  return question;
}
