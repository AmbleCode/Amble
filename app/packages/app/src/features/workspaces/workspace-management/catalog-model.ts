import type { WorkspaceDescriptor } from "@/stores/session-store";
import type { WorkspaceTool, WorkspaceToolFeatures } from "./availability";

export const WORKSPACE_TOOL_CATALOG = [
  {
    id: "board",
    label: "Workspace board",
    metadata: "Planning · Statuses",
    description: "Manual project columns and progress notes",
  },
  {
    id: "environments",
    label: "Development environment",
    metadata: "Experimental · Recipes",
    description: "Repository recipes and reviewed environment commands",
  },
  {
    id: "cleanup",
    label: "Workspace cleanup",
    metadata: "Review · Archive",
    description: "Review protected and eligible workspaces before cleanup",
  },
] as const satisfies readonly {
  id: WorkspaceTool;
  label: string;
  metadata: string;
  description: string;
}[];

const flags = {
  board: "workspaceBoard",
  environments: "workspaceEnvironments",
  cleanup: "workspaceCleanup",
} as const;

export function workspaceToolNotice(
  tool: WorkspaceTool,
  info: { features?: WorkspaceToolFeatures; permissions?: readonly string[] } | null | undefined,
  connected: boolean,
  hasWorkspace: boolean,
): string | null {
  if (!connected) return "Reconnect this computer to use workspace tools.";
  if (!info) return "Loading this computer’s workspace tool availability…";
  const permissions = info.permissions ?? [];
  if (
    !permissions.includes("workspace.write") ||
    (tool === "board" && !permissions.includes("workspace.read"))
  )
    return "Developer workspace access is required.";
  if (tool !== "board" && !permissions.includes("daemon.manage")) return "Full Access is required.";
  if (info.features?.[flags[tool]] !== true) return "Unavailable on this computer.";
  if (!hasWorkspace) return "Select a workspace to open this tool.";
  return null;
}

/** Only the selected host's already-authorized directory supplies choices. */
export function workspaceCatalogChoices(
  workspaces: Iterable<WorkspaceDescriptor>,
  projectIds: ReadonlySet<string>,
) {
  return Array.from(workspaces)
    .filter(
      (workspace): workspace is WorkspaceDescriptor & { projectId: string } =>
        !workspace.archivingAt &&
        !workspace.background &&
        workspace.projectId !== null &&
        projectIds.has(workspace.projectId),
    )
    .map((workspace) => ({
      id: workspace.id,
      value: workspace.id,
      projectId: workspace.projectId,
      label: `${workspace.projectCustomName || workspace.projectDisplayName} · ${workspace.title || workspace.name}`,
    }))
    .sort(
      (left, right) => left.label.localeCompare(right.label) || left.id.localeCompare(right.id),
    );
}
