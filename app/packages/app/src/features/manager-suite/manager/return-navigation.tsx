import { useCallback } from "react";
import { create } from "zustand";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { ManagerIdentity } from "@getpaseo/protocol/manager";
import { Button } from "@/components/ui/button";
import { useSessionStore } from "@/stores/session-store";
import { navigateToAgent } from "@/utils/navigate-to-agent";
import { MANAGER_ENABLED } from "./availability";

interface ReturnTarget {
  serverId: string;
  manager: ManagerIdentity;
  taskId: string;
}
const useManagerReturns = create<{ entries: Map<string, ReturnTarget> }>(() => ({
  entries: new Map(),
}));
function key(serverId: string, agentId: string) {
  return JSON.stringify([serverId, agentId]);
}
export function rememberManagerReturn(serverId: string, agentId: string, target: ReturnTarget) {
  useManagerReturns.setState(({ entries }) => ({
    entries: new Map([...entries, [key(serverId, agentId), target] as const].slice(-64)),
  }));
}
/** Navigation intent only. Every return resolves through current host authorization. */
export function ManagerReturn({ serverId, agentId }: { serverId: string; agentId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const target = useManagerReturns((state) => state.entries.get(key(serverId, agentId)));
  const allowed = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("workspace.write") === true &&
      Boolean(
        target &&
        state.sessions[target.serverId]?.serverInfo?.serverId === target.manager.hostId &&
        state.sessions[target.serverId]?.serverInfo?.permissions?.includes("workspace.write"),
      ),
  );
  const goBack = useCallback(() => {
    if (!target) return;
    if (target.manager.scope.kind === "host")
      router.navigate(`/h/${encodeURIComponent(target.serverId)}/manager`);
    else
      navigateToAgent({
        serverId: target.serverId,
        agentId: target.manager.agentId,
        workspaceId: target.manager.workspaceId,
      });
  }, [router, target]);
  if (!MANAGER_ENABLED || !target || !allowed) return null;
  return (
    <Button size="sm" variant="ghost" onPress={goBack}>
      {t("manager.back")} · {t("manager.title")}
    </Button>
  );
}
