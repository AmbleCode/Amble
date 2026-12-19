/** Client asks for draft continuations and completions while the user pauses typing; host answers out of band. */
export const DRAFT_GUESSES_PREFIX = "/guess-draft ";
export const MIN_DRAFT_GUESS_CHARS = 3;
export const MAX_DRAFT_GUESS_CHARS = 2000;

const DRAFT_GUESSES_REQUEST = /^\s*\/guess-draft(?:[ \t\r\n]([\s\S]*))?$/u;

export function parseDraftGuessesRequest(prompt: unknown): string | undefined {
  if (typeof prompt !== "string") return undefined;
  const match = DRAFT_GUESSES_REQUEST.exec(prompt);
  if (!match) return undefined;
  const draft = match[1] ?? "";
  if (draft.trim().length < MIN_DRAFT_GUESS_CHARS || [...draft].length > MAX_DRAFT_GUESS_CHARS) {
    throw new Error("DRAFT_GUESSES_INVALID");
  }
  return draft;
}
