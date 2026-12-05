import { createProjectCheckpointFilesystem } from "./filesystem.js";
import { CloudWorkspaceCheckpointService } from "./service.js";
import type { SyncConsent, SyncConsentRevocation, SyncConsentStore } from "./sync-consent.js";
import type { SyncGrantCredential } from "./sync-grants.js";
import { scanProjectFiles, type SyncNotSyncedReason, type SyncScanResult } from "./sync-scan.js";
import type {
  CheckpointFilesystem,
  CheckpointOperation,
  CheckpointRestoreAuthority,
  CheckpointScope,
  CheckpointStore,
  CheckpointSyncReceipt,
  CheckpointTransport,
} from "./types.js";
import { CHECKPOINT_CODES, CloudCheckpointError, fail, scopeOf } from "./validation.js";

export type ProjectSyncState =
  | "off"
  | "starting"
  | "syncing"
  | "up_to_date"
  | "paused"
  | "over_limit"
  | "unavailable"
  | "conflicts";

export interface ProjectSyncReport {
  readonly state: ProjectSyncState;
  readonly code: string | null;
  readonly consent: {
    readonly consentId: string;
    readonly projectId: string;
    readonly workspaceId: string;
    readonly cloudComputerId: string;
    readonly createdAt: string;
  } | null;
  /** Set only from a broker-acknowledged upload or an unchanged recheck of it in this process. */
  readonly lastVerifiedSync: CheckpointSyncReceipt | null;
  readonly syncedFiles: number;
  readonly syncedBytes: number;
  readonly notSynced: {
    readonly total: number;
    readonly excluded: number;
    readonly secret: number;
    readonly oversized: number;
    readonly blocked: number;
    readonly overLimit: number;
    readonly other: number;
    readonly entries: readonly { readonly path: string; readonly reason: SyncNotSyncedReason }[];
  };
  readonly returnRevision: string | null;
  readonly conflicts: readonly string[];
}

/**
 * Durable control-issued transfer authority for one consent. Owned by cloud-control; this
 * module never persists a ten-minute binding token or treats a client preference as a grant.
 */
export interface ProjectSyncGrant {
  readonly scope: CheckpointScope;
  readonly transport: CheckpointTransport;
  authorize(operation: CheckpointOperation): Promise<boolean>;
  /** Host owner restore proof for background return; absent leaves returns for review. */
  acquireRestoreAuthority?(): Promise<CheckpointRestoreAuthority | null>;
}

export interface ProjectSyncGrantPort {
  /** null when not issued, expired or revoked. Throws only for transient unavailability. */
  resolve(consent: SyncConsent): Promise<ProjectSyncGrant | null>;
  /** Stores the control-issued credential the owner bound when consenting (or renewing). */
  adopt?(consent: SyncConsent, credential: SyncGrantCredential): void;
  /** Self-revokes at the control service and discards the credential; never throws. */
  release?(consent: SyncConsent): Promise<void>;
}

export interface ProjectSyncWorkspace {
  projectId: string;
  root: string;
  revision: string;
}

export interface ProjectSyncCandidate {
  workspaceId: string;
  projectId: string;
  name: string;
  lastOpenedAt: number;
}

