import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import { AgentTurnStartRejectedError } from "../../../server/agent/agent-prompt.js";
import {
  findSubmitted,
  QueuedModeActorUnverifiedError,
  type AgentMessageDelivery,
  type PersistedQueuedMessage,
  type QueuedMessageRetry,
  type QueuedMessageRetryNeedsReview,
} from "../../../server/agent/agent-messages/index.js";

/** Waits before the first, second and later automatic attempts; then the person decides. */
export const QUEUE_RETRY_DELAYS_MS = [5_000, 20_000, 60_000] as const;

export interface QueueRetryDependencies {
  delivery: () => Pick<AgentMessageDelivery, "list" | "promote" | "withdraw" | "setRetry">;
  readHistory: (agentId: string) => Promise<readonly AgentTimelineItem[]>;
  /** A turn or a permission request is open; sending now would intrude on it. */
  isBusy: (agentId: string) => boolean;
  onError: (error: unknown, agentId: string) => void;
  schedule?: (run: () => void, delayMs: number) => () => void;
  now?: () => number;
}

function defaultSchedule(run: () => void, delayMs: number): () => void {
  const timer = setTimeout(run, delayMs);
  timer.unref?.();
  return () => clearTimeout(timer);
}

const retryKey = (agentId: string, id: string): string => `${agentId}\n${id}`;

type RetryRecord = Pick<PersistedQueuedMessage, "id" | "state" | "retry">;

/**
 * The host queue keeps a message whose delivery failed and holds the queue. This tries the held
 * queue again a few times, never over a running turn and never twice into the conversation.
 *
 * The attempt count and next attempt time are saved with the queued message, so a daemon restart
 * keeps the wait and still shows when Amble will try again, or that the message needs the person.
 */
