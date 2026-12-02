import type { AgentSkillCatalogItem } from "@getpaseo/protocol/messages";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

/**
 * The selected computer's skill catalog and the access flags that gate it.
 * Both the marketplace and the catalog/editor read this same query key, so a
 * refresh or save made through either surface updates the other.
 */
export function useSkillCatalog(serverId: string) {
  const visible = usePanelVisible();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "skillCatalog");
  const projectSupported = useHostFeature(serverId, "projectSkillCatalog");
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const query = useFetchQuery<AgentSkillCatalogItem[], Error>({
    queryKey: ["host", serverId, "skill-catalog", projectSupported],
    queryFn: () => {
      if (!client) throw new Error("SKILL_CATALOG_OFFLINE");
      return client.listAgentSkillCatalog(projectSupported);
    },
    enabled: visible && connected && supported && canManage && client !== null,
    retry: false,
    dataShape: "value",
    staleTimeMs: 0,
  });
  return { visible, client, connected, supported, projectSupported, canManage, query };
}