export interface CloudProjectSyncOptions {
  hostId: string;
  consents: SyncConsentStore;
  /** Absent until the control service ships durable grants; every consent stays unavailable. */
  grants?: ProjectSyncGrantPort;
  store: CheckpointStore;
  webAccessEnabled(): boolean;
  /**
   * The account this host is signed in to, null when definitely signed out, or
   * undefined when no proof is available yet (startup before the desktop re-binds,
   * or unreadable account storage). Checked before every pass and at consent time.
   * Undefined pauses a runner instead of revoking it; only a definite different
   * account or an explicit sign-out ends consent. Absent leaves the control-issued
   * grant's scope as the only account proof, so a composition with local account
   * state should supply it.
   */
  signedInAccountId?(): string | null | undefined;
  /**
   * The owner's Run Amble in the Cloud switch. False ends every consent on this host.
   * Absent relies on the app's explicit `sync.control disable` when the switch turns off.
   */
  cloudSwitchEnabled?(): boolean;
  resolveWorkspace(id: string): Promise<ProjectSyncWorkspace | null>;
  /** Approved, non-archived project workspaces on this host. */
  listWorkspaces?(): Promise<readonly ProjectSyncCandidate[]>;
  scan?(root: string): Promise<SyncScanResult>;
  /** Existing file-observer subscription; absent means reconcile scans only. */
  watch?(root: string, onChange: () => void): Promise<() => Promise<void> | void>;
  createFilesystem?(resolveRoot: () => Promise<string>): CheckpointFilesystem;
  /**
   * Host owner restore proof for background return under durable consent. Composition
   * builds it with createRegistryRestoreAuthority; absent, every return waits for review.
   */
  acquireRestoreAuthority?(consent: SyncConsent): Promise<CheckpointRestoreAuthority | null>;
  timings?: Partial<ProjectSyncTimings>;
  now?(): number;
}

export interface ProjectSyncTimings {
  debounceMs: number;
  minIntervalMs: number;
  reconcileMs: number;
  retryMs: number;
  /** Back-off after the control service's rate or daily-bytes quota (HTTP 402). */
  quotaRetryMs: number;
}

// About six control requests per pass; 30 s spacing stays under 1,200 requests per hour.
const DEFAULT_TIMINGS: ProjectSyncTimings = {
  debounceMs: 2_000,
  minIntervalMs: 30_000,
  reconcileMs: 5 * 60_000,
  retryMs: 60_000,
  quotaRetryMs: 15 * 60_000,
};

/** Recommended default selection: most recent approved projects opened within 30 days. */
export const PROJECT_SYNC_DEFAULTS = Object.freeze({ projects: 5, recentMs: 30 * 86_400_000 });

const MAX_REPORTED_ENTRIES = 200;

interface Runner {
  consent: SyncConsent;
  state: ProjectSyncState;
  code: string | null;
  lastVerifiedSync: CheckpointSyncReceipt | null;
  syncedFiles: number;
  syncedBytes: number;
  notSynced: { path: string; reason: SyncNotSyncedReason }[];
  conflicts: string[];
  pendingReturn: string | null;
  /** The explicit review owner completed return.apply for exactly this revision. */
  reviewedReturn: string | null;
  fingerprint: string | null;
  dirty: boolean;
  running: Promise<void> | null;
  timer?: ReturnType<typeof setTimeout>;
  reconcile?: ReturnType<typeof setInterval>;
  unwatch?: () => Promise<void> | void;
  watchedRoot?: string;
  lastTickAt: number;
  stopped: boolean;
}

/**
 * Source-host automatic project sync: return-before-push, Git-aware discovery, screened
 * snapshot upload, debounced watcher plus periodic reconcile. Owns its timers and watchers.
 */
export class CloudProjectSync {
  private readonly runners = new Map<string, Runner>();
  /**
   * Every tick still running, including one whose runner already left `runners` because the tick
   * revoked it. `close` waits for these, so no consent write lands after the engine closed.
   */
  private readonly ticks = new Set<Promise<void>>();
  private readonly timings: ProjectSyncTimings;
  private closed = false;
  constructor(private readonly options: CloudProjectSyncOptions) {
    this.timings = { ...DEFAULT_TIMINGS, ...options.timings };
  }

  /** True only when durable grants exist; drives server_info.features.cloudProjectSync. */
  get available(): boolean {
    return !!this.options.grants;
  }

  /** The control grant port needs the credential from the binding the owner consented with. */
  get requiresGrantCredential(): boolean {
    return typeof this.options.grants?.adopt === "function";
  }

  private now(): number {
    return this.options.now?.() ?? Date.now();
  }

  /**
   * A withdrawn local account is never an assumed value. Undefined means no proof is
   * available yet, which is not the same as a definite sign-out (null).
   */
  private signedInAccount(): string | null | undefined {
    try {
      return this.options.signedInAccountId?.();
    } catch {
      return undefined;
    }
  }

