/** A rewind refusal as words: the host prefixes each with a code that is not for people. */
export function plainRewindError(message: string): string {
  return (
    message.replace(/^REWIND_[A-Z_]+(?::\s*|$)/, "") ||
    "Amble cannot check the files for this chat."
  );
}
