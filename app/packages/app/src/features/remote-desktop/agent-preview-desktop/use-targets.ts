import { useAgentWorkflowTarget } from "@/features/agent-session/agent-workflow-navigation";
import { createAgentPreviewDesktopTargets, type AgentPreviewDesktopTargetsInput } from "./targets";

/** Contributes presentation entries; native and desktop owners keep every lifecycle effect. */
export function useAgentPreviewDesktopTargets(input: AgentPreviewDesktopTargetsInput): void {
  const [nativePreview, desktop] = createAgentPreviewDesktopTargets(input);
  useAgentWorkflowTarget(nativePreview);
  useAgentWorkflowTarget(desktop);
}
