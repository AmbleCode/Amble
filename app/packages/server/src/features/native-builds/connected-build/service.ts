import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  CONNECTED_BUILD_LIMITS,
  ConnectedBuildActionSchema,
  type ConnectedBuildAction,
  type ConnectedBuildExclusions,
  type ConnectedBuildManifest,
  type ConnectedBuildPeer,
  type ConnectedBuildResult,
  type ConnectedBuildReceipt,
} from "@getpaseo/protocol/connected-build";
import { applyFile, fileState, inventory, readSource, workspaceIdentity } from "./filesystem.js";
import {
  ConnectedBuildError,
  checkContent,
  checkedManifest,
  fail,
  hash,
  manifestDigest,
  portablePath,
} from "./policy.js";
import { ConnectedBuildStorage } from "./storage.js";
import { createConnectedSourceWatch, type ConnectedSourceWatch } from "./source-watch.js";
import type {
  AdmittedWorkspace,
  ConnectedBuildAuthority,
  ConnectedBuildOptions,
  FileState,
  OwnershipRecord,
  PendingCommit,
} from "./types.js";

interface Snapshot {
  id: string;
  principalId: string;
  context: AdmittedWorkspace;
  manifest: ConnectedBuildManifest;
  digest: string;
  states: FileState[];
  exclusions: ConnectedBuildExclusions;
  expires: number;
}
interface Transfer {
  id: string;
  principalId: string;
  context: AdmittedWorkspace;
  manifest: ConnectedBuildManifest;
  digest: string;
  before: FileState[];
  needed: string[];
  complete: Set<string>;
  expires: number;
  controller: AbortController;
  receiving: { path: string; offset: number; bytes: Buffer } | null;
}
function samePeer(first: ConnectedBuildPeer, second: ConnectedBuildPeer): boolean {
  return (
    first.serverId === second.serverId &&
    first.projectId === second.projectId &&
    first.workspaceId === second.workspaceId
  );
}
function sameState(first: FileState, second: FileState): boolean {
  return (
    first.path === second.path &&
    first.sha256 === second.sha256 &&
    first.mode === second.mode &&
    first.revision === second.revision
  );
}

