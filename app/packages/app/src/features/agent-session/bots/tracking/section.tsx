import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { TrackingPanel } from "./panel";
import { useTrackings, type TrackingClient } from "./use-trackings";

function TrackingConnected({ client, botId }: { client: TrackingClient; botId: string }) {
  const model = useTrackings(client, botId);
  return <TrackingPanel model={model} botId={botId} />;
}

/** Owner-only. Renders nothing on a host that does not keep Trackings (COMPAT songTracking, ADR-0179). */
export function TrackingSection({ serverId, botId }: { serverId: string; botId: string }) {
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.songTracking === true,
  );
  const isOwner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId);
  if (!supported || !isOwner || !client) return null;
  return <TrackingConnected key={`${serverId}:${botId}`} client={client} botId={botId} />;
}
