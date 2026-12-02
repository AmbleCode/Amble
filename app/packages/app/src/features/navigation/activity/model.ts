import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";
import type { TodoEntry } from "@/types/stream";
import {
  isTopLevelActivityAgent,
  buildTopLevelAgentActivityBuckets,
} from "@/utils/top-level-agent-activity";
import { buildTaskProgressModel } from "@/composer/task-list/model";
import { deriveSidebarStateBucket, type SidebarStateBucket } from "@/utils/sidebar-agent-state";
import { normalizeWorkspaceOpaqueId } from "@/utils/workspace-identity";

/**
 * The developer Activity surface's shared model.
 *
 * Activity answers "what needs my attention or is working?". It is derived from the existing
 * session agent directory — the same data permission prompts, unread completions and running
 * turns already come from — so there is no second notification store and no fabricated history.
 *
 * The counting unit is one distinct, non-archived, top-level agent per host, keyed by
 * `serverId + agentId`. A workspace's latest root activity is a useful summary but can hide a
 * blocked sibling, so Activity and the project badges count agents, not workspaces.
 */
export type ActivityState = "needs_input" | "failed" | "ready" | "running";

export type ActivityFilter = "overview" | "needs_attention" | "working";

/** Anything a person still has to act on. Running agents are activity, not unread. */
export const ACTIVITY_ATTENTION_STATES: readonly ActivityState[] = [
  "needs_input",
  "failed",
  "ready",
];

const ACTIVITY_STATE_PRIORITY: Record<ActivityState, number> = {
  needs_input: 0,
  failed: 1,
  ready: 2,
  running: 3,
};

export interface ActivityTaskProgress {
  completed: number;
  total: number;
  currentTask: string | null;
}

export interface ActivityItem {
  /** `serverId\0agentId`, stable across renders. */
  key: string;
  serverId: string;
  agentId: string;
  workspaceId: string;
  projectId: string;
  projectName: string;
  workspaceName: string;
  title: string | null;
  state: ActivityState;
  pendingPermissionCount: number;
  lastError: string | null;
  attentionTimestamp: Date | null;
  taskProgress: ActivityTaskProgress | null;
}

export interface ActivityHostInput {
  serverId: string;
  agents: ReadonlyMap<string, Agent>;
  workspaces: ReadonlyMap<string, WorkspaceDescriptor>;
  tasks?: ReadonlyMap<string, TodoEntry[]>;
}

export interface ActivityProjectGroup {
  /** `serverId\0projectId`; same-named projects on different hosts stay separate. */
  key: string;
  serverId: string;
  projectId: string;
  projectName: string;
  items: ActivityItem[];
}

export interface ActivityCounts {
  total: number;
  byHost: Record<string, number>;
  byProject: Record<string, number>;
  byAgent: Record<string, number>;
}

export function activityAgentKey(serverId: string, agentId: string): string {
  return `${serverId}\u0000${agentId}`;
}

export function activityProjectKey(serverId: string, projectId: string): string {
  return `${serverId}\u0000${projectId}`;
}

/**
 * The bucket a live agent should be counted as, matching the sidebar's own transform: an open
 * turn is running even before the lifecycle status catches up, and a stale "running" status on a
 * closed turn is not live work.
 */
export function deriveAgentActivityBucket(agent: Agent): SidebarStateBucket {
  let status = agent.status;
  if (agent.turn.phase === "open") status = "running";
  else if (status === "running") status = "idle";
  return deriveSidebarStateBucket({
    status,
    pendingPermissionCount: agent.pendingPermissions.length,
    requiresAttention: agent.requiresAttention,
    attentionReason: agent.attentionReason ?? null,
  });
}

export function activityStateFromBucket(bucket: SidebarStateBucket): ActivityState | null {
  switch (bucket) {
    case "needs_input":
      return "needs_input";
    case "failed":
      return "failed";
    case "attention":
      return "ready";
    case "running":
      return "running";
    default:
      return null;
  }
}

/**
 * A visible top-level agent: not archived, placed in a workspace or project, and not a
 * child of another directory agent. Children roll into the parent across workspaces.
 */
export function isEligibleActivityAgent(agent: Agent, agents: ReadonlyMap<string, Agent>): boolean {
  return isTopLevelActivityAgent(agent, agents);
}