  private cloudSwitch(): boolean {
    try {
      return this.options.cloudSwitchEnabled?.() === true;
    } catch {
      return false;
    }
  }

  async start(): Promise<void> {
    if (!this.options.webAccessEnabled()) {
      await this.revokeAll("web_access_off");
      return;
    }
    for (const consent of await this.options.consents.list())
      if (consent.sourceHostId === this.options.hostId) this.startRunner(consent);
  }

  /** Approved projects, most recent first; `recommended` marks the default selection. */
  async discoverProjects(): Promise<
    readonly (ProjectSyncCandidate & { recommended: boolean; state: ProjectSyncState })[]
  > {
    const listed = (await this.options.listWorkspaces?.()) ?? [];
    const cutoff = this.now() - PROJECT_SYNC_DEFAULTS.recentMs;
    const verified: ProjectSyncCandidate[] = [];
    for (const candidate of listed) {
      const workspace = await this.options.resolveWorkspace(candidate.workspaceId);
      if (workspace && workspace.projectId === candidate.projectId) verified.push(candidate);
    }
    verified.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
    return verified.map((candidate, index) => ({
      workspaceId: candidate.workspaceId,
      projectId: candidate.projectId,
      name: candidate.name,
      lastOpenedAt: candidate.lastOpenedAt,
      recommended: index < PROJECT_SYNC_DEFAULTS.projects && candidate.lastOpenedAt >= cutoff,
      state: this.runnerFor(candidate.workspaceId)?.state ?? "off",
    }));
  }

  /** The owner's one consent for this project, source host and cloud computer. */
  async enable(input: {
    workspaceId: string;
    cloudComputerId: string;
    accountPrincipalId: string;
    grantCredential?: SyncGrantCredential;
  }): Promise<ProjectSyncReport> {
    if (this.closed || !this.options.webAccessEnabled()) fail(CHECKPOINT_CODES.DENIED);
    // No local proof yet is not a different account; the control grant still proves
    // the account, and the runner pauses until the local proof arrives.
    if (this.options.signedInAccountId) {
      const signedIn = this.signedInAccount();
      if (signedIn !== undefined && signedIn !== input.accountPrincipalId)
        fail(CHECKPOINT_CODES.DENIED);
    }
    if (this.requiresGrantCredential && !input.grantCredential) fail(CHECKPOINT_CODES.UNAVAILABLE);
    const workspace = await this.options.resolveWorkspace(input.workspaceId);
    if (!workspace) fail(CHECKPOINT_CODES.DENIED);
    // One cloud computer and account per project on this host; the old grant is released
    // (control-side self-revoke) before the new credential is stored.
    const sameProject = (entry: SyncConsent) =>
      entry.workspaceId === input.workspaceId && entry.sourceHostId === this.options.hostId;
    await this.revokeFrom(
      (entry) => sameProject(entry) && entry.accountPrincipalId !== input.accountPrincipalId,
      "account_changed",
    );
    await this.revokeFrom(
      (entry) => sameProject(entry) && entry.cloudComputerId !== input.cloudComputerId,
      "cloud_computer_changed",
    );
    const consent = await this.options.consents.grant({
      accountPrincipalId: input.accountPrincipalId,
      sourceHostId: this.options.hostId,
      cloudComputerId: input.cloudComputerId,
      projectId: workspace.projectId,
      workspaceId: input.workspaceId,
      now: this.now(),
    });
    // A renewal rotates the credential; the stored one is replaced for the same consent.
    if (input.grantCredential) this.options.grants?.adopt?.(consent, input.grantCredential);
    const runner = this.runners.get(consent.consentId) ?? this.startRunner(consent);
    return this.reportOf(runner);
  }

  async disable(input: {
    workspaceId: string;
    cloudComputerId: string;
  }): Promise<ProjectSyncReport> {
    await this.revoke(
      (consent) =>
        consent.workspaceId === input.workspaceId &&
        consent.cloudComputerId === input.cloudComputerId,
      "project_disabled",
    );
    return offReport();
  }

