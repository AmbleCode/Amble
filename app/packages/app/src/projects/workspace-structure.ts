// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { BOT_WORKSPACE_DOT_ID_KEY } from "@getpaseo/protocol/song-creation";
import { isBotsHomeProject } from "@/features/agent-session/bots/home-project/model";
import type { ProjectDescriptor, WorkspaceDescriptor } from "@/stores/session-store";
import { projectDisplayNameFromProjectId } from "@/utils/project-display-name";

export interface WorkspaceStructureHostPlacement {
  serverId: string;
  projectId: string;
  iconWorkingDir: string;
  worktreeSupport: "supported" | "unsupported" | "unknown";
  customIconRevision?: string | null;
  iconRevision?: string;
}

export interface WorkspaceStructureProject {
  viewKey: string;
  /** Earlier display keys retained for presentation-preference migration. */
  previousViewKeys?: string[];
  projectKey: string | null;
  projectName: string;
  projectKind: WorkspaceDescriptor["projectKind"] | "unknown";
  iconWorkingDir: string;
  hosts: WorkspaceStructureHostPlacement[];
  workspaceKeys: string[];
}

export interface WorkspaceStructure {
  projects: WorkspaceStructureProject[];
}

interface WorkspaceStructureSession {
  serverId: string;
  projects: Iterable<ProjectDescriptor>;
  workspaces: Iterable<WorkspaceDescriptor>;
}

export type WorkspaceSort = "manual" | "created" | "lastPrompt";

interface WorkspaceSortItem {
  workspaceName: string;
  workspaceKey: string;
  sortTime: number;
}

interface ProjectDraft {
  viewKey: string;
  previousViewKeys: Set<string>;
  projectKey: string | null;
  projectName: string;
  hasCustomName: boolean;
  projectKind: WorkspaceDescriptor["projectKind"];
  iconWorkingDir: string;
  hosts: Map<string, WorkspaceStructureHostPlacement>;
  workspaces: WorkspaceSortItem[];
}

/** The single app boundary that turns host-local projects into grouped display projects. */
export function buildWorkspaceStructureProjects(input: {
  sessions: WorkspaceStructureSession[];
  workspaceSort?: WorkspaceSort;
}): WorkspaceStructureProject[] {
  const byProject = new Map<string, ProjectDraft>();
  // The store hands over Map iterators, which can be read once. Grouping reads each list more than
  // once (host projects and main checkouts first, workspaces after), so read each exactly once here.
  const sessions: WorkspaceStructureSession[] = input.sessions.map((session) => {
    const projects = [...session.projects];
    const workspaces = [...session.workspaces];
    // The host leaves its Bots storage project out of the project list. Build it from the Bot
    // workspaces it owns so the folder can appear with the other project groups when background
    // workspaces are shown, while `useWithoutBotsHome` still keeps it out of project pickers.
    projects.push(...synthesizeMissingBotsProjects(projects, workspaces));
    return { serverId: session.serverId, projects, workspaces };
  });
  const viewKeyByServerProjectId = addProjectsToViews({ sessions, byProject });

  for (const session of sessions) {
    for (const workspace of session.workspaces) {
      const viewKey = viewKeyByServerProjectId.get(session.serverId)?.get(workspace.projectId);
      if (!viewKey) continue;
      byProject.get(viewKey)?.workspaces.push({
        sortTime: workspaceSortTime(workspace, input.workspaceSort),
        workspaceName: workspace.name,
        workspaceKey: `${session.serverId}:${workspace.id}`,
      });
    }
  }

  return Array.from(byProject.values())
    .map((draft) => ({
      viewKey: draft.viewKey,
      previousViewKeys: previousViewKeysOf(draft),
      projectKey: draft.projectKey,
      projectName: draft.projectName,
      projectKind: draft.projectKind,
      iconWorkingDir: draft.iconWorkingDir,
      hosts: Array.from(draft.hosts.values()),
      workspaceKeys: draft.workspaces
        .sort(input.workspaceSort ? compareWorkspaceTimes : compareWorkspaceStructureItems)
        .map((workspace) => workspace.workspaceKey),
    }))
    .sort(
      (left, right) =>
        left.projectName.localeCompare(right.projectName, undefined, {
          numeric: true,
          sensitivity: "base",
        }) || left.viewKey.localeCompare(right.viewKey),
    );
}

