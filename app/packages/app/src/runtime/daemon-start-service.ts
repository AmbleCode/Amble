// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  getDesktopDaemonLogs,
  getDesktopDaemonStatus,
  startDesktopDaemon,
  type DesktopDaemonLogs,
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
  getDesktopDaemonLogs?: () => Promise<DesktopDaemonLogs>;
}

const STARTING_POLL_MS = 1_000;
const LOG_CHECK_MS = 5_000;
// A first launch can spend minutes loading and copying files without a log line (antivirus, slow
// disks), so a live process is only given up on after a long silence, or a hard ceiling.
const STALLED_AFTER_MS = 5 * 60_000;
const GIVE_UP_AFTER_MS = 15 * 60_000;
// A busy daemon can miss a status request; that alone does not prove it failed.
const STATUS_ERROR_GRACE_MS = 60_000;
const RECOVERY_POLL_MS = 3_000;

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
  private readonly invokeGetDesktopDaemonLogs: () => Promise<DesktopDaemonLogs>;
  private lastError: string | null = null;
  private inFlightCount = 0;
  private recoveryTimer: ReturnType<typeof setTimeout> | null = null;
  private recoveryGeneration = 0;

  constructor(deps: DaemonStartServiceDeps) {
    this.store = deps.store;
    this.invokeStartDesktopDaemon = deps.startDesktopDaemon ?? startDesktopDaemon;
    this.invokeGetDesktopDaemonStatus = deps.getDesktopDaemonStatus ?? getDesktopDaemonStatus;
    this.invokeGetDesktopDaemonLogs = deps.getDesktopDaemonLogs ?? getDesktopDaemonLogs;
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

      try {
        const daemon = await this.waitWhileStarting(await this.invokeStartDesktopDaemon());
        if (daemon === null) {
          return this.failAndWatch(
            "The local server is taking longer than expected to start. Amble keeps checking.",
          );
        }
        if (daemon.status !== "running") {
          return this.failAndWatch(
            daemon.error ?? "The local daemon stopped before startup completed.",
          );
        }
        const result = await upsertDesktopDaemonConnection(this.store, daemon);
        return result.ok ? result : this.failAndWatch(result.error);
      } catch (error) {
        return this.failAndWatch(error instanceof Error ? error.message : String(error));
      }
    } finally {
      this.endRequest();
    }
  }

  /**
   * The desktop start command can return after its readiness deadline while the owned process keeps
   * initializing. Waits, without launching again, for as long as that process is alive and writing
   * to its log. Returns null when it has stopped making progress.
   */
  private async waitWhileStarting(first: DesktopDaemonStatus): Promise<DesktopDaemonStatus | null> {
    let daemon = first;
    if (daemon.status !== "starting") return daemon;
    const startedAt = Date.now();
    let progressAt = startedAt;
    let logCheckedAt = startedAt;
    let log: string | null = null;
    let erroredSince: number | null = null;
    while (true) {
      if (daemon.status === "errored") {
        erroredSince ??= Date.now();
        if (Date.now() - erroredSince >= STATUS_ERROR_GRACE_MS) return daemon;
      } else if (daemon.status === "starting") {
        erroredSince = null;
      } else {
        return daemon;
      }
      const now = Date.now();
      if (now - progressAt >= STALLED_AFTER_MS || now - startedAt >= GIVE_UP_AFTER_MS) return null;
      await new Promise<void>((resolve) => setTimeout(resolve, STARTING_POLL_MS));
      if (Date.now() - logCheckedAt >= LOG_CHECK_MS) {
        logCheckedAt = Date.now();
        const next = await this.invokeGetDesktopDaemonLogs().then(
          (logs) => logs.contents,
          () => log,
        );
        if (next !== log) progressAt = Date.now();
        log = next;
      }
      try {
        daemon = await this.invokeGetDesktopDaemonStatus();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        daemon = { ...daemon, status: "errored", error: message };
      }
    }
  }

  private failAndWatch(message: string): DaemonStartResult {
    const result = this.fail(message);
    this.watchForRecovery(this.recoveryGeneration);
    return result;
  }

  /** Clears the startup error once the daemon turns out to be ready. It never launches one. */
  private watchForRecovery(generation: number): void {
    this.recoveryTimer = setTimeout(() => {
      void (async () => {
        const daemon = await this.invokeGetDesktopDaemonStatus().catch(() => null);
        if (generation !== this.recoveryGeneration) return;
        if (daemon?.status === "running") {
          const result = await upsertDesktopDaemonConnection(this.store, daemon).catch(() => null);
          if (generation !== this.recoveryGeneration) return;
          if (result?.ok) {
            this.setLastError(null);
            return;
          }
        }
        this.watchForRecovery(generation);
      })();
    }, RECOVERY_POLL_MS);
  }

  private stopWatchingForRecovery(): void {
    this.recoveryGeneration += 1;
    if (this.recoveryTimer !== null) clearTimeout(this.recoveryTimer);
    this.recoveryTimer = null;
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
    this.stopWatchingForRecovery();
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
