import {
  PREVIEW_QUICK_ACCESS_LIMITS as LIMITS,
  type PreviewQuickAccessAction,
  type PreviewQuickAccessPayload,
  type PreviewQuickAccessProject,
} from "./contracts";

function bounded(value: unknown, max: number): string | null {
  return typeof value === "string" && value.length <= max ? value : null;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

function sanitizeProjects(value: unknown): PreviewQuickAccessProject[] | null {
  if (!Array.isArray(value) || value.length > LIMITS.projects) return null;
  const projects: PreviewQuickAccessProject[] = [];
  for (const item of value) {
    const entry = record(item);
    if (!entry) return null;
    const serverId = bounded(entry.serverId, 200);
    const workspaceId = bounded(entry.workspaceId, 200);
    const name = bounded(entry.name, LIMITS.nameLength);
    if (serverId === null || workspaceId === null || name === null) return null;
    if (typeof entry.running !== "boolean" || typeof entry.current !== "boolean") return null;
    projects.push({ serverId, workspaceId, name, running: entry.running, current: entry.current });
  }
  return projects;
}

/**
 * Reject anything the native Library overlay must not render. A payload outside the display
 * contract is dropped whole rather than truncated, so the viewer never shows half a project list.
 */
export function sanitizePreviewQuickAccessPayload(
  value: unknown,
): PreviewQuickAccessPayload | null {
  const root = record(value);
  if (!root) return null;
  const projects = sanitizeProjects(root.projects);
  if (!projects) return null;
  if (root.activity !== undefined) {
    const activity = record(root.activity);
    if (
      !activity ||
      !bounded(activity.serverId, 200) ||
      !bounded(activity.workspaceId, 200) ||
      !["working", "finished", "needs-input", "error"].includes(activity.state as string)
    )
      return null;
    return {
      projects,
      activity: {
        serverId: activity.serverId as string,
        workspaceId: activity.workspaceId as string,
        state: activity.state as NonNullable<PreviewQuickAccessPayload["activity"]>["state"],
      },
    };
  }
  return { projects };
}

/** Serialize for the native bridge, or return null when the payload is out of contract. */
export function serializePreviewQuickAccessPayload(value: unknown): string | null {
  const sanitized = sanitizePreviewQuickAccessPayload(value);
  return sanitized ? JSON.stringify(sanitized) : null;
}

/**
 * Native chrome is the only source of quick-access actions, and only the developer viewer may
 * emit them. Unknown actions and out-of-contract detail are ignored, never coerced.
 */
export function parsePreviewQuickAccessAction(
  action: unknown,
  detail: unknown,
): PreviewQuickAccessAction | null {
  if (action === "refresh") {
    return detail === undefined || detail === null || detail === "" ? { action: "refresh" } : null;
  }
  if (typeof detail !== "string" || detail.length === 0 || detail.length > 1024) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(detail);
  } catch {
    return null;
  }
  const entry = record(parsed);
  if (!entry) return null;
  if (action === "open-project") {
    const serverId = bounded(entry.serverId, 200);
    const workspaceId = bounded(entry.workspaceId, 200);
    if (serverId === null || workspaceId === null) return null;
    return { action: "open-project", serverId, workspaceId };
  }
  return null;
}
