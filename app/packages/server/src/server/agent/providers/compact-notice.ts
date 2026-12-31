/** Said when a provider's native compaction has no way to take what was typed after `/compact`. */
export function compactInstructionsIgnoredNotice(provider: "Codex" | "OpenCode"): string {
  return `${provider} can't take instructions with /compact, so it compacted without them.`;
}
