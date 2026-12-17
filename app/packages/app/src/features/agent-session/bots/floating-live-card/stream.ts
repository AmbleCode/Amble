// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit):
// ios/Conduit/Cards/FloatingLiveCardController.swift (live update matching).
import type { GenerativeResult } from "@getpaseo/protocol/bot-generative-results";
import type { StreamItem } from "@/types/stream";
import { parseGenerativeCard } from "../generative-results/model";
import { isFloatEligible, liveCardIdentity } from "./model";

export interface FloatingLiveCardStreamMatch {
  result: GenerativeResult;
  item: StreamItem;
}

/** Finds the newest completed drawing call with this live card identity. */
export function latestMatchingGenerativeCard(
  items: readonly StreamItem[],
  identity: string,
): FloatingLiveCardStreamMatch | null {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (!item || item.kind !== "tool_call" || item.payload.source !== "agent") continue;
    const data = item.payload.data;
    const result = parseGenerativeCard(data.name, data.status, data.detail);
    if (!result || !isFloatEligible(result)) continue;
    if (liveCardIdentity(result) === identity) return { result, item };
  }
  return null;
}

export interface FloatingLiveCardSessionStreams {
  agentStreamTail?: Map<string, StreamItem[]>;
  agentStreamHead?: Map<string, StreamItem[]>;
}

/**
 * Looks in the chat's tail and head lanes, in display order, for the newest
 * card matching a floating card. A different chat never matches by identity.
 */
export function latestMatchingGenerativeCardForAgent(
  session: FloatingLiveCardSessionStreams | null | undefined,
  agentId: string,
  identity: string,
): FloatingLiveCardStreamMatch | null {
  if (!session) return null;
  const head = session.agentStreamHead?.get(agentId) ?? [];
  const tail = session.agentStreamTail?.get(agentId) ?? [];
  return (
    latestMatchingGenerativeCard(head, identity) ?? latestMatchingGenerativeCard(tail, identity)
  );
}
