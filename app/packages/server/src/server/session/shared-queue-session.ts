import type { SharedQueueSnapshot } from "@getpaseo/protocol/shared-queue";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import type { SharedPendingQueue } from "../../features/queueing/shared-queue/index.js";
import type { PromptNotificationSource } from "../../features/navigation/notifications/index.js";
import type { AgentManager } from "../agent/agent-manager.js";
import type { OwnedOperation, SessionDelivery } from "./owned-subscriptions/index.js";
import { buildAgentPrompt } from "../agent/prompt-attachments.js";

type SharedQueueMessage = Extract<
  SessionInboundMessage,
  {
    type:
      | "shared_queue_publish_request"
      | "shared_queue_list_request"
      | "shared_queue_cancel_request"
      | "shared_queue_edit_request"
      | "shared.queue.send.request"
      | "shared_queue_stage_request"
      | "shared_queue_image_request"
      | "shared_queue_file_request";
  }
>;

type SharedQueueEntryForSend = Parameters<Parameters<SharedPendingQueue["send"]>[1]>[0];
type SharedQueuePayloadForSend = Parameters<Parameters<SharedPendingQueue["send"]>[1]>[2];

export interface SharedQueueSessionOptions {
  queue?: SharedPendingQueue;
  sessionId: string;
  delivery: SessionDelivery;
  notificationSource: PromptNotificationSource;
  agentManager: Pick<AgentManager, "getAgent">;
  emit(message: SessionOutboundMessage): void;
  isCleanedUp(): boolean;
  /** Issues a short-lived upload token for one authorized queued attachment. */
  issueQueuedUploadToken(attachment: unknown): Promise<unknown>;
  /**
   * Sends one queued entry to its agent with this request's execution authority. Throws when the
   * entry is no longer deliverable.
   */
  sendEntry(input: {
    entry: SharedQueueEntryForSend;
    prompt: ReturnType<typeof buildAgentPrompt>;
    activeTurnBehavior: "interrupt" | "steer";
    signal: AbortSignal;
  }): Promise<void>;
}

/**
 * The shared pending queue as one client sees it: publish/list/cancel/edit/stage/send plus the
 * staged image and file reads. The host owns the queue; this session owns its observers and the
 * source ids it published, so closing the connection removes only its own entries.
 */
export class SharedQueueSession {
  private readonly observers = new Map<object, OwnedOperation>();
  private readonly sourceIds = new Set<string>();

  constructor(private readonly options: SharedQueueSessionOptions) {}

  static handles(type: string): boolean {
    return HANDLED.has(type);
  }

  handle(msg: SharedQueueMessage): Promise<void> {
    switch (msg.type) {
      case "shared.queue.send.request":
        return this.handleSend(msg);
      case "shared_queue_stage_request":
        return this.handleStage(msg);
      case "shared_queue_image_request":
        return this.handleImage(msg);
      case "shared_queue_file_request":
        return this.handleFile(msg);
      default:
        return this.handleQueueRequest(msg);
    }
  }

  dispose(): void {
    const { queue, sessionId } = this.options;
    if (this.sourceIds.size === 0) queue?.removeSource(sessionId);
    for (const sourceId of this.sourceIds) queue?.removeSource(sourceId);
    this.sourceIds.clear();
    this.observers.clear();
  }

  private async handleQueueRequest(
    msg: Extract<
      SharedQueueMessage,
      {
        type:
          | "shared_queue_publish_request"
          | "shared_queue_list_request"
          | "shared_queue_cancel_request"
          | "shared_queue_edit_request";
      }
    >,
  ): Promise<void> {
    const { emit, sessionId, delivery } = this.options;
    try {
      const queue = this.options.queue;
      if (!queue) throw new Error("SHARED_QUEUE_UNAVAILABLE");
      const source = delivery.currentSource;
      if (!source) throw new Error("SHARED_QUEUE_SOURCE_MISSING");
      this.ensureObserver(queue, source);
      if (msg.type === "shared_queue_publish_request") this.publish(queue, msg);
      if (msg.type === "shared_queue_cancel_request") {
        queue.cancel({ sourceId: msg.sourceId, agentId: msg.agentId, itemId: msg.itemId });
      }
      if (msg.type === "shared_queue_edit_request") this.edit(queue, msg);
      emit({
        type: "shared_queue_response",
        payload: {
          ...queue.snapshot(),
          sourceId:
            msg.type === "shared_queue_publish_request" ? (msg.sourceId ?? sessionId) : sessionId,
          requestId: msg.requestId,
        },
      });
    } catch {
      emit({
        type: "rpc_error",
        payload: {
          requestType: msg.type,
          requestId: msg.requestId,
          error: "The shared queue could not be updated. (SHARED_QUEUE_UNAVAILABLE)",
          code: "shared_queue_unavailable",
        },
      });
    }
  }

