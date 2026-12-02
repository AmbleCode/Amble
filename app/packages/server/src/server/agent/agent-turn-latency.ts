import { performance } from "node:perf_hooks";

import { getAgentStreamEventTurnId, type AgentStreamEvent } from "./agent-sdk-types.js";

export type AgentTurnLatencyOutcome =
  | "completed"
  | "failed"
  | "canceled"
  | "start_failed"
  | "stream_detached"
  | "runtime_closed";

export interface AgentTurnLatencyRecord {
  schemaVersion: 1;
  observationId: string;
  agentId: string;
  provider: string;
  turnId: string | null;
  phase: "requested" | "started" | "first_assistant_text" | "finished";
  elapsedFrom: "manager_request";
  textBoundary: "provider_subscription";
  elapsedMs: number;
  firstAssistantTextMs?: number | null;
  outcome?: AgentTurnLatencyOutcome;
}

/**
 * Daemon-observed text arrival, before its session queue and stream coalescer.
 * This is not a provider wire-token timestamp or a client presentation measurement.
 * The request boundary includes validation and startTurn. Whitespace counts as text;
 * empty text, reasoning and tools do not. No event content is retained or logged.
 */
export class AgentTurnLatencyObservation {
  private readonly requestedAt: number;
  private readonly pendingArrivals = new WeakMap<AgentStreamEvent, number>();
  private turnId: string | null = null;
  private firstAssistantTextMs: number | null = null;
  private finished = false;

  constructor(
    private readonly identity: Pick<
      AgentTurnLatencyRecord,
      "observationId" | "agentId" | "provider"
    >,
    private readonly emit: (record: AgentTurnLatencyRecord) => void,
    private readonly clock: () => number = () => performance.now(),
  ) {
    this.requestedAt = this.clock();
    this.record("requested", this.requestedAt);
  }

  accept(turnId: string, stagedEvents: readonly AgentStreamEvent[]): void {
    if (this.finished || this.turnId !== null) return;
    this.turnId = turnId;
    this.record("started", this.clock());
    for (const event of stagedEvents) {
      const receivedAt = this.pendingArrivals.get(event);
      if (receivedAt !== undefined) this.observe(event, receivedAt);
    }
  }

  receive(event: AgentStreamEvent): void {
    if (this.finished || !isLatencyEvent(event)) return;
    const receivedAt = this.clock();
    if (this.turnId === null) {
      // Providers may emit synchronously before startTurn returns its turn identity.
      // The manager already retains these events; this weak map retains only times.
      this.pendingArrivals.set(event, receivedAt);
      return;
    }
    this.observe(event, receivedAt);
  }

  finish(outcome: AgentTurnLatencyOutcome, receivedAt = this.clock()): void {
    if (this.finished) return;
    this.finished = true;
    this.record("finished", receivedAt, {
      outcome,
      firstAssistantTextMs: this.firstAssistantTextMs,
    });
  }

  private observe(event: AgentStreamEvent, receivedAt: number): void {
    if (this.finished) return;
    const eventTurnId = getAgentStreamEventTurnId(event);
    if (eventTurnId !== undefined && eventTurnId !== this.turnId) return;
    if (event.type === "timeline") {
      if (this.firstAssistantTextMs !== null) return;
      this.firstAssistantTextMs = this.elapsed(receivedAt);
      this.record("first_assistant_text", receivedAt, {
        firstAssistantTextMs: this.firstAssistantTextMs,
      });
    } else if (event.type === "turn_completed") {
      this.finish("completed", receivedAt);
    } else if (event.type === "turn_failed") {
      this.finish("failed", receivedAt);
    } else if (event.type === "turn_canceled") {
      this.finish("canceled", receivedAt);
    }
  }

  private elapsed(at: number): number {
    return Math.round(Math.max(0, at - this.requestedAt) * 1000) / 1000;
  }

  private record(
    phase: AgentTurnLatencyRecord["phase"],
    at: number,
    details: Pick<AgentTurnLatencyRecord, "outcome" | "firstAssistantTextMs"> = {},
  ): void {
    this.emit({
      schemaVersion: 1,
      ...this.identity,
      turnId: this.turnId,
      phase,
      elapsedFrom: "manager_request",
      textBoundary: "provider_subscription",
      elapsedMs: this.elapsed(at),
      ...details,
    });
  }
}

function isLatencyEvent(event: AgentStreamEvent): boolean {
  return (
    (event.type === "timeline" &&
      event.item.type === "assistant_message" &&
      event.item.text.length > 0) ||
    event.type === "turn_completed" ||
    event.type === "turn_failed" ||
    event.type === "turn_canceled"
  );
}
