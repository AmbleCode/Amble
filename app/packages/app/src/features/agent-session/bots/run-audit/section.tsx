import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { RunAuditPanel } from "./panel";

/** Owner-only. Renders nothing on a host that does not keep the run audit. */
export function RunAuditSection({ serverId }: { serverId: string }) {
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.songRunAudit === true,
  );
  const isOwner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const canAsk = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.botRunAuditAsk === true,
  );
  const client = useHostRuntimeClient(serverId);
  if (!supported || !isOwner || !client) return null;
  return <RunAuditPanel key={serverId} client={client} canAsk={canAsk} />;
}
