import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import { AgentTurnStartRejectedError } from "../../../server/agent/agent-prompt.js";
import {
  findSubmitted,
  QueuedModeActorUnverifiedError,
  type AgentMessageDelivery,
} from "../../../server/agent/agent-messages/index.js";

/** Waits before the first, second and later automatic attempts; then the person decides. */
export const QUEUE_RETRY_DELAYS_MS = [5_000, 20_000, 60_000] as const;

export interface QueueRetryDependencies {
  delivery: () => Pick<AgentMessageDelivery, "list" | "promote" | "withdraw">;
  readHistory: (agentId: string) => Promise<readonly AgentTimelineItem[]>;
  /** A turn or a permission request is open; sending now would intrude on it. */
  isBusy: (agentId: string) => boolean;
  onError: (error: unknown, agentId: string) => void;
  schedule?: (run: () => void, delayMs: number) => () => void;
}

function defaultSchedule(run: () => void, delayMs: number): () => void {
  const timer = setTimeout(run, delayMs);
  timer.unref?.();
  return () => clearTimeout(timer);
}

/**
 * The host queue keeps a message whose delivery failed and holds the queue. This tries the held
 * queue again a few times, never over a running turn and never twice into the conversation.
 */
export function createQueueRetry(dependencies: QueueRetryDependencies) {
  const schedule = dependencies.schedule ?? defaultSchedule;
  const pending = new Map<string, { cancel: () => void; messageIds: readonly string[] }>();
  const attempts = new Map<string, number>();
  // A refused start leaves its row in the conversation although nothing was delivered.
  const refused = new Set<string>();

  function forget(agentId: string): void {
    pending.get(agentId)?.cancel();
    pending.delete(agentId);
    for (const key of attempts.keys()) {
      if (!key.startsWith(`${agentId}\n`)) continue;
      attempts.delete(key);
      refused.delete(key);
    }
  }

  function arm(agentId: string, messageIds: readonly string[], attempt: number): void {
    pending.get(agentId)?.cancel();
    const delay = QUEUE_RETRY_DELAYS_MS[attempt]!;
    const cancel = schedule(() => {
      pending.delete(agentId);
      retry(agentId, messageIds, attempt).catch((error) => dependencies.onError(error, agentId));
    }, delay);
    pending.set(agentId, { cancel, messageIds });
  }

  async function retry(agentId: string, failed: readonly string[], attempt: number): Promise<void> {
    const delivery = dependencies.delivery();
    const queue = await delivery.list(agentId);
    // Sent, withdrawn or released by the person since the failure: nothing left to do.
    const waiting = queue.items.filter((item) => item.state === "queued");
    const stillFailed = waiting.filter((item) => failed.includes(item.id));
    if (!queue.held || stillFailed.length === 0) return forget(agentId);
    if (dependencies.isBusy(agentId)) return arm(agentId, failed, attempt);
    // A dispatch can throw after the provider already took the prompt.
    const unrefused = stillFailed.filter((item) => !refused.has(`${agentId}\n${item.id}`));
    const submitted = findSubmitted(await dependencies.readHistory(agentId), unrefused);
    for (const id of submitted) await delivery.withdraw(agentId, id);
    const last = waiting.findLast((item) => !submitted.has(item.id));
    if (!last) return forget(agentId);
    // Promoting the last waiting message releases the queue in its own order.
    await delivery.promote(agentId, last.id, "steer");
  }

  return {
    /** A queued dispatch failed for a reason the queue does not resolve by itself. */
    failed(agentId: string, messageIds: readonly string[], error: unknown): void {
      const [first] = messageIds;
      if (first === undefined) return;
      // A timed-out start may still run, and an unconfirmed approval needs the person.
      if (error instanceof QueuedModeActorUnverifiedError) return;
      if (error instanceof Error && error.name === "AbortError") return;
      if (error instanceof AgentTurnStartRejectedError) {
        for (const id of messageIds) refused.add(`${agentId}\n${id}`);
      }
      const key = `${agentId}\n${first}`;
      const attempt = attempts.get(key) ?? 0;
      if (attempt >= QUEUE_RETRY_DELAYS_MS.length) return;
      attempts.set(key, attempt + 1);
      arm(agentId, messageIds, attempt);
    },
    /** The person stopped the agent: its queue waits for them. */
    stopped: forget,
    close(): void {
      for (const entry of pending.values()) entry.cancel();
      pending.clear();
      attempts.clear();
      refused.clear();
    },
  };
}