  /**
   * Called by the host port only after an explicit return.apply completed for a review the
   * owner prepared. This is the evidence resume() requires; a bare resume proves nothing.
   */
  noteReturnReviewed(input: {
    workspaceId: string;
    cloudComputerId: string;
    returnRevision: string;
  }): void {
    const runner = this.runnerFor(input.workspaceId, input.cloudComputerId);
    if (runner && runner.pendingReturn === input.returnRevision)
      runner.reviewedReturn = input.returnRevision;
  }

  /** After the owner reviewed the pending return through return.prepare/apply, push again. */
  async resume(input: {
    workspaceId: string;
    cloudComputerId: string;
  }): Promise<ProjectSyncReport> {
    const runner = this.runnerFor(input.workspaceId, input.cloudComputerId);
    if (!runner) return offReport();
    if (runner.state === "conflicts") {
      // Advancing past a cloud return without review would supersede its edits in the live copy.
      if (!runner.pendingReturn || runner.reviewedReturn !== runner.pendingReturn)
        fail(CHECKPOINT_CODES.REVIEW_REQUIRED);
      const updated = await this.options.consents.record(runner.consent.consentId, {
        returnRevision: runner.pendingReturn,
      });
      if (!updated) return offReport();
      runner.consent = updated;
      runner.pendingReturn = null;
      runner.reviewedReturn = null;
      runner.conflicts = [];
      runner.state = "syncing";
      runner.code = null;
    }
    this.schedule(runner, 0);
    return this.reportOf(runner);
  }

  status(input: { workspaceId: string; cloudComputerId: string }): ProjectSyncReport {
    const runner = this.runnerFor(input.workspaceId, input.cloudComputerId);
    return runner ? this.reportOf(runner) : offReport();
  }

  /** Run Amble in the Cloud turned off, Web Access off, or the signed-in account changed. */
  revokeAll(reason: SyncConsentRevocation): Promise<void> {
    return this.revoke((consent) => consent.sourceHostId === this.options.hostId, reason);
  }

  revoke(match: (consent: SyncConsent) => boolean, reason: SyncConsentRevocation): Promise<void> {
    return this.revokeFrom(match, reason);
  }

  /** `current` is the runner whose own tick is revoking; it is stopped without awaiting itself. */
  private async revokeFrom(
    match: (consent: SyncConsent) => boolean,
    reason: SyncConsentRevocation,
    current?: Runner,
  ): Promise<void> {
    // Stop first so no in-flight egress continues while the record is removed.
    // Deleting the current Map entry during iteration is safe.
    for (const runner of this.runners.values())
      if (match(runner.consent)) await this.stopRunner(runner, runner !== current);
    const revoked = await this.options.consents.revoke(match, reason);
    // Every revoke path also revokes the control-side grant, not only the local record.
    for (const consent of revoked) await this.options.grants?.release?.(consent);
  }

  async close(): Promise<void> {
    this.closed = true;
    await Promise.allSettled([...this.runners.values()].map((runner) => this.stopRunner(runner)));
    // A tick that revoked its own runner is no longer in `runners` but may still be writing.
    await Promise.allSettled([...this.ticks]);
  }

  private runnerFor(workspaceId: string, cloudComputerId?: string): Runner | undefined {
    for (const runner of this.runners.values())
      if (
        runner.consent.workspaceId === workspaceId &&
        (cloudComputerId === undefined || runner.consent.cloudComputerId === cloudComputerId)
      )
        return runner;
    return undefined;
  }

  private startRunner(consent: SyncConsent): Runner {
    const runner: Runner = {
      consent,
      state: "starting",
      code: null,
      lastVerifiedSync: null,
      syncedFiles: 0,
      syncedBytes: 0,
      notSynced: [],
      conflicts: [],
      pendingReturn: null,
      reviewedReturn: null,
      fingerprint: null,
      dirty: true,
      running: null,
      lastTickAt: 0,
      stopped: false,
    };
    this.runners.set(consent.consentId, runner);
    runner.reconcile = setInterval(() => {
      runner.dirty = true;
      this.schedule(runner, 0);
    }, this.timings.reconcileMs);
    runner.reconcile.unref?.();
    this.schedule(runner, 0);
    return runner;
  }

