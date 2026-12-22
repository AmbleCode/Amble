import { useTranslation } from "react-i18next";
import Monitor from "lucide-react-native/icons/monitor";
import { usePaneContext } from "@/panels/pane-context";
import { definePanel, type PanelDescriptor, type PanelPresentation } from "@/panels/panel-registry";
import { DesktopSurfaceEntry } from "./local-entry";
import { DesktopAgentReturnScopeProvider } from "./agent-return-web";

function RemoteDesktopPanel() {
  const { workspace, tabId } = usePaneContext();
  const { serverId, workspaceId } = workspace;
  return (
    // The pane's own host and workspace are the only destination this viewer may
    // return to; a host-only route publishes no scope.
    <DesktopAgentReturnScopeProvider serverId={serverId} workspaceId={workspaceId}>
      <DesktopSurfaceEntry
        key={`${serverId}:${tabId}`}
        serverId={serverId}
        panelInstanceId={tabId}
        embedded
      />
    </DesktopAgentReturnScopeProvider>
  );
}

const presentation = {
  label: (t) => t("workspaceChrome.workspace.tabs.fallback.remoteDesktop"),
  subtitle: (t) => t("workspaceChrome.workspace.tabs.fallback.remoteDesktop"),
  tooltip: (t) => t("workspaceChrome.workspace.tabs.fallback.remoteDesktop"),
  icon: Monitor,
} satisfies PanelPresentation;

/** The destination keeps the same name for local and remote computers. */
function useRemoteDesktopDescriptor(): PanelDescriptor {
  const { t } = useTranslation();
  const label = presentation.label(t);
  return {
    label,
    subtitle: label,
    tooltip: label,
    titleState: "ready",
    icon: presentation.icon,
    statusBucket: null,
  };
}

export const remoteDesktopPanelRegistration = definePanel("remote_desktop", {
  component: RemoteDesktopPanel,
  presentation,
  useDescriptor: useRemoteDesktopDescriptor,
});
