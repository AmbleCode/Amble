// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  getDesktopDaemonStatus,
  startDesktopDaemon,
  type DesktopDaemonStatus,
} from "@/desktop/daemon/desktop-daemon";
import { connectionFromListen, isLoopbackDirectTcpConnection } from "@/types/host-connection";
import type { HostRuntimeStore } from "@/runtime/host-runtime";

export type DaemonStartResult = { ok: true } | { ok: false; error: string };
export type DaemonStartCondition = boolean | (() => boolean | Promise<boolean>);

export interface StartDaemonIfEnabledInput {
  shouldStart: DaemonStartCondition;
}

type DaemonConnectionStore = Pick<
  HostRuntimeStore,
  "getHosts" | "upsertConnectionFromListen" | "probeNowIfUnconnected"
>;

export interface DaemonStartServiceDeps {
  store: DaemonConnectionStore;
  startDesktopDaemon?: () => Promise<DesktopDaemonStatus>;
  getDesktopDaemonStatus?: () => Promise<DesktopDaemonStatus>;
}

// Match the supervisor's existing readiness bound; a cold launch can outlive
// the desktop's initial 30-second launch observation without failing.

/** Whether the saved host already reaches this daemon well enough to stay unchanged. */
function keepsSavedRoute(
  host: ReturnType<DaemonConnectionStore["getHosts"]>[number],
  daemon: DesktopDaemonStatus,
  connection: NonNullable<ReturnType<typeof connectionFromListen>>,
): boolean {
  const isSaved = host.connections.some((entry) => entry.id === connection.id);
  // The owner socket replaces an older local address as the preferred route.
  if (daemon.ownerEndpoint) return isSaved && host.preferredConnectionId === connection.id;
  return (
    isSaved ||
    (connection.type !== "directPipe" &&
      connection.type !== "directSocket" &&
      !(daemon.desktopManaged && isLoopbackDirectTcpConnection(connection)))
  );
}

export async function upsertDesktopDaemonConnection(
  store: DaemonConnectionStore,
  daemon: DesktopDaemonStatus,
): Promise<DaemonStartResult> {
  if (daemon.status === "errored") {
    return {
      ok: false,
      error: daemon.error ?? "DAEMON_START_FAILED: Desktop host could not start.",
    };
  }
  if (daemon.status !== "running") {
    return {
      ok: false,
      error:
        daemon.status === "starting"
          ? "DAEMON_NOT_READY: Desktop host is still starting. Wait a moment, then retry."
          : "DAEMON_NOT_RUNNING: Desktop host stopped before it was ready. Retry to start it again.",
    };
  }
  const serverId = daemon.serverId.trim();
  if (!serverId) {
    return { ok: false, error: "Desktop daemon did not return a server id." };
  }
  const existing = store.getHosts().find((host) => host.serverId === serverId);
  const listenAddress = daemon.ownerEndpoint ?? daemon.listen?.trim() ?? "";
  if (existing && !listenAddress) {
    return { ok: true };
  }
  }
  if (!listenAddress) {
    return { ok: false, error: "Desktop daemon did not return a listen address." };
  }
  const connection = connectionFromListen(listenAddress);
  if (!connection) {
    return {
      ok: false,
      error: `Desktop daemon returned an unsupported listen address: ${listenAddress}`,
    };
  }
  if (existing && keepsSavedRoute(existing, daemon, connection)) {
    // Nothing to save, so nothing else would probe. Not awaited: a slow route on the same host
    // must not hold the startup UI.
    void store.probeNowIfUnconnected(serverId);
    return { ok: true };
  }
  // Restored hosts can retain an old TCP port or yesterday's pipe/socket.
  // Register the managed local address through the runtime owner without losing state.
  await store.upsertConnectionFromListen({
    listenAddress,
    serverId,
    hostname: daemon.hostname,
    ...(daemon.ownerEndpoint ? { prefer: true } : {}),
  });
  return { ok: true };
}

