import type {
  SidebarProjectEntry,
  SidebarStateBucket,
  SidebarWorkspaceEntry,
  SidebarWorkspacePlacement,
} from "@/hooks/use-sidebar-workspaces-list";
import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";
import { aggregateSidebarStateBuckets } from "@/utils/sidebar-agent-state";
import type { ActivityAttentionBreakdown } from "@/features/navigation/activity/count";

/**
 * The Library overview's own transient view filter. It is deliberately separate
 * from the persisted sidebar filters: the Library reads the already host-filtered
 * sidebar projection, then narrows it to what a project overview can honestly
 * claim from admitted state.
 */
export type LibraryFilter = "all" | "recent" | "running";

/** A project counts as recent when one of its workspaces entered status inside this window. */
export const LIBRARY_RECENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const LIBRARY_FILTERS: readonly LibraryFilter[] = ["all", "recent", "running"];

export interface LibraryHostRef {
  serverId: string;
  projectId: string;
  iconWorkingDir: string;
}

/** Computer identity is separate from project placements on that computer. */
export function libraryProjectComputers(
  project: Pick<LibraryProjectView, "hosts">,
): LibraryHostRef[] {
  const seen = new Set<string>();
  return project.hosts.filter((host) => {
    if (seen.has(host.serverId)) return false;
    seen.add(host.serverId);
    return true;
  });
}

export interface LibraryWorkspaceView {
  key: string;
  workspaceId: string;
  serverId: string;
  name: string;
  title: string | null;
  branch: string | null;
  /** Null when the workspace entry is not hydrated; unknown is never reported as idle. */
  statusBucket: SidebarStateBucket | null;
  statusEnteredAt: Date | null;
  lastPromptPreview: string | null;
  hasRunningScripts: boolean;
  hasRunningAppService?: boolean;
}

export interface LibraryProjectView {
  viewKey: string;
  name: string;
  projectKind: SidebarProjectEntry["projectKind"];
  iconWorkingDir: string;
  hosts: LibraryHostRef[];
  onlineHostCount: number;
  workspaces: LibraryWorkspaceView[];
  workspaceCount: number;
  /** Aggregate of known workspace buckets; null when no workspace status is hydrated. */
  statusBucket: SidebarStateBucket | null;
  statusKnown: boolean;
  /**
   * Some workspace in this project has not reported a status yet, so the aggregate is partial.
   * Positive known signals (needs input, ready, failed, working) stay authoritative; this only
   * withholds a definite idle claim the projection cannot support.
   */
  statusIncomplete: boolean;
  /** Work in progress only: a running app/service or a running agent. Not waiting/finished work. */
  running: boolean;
  workingCount?: number;
  runningScripts: boolean;
  runningAppService?: boolean;
  needsInput: boolean;
  ready: boolean;
  failed: boolean;
  hasAttention: boolean;
  /**
   * Distinct eligible root agents needing a person, from the shared Activity counting unit.
   * Never a workspace summary: a blocked sibling stays counted while another agent runs.
   */
  attentionCount: number;
  needsInputCount: number;
  failedCount: number;
  readyCount: number;
  lastActivityAt: Date | null;
}

/** The real most recent workspace task, for honest row context. Never fabricated. */
export interface LibraryProjectWork {
  preview: string;
  at: Date | null;
}

export type LibraryProjectOpenTarget =
  | { kind: "workspace"; serverId: string; workspaceId: string }
  | {
      kind: "new-workspace";
      serverId: string;
      projectId: string;
      sourceDirectory: string;
      displayName: string;
    };

const RUNNING_AGENT_BUCKETS = new Set<SidebarStateBucket>(["running"]);
const NEEDS_INPUT_BUCKETS = new Set<SidebarStateBucket>(["needs_input"]);
const READY_BUCKETS = new Set<SidebarStateBucket>(["attention"]);
const FAILED_BUCKETS = new Set<SidebarStateBucket>(["failed"]);

export function normalizeLibraryQuery(query: string): string {
  return query.trim().toLocaleLowerCase();
}

function workspaceDisplayName(workspace: LibraryWorkspaceView): string {
  return workspace.title?.trim() || workspace.name;
}