function resolveWorkspace(
  workspaces: ReadonlyMap<string, WorkspaceDescriptor>,
  workspaceId: string,
): WorkspaceDescriptor | undefined {
  const direct = workspaces.get(workspaceId);
  if (direct) {
    return direct;
  }
  const normalized = normalizeWorkspaceOpaqueId(workspaceId);
  if (!normalized) {
    return undefined;
  }
  for (const workspace of workspaces.values()) {
    if (normalizeWorkspaceOpaqueId(workspace.id) === normalized) {
      return workspace;
    }
  }
  return undefined;
}

function buildTaskProgress(tasks: readonly TodoEntry[] | undefined): ActivityTaskProgress | null {
  if (!tasks || tasks.length === 0) {
    return null;
  }
  const model = buildTaskProgressModel({ tasks });
  return { completed: model.completed, total: model.total, currentTask: model.currentTask };
}

/**
 * Build the flat, host-scoped activity list. Only live top-level agents in the four activity states
 * are included; idle and archived agents remain in Library and History.
 */
// The host/agent traversal keeps the exact count and route context in one pass.
// oxlint-disable-next-line complexity
export function buildActivityItems(hosts: readonly ActivityHostInput[]): ActivityItem[] {
  const items: ActivityItem[] = [];
  for (const host of hosts) {
    const buckets = buildTopLevelAgentActivityBuckets(host.agents);
    for (const agent of host.agents.values()) {
      if (!isEligibleActivityAgent(agent, host.agents)) {
        continue;
      }
      const state = activityStateFromBucket(buckets.get(agent.id)!);
      if (!state) {
        continue;
      }
      const workspaceId = agent.workspaceId ?? "";
      const workspace = workspaceId
        ? resolveWorkspace(host.workspaces, workspaceId)
        : [...host.workspaces.values()].find(
            (candidate) =>
              candidate.projectId === agent.projectPlacement?.projectKey &&
              candidate.workspaceDirectory === agent.cwd,
          );
      items.push({
        key: activityAgentKey(host.serverId, agent.id),
        serverId: host.serverId,
        agentId: agent.id,
        workspaceId: workspace?.id ?? workspaceId,
        projectId: workspace?.projectId ?? agent.projectPlacement?.projectKey ?? "",
        projectName: workspace?.projectDisplayName ?? agent.projectPlacement?.projectName ?? "",
        workspaceName: workspace?.name ?? agent.projectPlacement?.workspaceName ?? "",
        title: agent.title,
        state,
        pendingPermissionCount: agent.pendingPermissions.length,
        lastError: agent.lastError ?? null,
        attentionTimestamp: agent.attentionTimestamp ?? null,
        taskProgress: buildTaskProgress(host.tasks?.get(agent.id)),
      });
    }
  }
  return items.sort(compareActivityItems);
}

function compareActivityItems(left: ActivityItem, right: ActivityItem): number {
  const priority = ACTIVITY_STATE_PRIORITY[left.state] - ACTIVITY_STATE_PRIORITY[right.state];
  if (priority !== 0) {
    return priority;
  }
  const leftTime = left.attentionTimestamp?.getTime() ?? 0;
  const rightTime = right.attentionTimestamp?.getTime() ?? 0;
  if (leftTime !== rightTime) {
    return rightTime - leftTime;
  }
  return left.key.localeCompare(right.key);
}

export function filterActivityItems(
  items: readonly ActivityItem[],
  filter: ActivityFilter,
): ActivityItem[] {
  if (filter === "overview") {
    return [...items];
  }
  if (filter === "working") {
    return items.filter((item) => item.state === "running");
  }
  return items.filter((item) => ACTIVITY_ATTENTION_STATES.includes(item.state));
}

/**
 * Group items by host + project so a project with several blocked agents shows every one of them
 * instead of collapsing to its latest. Groups keep the item order, so the most urgent project and
 * row come first.
 */
export function groupActivityByProject(items: readonly ActivityItem[]): ActivityProjectGroup[] {
  const groups = new Map<string, ActivityProjectGroup>();
  for (const item of items) {
    const key = activityProjectKey(item.serverId, item.projectId || item.workspaceId);
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        serverId: item.serverId,
        projectId: item.projectId,
        projectName: item.projectName,
        items: [],
      };
      groups.set(key, group);
    }
    group.items.push(item);
  }
  return [...groups.values()];
}

/**
 * The Activity page's reading order: what needs a person, then what is ready to review, then what
 * is still working. A failed agent still needs a person, so it stays under "needs input" instead
 * of getting its own section. Empty sections are omitted and each section keeps the item order
 * from `buildActivityItems`.
 */
