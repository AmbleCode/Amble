import { randomUUID } from "node:crypto";
import type {
  CheckpointBundle,
  CheckpointContinuation,
  CheckpointFilesystem,
  CheckpointManifest,
  CheckpointOperation,
  CheckpointReturnResult,
  CheckpointReturnReview,
  CheckpointReview,
  CheckpointScope,
  CheckpointStore,
  CheckpointTransport,
  CheckpointRestoreAuthority,
} from "./types.js";
import {
  CHECKPOINT_CODES,
  CHECKPOINT_LIMITS,
  CloudCheckpointError,
  assertRevision,
  checkpointPaths,
  continuationOf,
  fail,
  gitOf,
  hash,
  manifestOf,
  scopeKey,
  scopeOf,
  validateCheckpointBundle,
  validateContent,
} from "./validation.js";

export interface CloudWorkspaceCheckpointDependencies {
  filesystem: CheckpointFilesystem;
  store: CheckpointStore;
  transport?: CheckpointTransport;
  /** Must consult current project/workspace and principal grants, including revocation. */
  authorize(scope: CheckpointScope, operation: CheckpointOperation): Promise<boolean>;
  /** Actual admitted host owner issues a synchronous epoch/abort proof for this restore. */
  acquireRestoreAuthority?(scope: CheckpointScope): Promise<CheckpointRestoreAuthority | null>;
  /** Canonical history owner must approve these references; absent hook denies context capture. */
  validateContinuation?(
    scope: CheckpointScope,
    continuation: CheckpointContinuation,
  ): Promise<boolean>;
  now?(): number;
}

interface CaptureReview {
  kind: "capture";
  scope: CheckpointScope;
  identity: string;
  expires: number;
  bundle: CheckpointBundle;
}
interface ReturnReview {
  kind: "return";
  scope: CheckpointScope;
  identity: string;
  expires: number;
  bundle: CheckpointBundle;
  review: CheckpointReturnReview;
  revisions: ReadonlyMap<string, string | null>;
}
interface Continuous {
  scope: CheckpointScope;
  paths: readonly string[];
  identity: string;
  parentRevision: string;
  intervalMs: number;
  timer?: ReturnType<typeof setTimeout>;
  lastError: string | null;
  lastFingerprint: string;
  pending?: CheckpointBundle;
}

export type CheckpointSnapshotResult =
  | { status: "empty"; blocked: readonly string[] }
  | { status: "unchanged"; blocked: readonly string[]; fingerprint: string }
  | {
      status: "uploaded";
      blocked: readonly string[];
      fingerprint: string;
      receipt: { revision: string; syncedAt: string };
      files: number;
      bytes: number;
      syncedPaths: readonly string[];
    };

const fingerprint = (bundle: CheckpointBundle) =>
  hash(JSON.stringify({ files: bundle.manifest.files, git: bundle.manifest.git }));

/** Explicit review, persistent snapshots and safe return; no provider or process execution. */
export class CloudWorkspaceCheckpointService {
  private readonly reviews = new Map<string, CaptureReview | ReturnReview>();
  private readonly continuous = new Map<string, Continuous>();
  private readonly queues = new Map<string, Promise<unknown>>();
  private closed = false;
  constructor(private readonly dependencies: CloudWorkspaceCheckpointDependencies) {}