  private async stopRunner(runner: Runner, awaitRunning = true): Promise<void> {
    runner.stopped = true;
    if (this.runners.get(runner.consent.consentId) === runner)
      this.runners.delete(runner.consent.consentId);
    if (runner.timer) clearTimeout(runner.timer);
    if (runner.reconcile) clearInterval(runner.reconcile);
    const unwatch = runner.unwatch;
    runner.unwatch = undefined;
    if (awaitRunning) await runner.running?.catch(() => undefined);
    await unwatch?.();
  }

  private schedule(runner: Runner, delayMs: number): void {
    if (runner.stopped || this.closed) return;
    if (runner.timer) clearTimeout(runner.timer);
    const spacing = runner.lastTickAt + this.timings.minIntervalMs - this.now();
    runner.timer = setTimeout(
      () => {
        runner.timer = undefined;
        if (runner.running) {
          runner.dirty = true; // The running tick reschedules when it sees this.
          return;
        }
        const running = this.tick(runner).finally(() => {
          runner.running = null;
        });
        runner.running = running;
        this.ticks.add(running);
        const forget = () => this.ticks.delete(running);
        void running.then(forget, forget);
      },
      Math.max(delayMs, spacing, 0),
    );
    runner.timer.unref?.();
  }

  private onChange(runner: Runner): void {
    runner.dirty = true;
    if (runner.state === "up_to_date") runner.state = "syncing";
    this.schedule(runner, this.timings.debounceMs);
  }

  private async tick(runner: Runner): Promise<void> {
    runner.lastTickAt = this.now();
    runner.dirty = false;
    let retry = false;
    try {
      retry = await this.sync(runner);
    } catch (error) {
      retry = true;
      this.applyError(runner, error);
    }
    if (runner.stopped) return;
    if (retry && runner.state === "over_limit" && runner.code === CHECKPOINT_CODES.STORAGE_LIMIT)
      this.schedule(runner, this.timings.quotaRetryMs);
    else if (runner.dirty) this.schedule(runner, this.timings.debounceMs);
    else if (retry) this.schedule(runner, this.timings.retryMs);
  }

  private applyError(runner: Runner, error: unknown): void {
    const code = error instanceof CloudCheckpointError ? error.code : CHECKPOINT_CODES.UNAVAILABLE;
    runner.code = code;
    runner.lastVerifiedSync = null;
    if (code === CHECKPOINT_CODES.DENIED) runner.state = "unavailable";
    else if (code === CHECKPOINT_CODES.STORAGE_LIMIT) runner.state = "over_limit";
    else if (code === CHECKPOINT_CODES.CONFLICT) {
      runner.state = "syncing"; // A file changed during capture; the next pass retries.
      runner.dirty = true;
    } else runner.state = "paused";
  }

