import type { PluginClientContext } from "@amble/plugin/client";
import { ContextPanel, ContextScreen, clearModels } from "./client/index";
import { savedContext } from "./shared/actions";

export default function contribute(client: PluginClientContext) {
  const cleanups = [
    client.addWorkspacePanel({
      id: "context",
      title: "Context",
      icon: "BookOpen",
      context: "workspace",
      locations: ["workspace", "explorer"],
      Component: ContextPanel,
    }),
    client.addScreen({ id: "context", title: "Context", Component: ContextScreen }),
    client.addCommandCenterItem({
      id: "open-context",
      title: "Open Context",
      icon: "BookOpen",
      keywords: ["slack", "linear", "github", "sources", "excerpts"],
      context: "workspace",
      onSelect({ openPanel }) {
        openPanel("context");
      },
    }),
    client.addCommandCenterItem({
      id: "open-context-screen",
      title: "Open Context for a workspace",
      icon: "BookOpen",
      keywords: ["connected", "sources", "excerpts"],
      context: "global",
      onSelect({ openScreen }) {
        openScreen({ screenId: "context" });
      },
    }),
    client.addSlashCommand({
      name: "context",
      description: "Open saved context for this workspace",
      argumentHint: "",
      context: "agent",
      onSubmit({ openPanel }) {
        openPanel("context");
      },
    }),
    client.addAttachmentSource(savedContext),
  ];
  return () => {
    for (let index = cleanups.length - 1; index >= 0; index--) void cleanups[index]();
    clearModels();
  };
}
