// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { randomUUID } from "node:crypto";
import { TimelineProjection, type ProjectedTimelineRow } from "./timeline-projection.js";
import { limitAgentTimelineItemContent } from "./agent-timeline-content.js";
import type { AgentMetric, AgentTimelineItem } from "./agent-sdk-types.js";
import type {
  AgentTimelineCursor,
  AgentTimelineFetchOptions,
  AgentTimelineFetchResult,
  AgentTimelineRow,
} from "./agent-timeline-store-types.js";

export interface SeedAgentTimelineOptions {
  items?: readonly AgentTimelineItem[];
  rows?: readonly AgentTimelineRow[];
  epoch?: string;
  nextSeq?: number;
  timestamp?: string;
}

interface AgentTimelineState {
  epoch: string;
  projection: TimelineProjection | null;
  minSeq: number;
  nextSeq: number;
  completionTurn: { turnId: string; afterSeq: number } | null;
  revision: number;
}
export interface AgentCompletionCursor extends AgentTimelineCursor {
  agentId: string;
  turnId: string;
  afterSeq: number;
}
const DEFAULT_TIMELINE_FETCH_LIMIT = 200;
function restoredCompletion(
  previous: AgentTimelineState | undefined,
  epoch: string,
  nextSeq: number,
) {
  if (previous?.projection !== null || previous.epoch !== epoch || previous.nextSeq !== nextSeq)
    return null;
  return previous.completionTurn;
}
function cloneRow<T extends AgentTimelineRow>(row: T): T {
  return { ...row };
}

export class InMemoryAgentTimelineStore {
  private readonly states = new Map<string, AgentTimelineState>();

  has(agentId: string): boolean {
    return this.states.get(agentId)?.projection != null;
  }

  initialize(agentId: string, options?: SeedAgentTimelineOptions): void {
    const timestamp = options?.timestamp ?? new Date().toISOString();
    const rows = options?.rows?.length
      ? options.rows.map(cloneRow)
      : this.buildRowsFromItems(options?.items ?? [], options?.nextSeq ?? 1, timestamp);
    const nextSeq = rows.reduce((next, row) => Math.max(next, row.seq + 1), options?.nextSeq ?? 1);
    const projection = new TimelineProjection(rows);
    const epoch = options?.epoch ?? randomUUID();
    const previous = this.states.get(agentId);
    this.states.set(agentId, {
      epoch,
      projection,
      minSeq: projection.getRows()[0]?.seqStart ?? 0,
      nextSeq,
      completionTurn: restoredCompletion(previous, epoch, nextSeq),
      revision: 0,
    });
  }

  /** Drop only regenerable payloads. Keep lightweight completion/epoch identity for reload. */
  captureEviction(agentId: string) {
    const state = this.states.get(agentId);
    if (!state?.projection) return null;
    const revision = state.revision;
    const projection = state.projection;
    return {
      cursor: { epoch: state.epoch, seq: state.nextSeq - 1 },
      commit: () => {
        if (
          this.states.get(agentId) !== state ||
          state.revision !== revision ||
          state.projection !== projection
        )
          return false;
        state.projection = null;
        return true;
      },
    };
  }

  getMetricsSnapshot(isLoaded: (agentId: string) => boolean) {
    let retainedTimelines = 0;
    let closedTimelines = 0;
    let evictedTimelines = 0;
    let totalItems = 0;
    let maxItemsPerAgent = 0;
    let estimatedPayloadBytes = 0;
    let closedEstimatedPayloadBytes = 0;
    for (const [id, state] of this.states) {
      if (!state.projection) {
        evictedTimelines++;
        continue;
      }
      retainedTimelines++;
      totalItems += state.projection.size;
      maxItemsPerAgent = Math.max(maxItemsPerAgent, state.projection.size);
      estimatedPayloadBytes += state.projection.estimatedPayloadBytes;
      if (!isLoaded(id)) {
        closedTimelines++;
        closedEstimatedPayloadBytes += state.projection.estimatedPayloadBytes;
      }
    }
    return {
      totalItems,
      maxItemsPerAgent,
      retainedTimelines,
      closedTimelines,
      evictedTimelines,
      estimatedPayloadBytes,
      closedEstimatedPayloadBytes,
    };
  }

  delete(agentId: string): void {
    this.states.delete(agentId);
  }

  getItems(agentId: string): AgentTimelineItem[] {
    return this.requireState(agentId)
      .projection.getRows()
      .map((row) => row.item);
  }

  getLatestTurnItems(agentId: string, limit: number): AgentTimelineItem[] {
    return this.requireState(agentId).projection.getLatestTurnItems(limit);
  }

  getRows(agentId: string): ProjectedTimelineRow[] {
    return this.requireState(agentId).projection.getRows().map(cloneRow);
  }

  getSubmittedUserMessage(agentId: string, clientMessageId: string): AgentTimelineRow | null {
    const row = this.requireState(agentId)
      .projection.getRows()
      .find(
        (candidate) =>
          candidate.item.type === "user_message" &&
          candidate.item.clientMessageId === clientMessageId,
      );
    return row ? cloneRow(row) : null;
  }

