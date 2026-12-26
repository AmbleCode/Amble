// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { z } from "zod";

export interface CollapsedProjectsState {
  collapsedProjectKeys: Set<string>;
  collapsedProjectGroupIds: Set<string>;
  collapsedWorkspaceGroupKeys: Set<string>;
  collapsedPinned: boolean;
  // The phone drawer folds its primary navigation away to give the project list the
  // height. Desktop ignores it: the desktop collapse already hides the whole sidebar.
  collapsedPrimaryNav: boolean;
  collapsedWorkspaces: boolean;
  /** The phone sidebar's Plugins group. */
  collapsedPlugins: boolean;
  /** The Archived group starts closed, so what is remembered is that it was opened. */
  expandedArchived: boolean;
}

export interface PersistedCollapsedProjects {
  collapsedProjectKeys?: string[];
  collapsedProjectGroupIds?: string[];
  collapsedWorkspaceGroupKeys?: string[];
  collapsedStatusGroupKeys?: string[];
  collapsedPinned?: boolean;
  collapsedPrimaryNav?: boolean;
  collapsedWorkspaces?: boolean;
  collapsedPlugins?: boolean;
  expandedArchived?: boolean;
}

// Not strict: a newer build saves sections this one does not know, and a strict schema would
// throw away every folded project with them when someone goes back a version.
export const PersistedCollapsedProjectsSchema: z.ZodType<PersistedCollapsedProjects> = z.object({
  collapsedProjectKeys: z.array(z.string()).optional(),
  collapsedProjectGroupIds: z.array(z.string()).optional(),
  collapsedWorkspaceGroupKeys: z.array(z.string()).optional(),
  // COMPAT(sidebarWorkspaceGroupCollapse): added in v0.4.0, remove after 2027-02-14.
  collapsedStatusGroupKeys: z.array(z.string()).optional(),
  collapsedPinned: z.boolean().optional(),
  collapsedPrimaryNav: z.boolean().optional(),
  collapsedWorkspaces: z.boolean().optional(),
  collapsedPlugins: z.boolean().optional(),
  expandedArchived: z.boolean().optional(),
});

export function togglePinnedCollapsed(state: CollapsedProjectsState): CollapsedProjectsState {
  return { ...state, collapsedPinned: !state.collapsedPinned };
}

export function togglePrimaryNavCollapsed(state: CollapsedProjectsState): CollapsedProjectsState {
  return { ...state, collapsedPrimaryNav: !state.collapsedPrimaryNav };
}
export function toggleWorkspacesCollapsed(state: CollapsedProjectsState): CollapsedProjectsState {
  return { ...state, collapsedWorkspaces: !state.collapsedWorkspaces };
}

export function togglePluginsCollapsed(state: CollapsedProjectsState): CollapsedProjectsState {
  return { ...state, collapsedPlugins: !state.collapsedPlugins };
}

export function toggleArchivedExpanded(state: CollapsedProjectsState): CollapsedProjectsState {
  return { ...state, expandedArchived: !state.expandedArchived };
}

export function toggleProjectCollapsed(
  state: CollapsedProjectsState,
  projectKey: string,
): CollapsedProjectsState {
  const next = new Set(state.collapsedProjectKeys);
  if (next.has(projectKey)) {
    next.delete(projectKey);
  } else {
    next.add(projectKey);
  }
  return { ...state, collapsedProjectKeys: next };
}

export function toggleProjectGroupCollapsed(
  state: CollapsedProjectsState,
  groupId: string,
): CollapsedProjectsState {
  const next = new Set(state.collapsedProjectGroupIds);
  if (next.has(groupId)) {
    next.delete(groupId);
  } else {
    next.add(groupId);
  }
  return { ...state, collapsedProjectGroupIds: next };
}

export function toggleWorkspaceGroupCollapsed(
  state: CollapsedProjectsState,
  workspaceGroupKey: string,
): CollapsedProjectsState {
  const next = new Set(state.collapsedWorkspaceGroupKeys);
  if (next.has(workspaceGroupKey)) {
    next.delete(workspaceGroupKey);
  } else {
    next.add(workspaceGroupKey);
  }
  return { ...state, collapsedWorkspaceGroupKeys: next };
}

