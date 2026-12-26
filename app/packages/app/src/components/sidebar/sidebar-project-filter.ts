// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { SidebarWorkspaceEntry } from "@/hooks/use-sidebar-workspaces-list";
import { resolveVisibleProjectFilters } from "@/projects/visible-projects";

/**
 * The subset of a stored project filter that still names a project the sidebar can see.
 *
 * The rule itself — an empty stored filter means every project, and a filter whose keys
 * have all gone away goes inert rather than emptying the list — is owned by the projects
 * feature, so the sidebar and every other project surface narrow by the same definition.
 */
export function resolveActiveProjectFilters(
  projectFilters: readonly string[],
  availableViewKeys: ReadonlySet<string>,
): readonly string[] {
  return resolveVisibleProjectFilters(projectFilters, availableViewKeys);
}

/**
 * Applies the Project page's selection to the sidebar's workspace entries.
 *
 * A workspace belongs to exactly one project, so this is a plain allowlist — no tri-state, and
 * no "unassigned" row of the kind the label filter needs.
 */
export function filterWorkspacesByProjects(input: {
  workspaces: readonly SidebarWorkspaceEntry[];
  projectFilters: readonly string[];
}): SidebarWorkspaceEntry[] {
  const { workspaces, projectFilters } = input;
  if (projectFilters.length === 0) return [...workspaces];
  const included = new Set(projectFilters);
  // A workspace with no project is in no project the filter can name.
  return workspaces.filter(
    (workspace) => workspace.projectViewKey !== null && included.has(workspace.projectViewKey),
  );
}
