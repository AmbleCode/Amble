// Amble: whether the desktop app's own update must wait for the local host's agents.
// Adapted from the "update when idle" pull request getpaseo/paseo#13444 (Apache-2.0).
import { useEffect, useMemo } from "react";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useDirectoryDemand } from "@/hooks/use-directory-demand";
import { useLocalDaemonServerIdState } from "@/hooks/use-is-local-daemon";
import { useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import {
  IDLE_INSTALL_SETTLE_MS,
  isAgentHoldingUpdate,
  mustHoldUpdate,
} from "@/features/host-presence/update-when-idle/hold-rules";

export function useLocalUpdateHold(active: boolean): { hold: boolean; setting: boolean | null } {
  const localHost = useLocalDaemonServerIdState();
  const localServerId = localHost.status === "resolved" ? localHost.serverId : null;
  const { config } = useDaemonConfig(active ? localServerId : null);
  // A loaded config without the field is an older host, which cannot hold updates.
  const setting = config ? config.updateWhenIdle === true : null;
  useDirectoryDemand(setting ? localServerId : null);
  const snapshot = useHostRuntimeSnapshot(localServerId ?? "");
  const busy = useSessionStore((state) => {
    const session = localServerId ? state.sessions[localServerId] : undefined;
    if (!session) return null;
    let count = 0;
    for (const agent of session.agents.values()) if (isAgentHoldingUpdate(agent)) count += 1;
    return count;
  });
  const directoryReady =
    snapshot?.connectionStatus === "online" && snapshot.agentDirectoryStatus === "ready";
  const hold = mustHoldUpdate({
    localHostKnown: localHost.status === "resolved",
    localServerId,
    setting,
    busyAgents: directoryReady ? busy : null,
  });
  return useMemo(() => ({ hold, setting }), [hold, setting]);
}

/**
 * Runs a waiting install once nothing holds it for the settle window. Switching the setting off
 * cancels the waiting update instead of restarting the app under the person's hand.
 */
export function useWaitingInstall(input: {
  waiting: boolean;
  hold: boolean;
  setting: boolean | null;
  wasOn: { current: boolean };
  install: () => void;
  cancel: () => void;
}): void {
  const { waiting, hold, setting, wasOn, install, cancel } = input;
  useEffect(() => {
    if (!waiting) {
      wasOn.current = false;
      return undefined;
    }
    if (setting === true) wasOn.current = true;
    if (setting === false && wasOn.current) {
      cancel();
      return undefined;
    }
    if (hold) return undefined;
    const timer = setTimeout(install, IDLE_INSTALL_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [waiting, hold, setting, wasOn, install, cancel]);
}