  private now(): number {
    return this.dependencies.now?.() ?? Date.now();
  }
  private async assert(scope: CheckpointScope, operation: CheckpointOperation): Promise<void> {
    let allowed = false;
    try {
      allowed = !this.closed && (await this.dependencies.authorize(scope, operation));
    } catch {
      /* deny */
    }
    if (!allowed || this.closed) {
      this.revoke(scope);
      fail(CHECKPOINT_CODES.DENIED);
    }
  }
  private run<T>(
    scopeInput: CheckpointScope,
    operation: CheckpointOperation,
    body: (scope: CheckpointScope) => Promise<T>,
  ): Promise<T> {
    const scope = scopeOf(scopeInput);
    const key = scopeKey(scope);
    const previous = this.queues.get(key) ?? Promise.resolve();
    const next = previous
      .catch(() => undefined)
      .then(async () => {
        await this.assert(scope, operation);
        try {
          return await body(scope);
        } catch (error) {
          if (error instanceof CloudCheckpointError) throw error;
          return fail(CHECKPOINT_CODES.UNAVAILABLE);
        }
      });
    this.queues.set(key, next);
    void next
      .finally(() => {
        if (this.queues.get(key) === next) this.queues.delete(key);
      })
      .catch(() => undefined);
    return next;
  }
  private cleanReviews(addedBytes = 0): void {
    for (const [id, review] of this.reviews)
      if (review.expires <= this.now()) this.reviews.delete(id);
    const retainedBytes = [...this.reviews.values()].reduce(
      (sum, review) => sum + review.bundle.manifest.totalBytes,
      0,
    );
    if (
      this.reviews.size >= CHECKPOINT_LIMITS.reviews ||
      retainedBytes + addedBytes > CHECKPOINT_LIMITS.totalBytes * 2
    )
      fail(CHECKPOINT_CODES.UNAVAILABLE);
  }
  private takeReview(scope: CheckpointScope, id: string, kind: "capture" | "return") {
    const review = this.reviews.get(id);
    if (
      !review ||
      review.kind !== kind ||
      scopeKey(review.scope) !== scopeKey(scope) ||
      review.expires <= this.now()
    )
      fail(CHECKPOINT_CODES.REVIEW_REQUIRED);
    this.reviews.delete(id); // One use, including a failed or partially admitted apply.
    return review;
  }
  private async load(scope: CheckpointScope, revision: string): Promise<CheckpointBundle> {
    assertRevision(revision);
    const value = await this.dependencies.store.get(revision);
    if (!value) fail(CHECKPOINT_CODES.INCOMPLETE);
    const bundle = validateCheckpointBundle(value);
    if (bundle.revision !== revision || scopeKey(bundle.manifest.scope) !== scopeKey(scope))
      fail(CHECKPOINT_CODES.DENIED);
    return bundle;
  }
  private async capture(
    scope: CheckpointScope,
    input: {
      paths: readonly string[];
      parentRevision?: string;
      continuation?: CheckpointContinuation;
    },
  ): Promise<CheckpointBundle> {
    const paths = checkpointPaths(input.paths);
    if (input.parentRevision !== undefined) await this.load(scope, input.parentRevision);
    const continuation = continuationOf(input.continuation);
    if (
      continuation &&
      (!this.dependencies.validateContinuation ||
        !(await this.dependencies.validateContinuation(scope, continuation)))
    )
      fail(CHECKPOINT_CODES.DENIED);
    const identity = await this.dependencies.filesystem.identity(scope);
    const git = gitOf(await this.dependencies.filesystem.git(scope));
    const files = [];
    const contents: Record<string, string> = Object.create(null);
    let totalBytes = 0;
    for (const path of paths) {
      await this.assert(scope, "capture");
      const file = await this.dependencies.filesystem.read(scope, path);
      if (!file) {
        files.push({ path, sha256: null, bytes: 0 });
        continue;
      }
      validateContent(path, file.content);
      totalBytes += file.content.byteLength;
      if (totalBytes > CHECKPOINT_LIMITS.totalBytes) fail(CHECKPOINT_CODES.BLOCKED);
      files.push({ path, sha256: hash(file.content), bytes: file.content.byteLength });
      contents[path] = Buffer.from(file.content).toString("base64");
    }
    // An edit during capture invalidates the whole candidate rather than publishing a mixed snapshot.
    for (const file of files) {
      await this.assert(scope, "capture");
      const current = await this.dependencies.filesystem.read(scope, file.path);
      if ((current === null ? null : hash(current.content)) !== file.sha256)
        fail(CHECKPOINT_CODES.CONFLICT);
    }
    if (
      identity !== (await this.dependencies.filesystem.identity(scope)) ||
      JSON.stringify(git) !== JSON.stringify(gitOf(await this.dependencies.filesystem.git(scope)))
    )
      fail(CHECKPOINT_CODES.CONFLICT);
    if (continuation && !(await this.dependencies.validateContinuation!(scope, continuation)))
      fail(CHECKPOINT_CODES.DENIED);
    await this.assert(scope, "capture");
    const manifest = manifestOf({
      version: 1,
      scope,
      createdAt: new Date(this.now()).toISOString(),
      parentRevision: input.parentRevision ?? null,
      git,
      continuation: continuation
        ? {
            agentId: continuation.agentId,
            historyRevision: continuation.historyRevision,
            summaryBytes: Buffer.byteLength(continuation.summary),
            summarySha256: hash(continuation.summary),
          }
        : null,
      files,
      totalBytes,
    });
    return validateCheckpointBundle({
      revision: hash(JSON.stringify(manifest)),
      manifest,
      contents,
      continuationText: continuation?.summary ?? null,
    });
  }

