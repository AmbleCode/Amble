import type { PetState } from "@/features/agent-session/bots/pets";
import type { Dot, DotChat } from "../model";

/**
 * Where a bot sits in the hub. Only what the agent itself reported places a bot in "needs" or
 * "working": a saved link or an unsent draft is never evidence of running or finished work.
 */
export type HubBucket = "needs" | "working" | "ready";
export type HubReason = "approval" | "failed" | "working" | "draft" | "idle";

export interface HubItem {
  dot: Dot;
  bucket: HubBucket;
  reason: HubReason;
  draft: string | null;
  chat: DotChat | null;
}

export interface HubSummary {
  needs: HubItem[];
  working: HubItem[];
  ready: HubItem[];
}

export function classifyHubBot(
  state: PetState | undefined,
  hasDraft: boolean,
): Pick<HubItem, "bucket" | "reason"> {
  if (state === "waiting") return { bucket: "needs", reason: "approval" };
  if (state === "failed") return { bucket: "needs", reason: "failed" };
  if (state === "run") return { bucket: "working", reason: "working" };
  return { bucket: "ready", reason: hasDraft ? "draft" : "idle" };
}

/**
 * Groups bots by what they need from the person. Order inside a group keeps the list's own order
 * (a saved or recency order), except that approvals come before failures.
 */
export function buildHub(
  bots: readonly Dot[],
  states: ReadonlyMap<string, PetState>,
  tasks: Readonly<Record<string, string>>,
  latestChats: ReadonlyMap<string, DotChat>,
): HubSummary {
  const summary: HubSummary = { needs: [], working: [], ready: [] };
  for (const dot of bots) {
    const draft = tasks[dot.id]?.trim() || null;
    const { bucket, reason } = classifyHubBot(states.get(dot.id), Boolean(draft));
    summary[bucket].push({ dot, bucket, reason, draft, chat: latestChats.get(dot.id) ?? null });
  }
  // Array.prototype.sort is stable, so equal reasons keep their order.
  summary.needs.sort((a, b) => Number(a.reason === "failed") - Number(b.reason === "failed"));
  return summary;
}
