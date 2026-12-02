import type { ProviderAccountSharingMetadata } from "./eligibility.js";

/**
 * General chat runs the tool-free Claude profile, so only a profile derived from Claude qualifies.
 * Subscription sign-ins are no longer refused for bots (owner decision, ADR-0128).
 */
export function botChatProfileQualified(
  provider: string,
  definition?: ProviderAccountSharingMetadata,
): boolean {
  void provider;
  return definition?.derivedFromProviderId === "claude";
}
