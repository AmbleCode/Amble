// Based on hermes-agent agent/subagents/effect_occurrences.py (`pending_calls`), MIT,
// Copyright (c) 2025 Nous Research.
// Changes for Amble: the walk reads the agent's timeline rows, not a chat transcript.
//
// Which tool calls of the request a restart cut off have no ending? A provider may reuse a call id,
// so an answered call must never hide a later unanswered call that reuses its id, and a call that
// only ended as canceled (the restart stopped it) still counts as unfinished. The walk pairs each
// ending with one call occurrence, in order, and never across a user turn.
import type { AgentTimelineItem, ToolCallTimelineItem } from "../agent-sdk-types.js";

export interface PendingCall {
  item: ToolCallTimelineItem;
  /** The call id, suffixed `#n` when the provider reused it within the request. */
  occurrence: string;
}

interface Occurrence extends PendingCall {
  settled: boolean;
}

/** Calls of the last request that never finished, in the order they were made. */
export function pendingCalls(timeline: readonly AgentTimelineItem[]): PendingCall[] {
  let start = 0;
  for (let index = timeline.length - 1; index >= 0; index--) {
    if (timeline[index]?.type === "user_message") {
      start = index + 1;
      break;
    }
  }
  const minted = new Map<string, number>();
  const open = new Map<string, Occurrence>();
  const occurrences: Occurrence[] = [];
  const mint = (item: ToolCallTimelineItem, settled: boolean): Occurrence => {
    const count = (minted.get(item.callId) ?? 0) + 1;
    minted.set(item.callId, count);
    const occurrence = {
      item,
      occurrence: count === 1 ? item.callId : `${item.callId}#${count}`,
      settled,
    };
    occurrences.push(occurrence);
    return occurrence;
  };
  for (const item of timeline.slice(start)) {
    if (item.type !== "tool_call" || item.agentMessage) continue;
    const current = open.get(item.callId);
    if (item.status === "completed" || item.status === "failed") {
      if (current) {
        current.item = item;
        current.settled = true;
        open.delete(item.callId);
      } else mint(item, true);
      continue;
    }
    // Running, or canceled by the restart: the call has no ending yet.
    if (current) current.item = item;
    else open.set(item.callId, mint(item, false));
  }
  return occurrences
    .filter((entry) => !entry.settled)
    .map(({ item, occurrence }) => ({ item, occurrence }));
}