  prepareCheckpoint(
    scope: CheckpointScope,
    input: {
      paths: readonly string[];
      parentRevision?: string;
      continuation?: CheckpointContinuation;
    },
  ): Promise<CheckpointReview> {
    return this.run(scope, "capture", async (current) => {
      this.cleanReviews();
      const identity = await this.dependencies.filesystem.identity(current);
      const bundle = await this.capture(current, input);
      this.cleanReviews(bundle.manifest.totalBytes);
      if (identity !== (await this.dependencies.filesystem.identity(current)))
        fail(CHECKPOINT_CODES.CONFLICT);
      const reviewId = randomUUID();
      const expires = this.now() + CHECKPOINT_LIMITS.reviewMs;
      this.reviews.set(reviewId, { kind: "capture", scope: current, bundle, identity, expires });
      await this.assert(current, "capture");
      return {
        reviewId,
        revision: bundle.revision,
        manifest: bundle.manifest,
        expiresAt: new Date(expires).toISOString(),
      };
    });
  }

  commitCheckpoint(
    scope: CheckpointScope,
    input: { reviewId: string },
  ): Promise<{ revision: string; manifest: CheckpointManifest }> {
    return this.run(scope, "capture", async (current) => {
      const review = this.takeReview(current, input.reviewId, "capture") as CaptureReview;
      if (review.identity !== (await this.dependencies.filesystem.identity(current)))
        fail(CHECKPOINT_CODES.REVIEW_REQUIRED);
      const manifest = review.bundle.manifest;
      const continuation = manifest.continuation
        ? {
            agentId: manifest.continuation.agentId,
            historyRevision: manifest.continuation.historyRevision,
            summary: review.bundle.continuationText!,
          }
        : undefined;
      const candidate = await this.capture(current, {
        paths: manifest.files.map((f) => f.path),
        parentRevision: manifest.parentRevision ?? undefined,
        continuation,
      });
      // The review's timestamp is stable; all content, Git and continuation fields must still match.
      if (
        JSON.stringify({ ...candidate.manifest, createdAt: manifest.createdAt }) !==
        JSON.stringify(manifest)
      )
        fail(CHECKPOINT_CODES.REVIEW_REQUIRED);
      await this.assert(current, "capture");
      await this.dependencies.store.put(review.bundle);
      await this.assert(current, "capture");
      return { revision: review.bundle.revision, manifest };
    });
  }