export type ActivitySectionId = "needs_input" | "review" | "working";

export interface ActivitySection {
  id: ActivitySectionId;
  items: ActivityItem[];
}

export function groupActivitySections(items: readonly ActivityItem[]): ActivitySection[] {
  const needsInput: ActivityItem[] = [];
  const review: ActivityItem[] = [];
  const working: ActivityItem[] = [];
  for (const item of items) {
    if (item.state === "needs_input" || item.state === "failed") {
      needsInput.push(item);
    } else if (item.state === "ready") {
      review.push(item);
    } else {
      working.push(item);
    }
  }
  const sections: ActivitySection[] = [
    { id: "needs_input", items: needsInput },
    { id: "review", items: review },
    { id: "working", items: working },
  ];
  return sections.filter((section) => section.items.length > 0);
}

/**
 * Count the unread unit shared by Activity, the project badges and Library: distinct eligible
 * agents in an attention state. Running agents are excluded because they are activity, not
 * notifications, and an agent with several pending permissions still counts once.
 */
export function collectActivityCounts(items: readonly ActivityItem[]): ActivityCounts {
  const byHost: Record<string, number> = {};
  const byProject: Record<string, number> = {};
  const byAgent: Record<string, number> = {};
  let total = 0;
  for (const item of items) {
    if (!ACTIVITY_ATTENTION_STATES.includes(item.state)) {
      continue;
    }
    if (byAgent[item.key]) {
      continue;
    }
    byAgent[item.key] = 1;
    total += 1;
    byHost[item.serverId] = (byHost[item.serverId] ?? 0) + 1;
    const projectKey = activityProjectKey(item.serverId, item.projectId || item.workspaceId);
    byProject[projectKey] = (byProject[projectKey] ?? 0) + 1;
  }
  return { total, byHost, byProject, byAgent };
}

export interface ActivityAttentionBreakdown {
  total: number;
  needsInput: number;
  failed: number;
  ready: number;
}

/**
 * Distinct eligible root agents in the given workspaces, split by attention state, for one
 * host. The sidebar project badge, Library cards and Activity all build on this one unit, so a
 * blocked sibling cannot be hidden behind its workspace's latest activity and an agent with
 * several pending permissions still counts once.
 */
export function countAttentionAgentsByStateForWorkspaces(input: {
  agents: ReadonlyMap<string, Agent>;
  workspaceIds: ReadonlySet<string>;
  projectIds?: ReadonlySet<string>;
  isAgentVisible?: (agent: Agent) => boolean;
}): ActivityAttentionBreakdown {
  const breakdown: ActivityAttentionBreakdown = { total: 0, needsInput: 0, failed: 0, ready: 0 };
  if (input.workspaceIds.size === 0 && !input.projectIds?.size) {
    return breakdown;
  }
  const normalizedWorkspaceIds = new Set<string>();
  for (const workspaceId of input.workspaceIds) {
    const normalized = normalizeWorkspaceOpaqueId(workspaceId);
    if (normalized) {
      normalizedWorkspaceIds.add(normalized);
    }
  }
  for (const [agentId, bucket] of buildTopLevelAgentActivityBuckets(input.agents)) {
    const agent = input.agents.get(agentId)!;
    if (input.isAgentVisible && !input.isAgentVisible(agent)) continue;
    const agentWorkspaceId = normalizeWorkspaceOpaqueId(agent.workspaceId);
    if (
      (!agentWorkspaceId || !normalizedWorkspaceIds.has(agentWorkspaceId)) &&
      !input.projectIds?.has(agent.projectPlacement?.projectKey ?? "")
    ) {
      continue;
    }
    const state = activityStateFromBucket(bucket);
    if (!state || !ACTIVITY_ATTENTION_STATES.includes(state)) {
      continue;
    }
    breakdown.total += 1;
    if (state === "needs_input") breakdown.needsInput += 1;
    else if (state === "failed") breakdown.failed += 1;
    else breakdown.ready += 1;
  }
  return breakdown;
}

/**
 * Narrow count selector: how many distinct eligible root agents in the given workspaces still
 * need a person, for one host. Shared with the sidebar project badge and Library so all use the
 * same unit.
 */