function toWorkspaceView(
  placement: SidebarWorkspacePlacement,
  entry: SidebarWorkspaceEntry | undefined,
  fallbackConversationTitle?: string | null,
): LibraryWorkspaceView {
  return {
    key: placement.workspaceKey,
    workspaceId: placement.workspaceId,
    serverId: placement.serverId,
    name: placement.name,
    title: entry?.title ?? null,
    branch: entry?.currentBranch ?? null,
    statusBucket: entry?.statusBucket ?? null,
    statusEnteredAt: entry?.statusEnteredAt ?? null,
    lastPromptPreview:
      entry?.lastPromptPreview?.trim() || fallbackConversationTitle?.trim() || null,
    hasRunningScripts: entry?.hasRunningScripts ?? false,
    hasRunningAppService:
      entry?.scripts?.some(
        (script) =>
          script.lifecycle === "running" &&
          (script.type ?? "service") === "service" &&
          script.port !== null,
      ) ?? false,
  };
}

function latestDate(dates: readonly (Date | null)[]): Date | null {
  let latest: Date | null = null;
  for (const date of dates) {
    if (!date) continue;
    if (!latest || date.getTime() > latest.getTime()) latest = date;
  }
  return latest;
}

export interface BuildLibraryProjectsInput {
  projects: readonly SidebarProjectEntry[];
  entries: ReadonlyMap<string, SidebarWorkspaceEntry>;
  onlineServerIds?: ReadonlySet<string>;
  /**
   * Explicit user-controlled project preference (the sidebar pin order). Pinned projects lead
   * the Library; everything else follows real activity. The Library never writes this state and
   * never applies the sidebar's own drag order, which stays a sidebar presentation preference.
   */
  pinnedViewKeys?: readonly string[];
  /**
   * Per-project attention from the Activity counting unit, keyed by project `viewKey`. When
   * present it is authoritative over the workspace-bucket aggregate: counting agents keeps a
   * blocked sibling visible while another agent in the same project runs.
   */
  attentionByViewKey?: ReadonlyMap<string, ActivityAttentionBreakdown>;
  /** Agent-directory title when a stream prompt has not hydrated on this client yet. */
  conversationTitlesByWorkspaceKey?: ReadonlyMap<string, string>;
  workingByViewKey?: ReadonlyMap<string, number>;
}

/**
 * Default Library ordering: explicit pins first (in their stored order), then the project whose
 * real work activity is most recent. The time is the workspace's own status-entered time — the
 * last agent or script activity the host reported — never a background poll or sync timestamp.
 * Projects with no reported activity sort last, by name, so the order stays stable.
 */
export function orderLibraryProjects(input: {
  projects: readonly LibraryProjectView[];
  pinnedViewKeys?: readonly string[];
}): LibraryProjectView[] {
  const pinnedRank = new Map<string, number>();
  for (const viewKey of input.pinnedViewKeys ?? []) {
    if (!pinnedRank.has(viewKey)) pinnedRank.set(viewKey, pinnedRank.size);
  }

  return [...input.projects].sort((left, right) => {
    const leftPin = pinnedRank.get(left.viewKey);
    const rightPin = pinnedRank.get(right.viewKey);
    if (leftPin !== undefined || rightPin !== undefined) {
      if (leftPin === undefined) return 1;
      if (rightPin === undefined) return -1;
      if (leftPin !== rightPin) return leftPin - rightPin;
    }

    const leftTime = left.lastActivityAt?.getTime() ?? null;
    const rightTime = right.lastActivityAt?.getTime() ?? null;
    if (leftTime !== rightTime) {
      if (leftTime === null) return 1;
      if (rightTime === null) return -1;
      return rightTime - leftTime;
    }

    const name = left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
    return name !== 0 ? name : left.viewKey.localeCompare(right.viewKey);
  });
}

export type LibraryProjectPrimaryAction = "open" | "details";

/**
 * The row's primary action. A project with an online computer can be opened: its most recently
 * active workspace, or a new-workspace flow when it has none. With no online computer there is
 * nothing to open, so the row offers Details instead of a disabled Open or a false success.
 */
export function libraryProjectPrimaryAction(
  project: LibraryProjectView,
): LibraryProjectPrimaryAction {
  return project.onlineHostCount > 0 ? "open" : "details";
}

