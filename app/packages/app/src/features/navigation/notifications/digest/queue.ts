/**
 * Bounded queue and summary builder for routine completion notifications.
 *
 * Pure: no timers, no store reads, no i18n. The caller supplies the summary
 * copy, so this stays testable without a notification or React runtime.
 */

export interface CompletionNotificationPayload {
  title: string;
  body?: string;
  data?: Record<string, unknown>;
}

export interface QueuedCompletionNotification {
  payload: CompletionNotificationPayload;
  serverId: string;
  workspaceId: string;
  /** Workspace name this device resolved when the completion arrived. */
  workspaceLabel?: string;
}

/** Older entries are discarded past this depth so a silent client cannot grow without limit. */
export const COMPLETION_DIGEST_QUEUE_CAPACITY = 50;
/** Distinct workspace names named in one summary body. */
export const COMPLETION_DIGEST_SUMMARY_LABELS = 3;

export interface CompletionDigestQueue {
  add(entry: QueuedCompletionNotification): void;
  drain(): CompletionDigestBatch;
  readonly size: number;
}

export interface CompletionDigestBatch {
  entries: QueuedCompletionNotification[];
  /** Entries discarded by the capacity bound since the previous drain. */
  droppedCount: number;
}

export function createCompletionDigestQueue(
  capacity: number = COMPLETION_DIGEST_QUEUE_CAPACITY,
): CompletionDigestQueue {
  const bound = Math.max(1, Math.trunc(capacity));
  let entries: QueuedCompletionNotification[] = [];
  let droppedCount = 0;

  return {
    add(entry) {
      if (entries.length >= bound) {
        entries = entries.slice(entries.length - bound + 1);
        droppedCount += 1;
      }
      entries = [...entries, entry];
    },
    drain() {
      const batch = { entries, droppedCount };
      entries = [];
      droppedCount = 0;
      return batch;
    },
    get size() {
      return entries.length;
    },
  };
}

export interface CompletionDigestSummaryCopy {
  /** Counts retained completions, not distinct agents: one agent can finish twice. */
  title(count: number): string;
  more(count: number): string;
  /** Completions the capacity bound discarded are counted, never named. */
  truncated(): string;
}

export interface CompletionDigestSummary extends CompletionNotificationPayload {
  /** Retained, eligible completions this notification accounts for. */
  count: number;
}

function distinctLabels(entries: readonly QueuedCompletionNotification[]): string[] {
  const labels: string[] = [];
  for (const entry of entries) {
    const label = entry.workspaceLabel?.trim();
    if (!label || labels.includes(label)) continue;
    labels.push(label);
  }
  return labels;
}

/**
 * One notification for a drained batch. A single retained completion keeps its
 * own title, body and click destination unchanged; several are summarized and
 * open the most recent one.
 *
 * `truncated` reports the capacity bound without asserting anything about the
 * discarded entries: they carry no scope, so nothing about them can be
 * re-checked for mute, focus or authorization at send time.
 */
export function buildCompletionDigestSummary(
  input: { entries: readonly QueuedCompletionNotification[]; truncated: boolean },
  copy: CompletionDigestSummaryCopy,
): CompletionDigestSummary | null {
  const latest = input.entries[input.entries.length - 1];
  if (!latest) return null;

  const count = input.entries.length;
  if (count === 1 && !input.truncated) {
    return {
      title: latest.payload.title,
      body: latest.payload.body,
      data: latest.payload.data,
      count,
    };
  }

  const labels = distinctLabels(input.entries);
  const shown = labels.slice(0, COMPLETION_DIGEST_SUMMARY_LABELS);
  const unnamed = labels.length - shown.length;
  const parts = [shown.join(" · ") || latest.payload.body || ""];
  if (unnamed > 0) parts.push(copy.more(unnamed));
  if (input.truncated) parts.push(copy.truncated());

  return {
    title: copy.title(count),
    body: parts.filter((part) => part.length > 0).join(" · "),
    data: latest.payload.data,
    count,
  };
}
