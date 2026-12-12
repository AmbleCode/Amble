import type { SharedQueueEntry } from "@getpaseo/protocol/shared-queue";
import { parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import type { PromptTaskMode as PromptTaskModeId } from "@getpaseo/protocol/task-mode";
import type { SharedQueueState } from "./store";

export interface LocalQueueItem {
  id: string;
  text: string;
  attachments: readonly unknown[];
  /** Present when the person submitted a non-default task mode. Text stays raw. */
  taskMode?: PromptTaskModeId;
}

export interface PendingQueueRow<T extends LocalQueueItem> {
  key: string;
  sourceLabel: string;
  text: string;
  attachmentCount: number;
  online: boolean;
  hostOwned?: boolean;
  local?: T;
  shared?: SharedQueueEntry;
}

function sharedRow<T extends LocalQueueItem>(
  entry: SharedQueueEntry,
  item: T | undefined,
  sourceLabel: string,
): PendingQueueRow<T> {
  return {
    key: JSON.stringify([entry.sourceId, entry.agentId, entry.id]),
    sourceLabel,
    text: item?.text ?? entry.text,
    attachmentCount: item?.attachments.length ?? entry.attachmentCount,
    online: entry.online,
    hostOwned: entry.hostOwned,
    local: item,
    shared: entry,
  };
}

/**
 * A host-held row carries the wire text, which can carry request-scoped task
 * guidance. Rows show the person's request and name the mode it will run in;
 * Agent-mode and unframed text are returned unchanged.
 *
 * A local row is the mirror case: its text is raw and the submitted mode is a
 * separate field, so the mode is read rather than parsed.
 */
export function presentQueuedText(text: string): { text: string } {
  return { text: parseTaskModePrompt(text).text };
}

/** One presentation, not another delivery queue. Local files/actions never come from a summary. */
export function mergePendingQueue<T extends LocalQueueItem>(input: {
  agentId: string;
  local: readonly T[];
  shared?: SharedQueueState;
}): PendingQueueRow<T>[] {
  const { agentId, shared } = input;
  const sourceId = shared?.sourceId;
  const retired = new Set(
    shared?.retired
      ?.filter((item) => item.sourceId === sourceId && item.agentId === agentId)
      .map((item) => item.id),
  );
  const local = new Map(
    input.local.filter((item) => !retired.has(item.id)).map((item) => [item.id, item]),
  );
  const rows: PendingQueueRow<T>[] = [];
  // Wait for the stable publisher identity: list/cancel responses carry a session ID instead.
  if (sourceId) {
    for (const entry of [...(shared?.entries ?? [])].sort((a, b) => a.order - b.order)) {
      if (entry.agentId !== agentId) continue;
      const own = entry.sourceId === sourceId;
      const item = own ? local.get(entry.id) : undefined;
      // A host-retained item may outlive the local queue (e.g. after an app restart).
      // Keep it visible/cancellable, without fabricating local files or send controls.
      if (own && retired.has(entry.id)) continue;
      rows.push(
        sharedRow(
          entry,
          item,
          own ? (shared?.sourceLabel ?? entry.sourceLabel) : entry.sourceLabel,
        ),
      );
      if (own) local.delete(entry.id);
    }
  }
  for (const item of local.values()) {
    rows.push({
      key: JSON.stringify([sourceId ?? "local", agentId, item.id]),
      sourceLabel: shared?.sourceLabel ?? "This device",
      text: item.text,
      attachmentCount: item.attachments.length,
      online: true,
      local: item,
    });
  }
  return inLocalOrder(rows, input.local);
}

/**
 * This device sends from the head of its own queue, so its rows show in that order even before
 * the host has taken the change. They trade places among themselves; other rows stay put.
 */
function inLocalOrder<T extends LocalQueueItem>(
  rows: PendingQueueRow<T>[],
  local: readonly T[],
): PendingQueueRow<T>[] {
  const rank = new Map(local.map((item, index) => [item.id, index]));
  const own = rows
    .filter((row) => row.local)
    .sort((a, b) => rank.get(a.local!.id)! - rank.get(b.local!.id)!);
  let next = 0;
  return rows.map((row) => (row.local ? own[next++]! : row));
}
