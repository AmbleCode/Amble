// App-side bridge for work on this computer (#16). Mounted once per paired host in
// host-sync-mounts. Only the desktop app has a main process to run requests and answer
// approvals; web and phone have no bridge and register nothing.
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { getDesktopHost, type DesktopWorkComputerStatus } from "@/desktop/host";
import { useSessionStore } from "@/stores/session-store";

export interface WorkOnThisComputerBridgeOptions {
  serverId: string;
  client: DaemonClient;
  subscribeRuntime: (listener: () => void) => () => void;
}

export function mountWorkOnThisComputerBridge(
  options: WorkOnThisComputerBridgeOptions,
): () => void {
  const { serverId, client, subscribeRuntime } = options;
  const bridge = getDesktopHost()?.workOnThisComputer;
  if (!bridge) return () => {};

  let disposed = false;
  let starting = false;
  let currentStatus: DesktopWorkComputerStatus | null = null;
  let observation: ReturnType<DaemonClient["crossHostComputer"]["register"]> | null = null;

  const cancelHost = () => {
    void bridge.cancelHost(serverId).catch(() => {});
  };

  const releaseObservation = () => {
    const current = observation;
    observation = null;
    if (current) void current.release().catch(() => {});
  };

  const supported = () =>
    useSessionStore.getState().sessions[serverId]?.serverInfo?.features?.crossHostComputer === true;

  const attach = (status: DesktopWorkComputerStatus) => {
    if (disposed || observation || starting) return;
    if (!status.enabled || !supported()) return;
    starting = true;
    try {
      const label = (getDesktopHost()?.deviceName?.trim() || "This computer").slice(0, 120);
      const registration = client.crossHostComputer.register({
        computerId: status.computerId,
        label,
        asksForOthers: true,
      });
      observation = registration;
      registration.subscribe({
        snapshot: () => {},
        update: (message) => {
          if (disposed) return;
          if (message.type === "cross.host.computer.execute") {
            const payload = message.payload;
            if (payload.computerId !== status.computerId) return;
            const agent = payload.agentId
              ? useSessionStore.getState().sessions[serverId]?.agents.get(payload.agentId)
              : undefined;
            const agentLabel =
              typeof agent?.title === "string" && agent.title.trim()
                ? agent.title.trim().slice(0, 120)
                : undefined;
            void bridge
              .execute({
                serverId,
                computerId: payload.computerId,
                operationId: payload.operationId,
                request: payload.request,
                ...(payload.ownerAgent === undefined ? {} : { ownerAgent: payload.ownerAgent }),
                ...(payload.agentId ? { agentId: payload.agentId } : {}),
                ...(agentLabel ? { agentLabel } : {}),
              })
              .then((result) => {
                if (disposed) return undefined;
                void client.crossHostComputer
                  .reply({
                    subscriptionId: payload.subscriptionId,
                    operationId: payload.operationId,
                    result,
                  })
                  .catch(() => {});
                return undefined;
              })
              .catch(() => {
                if (disposed) return;
                void client.crossHostComputer
                  .reply({
                    subscriptionId: payload.subscriptionId,
                    operationId: payload.operationId,
                    result: {
                      status: "failed",
                      message: "The desktop app could not run this request.",
                    },
                  })
                  .catch(() => {});
              });
          } else if (message.type === "cross.host.computer.cancel") {
            void bridge.cancelOperation(message.payload.operationId).catch(() => {});
          }
        },
        error: () => {
          starting = false;
          cancelHost();
          if (observation === registration) observation = null;
        },
      });
      void registration.ready.then(
        () => {
          starting = false;
          return undefined;
        },
        () => {
          starting = false;
          cancelHost();
          if (observation === registration) observation = null;
        },
      );
    } catch {
      starting = false;
      cancelHost();
    }
  };

  const applyStatus = (status: DesktopWorkComputerStatus) => {
    if (status.serverId !== serverId) return;
    currentStatus = status;
    if (disposed) return;
    if (!status.enabled) {
      releaseObservation();
      return;
    }
    attach(status);
  };

  const refresh = () => {
    if (disposed) return;
    void bridge
      .status(serverId)
      .then(applyStatus)
      .catch(() => {});
  };

  refresh();
  const offStatus = bridge.onStatus((status) => applyStatus(status));
  const offRuntime = subscribeRuntime(() => {
    if (currentStatus?.enabled) attach(currentStatus);
  });
  const offSession = useSessionStore.subscribe(() => {
    if (currentStatus?.enabled) attach(currentStatus);
  });
  const offConnection = client.subscribeConnectionStatus((state) => {
    if (state.status !== "connected") {
      // A dropped connection kills what was running for it; grants stay on this computer.
      cancelHost();
      return;
    }
    if (currentStatus?.enabled) refresh();
  });

  return () => {
    disposed = true;
    offStatus();
    offRuntime();
    offSession();
    offConnection();
    releaseObservation();
    cancelHost();
  };
}
