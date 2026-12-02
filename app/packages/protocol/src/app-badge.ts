// The phone's app icon number (ADR-0356): the chats waiting on the person.
//
// A chat is a top-level agent. Its children roll into it, so a delegated task never counts on its
// own. The phone counts from its agent directory; a host counts its own chats for the number it
// puts on a push. Both read the same buckets (agent-state-bucket.ts).
import { z } from "zod";
import {
  getWorkspaceStateBucketPriority,
  type WorkspaceStateBucket,
} from "./agent-state-bucket.js";

/**
 * `unread`: chats with an unseen reply or something waiting on the person.
 * `needs_you`: only chats waiting on the person (Activity's "Needs your input", which holds
 * approvals, questions and unread failures).
 */
export const AppBadgeModeSchema = z.enum(["unread", "needs_you", "off"]);
export type AppBadgeMode = z.infer<typeof AppBadgeModeSchema>;

export const MAX_APP_BADGE_COUNT = 9999;

/** Sent with a push registration, only to a host that advertises `features.pushAppBadge`. */
export const PushAppBadgeSchema = z.object({
  mode: AppBadgeModeSchema,
  /** Chats waiting on this device's other computers, as the phone last knew them. */
  otherComputers: z.number().int().min(0).max(MAX_APP_BADGE_COUNT),
});
export type PushAppBadge = z.infer<typeof PushAppBadgeSchema>;

export function isAppBadgeBucket(bucket: WorkspaceStateBucket, mode: AppBadgeMode): boolean {
  if (mode === "off") return false;
  if (bucket === "needs_input" || bucket === "failed") return true;
  return mode === "unread" && bucket === "attention";
}

export interface AppBadgeAgent {
  id: string;
  /** Set only for a child of an agent on the same computer. */
  parentAgentId: string | null;
  bucket: WorkspaceStateBucket;
}

/** How many top-level chats count under `mode`. Pass only live-in-the-directory, unarchived agents. */
export function countAppBadgeChats(agents: readonly AppBadgeAgent[], mode: AppBadgeMode): number {
  if (mode === "off") return 0;
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const roots = new Map<string, WorkspaceStateBucket>();
  for (const agent of byId.values()) {
    if (!agent.parentAgentId) roots.set(agent.id, agent.bucket);
  }
  for (const child of byId.values()) {
    let parentId = child.parentAgentId;
    const visited = new Set<string>();
    while (parentId && !visited.has(parentId)) {
      const rootBucket = roots.get(parentId);
      if (rootBucket !== undefined) {
        if (
          getWorkspaceStateBucketPriority(child.bucket) <
          getWorkspaceStateBucketPriority(rootBucket)
        ) {
          roots.set(parentId, child.bucket);
        }
        break;
      }
      visited.add(parentId);
      parentId = byId.get(parentId)?.parentAgentId ?? null;
    }
  }
  let count = 0;
  for (const bucket of roots.values()) {
    if (isAppBadgeBucket(bucket, mode)) count += 1;
  }
  return Math.min(count, MAX_APP_BADGE_COUNT);
}
