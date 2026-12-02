/**
 * COMPAT(ambleAiRemoved): hosted Amble AI was removed on 2026-11-17. A saved selection that
 * still names it (a session config, an MCP create request or a schedule's `new-agent` target)
 * resolves to the host's default provider with a visible notice. It is never an error and the
 * saved record is not rewritten: only the new chat starts on the fallback. Remove after 2027-06-30.
 *
 * COMPAT(omniroute): OmniRoute was removed on 2026-11-25 (ADR-0246) and is handled the same way:
 * a saved `omniroute` selection starts the new chat on the default provider. Remove after 2027-06-01.
 */
import { normalizeLyreWireProviderId } from "@getpaseo/protocol/lyre-wire-names";

/** Provider ids that named the removed hosted provider. `lyre-ai` is the v0.1.11 spelling. */
const REMOVED_HOSTED_PROVIDER_IDS: ReadonlySet<string> = new Set([
  "amble-ai",
  "lyre-ai",
  "omniroute",
]);

export const REMOVED_HOSTED_PROVIDER_NOTICE =
  "The provider you chose (hosted Amble AI or OmniRoute) is no longer available. This chat started on your default provider instead. Pick a provider or add your own key in Settings.";

export function isRemovedHostedProvider(provider: string | undefined | null): boolean {
  return (
    typeof provider === "string" &&
    REMOVED_HOSTED_PROVIDER_IDS.has(normalizeLyreWireProviderId(provider))
  );
}

interface SnapshotEntryLike {
  provider: string;
  status?: string;
  enabled?: boolean;
  preferredDefault?: boolean;
}

/** The ready, enabled provider a removed hosted selection falls back to; null when none is ready. */
export function pickFallbackProvider(entries: readonly SnapshotEntryLike[]): string | null {
  const usable = entries.filter(
    (entry) =>
      entry.status === "ready" &&
      entry.enabled !== false &&
      !isRemovedHostedProvider(entry.provider),
  );
  return (usable.find((entry) => entry.preferredDefault) ?? usable[0])?.provider ?? null;
}
