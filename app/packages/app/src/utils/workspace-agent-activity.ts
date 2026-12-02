// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";
import { isTopLevelActivityAgent, topLevelAgentActivityBucket } from "./top-level-agent-activity";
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
  if (agent.turn.phase === "open") return "running";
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
  const latestActivityAtByWorkspaceId = new Map<string, Date>();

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
    const latestActivityAt = latestActivityAtByWorkspaceId.get(agent.workspaceId);
    if (latestActivityAt && enteredAt <= latestActivityAt) {
      continue;
    }
    latestActivityAtByWorkspaceId.set(agent.workspaceId, enteredAt);

    const status = topLevelAgentActivityBucket(agent, agents);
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

  preserveActivityReferences(activityByWorkspaceId, previous);

  if (previous && areWorkspaceAgentActivityIndexesIdentical(previous, activityByWorkspaceId)) {
    return copyActivityIndex(previous);
  }
  return activityByWorkspaceId;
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
  previous?: ReadonlyMap<string, WorkspaceAgentActivity>,
): void {
  for (const [workspaceId, activity] of activityByWorkspaceId) {
    const previousActivity = previous?.get(workspaceId);
    if (
      previousActivity?.agentId === activity.agentId &&
      previousActivity.status === activity.status &&
      previousActivity.lastPromptPreview === activity.lastPromptPreview
    ) {
      activityByWorkspaceId.set(workspaceId, previousActivity);
    } else if (
      previousActivity?.agentId === activity.agentId &&
      previousActivity.status === activity.status
    ) {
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