/** The real most recent workspace task, for honest row context. Never fabricated. */
export function latestProjectWork(project: LibraryProjectView): LibraryProjectWork | null {
  let best: { at: number; atDate: Date | null; preview: string } | null = null;
  for (const workspace of project.workspaces) {
    const preview = workspace.lastPromptPreview?.trim();
    if (!preview) continue;
    const at = workspace.statusEnteredAt?.getTime() ?? 0;
    if (!best || at > best.at) {
      best = { at, atDate: workspace.statusEnteredAt, preview };
    }
  }
  return best ? { preview: best.preview, at: best.atDate } : null;
}

/**
 * Projects the canonical sidebar projection into Library rows. Identity stays the
 * project `viewKey`; the display name is never used as a key, so two hosts with the
 * same project name stay distinct. Ordering is the Library's own default: explicit
 * pins first, then real work activity.
 */
// A single projection keeps identity, status, work and ordering together.
// oxlint-disable-next-line complexity
export function buildLibraryProjects(input: BuildLibraryProjectsInput): LibraryProjectView[] {
  const online = input.onlineServerIds ?? new Set<string>();

  const projects = input.projects
    .filter((project) => project.hosts.length > 0)
    // The per-project projection keeps its status and fallback sources together.
    // oxlint-disable-next-line complexity
    .map((project) => {
      const workspaces = project.workspaces.map((placement) =>
        toWorkspaceView(
          placement,
          input.entries.get(placement.workspaceKey),
          input.conversationTitlesByWorkspaceKey?.get(placement.workspaceKey),
        ),
      );
      const knownBuckets = workspaces
        .map((workspace) => workspace.statusBucket)
        .filter((bucket): bucket is SidebarStateBucket => bucket !== null);
      const statusKnown = knownBuckets.length > 0;
      const statusBucket = statusKnown ? aggregateSidebarStateBuckets(knownBuckets) : null;
      // A project is only fully known when every one of its workspaces reported a status. One
      // loaded workspace must not make an unloaded sibling's state look settled.
      const statusIncomplete =
        statusKnown && workspaces.some((workspace) => workspace.statusBucket === null);
      const runningScripts = workspaces.some((workspace) => workspace.hasRunningScripts);
      const runningAppService = workspaces.some((workspace) => workspace.hasRunningAppService);
      const workingCount = input.workingByViewKey?.get(project.viewKey) ?? 0;
      const runningAgent = input.workingByViewKey
        ? workingCount > 0
        : knownBuckets.some((bucket) => RUNNING_AGENT_BUCKETS.has(bucket));
      // Prefer the Activity agent-level count when the caller provides it, so a blocked
      // sibling is not lost behind the project's latest-workspace summary.
      const attention = input.attentionByViewKey?.get(project.viewKey);
      const needsInput = attention
        ? attention.needsInput > 0
        : knownBuckets.some((bucket) => NEEDS_INPUT_BUCKETS.has(bucket));
      const ready = attention
        ? attention.ready > 0
        : knownBuckets.some((bucket) => READY_BUCKETS.has(bucket));
      const failed = attention
        ? attention.failed > 0
        : knownBuckets.some((bucket) => FAILED_BUCKETS.has(bucket));
      const bucketAttention = knownBuckets.some(
        (bucket) =>
          NEEDS_INPUT_BUCKETS.has(bucket) ||
          READY_BUCKETS.has(bucket) ||
          FAILED_BUCKETS.has(bucket),
      );
      let attentionCount = 0;
      if (attention) attentionCount = attention.total;
      else if (bucketAttention) attentionCount = 1;
      const hosts: LibraryHostRef[] = project.hosts.map((host) => ({
        serverId: host.serverId,
        projectId: host.projectId,
        iconWorkingDir: host.iconWorkingDir,
      }));

      return {
        viewKey: project.viewKey,
        name: project.projectName,
        projectKind: project.projectKind,
        iconWorkingDir: project.iconWorkingDir,
        hosts,
        onlineHostCount: libraryProjectComputers({ hosts }).filter((host) =>
          online.has(host.serverId),
        ).length,
        workspaces,
        workspaceCount: workspaces.length,
        statusBucket,
        statusKnown,
        statusIncomplete,
        running: runningScripts || runningAgent,
        workingCount: input.workingByViewKey ? workingCount : undefined,
        runningScripts,
        runningAppService,
        needsInput,
        ready,
        failed,
        hasAttention: needsInput || ready || failed,
        attentionCount,
        needsInputCount: attention?.needsInput ?? (needsInput ? 1 : 0),
        failedCount: attention?.failed ?? (failed ? 1 : 0),
        readyCount: attention?.ready ?? (ready ? 1 : 0),
        lastActivityAt: latestDate(workspaces.map((workspace) => workspace.statusEnteredAt)),
      };
    });

  return orderLibraryProjects({ projects, pinnedViewKeys: input.pinnedViewKeys });
}

