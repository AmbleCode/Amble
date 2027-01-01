import { useCallback } from "react";
import { useRelayNeedsPaidPlan } from "@/features/account-billing/onboarding-plan-gate";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

/**
 * A relay link only works with Relay on, so choosing one turns it on. Nothing happens on a Free
 * computer (the plan notice says why), on a host without the setting, or when it is already on.
 * Call it from the press that asks for a link, never just because a screen opened.
 */
export function useTurnOnRelay(serverId: string): () => Promise<void> {
  const client = useHostRuntimeClient(serverId);
  // COMPAT(relayConfig): added in v0.2.6, remove gate after 2027-01-31.
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.relayConfig === true,
  );
  const needsPaidPlan = useRelayNeedsPaidPlan(serverId);
  return useCallback(async () => {
    if (!client || !supported || needsPaidPlan) return;
    const { config } = await client.getDaemonConfig();
    if (config.relay?.enabled !== false) return;
    await client.patchDaemonConfig({ relay: { enabled: true } });
  }, [client, supported, needsPaidPlan]);
}
