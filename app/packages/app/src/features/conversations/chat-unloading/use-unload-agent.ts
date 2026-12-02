import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/contexts/toast-context";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useSessionStore } from "@/stores/session-store";

export type UnloadAgentOutcome = "unloaded" | "retained" | "failed";

/**
 * Explicit "Unload from memory". The host decides: a running, waiting or otherwise busy chat
 * is retained. The saved chat, its draft and its tab are untouched and the next message resumes it.
 */
export function useUnloadAgent(
  serverId: string,
): ((agentId: string) => Promise<UnloadAgentOutcome>) | undefined {
  const { t } = useTranslation();
  const toast = useToast();
  // Hosts that predate idle unloading do not advertise the setting or accept the request.
  const supported =
    typeof useDaemonConfig(serverId, ["idleChatUnloadAfterMinutes"]).config
      ?.idleChatUnloadAfterMinutes === "number";
  const unload = useCallback(
    async (agentId: string): Promise<UnloadAgentOutcome> => {
      const client = useSessionStore.getState().sessions[serverId]?.client ?? null;
      let outcome: UnloadAgentOutcome = "failed";
      try {
        if (client)
          outcome = (await client.unloadAgent(agentId)).unloaded ? "unloaded" : "retained";
      } catch {
        outcome = "failed";
      }
      if (outcome === "unloaded") toast.show(t("idleChatUnload.unloaded"), { variant: "success" });
      else if (outcome === "retained") toast.show(t("idleChatUnload.retained"));
      else toast.error(t("idleChatUnload.failed"));
      return outcome;
    },
    [serverId, t, toast],
  );
  return supported ? unload : undefined;
}