  private async upload(scope: CheckpointScope, bundle: CheckpointBundle) {
    if (!this.dependencies.transport) fail(CHECKPOINT_CODES.UNAVAILABLE);
    await this.assert(scope, "upload");
    const result = await this.dependencies.transport.put(scope, bundle);
    if (result?.revision !== bundle.revision) fail(CHECKPOINT_CODES.INCOMPLETE);
    await this.assert(scope, "upload");
    const receipt = { revision: bundle.revision, syncedAt: new Date(this.now()).toISOString() };
    await this.dependencies.store.setSync(scope, receipt);
    await this.assert(scope, "upload");
    return receipt;
  }
  uploadCheckpoint(scope: CheckpointScope, input: { revision: string }) {
    return this.run(scope, "upload", async (current) =>
      this.upload(current, await this.load(current, input.revision)),
    );
  }
  downloadCheckpoint(scope: CheckpointScope, input: { revision: string }) {
    return this.run(scope, "download", async (current) => {
      assertRevision(input.revision);
      if (!this.dependencies.transport) fail(CHECKPOINT_CODES.UNAVAILABLE);
      const bundle = validateCheckpointBundle(
        await this.dependencies.transport.get(current, input.revision),
      );
      if (
        bundle.revision !== input.revision ||
        scopeKey(bundle.manifest.scope) !== scopeKey(current)
      )
        fail(CHECKPOINT_CODES.DENIED);
      await this.assert(current, "download");
      await this.dependencies.store.put(bundle);
      await this.assert(current, "download");
      return { revision: bundle.revision, manifest: bundle.manifest };
    });
  }

  /**
   * Automatic sync under a durable owner consent. Files whose content fails the mandatory
   * screen are skipped and reported instead of failing the whole project; an edit during
   * capture still rejects the candidate. Nothing is uploaded when the fingerprint matches.
   */
  syncSnapshot(
    scope: CheckpointScope,
    input: {
      paths: readonly string[];
      deletedPaths: readonly string[];
      parentRevision: string | null;
      previousFingerprint: string | null;
    },
  ): Promise<CheckpointSnapshotResult> {
    return this.run(scope, "capture", async (current) => {
      const accepted: string[] = [];
      const blocked: string[] = [];
      for (const path of input.paths) {
        await this.assert(current, "capture");
        try {
          const file = await this.dependencies.filesystem.read(current, path);
          if (file) validateContent(path, file.content);
          accepted.push(path);
        } catch (error) {
          if (!(error instanceof CloudCheckpointError) || error.code !== CHECKPOINT_CODES.BLOCKED)
            throw error;
          blocked.push(path);
        }
      }
      const present = new Set(accepted.map((path) => path.normalize("NFC").toLowerCase()));
      // A deleted file whose name is now a directory of an accepted file is not an absence.
      const deletions = input.deletedPaths.filter((path) => {
        const key = path.normalize("NFC").toLowerCase();
        return !present.has(key) && ![...present].some((other) => other.startsWith(`${key}/`));
      });
      const paths = [...accepted, ...deletions];
      if (!paths.length) return { status: "empty", blocked };
      const bundle = await this.capture(current, {
        paths,
        parentRevision: input.parentRevision ?? undefined,
      });
      const currentFingerprint = fingerprint(bundle);
      if (currentFingerprint === input.previousFingerprint)
        return { status: "unchanged", blocked, fingerprint: currentFingerprint };
      await this.dependencies.store.put(bundle);
      const receipt = await this.upload(current, bundle);
      return {
        status: "uploaded",
        blocked,
        fingerprint: currentFingerprint,
        receipt,
        files: bundle.manifest.files.filter((file) => file.sha256 !== null).length,
        bytes: bundle.manifest.totalBytes,
        syncedPaths: bundle.manifest.files.filter((f) => f.sha256 !== null).map((f) => f.path),
      };
    });
  }

  getLatest(scope: CheckpointScope) {
    return this.run(scope, "download", async (current) => {
      if (!this.dependencies.transport?.latest) fail(CHECKPOINT_CODES.UNAVAILABLE);
      const receipt = await this.dependencies.transport.latest(current);
      await this.assert(current, "download");
      if (receipt !== null) {
        assertRevision(receipt.revision);
        if (!Number.isFinite(Date.parse(receipt.syncedAt))) fail(CHECKPOINT_CODES.TAMPERED);
      }
      return receipt;
    });
  }

