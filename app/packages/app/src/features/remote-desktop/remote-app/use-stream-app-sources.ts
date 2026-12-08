import { useEffect, useRef, useState } from "react";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";

/** Refresh host-owned metadata without opening a capture or replacing search/edit drafts. */
export function useStreamAppSources(serverId: string, enabled: boolean, revision?: string) {
  const client = useHostRuntimeClient(serverId);
  const clientRef = useRef(client);
  clientRef.current = client;
  const connected = useHostRuntimeIsConnected(serverId);
  const [state, setState] = useState<{
    serverId: string;
    sources: StreamSource[] | null;
    failed: boolean;
  }>({ serverId, sources: null, failed: false });

  useEffect(() => {
    if (!enabled || !clientRef.current || !connected) return;
    let disposed = false;
    let request = 0;
    const load = () => {
      const activeClient = clientRef.current;
      if (!activeClient) return;
      const current = ++request;
      void activeClient.listStreamApps().then(
        ({ sources }) => {
          if (!disposed && current === request) setState({ serverId, sources, failed: false });
          return undefined;
        },
        () => {
          if (!disposed && current === request)
            setState((previous) => ({
              serverId,
              sources: previous.serverId === serverId ? previous.sources : null,
              failed: true,
            }));
          return undefined;
        },
      );
    };
    load();
    const timer = setInterval(load, 15_000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [client?.listStreamApps, connected, enabled, revision, serverId]);

  return state.serverId === serverId ? state : { sources: null, failed: false };
}
