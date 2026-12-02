import {
  CrossHostAgentRequestSchema,
  type CrossHostAgentResult,
} from "@getpaseo/protocol/cross-host-agent-bridge";
import { getDesktopHost } from "@/desktop/host";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import {
  CrossHostRequestExecution,
  crossHostFailure,
  type ClientLookup,
  type ExecutionGuards,
} from "./agent-bridge-execution";
import { executeCrossHostAgentDiscovery } from "./agent-bridge-discovery";

/** Executes through the currently connected target-host client; no owner secret leaves Main. */
export async function executeCrossHostAgentRequest(
  input: unknown,
  getClient: ClientLookup,
  guards: ExecutionGuards,
): Promise<CrossHostAgentResult> {
  const parsed = CrossHostAgentRequestSchema.safeParse(input);
  if (!parsed.success) throw new Error("CROSS_HOST_INVALID_REQUEST");
  const request = parsed.data;
  if (request.operation === "discover")
    return executeCrossHostAgentDiscovery(request, getClient, guards);
  // The local broker expires at 55 seconds. Leave room for its response path.
  const deadline = request.operation === "wait" ? Date.now() + 50_000 : null;
  const client = getClient(request.serverId);
  const identity = guards.getIdentity(request.serverId);
  if (
    !client ||
    !identity ||
    client.getConnectionState().status !== "connected" ||
    client.getLastServerInfoMessage()?.serverId !== request.serverId
  )
    return crossHostFailure(request, "unavailable", "CROSS_HOST_TARGET_DISCONNECTED");
  return new CrossHostRequestExecution(
    request,
    client,
    identity,
    getClient,
    guards,
    deadline,
  ).run();
}
/** Only the trusted desktop preload exposes this event/invoke path. */
export async function startDesktopCrossHostAgentBridge(): Promise<() => void> {
  const host = getDesktopHost();
  if (!host?.invoke || !host.events?.on) return () => {};
  let active = true;
  const unsubscribe = await host.events.on("cross-host-agent", (request) => {
    if (!active) return;
    void executeCrossHostAgentRequest(
      request,
      (serverId) => getHostRuntimeStore().getClient(serverId),
      {
        listHosts: () =>
          getHostRuntimeStore()
            .getHosts()
            .map(({ serverId, label }) => ({ serverId, label })),
        getIdentity: (serverId) => {
          const snapshot = getHostRuntimeStore().getSnapshot(serverId);
          return snapshot
            ? {
                clientGeneration: snapshot.clientGeneration,
                activeConnectionId: snapshot.activeConnectionId,
              }
            : null;
        },
        authorizeWrite: async (requestId) =>
          (await host.invoke!("cross_host_agent_bridge_authorize", { requestId })) === true,
        authorizeRequest: async (requestId) => {
          const result = (await host.invoke!("cross_host_agent_bridge_authorize", {
            requestId,
            includeCallerRole: true,
          })) as { allowed?: unknown; callerRole?: unknown };
          return result?.allowed === true &&
            (result.callerRole === "owner" ||
              result.callerRole === "developer" ||
              result.callerRole === "granted")
            ? result.callerRole
            : null;
        },
      },
    )
      .then((result) => host.invoke!("cross_host_agent_bridge_respond", { result }))
      .catch(() => {
        /* Main/server deadline reports an unavailable or unknown outcome. */
      });
  });
  let starting = false;
  const ensureStarted = async () => {
    if (!active || starting) return;
    starting = true;
    try {
      await host.invoke!("cross_host_agent_bridge_start");
    } catch {
      // The renderer often mounts before the managed daemon starts. Main also
      // drops its registration if that daemon restarts; the next tick recovers.
    } finally {
      starting = false;
      if (!active) void host.invoke?.("cross_host_agent_bridge_stop");
    }
  };
  void ensureStarted();
  const retry = setInterval(() => {
    void ensureStarted();
  }, 5_000);
  return () => {
    active = false;
    clearInterval(retry);
    unsubscribe();
    void host.invoke?.("cross_host_agent_bridge_stop");
  };
}
