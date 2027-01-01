/**
 * Carries the host's "compact at N%" setting into a provider launch, so a provider with its own
 * threshold uses it. Claude Code reads its variable directly (it can only lower the default);
 * Codex's adapter turns ours into `model_post_turn_compact_threshold_percent`.
 */
const CLAUDE_ENV = "CLAUDE_AUTOCOMPACT_PCT_OVERRIDE";
const HOST_ENV = "LYRE_AUTO_COMPACT_PERCENT";

export function autoCompactEnv(percent: number): Record<string, string> {
  if (!percent) return {};
  return { [CLAUDE_ENV]: String(percent), [HOST_ENV]: String(percent) };
}

export function readAutoCompactPercent(
  env: Record<string, string> | undefined,
): number | undefined {
  const percent = Number(env?.[HOST_ENV]);
  return percent > 0 ? percent : undefined;
}