export class DaemonStartService {
  private readonly store: DaemonConnectionStore;
  private readonly invokeStartDesktopDaemon: () => Promise<DesktopDaemonStatus>;
  private readonly invokeGetDesktopDaemonStatus: () => Promise<DesktopDaemonStatus>;
  private readonly listeners = new Set<() => void>();
  private lastError: string | null = null;
  private inFlightCount = 0;

  constructor(deps: DaemonStartServiceDeps) {
    this.store = deps.store;
    this.invokeStartDesktopDaemon = deps.startDesktopDaemon ?? startDesktopDaemon;
    this.invokeGetDesktopDaemonStatus = deps.getDesktopDaemonStatus ?? getDesktopDaemonStatus;
  }

  async start(): Promise<DaemonStartResult> {
    return this.startIfEnabled({ shouldStart: true });
  }

  async startIfEnabled(input: StartDaemonIfEnabledInput): Promise<DaemonStartResult> {
    // Settings evaluation is part of startup. Publish the running state before
    // its first await so restored app chrome cannot appear between these phases.
    this.beginRequest();
    try {
      let shouldStart: boolean;
      try {
        shouldStart =
          typeof input.shouldStart === "boolean" ? input.shouldStart : await input.shouldStart();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return this.fail(`Failed to evaluate desktop daemon settings: ${message}`);
      }

      if (!shouldStart) {
        return { ok: true };
      }

      let daemon = await this.invokeStartDesktopDaemon();
      // The desktop start command can return after its readiness deadline while
      // the owned process keeps initializing. Keep the startup UI pending until
      // that process can supply its host identity; do not launch it again.
      const readinessDeadline = Date.now() + 120_000;
      while (daemon.status === "starting") {
        if (Date.now() >= readinessDeadline) {
          return this.fail("The local daemon is still starting. Wait a moment and retry.");
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 1000));
        daemon = await this.invokeGetDesktopDaemonStatus();
      }
      if (daemon.status !== "running") {
        return this.fail(daemon.error ?? "The local daemon stopped before startup completed.");
      }
      const result = await upsertDesktopDaemonConnection(this.store, daemon);
      return result.ok ? result : this.fail(result.error);
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : String(error));
    } finally {
      this.endRequest();
    }
  }

  getLastError(): string | null {
    return this.lastError;
  }

  isRunning(): boolean {
    return this.inFlightCount > 0;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private fail(message: string): DaemonStartResult {
    this.setLastError(message);
    return { ok: false, error: message };
  }

  private setLastError(value: string | null): void {
    if (this.lastError === value) {
      return;
    }
    this.lastError = value;
    this.notify();
  }

  private beginRequest(): void {
    const becameRunning = this.inFlightCount === 0;
    this.inFlightCount += 1;
    const errorChanged = this.lastError !== null;
    this.lastError = null;
    if (becameRunning || errorChanged) {
      this.notify();
    }
  }

  private endRequest(): void {
    this.inFlightCount = Math.max(0, this.inFlightCount - 1);
    if (this.inFlightCount === 0) {
      this.notify();
    }
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

let singletonDaemonStartService: DaemonStartService | null = null;
const DAEMON_START_SERVICE_GLOBAL_KEY = "__paseoDaemonStartService";

type DaemonStartServiceGlobal = typeof globalThis & {
  [DAEMON_START_SERVICE_GLOBAL_KEY]?: DaemonStartService;
};

export function getDaemonStartService(deps: DaemonStartServiceDeps): DaemonStartService {
  if (singletonDaemonStartService) {
    return singletonDaemonStartService;
  }

  const runtimeGlobal = globalThis as DaemonStartServiceGlobal;
  if (runtimeGlobal[DAEMON_START_SERVICE_GLOBAL_KEY]) {
    singletonDaemonStartService = runtimeGlobal[DAEMON_START_SERVICE_GLOBAL_KEY] ?? null;
    if (singletonDaemonStartService) {
      return singletonDaemonStartService;
    }
  }

  singletonDaemonStartService = new DaemonStartService(deps);
  runtimeGlobal[DAEMON_START_SERVICE_GLOBAL_KEY] = singletonDaemonStartService;
  return singletonDaemonStartService;
}