export function setProjectCollapsed(
  state: CollapsedProjectsState,
  projectKey: string,
  collapsed: boolean,
): CollapsedProjectsState {
  const next = new Set(state.collapsedProjectKeys);
  if (collapsed) {
    next.add(projectKey);
  } else {
    next.delete(projectKey);
  }
  return { ...state, collapsedProjectKeys: next };
}

export function serializeCollapsedProjects(state: CollapsedProjectsState): {
  collapsedProjectKeys: string[];
  collapsedProjectGroupIds: string[];
  collapsedWorkspaceGroupKeys: string[];
  collapsedPinned: boolean;
  collapsedPrimaryNav: boolean;
  collapsedWorkspaces: boolean;
  collapsedPlugins: boolean;
  expandedArchived: boolean;
} {
  return {
    collapsedProjectKeys: Array.from(state.collapsedProjectKeys),
    collapsedProjectGroupIds: Array.from(state.collapsedProjectGroupIds),
    collapsedWorkspaceGroupKeys: Array.from(state.collapsedWorkspaceGroupKeys),
    collapsedPinned: state.collapsedPinned,
    collapsedPrimaryNav: state.collapsedPrimaryNav,
    collapsedWorkspaces: state.collapsedWorkspaces,
    collapsedPlugins: state.collapsedPlugins,
    expandedArchived: state.expandedArchived,
  };
}

export function mergePersistedCollapsedProjects<S extends CollapsedProjectsState>(
  persistedValue: unknown,
  current: S,
): S {
  const result = PersistedCollapsedProjectsSchema.safeParse(persistedValue);
  if (!result.success) {
    return current;
  }
  const persisted = result.data;
  const restoredProjects = deserializeCollapsedKeys(
    persisted.collapsedProjectKeys ?? Array.from(current.collapsedProjectKeys),
  );
  const restoredProjectGroups = deserializeCollapsedKeys(
    persisted.collapsedProjectGroupIds ?? Array.from(current.collapsedProjectGroupIds),
  );
  const restoredWorkspaceGroups = deserializeCollapsedKeys(
    persisted.collapsedWorkspaceGroupKeys ??
      persisted.collapsedStatusGroupKeys ??
      Array.from(current.collapsedWorkspaceGroupKeys),
  );
  const restoredPinned = persisted.collapsedPinned ?? current.collapsedPinned;
  const restoredPrimaryNav = persisted.collapsedPrimaryNav ?? current.collapsedPrimaryNav;
  const restoredWorkspaces = persisted.collapsedWorkspaces ?? current.collapsedWorkspaces;
  const restoredPlugins = persisted.collapsedPlugins ?? current.collapsedPlugins;
  const restoredArchived = persisted.expandedArchived ?? current.expandedArchived;
  if (
    areSetsEqual(current.collapsedProjectKeys, restoredProjects) &&
    areSetsEqual(current.collapsedProjectGroupIds, restoredProjectGroups) &&
    areSetsEqual(current.collapsedWorkspaceGroupKeys, restoredWorkspaceGroups) &&
    current.collapsedPinned === restoredPinned &&
    current.collapsedPrimaryNav === restoredPrimaryNav &&
    current.collapsedWorkspaces === restoredWorkspaces &&
    current.collapsedPlugins === restoredPlugins &&
    current.expandedArchived === restoredArchived
  ) {
    return current;
  }
  return {
    ...current,
    collapsedProjectKeys: restoredProjects,
    collapsedProjectGroupIds: restoredProjectGroups,
    collapsedWorkspaceGroupKeys: restoredWorkspaceGroups,
    collapsedPinned: restoredPinned,
    collapsedPrimaryNav: restoredPrimaryNav,
    collapsedWorkspaces: restoredWorkspaces,
    collapsedPlugins: restoredPlugins,
    expandedArchived: restoredArchived,
  };
}

function deserializeCollapsedKeys(value: string[]): Set<string> {
  return new Set(value);
}

function areSetsEqual(left: Set<string>, right: Set<string>): boolean {
  if (left.size !== right.size) {
    return false;
  }
  for (const key of left) {
    if (!right.has(key)) {
      return false;
    }
  }
  return true;
}
