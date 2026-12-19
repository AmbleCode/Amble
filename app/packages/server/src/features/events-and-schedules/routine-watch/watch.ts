// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  MAX_ITEM_CHARS,
  MAX_SNAPSHOT_CHARS,
  MAX_TRACKED_ITEMS,
  TRACKED_TTL_MS,
  TrackedItemSchema,
  WatchFilterSchema,
  WatchStateSchema,
  type TrackedItem,
  type WatchFilter,
  type WatchState,
} from "./contracts.js";

export type RoutineWatchReason =
  | "filtered-out"
  | "unchanged"
  | "first-run"
  | "changed"
  | "already-reported"
  | "no-new-items";

export interface EvaluateRoutineWatchInput {
  previous: WatchState;
  current: string | null;
  filter?: WatchFilter | null;
  /** TTL ledger to evaluate; defaults to previous.tracked. */
  tracked?: readonly TrackedItem[];
  now: number;
  ttlMs?: number;
}

export interface RoutineWatchEvaluation {
  shouldRunModel: boolean;
  reason: RoutineWatchReason;
  /** New or re-reported items; empty unless shouldRunModel is true. */
  items: string[];
  tracked: TrackedItem[];
  lastSnapshot: string | null;
}

const CurrentSnapshotSchema = z.string().nullable();
const NowSchema = z.number().int().nonnegative();
const TtlSchema = z.number().finite().nonnegative();
const TrackedListSchema = z.array(TrackedItemSchema).max(MAX_TRACKED_ITEMS * 8);

function clipText(text: string, maxChars: number): string {
  return text.length <= maxChars ? text : text.slice(0, maxChars);
}

export function fingerprintItem(item: string): string {
  return createHash("sha256").update(item, "utf8").digest("hex");
}

export interface NormalizedWatchSnapshot {
  /** Raw (bounded, untrimmed) text used by the pre-model filter. */
  rawText: string;
  /** Canonical sorted, unique, trimmed lines; null when empty. */
  lastSnapshot: string | null;
  items: string[];
}

export function normalizeWatchSnapshot(current: string | null): NormalizedWatchSnapshot {
  const rawText = clipText(CurrentSnapshotSchema.parse(current) ?? "", MAX_SNAPSHOT_CHARS);
  if (rawText.trim().length === 0) return { rawText, lastSnapshot: null, items: [] };
  const unique = new Set<string>();
  for (const line of rawText.split(/\r\n|\r|\n/u)) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    unique.add(clipText(trimmed, MAX_ITEM_CHARS));
  }
  const items = [...unique].sort();
  const joined = items.join("\n");
  return {
    rawText,
    items,
    lastSnapshot:
      joined.length <= MAX_SNAPSHOT_CHARS ? joined : clipText(joined, MAX_SNAPSHOT_CHARS),
  };
}

/**
 * Deterministic pre-model filter. contains is OR across its trimmed,
 * case-insensitive substring terms (any term matches); equals is a
 * case-insensitive whole-text match after outer trimming. When both are
 * present, both must pass. No filter matches everything.
 */
export function matchesWatchFilter(
  filter: WatchFilter | null | undefined,
  rawText: string,
): boolean {
  if (filter === null || filter === undefined) return true;
  const parsed = WatchFilterSchema.parse(filter);
  const haystack = rawText.toLowerCase();
  if (parsed.contains !== undefined) {
    const matched = parsed.contains.some((term) => haystack.includes(term.toLowerCase()));
    if (!matched) return false;
  }
  if (parsed.equals !== undefined) {
    if (rawText.trim().toLowerCase() !== parsed.equals.toLowerCase()) return false;
  }
  return true;
}

function compareTracked(a: TrackedItem, b: TrackedItem): number {
  if (a.lastReportedAt !== b.lastReportedAt) return b.lastReportedAt - a.lastReportedAt;
  if (a.fingerprint < b.fingerprint) return -1;
  if (a.fingerprint > b.fingerprint) return 1;
  return 0;
}

