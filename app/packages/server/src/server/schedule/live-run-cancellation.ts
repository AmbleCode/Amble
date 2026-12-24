import { createHash } from "node:crypto";
import type { AgentRunController } from "../agent/agent-prompt.js";
import { turnStoppedEarly, type AgentStreamEvent } from "../agent/agent-sdk-types.js";

/** Host-private scope, captured from this persisted attempt before dispatch. */
export interface ScheduleRunCancellationScope {
  readonly scheduleId: string;
  readonly runId: string;
  readonly agentId: string;
  readonly workspaceId: string | null;
}

/** Supplied by the requesting host Session, never parsed from a wire payload. */
export type AuthorizeScheduleRunCancellation = (
  scope: ScheduleRunCancellationScope,
) => Promise<{ assertCurrent(): void }>;

export interface ScheduleLiveRunCapability {
  readonly scope: ScheduleRunCancellationScope;
  readonly clientMessageId: string;
  readonly turnId: string;
}

export type ScheduleForegroundRunReceipt =
  | {
      readonly status: "recorded";
      readonly turnId: string;
      readonly terminal: "turn_completed" | "turn_canceled" | "turn_failed";
      readonly stoppedEarly?: true;
    }
  | { readonly status: "unavailable" };

export function scheduleRunClientMessageId(scheduleId: string, runId: string): string {
  return `amble.schedule-run:${createHash("sha256")
    .update(JSON.stringify([scheduleId, runId]))
    .digest("hex")}`;
}

function isCanonicalTurnId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** Observe the existing manager iterator; this owns no speech, provider or run. */
export class ScheduleLiveRunAttempt {
  readonly scope: ScheduleRunCancellationScope;
  readonly clientMessageId: string;
  readonly scheduledFor: string;
  readonly startedAt: string;
  readonly completion: Promise<ScheduleForegroundRunReceipt>;
  private closed = false;
  private capability: ScheduleLiveRunCapability | null = null;
  private resolveCompletion!: (receipt: ScheduleForegroundRunReceipt) => void;

  constructor(
    scope: ScheduleRunCancellationScope,
    times: { scheduledFor: string; startedAt: string },
  ) {
    this.scope = Object.freeze({ ...scope });
    this.clientMessageId = scheduleRunClientMessageId(scope.scheduleId, scope.runId);
    this.scheduledFor = times.scheduledFor;
    this.startedAt = times.startedAt;
    this.completion = new Promise((resolve) => {
      this.resolveCompletion = resolve;
    });
  }

  current(): ScheduleLiveRunCapability | null {
    return this.capability;
  }

  close(): void {
    this.closed = true;
    this.capability = null;
    this.resolveCompletion(Object.freeze({ status: "unavailable" }));
  }

  private async *observe(
    iterator: AsyncGenerator<AgentStreamEvent>,
    clientMessageId?: string,
  ): AsyncGenerator<AgentStreamEvent> {
    try {
      for await (const event of iterator) {
        this.observeEvent(event, clientMessageId);
        yield event;
      }
    } finally {
      // A detached/failed iterator is not permission to reconstruct ownership.
      this.close();
    }
  }

  private observeEvent(event: AgentStreamEvent, clientMessageId?: string): void {
    if (this.closed || clientMessageId !== this.clientMessageId) return;
    if (event.type === "turn_started" && isCanonicalTurnId(event.turnId) && !this.capability) {
      this.capability = Object.freeze({
        scope: this.scope,
        clientMessageId: this.clientMessageId,
        turnId: event.turnId,
      });
    } else if (
      event.type === "turn_completed" ||
      event.type === "turn_canceled" ||
      event.type === "turn_failed"
    ) {
      if (
        this.capability &&
        isCanonicalTurnId(event.turnId) &&
        event.turnId === this.capability.turnId
      ) {
        this.resolveCompletion(
          Object.freeze({
            status: "recorded",
            turnId: this.capability.turnId,
            terminal: event.type,
            ...(event.type === "turn_completed" && event[turnStoppedEarly]
              ? { stoppedEarly: true as const }
              : {}),
          }),
        );
        this.close();
      } else if (!this.capability) {
        // No accepted turn can own this terminal. A later start cannot
        // resurrect an execution whose prior lifecycle is unknown.
        this.close();
      }
    }
  }

  controller(manager: AgentRunController): AgentRunController {
    return {
      getAgent: manager.getAgent.bind(manager),
      reloadAgentSession: manager.reloadAgentSession.bind(manager),
      tryRunOutOfBand: manager.tryRunOutOfBand.bind(manager),
      hasInFlightRun: manager.hasInFlightRun.bind(manager),
      reloadStalePluginSession: manager.reloadStalePluginSession.bind(manager),
      streamAgent: (id, prompt, options, promptStart) =>
        this.observe(
          manager.streamAgent(id, prompt, options, promptStart),
          options?.clientMessageId,
        ),
      replaceAgentRun: async (id, prompt, options, promptStart) =>
        this.observe(
          await manager.replaceAgentRun(id, prompt, options, promptStart),
          options?.clientMessageId,
        ),
      steerOrReplaceActiveTurn: async (id, prompt, options, promptStart) => {
        const result = await manager.steerOrReplaceActiveTurn(id, prompt, options, promptStart);
        return result.status === "replaced"
          ? { ...result, iterator: this.observe(result.iterator, options?.clientMessageId) }
          : result;
      },
      ...(manager.steerAgentRun ? { steerAgentRun: manager.steerAgentRun.bind(manager) } : {}),
    };
  }
}
