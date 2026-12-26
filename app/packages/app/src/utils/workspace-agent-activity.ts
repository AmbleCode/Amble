// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { getWorkspaceStateBucketPriority } from "@getpaseo/protocol/agent-state-bucket";
import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";
import { isTopLevelActivityAgent, topLevelAgentActivityBucket } from "./top-level-agent-activity";
import { aggregateSidebarStateBuckets, deriveSidebarStateBucket } from "./sidebar-agent-state";
import type { StreamItem } from "@/types/stream";

export interface WorkspaceAgentActivity {
  agentId: string;
  status: WorkspaceDescriptor["status"];
  enteredAt: Date | null;
  lastPromptPreview?: string;
}

const PROMPT_PREVIEW_MAX_LENGTH = 120;

// Stream arrays are replaced, never mutated, so a result is valid for as long as both arrays are
// the same objects. This keeps whole-index rebuilds from rescanning every unchanged chat.
const lastPreviewByTail = new WeakMap<
  readonly StreamItem[],
  { head: readonly StreamItem[]; preview: string | null }
>();

export function getLastUserMessagePreview(
  tail: readonly StreamItem[],
  head: readonly StreamItem[] = [],
): string | null {
  const cached = lastPreviewByTail.get(tail);
  if (cached && cached.head === head) return cached.preview;
  const preview = computeLastUserMessagePreview(tail, head);
  if (tail.length > 0) lastPreviewByTail.set(tail, { head, preview });
  return preview;
}

function computeLastUserMessagePreview(
  tail: readonly StreamItem[],
  head: readonly StreamItem[],
): string | null {
  let latestTimestamp = -Infinity;
  let latestText: string | null = null;

  for (const items of [tail, head]) {
    for (const item of items) {
      if (item.kind !== "user_message") continue;
      const timestamp = item.timestamp.getTime();
      if (timestamp < latestTimestamp) continue;
      latestTimestamp = timestamp;
      latestText = item.text;
    }
  }

  if (latestText === null) return null;
  const collapsed = latestText.replace(/\s+/g, " ").trim();
  if (!collapsed) return null;
  if (collapsed.length <= PROMPT_PREVIEW_MAX_LENGTH) return collapsed;
  return `${collapsed.slice(0, PROMPT_PREVIEW_MAX_LENGTH - 1)}…`;
}

export function updateWorkspaceAgentActivityPrompt(input: {
  activityByWorkspaceId: Map<string, WorkspaceAgentActivity>;
  agentId: string;
  tail: readonly StreamItem[];
  head: readonly StreamItem[];
}): Map<string, WorkspaceAgentActivity> {
  let workspaceId: string | null = null;
  let activity: WorkspaceAgentActivity | undefined;
  for (const [candidateWorkspaceId, candidateActivity] of input.activityByWorkspaceId) {
    if (candidateActivity.agentId !== input.agentId) continue;
    workspaceId = candidateWorkspaceId;
    activity = candidateActivity;
    break;
  }

  if (workspaceId === null || !activity) return input.activityByWorkspaceId;

  const lastPromptPreview = getLastUserMessagePreview(input.tail, input.head);
  if (activity.lastPromptPreview === lastPromptPreview) return input.activityByWorkspaceId;

  const nextActivity: WorkspaceAgentActivity = { ...activity };
  if (lastPromptPreview) nextActivity.lastPromptPreview = lastPromptPreview;
  else delete nextActivity.lastPromptPreview;

  return new Map(input.activityByWorkspaceId).set(workspaceId, nextActivity);
}

export function workspaceAgentStatus(agent: Agent): Agent["status"] {
  if (agent.turn.phase !== "idle") return "running";
  return agent.status === "running" ? "idle" : agent.status;
}

