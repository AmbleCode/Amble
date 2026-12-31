import { useEffect, useState } from "react";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { getElectronHost } from "@/desktop/electron/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import type { ComputerUseState, OwnerRequest } from "./settings-section";

/**
 * The computer-use switch as the local owner reads it, for controls that depend on it but sit on
 * another settings page. A paired device has no bridge and reads nothing. Read again whenever the
 * page is shown, because the switch may have changed on Permissions meanwhile.
 */
export function useOwnerComputerUse(serverId: string) {
  const isLocal = useIsLocalDaemon(serverId);
  const visible = usePanelVisible();
  const request = isLocal
    ? (getElectronHost()?.remoteOwner?.computerUse as OwnerRequest | undefined)
    : undefined;
  const [loaded, setLoaded] = useState<{ serverId: string; state: ComputerUseState } | null>(null);

  useEffect(() => {
    if (!request || !visible) return;
    let cancelled = false;
    const read = async () => {
      const state = await request().catch(() => null);
      if (state && !cancelled) setLoaded({ serverId, state });
    };
    void read();
    return () => {
      cancelled = true;
    };
  }, [request, serverId, visible]);

  return { request, state: request && loaded?.serverId === serverId ? loaded.state : null };
}
