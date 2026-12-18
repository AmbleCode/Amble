/** OpenCode Go and Zen are separate account pools even though one agent uses both. */
const OPENCODE_ACCOUNT_BUCKETS = [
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

export function openCodeBucketForSource(source: string) {
  return OPENCODE_ACCOUNT_BUCKETS.find(
    (bucket) => bucket.keySource === source || bucket.service === source,
  );
}
