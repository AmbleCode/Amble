import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";

/** The computer the sidebar's rows describe: the open workspace's, else the first one. */
export function useSidebarToolsHost(): { serverId: string; available: boolean } {
  const active = useActiveWorkspaceSelection();
  const hosts = useHosts();
  const serverId = active?.serverId ?? hosts[0]?.serverId ?? "";
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "sidebarStatsAndGitHistory");
  return { serverId, available: connected && supported };
}