type ManifestFile = ConnectedBuildManifest["files"][number];
function matchesFile(current: FileState, file: ManifestFile | undefined): boolean {
  return !!file && current.sha256 === file.sha256 && current.mode === file.mode;
}
function classifyChange(
  current: FileState,
  old: ManifestFile | undefined,
  next: ManifestFile | undefined,
) {
  const matchesNext = matchesFile(current, next);
  const matchesOld = matchesFile(current, old);
  if (current.sha256 !== null && !matchesNext && !matchesOld) return "conflict";
  if (old && current.sha256 === null && next) return "conflict";
  if (next && !matchesNext) return "needed";
  if (!next && current.sha256 !== null) return "removed";
  return "unchanged";
}
export class ConnectedBuildService {
  private readonly storage: ConnectedBuildStorage;
  private readonly ready: Promise<void>;
  private readonly snapshots = new Map<string, Snapshot>();
  private readonly transfers = new Map<string, Transfer>();
  private readonly locks = new Set<string>();
  private readonly operations = new Set<Promise<unknown>>();
  private readonly closed = new AbortController();
  private pendingSnapshots = 0;
  private pendingTransfers = 0;
  private readonly watches = new Map<string, Promise<ConnectedSourceWatch>>();
  private readonly capturePins = new Map<string, Set<string>>();
  private sequence = 0;
  private readonly recoveryCancels = new Map<string, { transferId: string; sequence: number }>();
  private readonly recoveries = new Map<
    string,
    { transferId: string; principalId: string; identity: string; controller: AbortController }
  >();
  constructor(private readonly options: ConnectedBuildOptions) {
    this.storage = new ConnectedBuildStorage(options.directory, options.storageBytes);
    this.ready = this.storage.initialize();
    // The first request receives storage failures; construction never leaks an unhandled rejection.
    void this.ready.catch(() => undefined);
  }
  private now(): number {
    return this.options.now?.() ?? Date.now();
  }
  private liveHashes(): Set<string> {
    const hashes = new Set<string>();
    for (const pins of this.capturePins.values()) for (const digest of pins) hashes.add(digest);
    for (const snapshot of this.snapshots.values())
      for (const file of snapshot.manifest.files) hashes.add(file.sha256);
    for (const transfer of this.transfers.values())
      for (const file of transfer.manifest.files) hashes.add(file.sha256);
    return hashes;
  }
  private async admit(
    workspaceId: string,
    authority: ConnectedBuildAuthority,
  ): Promise<AdmittedWorkspace> {
    if (
      this.closed.signal.aborted ||
      authority.signal.aborted ||
      !authority.current() ||
      !(await authority.authorize())
    )
      fail("CONNECTED_BUILD_DENIED");
    const workspace = await this.options.resolveWorkspace(workspaceId);
    if (!workspace || workspace.workspaceId !== workspaceId) fail("CONNECTED_BUILD_DENIED");
    const identity = await workspaceIdentity(workspace);
    const storageWithinProject = path.relative(workspace.root, this.options.directory);
    if (
      !storageWithinProject ||
      (!path.isAbsolute(storageWithinProject) &&
        storageWithinProject !== ".." &&
        !storageWithinProject.startsWith(`..${path.sep}`))
    )
      fail("CONNECTED_BUILD_DENIED");
    const authorize = async () => {
      if (
        this.closed.signal.aborted ||
        authority.signal.aborted ||
        !authority.current() ||
        !(await authority.authorize())
      )
        fail("CONNECTED_BUILD_DENIED");
      const current = await this.options.resolveWorkspace(workspaceId);
      if (!current || (await workspaceIdentity(current)) !== identity)
        fail("CONNECTED_BUILD_TARGET_CHANGED");
      if (authority.signal.aborted || !authority.current() || this.closed.signal.aborted)
        fail("CONNECTED_BUILD_DENIED");
    };
    await authorize();
    return {
      workspace,
      identity,
      authorize,
      authority,
      peer: { serverId: this.options.serverId, projectId: workspace.projectId, workspaceId },
    };
  }
  reserveRequestSequence(): number {
    return ++this.sequence;
  }
  /** Read-only and reentrant while the caller holds the native source reservation. */
  async verifyTargetReceipt(
    input: { workspaceId: string; receipt: ConnectedBuildReceipt },
    authority: ConnectedBuildAuthority,
  ): Promise<ConnectedBuildReceipt> {
    const context = await this.admit(input.workspaceId, authority);
    this.targetOnly();
    await this.ready;
    const record = await this.storage.read(this.key(context), context.identity);
    const receipt = record.receipt;
    if (
      record.pending ||
      !receipt ||
      !samePeer(receipt.source, input.receipt.source) ||
      !samePeer(receipt.target, input.receipt.target) ||
      receipt.transferId !== input.receipt.transferId ||
      receipt.digest !== input.receipt.digest ||
      receipt.acknowledgedAt !== input.receipt.acknowledgedAt ||
      receipt.files !== input.receipt.files ||
      receipt.totalBytes !== input.receipt.totalBytes
    )
      fail("CONNECTED_BUILD_SOURCE_CHANGED");
    this.checkSource(record, input.receipt.source);
    await this.verifyTarget(context, record);
    await context.authorize();
    return receipt;
  }
  async watchSource(
    input: { workspaceId: string; snapshotId: string },
    authority: ConnectedBuildAuthority,
    emit: Parameters<typeof createConnectedSourceWatch>[0]["emit"],
  ) {
    if (!this.options.fileObserver) fail("CONNECTED_BUILD_UNAVAILABLE");
    if (this.watches.size >= CONNECTED_BUILD_LIMITS.transfers) fail("CONNECTED_BUILD_LIMIT");
    const id = randomUUID();
    const contextPromise = this.admit(input.workspaceId, authority);
    const start = contextPromise.then(async (context) => {
      const snapshot = this.snapshots.get(input.snapshotId);
      if (!snapshot) fail("CONNECTED_BUILD_EXPIRED");
      await this.checkSnapshot(snapshot, context);
      if (snapshot.exclusions.blockedSourcePaths) fail("CONNECTED_BUILD_PRIVATE_FILE");
      const scan = await inventory(context);
      const watch = await createConnectedSourceWatch({
        root: context.workspace.root,
        ignoredRoots: scan.ignoredRoots,
        observer: this.options.fileObserver!,
        signal: AbortSignal.any([authority.signal, this.closed.signal]),
        authorize: context.authorize,
        subscribeScopeChanges: this.options.subscribeScopeChanges,
        emit,
      });
      try {
        await this.verifySnapshot(snapshot);
        await context.authorize();
      } catch (error) {
        await watch.close();
        throw error;
      }
      return watch;
    });
    this.watches.set(id, start);
    try {
      const watch = await start;
      const snapshot = this.snapshots.get(input.snapshotId);
      if (!snapshot) {
        await watch.close();
        fail("CONNECTED_BUILD_EXPIRED");
      }
      return {
        source: snapshot.manifest.source,
        target: snapshot.manifest.target,
        digest: snapshot.digest,
        sequence: 0,
        acknowledge: watch.acknowledge,
        close: async () => {
          try {
            await watch.close();
          } finally {
            this.watches.delete(id);
          }
        },
      };
    } catch (error) {
      this.watches.delete(id);
      throw error;
    }
  }
  request(
    input: { workspaceId: string; action: ConnectedBuildAction },
    authority: ConnectedBuildAuthority,
    sequence = this.reserveRequestSequence(),
  ): Promise<ConnectedBuildResult> {
    const operation = this.execute(input, authority, sequence)
      .catch((error: unknown): ConnectedBuildResult => {
        if (error instanceof ConnectedBuildError)
          return {
            kind: "failed",
            code: error.code,
            ...(error.conflicts ? { conflicts: error.conflicts } : {}),
          };
        return { kind: "failed", code: "CONNECTED_BUILD_STORAGE_FAILED" };
      })
      .then(async (result) => {
        await this.ready;
        await this.storage.collect(this.liveHashes());
        return result;
      })
      .catch(
        (): ConnectedBuildResult => ({
          kind: "failed",
          code: "CONNECTED_BUILD_STORAGE_FAILED",
        }),
      );
    this.operations.add(operation);
    void operation.finally(() => this.operations.delete(operation));
    return operation;
  }
  private async execute(
    input: { workspaceId: string; action: ConnectedBuildAction },
    authority: ConnectedBuildAuthority,
    sequence: number,
  ): Promise<ConnectedBuildResult> {
    const context = await this.admit(input.workspaceId, authority);
    const parsed = ConnectedBuildActionSchema.safeParse(input.action);
    if (!parsed.success) fail("CONNECTED_BUILD_INVALID");
    await this.ready;
    const action = parsed.data;
    if (
      action.kind === "watch-start" ||
      action.kind === "watch-ack" ||
      action.kind === "watch-stop"
    )
      fail("CONNECTED_BUILD_UNAVAILABLE");
    this.expire();
    // Serialize every request for a workspace, including competing transfer IDs and actors.
    if (action.kind === "cancel" || action.kind === "release") {
      const result = await this.dispatch(context, action, sequence);
      await context.authorize();
      return result;
    }
    if (this.locks.has(input.workspaceId)) fail("CONNECTED_BUILD_BUSY");
    this.locks.add(input.workspaceId);
    try {
      const result = await this.dispatch(context, action, sequence);
      await context.authorize();
      return result;
    } finally {
      this.locks.delete(input.workspaceId);
    }
  }
  private expire(): void {
    for (const [key, snapshot] of this.snapshots)
      if (snapshot.expires <= this.now()) this.snapshots.delete(key);
    for (const [key, transfer] of this.transfers) {
      if (transfer.expires > this.now() && !transfer.context.authority.signal.aborted) continue;
      transfer.controller.abort();
      transfer.receiving = null;
      this.transfers.delete(key);
    }
  }
  private targetOnly(): void {
    if ((this.options.platform ?? process.platform) !== "darwin")
      fail("CONNECTED_BUILD_UNAVAILABLE");
  }
  private async dispatch(
    context: AdmittedWorkspace,
    action: ConnectedBuildAction,
    sequence: number,
  ): Promise<ConnectedBuildResult> {
    if (
      action.kind === "watch-start" ||
      action.kind === "watch-ack" ||
      action.kind === "watch-stop"
    )
      fail("CONNECTED_BUILD_UNAVAILABLE");
    if (action.kind === "capture") return this.capture(context, action.target);
    if (action.kind === "read" || action.kind === "verify" || action.kind === "release")
      return this.snapshotAction(context, action);
    this.targetOnly();
    if (action.kind === "review") return this.review(context, action.manifest, action.digest);
    if (action.kind === "verify-target") {
      const record = await this.storage.read(this.key(context), context.identity);
      this.checkSource(record, action.source);
      if (!record.receipt || record.pending || record.receipt.digest !== action.digest)
        fail("CONNECTED_BUILD_SOURCE_CHANGED");
      await this.verifyTarget(context, record);
      return { kind: "target-verified", receipt: record.receipt };
    }
    if (action.kind === "status" || action.kind === "recover")
      return this.recoveryAction(context, action, sequence);
    if (
      action.kind === "cancel" &&
      (await this.cancelPending(context, action.transferId, sequence))
    )
      return { kind: "cancelled" };
    const transfer = this.transfers.get(action.transferId);
    if (!transfer) fail("CONNECTED_BUILD_EXPIRED");
    await this.checkTransfer(transfer, context);
    if (action.kind === "cancel") {
      transfer.controller.abort();
      transfer.receiving = null;
      this.transfers.delete(transfer.id);
      return { kind: "cancelled" };
    }
    if (action.kind === "chunk") return this.receive(transfer, action);
    return this.commitTransfer(context, transfer, action.includeLiveSync === true);
  }
  private async commitTransfer(
    context: AdmittedWorkspace,
    transfer: Transfer,
    live = false,
  ): Promise<ConnectedBuildResult> {
    if (transfer.needed.some((name) => !transfer.complete.has(name)))
      fail("CONNECTED_BUILD_INCOMPLETE");
    const signal = AbortSignal.any([context.authority.signal, transfer.controller.signal]);
    const release =
      live && this.options.acquireMutation
        ? await this.options.acquireMutation(context.workspace.workspaceId, signal, {
            waitForIdleMs: 90000,
          })
        : undefined;
    try {
      const key = this.key(context);
      const record = await this.storage.read(key, context.identity);
      if (record.pending) fail("CONNECTED_BUILD_INCOMPLETE");
      this.checkSource(record, transfer.manifest.source);
      for (const before of transfer.before) {
        const current = await fileState(context, before.path);
        if (!sameState(current, before))
          throw new ConnectedBuildError("CONNECTED_BUILD_CONFLICT", [before.path]);
      }
      await this.checkTransfer(transfer, context);
      const pending: PendingCommit = {
        transferId: transfer.id,
        principalId: transfer.principalId,
        identity: context.identity,
        manifest: transfer.manifest,
        digest: transfer.digest,
        before: transfer.before,
      };
      record.pending = pending;
      // Cancellation may retire the transfer while the durable journal is being flushed.
      const pinId = `commit:${transfer.id}`;
      this.capturePins.set(pinId, new Set(transfer.manifest.files.map((file) => file.sha256)));
      try {
        await this.storage.write(key, record);
        const combined = {
          ...context,
          authority: {
            ...context.authority,
            signal: AbortSignal.any([context.authority.signal, transfer.controller.signal]),
          },
          authorize: async () => {
            await context.authorize();
            await this.checkTransfer(transfer, context);
          },
        };
        const result = await this.materialize(combined, key, record, release);
        this.transfers.delete(transfer.id);
        this.recoveryCancels.delete(key);
        return result;
      } finally {
        this.capturePins.delete(pinId);
      }
    } finally {
      release?.();
    }
  }
  private async snapshotAction(
    context: AdmittedWorkspace,
    action: Extract<ConnectedBuildAction, { kind: "read" | "verify" | "release" }>,
  ): Promise<ConnectedBuildResult> {
    const snapshot = this.snapshots.get(action.snapshotId);
    if (!snapshot) fail("CONNECTED_BUILD_EXPIRED");
    await this.checkSnapshot(snapshot, context);
    if (action.kind === "release") {
      this.snapshots.delete(snapshot.id);
      return { kind: "cancelled" };
    }
    if (action.kind === "verify") {
      await this.verifySnapshot(snapshot);
      return { kind: "verified", snapshotId: snapshot.id, digest: snapshot.digest };
    }
    portablePath(action.path);
    const file = snapshot.manifest.files.find((entry) => entry.path === action.path);
    if (!file || action.offset > file.bytes) fail("CONNECTED_BUILD_INVALID");
    const chunk = await this.storage.chunk(file.sha256, action.offset, file.bytes);
    await this.checkSnapshot(snapshot, context);
    return {
      kind: "bytes",
      snapshotId: snapshot.id,
      path: file.path,
      offset: action.offset,
      contentBase64: chunk.toString("base64"),
      done: action.offset + chunk.length === file.bytes,
    };
  }
  private async recoveryAction(
    context: AdmittedWorkspace,
    action: Extract<ConnectedBuildAction, { kind: "status" | "recover" }>,
    sequence: number,
  ): Promise<ConnectedBuildResult> {
    const key = this.key(context);
    const record = await this.storage.read(key, context.identity);
    this.checkSource(record, action.source);
    if (action.kind === "status") {
      if (record.receipt && !record.pending) await this.verifyTarget(context, record);
      return {
        kind: "status",
        receipt: record.receipt,
        incomplete: record.pending !== null,
        pendingDigest: record.pending?.digest ?? null,
        pendingTransferId: record.pending?.transferId ?? null,
      };
    }
    if (!record.pending) {
      if (record.receipt) return { kind: "committed", receipt: record.receipt };
      fail("CONNECTED_BUILD_INCOMPLETE");
    }
    if (record.pending.principalId !== context.authority.principalId)
      fail("CONNECTED_BUILD_DENIED");
    const pending = record.pending;
    const cancelled = this.recoveryCancels.get(key);
    if (cancelled?.transferId === pending.transferId && cancelled.sequence > sequence)
      fail("CONNECTED_BUILD_CANCELLED");
    if (this.recoveries.size >= CONNECTED_BUILD_LIMITS.transfers) fail("CONNECTED_BUILD_LIMIT");
    const recovery = {
      transferId: pending.transferId,
      principalId: context.authority.principalId,
      identity: context.identity,
      controller: new AbortController(),
    };
    this.recoveries.set(key, recovery);
    const combined = {
      ...context,
      authority: {
        ...context.authority,
        signal: AbortSignal.any([
          context.authority.signal,
          recovery.controller.signal,
          this.closed.signal,
        ]),
      },
      authorize: async () => {
        if (recovery.controller.signal.aborted) fail("CONNECTED_BUILD_CANCELLED");
        await context.authorize();
        if (recovery.controller.signal.aborted) fail("CONNECTED_BUILD_CANCELLED");
      },
    };
    try {
      const result = await this.materialize(combined, key, record);
      this.transfers.delete(pending.transferId);
      this.recoveryCancels.delete(key);
      return result;
    } finally {
      if (this.recoveries.get(key) === recovery) this.recoveries.delete(key);
    }
  }
  private async cancelPending(
    context: AdmittedWorkspace,
    transferId: string,
    sequence: number,
  ): Promise<boolean> {
    const key = this.key(context);
    const record = await this.storage.read(key, context.identity);
    const pending = record.pending;
    if (pending?.transferId === transferId) {
      if (pending.principalId !== context.authority.principalId) fail("CONNECTED_BUILD_DENIED");
      if (!this.recoveryCancels.has(key) && this.recoveryCancels.size >= 128)
        fail("CONNECTED_BUILD_LIMIT");
      const previousCancel = this.recoveryCancels.get(key);
      if (!previousCancel || previousCancel.sequence < sequence)
        this.recoveryCancels.set(key, { transferId: pending.transferId, sequence });
      const recovery = this.recoveries.get(key);
      if (recovery?.transferId === pending.transferId) {
        if (
          recovery.principalId !== context.authority.principalId ||
          recovery.identity !== context.identity
        )
          fail("CONNECTED_BUILD_DENIED");
        recovery.controller.abort();
      }
      const pendingTransfer = this.transfers.get(pending.transferId);
      pendingTransfer?.controller.abort();
      if (pendingTransfer) pendingTransfer.receiving = null;
      this.transfers.delete(pending.transferId);
      return true;
    }
    return false;
  }
  private async capture(
    context: AdmittedWorkspace,
    target: ConnectedBuildPeer,
  ): Promise<ConnectedBuildResult> {
    if (this.snapshots.size + this.pendingSnapshots >= CONNECTED_BUILD_LIMITS.transfers)
      fail("CONNECTED_BUILD_LIMIT");
    this.pendingSnapshots++;
    const pins = new Set<string>();
    const pinId = randomUUID();
    this.capturePins.set(pinId, pins);
    try {
      return await this.captureReserved(context, target, pins);
    } finally {
      this.pendingSnapshots--;
      this.capturePins.delete(pinId);
    }
  }
  private async captureReserved(
    context: AdmittedWorkspace,
    target: ConnectedBuildPeer,
    pins: Set<string>,
  ): Promise<ConnectedBuildResult> {
    if (samePeer(context.peer, target)) fail("CONNECTED_BUILD_INVALID");
    const scanned = await inventory(context);
    const paths = scanned.files;
    const files: ConnectedBuildManifest["files"] = [];
    const states: FileState[] = [];
    let totalBytes = 0;
    for (const name of paths) {
      const source = await readSource(context, name);
      totalBytes += source.bytes.length;
      if (totalBytes > CONNECTED_BUILD_LIMITS.totalBytes) fail("CONNECTED_BUILD_LIMIT");
      pins.add(source.state.sha256!);
      await this.storage.putBlob(source.bytes, () => this.liveHashes());
      files.push({
        path: name,
        sha256: source.state.sha256!,
        bytes: source.bytes.length,
        mode: source.state.mode === 0o755 ? 0o755 : 0o644,
      });
      states.push(source.state);
    }
    const manifest = checkedManifest({
      version: 1,
      source: context.peer,
      target,
      files,
      totalBytes,
    });
    const snapshot: Snapshot = {
      id: randomUUID(),
      principalId: context.authority.principalId,
      context,
      manifest,
      digest: manifestDigest(manifest),
      states,
      exclusions: scanned.exclusions,
      expires: this.now() + CONNECTED_BUILD_LIMITS.lifetimeMs,
    };
    await this.verifySnapshot(snapshot);
    this.snapshots.set(snapshot.id, snapshot);
    return {
      kind: "captured",
      snapshotId: snapshot.id,
      manifest,
      digest: snapshot.digest,
      exclusions: scanned.exclusions,
      modePolicy:
        (this.options.platform ?? process.platform) === "win32" ? "windows-wrappers" : "posix",
      expiresAt: new Date(snapshot.expires).toISOString(),
    };
  }
  private async checkSnapshot(snapshot: Snapshot, context: AdmittedWorkspace): Promise<void> {
    if (
      snapshot.principalId !== context.authority.principalId ||
      snapshot.context.identity !== context.identity
    )
      fail("CONNECTED_BUILD_DENIED");
    if (snapshot.expires <= this.now()) fail("CONNECTED_BUILD_EXPIRED");
    await snapshot.context.authorize();
    await context.authorize();
  }
  private async verifySnapshot(snapshot: Snapshot): Promise<void> {
    const scanned = await inventory(snapshot.context);
    const names = scanned.files;
    if (JSON.stringify(scanned.exclusions) !== JSON.stringify(snapshot.exclusions))
      fail("CONNECTED_BUILD_SOURCE_CHANGED");
    if (JSON.stringify(names) !== JSON.stringify(snapshot.states.map((entry) => entry.path)))
      fail("CONNECTED_BUILD_SOURCE_CHANGED");
    for (const state of snapshot.states) {
      if (!sameState(state, await fileState(snapshot.context, state.path)))
        fail("CONNECTED_BUILD_SOURCE_CHANGED");
    }
    await snapshot.context.authorize();
  }
  private key(context: AdmittedWorkspace): string {
    return hash(JSON.stringify(context.peer));
  }
  private async verifyTarget(context: AdmittedWorkspace, record: OwnershipRecord): Promise<void> {
    if (!record.manifest || !samePeer(record.manifest.target, context.peer))
      fail("CONNECTED_BUILD_TARGET_CHANGED");
    for (const file of record.manifest.files) {
      const current = await fileState(context, file.path);
      if (current.sha256 !== file.sha256 || current.mode !== file.mode)
        fail("CONNECTED_BUILD_SOURCE_CHANGED");
    }
    await context.authorize();
  }
  private checkSource(record: OwnershipRecord, source: ConnectedBuildPeer): void {
    const previous = record.pending?.manifest ?? record.manifest;
    if (previous && !samePeer(previous.source, source)) fail("CONNECTED_BUILD_CONFLICT");
  }
  private async review(
    context: AdmittedWorkspace,
    input: ConnectedBuildManifest,
    digest: string,
  ): Promise<ConnectedBuildResult> {
    if (this.transfers.size + this.pendingTransfers >= CONNECTED_BUILD_LIMITS.transfers)
      fail("CONNECTED_BUILD_LIMIT");
    this.pendingTransfers++;
    try {
      return await this.reviewReserved(context, input, digest);
    } finally {
      this.pendingTransfers--;
    }
  }
  private async reviewReserved(
    context: AdmittedWorkspace,
    input: ConnectedBuildManifest,
    digest: string,
  ): Promise<ConnectedBuildResult> {
    if (
      [...this.transfers.values()].some(
        (entry) => entry.context.workspace.workspaceId === context.workspace.workspaceId,
      )
    )
      fail("CONNECTED_BUILD_BUSY");
    const manifest = checkedManifest(input);
    if (manifestDigest(manifest) !== digest) fail("CONNECTED_BUILD_TAMPERED");
    if (!samePeer(manifest.target, context.peer) || samePeer(manifest.source, manifest.target))
      fail("CONNECTED_BUILD_DENIED");
    const record = await this.storage.read(this.key(context), context.identity);
    if (record.pending) fail("CONNECTED_BUILD_INCOMPLETE");
    this.checkSource(record, manifest.source);
    const previous = new Map(record.manifest?.files.map((file) => [file.path, file]) ?? []);
    const desired = new Map(manifest.files.map((file) => [file.path, file]));
    const names = [...new Set([...previous.keys(), ...desired.keys()])].sort();
    const before: FileState[] = [];
    const needed: string[] = [];
    const conflicts: string[] = [];
    const removed: string[] = [];
    for (const name of names) {
      const current = await fileState(context, name);
      before.push(current);
      const old = previous.get(name);
      const next = desired.get(name);
      const change = classifyChange(current, old, next);
      if (change === "conflict") conflicts.push(name);
      else if (change === "needed") needed.push(name);
      else if (change === "removed") removed.push(name);
    }
    if (conflicts.length)
      return {
        kind: "reviewed",
        transferId: randomUUID(),
        needed: [],
        conflicts: conflicts.slice(0, CONNECTED_BUILD_LIMITS.files),
        removed: [],
        expiresAt: new Date(this.now()).toISOString(),
      };
    const transfer: Transfer = {
      id: randomUUID(),
      principalId: context.authority.principalId,
      context,
      manifest,
      digest,
      before,
      needed,
      complete: new Set(),
      expires: this.now() + CONNECTED_BUILD_LIMITS.lifetimeMs,
      controller: new AbortController(),
      receiving: null,
    };
    this.transfers.set(transfer.id, transfer);
    return {
      kind: "reviewed",
      transferId: transfer.id,
      needed,
      conflicts: [],
      removed,
      expiresAt: new Date(transfer.expires).toISOString(),
    };
  }
  private async checkTransfer(transfer: Transfer, context: AdmittedWorkspace): Promise<void> {
    if (
      transfer.principalId !== context.authority.principalId ||
      transfer.context.identity !== context.identity
    )
      fail("CONNECTED_BUILD_DENIED");
    if (transfer.expires <= this.now()) fail("CONNECTED_BUILD_EXPIRED");
    if (transfer.controller.signal.aborted) fail("CONNECTED_BUILD_CANCELLED");
    await transfer.context.authorize();
    await context.authorize();
  }
  private async receive(
    transfer: Transfer,
    action: Extract<ConnectedBuildAction, { kind: "chunk" }>,
  ): Promise<ConnectedBuildResult> {
    portablePath(action.path);
    const file = transfer.manifest.files.find((entry) => entry.path === action.path);
    if (!file || !transfer.needed.includes(file.path) || transfer.complete.has(file.path))
      fail("CONNECTED_BUILD_INVALID");
    const bytes = Buffer.from(action.contentBase64, "base64");
    if (
      bytes.toString("base64") !== action.contentBase64 ||
      bytes.length > CONNECTED_BUILD_LIMITS.chunkBytes
    )
      fail("CONNECTED_BUILD_INVALID");
    if (!transfer.receiving)
      transfer.receiving = { path: file.path, offset: 0, bytes: Buffer.alloc(file.bytes) };
    const receiving = transfer.receiving;
    if (
      receiving.path !== file.path ||
      receiving.offset !== action.offset ||
      action.offset + bytes.length > file.bytes ||
      (!bytes.length && file.bytes !== 0)
    )
      fail("CONNECTED_BUILD_INVALID");
    if (bytes.length !== Math.min(CONNECTED_BUILD_LIMITS.chunkBytes, file.bytes - action.offset))
      fail("CONNECTED_BUILD_INVALID");
    bytes.copy(receiving.bytes, receiving.offset);
    receiving.offset += bytes.length;
    if (receiving.offset === file.bytes) {
      const content = receiving.bytes;
      if (hash(content) !== file.sha256) {
        transfer.receiving = null;
        fail("CONNECTED_BUILD_TAMPERED");
      }
      checkContent(content);
      await this.storage.putBlob(content, () => this.liveHashes());
      await this.checkTransfer(transfer, transfer.context);
      transfer.complete.add(file.path);
      transfer.receiving = null;
    }
    return { kind: "accepted", transferId: transfer.id, path: file.path, offset: receiving.offset };
  }
  private async materialize(
    context: AdmittedWorkspace,
    key: string,
    record: OwnershipRecord,
    heldMutation?: () => void,
  ): Promise<ConnectedBuildResult> {
    const pending = record.pending;
    if (!pending || pending.identity !== context.identity) fail("CONNECTED_BUILD_TARGET_CHANGED");
    let release = () => {};
    if (!heldMutation && this.options.acquireMutation)
      release = await this.options.acquireMutation(
        context.workspace.workspaceId,
        context.authority.signal,
      );
    try {
      const desired = new Map(pending.manifest.files.map((file) => [file.path, file]));
      await this.verifyStagedBodies(pending);
      const states = new Map<string, FileState>();
      for (const before of pending.before) {
        const current = await fileState(context, before.path);
        const next = desired.get(before.path);
        const alreadyApplied = next
          ? current.sha256 === next.sha256 && current.mode === next.mode
          : current.sha256 === null;
        if (!alreadyApplied && !sameState(current, before))
          throw new ConnectedBuildError("CONNECTED_BUILD_CONFLICT", [before.path]);
        states.set(before.path, current);
      }
      for (const before of pending.before) {
        const current = states.get(before.path)!;
        const next = desired.get(before.path);
        if (next && current.sha256 === next.sha256 && current.mode === next.mode) continue;
        if (!next && current.sha256 === null) continue;
        const bytes = next ? await this.storage.blob(next.sha256) : null;
        await context.authorize();
        await applyFile(context, current, bytes, next?.mode ?? null);
      }
      await this.verifyMaterialized(context, pending, desired);
      await context.authorize();
      const receipt = {
        version: 1 as const,
        transferId: pending.transferId,
        digest: pending.digest,
        source: pending.manifest.source,
        target: pending.manifest.target,
        files: pending.manifest.files.length,
        totalBytes: pending.manifest.totalBytes,
        acknowledgedAt: new Date(this.now()).toISOString(),
      };
      await this.storage.write(key, {
        version: 1,
        identity: context.identity,
        manifest: pending.manifest,
        receipt,
        pending: null,
      });
      await context.authorize();
      return { kind: "committed", receipt };
    } finally {
      release();
    }
  }
  private async verifyStagedBodies(pending: PendingCommit): Promise<void> {
    // Verify every staged body before the first project write, including recovery.
    for (const file of pending.manifest.files) {
      const before = pending.before.find((entry) => entry.path === file.path);
      if (before?.sha256 !== file.sha256 || before.mode !== file.mode) {
        const bytes = await this.storage.blob(file.sha256);
        if (bytes.length !== file.bytes) fail("CONNECTED_BUILD_TAMPERED");
        checkContent(bytes);
      }
    }
  }
  private async verifyMaterialized(
    context: AdmittedWorkspace,
    pending: PendingCommit,
    desired: Map<string, ManifestFile>,
  ): Promise<void> {
    for (const before of pending.before) {
      const current = await fileState(context, before.path);
      const next = desired.get(before.path);
      if (
        next
          ? current.sha256 !== next.sha256 || current.mode !== next.mode
          : current.sha256 !== null
      )
        fail("CONNECTED_BUILD_CONFLICT");
    }
  }
  async close(): Promise<void> {
    this.closed.abort();
    await Promise.allSettled(
      [...this.watches.values()].map(async (watch) => (await watch).close()),
    );
    this.watches.clear();
    for (const transfer of this.transfers.values()) transfer.controller.abort();
    for (const recovery of this.recoveries.values()) recovery.controller.abort();
    await Promise.allSettled(this.operations);
    await this.ready.catch(() => undefined);
    this.snapshots.clear();
    this.transfers.clear();
    this.recoveries.clear();
    this.recoveryCancels.clear();
  }
}
export function createConnectedBuildService(options: ConnectedBuildOptions): ConnectedBuildService {
  return new ConnectedBuildService(options);
}
