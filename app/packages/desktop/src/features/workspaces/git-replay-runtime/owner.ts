import path from "node:path";
import type {
  ReplayRuntimeArtifact,
  ReplayRuntimeEntry,
  ReplaySelfNodeReadiness,
} from "@getpaseo/server/git-replay-runtime" with { "resolution-mode": "import" };

/** Internal packaging identities. These never come from an RPC or saved setting. */
export type DesktopReplayArtifact = ReplayRuntimeArtifact;

export type DesktopReplayEntry = ReplayRuntimeEntry;

/** Electron-only specialization of the actual host descriptor. */
export interface DesktopReplayRuntimeCandidate extends Omit<
  ReplaySelfNodeReadiness,
  "kind" | "runner" | "loader" | "qualification" | "fuseRunAsNode"
> {
  kind: "electron";
  runner: DesktopReplayArtifact;
  fuseRunAsNode: "enabled" | "disabled" | "unknown";
}

export interface DesktopReplayProbeReceipt {
  identity: string;
  execPath: string;
  nodeMode: boolean;
  /** Only true after the existing process owner confirms all owned work stopped. */
  stopped: boolean;
}

export interface DesktopReplayRuntimePorts {
  signal: AbortSignal;
  platform: NodeJS.Platform;
  /** Resolve fixed package paths and pinned bytes; do not select paths from clients. */
  capture(signal: AbortSignal): Promise<DesktopReplayRuntimeCandidate | null>;
  /** Supply the host public replayRuntimeIdentity; do not fork its serialization. */
  identity(candidate: DesktopReplayRuntimeCandidate): string;
  /** No-follow bounded artifact verification, including fresh fuse inspection. */
  verify(candidate: DesktopReplayRuntimeCandidate, signal: AbortSignal): Promise<boolean>;
  /** Exact logical ASAR entry bytes, not just the enclosing archive identity. */
  verifyArchiveEntry(entry: DesktopReplayEntry, signal: AbortSignal): Promise<boolean>;
  /**
   * Existing owned process adapter: fixed Node-mode executable/runner only, bounded
   * deadline/output, private synthetic profile, no provider/daemon/GUI entry.
   * Settle only after stop proof and private-profile cleanup, including on abort.
   */
  probe(
    candidate: DesktopReplayRuntimeCandidate,
    identity: string,
    signal: AbortSignal,
  ): Promise<DesktopReplayProbeReceipt>;
}

function unavailable(): never {
  throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
}

function artifact(value: DesktopReplayArtifact | undefined): boolean {
  return (
    !!value &&
    path.isAbsolute(value.path) &&
    !(value.path.includes("\0") || /[\r\n]/.test(value.path)) &&
    /^[a-f0-9]{64}$/.test(value.sha256)
  );
}

function admissible(candidate: DesktopReplayRuntimeCandidate, platform: NodeJS.Platform): boolean {
  if (
    candidate.kind !== "electron" ||
    candidate.fuseRunAsNode !== "enabled" ||
    !artifact(candidate.executable) ||
    !artifact(candidate.entry) ||
    !artifact(candidate.runner) ||
    (platform === "win32" && !candidate.jobHelper) ||
    (platform !== "win32" && candidate.jobHelper !== undefined) ||
    (candidate.jobHelper && !artifact(candidate.jobHelper)) ||
    "loader" in candidate ||
    "qualification" in candidate
  )
    return false;
  if (candidate.entry.archive) {
    if (!artifact(candidate.entry.archive)) return false;
    const relative = path.relative(candidate.entry.archive.path, candidate.entry.path);
    if (
      !relative ||
      relative === ".." ||
      relative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relative)
    )
      return false;
  }
  return true;
}

/**
 * Desktop lifecycle/composition owner. No imports of Electron, host internals or
 * launch side effects. Production adapters are deliberately supplied by their owners.
 * A probe is never reused across changed artifact identities.
 */
export class DesktopReplayRuntimeOwner {
  private readonly lifetime = new AbortController();
  private sealedIdentity?: string;
  private pending?: Promise<
    DesktopReplayRuntimeCandidate & {
      qualification: { nodeMode: true; identity: string };
    }
  >;
  private readonly abort = () => this.lifetime.abort();

  constructor(private readonly ports: DesktopReplayRuntimePorts) {
    ports.signal.addEventListener("abort", this.abort, { once: true });
    if (ports.signal.aborted) this.abort();
  }

  private live(): void {
    if (this.lifetime.signal.aborted) unavailable();
  }

  private async current() {
    this.live();
    const captured = await this.ports.capture(this.lifetime.signal);
    this.live();
    if (!captured) unavailable();
    const candidate = structuredClone(captured);
    if (!admissible(candidate, this.ports.platform)) unavailable();
    const identity = this.ports.identity(candidate);
    if (!/^[a-f0-9]{64}$/.test(identity)) unavailable();
    if (!(await this.ports.verify(structuredClone(candidate), this.lifetime.signal))) unavailable();
    this.live();
    if (
      candidate.entry.archive &&
      !(await this.ports.verifyArchiveEntry(structuredClone(candidate.entry), this.lifetime.signal))
    )
      unavailable();
    this.live();
    return { candidate, identity };
  }

  private async qualify() {
    try {
      const before = await this.current();
      if (this.sealedIdentity) {
        if (before.identity !== this.sealedIdentity) unavailable();
        return {
          ...before.candidate,
          qualification: { nodeMode: true as const, identity: before.identity },
        };
      }
      const receipt = await this.ports.probe(
        structuredClone(before.candidate),
        before.identity,
        this.lifetime.signal,
      );
      this.live();
      if (
        receipt.identity !== before.identity ||
        receipt.execPath !== before.candidate.executable.path ||
        receipt.nodeMode !== true ||
        receipt.stopped !== true
      )
        unavailable();
      const after = await this.current();
      this.live();
      if (after.identity !== before.identity) unavailable();
      this.sealedIdentity = before.identity;
      return {
        ...before.candidate,
        qualification: { nodeMode: true as const, identity: before.identity },
      };
    } catch {
      unavailable();
    }
  }

  async readiness() {
    this.live();
    if (!this.pending) {
      const pending = this.qualify().finally(() => {
        if (this.pending === pending) this.pending = undefined;
      });
      this.pending = pending;
    }
    // Never share a mutable descriptor. Reverify pins/fuse on every settled call.
    const value = await this.pending;
    this.live();
    return structuredClone(value);
  }

  async dispose(): Promise<void> {
    this.abort();
    this.ports.signal.removeEventListener("abort", this.abort);
    await this.pending?.catch(() => undefined);
    this.sealedIdentity = undefined;
  }
}
