import type { OAuthContentAdapter } from "./content.js";
import { GOOGLE_ADAPTER } from "./google/index.js";
import { MICROSOFT_ADAPTER } from "./microsoft/index.js";

/** Reviewed read-only adapters. A provider without one stays status-only. */
const CONTENT_ADAPTERS: readonly OAuthContentAdapter[] = [GOOGLE_ADAPTER, MICROSOFT_ADAPTER];

export function findContentAdapter(providerId: string): OAuthContentAdapter | null {
  return CONTENT_ADAPTERS.find((adapter) => adapter.providerIds.includes(providerId)) ?? null;
}

/** Operation names a provider exposes; empty means status-only. */
export function contentOperations(providerId: string): readonly string[] {
  const adapter = findContentAdapter(providerId);
  return adapter ? Object.keys(adapter.operations) : [];
}
