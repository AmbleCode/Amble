import {
  CONNECTED_BUILD_LIMITS,
  ConnectedBuildResultSchema,
  type ConnectedBuildAction,
  type ConnectedBuildExclusions,
  type ConnectedBuildManifest,
  type ConnectedBuildPeer,
  type ConnectedBuildReceipt,
  type ConnectedBuildResult,
  type ConnectedBuildWatchEvent,
} from "@getpaseo/protocol/connected-build";

import {
  createConnectedAutoUpdate,
  connectedAutoCode,
  type SourceWatchHandle,
} from "./auto-update";

export interface ConnectedBuildComputer {
  serverId: string;
  label: string;
}
export type ConnectedBuildUnavailableReason = "offline" | "needs-update" | "needs-access";
export interface ConnectedBuildUnavailableComputer extends ConnectedBuildComputer {
  reason: ConnectedBuildUnavailableReason;
}
export interface ConnectedBuildDestination extends ConnectedBuildPeer {
  label: string;
  cwd: string;
}
export interface ConnectedBuildConnection {
  identity: string;
  liveSupported?: boolean;
  watch?(
    input: { workspaceId: string; snapshotId: string },
    listener: (event: ConnectedBuildWatchEvent["payload"]) => void,
  ): Promise<
    SourceWatchHandle & { source: ConnectedBuildPeer; target: ConnectedBuildPeer; digest: string }
  >;
  request(input: {
    workspaceId: string;
    action: ConnectedBuildAction;
  }): Promise<ConnectedBuildResult>;
}
export interface ConnectedBuildModelOptions {
  source: ConnectedBuildPeer;
  computers(): ConnectedBuildComputer[];
  /** Paired Macs that cannot build yet, with the reason; omitted by hosts without diagnostics. */
  unavailableComputers?(): ConnectedBuildUnavailableComputer[];
  /** Whether the project's own computer is a Mac and so builds natively without a sync. */
  sourceIsMac?(): boolean;
  destinations(serverId: string): Promise<ConnectedBuildDestination[]>;
  connection(serverId: string): ConnectedBuildConnection | null;
}
export type ConnectedBuildPhase =
  | "idle"
  | "source-review"
  | "loading"
  | "capturing"
  | "reviewing"
  | "transferring"
  | "applying"
  | "ready"
  | "conflict"
  | "failed"
  | "unknown"
  | "incomplete"
  | "cancelled";