export function libraryProjectMatchesQuery(
  project: LibraryProjectView,
  query: string,
  hostNamesByServerId?: ReadonlyMap<string, string>,
): boolean {
  const normalized = normalizeLibraryQuery(query);
  if (!normalized) return true;

  const haystacks = [project.name, project.iconWorkingDir];
  for (const host of project.hosts) {
    haystacks.push(host.serverId, host.iconWorkingDir);
    const hostName = hostNamesByServerId?.get(host.serverId);
    if (hostName) haystacks.push(hostName);
  }
  for (const workspace of project.workspaces) {
    haystacks.push(workspace.name, workspace.title ?? "", workspace.branch ?? "");
  }

  return haystacks.some((value) => value.toLocaleLowerCase().includes(normalized));
}

export function libraryProjectMatchesFilter(
  project: LibraryProjectView,
  filter: LibraryFilter,
  now: number,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "running":
      // Work in progress only. Waiting-for-input and ready-to-review results are not running.
      return project.running;
    case "recent":
      if (!project.lastActivityAt) return false;
      return project.lastActivityAt.getTime() >= now - LIBRARY_RECENT_WINDOW_MS;
  }
}

export function filterLibraryProjects(input: {
  projects: readonly LibraryProjectView[];
  query: string;
  filter: LibraryFilter;
  now: number;
  hostNamesByServerId?: ReadonlyMap<string, string>;
}): LibraryProjectView[] {
  return input.projects.filter(
    (project) =>
      libraryProjectMatchesQuery(project, input.query, input.hostNamesByServerId) &&
      libraryProjectMatchesFilter(project, input.filter, input.now),
  );
}

/**
 * The workspace a project press should open: the most recently active one, falling
 * back to pinned order and then name so the target is deterministic.
 */
export function pickProjectWorkspace(project: LibraryProjectView): LibraryWorkspaceView | null {
  const withTime = [...project.workspaces].sort((left, right) => {
    const leftTime = left.statusEnteredAt?.getTime() ?? -1;
    const rightTime = right.statusEnteredAt?.getTime() ?? -1;
    if (leftTime !== rightTime) return rightTime - leftTime;
    return workspaceDisplayName(left).localeCompare(workspaceDisplayName(right), undefined, {
      sensitivity: "base",
    });
  });
  return withTime[0] ?? null;
}

export function resolveLibraryProjectOpenTarget(
  project: LibraryProjectView,
): LibraryProjectOpenTarget | null {
  const workspace = pickProjectWorkspace(project);
  if (workspace) {
    return { kind: "workspace", serverId: workspace.serverId, workspaceId: workspace.workspaceId };
  }
  const host = project.hosts[0];
  if (!host) return null;
  return {
    kind: "new-workspace",
    serverId: host.serverId,
    projectId: host.projectId,
    sourceDirectory: host.iconWorkingDir,
    displayName: project.name,
  };
}

export type LibraryStatusKey =
  | "scripts"
  | "working"
  | "needsInput"
  | "ready"
  | "failed"
  | "idle"
  | "unknown";

/** Attention states that must stay visible even while a script or service is running. */
export type LibraryAttentionKey = "needsInput" | "failed";

export function libraryProjectAttentionKey(
  project: LibraryProjectView,
): LibraryAttentionKey | null {
  if (project.needsInput) return "needsInput";
  if (project.failed) return "failed";
  return null;
}

/**
 * The single most important label for a project. Attention (a permission request or a
 * failure) comes first so a running script or service can never hide it. `scripts` is the
 * honest label for `hasRunningScripts`: it says a workspace script is running, not that the
 * app or preview is up.
 */
