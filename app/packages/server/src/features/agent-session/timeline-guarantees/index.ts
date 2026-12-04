// Amble's durable-proof bookkeeping for the daemon timeline.
//
// `AgentTimeline` (SQLite) owns the rows. These are the guarantees Amble keeps on top of it and
// upstream does not provide (catalog feature s06-007): a completed turn's bounds, so an answer can
// be proved after a reload, and payload accounting, so memory metrics stay truthful while rows
// live in the database. Nothing here stores rows; it only remembers counts and the turn bounds.

import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import type { AgentCompletionCursor } from "../../../server/agent/agent-timeline-store-types.js";
import { estimateTimelinePayloadBytes } from "../../../server/agent/timeline-projection.js";

/** The fields of a timeline head this module needs. */
export interface TimelineHeadSnapshot {
  epoch: string;
  /** The last committed sequence number. */
  seq: number;
}

interface TurnBounds {
  turnId: string;
  /** The head the turn started at; its rows lie after this sequence. */
  afterSeq: number;
}

interface AgentAccount {
  items: number;
  bytes: number;
  loaded: boolean;
  lastSeq: number;
}

export interface TimelineAccountMetrics {
  totalItems: number;
  maxItemsPerAgent: number;
  retainedTimelines: number;
  closedTimelines: number;
  evictedTimelines: number;
  estimatedPayloadBytes: number;
  closedEstimatedPayloadBytes: number;
}

/**
 * Tracks the completion cursor and payload accounting for every agent whose history the daemon
 * serves. One instance per `AgentManager`; it is never a second copy of the rows.
 */
export class TimelineGuarantees {
  private readonly turns = new Map<string, TurnBounds>();
  private readonly accounts = new Map<string, AgentAccount>();

  /** Records where a turn starts, from the last sequence this manager has seen written. */
  beginTurn(agentId: string, turnId: string): void {
    this.turns.set(agentId, { turnId, afterSeq: this.lastRecordedSeq(agentId) });
  }

  /**
   * The completed turn's bounds, or null when no turn is open or the history no longer continues
   * from where the turn started (a rewind, a provider switch, or a replaced history).
   */
  captureCursor(agentId: string, head: TimelineHeadSnapshot | null): AgentCompletionCursor | null {
    const turn = this.turns.get(agentId);
    if (!turn || !head || head.seq < turn.afterSeq) return null;
    return {
      epoch: head.epoch,
      seq: head.seq,
      agentId,
      turnId: turn.turnId,
      afterSeq: turn.afterSeq,
    };
  }

  /** Forgets a turn that ended without a proof (cancelled, stale, or failed). */
  endTurn(agentId: string): void {
    this.turns.delete(agentId);
  }

  /** Seeds an agent's accounting from its stored rows, the first time it is read. */
  seed(
    agentId: string,
    items: readonly AgentTimelineItem[],
    loaded: boolean,
    lastSeq = 0,
  ): void {
    this.accounts.set(agentId, {
      items: items.length,
      bytes: items.reduce((total, item) => total + estimateTimelinePayloadBytes(item), 0),
      loaded,
      lastSeq,
    });
  }

  isTracked(agentId: string): boolean {
    return this.accounts.has(agentId);
  }

  /** The last sequence this manager has seen committed for the agent. */
  lastRecordedSeq(agentId: string): number {
    return this.accounts.get(agentId)?.lastSeq ?? 0;
  }

  /** Counts one committed row. */
  noteAppend(agentId: string, item: AgentTimelineItem, seq: number): void {
    const account = this.accounts.get(agentId);
    if (!account) {
      this.accounts.set(agentId, {
        items: 1,
        bytes: estimateTimelinePayloadBytes(item),
        loaded: true,
        lastSeq: seq,
      });
      return;
    }
    account.items += 1;
    account.bytes += estimateTimelinePayloadBytes(item);
    account.lastSeq = Math.max(account.lastSeq, seq);
  }

  /** Removes retired rows from the accounting. */
  noteRetired(agentId: string, items: readonly AgentTimelineItem[]): void {
    const account = this.accounts.get(agentId);
    if (!account) return;
    account.items = Math.max(0, account.items - items.length);
    account.bytes = Math.max(
      0,
      account.bytes - items.reduce((total, item) => total + estimateTimelinePayloadBytes(item), 0),
    );
  }

  /** Replaces the accounting after a history is rewritten under a new epoch. */
  reset(agentId: string, items: readonly AgentTimelineItem[], lastSeq = 0): void {
    this.seed(agentId, items, this.accounts.get(agentId)?.loaded ?? false, lastSeq);
  }

  /** Marks whether the agent currently has a live runtime, for the closed-payload metric. */
  markLoaded(agentId: string, loaded: boolean): void {
    const account = this.accounts.get(agentId);
    if (account) account.loaded = loaded;
  }

  forget(agentId: string): void {
    this.turns.delete(agentId);
    this.accounts.delete(agentId);
  }

  /**
   * The metrics the daemon reports. `evictedTimelines` is always 0: rows live in SQLite and the
   * backend keeps no resident projection to evict, so there is nothing to release per agent.
   */
  metrics(isLoaded: (agentId: string) => boolean): TimelineAccountMetrics {
    let totalItems = 0;
    let maxItemsPerAgent = 0;
    let retainedTimelines = 0;
    let closedTimelines = 0;
    let estimatedPayloadBytes = 0;
    let closedEstimatedPayloadBytes = 0;
    for (const [agentId, account] of this.accounts) {
      retainedTimelines += 1;
      totalItems += account.items;
      maxItemsPerAgent = Math.max(maxItemsPerAgent, account.items);
      estimatedPayloadBytes += account.bytes;
      if (!isLoaded(agentId)) {
        closedTimelines += 1;
        closedEstimatedPayloadBytes += account.bytes;
      }
    }
    return {
      totalItems,
      maxItemsPerAgent,
      retainedTimelines,
      closedTimelines,
      evictedTimelines: 0,
      estimatedPayloadBytes,
      closedEstimatedPayloadBytes,
    };
  }
}
