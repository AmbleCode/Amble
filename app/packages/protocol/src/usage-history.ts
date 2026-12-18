// Adapted from matchy233/paseo-token-tally (MIT, Copyright (c) 2026 Matchy).
// Source: shared/usage.ts. Modified for Amble's core Usage history RPC; see the
// server feature's THIRD_PARTY_NOTICES.md.
import { z } from "zod";

/** Agent CLIs whose local transcripts the daemon scans. */
export const UsageHistoryProvider = z.enum([
  "codex",
  "claude",
  "grok",
  "cursor",
  "opencode",
  "antigravity",
  "pi",
  "muse",
]);
export type UsageHistoryProvider = z.infer<typeof UsageHistoryProvider>;

export const UsageHistoryResolution = z.enum(["day", "hour"]);
export type UsageHistoryResolution = z.infer<typeof UsageHistoryResolution>;

const Count = z.number().int().nonnegative();
const Usd = z.number().nonnegative();

/** Input total = uncached + cache read + cache write. Reasoning is already inside output. */
export const UsageHistoryTokenTotals = z.object({
  uncachedInputTokens: Count,
  cachedInputTokens: Count,
  cacheCreationTokens: Count,
  outputTokens: Count,
  reasoningTokens: Count,
});
export type UsageHistoryTokenTotals = z.infer<typeof UsageHistoryTokenTotals>;

export const UsageHistoryCategoryCost = z.object({
  input: Usd,
  cacheRead: Usd,
  cacheWrite: Usd,
  output: Usd,
});
export type UsageHistoryCategoryCost = z.infer<typeof UsageHistoryCategoryCost>;

/** Usage of one model from one provider inside one time bucket. */
export const UsageHistoryBucket = z.object({
  bucket: z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2})?$/),
  provider: UsageHistoryProvider,
  model: z.string().min(1),
  project: z.string().nullable().optional(),
  agent: z.string().nullable().optional(),
  totals: UsageHistoryTokenTotals,
  costUsd: Usd,
  categoryCostUsd: UsageHistoryCategoryCost,
  /** What the cached input would have cost at the uncached input price, minus what it did cost. */
  cacheSavingsUsd: Usd,
  records: Count,
  /** Records whose model has no known price; their cost counts as 0. */
  unpricedRecords: Count,
  /** Tokens of those records alone; absent from older servers. */
  unpricedTokens: Count.optional(),
});
export type UsageHistoryBucket = z.infer<typeof UsageHistoryBucket>;

export const UsageHistoryProviderSource = z.object({
  provider: UsageHistoryProvider,
  status: z.enum(["ok", "missing", "failed"]),
  /** Distinct sessions with at least one record inside the window. */
  sessions: Count,
  scannedFiles: Count,
  message: z.string().nullable(),
  /** Hash of the store's first session file names; equal values mean the same transcript store. */
  storeId: z.string().optional(),
});
export type UsageHistoryProviderSource = z.infer<typeof UsageHistoryProviderSource>;

export const UsageHistoryPricingInfo = z.object({
  status: z.enum(["fresh", "cached", "unavailable"]),
  fetchedAt: z.string().nullable(),
  knownModels: Count,
  /** Custom prices in force on this machine; absent from older servers. */
  overrides: Count.optional(),
  /** Model mappings in force; chains that loop are not counted. Absent from older servers. */
  aliases: Count.optional(),
  /** Why this machine's custom prices and mappings were ignored. */
  overridesError: z.string().optional(),
});
export type UsageHistoryPricingInfo = z.infer<typeof UsageHistoryPricingInfo>;

export const UsageHistoryInput = z.object({
  /** Inclusive ISO instant. */
  since: z.string().datetime({ offset: true }),
  /** Exclusive ISO instant. */
  until: z.string().datetime({ offset: true }),
  resolution: UsageHistoryResolution,
  /** IANA zone used to cut buckets, e.g. "Asia/Shanghai". */
  timeZone: z.string().min(1),
  /** Ignore the scan cache and re-read every transcript. */
  refresh: z.boolean().optional(),
});
export type UsageHistoryInput = z.infer<typeof UsageHistoryInput>;

export const UsageHistoryProject = z.object({
  name: z.string(),
  root: z.string().nullable(),
  remote: z.string().nullable(),
  sessions: Count.optional(),
});
export type UsageHistoryProject = z.infer<typeof UsageHistoryProject>;

export const UsageHistoryAgent = z.object({
  title: z.string().nullable(),
  provider: z.string(),
  project: z.string().nullable(),
  workspace: z.string().nullable(),
  parentId: z.string().nullable(),
  archived: z.boolean(),
  sessions: Count.optional(),
  childSessions: Count.optional(),
});
export type UsageHistoryAgent = z.infer<typeof UsageHistoryAgent>;

export const UsageHistorySummary = z.object({
  readAt: z.string(),
  resolution: UsageHistoryResolution,
  timeZone: z.string(),
  buckets: z.array(UsageHistoryBucket),
  projects: z.record(z.string(), UsageHistoryProject).optional(),
  agents: z.record(z.string(), UsageHistoryAgent).optional(),
  outsideSessions: Count.optional(),
  sources: z.array(UsageHistoryProviderSource),
  pricing: UsageHistoryPricingInfo,
  scanDurationMs: Count,
});
export type UsageHistorySummary = z.infer<typeof UsageHistorySummary>;

/** Stable diagnostic code for a failed local usage history read on the host. */
export const USAGE_HISTORY_READ_FAILED = "USAGE_HISTORY_READ_FAILED";

export const UsageHistoryGetRequestMessageSchema = z.object({
  type: z.literal("usage.history.get.request"),
  requestId: z.string(),
  ...UsageHistoryInput.shape,
});

export const UsageHistoryGetResponseMessageSchema = z.object({
  type: z.literal("usage.history.get.response"),
  payload: z.object({
    requestId: z.string(),
    summary: UsageHistorySummary.nullable(),
    error: z.string().nullable(),
  }),
});
