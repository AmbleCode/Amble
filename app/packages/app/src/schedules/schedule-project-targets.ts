// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ProjectSummary } from "@/utils/projects";
import { shortenPath } from "@/utils/shorten-path";

export const PROJECT_OPTION_PREFIX = "project:";

export interface ScheduleProjectWorkspace {
  id: string;
  /** User-facing name: the workspace title when set, otherwise its name. */
  name: string;
  /** Absolute directory a schedule run in this workspace targets as its cwd. */
  directory: string;
  workspaceKind: ProjectSummary["hosts"][number]["workspaces"][number]["workspaceKind"];
  currentBranch: string | null;
}

export interface ScheduleProjectTarget {
  optionId: string;
  serverId: string;
  serverName: string;
  projectViewKey: string;
  projectName: string;
  cwd: string;
  isGit: boolean;
  /**
   * The project's existing workspaces on this host, with usable directories.
   * A schedule run creates its own workspace from `cwd`; this list lets the
   * person choose which existing workspace that base directory comes from.
   */
  workspaces: ScheduleProjectWorkspace[];
}

export function buildProjectOptionId(serverId: string, projectViewKey: string): string {
  return `${PROJECT_OPTION_PREFIX}${serverId}:${projectViewKey}`;
}

function buildProjectWorkspaces(
  workspaces: ProjectSummary["hosts"][number]["workspaces"],
): ScheduleProjectWorkspace[] {
  return workspaces
    .filter((workspace) => !workspace.archivingAt)
    .map((workspace) => ({
      id: workspace.id,
      name: workspace.title?.trim() || workspace.name,
      directory: workspace.workspaceDirectory?.trim() ?? "",
      workspaceKind: workspace.workspaceKind,
      currentBranch: workspace.currentBranch,
    }))
    .filter((workspace) => workspace.directory.length > 0);
}

/**
 * The project roots the schedule form can target: one per online host of each
 * project, keyed by (serverId, cwd). The schedules list reuses this set to name
 * a schedule's stored cwd; the two surfaces must agree on what "a project" is.
 */
export function buildScheduleProjectTargets(
  projects: readonly ProjectSummary[],
): ScheduleProjectTarget[] {
  const targets: ScheduleProjectTarget[] = [];
  for (const project of projects) {
    for (const host of project.hosts) {
      const cwd = host.repoRoot.trim();
      if (!host.isOnline || !cwd) {
        continue;
      }
      targets.push({
        optionId: buildProjectOptionId(host.serverId, project.viewKey),
        serverId: host.serverId,
        serverName: host.serverName,
        projectViewKey: project.viewKey,
        projectName: host.projectName,
        cwd,
        isGit: host.worktreeSupport === "supported",
        workspaces: buildProjectWorkspaces(host.workspaces),
      });
    }
  }
  return targets;
}

function projectNameKey(serverId: string, cwd: string): string {
  return `${serverId}:${cwd.trim()}`;
}

/** Map (serverId, cwd) -> project name for naming a schedule's stored cwd. */
export function buildProjectNameByCwd(
  targets: readonly ScheduleProjectTarget[],
): Map<string, string> {
  const byCwd = new Map<string, string>();
  for (const target of targets) {
    byCwd.set(projectNameKey(target.serverId, target.cwd), target.projectName);
    // A schedule can target any of the project's workspaces, so name those
    // directories too; otherwise the list shows a shortened path for a root it knows.
    for (const workspace of target.workspaces) {
      byCwd.set(projectNameKey(target.serverId, workspace.directory), target.projectName);
    }
  }
  return byCwd;
}

/**
 * Name a stored cwd for display: the matching project name when the client
 * knows this root on this host, otherwise the shortened path itself. Never
 * blank, never a claim the client cannot back up.
 */
export function describeScheduleCwd(input: {
  serverId: string;
  cwd: string;
  projectNameByCwd: ReadonlyMap<string, string>;
}): string {
  return (
    input.projectNameByCwd.get(projectNameKey(input.serverId, input.cwd)) ?? shortenPath(input.cwd)
  );
}
