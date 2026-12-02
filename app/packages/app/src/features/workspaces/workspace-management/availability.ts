export type WorkspaceTool = "board" | "environments" | "cleanup";
export interface WorkspaceToolFeatures {
  workspaceBoard?: boolean;
  workspaceEnvironments?: boolean;
  workspaceCleanup?: boolean;
}
export function availableWorkspaceTools(features: WorkspaceToolFeatures | null | undefined) {
  const tools: { value: WorkspaceTool; label: string }[] = [];
  if (features?.workspaceBoard === true) tools.push({ value: "board", label: "Workspace board" });
  if (features?.workspaceEnvironments === true)
    tools.push({ value: "environments", label: "Development environment (Experimental)" });
  if (features?.workspaceCleanup === true)
    tools.push({ value: "cleanup", label: "Workspace cleanup" });
  return tools;
}
export function parseWorkspaceTool(value: unknown): WorkspaceTool | undefined {
  return value === "board" || value === "environments" || value === "cleanup" ? value : undefined;
}