function mergeTrackedItems(
  base: readonly TrackedItem[],
  updates: readonly TrackedItem[],
): TrackedItem[] {
  const merged = new Map<string, TrackedItem>();
  for (const item of [...base, ...updates]) {
    const existing = merged.get(item.fingerprint);
    if (existing === undefined) {
      merged.set(item.fingerprint, { ...item });
      continue;
    }
    let label: string;
    if (item.lastReportedAt > existing.lastReportedAt) label = item.label;
    else if (item.lastReportedAt < existing.lastReportedAt) label = existing.label;
    else if (item.label < existing.label) label = item.label;
    else label = existing.label;
    merged.set(item.fingerprint, {
      fingerprint: item.fingerprint,
      label,
      firstSeenAt: Math.min(existing.firstSeenAt, item.firstSeenAt),
      lastReportedAt: Math.max(existing.lastReportedAt, item.lastReportedAt),
    });
  }
  return [...merged.values()];
}

function boundTrackedItems(tracked: readonly TrackedItem[]): TrackedItem[] {
  if (tracked.length <= MAX_TRACKED_ITEMS) return [...tracked];
  const keep = new Set(
    [...tracked]
      .sort(compareTracked)
      .slice(0, MAX_TRACKED_ITEMS)
      .map((item) => item.fingerprint),
  );
  return tracked.filter((item) => keep.has(item.fingerprint));
}

function pruneTrackedItems(
  tracked: readonly TrackedItem[],
  now: number,
  ttlMs: number,
): TrackedItem[] {
  const merged = mergeTrackedItems(tracked, []);
  return boundTrackedItems(merged.filter((item) => now - item.lastReportedAt < ttlMs));
}

function reportedItems(
  tracked: readonly TrackedItem[],
  items: readonly string[],
  now: number,
): TrackedItem[] {
  const updates = items.map((label) => ({
    fingerprint: fingerprintItem(label),
    label,
    firstSeenAt: now,
    lastReportedAt: now,
  }));
  return boundTrackedItems(mergeTrackedItems(tracked, updates));
}

export function evaluateRoutineWatch(input: EvaluateRoutineWatchInput): RoutineWatchEvaluation {
  const previous = WatchStateSchema.parse(input.previous);
  const now = NowSchema.parse(input.now);
  const ttlMs = input.ttlMs === undefined ? TRACKED_TTL_MS : TtlSchema.parse(input.ttlMs);
  const filter =
    input.filter === null || input.filter === undefined
      ? null
      : WatchFilterSchema.parse(input.filter);
  const trackedInput =
    input.tracked === undefined ? previous.tracked : TrackedListSchema.parse(input.tracked);
  const normalized = normalizeWatchSnapshot(input.current);
  const pruned = pruneTrackedItems(trackedInput, now, ttlMs);

  if (!matchesWatchFilter(filter, normalized.rawText)) {
    return {
      shouldRunModel: false,
      reason: "filtered-out",
      items: [],
      tracked: pruned,
      lastSnapshot: previous.lastSnapshot,
    };
  }

  if (normalized.lastSnapshot === previous.lastSnapshot) {
    return {
      shouldRunModel: false,
      reason: "unchanged",
      items: [],
      tracked: pruned,
      lastSnapshot: previous.lastSnapshot,
    };
  }

  if (previous.lastSnapshot === null && normalized.lastSnapshot !== null) {
    return {
      shouldRunModel: true,
      reason: "first-run",
      items: normalized.items,
      tracked: reportedItems(pruned, normalized.items, now),
      lastSnapshot: normalized.lastSnapshot,
    };
  }

  const reported = new Set(pruned.map((item) => item.fingerprint));
  const unreported = normalized.items.filter((item) => !reported.has(fingerprintItem(item)));

  if (unreported.length === 0) {
    return {
      shouldRunModel: false,
      reason: normalized.items.length === 0 ? "no-new-items" : "already-reported",
      items: [],
      tracked: pruned,
      lastSnapshot: normalized.lastSnapshot,
    };
  }

  return {
    shouldRunModel: true,
    reason: "changed",
    items: unreported,
    tracked: reportedItems(pruned, unreported, now),
    lastSnapshot: normalized.lastSnapshot,
  };
}