  /** Returns true when the runner should retry on the slow cadence. */
  private async sync(runner: Runner): Promise<boolean> {
    const consent = runner.consent;
    if (!this.options.webAccessEnabled()) {
      await this.revokeFrom(
        (entry) => entry.sourceHostId === this.options.hostId,
        "web_access_off",
        runner,
      );
      return false;
    }
    if (this.options.cloudSwitchEnabled && !this.cloudSwitch()) {
      await this.revokeFrom(
        (entry) => entry.sourceHostId === this.options.hostId,
        "switch_off",
        runner,
      );
      return false;
    }
    if (this.options.signedInAccountId) {
      const signedIn = this.signedInAccount();
      if (signedIn === undefined) {
        // Startup before the desktop re-binds, or unreadable storage. The grant is
        // retained and no bytes move; a later pass resumes once proof is available.
        runner.state = "paused";
        runner.code = CHECKPOINT_CODES.UNAVAILABLE;
        runner.lastVerifiedSync = null;
        return true;
      }
      if (signedIn !== consent.accountPrincipalId) {
        // Revokes every consent bound to another account, so sign-out cannot leave one running.
        await this.revokeFrom(
          (entry) =>
            entry.sourceHostId === this.options.hostId && entry.accountPrincipalId !== signedIn,
          "account_changed",
          runner,
        );
        return false;
      }
    }
    const workspace = await this.options.resolveWorkspace(consent.workspaceId);
    if (!workspace || workspace.projectId !== consent.projectId) {
      await this.revokeFrom(
        (entry) => entry.consentId === consent.consentId,
        "project_removed",
        runner,
      );
      return false;
    }
    if (!this.options.grants) {
      runner.state = "unavailable";
      runner.code = CHECKPOINT_CODES.UNAVAILABLE;
      runner.lastVerifiedSync = null;
      return true;
    }
    const grant = await this.options.grants.resolve(consent);
    if (runner.stopped) return false;
    if (!grant) {
      runner.state = "unavailable";
      runner.code = CHECKPOINT_CODES.DENIED;
      runner.lastVerifiedSync = null;
      return true;
    }
    const scope = scopeOf(grant.scope);
    if (scope.principalId !== consent.accountPrincipalId) {
      await this.revokeFrom(
        (entry) => entry.consentId === consent.consentId,
        "account_changed",
        runner,
      );
      return false;
    }
    if (scope.cloudComputerId !== consent.cloudComputerId) {
      await this.revokeFrom(
        (entry) => entry.consentId === consent.consentId,
        "cloud_computer_changed",
        runner,
      );
      return false;
    }
    await this.ensureWatching(runner, workspace.root);
    const service = this.serviceFor(runner, workspace, grant);
    try {
      if (runner.state === "conflicts") return false; // Waits for review, then resume().
      if (!(await this.returnFirst(runner, service, scope))) return false;
      return await this.push(runner, service, scope, workspace.root);
    } finally {
      await service.close();
    }
  }

  private serviceFor(
    runner: Runner,
    workspace: ProjectSyncWorkspace,
    grant: ProjectSyncGrant,
  ): CloudWorkspaceCheckpointService {
    const live = async () => {
      if (runner.stopped || this.closed || !this.options.webAccessEnabled()) return false;
      const current = await this.options.resolveWorkspace(runner.consent.workspaceId);
      return (
        !!current &&
        current.projectId === workspace.projectId &&
        current.root === workspace.root &&
        current.revision === workspace.revision &&
        !runner.stopped &&
        this.options.webAccessEnabled()
      );
    };
    const resolveRoot = async () => {
      if (!(await live())) fail(CHECKPOINT_CODES.DENIED);
      return workspace.root;
    };
    const hostAcquire = this.options.acquireRestoreAuthority;
    const consent = runner.consent;
    const acquire =
      grant.acquireRestoreAuthority?.bind(grant) ??
      (hostAcquire ? () => hostAcquire.call(this.options, consent) : undefined);
    return new CloudWorkspaceCheckpointService({
      filesystem:
        this.options.createFilesystem?.(resolveRoot) ??
        createProjectCheckpointFilesystem({ resolveRoot }),
      store: this.options.store,
      transport: grant.transport,
      now: this.options.now,
      authorize: async (_scope, operation) =>
        (await live()) &&
        (operation === "read" || operation === "capture" || (await grant.authorize(operation))),
      ...(acquire
        ? {
            acquireRestoreAuthority: async () => {
              if (!(await live())) return null;
              const authority = await acquire();
              if (!authority) return null;
              return {
                signal: authority.signal,
                current: () =>
                  !runner.stopped &&
                  !this.closed &&
                  this.options.webAccessEnabled() &&
                  authority.current(),
                dispose: () => authority.dispose(),
              };
            },
          }
        : {}),
    });
  }

