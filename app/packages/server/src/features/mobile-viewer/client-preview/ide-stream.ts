import { connect } from "node:net";
import type { PreviewHostDependencies } from "./host.js";
import type { PreviewTarget } from "./sessions.js";

/** Reserved script name. It never enters project scripts or per-client lifecycles. */
export const IDE_PREVIEW_SCRIPT = "amble-ide";

export function isIdePreviewTarget(target: PreviewTarget): boolean {
  return target.scriptName === IDE_PREVIEW_SCRIPT;
}

/** Principals minted by the host for Owner/Developer remote sessions are `remote:<id>`. */
function isRemotePrincipal(principalId: string): boolean {
  let id = principalId;
  for (const prefix of ["local:", "direct:", "rtc-local:", "rtc:"]) {
    if (id.startsWith(prefix)) {
      id = id.slice(prefix.length);
      break;
    }
  }
  return id.startsWith("remote:");
}

/** True while the loopback port accepts a connection. */
export function probeLoopbackPort(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    const finish = (value: boolean) => {
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(500, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

export interface IdeEnginePorts {
  /** The owner desktop registered an IDE-capable engine. */
  available(): boolean;
  /** Live, unarchived workspace folder. The daemon, never a viewer, chooses it. */
  folderOf(workspaceId: string): Promise<string | null>;
  /** Starts or reuses the owner desktop's embedded IDE for this folder. */
  ensure(folder: string): Promise<{ port: number; runtimeId: string; path: string }>;
  /** True while something accepts connections on the loopback port. */
  probe(port: number): Promise<boolean>;
}

interface Running {
  port: number;
  runtimeId: string;
  path: string;
}

const PROBE_INTERVAL_MS = 2_000;

/**
 * Tracks the embedded IDE engine that the owner desktop runs for each project and
 * exposes it as a preview target, so the existing rendered-browser stream, lease,
 * revocation and viewer-time owners carry it. Only Owner/Developer remote
 * principals may reach it; paired app-only viewers never do.
 */
export class IdeStreamRuntimes {
  private readonly running = new Map<string, Running>();
  private readonly starting = new Map<string, Promise<void>>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private probing = false;
  private closed = false;

  constructor(
    private readonly ports: IdeEnginePorts,
    private readonly intervalMs = PROBE_INTERVAL_MS,
  ) {}

  async isConfigured(target: PreviewTarget): Promise<boolean> {
    return (
      !this.closed &&
      this.ports.available() &&
      (await this.ports.folderOf(target.workspaceId)) !== null
    );
  }

  resolve(principalId: string, target: PreviewTarget) {
    if (!isRemotePrincipal(principalId)) return null;
    const current = this.running.get(target.workspaceId);
    return current ? { port: current.port, runtimeId: current.runtimeId } : null;
  }

  /** Host-owned workbench path; a viewer-supplied path never selects the folder. */
  path(target: PreviewTarget): string | undefined {
    return this.running.get(target.workspaceId)?.path;
  }

  launch(principalId: string, target: PreviewTarget): Promise<void> {
    if (this.closed || !isRemotePrincipal(principalId))
      return Promise.reject(new Error("PREVIEW_ACCESS_DENIED"));
    const key = target.workspaceId;
    const pending = this.starting.get(key);
    if (pending) return pending;
    const start = (async () => {
      const folder = await this.ports.folderOf(key);
      if (!folder) throw new Error("PREVIEW_ACCESS_DENIED");
      const next = await this.ports.ensure(folder);
      if (this.closed) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
      this.running.set(key, next);
      this.watch();
    })().finally(() => {
      this.starting.delete(key);
    });
    this.starting.set(key, start);
    return start;
  }

  private watch(): void {
    if (this.timer || this.running.size === 0) return;
    this.timer = setInterval(() => void this.sweep(), this.intervalMs);
    this.timer.unref();
  }

  /** A stopped or crashed engine drops its runtime, which revokes dependent leases. */
  private async sweep(): Promise<void> {
    if (this.probing) return;
    this.probing = true;
    try {
      for (const [key, entry] of [...this.running]) {
        if (this.running.get(key) !== entry) continue;
        if (!(await this.ports.probe(entry.port)) && this.running.get(key) === entry)
          this.running.delete(key);
      }
    } finally {
      this.probing = false;
      if (this.running.size === 0 && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }
  }

  close(): void {
    this.closed = true;
    this.running.clear();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

type IdePreviewSources = Pick<
  PreviewHostDependencies,
  | "isConfiguredService"
  | "resolve"
  | "launch"
  | "onInteraction"
  | "idleDeadline"
  | "idleState"
  | "onLeaseRevoked"
>;

/** IDE targets never fall through to development scripts, instances or idle shutdown. */
export function createIdePreviewAdapters(
  ide: Pick<IdeStreamRuntimes, "isConfigured" | "resolve" | "launch">,
  next: IdePreviewSources,
): IdePreviewSources {
  return {
    isConfiguredService: (target) =>
      isIdePreviewTarget(target) ? ide.isConfigured(target) : next.isConfiguredService(target),
    resolve: (principal, target) =>
      isIdePreviewTarget(target) ? ide.resolve(principal, target) : next.resolve(principal, target),
    launch: (principal, target) =>
      isIdePreviewTarget(target) ? ide.launch(principal, target) : next.launch(principal, target),
    onInteraction: (principal, target) =>
      isIdePreviewTarget(target) ? null : (next.onInteraction?.(principal, target) ?? null),
    idleDeadline: (principal, target) =>
      isIdePreviewTarget(target) ? null : (next.idleDeadline?.(principal, target) ?? null),
    idleState: (principal, target) =>
      isIdePreviewTarget(target)
        ? { appRunning: ide.resolve(principal, target) !== null }
        : (next.idleState?.(principal, target) ?? { appRunning: false }),
    onLeaseRevoked: (principal, target, remaining) => {
      if (!isIdePreviewTarget(target)) next.onLeaseRevoked?.(principal, target, remaining);
    },
  };
}
