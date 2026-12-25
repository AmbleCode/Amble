import type { ManagedWorktreeEntry } from "@getpaseo/protocol/messages";
import { formatTimeAgo } from "@/utils/time";

export const DEFAULT_KEEP_COUNT = 15;
export const MAX_KEEP_COUNT = 100_000;

const SIZE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/** "-" when the size is unknown; otherwise a short size such as "1.4 GB". */
export function formatWorktreeSize(bytes: number | null | undefined): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) return "-";
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < SIZE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 10 ? 0 : 1;
  return `${value.toFixed(digits)} ${SIZE_UNITS[unit]}`;
}

/** Relative last-use text, or null when the host has no usable timestamp. */
export function formatWorktreeLastUsed(
  lastUsedAt: string | null,
  now: Date = new Date(),
): string | null {
  if (!lastUsedAt) return null;
  const date = new Date(lastUsedAt);
  if (Number.isNaN(date.getTime())) return null;
  return formatTimeAgo(date, now);
}

/** A positive whole number up to the schema limit, or null for anything else. */
export function parseKeepCount(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_KEEP_COUNT) return null;
  return value;
}

export interface WorktreeRowViewModel {
  key: string;
  path: string;
  /** Repository, with the branch after a slash when there is one. */
  title: string;
  /** The owning chat's title; null means the row shows "No chat". */
  ownerTitle: string | null;
  ownedByLiveChat: boolean;
  /** Null when the last use is unknown. */
  lastUsed: string | null;
  size: string;
  canRemove: boolean;
  /** Shown beside a disabled Remove; null when removal is allowed. */
  disabledReason: string | null;
}

export function buildWorktreeRow(
  entry: ManagedWorktreeEntry,
  now: Date = new Date(),
): WorktreeRowViewModel {
  const ownerTitle = entry.ownerTitle?.trim() ? entry.ownerTitle.trim() : null;
  return {
    key: entry.path,
    path: entry.path,
    title: entry.branch ? `${entry.repoName} / ${entry.branch}` : entry.repoName,
    ownerTitle,
    ownedByLiveChat: entry.ownedByLiveChat,
    lastUsed: formatWorktreeLastUsed(entry.lastUsedAt, now),
    size: formatWorktreeSize(entry.sizeBytes),
    canRemove: entry.removable,
    disabledReason: entry.removable ? null : (entry.notRemovableReason?.trim() ?? null),
  };
}
