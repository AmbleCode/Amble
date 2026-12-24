import { useCallback, useEffect, useRef, useState } from "react";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { useAppSettings } from "@/hooks/use-settings";
import { useStreamAppSources } from "@/features/remote-desktop/remote-app/use-stream-app-sources";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { appRowSources, isAppRowSwitchOn, isAppRowVisible } from "./model";

/** Quick Access apps on one computer, for the row and for its switch in Settings. */
export function useAppRowApps(serverId: string, enabled: boolean) {
  const { settings, isLoading } = useAppSettings();
  const saved = settings.remoteDesktopAppRow;
  // A person who turned the row off costs the computer no extra listing.
  const { sources } = useStreamAppSources(serverId, enabled && saved !== false);
  const apps = appRowSources(sources);
  return {
    apps,
    loading: isLoading,
    saved,
    switchOn: isAppRowSwitchOn(saved, apps.length > 0),
    visible: !isLoading && isAppRowVisible(saved, apps),
  };
}

/** One tap on an app asks the computer to start or bring forward that saved app. */
export function useAppRowSwitch(serverId: string) {
  const client = useHostRuntimeClient(serverId);
  const mounted = useRef(true);
  const busy = useRef(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const switchTo = useCallback(
    async (source: StreamSource) => {
      if (!client || busy.current || source.launchAvailable !== true) return;
      busy.current = true;
      setPendingId(source.sourceId);
      setFailedId(null);
      try {
        const response = await client.launchStreamApp(source.sourceId);
        if (mounted.current && response.result.status !== "started") setFailedId(source.sourceId);
      } catch {
        if (mounted.current) setFailedId(source.sourceId);
      } finally {
        busy.current = false;
        if (mounted.current) setPendingId(null);
      }
    },
    [client],
  );
  return { switchTo, pendingId, failedId };
}