export function countAttentionAgentsForWorkspaces(input: {
  agents: ReadonlyMap<string, Agent>;
  workspaceIds: ReadonlySet<string>;
  projectIds?: ReadonlySet<string>;
  isAgentVisible?: (agent: Agent) => boolean;
}): number {
  return countAttentionAgentsByStateForWorkspaces(input).total;
}

export function isAttentionVisible(state: ActivityState): boolean {
  return ACTIVITY_ATTENTION_STATES.includes(state);
}

export type ActivityAvailability = "no-hosts" | "loading" | "offline" | "stale" | "empty" | "ready";

/** One host's honest availability, derived from the existing connection + hydration state. */
export type ActivityHostAvailability =
  | "online-hydrated"
  | "online-unhydrated"
  | "connecting"
  | "unavailable";

/**
 * Whether the Activity list can honestly say "nothing needs attention".
 *
 * A host that is still connecting is loading. A host that is offline, errored, or has an unknown
 * runtime status is unavailable, not "all clear" and not loading forever. Last-known rows stay
 * visible as stale. Only every host online and hydrated decides empty/ready. No hosts at all is a
 * connect prompt, not an empty page.
 */
export interface ActivityHostRuntimeState {
  connectionStatus: string | undefined;
  hasEverLoadedAgentDirectory: boolean;
}

/**
 * Map the existing host-runtime connection + hydration state to one honest host availability.
 * Anything that is not currently online or actively connecting is unavailable, even if the host
 * hydrated earlier: a disconnected host must never be treated as online. Last-known rows survive
 * through `deriveActivityAvailability`'s stale branch.
 */
export function deriveActivityHostAvailability(
  state: ActivityHostRuntimeState,
): ActivityHostAvailability {
  if (state.connectionStatus === "online") {
    return state.hasEverLoadedAgentDirectory ? "online-hydrated" : "online-unhydrated";
  }
  if (state.connectionStatus === "connecting" || state.connectionStatus === "idle") {
    return "connecting";
  }
  return "unavailable";
}

export function deriveActivityAvailability(input: {
  hosts: readonly ActivityHostAvailability[];
  itemCount: number;
}): ActivityAvailability {
  if (input.hosts.length === 0) {
    return "no-hosts";
  }
  if (input.hosts.some((host) => host === "unavailable")) {
    return input.itemCount > 0 ? "stale" : "offline";
  }
  if (input.hosts.some((host) => host === "connecting" || host === "online-unhydrated")) {
    return "loading";
  }
  return input.itemCount > 0 ? "ready" : "empty";
}

export interface ActivityScope {
  /** Exact host identity; null/undefined means every host. */
  serverId?: string | null;
  /** `serverId\0projectId` from `activityProjectKey`; null/undefined means every project. */
  projectKey?: string | null;
  /** Exact workspace identity; requires an exact host to avoid cross-computer matches. */
  workspaceId?: string | null;
}

/**
 * Narrow the activity list to one host and/or one project, for the filters and for a scoped
 * Activity link. Identity stays the host + project key, never a label.
 */
export function scopeActivityItems(
  items: readonly ActivityItem[],
  scope: ActivityScope,
): ActivityItem[] {
  const serverId = scope.serverId?.trim() || null;
  const projectKey = scope.projectKey?.trim() || null;
  const workspaceId = normalizeWorkspaceOpaqueId(scope.workspaceId);
  if (workspaceId && !serverId) return [];
  if (!serverId && !projectKey && !workspaceId) {
    return [...items];
  }
  return items.filter((item) => {
    if (serverId && item.serverId !== serverId) {
      return false;
    }
    if (workspaceId && item.workspaceId !== workspaceId) return false;
    if (projectKey) {
      const key = activityProjectKey(item.serverId, item.projectId || item.workspaceId);
      if (key !== projectKey) {
        return false;
      }
    }
    return true;
  });
}

export interface ActivityProjectOption {
  key: string;
  label: string;
}

/** Real project filter choices from the authorized items, host-scoped and de-duplicated. */
export function activityProjectOptions(
  items: readonly ActivityItem[],
  serverId?: string | null,
): ActivityProjectOption[] {
  const scoped = scopeActivityItems(items, { serverId });
  const seen = new Map<string, ActivityProjectOption>();
  for (const item of scoped) {
    const key = activityProjectKey(item.serverId, item.projectId || item.workspaceId);
    if (seen.has(key)) {
      continue;
    }
    seen.set(key, {
      key,
      label: item.projectName || item.workspaceName || item.workspaceId,
    });
  }
  return [...seen.values()];
}