export function libraryProjectStatusLabelKey(project: LibraryProjectView): LibraryStatusKey {
  if (project.needsInput) return "needsInput";
  if (project.failed) return "failed";
  if (project.ready) return "ready";
  // Agent work is the more specific signal and stays the primary label; a running script is
  // shown beside it, so the two are never collapsed into one claim.
  if (
    project.workingCount !== undefined
      ? project.workingCount > 0
      : project.statusBucket === "running"
  )
    return "working";
  if (project.runningScripts) return "scripts";
  if (!project.statusKnown) return "unknown";
  // Idle is the absence of a claim, so it needs complete coverage to be honest. With an
  // unhydrated workspace still missing, report the existing Unavailable key instead of
  // asserting nothing is happening. Every positive signal above already returned.
  if (project.statusIncomplete) return "unknown";
  return "idle";
}

/**
 * The label a Library row can honestly show. A project whose computers are all offline
 * reports Unavailable instead of a stale idle/working label from cached data: the row keeps
 * the last-known conversation and its timestamp, but never claims live state it cannot see.
 */
export function libraryProjectRowStatusKey(project: LibraryProjectView): LibraryStatusKey {
  if (project.hosts.length > 0 && project.onlineHostCount === 0) return "unknown";
  return libraryProjectStatusLabelKey(project);
}

/**
 * Which hosts the Library projects. The desktop Library is a full overview: the
 * sidebar's display filters, collapsed rows and quick-launcher tile visibility must
 * not silently remove projects from it. Compact follows the phone's one host selector
 * (`MobileHostCard`), which is the visible filter there.
 */
export function resolveLibraryHostFilters(input: {
  isCompact: boolean;
  mobileServerIds: readonly string[];
  desktopServerId?: string | null;
}): string[] {
  if (input.isCompact) return [...input.mobileServerIds];
  return input.desktopServerId ? [input.desktopServerId] : [];
}

interface BotsWorkspaceAgent {
  workspaceId?: string | null;
  labels?: Record<string, string>;
}

/**
 * Chords bots run in their own host workspace. That workspace belongs to Messages, not to the
 * Projects list, so a workspace whose agents are all Chords bot agents is not a project. A
 * workspace that also holds an ordinary agent, or none, stays visible.
 */
export function botsOnlyWorkspaceKeys(
  directory: readonly { serverId: string; agents: ReadonlyMap<string, BotsWorkspaceAgent> }[],
): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const host of directory) {
    const state = new Map<string, boolean>();
    for (const agent of host.agents.values()) {
      if (!agent.workspaceId) continue;
      const isBots = !!readSongAgentDescriptor(agent.labels);
      state.set(agent.workspaceId, (state.get(agent.workspaceId) ?? true) && isBots);
    }
    for (const [workspaceId, onlySong] of state) {
      if (onlySong) keys.add(`${host.serverId}:${workspaceId}`);
    }
  }
  return keys;
}

/** Drop Chords bot workspaces, and any project left with no ordinary workspace. */
export function withoutBotsWorkspaces(
  projects: readonly SidebarProjectEntry[],
  botsKeys: ReadonlySet<string>,
): readonly SidebarProjectEntry[] {
  if (botsKeys.size === 0) return projects;
  return projects.flatMap((project) => {
    const workspaces = project.workspaces.filter(
      (workspace) => !botsKeys.has(`${workspace.serverId}:${workspace.workspaceId}`),
    );
    if (workspaces.length === project.workspaces.length) return [project];
    if (workspaces.length === 0) return [];
    const serverIds = new Set(workspaces.map((workspace) => workspace.serverId));
    const hosts = project.hosts.filter((host) => serverIds.has(host.serverId));
    return [
      {
        ...project,
        workspaces,
        hosts,
        iconWorkingDir: hosts[0]?.iconWorkingDir ?? project.iconWorkingDir,
      },
    ];
  });
}

/** Narrow placements before aggregating status, attention, icons or navigation targets. */
export function scopeLibraryProjects(
  projects: readonly SidebarProjectEntry[],
  serverIds: readonly string[],
): readonly SidebarProjectEntry[] {
  if (serverIds.length === 0) return projects;
  const scope = new Set(serverIds);
  return projects.flatMap((project) => {
    const hosts = project.hosts.filter((host) => scope.has(host.serverId));
    if (hosts.length === 0) return [];
    return [
      {
        ...project,
        hosts,
        iconWorkingDir: hosts[0]!.iconWorkingDir,
        workspaces: project.workspaces.filter((workspace) => scope.has(workspace.serverId)),
      },
    ];
  });
}