  /** One explicit request applies safe changes only; conflicts retain the normal review owner. */
  async syncReturn(
    scope: CheckpointScope,
    input: { departureRevision: string; returnRevision: string },
  ) {
    // Each stage retains the ordinary live scope checks. File revisions and restore
    // authority are rechecked by applyReturn if local work changes between stages.
    await this.downloadCheckpoint(scope, { revision: input.returnRevision });
    const review = await this.prepareReturn(scope, input);
    const result = await this.applyReturn(scope, { reviewId: review.reviewId });
    return {
      departureRevision: review.departureRevision,
      returnRevision: review.returnRevision,
      result,
    };
  }

  prepareReturn(
    scope: CheckpointScope,
    input: { departureRevision: string; returnRevision: string },
  ): Promise<CheckpointReturnReview> {
    return this.run(scope, "restore", async (current) => {
      this.cleanReviews();
      const departure = await this.load(current, input.departureRevision);
      const returned = await this.load(current, input.returnRevision);
      if (
        returned.manifest.parentRevision !== departure.revision &&
        returned.revision !== departure.revision
      )
        fail(CHECKPOINT_CODES.CONFLICT);
      const identity = await this.dependencies.filesystem.identity(current);
      const localGit = gitOf(await this.dependencies.filesystem.git(current));
      const gitConflict =
        localGit.head !== departure.manifest.git.head ||
        localGit.branch !== departure.manifest.git.branch;
      const bases = new Map(departure.manifest.files.map((file) => [file.path, file.sha256]));
      const basePaths = new Map(
        departure.manifest.files.map((file) => [
          file.path.normalize("NFC").toLowerCase(),
          file.path,
        ]),
      );
      const revisions = new Map<string, string | null>();
      const files = [];
      for (const file of returned.manifest.files) {
        await this.assert(current, "restore");
        const alias = basePaths.get(file.path.normalize("NFC").toLowerCase());
        if (alias !== undefined && alias !== file.path) fail(CHECKPOINT_CODES.CONFLICT);
        const local = await this.dependencies.filesystem.read(current, file.path);
        const localHash = local === null ? null : hash(local.content);
        const departureHash = bases.get(file.path) ?? null;
        revisions.set(file.path, local?.revision ?? null);
        const action = returnReviewAction(localHash, departureHash, file.sha256, gitConflict);
        files.push(
          Object.freeze({
            path: file.path,
            departureHash,
            localHash,
            cloudHash: file.sha256,
            action,
          } as const),
        );
      }
      const expires = this.now() + CHECKPOINT_LIMITS.reviewMs;
      const review: CheckpointReturnReview = Object.freeze({
        reviewId: randomUUID(),
        departureRevision: departure.revision,
        returnRevision: returned.revision,
        localGit,
        cloudGit: returned.manifest.git,
        gitConflict,
        files: Object.freeze(files),
        expiresAt: new Date(expires).toISOString(),
      });
      this.cleanReviews(returned.manifest.totalBytes);
      if (identity !== (await this.dependencies.filesystem.identity(current)))
        fail(CHECKPOINT_CODES.CONFLICT);
      await this.assert(current, "restore");
      this.reviews.set(review.reviewId, {
        kind: "return",
        scope: current,
        identity,
        expires,
        bundle: returned,
        review,
        revisions,
      });
      return review;
    });
  }

