import type { z } from "zod";

// COMPAT(migratedFeatures): the previous-release response shapes the host keeps so a plugin's
// answer is checked before it reaches a client that parses it with these exact schemas. Empty since
// OmniRoute was removed (ADR-0246); add an entry when a feature moves to a plugin.
const SCHEMAS: Readonly<Record<string, z.ZodType<{ type: string; payload: unknown }>>> = {};

/**
 * The checked response for a moved feature's answer, or undefined when it does not match the
 * retained schema. Unknown response types are refused: the host only forwards shapes it knows.
 */
export function parseLegacyResponse(
  responseType: string,
  payload: Record<string, unknown>,
): { type: string; payload: unknown } | undefined {
  const parsed = SCHEMAS[responseType]?.safeParse({ type: responseType, payload });
  return parsed?.success ? parsed.data : undefined;
}
