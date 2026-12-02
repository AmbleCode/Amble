import type { AgentWorkflowTargetInput } from "@/features/agent-session/agent-workflow-navigation";

type OpenOwner = () => void | boolean | Promise<void | boolean>;

export interface AgentPreviewDesktopTargetsInput {
  serverId: string;
  workspaceId: string;
  /** Current route, connection and original caller authority, supplied by composition. */
  active: boolean;
  /** Current project and native-preview owner eligibility; never a capture grant. */
  canOpenNativePreview: boolean;
  /** Owner/Developer desktop eligibility; app-only viewers must be excluded. */
  canOpenDesktop: boolean;
  /** Opens existing controls with autoStart=false and no selected native target. */
  openNativePreview: OpenOwner;
  /** Opens the host-only chooser without any saved panel or stream intent. */
  openDesktopChooser: OpenOwner;
}

export function buildAgentDesktopChooserRoute(serverId: string) {
  if (!serverId.trim()) return null;
  return { pathname: "/remote-desktop" as const, params: { serverId } };
}

/** Owner eligibility is checked again immediately before invoking the existing UI. */
export function createAgentPreviewDesktopTargets(
  input: AgentPreviewDesktopTargetsInput,
): readonly [AgentWorkflowTargetInput, AgentWorkflowTargetInput] {
  const active = input.active && Boolean(input.serverId.trim() && input.workspaceId.trim());
  return [
    {
      serverId: input.serverId,
      workspaceId: input.workspaceId,
      kind: "native-preview",
      title: "Native preview",
      active,
      status: input.canOpenNativePreview ? "available" : "unavailable",
      open: () => (active && input.canOpenNativePreview ? input.openNativePreview() : false),
    },
    {
      serverId: input.serverId,
      workspaceId: input.workspaceId,
      kind: "remote-desktop",
      title: "Remote Desktop",
      active,
      status: input.canOpenDesktop ? "available" : "unavailable",
      open: () => (active && input.canOpenDesktop ? input.openDesktopChooser() : false),
    },
  ];
}
