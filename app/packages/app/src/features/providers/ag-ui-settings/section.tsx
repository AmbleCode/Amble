import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { AgUiProvidersPanel } from "./panel";
import { useAgUiProviders, type AgUiProvidersClient } from "./use-ag-ui-providers";

/**
 * The client for the Remote agents tab of Add provider. Owner only, and only on a host that
 * advertises the capability (COMPAT agUiProviders, ADR-0183): otherwise null, the tab is not
 * offered, and an older host is never asked.
 */
export function useRemoteAgentsClient(serverId: string): AgUiProvidersClient | null {
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.agUiProviders === true,
  );
  const isOwner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId);
  return supported && isOwner ? client : null;
}

export function RemoteAgents({ client }: { client: AgUiProvidersClient }) {
  const model = useAgUiProviders(client);
  return <AgUiProvidersPanel model={model} />;
}