  applyReturn(
    scope: CheckpointScope,
    input: { reviewId: string },
  ): Promise<CheckpointReturnResult> {
    return this.run(scope, "restore", async (current) => {
      const acquire = this.dependencies.acquireRestoreAuthority;
      if (typeof acquire !== "function") fail(CHECKPOINT_CODES.UNAVAILABLE);
      const authority = await acquire.call(this.dependencies, current);
      assertRestoreAuthority(authority);
      const currentProof = () => {
        try {
          return !this.closed && !authority.signal.aborted && authority.current() === true;
        } catch {
          return false;
        }
      };
      try {
        if (!currentProof()) fail(CHECKPOINT_CODES.DENIED);
        const pending = this.takeReview(current, input.reviewId, "return") as ReturnReview;
        const { review, bundle } = pending;
        const applied: string[] = [];
        const conflicts = review.files.filter((f) => f.action === "conflict").map((f) => f.path);
        const failed: string[] = [];
        let code: string | undefined;
        const authorize = Object.assign(
          async () => {
            try {
              await this.assert(current, "restore");
              const git = gitOf(await this.dependencies.filesystem.git(current));
              return (
                pending.identity === (await this.dependencies.filesystem.identity(current)) &&
                git.head === review.localGit.head &&
                git.branch === review.localGit.branch &&
                currentProof()
              );
            } catch {
              return false;
            }
          },
          { current: currentProof },
        );
        // Revalidate every selected file before the first mutation; subsequent writes use gateway CAS.
        const changed = new Set<string>();
        for (const file of review.files) {
          await this.assert(current, "restore");
          const local = await this.dependencies.filesystem.read(current, file.path);
          if (returnFileChanged(local, pending.revisions.get(file.path), file.localHash))
            changed.add(file.path);
        }
        for (const file of review.files) {
          if (file.action !== "apply") continue;
          if (changed.has(file.path)) {
            conflicts.push(file.path);
            continue;
          }
          if (!(await authorize())) {
            failed.push(file.path);
            code = CHECKPOINT_CODES.DENIED;
            continue;
          }
          try {
            const result = await this.dependencies.filesystem.apply({
              scope: current,
              path: file.path,
              expectedRevision: pending.revisions.get(file.path) ?? null,
              content:
                file.cloudHash === null ? null : Buffer.from(bundle.contents[file.path]!, "base64"),
              authorize,
            });
            if (result === "applied") applied.push(file.path);
            else if (result === "conflict") conflicts.push(file.path);
            else {
              failed.push(file.path);
              code = CHECKPOINT_CODES.DENIED;
            }
          } catch (error) {
            failed.push(file.path);
            code = returnFailureCode(error);
          }
        }
        code = returnResultCode(review.gitConflict, code);
        return {
          status: returnResultStatus(
            failed.length,
            conflicts.length,
            review.gitConflict,
            applied.length,
          ),
          applied,
          conflicts,
          failed,
          ...(code ? { code } : {}),
        };
      } finally {
        try {
          authority.dispose();
        } catch {
          /* Preserve the exact mutation outcome. */
        }
      }
    });
  }

  private async status(scope: CheckpointScope) {
    const continuous = this.continuous.get(scopeKey(scope));
    const lastSuccessfulSync = await this.dependencies.store.getSync(scope);
    await this.assert(scope, "read");
    return {
      continuous: {
        enabled: !!continuous,
        intervalMs: continuous?.intervalMs ?? null,
        paths: continuous?.paths ?? [],
        lastError: continuous?.lastError ?? null,
      },
      lastSuccessfulSync,
    };
  }
  getStatus(scope: CheckpointScope) {
    return this.run(scope, "read", (current) => this.status(current));
  }

