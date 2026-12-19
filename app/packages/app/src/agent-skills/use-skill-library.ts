import { useCallback, useState } from "react";
import type { AgentSkillCatalogItem } from "@getpaseo/protocol/messages";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

export interface SkillLibraryInstallAllResult {
  installed: number;
  added: number;
  conflicts: string[];
}

/**
 * The shipped skill library on one computer and the bulk install that Add-ons and first-run
 * setup share. The query key matches SkillLibrarySection, so installing from either view
 * refreshes the other.
 */
export function useSkillLibrary(serverId: string) {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "skillLibrary");
  const visible = usePanelVisible();
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const query = useFetchQuery<AgentSkillCatalogItem[], Error>({
    queryKey: ["host", serverId, "skill-library"],
    queryFn: () => {
      if (!client) throw new Error("SKILL_LIBRARY_OFFLINE");
      return client.listAgentSkillLibrary();
    },
    enabled: visible && connected && supported && canManage && client !== null,
    retry: false,
    dataShape: "value",
    staleTimeMs: 0,
  });
  const [isInstallingAll, setIsInstallingAll] = useState(false);
  const refetch = query.refetch;

  const installAll = useCallback(async (): Promise<SkillLibraryInstallAllResult> => {
    if (!client) throw new Error("SKILL_LIBRARY_OFFLINE");
    setIsInstallingAll(true);
    try {
      const result = await client.installAllAgentSkillLibrary();
      await refetch();
      return result;
    } finally {
      setIsInstallingAll(false);
    }
  }, [client, refetch]);

  const items = query.data ?? [];
  const total = items.length;
  const installedCount = items.reduce((count, item) => count + (item.installed ? 1 : 0), 0);
  const available = connected && supported && canManage && client !== null;

  return {
    available,
    client,
    query,
    items,
    total,
    installedCount,
    isInstallingAll,
    installAll,
  };
}