  enrichSubmittedUserMessage(
    agentId: string,
    clientMessageId: string,
    providerMessageId: string,
  ): AgentTimelineRow | null {
    const state = this.requireState(agentId);
    const row = state.projection.enrichSubmittedUserMessage(clientMessageId, providerMessageId);
    if (row) state.revision++;
    return row;
  }

  /** Records a completed turn's metrics on its footer row. Null when the turn has none. */
  stampTurnMetrics(
    agentId: string,
    metrics: AgentMetric[],
    options?: { turnId?: string },
  ): AgentTimelineRow | null {
    return this.requireState(agentId).projection.stampTurnMetrics(metrics, options?.turnId);
  }

  getEpoch(agentId: string): string {
    return this.requireState(agentId).epoch;
  }

  getCursor(agentId: string): AgentTimelineCursor {
    const state = this.requireState(agentId);
    return { epoch: state.epoch, seq: state.nextSeq - 1 };
  }

  getHead(agentId: string): { epoch: string; seq: number } {
    const state = this.requireState(agentId);
    return { epoch: state.epoch, seq: state.nextSeq - 1 };
  }

  beginTurn(agentId: string, turnId: string): void {
    const state = this.requireState(agentId);
    state.completionTurn = { turnId, afterSeq: state.nextSeq - 1 };
    state.revision++;
  }

  getCompletionCursor(agentId: string): AgentCompletionCursor | null {
    const state = this.states.get(agentId);
    if (!state?.completionTurn) return null;
    return { epoch: state.epoch, seq: state.nextSeq - 1, agentId, ...state.completionTurn };
  }

  fetch(agentId: string, options?: AgentTimelineFetchOptions): AgentTimelineFetchResult {
    const state = this.requireState(agentId);
    const direction = options?.direction ?? "tail";
    const cursor = options?.cursor;
    const hasRows = state.minSeq !== 0;
    const window = { minSeq: state.minSeq, maxSeq: state.nextSeq - 1, nextSeq: state.nextSeq };
    const staleCursor = cursor !== undefined && cursor.epoch !== state.epoch;
    const gap =
      !staleCursor &&
      direction === "after" &&
      cursor !== undefined &&
      hasRows &&
      cursor.seq < state.minSeq - 1;
    const reset = staleCursor || gap;
    const page = state.projection.selectPage({
      bounds: window,
      direction: reset ? "tail" : direction,
      cursorSeq: cursor?.seq,
      limit: options?.limit ?? DEFAULT_TIMELINE_FETCH_LIMIT,
      wholeTurns: options?.wholeTurns,
    });
    return {
      epoch: state.epoch,
      direction,
      reset,
      staleCursor,
      gap,
      window,
      hasOlder: page.hasOlder,
      hasNewer: page.hasNewer,
      startSeq: page.startSeq,
      endSeq: page.endSeq,
      // Stored rows are already within budget; this bounds assistant and reasoning merges.
      rows: page.entries.map((entry) =>
        Object.assign({ seq: entry.seqEnd }, entry, {
          item: limitAgentTimelineItemContent(entry.item),
        }),
      ),
    };
  }

  append(
    agentId: string,
    item: AgentTimelineItem,
    options?: { timestamp?: string; providerMessageId?: string; turnId?: string },
  ): AgentTimelineRow {
    const state = this.requireState(agentId);
    const row: AgentTimelineRow = {
      seq: state.nextSeq,
      timestamp: options?.timestamp ?? new Date().toISOString(),
      item,
      ...(options?.turnId ? { turnId: options.turnId } : {}),
      ...(options?.providerMessageId ? { providerMessageId: options.providerMessageId } : {}),
    };
    state.nextSeq += 1;
    state.revision++;
    if (state.minSeq === 0) state.minSeq = row.seq;
    state.projection.append(row);
    return cloneRow(row);
  }

  getLastItem(agentId: string): AgentTimelineItem | null {
    const state = this.requireState(agentId);
    return state.projection.getLastItem(state.nextSeq - 1);
  }

  getLastAssistantMessage(agentId: string): string | null {
    return this.requireState(agentId).projection.getLastAssistantMessage();
  }

  private requireState(agentId: string): AgentTimelineState & { projection: TimelineProjection } {
    const state = this.states.get(agentId);
    if (!state?.projection) {
      throw new Error(`Unknown agent '${agentId}'`);
    }
    return state as AgentTimelineState & { projection: TimelineProjection };
  }

  private buildRowsFromItems(
    items: readonly AgentTimelineItem[],
    startSeq: number,
    timestamp: string,
  ): AgentTimelineRow[] {
    let nextSeq = startSeq;
    return items.map((item) => {
      const row: AgentTimelineRow = {
        seq: nextSeq,
        timestamp,
        item,
      };
      nextSeq += 1;
      return row;
    });
  }
}
