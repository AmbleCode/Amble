/**
 * The internal host flag for auto-review shadow mode (ADR-0180). Off unless the variable is exactly
 * `1`. There is no Settings entry, no wire field and no client capability: the setting stays hidden
 * until the Owner signs off the threat-model pass (ADR-0160). Takes the environment as an argument and
 * never reads ambient `process.env`.
 */
export const AUTOREVIEW_SHADOW_ENV = "AMBLE_BOT_AUTOREVIEW_SHADOW";

export function readAutoReviewShadowFlag(
  env: Readonly<Record<string, string | undefined>>,
): boolean {
  return env[AUTOREVIEW_SHADOW_ENV] === "1";
}
