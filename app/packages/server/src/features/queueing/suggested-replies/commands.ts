/** Client asks for suggested replies after a settled answer; the host answers out of band. */
export const SUGGESTED_REPLIES_COMMAND = "/suggest-replies";
const SUGGESTED_REPLIES = /^\s*\/suggest-replies\s*$/u;

export function isSuggestedRepliesRequest(prompt: unknown): boolean {
  return typeof prompt === "string" && SUGGESTED_REPLIES.test(prompt);
}
