import type { PetState } from "@/features/agent-session/bots/pets";
import type { Dot, DotChat } from "../model";
import type { SidebarStateBucket } from "@/utils/sidebar-agent-state";

/**
 * Where a bot sits in the hub. Only what the agent itself reported places a bot in "needs" or
 * "working": a saved link or an unsent draft is never evidence of running or finished work.
 */
export type HubBucket = "needs" | "working" | "ready";
export type HubReason = "approval" | "failed" | "working" | "draft" | "idle";

/** A Bot's status as the Bots list draws it (`next/bot-status.ts`). */
export interface HubStatus {
  bucket: SidebarStateBucket | null;
  /** What the list writes under the name, which the status icon cannot say. */
  note?: string;
}

export interface HubItem {
  dot: Dot;
  bucket: HubBucket;
  reason: HubReason;
  draft: string | null;
  chat: DotChat | null;
  /** Absent where no Bots list supplies one; the Bot's own agent report then stands. */
  status?: HubStatus;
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

/** The pose that stands for a list status; a finished chat is not one the hub groups by. */
function stateOfBucket(bucket: SidebarStateBucket | null): PetState {
  if (bucket === "needs_input") return "waiting";
  if (bucket === "failed") return "failed";
  return bucket === "running" ? "run" : "idle";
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
  statusOf?: (botId: string) => HubStatus | undefined,
): HubSummary {
  const summary: HubSummary = { needs: [], working: [], ready: [] };
  for (const dot of bots) {
    const draft = tasks[dot.id]?.trim() || null;
    const status = statusOf?.(dot.id);
    const state = status ? stateOfBucket(status.bucket) : states.get(dot.id);
    const { bucket, reason } = classifyHubBot(state, Boolean(draft));
    const chat = latestChats.get(dot.id) ?? null;
    summary[bucket].push({ dot, bucket, reason, draft, chat, status });
  }
  // Array.prototype.sort is stable, so equal reasons keep their order.
  summary.needs.sort((a, b) => Number(a.reason === "failed") - Number(b.reason === "failed"));
  return summary;
}
