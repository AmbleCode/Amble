/** Matches the host's `features/routing/auto-restart` background-work kind and name prefix. */
export const AUTO_RESTART_KIND = "auto-restart";
const HOST_PREFIX = "Auto Restart: ";

export function findAutoRestart<T extends { kind: string }>(
  items: readonly T[] | null | undefined,
): T | null {
  return items?.find((item) => item.kind === AUTO_RESTART_KIND) ?? null;
}

/** "Auto Restart: will continue at 9:00 PM on Gemini Key" becomes the sentence to show. */
export function autoRestartText(description: string | null): string {
  let text = description ?? "";
  if (text.startsWith(HOST_PREFIX)) text = text.slice(HOST_PREFIX.length);
  if (!text) return "Will continue when the limit resets";
  return text.charAt(0).toUpperCase() + text.slice(1);
}
