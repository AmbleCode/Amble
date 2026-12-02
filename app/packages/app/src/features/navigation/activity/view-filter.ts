/**
 * The Activity surface's computer, project and optional workspace view filter.
 *
 * It is stored as exact identity, never a display label: `serverId` is the host identity and
 * `projectKey` is `serverId\0projectId` from `activityProjectKey`. `null` means "every
 * computer" / "every project" / "every workspace". Workspace identity is paired with a host.
 */
export interface ActivityViewFilter {
  serverId: string | null;
  projectKey: string | null;
  /** An exact workspace on the selected computer; absent in older persisted filters. */
  workspaceId?: string | null;
}

export const EMPTY_ACTIVITY_VIEW_FILTER: ActivityViewFilter = {
  serverId: null,
  projectKey: null,
  workspaceId: null,
};

/** The computer a project key belongs to. Keys are `serverId\0projectId`. */
export function activityProjectServerId(projectKey: string): string | null {
  const separator = projectKey.indexOf("\u0000");
  if (separator <= 0) {
    return null;
  }
  return projectKey.slice(0, separator);
}

export function isActiveActivityViewFilter(filter: ActivityViewFilter): boolean {
  return filter.serverId !== null || filter.projectKey !== null || Boolean(filter.workspaceId);
}

export function isSameActivityViewFilter(
  left: ActivityViewFilter,
  right: ActivityViewFilter,
): boolean {
  return (
    left.serverId === right.serverId &&
    left.projectKey === right.projectKey &&
    (left.workspaceId ?? null) === (right.workspaceId ?? null)
  );
}

export interface ActivityViewFilterScope {
  /** Every computer currently linked, by exact server id. */
  serverIds: readonly string[];
}

/**
 * Resolve a stored filter against the computers that exist right now.
 *
 * A computer that is gone falls back to "all computers", and its project selection goes with it.
 * A project key that belongs to a different computer than the selected one is dropped: a project
 * chosen on computer A must never narrow the view to computer B.
 *
 * A project whose agents are simply gone is deliberately left alone. The project list is empty
 * before anything hydrates, so reconciling against it would destroy a valid filter on every cold
 * start; a stale key resolves to a truthful no-match state instead.
 */
export function resolveActivityViewFilter(
  filter: ActivityViewFilter,
  scope: ActivityViewFilterScope,
): ActivityViewFilter {
  let { serverId, projectKey } = filter;
  let workspaceId = filter.workspaceId ?? null;
  if (serverId && !scope.serverIds.includes(serverId)) {
    serverId = null;
    projectKey = null;
    workspaceId = null;
  }
  if (projectKey && serverId && activityProjectServerId(projectKey) !== serverId) {
    projectKey = null;
    workspaceId = null;
  }
  if (!serverId) workspaceId = null;
  return { serverId, projectKey, workspaceId };
}

/**
 * The next stored filter for a reconcile request, or `null` when nothing changed.
 *
 * Callers must treat `null` as "keep the current state object": returning the same reference stops
 * a no-op reconcile from invalidating every dependent selector and re-rendering the list.
 */
export function nextActivityViewFilter(
  current: ActivityViewFilter,
  scope: ActivityViewFilterScope,
): ActivityViewFilter | null {
  const next = resolveActivityViewFilter(current, scope);
  return isSameActivityViewFilter(next, current) ? null : next;
}