  setContinuous(
    scope: CheckpointScope,
    input: { enabled: boolean; revision?: string; intervalMs?: number },
  ) {
    return this.run(scope, "capture", async (current) => {
      const key = scopeKey(current);
      let nextState: Continuous | undefined;
      if (input.enabled) {
        if (!input.revision || !this.dependencies.transport) fail(CHECKPOINT_CODES.UNAVAILABLE);
        const bundle = await this.load(current, input.revision);
        const intervalMs = input.intervalMs ?? 60000;
        if (!Number.isSafeInteger(intervalMs) || intervalMs < 30000 || intervalMs > 86400000)
          fail(CHECKPOINT_CODES.INVALID);
        await this.assert(current, "upload");
        nextState = {
          scope: current,
          paths: bundle.manifest.files.map((f) => f.path),
          identity: await this.dependencies.filesystem.identity(current),
          parentRevision: bundle.revision,
          intervalMs,
          lastError: null,
          lastFingerprint: "",
          pending: bundle,
        };
      }
      const old = this.continuous.get(key);
      if (old?.timer) clearTimeout(old.timer);
      this.continuous.delete(key);
      if (nextState) {
        this.continuous.set(key, nextState);
        this.schedule(nextState);
      }
      return this.status(current);
    });
  }
  private schedule(state: Continuous): void {
    if (this.closed || this.continuous.get(scopeKey(state.scope)) !== state) return;
    state.timer = setTimeout(() => {
      void this.run(state.scope, "capture", async (scope) => {
        if (this.continuous.get(scopeKey(scope)) !== state) return;
        if (state.identity !== (await this.dependencies.filesystem.identity(scope)))
          fail(CHECKPOINT_CODES.DENIED);
        const candidate = await this.capture(scope, {
          paths: state.paths,
          parentRevision: state.parentRevision,
        });
        const currentFingerprint = fingerprint(candidate);
        if (state.lastFingerprint === currentFingerprint) return;
        const bundle =
          state.pending && fingerprint(state.pending) === currentFingerprint
            ? state.pending
            : candidate;
        state.pending = bundle;
        await this.dependencies.store.put(bundle);
        await this.upload(scope, bundle);
        // The broker accepts the next changed upload only when it parents the current
        // latest, so an acknowledged tick advances the chain instead of pinning it.
        state.parentRevision = bundle.revision;
        state.lastFingerprint = currentFingerprint;
        state.pending = undefined;
        state.lastError = null;
      })
        .catch((error: unknown) => {
          state.lastError =
            error instanceof CloudCheckpointError ? error.code : CHECKPOINT_CODES.UNAVAILABLE;
        })
        .finally(() => this.schedule(state));
    }, state.intervalMs);
    state.timer.unref?.();
  }

  /** Composition calls on grant/project/workspace invalidation as well as retaining live checks. */
  revoke(scope: CheckpointScope): void {
    const key = scopeKey(scope);
    const state = this.continuous.get(key);
    if (state?.timer) clearTimeout(state.timer);
    this.continuous.delete(key);
    for (const [id, review] of this.reviews)
      if (scopeKey(review.scope) === key) this.reviews.delete(id);
  }
  async close(): Promise<void> {
    this.closed = true;
    for (const state of this.continuous.values()) if (state.timer) clearTimeout(state.timer);
    this.continuous.clear();
    this.reviews.clear();
    await Promise.allSettled(this.queues.values());
  }
}

function returnReviewAction(
  local: string | null,
  departure: string | null,
  cloud: string | null,
  gitConflict: boolean,
) {
  if (local === cloud || departure === cloud) return "unchanged" as const;
  if (!gitConflict && local === departure) return "apply" as const;
  return "conflict" as const;
}

function assertRestoreAuthority(
  authority: CheckpointRestoreAuthority | null,
): asserts authority is CheckpointRestoreAuthority {
  if (
    !authority ||
    !(authority.signal instanceof AbortSignal) ||
    typeof authority.current !== "function" ||
    typeof authority.dispose !== "function"
  ) {
    try {
      authority?.dispose?.();
    } catch {
      /* An invalid issuer cannot grant mutation authority. */
    }
    fail(CHECKPOINT_CODES.UNAVAILABLE);
  }
}

function returnFileChanged(
  local: Awaited<ReturnType<CheckpointFilesystem["read"]>>,
  expectedRevision: string | null | undefined,
  expectedHash: string | null,
): boolean {
  return (
    (local?.revision ?? null) !== expectedRevision ||
    (local === null ? null : hash(local.content)) !== expectedHash
  );
}

function returnResultStatus(
  failed: number,
  conflicts: number,
  gitConflict: boolean,
  applied: number,
): CheckpointReturnResult["status"] {
  if (failed || conflicts || gitConflict) {
    if (applied) return "partial";
    return "conflict";
  }
  return "applied";
}

function returnResultCode(gitConflict: boolean, code: string | undefined): string | undefined {
  if (gitConflict && !code) return CHECKPOINT_CODES.CONFLICT;
  return code;
}

function returnFailureCode(error: unknown): string {
  return error instanceof CloudCheckpointError ? error.code : CHECKPOINT_CODES.INCOMPLETE;
}
