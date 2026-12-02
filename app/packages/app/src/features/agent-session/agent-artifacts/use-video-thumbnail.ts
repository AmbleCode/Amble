import { useEffect, useMemo, useState } from "react";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { DownloadableArtifact } from "./download";
import { requestVideoThumbnail } from "./video-thumbnail-request";

interface ThumbnailState {
  loading: boolean;
  uri: string | null;
}

export function useVideoThumbnail(
  serverId: string,
  artifact: DownloadableArtifact,
): ThumbnailState {
  const connected = useHostRuntimeIsConnected(serverId);
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.videoThumbnails === true,
  );
  const owner = useMemo(
    () => ({ artifact, client, connected, supported, serverId }),
    [artifact, client, connected, supported, serverId],
  );
  const [state, setState] = useState<(ThumbnailState & { owner: object }) | null>(null);
  useEffect(() => {
    if (!connected || !supported || !client) return;
    const controller = new AbortController();
    void requestVideoThumbnail(client, artifact, controller.signal).then(
      (uri) => {
        if (!controller.signal.aborted) setState({ uri, loading: false, owner });
        return undefined;
      },
      () => {
        if (!controller.signal.aborted) setState({ uri: null, loading: false, owner });
        return undefined;
      },
    );
    return () => controller.abort();
  }, [artifact, client, connected, supported, owner]);
  if (!connected || !supported || !client) return { loading: false, uri: null };
  return state?.owner === owner ? state : { loading: true, uri: null };
}