export function buildWorkspaceAgentActivityIndex(
  agents: ReadonlyMap<string, Agent>,
  previous?: ReadonlyMap<string, WorkspaceAgentActivity>,
  streams?: {
    tails: ReadonlyMap<string, readonly StreamItem[]>;
    heads: ReadonlyMap<string, readonly StreamItem[]>;
  },
): Map<string, WorkspaceAgentActivity> {
  const activityByWorkspaceId = new Map<string, WorkspaceAgentActivity>();

  for (const agent of agents.values()) {
    if (
      agent.archivedAt ||
      agent.background ||
      !agent.workspaceId ||
      !isTopLevelActivityAgent(agent, agents)
    ) {
      continue;
    }

    const enteredAt = agent.attentionTimestamp ?? agent.updatedAt;
    // Amble rolls children up into the root; a root waiting on agents it started shows waiting.
    const status = aggregateSidebarStateBuckets([
      topLevelAgentActivityBucket(agent, agents),
      deriveSidebarStateBucket({
        status: workspaceAgentStatus(agent),
        backgroundWork: agent.backgroundWork,
        waitingOn: agent.waitingOn,
        pendingPermissionCount: agent.pendingPermissions.length,
        requiresAttention: agent.requiresAttention,
        attentionReason: agent.attentionReason,
      }),
    ]);
    const current = activityByWorkspaceId.get(agent.workspaceId);
    if (!outranks(status, enteredAt, current)) {
      continue;
    }
    const previousActivity = previous?.get(agent.workspaceId);
    const lastPromptPreview =
      getLastUserMessagePreview(
        streams?.tails.get(agent.id) ?? [],
        streams?.heads.get(agent.id) ?? [],
      ) ??
      (previousActivity?.agentId === agent.id ? previousActivity.lastPromptPreview : undefined);
    activityByWorkspaceId.set(agent.workspaceId, {
      agentId: agent.id,
      status,
      enteredAt,
      ...(lastPromptPreview ? { lastPromptPreview } : {}),
    });
  }

  preserveActivityReferences(activityByWorkspaceId, previous, agents);

  if (previous && areWorkspaceAgentActivityIndexesIdentical(previous, activityByWorkspaceId)) {
    return copyActivityIndex(previous);
  }
  return activityByWorkspaceId;
}

function outranks(
  status: WorkspaceAgentActivity["status"],
  enteredAt: Date,
  current: WorkspaceAgentActivity | undefined,
): boolean {
  if (!current) return true;
  const priorityDifference =
    getWorkspaceStateBucketPriority(status) - getWorkspaceStateBucketPriority(current.status);
  return (
    priorityDifference < 0 ||
    (priorityDifference === 0 && (!current.enteredAt || enteredAt > current.enteredAt))
  );
}

function areWorkspaceAgentActivityIndexesIdentical(
  previous: ReadonlyMap<string, WorkspaceAgentActivity>,
  next: ReadonlyMap<string, WorkspaceAgentActivity>,
): boolean {
  if (previous.size !== next.size) {
    return false;
  }
  for (const [workspaceId, activity] of next) {
    if (previous.get(workspaceId) !== activity) {
      return false;
    }
  }
  return true;
}

function preserveActivityReferences(
  activityByWorkspaceId: Map<string, WorkspaceAgentActivity>,
  previous: ReadonlyMap<string, WorkspaceAgentActivity> | undefined,
  agents: ReadonlyMap<string, { attentionTimestamp?: Date | null }>,
): void {
  for (const [workspaceId, activity] of activityByWorkspaceId) {
    const previousActivity = previous?.get(workspaceId);
    if (previousActivity?.status !== activity.status) continue;
    if (previousActivity.agentId === activity.agentId) {
      activityByWorkspaceId.set(
        workspaceId,
        previousActivity.lastPromptPreview === activity.lastPromptPreview
          ? previousActivity
          : { ...activity, enteredAt: previousActivity.enteredAt },
      );
      continue;
    }
    // A working agent bumps `updatedAt` on every usage update, so with two of them in one
    // workspace the latest one alternates. Only an attention event is a new entry time; an
    // `updatedAt` bump keeps the time the workspace entered this status.
    if (!agents.get(activity.agentId)?.attentionTimestamp) {
      activityByWorkspaceId.set(workspaceId, {
        ...activity,
        enteredAt: previousActivity.enteredAt,
      });
    }
  }
}

function copyActivityIndex(previous: ReadonlyMap<string, WorkspaceAgentActivity>) {
  return previous instanceof Map ? previous : new Map(previous);
}
