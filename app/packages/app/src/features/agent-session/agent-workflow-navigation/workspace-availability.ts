interface WorkspaceWorkflowAvailabilityInput {
  focused: boolean;
  visible: boolean;
  connected: boolean;
  permission: boolean;
  workspace: { projectId?: string | null } | null | undefined;
  nativePreviewTabsSupported: boolean;
  platform: string;
  publishAvailable: boolean;
  persistenceKey: string | null | undefined;
  workspaceDirectory: string | null | undefined;
}

/** Presentation eligibility only; original-agent authority remains host-owned. */
export function getWorkspaceWorkflowAvailability(input: WorkspaceWorkflowAvailabilityInput): {
  active: boolean;
  nativePreview: boolean;
  publishStatus: "available" | "unavailable";
  filesStatus: "available" | "unavailable";
} {
  return {
    active:
      input.focused &&
      input.visible &&
      input.connected &&
      input.permission &&
      Boolean(input.workspace),
    nativePreview:
      Boolean(input.workspace?.projectId) &&
      (input.nativePreviewTabsSupported || input.platform !== "web"),
    publishStatus: input.publishAvailable ? "available" : "unavailable",
    filesStatus: input.persistenceKey && input.workspaceDirectory ? "available" : "unavailable",
  };
}
