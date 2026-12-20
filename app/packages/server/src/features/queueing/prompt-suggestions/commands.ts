/** Client asks for a next-prompt suggestion after a settled answer; host answers out of band. */
export const PROMPT_SUGGESTIONS_COMMAND = "/suggest-prompt";

const PROMPT_SUGGESTIONS_REQUEST = /^\s*\/suggest-prompt\s*$/u;

export function isPromptSuggestionsRequest(prompt: unknown): boolean {
  return typeof prompt === "string" && PROMPT_SUGGESTIONS_REQUEST.test(prompt);
}
