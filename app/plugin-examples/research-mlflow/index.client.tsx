import type { PluginClientContext, PluginWorkspacePanelProps } from "@amble/plugin/client";
import { ExperimentsPanel } from "./client/panel";
import { createPanelState } from "./client/state";

export default function contribute(client: PluginClientContext) {
  const state = createPanelState();
  const removePanel = client.addWorkspacePanel({
    id: "experiments",
    title: "Experiments",
    icon: "FlaskConical",
    context: "workspace",
    locations: ["workspace", "explorer"],
    Component: (props: PluginWorkspacePanelProps) => <ExperimentsPanel {...props} state={state} />,
  });
  const removeCommand = client.addCommandCenterItem({
    id: "open-experiments",
    title: "Open MLflow experiments",
    icon: "FlaskConical",
    context: "workspace",
    onSelect({ openPanel }) {
      openPanel("experiments");
    },
  });
  return () => {
    removeCommand();
    removePanel();
    state.clear();
  };
}
