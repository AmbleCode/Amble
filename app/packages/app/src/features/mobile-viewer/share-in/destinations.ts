import type { SidebarProjectEntry } from "@/hooks/use-sidebar-workspaces-list";

export interface ShareDestination {
  key: string;
  label: string;
  serverId: string;
  projectId: string;
  sourceDirectory: string;
}

/**
 * One row per project and computer. A project on several computers lists each, so the person
 * chooses the computer instead of Amble guessing.
 */
export function listShareDestinations(
  projects: readonly SidebarProjectEntry[],
): ShareDestination[] {
  const destinations: ShareDestination[] = [];
  for (const project of projects) {
    for (const host of project.hosts) {
      destinations.push({
        key: `${host.serverId}:${host.projectId}`,
        label: project.projectName,
        serverId: host.serverId,
        projectId: host.projectId,
        sourceDirectory: host.iconWorkingDir,
      });
    }
  }
  return destinations;
}