export interface ConnectedBuildState {
  phase: ConnectedBuildPhase;
  liveStatus?: "off" | "starting" | "watching" | "paused";
  liveCode?: string | null;
  liveSupported?: boolean;
  computers: ConnectedBuildComputer[];
  unavailableComputers: ConnectedBuildUnavailableComputer[];
  sourceIsMac: boolean;
  computer: ConnectedBuildComputer | null;
  destinations: ConnectedBuildDestination[];
  destination: ConnectedBuildDestination | null;
  receipt: ConnectedBuildReceipt | null;
  files: number;
  transferredBytes: number;
  totalBytes: number;
  removed: number;
  code: string | null;
  conflicts: string[];
  autoStart: boolean;
  exclusions: ConnectedBuildExclusions | null;
  modePolicy: "posix" | "windows-wrappers" | null;
  pendingDigest: string | null;
}
interface Attempt {
  revision: number;
  source: ConnectedBuildConnection;
  target: ConnectedBuildConnection;
  destination: ConnectedBuildDestination;
  snapshotId: string | null;
  transferId: string | null;
  digest: string | null;
  manifest: ConnectedBuildManifest | null;
  committing: boolean;
  automatic?: boolean;
}
function samePeer(first: ConnectedBuildPeer, second: ConnectedBuildPeer): boolean {
  return (
    first.serverId === second.serverId &&
    first.workspaceId === second.workspaceId &&
    first.projectId === second.projectId
  );
}
function successful(result: ConnectedBuildResult): ConnectedBuildResult {
  const parsed = ConnectedBuildResultSchema.parse(result);
  if (parsed.kind === "failed") throw new Error(parsed.code);
  return parsed;
}
export function connectedBuildBusy(phase: ConnectedBuildPhase): boolean {
  return ["loading", "capturing", "reviewing", "transferring", "applying"].includes(phase);
}
export function createConnectedBuildModel(options: ConnectedBuildModelOptions) {
  let state: ConnectedBuildState = {
    phase: "idle",
    computers: options.computers(),
    unavailableComputers: options.unavailableComputers?.() ?? [],
    sourceIsMac: options.sourceIsMac?.() ?? false,
    computer: null,
    destinations: [],
    destination: null,
    receipt: null,
    files: 0,
    transferredBytes: 0,
    totalBytes: 0,
    removed: 0,
    code: null,
    conflicts: [],
    autoStart: false,
    exclusions: null,
    modePolicy: null,
    pendingDigest: null,
  };
  let revision = 0;
  let active = true;
  let closed = false;
  let attempt: Attempt | null = null;
  let reviewedSource: string | null = null;
  let liveReview: string | null = null;
  let liveIdentity: string | null = null;
  const listeners = new Set<() => void>();
  function publish(patch: Partial<ConnectedBuildState>) {
    if (closed) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }
  const autoUpdate = createConnectedAutoUpdate({
    async sync() {
      for (let retry = 0; retry < 3; retry++) {
        await runSync(false, true);
        if (state.phase === "ready") return true;
        if (state.phase !== "failed" || state.code !== "CONNECTED_BUILD_SOURCE_CHANGED")
          return false;
      }
      return false;
    },
    status(liveStatus, code) {
      publish({ liveStatus, liveCode: code ?? null });
    },
  });
  function assertCurrent(run: Attempt) {
    const source = options.connection(options.source.serverId);
    const target = options.connection(run.destination.serverId);
    const changed =
      !active ||
      closed ||
      run.revision !== revision ||
      !source ||
      !target ||
      source.identity !== run.source.identity ||
      target.identity !== run.target.identity;
    if (changed) throw new Error("CONNECTED_BUILD_TARGET_CHANGED");
  }
  async function sourceRequest(run: Attempt, action: ConnectedBuildAction) {
    assertCurrent(run);
    const result = successful(
      await run.source.request({ workspaceId: options.source.workspaceId, action }),
    );
    try {
      assertCurrent(run);
    } catch (error) {
      if (result.kind === "captured")
        await run.source
          .request({
            workspaceId: options.source.workspaceId,
            action: { kind: "release", snapshotId: result.snapshotId },
          })
          .catch(() => undefined);
      throw error;
    }
    return result;
  }
  async function targetRequest(run: Attempt, action: ConnectedBuildAction) {
    assertCurrent(run);
    const result = successful(
      await run.target.request({ workspaceId: run.destination.workspaceId, action }),
    );
    assertCurrent(run);
    return result;
  }
  async function retire(run: Attempt) {
    if (run.transferId && !run.committing)
      await run.target
        .request({
          workspaceId: run.destination.workspaceId,
          action: { kind: "cancel", transferId: run.transferId },
        })
        .catch(() => undefined);
    if (run.snapshotId)
      await run.source
        .request({
          workspaceId: options.source.workspaceId,
          action: { kind: "release", snapshotId: run.snapshotId },
        })
        .catch(() => undefined);
  }
  function acceptReceipt(run: Attempt, receipt: ConnectedBuildReceipt) {
    if (
      receipt.digest !== run.digest ||
      !samePeer(receipt.source, options.source) ||
      !samePeer(receipt.target, run.destination)
    )
      throw new Error("CONNECTED_BUILD_TAMPERED");
    publish({
      phase: "ready",
      receipt,
      autoStart: !run.automatic && !state.exclusions?.privatePaths,
      code: null,
      pendingDigest: null,
    });
  }
  async function verifyTarget(run: Attempt): Promise<ConnectedBuildReceipt> {
    if (!run.digest) throw new Error("CONNECTED_BUILD_INVALID");
    const verified = await targetRequest(run, {
      kind: "verify-target",
      source: options.source,
      digest: run.digest,
    });
    if (
      verified.kind !== "target-verified" ||
      verified.receipt.digest !== run.digest ||
      !samePeer(verified.receipt.source, options.source) ||
      !samePeer(verified.receipt.target, run.destination)
    )
      throw new Error("CONNECTED_BUILD_TAMPERED");
    return verified.receipt;
  }
  function report(run: Attempt, error: unknown) {
    if (closed || run.revision !== revision) return;
    const code =
      error instanceof Error && /^CONNECTED_BUILD_[A-Z_]+$/u.test(error.message)
        ? error.message
        : "CONNECTED_BUILD_UNAVAILABLE";
    publish({
      phase: run.committing ? "unknown" : "failed",
      code,
      autoStart: false,
      receipt: null,
    });
  }
  async function currentSourceDigest(run: Attempt): Promise<string> {
    const snapshot = await sourceRequest(run, {
      kind: "capture",
      target: {
        serverId: run.destination.serverId,
        projectId: run.destination.projectId,
        workspaceId: run.destination.workspaceId,
      },
    });
    if (
      snapshot.kind !== "captured" ||
      !samePeer(snapshot.manifest.source, options.source) ||
      !samePeer(snapshot.manifest.target, run.destination)
    )
      throw new Error("CONNECTED_BUILD_INVALID");
    await sourceRequest(run, { kind: "release", snapshotId: snapshot.snapshotId });
    if (snapshot.exclusions.blockedSourcePaths) throw new Error("CONNECTED_BUILD_PRIVATE_FILE");
    if (
      state.exclusions &&
      JSON.stringify(snapshot.exclusions) !== JSON.stringify(state.exclusions)
    )
      throw new Error("CONNECTED_BUILD_SOURCE_CHANGED");
    return snapshot.digest;
  }
  async function checkRun(run: Attempt) {
    const result = await targetRequest(run, { kind: "status", source: options.source });
    if (result.kind !== "status") throw new Error("CONNECTED_BUILD_INVALID");
    if (result.incomplete) {
      run.committing = false;
      if (!result.pendingTransferId || !result.pendingDigest)
        throw new Error("CONNECTED_BUILD_INVALID");
      run.transferId = result.pendingTransferId;
      publish({
        phase: "incomplete",
        code:
          result.pendingDigest === run.digest
            ? "CONNECTED_BUILD_INCOMPLETE"
            : "CONNECTED_BUILD_SOURCE_CHANGED",
        receipt: null,
        pendingDigest: result.pendingDigest,
      });
      return;
    }
    run.committing = false;
    if (result.receipt && result.receipt.digest === run.digest) {
      if ((await currentSourceDigest(run)) !== run.digest)
        throw new Error("CONNECTED_BUILD_SOURCE_CHANGED");
      acceptReceipt(run, await verifyTarget(run));
      await retire(run);
      return;
    }
    await retire(run);
    publish({ phase: "failed", code: "CONNECTED_BUILD_INCOMPLETE", receipt: null });
  }
  type Capture = Extract<ConnectedBuildResult, { kind: "captured" }>;
  type Review = Extract<ConnectedBuildResult, { kind: "reviewed" }>;
  async function captureForSync(
    run: Attempt,
    confirmedExclusions: boolean,
  ): Promise<Capture | null> {
    const capture = await sourceRequest(run, {
      kind: "capture",
      target: {
        serverId: run.destination.serverId,
        workspaceId: run.destination.workspaceId,
        projectId: run.destination.projectId,
      },
    });
    if (
      capture.kind !== "captured" ||
      !samePeer(capture.manifest.source, options.source) ||
      !samePeer(capture.manifest.target, run.destination)
    )
      throw new Error("CONNECTED_BUILD_INVALID");
    run.snapshotId = capture.snapshotId;
    run.digest = capture.digest;
    run.manifest = capture.manifest;
    if (run.automatic && liveReview !== JSON.stringify([capture.exclusions, capture.modePolicy]))
      throw new Error(
        capture.exclusions.blockedSourcePaths
          ? "CONNECTED_BUILD_PRIVATE_FILE"
          : "CONNECTED_BUILD_SOURCE_CHANGED",
      );
    publish({
      files: capture.manifest.files.length,
      totalBytes: capture.manifest.totalBytes,
      exclusions: capture.exclusions,
      modePolicy: capture.modePolicy,
    });
    if (capture.exclusions.blockedSourcePaths) {
      publish({ phase: "failed", code: "CONNECTED_BUILD_PRIVATE_FILE" });
      await retire(run);
      return null;
    }
    const exclusionReview = JSON.stringify([
      capture.digest,
      capture.exclusions,
      capture.modePolicy,
    ]);
    const hasExclusions = capture.exclusions.localPaths + capture.exclusions.privatePaths > 0;
    if (
      !run.automatic &&
      hasExclusions &&
      (!confirmedExclusions || reviewedSource !== exclusionReview)
    ) {
      reviewedSource = exclusionReview;
      publish({ phase: "source-review", totalBytes: capture.manifest.totalBytes });
      await retire(run);
      return null;
    }
    return capture;
  }
  async function reviewForSync(run: Attempt, capture: Capture): Promise<Review | null> {
    publish({ phase: "reviewing", files: capture.manifest.files.length });
    const review = await run.target.request({
      workspaceId: run.destination.workspaceId,
      action: { kind: "review", manifest: capture.manifest, digest: capture.digest },
    });
    assertCurrent(run);
    if (review.kind === "failed" && review.code === "CONNECTED_BUILD_INCOMPLETE") {
      await checkRun(run);
      return null;
    }
    successful(review);
    if (review.kind !== "reviewed") throw new Error("CONNECTED_BUILD_INVALID");
    if (review.conflicts.length) {
      publish({
        phase: "conflict",
        conflicts: review.conflicts,
        code: "CONNECTED_BUILD_CONFLICT",
      });
      await retire(run);
      return null;
    }
    return review;
  }
  async function transferForSync(run: Attempt, capture: Capture, review: Review): Promise<void> {
    run.transferId = review.transferId;
    const files = new Map(capture.manifest.files.map((file) => [file.path, file]));
    if (
      new Set(review.needed).size !== review.needed.length ||
      review.needed.some((name) => !files.has(name))
    )
      throw new Error("CONNECTED_BUILD_INVALID");
    let totalBytes = 0;
    for (const name of review.needed) totalBytes += files.get(name)!.bytes;
    publish({ phase: "transferring", totalBytes, removed: review.removed.length });
    for (const name of review.needed) {
      const file = files.get(name)!;
      let offset = 0;
      do {
        const read = await sourceRequest(run, {
          kind: "read",
          snapshotId: capture.snapshotId,
          path: name,
          offset,
        });
        if (
          read.kind !== "bytes" ||
          read.snapshotId !== capture.snapshotId ||
          read.path !== name ||
          read.offset !== offset
        )
          throw new Error("CONNECTED_BUILD_INVALID");
        const byteLength = atob(read.contentBase64).length;
        if (
          byteLength > CONNECTED_BUILD_LIMITS.chunkBytes ||
          (!byteLength && file.bytes !== 0) ||
          offset + byteLength > file.bytes ||
          read.done !== (offset + byteLength === file.bytes)
        )
          throw new Error("CONNECTED_BUILD_INVALID");
        const accepted = await targetRequest(run, {
          kind: "chunk",
          transferId: review.transferId,
          path: name,
          offset,
          contentBase64: read.contentBase64,
        });
        if (
          accepted.kind !== "accepted" ||
          accepted.transferId !== review.transferId ||
          accepted.path !== name ||
          accepted.offset !== offset + byteLength
        )
          throw new Error("CONNECTED_BUILD_INVALID");
        offset += byteLength;
        publish({ transferredBytes: state.transferredBytes + byteLength });
      } while (offset < file.bytes);
    }
  }
  async function commitForSync(run: Attempt, capture: Capture, review: Review): Promise<void> {
    const verified = await sourceRequest(run, {
      kind: "verify",
      snapshotId: capture.snapshotId,
    });
    if (verified.kind !== "verified" || verified.digest !== capture.digest)
      throw new Error("CONNECTED_BUILD_SOURCE_CHANGED");
    publish({ phase: "applying" });
    run.committing = true;
    const committed = await targetRequest(run, {
      kind: "commit",
      transferId: review.transferId,
      confirm: true,
      ...(run.automatic ? { includeLiveSync: true as const } : {}),
    });
    if (committed.kind !== "committed") throw new Error("CONNECTED_BUILD_INVALID");
    if (run.automatic) run.committing = false;
    const sourceStillCurrent = await sourceRequest(run, {
      kind: "verify",
      snapshotId: capture.snapshotId,
    });
    if (sourceStillCurrent.kind !== "verified" || sourceStillCurrent.digest !== run.digest)
      throw new Error("CONNECTED_BUILD_SOURCE_CHANGED");
    acceptReceipt(run, await verifyTarget(run));
    run.committing = false;
    await retire(run);
  }
  async function runSync(confirmedExclusions = false, automatic = false) {
    if (!automatic) await autoUpdate.stop();
    if (
      connectedBuildBusy(state.phase) ||
      state.phase === "unknown" ||
      state.phase === "incomplete" ||
      !state.destination ||
      !active ||
      closed
    )
      return;
    const source = options.connection(options.source.serverId);
    const target = options.connection(state.destination.serverId);
    if (!source || !target) {
      publish({ phase: "failed", code: "CONNECTED_BUILD_UNAVAILABLE" });
      return;
    }
    const run: Attempt = {
      revision: ++revision,
      source,
      target,
      destination: state.destination,
      snapshotId: null,
      transferId: null,
      digest: null,
      manifest: null,
      committing: false,
      automatic,
    };
    const previousReceipt = state.receipt;
    attempt = run;
    publish({
      phase: "capturing",
      receipt: null,
      code: null,
      conflicts: [],
      transferredBytes: 0,
      files: 0,
      removed: 0,
      autoStart: false,
    });
    try {
      const capture = await captureForSync(run, confirmedExclusions);
      if (!capture) return;
      if (automatic && previousReceipt?.digest === capture.digest) {
        await sourceRequest(run, { kind: "verify", snapshotId: capture.snapshotId });
        acceptReceipt(run, await verifyTarget(run));
        await retire(run);
        return;
      }
      const review = await reviewForSync(run, capture);
      if (!review) return;
      await transferForSync(run, capture, review);
      await commitForSync(run, capture, review);
    } catch (error) {
      report(run, error);
      if (!run.committing) await retire(run);
    }
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh() {
      const source = options.connection(options.source.serverId);
      const target = state.destination ? options.connection(state.destination.serverId) : null;
      publish({
        computers: options.computers(),
        unavailableComputers: options.unavailableComputers?.() ?? [],
        sourceIsMac: options.sourceIsMac?.() ?? false,
        liveSupported: source?.liveSupported === true && target?.liveSupported === true,
      });
      if (liveIdentity && liveIdentity !== JSON.stringify([source?.identity, target?.identity])) {
        void autoUpdate.stop(true, "CONNECTED_BUILD_TARGET_CHANGED");
        if (connectedBuildBusy(state.phase)) void this.cancel();
        liveIdentity = null;
      }
      if (attempt && state.phase === "ready") {
        try {
          assertCurrent(attempt);
        } catch (error) {
          attempt.committing = false;
          report(attempt, error);
        }
      }
    },
    async selectComputer(serverId: string) {
      if (connectedBuildBusy(state.phase)) return;
      void autoUpdate.stop();
      const selected = options.computers().find((entry) => entry.serverId === serverId);
      if (!selected) return;
      const sequence = ++revision;
      publish({
        computer: selected,
        destinations: [],
        destination: null,
        phase: "loading",
        receipt: null,
        code: null,
        autoStart: false,
      });
      try {
        const destinations = await options.destinations(serverId);
        if (sequence !== revision || !active || closed) return;
        publish({ destinations, phase: "idle" });
      } catch {
        if (sequence === revision)
          publish({ phase: "failed", code: "CONNECTED_BUILD_UNAVAILABLE" });
      }
    },
    selectDestination(workspaceId: string) {
      if (connectedBuildBusy(state.phase)) return;
      const destination = state.destinations.find((entry) => entry.workspaceId === workspaceId);
      if (!destination) return;
      void autoUpdate.stop();
      liveIdentity = null;
      revision++;
      attempt = null;
      publish({
        destination,
        liveSupported:
          options.connection(options.source.serverId)?.liveSupported === true &&
          options.connection(destination.serverId)?.liveSupported === true,
        phase: "idle",
        receipt: null,
        code: null,
        conflicts: [],
        autoStart: false,
      });
    },
    sync: runSync,
    async check() {
      const run = attempt;
      if (!run || connectedBuildBusy(state.phase)) return;
      try {
        await checkRun(run);
      } catch (error) {
        run.committing = false;
        report(run, error);
        await retire(run);
      }
    },
    async recover() {
      const run = attempt;
      if (!run || !state.pendingDigest || state.phase !== "incomplete") return;
      const pendingDigest = state.pendingDigest;
      publish({ phase: "applying", code: null });
      try {
        run.committing = true;
        const result = await targetRequest(run, {
          kind: "recover",
          source: options.source,
          confirm: true,
        });
        if (
          result.kind !== "committed" ||
          result.receipt.digest !== pendingDigest ||
          !samePeer(result.receipt.source, options.source) ||
          !samePeer(result.receipt.target, run.destination)
        )
          throw new Error("CONNECTED_BUILD_INVALID");
        run.committing = false;
        publish({ pendingDigest: null });
        const afterDigest = await currentSourceDigest(run);
        if (afterDigest !== pendingDigest) {
          publish({
            phase: "failed",
            code: "CONNECTED_BUILD_SOURCE_CHANGED",
            receipt: null,
            pendingDigest: null,
            autoStart: false,
          });
          await retire(run);
          return;
        }
        run.digest = afterDigest;
        acceptReceipt(run, await verifyTarget(run));
        await retire(run);
      } catch (error) {
        report(run, error);
        if (!run.committing) await retire(run);
      }
    },
    async cancel() {
      const run = attempt;
      revision++;
      publish({ phase: "cancelled", receipt: null, autoStart: false });
      const stopped = autoUpdate.stop();
      if (run?.transferId)
        await run.target
          .request({
            workspaceId: run.destination.workspaceId,
            action: { kind: "cancel", transferId: run.transferId },
          })
          .catch(() => undefined);
      if (run?.snapshotId)
        await run.source
          .request({
            workspaceId: options.source.workspaceId,
            action: { kind: "release", snapshotId: run.snapshotId },
          })
          .catch(() => undefined);
      await stopped;
    },
    async preparePublish(): Promise<boolean> {
      await autoUpdate.stop(true);
      await autoUpdate.settle();
      const run = attempt;
      if (!run || state.phase !== "ready") return false;
      try {
        if ((await currentSourceDigest(run)) !== run.digest)
          throw new Error("CONNECTED_BUILD_SOURCE_CHANGED");
        await verifyTarget(run);
        return true;
      } catch (error) {
        run.committing = false;
        report(run, error);
        return false;
      }
    },
    async startAutomaticUpdates() {
      const run = attempt;
      if (!run || state.phase !== "ready" || !state.receipt || !active) return;
      if (!run.source.liveSupported || !run.target.liveSupported || !run.source.watch) {
        publish({ liveStatus: "paused", liveCode: "CONNECTED_BUILD_UNAVAILABLE" });
        return;
      }
      try {
        if ((await currentSourceDigest(run)) !== run.digest)
          throw new Error("CONNECTED_BUILD_SOURCE_CHANGED");
        await verifyTarget(run);
        const capture = await sourceRequest(run, {
          kind: "capture",
          target: {
            serverId: run.destination.serverId,
            workspaceId: run.destination.workspaceId,
            projectId: run.destination.projectId,
          },
        });
        if (capture.kind !== "captured") throw new Error("CONNECTED_BUILD_INVALID");
        try {
          if (capture.exclusions.blockedSourcePaths)
            throw new Error("CONNECTED_BUILD_PRIVATE_FILE");
          if (
            capture.digest !== run.digest ||
            JSON.stringify([capture.exclusions, capture.modePolicy]) !==
              JSON.stringify([state.exclusions, state.modePolicy])
          )
            throw new Error("CONNECTED_BUILD_SOURCE_CHANGED");
          liveReview = JSON.stringify([capture.exclusions, capture.modePolicy]);
          liveIdentity = JSON.stringify([run.source.identity, run.target.identity]);
          await autoUpdate.start(async (listener) => {
            const handle = await run.source.watch!(
              { workspaceId: options.source.workspaceId, snapshotId: capture.snapshotId },
              listener,
            );
            if (
              handle.digest !== capture.digest ||
              !samePeer(handle.source, options.source) ||
              !samePeer(handle.target, run.destination)
            ) {
              await handle.close();
              throw new Error("CONNECTED_BUILD_TAMPERED");
            }
            return handle;
          });
          if (
            !active ||
            closed ||
            options.connection(options.source.serverId)?.identity !== run.source.identity ||
            options.connection(run.destination.serverId)?.identity !== run.target.identity
          )
            throw new Error("CONNECTED_BUILD_TARGET_CHANGED");
        } finally {
          await run.source.request({
            workspaceId: options.source.workspaceId,
            action: { kind: "release", snapshotId: capture.snapshotId },
          });
        }
      } catch (error) {
        report(run, error);
        await autoUpdate.stop(true, connectedAutoCode(error));
      }
    },
    async stopAutomaticUpdates() {
      if (attempt?.automatic && connectedBuildBusy(state.phase)) await this.cancel();
      else await autoUpdate.stop();
    },
    consumeAutoStart() {
      publish({ autoStart: false });
    },
    setActive(value: boolean) {
      active = value;
      if (!value) void autoUpdate.stop(true);
      if (!value && connectedBuildBusy(state.phase)) void this.cancel();
    },
    close() {
      void autoUpdate.close();
      closed = true;
      active = false;
      revision++;
      listeners.clear();
      if (attempt) void retire(attempt);
    },
  };
}
export type ConnectedBuildModel = ReturnType<typeof createConnectedBuildModel>;
