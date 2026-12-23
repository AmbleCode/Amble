import CircleAlert from "lucide-react-native/icons/circle-alert";
import { withUnistyles } from "react-native-unistyles";
import { definePanel } from "@/panels/panel-registry";
import { usePaneContext } from "@/panels/pane-context";
import { WorkspaceAttentionExplorer } from "./workspace-attention-screen";

function WorkspaceAttentionPanel() {
  const {
    workspace: { serverId, workspaceId },
  } = usePaneContext();
  return <WorkspaceAttentionExplorer serverId={serverId} workspaceId={workspaceId} />;
}

export const workspaceAttentionPanelRegistration = definePanel("workspace_attention", {
  component: WorkspaceAttentionPanel,
  presentation: {
    label: (t) => t("workspace.tabs.explorerSidebar.agents"),
    subtitle: (t) => t("sidebar.workspace.actions.agentsNeedingAttention"),
    tooltip: (t) => t("sidebar.workspace.actions.agentsNeedingAttention"),
    icon: withUnistyles(CircleAlert),
  },
});
