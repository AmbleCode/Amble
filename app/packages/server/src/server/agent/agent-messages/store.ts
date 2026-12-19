// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentAttachment, QueuedProviderSwitch } from "@getpaseo/protocol/messages";
import type { ModeChangeActor } from "../../../features/agent-session/agent-mode-guard/index.js";
import type { AgentPromptSource } from "./envelope.js";

/** Maximum number of persisted queued/dispatching messages allowed per recipient. */
export const MAX_AGENT_QUEUE_DEPTH = 100;

export type QueuedMessageState = "queued" | "dispatching";
export type QueuedMessageUrgency = "steer" | "interrupt";
/** Why automatic delivery attempts stopped and the message waits for the person. */
export type QueuedMessageRetryNeedsReview =
  | "attempts_exhausted"
  | "acceptance_unclear"
  | "approval_needed";

/**
 * The automatic retry state saved beside a held message, so a daemon restart keeps the wait.
 * `attempt` counts the attempts scheduled so far (0 before the first failure). `nextAt` is
 * when the next attempt is due; absent once the message waits for the person.
 */
export interface QueuedMessageRetry {
  attempt: number;
  nextAt?: string;
  needsReview?: QueuedMessageRetryNeedsReview;
  /** The provider refused the turn start, so its rejected history row is not delivery. */
  refused?: boolean;
}

export interface PersistedQueuedMessage {
  routingEntryBlocked?: boolean | undefined;
  id: string;
  recipientId: string;
  seq: number;
  enqueuedAt: string;
  text: string;
  attachments: AgentAttachment[];
  source: AgentPromptSource | null;
  sessionMode?: string;
  /**
   * Who asked for `sessionMode`. Saved so a restart never loosens the mode guard: a restored
   * message is checked against this actor again before it runs. Absent for rows saved without one.
   */
  modeActor?: ModeChangeActor;
  /** The recipient moves to this provider before the message runs there, alone. */
  providerSwitch?: QueuedProviderSwitch;
  unarchive: boolean;
  clearPendingPermissions: boolean;
  urgency: QueuedMessageUrgency | null;
  held: boolean;
  state: QueuedMessageState;
  dispatchAttemptedAt?: string;
  fingerprint?: string;
  /** Automatic retry state; absent for a message that has not failed delivery. */
  retry?: QueuedMessageRetry | undefined;
}

export type EnqueueStoreInput = Omit<
  PersistedQueuedMessage,
  "seq" | "state" | "dispatchAttemptedAt" | "retry"
> & {
  /** Insert immediately before this queued item when present, preserving its position. */
  insertBeforeId?: string;
};

export type EnqueueStoreResult =
  | { status: "inserted"; record: PersistedQueuedMessage }
  | { status: "duplicate"; record: PersistedQueuedMessage }
  | { status: "conflict" }
  | { status: "full"; limit: number };

export type PromoteStoreResult =
  | {
      status: "promoted";
      /** Queued items in prefix `0..k` that were promoted, in ascending `seq` order. */
      promoted: PersistedQueuedMessage[];
      /** Full recipient queue after promotion, in ascending `seq` order. */
      items: PersistedQueuedMessage[];
    }
  | { status: "not_found" }
  | { status: "already_dispatching" };

export type WithdrawStoreResult =
  | { status: "withdrawn"; item: PersistedQueuedMessage }
  | { status: "not_found" }
  | { status: "already_dispatching" };

export type MoveStoreResult =
  | { status: "moved" }
  | { status: "not_found" }
  | { status: "already_dispatching" };

/**
 * Durable persistence boundary for per-recipient queued messages.
 * Implementations serialize mutations per recipient and own sequence assignment,
 * idempotency/conflict checks, capacity enforcement, and atomic state transitions.
 */
export interface AgentMessageQueueStore {
  listAll(): Promise<PersistedQueuedMessage[]>;
  listByRecipient(recipientId: string): Promise<PersistedQueuedMessage[]>;
  enqueue(input: EnqueueStoreInput): Promise<EnqueueStoreResult>;
  markDispatching(
    recipientId: string,
    ids: readonly string[],
    attemptedAt: string,
  ): Promise<PersistedQueuedMessage[]>;
  revertDispatching(recipientId: string, ids: readonly string[]): Promise<void>;
  markHeld(recipientId: string): Promise<PersistedQueuedMessage[]>;
  clearHeld(recipientId: string): Promise<void>;
  clearUrgency(recipientId: string, ids: readonly string[]): Promise<void>;
  promote(
    recipientId: string,
    targetId: string,
    urgency: QueuedMessageUrgency,
  ): Promise<PromoteStoreResult>;
  withdraw(recipientId: string, id: string): Promise<WithdrawStoreResult>;
  /**
   * Puts a queued item immediately before another, or last when `beforeId` is null. It never
   * goes ahead of an item already dispatching.
   */
  move(recipientId: string, id: string, beforeId: string | null): Promise<MoveStoreResult>;
  remove(recipientId: string, ids: readonly string[]): Promise<void>;
  clearRecipient(recipientId: string): Promise<PersistedQueuedMessage[]>;
  /** Saves or clears the automatic retry state of queued messages. */
  setRetry(
    recipientId: string,
    ids: readonly string[],
    retry: QueuedMessageRetry | null,
  ): Promise<void>;
}
