/**
 * Provider-history sync matches prompts by their provider id and rejects a history with a prompt
 * that has none. Some providers record a prompt without one. Such a prompt is named by the turn it
 * belongs to and its place in that turn, so every read of the same history gives it the same id.
 */
export class SyntheticPromptIds {
  private readonly counts = new Map<string, number>();

  /** The id for the next prompt without one in `turnId`. */
  next(turnId: string): string {
    const index = this.counts.get(turnId) ?? 0;
    this.counts.set(turnId, index + 1);
    return `${turnId}:prompt:${index}`;
  }
}
