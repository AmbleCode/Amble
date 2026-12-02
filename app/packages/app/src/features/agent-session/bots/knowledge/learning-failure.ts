const HOST_CODE = /^SONG_[A-Z_]+$/;

export const LEARNING_UNAVAILABLE_CODE = "SONG_LEARNING_UNAVAILABLE";

/** Host and client failures carry a stable `SONG_*` code as the error message; anything else is unavailable. */
export function learningFailureCode(error: unknown): string {
  return error instanceof Error && HOST_CODE.test(error.message)
    ? error.message
    : LEARNING_UNAVAILABLE_CODE;
}

type Translate = (key: string) => string;

/** Names what the person can act on. The host reports `*_DENIED` for owner, capability and agent checks alike. */
export function learningLoadFailureMessage(error: unknown, t: Translate): string {
  const code = learningFailureCode(error);
  if (code === "SONG_LEARNING_DENIED" || code === "SONG_KNOWLEDGE_DENIED") {
    return `${t(
      "Learning is not available for this assistant from this device. It needs full owner access to this computer, and the assistant must be set up on it.",
    )} (${code})`;
  }
  return `${t("Could not load learning setup.")} (${code})`;
}
