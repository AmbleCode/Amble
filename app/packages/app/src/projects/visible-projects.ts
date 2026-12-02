// Modified by Amble: one definition of which projects a project surface may offer.
import type { HostProjectListItem } from "@/projects/host-project-model";

export interface VisibleProjectScope {
  projects: HostProjectListItem[];
  /** The allowlist as applied. Empty means every project. */
  projectFilters: readonly string[];
}

const NO_PROJECT_FILTERS: readonly string[] = [];

/**
 * The subset of a stored project preference that still names a project in view.
 *
 * Empty means "every project" — both when nothing is pinned and when everything pinned has
 * gone away. That second case is why nothing ever deletes a stored key: the project list is
 * narrowed by the host scope and is empty before any host connects, so absence does not
 * mean the project is gone. A preference goes inert while its computer is away and comes
 * back with it.
 *
 * This is the only definition of "is a project preference active". The menu's indicator,
 * the "All projects" check and every surface that offers a project to start work in read
 * it, so they cannot disagree with what the list is actually doing.
 */
export function resolveVisibleProjectFilters(
  projectFilters: readonly string[],
  availableViewKeys: ReadonlySet<string>,
): readonly string[] {
  if (projectFilters.length === 0) return NO_PROJECT_FILTERS;
  const matching = projectFilters.filter((viewKey) => availableViewKeys.has(viewKey));
  return matching.length > 0 ? matching : NO_PROJECT_FILTERS;
}

/** Narrows a project list to the stored project preference, as `resolveVisibleProjectFilters` reads it. */
export function filterVisibleProjects(input: {
  projects: readonly HostProjectListItem[];
  projectFilters: readonly string[];
}): VisibleProjectScope {
  const active = resolveVisibleProjectFilters(
    input.projectFilters,
    new Set(input.projects.map((project) => project.viewKey)),
  );
  if (active.length === 0) {
    return { projects: input.projects as HostProjectListItem[], projectFilters: active };
  }
  const included = new Set(active);
  return {
    projects: input.projects.filter((project) => included.has(project.viewKey)),
    projectFilters: active,
  };
}
