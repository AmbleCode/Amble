import { VscodiumRemoteView } from "@/features/plugin-inventory/extensions";
import { usePaneContext } from "@/panels/pane-context";
import { definePanel } from "@/panels/panel-registry";
import { vscodiumPanelPresentation } from "./vscodium-panel-shared";

/** Browser and phone clients have no local engine; the project's IDE runs on its host. */
function VscodiumPanelRemote() {
  const {
    workspace: { serverId, workspaceId },
  } = usePaneContext();
  return <VscodiumRemoteView serverId={serverId} workspaceId={workspaceId} />;
}

export const vscodiumPanelRegistration = definePanel("vscodium", {
  component: VscodiumPanelRemote,
  presentation: vscodiumPanelPresentation,
});