  /** Subscribes this source to queue updates once; later requests reuse the observer. */
  private ensureObserver(queue: SharedPendingQueue, source: object): void {
    if (this.observers.has(source)) return;
    let unsubscribe: (() => void) | undefined;
    let lastRevision = -1;
    const observer = this.options.delivery.operation(
      (message) => message.type === "shared_queue_update",
      () => {
        unsubscribe?.();
        this.observers.delete(source);
      },
    );
    this.observers.set(source, observer);
    unsubscribe = queue.subscribe((snapshot: SharedQueueSnapshot) => {
      if (this.options.isCleanedUp() || snapshot.revision < lastRevision) return;
      lastRevision = snapshot.revision;
      observer.emit({ type: "shared_queue_update", payload: snapshot });
    });
  }

  private publish(
    queue: SharedPendingQueue,
    msg: Extract<SharedQueueMessage, { type: "shared_queue_publish_request" }>,
  ): void {
    const agent = this.options.agentManager.getAgent(msg.agentId);
    if (!agent && msg.items.length) throw new Error("SHARED_QUEUE_AGENT_MISSING");
    const sourceId = msg.sourceId ?? this.options.sessionId;
    this.sourceIds.add(sourceId);
    queue.publish({
      notificationSource: this.options.notificationSource,
      sourceId,
      sourceLabel: msg.sourceLabel,
      agentId: msg.agentId,
      workspaceId: agent?.workspaceId ?? null,
      agentLabel: agent?.config.title ?? "Conversation",
      items: msg.items,
      mode: msg.mode,
    });
  }

  private edit(
    queue: SharedPendingQueue,
    msg: Extract<SharedQueueMessage, { type: "shared_queue_edit_request" }>,
  ): void {
    const existing = this.findEntry(queue, msg);
    const agent = this.options.agentManager.getAgent(msg.agentId);
    if (!existing || !agent || existing.workspaceId !== agent.workspaceId)
      throw new Error("SHARED_QUEUE_ITEM_UNAVAILABLE");
    queue.edit(msg);
  }

  private findEntry(
    queue: SharedPendingQueue,
    ref: { sourceId: string; agentId: string; itemId: string },
  ) {
    return queue
      .snapshot()
      .entries.find(
        (entry) =>
          entry.sourceId === ref.sourceId &&
          entry.agentId === ref.agentId &&
          entry.id === ref.itemId,
      );
  }

  private async handleSend(
    msg: Extract<SharedQueueMessage, { type: "shared.queue.send.request" }>,
  ): Promise<void> {
    const { emit, sessionId, delivery } = this.options;
    try {
      const queue = this.options.queue;
      if (!queue) throw new Error("SHARED_QUEUE_UNAVAILABLE");
      // Use this request's execution authority, never the original publisher's grant.
      const requestSignal = delivery.requestSignal;
      const snapshot = await queue.send(
        msg,
        async (entry: SharedQueueEntryForSend, _source, payload: SharedQueuePayloadForSend) => {
          if (requestSignal.aborted) throw new Error("SHARED_QUEUE_ITEM_UNAVAILABLE");
          const agent = this.options.agentManager.getAgent(entry.agentId);
          if (!agent || agent.workspaceId !== entry.workspaceId)
            throw new Error("SHARED_QUEUE_ITEM_UNAVAILABLE");
          const prompt = buildAgentPrompt(
            entry.text,
            payload?.images,
            payload?.attachments as Parameters<typeof buildAgentPrompt>[2],
          );
          await this.options.sendEntry({
            entry,
            prompt,
            activeTurnBehavior: msg.activeTurnBehavior ?? "interrupt",
            signal: requestSignal,
          });
          return true;
        },
      );
      emit({
        type: "shared.queue.send.response",
        payload: { ...snapshot, sourceId: sessionId, requestId: msg.requestId },
      });
    } catch {
      emit({
        type: "rpc_error",
        payload: {
          requestType: msg.type,
          requestId: msg.requestId,
          error: "The shared queue could not be updated. (SHARED_QUEUE_UNAVAILABLE)",
          code: "shared_queue_unavailable",
        },
      });
    }
  }

