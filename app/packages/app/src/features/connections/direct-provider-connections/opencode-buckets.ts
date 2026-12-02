import type { ProviderApiKeyEntry as ProviderKeyEntry } from "@getpaseo/protocol/provider-keys";

/** OpenCode Go and Zen are separate account pools even though one agent uses both. */
export const OPENCODE_ACCOUNT_BUCKETS = [
  {
    id: "opencode-go",
    keySource: "opencode-go",
    service: "opencode-go",
    label: "OpenCode Go",
  },
  {
    id: "opencode-zen",
    keySource: "opencode-zen",
    service: "opencode",
    label: "OpenCode Zen",
  },
] as const;

export type OpenCodeAccountBucket = (typeof OPENCODE_ACCOUNT_BUCKETS)[number];

export function openCodeAccountBuckets(sources: readonly string[]): OpenCodeAccountBucket[] {
  return OPENCODE_ACCOUNT_BUCKETS.filter((bucket) => sources.includes(bucket.keySource));
}

export function openCodeBucketForSource(source: string): OpenCodeAccountBucket | undefined {
  return OPENCODE_ACCOUNT_BUCKETS.find(
    (bucket) => bucket.keySource === source || bucket.service === source,
  );
}

export function openCodeKeyEntries(
  entries: readonly ProviderKeyEntry[],
  bucket: OpenCodeAccountBucket,
): ProviderKeyEntry[] {
  return entries.filter(
    (entry) => entry.kind !== "cli-account" && entry.provider === bucket.keySource,
  );
}