function synthesizeMissingBotsProjects(
  projects: readonly ProjectDescriptor[],
  workspaces: readonly WorkspaceDescriptor[],
): ProjectDescriptor[] {
  const known = new Set(projects.map((project) => project.projectId));
  const groups = new Map<string, WorkspaceDescriptor[]>();
  for (const workspace of workspaces) {
    if (known.has(workspace.projectId)) continue;
    const group = groups.get(workspace.projectId);
    if (group) group.push(workspace);
    else groups.set(workspace.projectId, [workspace]);
  }
  const synthesized: ProjectDescriptor[] = [];
  for (const [projectId, group] of groups) {
    const first = group[0];
    if (!first) continue;
    const isBots = group.some(
      (workspace) => typeof workspace.metadata?.[BOT_WORKSPACE_DOT_ID_KEY] === "string",
    );
    const directories = group.map((workspace) => workspace.workspaceDirectory);
    if (!isBots && !isBotsHomeProject(first.projectRootPath, directories)) continue;
    synthesized.push({
      projectId,
      projectKey: null,
      projectDisplayName: first.projectDisplayName || "Bots",
      projectCustomName: first.projectCustomName ?? null,
      projectCustomIconRevision: first.projectCustomIconRevision ?? null,
      projectRootPath: first.projectRootPath,
      projectKind: first.projectKind,
    });
  }
  return synthesized;
}

/** Assigns every host project to its display group and returns each project's view key by server. */
function addProjectsToViews(input: {
  sessions: WorkspaceStructureSession[];
  byProject: Map<string, ProjectDraft>;
}): Map<string, Map<string, string>> {
  const { byProject } = input;
  const projectEntries: Array<{ serverId: string; project: ProjectDescriptor }> = [];
  const viewKeyByServerProjectId = new Map<string, Map<string, string>>();
  const mainCheckoutProjectIds = new Map<string, Set<string>>();

  for (const session of input.sessions) {
    for (const project of session.projects) {
      projectEntries.push({ serverId: session.serverId, project });
    }
    for (const workspace of session.workspaces) {
      if (isMainCheckoutWorkspace(workspace)) {
        getOrCreate(mainCheckoutProjectIds, session.serverId, () => new Set<string>()).add(
          workspace.projectId,
        );
      }
    }
  }

  const allocatedViewKeys = new Set(
    projectEntries.flatMap(({ project }) => (project.projectKey ? [project.projectKey] : [])),
  );

  // Projects that share a GitHub project key are one project in the sidebar, on a host and across
  // hosts: a repository's main checkout and its git worktrees (each registered as its own host
  // project) list under the repository, not one row per worktree folder.
  const membersByServerKey = new Map<string, ProjectDescriptor[]>();
  for (const { serverId, project } of projectEntries) {
    const sharedKey = project.projectKey ?? null;
    if (!sharedKey) continue;
    getOrCreate(membersByServerKey, JSON.stringify([serverId, sharedKey]), () => []).push(project);
  }
  const handledGroups = new Set<string>();

  for (const { serverId, project } of projectEntries) {
    const sharedKey = project.projectKey ?? null;
    let viewKey: string;
    if (sharedKey === null) {
      viewKey = addProjectToView({
        byProject,
        allocatedViewKeys,
        serverId,
        project,
        previousViewKeys: [],
        customNameFallback: null,
        mergedKey: null,
      });
    } else {
      const groupKey = JSON.stringify([serverId, sharedKey]);
      viewKey = createProjectViewKey({ kind: "equivalence", projectKey: sharedKey });
      if (!handledGroups.has(groupKey)) {
        handledGroups.add(groupKey);
        const ranked = rankHostProjectMembers(
          membersByServerKey.get(groupKey) ?? [project],
          mainCheckoutProjectIds.get(serverId),
          sharedKey,
        );
        addProjectToView({
          byProject,
          allocatedViewKeys,
          serverId,
          project: ranked[0] ?? project,
          previousViewKeys: ranked.map((member) =>
            createProjectViewKey({ kind: "placement", serverId, projectId: member.projectId }),
          ),
          customNameFallback:
            ranked.find((member) => member.projectCustomName)?.projectCustomName ?? null,
          mergedKey: viewKey,
        });
      }
    }
    getOrCreate(viewKeyByServerProjectId, serverId, () => new Map<string, string>()).set(
      project.projectId,
      viewKey,
    );
  }

  return viewKeyByServerProjectId;
}

export function createProjectViewKey(
  identity:
    | { kind: "equivalence"; projectKey: string }
    | { kind: "placement"; serverId: string; projectId: string },
): string {
  return identity.kind === "equivalence"
    ? identity.projectKey
    : JSON.stringify([identity.serverId, identity.projectId]);
}

function allocatePlacementViewKey(
  allocatedViewKeys: Set<string>,
  serverId: string,
  projectId: string,
): string {
  const legacyKey = createProjectViewKey({ kind: "placement", serverId, projectId });
  if (!allocatedViewKeys.has(legacyKey)) {
    allocatedViewKeys.add(legacyKey);
    return legacyKey;
  }

  for (let suffix = 0; ; suffix += 1) {
    const collisionKey = JSON.stringify(["placement", serverId, projectId, suffix]);
    if (allocatedViewKeys.has(collisionKey)) continue;
    allocatedViewKeys.add(collisionKey);
    return collisionKey;
  }
}