export function createQueueRetry(dependencies: QueueRetryDependencies) {
  const schedule = dependencies.schedule ?? defaultSchedule;
  const now = dependencies.now ?? Date.now;
  const pending = new Map<string, { cancel: () => void; messageIds: readonly string[] }>();
  const attempts = new Map<string, number>();
  // A refused start leaves its row in the conversation although nothing was delivered.
  const refused = new Set<string>();

  function isRefused(agentId: string, item: Pick<PersistedQueuedMessage, "id" | "retry">): boolean {
    return refused.has(retryKey(agentId, item.id)) || item.retry?.refused === true;
  }

  function clearLocal(agentId: string): void {
    pending.get(agentId)?.cancel();
    pending.delete(agentId);
    for (const key of attempts.keys()) {
      if (!key.startsWith(`${agentId}\n`)) continue;
      attempts.delete(key);
      refused.delete(key);
    }
  }

  /** Clear anything left saved for the recipient's queued messages. */
  async function clearSaved(agentId: string): Promise<void> {
    try {
      const delivery = dependencies.delivery();
      const queue = await delivery.list(agentId);
      const ids = queue.items.filter((item) => item.retry !== undefined).map((item) => item.id);
      if (ids.length) await delivery.setRetry(agentId, ids, null);
    } catch (error) {
      dependencies.onError(error, agentId);
    }
  }

  function forget(agentId: string, clearState = true): void {
    clearLocal(agentId);
    if (clearState) void clearSaved(agentId);
  }

  async function saveRetry(
    agentId: string,
    ids: readonly string[],
    makeRetry: (id: string) => QueuedMessageRetry,
  ): Promise<void> {
    const delivery = dependencies.delivery();
    for (const id of new Set(ids)) {
      try {
        await delivery.setRetry(agentId, [id], makeRetry(id));
      } catch (error) {
        dependencies.onError(error, agentId);
      }
    }
  }

  async function clearRetry(agentId: string, ids: readonly string[]): Promise<void> {
    try {
      await dependencies.delivery().setRetry(agentId, ids, null);
    } catch (error) {
      dependencies.onError(error, agentId);
    }
  }

  async function markReview(
    agentId: string,
    ids: readonly string[],
    needsReview: QueuedMessageRetryNeedsReview,
    attempt?: number,
  ): Promise<void> {
    const count = attempt ?? attempts.get(retryKey(agentId, ids[0] ?? "")) ?? 0;
    for (const id of new Set(ids)) {
      await saveRetry(agentId, [id], () => ({
        attempt: count,
        needsReview,
        ...(refused.has(retryKey(agentId, id)) ? { refused: true } : {}),
      }));
    }
  }

  function arm(
    agentId: string,
    messageIds: readonly string[],
    attempt: number,
    delayMs: number = QUEUE_RETRY_DELAYS_MS[attempt]!,
  ): void {
    pending.get(agentId)?.cancel();
    const cancel = schedule(() => {
      pending.delete(agentId);
      retry(agentId, messageIds, attempt).catch((error) => dependencies.onError(error, agentId));
    }, delayMs);
    pending.set(agentId, { cancel, messageIds });
  }

  async function retry(agentId: string, failed: readonly string[], attempt: number): Promise<void> {
    const delivery = dependencies.delivery();
    const queue = await delivery.list(agentId);
    // Sent, withdrawn or released by the person since the failure: nothing left to do.
    const waiting = queue.items.filter((item) => item.state === "queued");
    const stillFailed = waiting.filter((item) => failed.includes(item.id));
    if (!queue.held || stillFailed.length === 0) return forget(agentId);
    if (dependencies.isBusy(agentId)) {
      const delay = QUEUE_RETRY_DELAYS_MS[attempt]!;
      const nextAt = new Date(now() + delay).toISOString();
      const byId = new Map(stillFailed.map((item) => [item.id, item] as const));
      await saveRetry(
        agentId,
        stillFailed.map((item) => item.id),
        (id) => ({
          attempt: attempts.get(retryKey(agentId, id)) ?? attempt + 1,
          nextAt,
          ...(byId.has(id) && isRefused(agentId, byId.get(id)!) ? { refused: true } : {}),
        }),
      );
      return arm(agentId, failed, attempt);
    }
    let history: readonly AgentTimelineItem[];
    try {
      history = await dependencies.readHistory(agentId);
    } catch (error) {
      // Without saved history there is no way to tell whether the message arrived. Keep it
      // held for the person instead of sending it again.
      await markReview(
        agentId,
        stillFailed.map((item) => item.id),
        "acceptance_unclear",
      );
      dependencies.onError(error, agentId);
      return forget(agentId, false);
    }
    // A dispatch can throw after the provider already took the prompt.
    const unrefused = stillFailed.filter((item) => !isRefused(agentId, item));
    const submitted = findSubmitted(history, unrefused);
    for (const id of submitted) await delivery.withdraw(agentId, id);
    const last = waiting.findLast((item) => !submitted.has(item.id));
    if (!last) {
      await clearRetry(
        agentId,
        stillFailed.map((item) => item.id),
      );
      return forget(agentId);
    }
    // Promoting the last waiting message releases the queue in its own order. That clears the
    // retry state of everything it releases; clear any failed message left outside the prefix.
    await delivery.promote(agentId, last.id, "steer");
    await clearRetry(
      agentId,
      stillFailed.map((item) => item.id),
    );
  }

  return {
    /** A queued dispatch failed for a reason the queue does not resolve by itself. */
    failed(agentId: string, messageIds: readonly string[], error: unknown): void {
      const [first] = messageIds;
      if (first === undefined) return;
      // An unconfirmed approval needs the person; the same is true of a timed-out start, which
      // may still be running. Neither is tried again automatically.
      if (error instanceof QueuedModeActorUnverifiedError) {
        void markReview(
          agentId,
          messageIds,
          "approval_needed",
          attempts.get(retryKey(agentId, first)) ?? 0,
        );
        return;
      }
      if (error instanceof Error && error.name === "AbortError") {
        void markReview(
          agentId,
          messageIds,
          "acceptance_unclear",
          attempts.get(retryKey(agentId, first)) ?? 0,
        );
        return;
      }
      if (error instanceof AgentTurnStartRejectedError) {
        for (const id of messageIds) refused.add(retryKey(agentId, id));
      }
      const key = retryKey(agentId, first);
      const attempt = attempts.get(key) ?? 0;
      if (attempt >= QUEUE_RETRY_DELAYS_MS.length) {
        void markReview(agentId, messageIds, "attempts_exhausted", attempt);
        return;
      }
      attempts.set(key, attempt + 1);
      const delay = QUEUE_RETRY_DELAYS_MS[attempt]!;
      const nextAt = new Date(now() + delay).toISOString();
      arm(agentId, messageIds, attempt);
      void saveRetry(agentId, messageIds, (id) => ({
        attempt: attempt + 1,
        nextAt,
        ...(refused.has(retryKey(agentId, id)) ? { refused: true } : {}),
      }));
    },
    /** Restored messages carry their saved wait across a daemon restart. */
    resumed(agentId: string, records: readonly RetryRecord[]): void {
      // A message waiting for the person keeps the queue held as it is.
      if (records.some((record) => record.retry?.needsReview !== undefined)) return;
      const active = records.filter(
        (record): record is RetryRecord & { retry: QueuedMessageRetry } =>
          record.state === "queued" &&
          record.retry !== undefined &&
          record.retry.needsReview === undefined &&
          typeof record.retry.nextAt === "string",
      );
      if (!active.length) return;
      for (const record of active) {
        if (record.retry.refused) refused.add(retryKey(agentId, record.id));
      }
      const attemptCount = Math.max(...active.map((record) => record.retry.attempt));
      const first = active[0]!;
      attempts.set(retryKey(agentId, first.id), attemptCount);
      const due = Math.min(
        ...active
          .map((record) => Date.parse(record.retry.nextAt!))
          .filter((value) => Number.isFinite(value)),
      );
      if (!Number.isFinite(due)) return;
      const attemptIndex = Math.min(
        Math.max(attemptCount - 1, 0),
        QUEUE_RETRY_DELAYS_MS.length - 1,
      );
      arm(
        agentId,
        active.map((record) => record.id),
        attemptIndex,
        Math.max(0, due - now()),
      );
    },
    /** The person stopped the agent: its queue waits for them. */
    stopped: (agentId: string) => forget(agentId),
    close(): void {
      // Shutdown keeps the saved retry state so the next start can pick the wait up again.
      for (const entry of pending.values()) entry.cancel();
      pending.clear();
      attempts.clear();
      refused.clear();
    },
  };
}
