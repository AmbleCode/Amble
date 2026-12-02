import type {
  FetchAgentTimelinePayload,
  FetchAgentTimelineOptions,
} from "@getpaseo/client/internal/daemon-client";
import { processTimelineResponse, type TimelineCursor } from "@/timeline/session-stream-reducers";
import type { StreamItem } from "@/types/stream";
import { selectEntriesAtForkBoundary } from "./model";

export interface ChatHistoryBoundary {
  epoch: string;
  seq: number;
}

export interface ChatHistoryTimeline {
  tail: StreamItem[];
  head: StreamItem[];
  cursor: TimelineCursor | undefined;
  hasOlder: boolean;
}

export type ChatHistoryPageResult =
  | { kind: "timeline"; timeline: ChatHistoryTimeline }
  /** The source timeline was rewritten or an entry crosses the fork point. */
  | { kind: "boundary_unavailable" };

export function chatHistoryPageRequest(input: {
  boundary: ChatHistoryBoundary;
  current: ChatHistoryTimeline | null;
  limit: number;
}): FetchAgentTimelineOptions | null {
  if (!input.current) {
    return {
      direction: "before",
      cursor: { epoch: input.boundary.epoch, seq: input.boundary.seq + 1 },
      limit: input.limit,
      projection: "projected",
    };
  }
  const firstSeq = input.current.cursor?.startSeq;
  if (!input.current.hasOlder || firstSeq === undefined) return null;
  return {
    direction: "before",
    cursor: { epoch: input.boundary.epoch, seq: firstSeq },
    limit: input.limit,
    projection: "projected",
  };
}

/**
 * Applies one page of the source agent's timeline, presenting the history up to the fork point
 * as if it were the whole timeline. Nothing after the boundary is ever applied.
 */
export function applyChatHistoryPage(input: {
  boundary: ChatHistoryBoundary;
  current: ChatHistoryTimeline | null;
  payload: FetchAgentTimelinePayload;
}): ChatHistoryPageResult {
  const { boundary, current, payload } = input;
  if (payload.epoch !== boundary.epoch || payload.staleCursor || payload.reset) {
    return { kind: "boundary_unavailable" };
  }
  const entries = selectEntriesAtForkBoundary(payload.entries, boundary.seq);
  if (!entries) return { kind: "boundary_unavailable" };
  const isFirstPage = current === null;
  const result = processTimelineResponse({
    payload: {
      agentId: payload.agentId,
      direction: isFirstPage ? "tail" : "before",
      projection: payload.projection,
      reset: false,
      epoch: payload.epoch,
      window: {
        minSeq: payload.window.minSeq,
        maxSeq: Math.min(payload.window.maxSeq, boundary.seq),
        nextSeq: boundary.seq + 1,
      },
      startCursor: payload.startCursor,
      endCursor: payload.endCursor,
      entries,
      error: null,
      hasNewer: false,
      hasOlder: payload.hasOlder,
    },
    currentTail: current?.tail ?? [],
    currentHead: current?.head ?? [],
    currentCursor: current?.cursor,
    isInitializing: isFirstPage,
    hasActiveInitDeferred: isFirstPage,
    initRequestDirection: "tail",
    sendingClientMessageIds: [],
  });
  return {
    kind: "timeline",
    timeline: {
      tail: result.tail,
      head: result.head,
      cursor: result.cursor ?? current?.cursor,
      hasOlder: payload.hasOlder,
    },
  };
}
