import { workspaceLabelKey } from "@getpaseo/protocol/workspace-labels";
import type {
  SidebarProjectEntry,
  SidebarWorkspaceEntry,
} from "@/hooks/use-sidebar-workspaces-list";

/** Alphabetical first label owns placement; equal labels retain saved manual order. */
export function firstWorkspaceLabel(names: readonly string[] = []): string {
  return names.map(workspaceLabelKey).filter(Boolean).sort()[0] ?? "";
}

export function compareWorkspaceLabelKeys(a: string, b: string): number {
  if (a === b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a.localeCompare(b);
}

export function sortProjectWorkspacesByLabel(
  projects: SidebarProjectEntry[],
  entries: ReadonlyMap<string, SidebarWorkspaceEntry>,
  enabled: (projectViewKey: string) => boolean = () => true,
): SidebarProjectEntry[] {
  const labelKey = (key: string): string => firstWorkspaceLabel(entries.get(key)?.labels);
  return projects.map((project) =>
    enabled(project.viewKey)
      ? {
          ...project,
          workspaces: [...project.workspaces].sort((left, right) => {
            const a = labelKey(left.workspaceKey);
            const b = labelKey(right.workspaceKey);
            return compareWorkspaceLabelKeys(a, b);
          }),
        }
      : project,
  );
}