  /** A cloud return newer than this host's departure is applied before any outward push. */
  private async returnFirst(
    runner: Runner,
    service: CloudWorkspaceCheckpointService,
    scope: CheckpointScope,
  ): Promise<boolean> {
    const consent = runner.consent;
    if (!consent.departureRevision) return true; // Nothing has left this host yet.
    const latest = await service.getLatest(scope);
    if (
      !latest ||
      latest.revision === consent.departureRevision ||
      latest.revision === consent.returnRevision
    )
      return true;
    runner.state = "syncing";
    const outcome = await service
      .syncReturn(scope, {
        departureRevision: consent.departureRevision,
        returnRevision: latest.revision,
      })
      .catch((error: unknown) => {
        // A return that does not parent this departure, or a missing restore proof, is kept
        // for the explicit review owner instead of being pushed over.
        if (
          error instanceof CloudCheckpointError &&
          (error.code === CHECKPOINT_CODES.CONFLICT || error.code === CHECKPOINT_CODES.UNAVAILABLE)
        )
          return { error: error.code };
        throw error;
      });
    if (runner.stopped) return false;
    if ("error" in outcome) {
      runner.state = "conflicts";
      runner.code = outcome.error;
      runner.pendingReturn = latest.revision;
      runner.reviewedReturn = null;
      runner.conflicts = [];
      runner.lastVerifiedSync = null;
      return false;
    }
    const result = outcome.result;
    if (result.status !== "applied") {
      runner.state = "conflicts";
      runner.code = result.code ?? CHECKPOINT_CODES.CONFLICT;
      runner.pendingReturn = latest.revision;
      runner.reviewedReturn = null;
      runner.conflicts = [...result.conflicts, ...result.failed].slice(0, 1000);
      runner.lastVerifiedSync = null;
      return false;
    }
    const updated = await this.options.consents.record(consent.consentId, {
      returnRevision: latest.revision,
    });
    if (!updated) return false;
    runner.consent = updated;
    runner.dirty = true; // Applied files change the local tree; push parents the return next.
    return true;
  }

  private async push(
    runner: Runner,
    service: CloudWorkspaceCheckpointService,
    scope: CheckpointScope,
    root: string,
  ): Promise<boolean> {
    const scan = await (this.options.scan ?? ((value) => scanProjectFiles({ root: value })))(root);
    if (runner.stopped) return false;
    runner.notSynced = [...scan.notSynced];
    if (scan.overLimit) {
      // Never partially synchronize a project while implying it is complete.
      runner.state = "over_limit";
      runner.code = CHECKPOINT_CODES.STORAGE_LIMIT;
      runner.lastVerifiedSync = null;
      return true;
    }
    const present = new Set(scan.files.map((file) => file.path));
    const consent = runner.consent;
    const deletedPaths = consent.syncedPaths.filter((path) => !present.has(path));
    const result = await service.syncSnapshot(scope, {
      paths: scan.files.map((file) => file.path),
      deletedPaths,
      parentRevision: consent.returnRevision ?? consent.departureRevision,
      // Without a receipt (fresh runner, restart or a pause that cleared it), re-upload the
      // unchanged snapshot so "up to date" is backed by an acknowledged receipt again.
      previousFingerprint: runner.lastVerifiedSync ? runner.fingerprint : null,
    });
    if (runner.stopped) return false;
    runner.notSynced.push(...result.blocked.map((path) => ({ path, reason: "blocked" as const })));
    if (result.status === "empty") {
      // Verified by this host: zero eligible files. There is no receipt to report.
      runner.state = "up_to_date";
      runner.code = null;
      runner.syncedFiles = 0;
      runner.syncedBytes = 0;
      return false;
    }
    if (result.status === "uploaded") {
      const updated = await this.options.consents.record(consent.consentId, {
        departureRevision: result.receipt.revision,
        returnRevision: null,
        syncedPaths: result.syncedPaths,
      });
      if (!updated) return false;
      runner.consent = updated;
      runner.syncedFiles = result.files;
      runner.syncedBytes = result.bytes;
      runner.lastVerifiedSync = result.receipt;
    }
    runner.fingerprint = result.fingerprint;
    runner.code = null;
    // An edit that arrived during this pass makes the receipt stale until the next pass.
    runner.state = runner.dirty || !runner.lastVerifiedSync ? "syncing" : "up_to_date";
    if (!runner.lastVerifiedSync) runner.dirty = true;
    return false;
  }

