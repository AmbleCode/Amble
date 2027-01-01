import { AgentBrowserPreview } from "@/features/agent-session/agent-browser-preview";
import { AgentAppPreview } from "./preview";
import { useAgentAppView } from "./use-agent-app-view";

/** The browser and preview cards together, so a web preview's tab is named once. */
export function AgentSurfacePreviews({ serverId, agentId }: { serverId: string; agentId: string }) {
  const view = useAgentAppView(serverId, agentId);
  return (
    <>
      <AgentBrowserPreview
        serverId={serverId}
        agentId={agentId}
        exceptBrowserId={view?.kind === "web" ? view.id : null}
      />
      <AgentAppPreview serverId={serverId} agentId={agentId} view={view} />
    </>
  );
}