function previousViewKeysOf(draft: ProjectDraft): string[] | undefined {
  const keys = Array.from(draft.previousViewKeys).filter((key) => key !== draft.viewKey);
  return keys.length > 0 ? keys : undefined;
}

function addProjectToView(input: {
  byProject: Map<string, ProjectDraft>;
  allocatedViewKeys: Set<string>;
  serverId: string;
  project: ProjectDescriptor;
  previousViewKeys: string[];
  customNameFallback: string | null;
  /** The shared view key when this project stands for a group; null for a host-scoped project. */
  mergedKey: string | null;
}): string {
  const { byProject, serverId, project } = input;
  const sharedKey = project.projectKey ?? null;
  const viewKey =
    input.mergedKey ??
    allocatePlacementViewKey(input.allocatedViewKeys, serverId, project.projectId);
  const placement: WorkspaceStructureHostPlacement = {
    serverId,
    projectId: project.projectId,
    iconWorkingDir: project.projectRootPath,
    worktreeSupport: project.projectKind === "git" ? "supported" : "unsupported",
    customIconRevision: project.projectCustomIconRevision,
    iconRevision: project.projectIconRevision,
  };
  const customName = project.projectCustomName ?? input.customNameFallback;
  const draft = byProject.get(viewKey);
  if (!draft) {
    byProject.set(viewKey, {
      viewKey,
      previousViewKeys: new Set(input.previousViewKeys),
      projectKey: sharedKey,
      projectName:
        customName ??
        project.projectDisplayName ??
        projectDisplayNameFromProjectId(project.projectId),
      hasCustomName: Boolean(customName),
      projectKind: project.projectKind,
      iconWorkingDir: project.projectRootPath,
      hosts: new Map([[serverId, placement]]),
      workspaces: [],
    });
  } else {
    for (const key of input.previousViewKeys) draft.previousViewKeys.add(key);
    if (customName && !draft.hasCustomName) {
      draft.projectName = customName;
      draft.hasCustomName = true;
    }
    draft.hosts.set(serverId, placement);
  }
  return viewKey;
}

/** A workspace that is the repository's own folder, not a linked git worktree. */
function isMainCheckoutWorkspace(workspace: WorkspaceDescriptor): boolean {
  return (
    workspace.workspaceKind === "local_checkout" &&
    workspace.workspaceDirectory.length > 0 &&
    samePath(workspace.workspaceDirectory, workspace.projectRootPath)
  );
}

function samePath(left: string, right: string): boolean {
  const normalize = (value: string) =>
    value.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
  return normalize(left) === normalize(right);
}

/**
 * Orders the host projects that share one project key so the group's host placement is the
 * repository's main checkout, whatever order the host listed them in: a project with a main
 * checkout workspace, then one whose folder carries the repository's name, then the shortest folder
 * path, then the project id.
 */
function rankHostProjectMembers(
  members: ProjectDescriptor[],
  mainCheckoutProjectIds: ReadonlySet<string> | undefined,
  projectKey: string,
): ProjectDescriptor[] {
  const repository = projectKey.split("/").pop()?.toLowerCase() ?? "";
  const score = (project: ProjectDescriptor) =>
    (mainCheckoutProjectIds?.has(project.projectId) ? 0 : 4) +
    (project.projectDisplayName.trim().toLowerCase() === repository ? 0 : 2) +
    (project.projectKind === "git" ? 0 : 1);
  return [...members].sort(
    (left, right) =>
      score(left) - score(right) ||
      left.projectRootPath.length - right.projectRootPath.length ||
      left.projectId.localeCompare(right.projectId),
  );
}

function getOrCreate<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  const existing = map.get(key);
  if (existing !== undefined) return existing;
  const value = create();
  map.set(key, value);
  return value;
}

function compareWorkspaceStructureItems(left: WorkspaceSortItem, right: WorkspaceSortItem): number {
  return (
    left.workspaceName.localeCompare(right.workspaceName, undefined, {
      numeric: true,
      sensitivity: "base",
    }) || left.workspaceKey.localeCompare(right.workspaceKey)
  );
}

function workspaceSortTime(
  workspace: WorkspaceDescriptor,
  sort: WorkspaceSort | undefined,
): number {
  if (!sort) return 0;
  const time =
    sort === "lastPrompt"
      ? (workspace.lastUserMessageAt ?? workspace.createdAt)
      : workspace.createdAt;
  return time?.getTime() ?? 0;
}

function compareWorkspaceTimes(left: WorkspaceSortItem, right: WorkspaceSortItem): number {
  return right.sortTime - left.sortTime || left.workspaceKey.localeCompare(right.workspaceKey);
}
