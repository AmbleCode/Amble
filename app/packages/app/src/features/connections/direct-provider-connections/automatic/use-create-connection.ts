import { useCallback } from "react";
import { router } from "expo-router";
import { useSessionStore } from "@/stores/session-store";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";

/** Connections owns creation, validation and host permission checks. */
export function useCreateProviderConnection(serverId: string | null, close: () => void) {
  const canManage = useSessionStore(
    (state) =>
      !!serverId &&
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const create = useCallback(() => {
    if (!serverId || !canManage) return;
    close();
    router.push(buildSettingsHostSectionRoute(serverId, "model-connections"));
  }, [serverId, canManage, close]);
  return canManage ? create : undefined;
}
