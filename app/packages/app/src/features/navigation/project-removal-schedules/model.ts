import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import { isManagedChatProject } from "@/projects/chat-project";
import type { ProjectDescriptor, WorkspaceDescriptor } from "@/stores/session-store";
import { normalizeWorkspacePath } from "@/utils/workspace-identity";

/** What one computer knows about its projects, and which of them are about to be removed. */
export interface HostRemovalScope {
  removedProjectIds: ReadonlySet<string>;
  projects: readonly ProjectDescriptor[];
  workspaces: readonly Pick<WorkspaceDescriptor, "projectId" | "workspaceDirectory">[];
}

/** A comparable form of a host path. Windows paths ignore case; POSIX paths do not. */
function pathKey(path: string): string | null {
  const normalized = normalizeWorkspacePath(path);
  if (!normalized) return null;
  return /^([A-Za-z]:|\/\/)/.test(normalized) ? normalized.toLowerCase() : normalized;
}

function contains(root: string, path: string): boolean {
  return path === root || path.startsWith(root.endsWith("/") ? root : `${root}/`);
}

/** Length of the most specific directory that holds `path`, or 0 when none does. */
function closestOwnerLength(directories: readonly string[], path: string): number {
  let length = 0;
  for (const directory of directories) {
    const key = pathKey(directory);
    if (key && contains(key, path)) length = Math.max(length, key.length);
  }
  return length;
}

/**
 * Active schedules that start new agents in a folder of a removed project, so their next run
 * would register that folder again. A folder that a remaining project holds just as closely
 * belongs to that project and is left alone. Schedules that message an existing agent are not
 * listed: they never add a project.
 */
export function findSchedulesUsingProjects(
  schedules: readonly ScheduleSummary[],
  scope: HostRemovalScope,
): ScheduleSummary[] {
  const removed = [
    ...scope.projects
      .filter((project) => scope.removedProjectIds.has(project.projectId))
      .map((project) => project.projectRootPath),
    ...scope.workspaces
      .filter(
        (workspace) =>
          workspace.projectId !== null && scope.removedProjectIds.has(workspace.projectId),
      )
      .map((workspace) => workspace.workspaceDirectory),
  ];
  const remaining = scope.projects
    .filter((project) => !scope.removedProjectIds.has(project.projectId))
    .map((project) => project.projectRootPath);
  return schedules.filter((schedule) => {
    if (schedule.status !== "active" || schedule.target.type !== "new-agent") return false;
    const cwd = pathKey(schedule.target.config.cwd);
    if (!cwd) return false;
    const removedLength = closestOwnerLength(removed, cwd);
    return removedLength > 0 && removedLength > closestOwnerLength(remaining, cwd);
  });
}

/** Projects on the same computer that every one of these schedules can run in instead. */
export function listMoveDestinations(
  scope: HostRemovalScope,
  schedules: readonly ScheduleSummary[],
): ProjectDescriptor[] {
  const needsGit = schedules.some(
    (schedule) =>
      schedule.target.type === "new-agent" && schedule.target.config.isolation === "worktree",
  );
  const removedRoots = new Set(
    scope.projects
      .filter((project) => scope.removedProjectIds.has(project.projectId))
      .map((project) => pathKey(project.projectRootPath)),
  );
  return scope.projects.filter(
    (project) =>
      !scope.removedProjectIds.has(project.projectId) &&
      !removedRoots.has(pathKey(project.projectRootPath)) &&
      !isManagedChatProject(project) &&
      (!needsGit || project.projectKind === "git"),
  );
}

export function scheduleDisplayName(schedule: ScheduleSummary): string {
  return schedule.name?.trim() || schedule.prompt.trim().split("\n")[0].slice(0, 80);
}