  private async handleStage(
    msg: Extract<SharedQueueMessage, { type: "shared_queue_stage_request" }>,
  ): Promise<void> {
    const { emit, sessionId } = this.options;
    try {
      const queue = this.options.queue;
      if (!queue) throw new Error("SHARED_QUEUE_UNAVAILABLE");
      if (!this.options.agentManager.getAgent(msg.agentId))
        throw new Error("SHARED_QUEUE_AGENT_MISSING");
      const sourceId = msg.sourceId ?? sessionId;
      this.sourceIds.add(sourceId);
      await queue.stage({
        sourceId,
        agentId: msg.agentId,
        itemId: msg.itemId,
        text: msg.text,
        taskMode: msg.taskMode,
        images: msg.images,
        attachments: msg.attachments,
      });
      emit({
        type: "shared_queue_stage_response",
        payload: { requestId: msg.requestId, accepted: true, error: null },
      });
    } catch (error) {
      emit({
        type: "shared_queue_stage_response",
        payload: {
          requestId: msg.requestId,
          accepted: false,
          error: error instanceof Error ? error.message : "SHARED_QUEUE_STAGING_FAILED",
        },
      });
    }
  }

  /** Entry reference that is still bound to its agent's workspace, or null. */
  private authorizedEntry(
    queue: SharedPendingQueue | undefined,
    ref: { sourceId: string; agentId: string; itemId: string },
  ): boolean {
    if (!queue) return false;
    const entry = this.findEntry(queue, ref);
    const agent = this.options.agentManager.getAgent(ref.agentId);
    return !!entry && !!agent && entry.workspaceId === agent.workspaceId;
  }

  private async handleImage(
    msg: Extract<SharedQueueMessage, { type: "shared_queue_image_request" }>,
  ): Promise<void> {
    let image: { data: string; mimeType: string } | null = null;
    try {
      const queue = this.options.queue;
      if (this.authorizedEntry(queue, msg)) image = (await queue?.readImage(msg)) ?? null;
    } catch {
      // Missing, revoked and unavailable images have the same response.
    }
    this.options.emit({
      type: "shared_queue_image_response",
      payload: { requestId: msg.requestId, image },
    });
  }

  private async handleFile(
    msg: Extract<SharedQueueMessage, { type: "shared_queue_file_request" }>,
  ): Promise<void> {
    let file: unknown = null;
    try {
      const queue = this.options.queue;
      if (this.authorizedEntry(queue, msg)) {
        const attachment = await queue?.readUploadedFile(msg);
        if (attachment) file = await this.options.issueQueuedUploadToken(attachment);
      }
    } catch {
      // Missing, revoked and unavailable files have the same response.
    }
    this.options.emit({
      type: "shared_queue_file_response",
      payload: {
        requestId: msg.requestId,
        file: file as Extract<
          SessionOutboundMessage,
          { type: "shared_queue_file_response" }
        >["payload"]["file"],
      },
    });
  }
}

const HANDLED: ReadonlySet<string> = new Set([
  "shared_queue_publish_request",
  "shared_queue_list_request",
  "shared_queue_cancel_request",
  "shared_queue_edit_request",
  "shared.queue.send.request",
  "shared_queue_stage_request",
  "shared_queue_image_request",
  "shared_queue_file_request",
]);

/** The chat a shared-queue request would put words into, if it puts any. */
export function sharedQueuePromptTarget(msg: {
  type: string;
  agentId?: string;
  items?: readonly unknown[];
}): string | undefined {
  switch (msg.type) {
    case "shared_queue_publish_request":
      return msg.items?.length ? msg.agentId : undefined;
    case "shared_queue_stage_request":
    case "shared_queue_edit_request":
    case "shared.queue.send.request":
      return msg.agentId;
    default:
      return undefined;
  }
}