  private async ensureWatching(runner: Runner, root: string): Promise<void> {
    if (!this.options.watch || runner.watchedRoot === root) return;
    const previous = runner.unwatch;
    runner.unwatch = undefined;
    await previous?.();
    const unwatch = await this.options.watch(root, () => this.onChange(runner));
    if (runner.stopped) {
      await unwatch();
      return;
    }
    runner.unwatch = unwatch;
    runner.watchedRoot = root;
  }

  private reportOf(runner: Runner): ProjectSyncReport {
    const counts = { excluded: 0, secret: 0, oversized: 0, blocked: 0, overLimit: 0, other: 0 };
    for (const entry of runner.notSynced) {
      if (entry.reason === "excluded") counts.excluded++;
      else if (entry.reason === "secret") counts.secret++;
      else if (entry.reason === "oversized") counts.oversized++;
      else if (entry.reason === "blocked") counts.blocked++;
      else if (entry.reason === "over_limit") counts.overLimit++;
      else counts.other++;
    }
    return {
      state: runner.state,
      code: runner.code,
      consent: {
        consentId: runner.consent.consentId,
        projectId: runner.consent.projectId,
        workspaceId: runner.consent.workspaceId,
        cloudComputerId: runner.consent.cloudComputerId,
        createdAt: runner.consent.createdAt,
      },
      lastVerifiedSync: runner.state === "up_to_date" ? runner.lastVerifiedSync : null,
      syncedFiles: runner.syncedFiles,
      syncedBytes: runner.syncedBytes,
      notSynced: {
        total: runner.notSynced.length,
        ...counts,
        entries: runner.notSynced.slice(0, MAX_REPORTED_ENTRIES),
      },
      returnRevision: runner.pendingReturn,
      conflicts: runner.conflicts,
    };
  }
}

export interface ProjectSyncMutationSource<Mutation> {
  subscribeToMutations(listener: (mutation: Mutation) => void): () => void;
}

/**
 * Background restore proof for one consented project: retired by any registry mutation of
 * that project or workspace, Web Access turning off, or consent revocation (`current`).
 * The filesystem gateway still applies its own revision fence to every write.
 */
export function createRegistryRestoreAuthority(input: {
  projects: ProjectSyncMutationSource<{ projectId: string }>;
  workspaces: ProjectSyncMutationSource<{ workspaceId: string }>;
  projectId: string;
  workspaceId: string;
  current(): boolean;
}): CheckpointRestoreAuthority {
  const retired = new AbortController();
  const retire = () => retired.abort();
  const subscriptions = [
    input.projects.subscribeToMutations((mutation) => {
      if (mutation.projectId === input.projectId) retire();
    }),
    input.workspaces.subscribeToMutations((mutation) => {
      if (mutation.workspaceId === input.workspaceId) retire();
    }),
  ];
  return {
    signal: retired.signal,
    current: () => {
      try {
        if (!retired.signal.aborted && input.current() === true) return true;
      } catch {
        /* A throwing owner check is a withdrawn grant. */
      }
      retire();
      return false;
    },
    dispose: () => {
      retire();
      for (const unsubscribe of subscriptions.splice(0)) {
        try {
          unsubscribe();
        } catch {
          /* Withdrawal must not reopen a retired grant. */
        }
      }
    },
  };
}

function offReport(): ProjectSyncReport {
  return {
    state: "off",
    code: null,
    consent: null,
    lastVerifiedSync: null,
    syncedFiles: 0,
    syncedBytes: 0,
    notSynced: {
      total: 0,
      excluded: 0,
      secret: 0,
      oversized: 0,
      blocked: 0,
      overLimit: 0,
      other: 0,
      entries: [],
    },
    returnRevision: null,
    conflicts: [],
  };
}
