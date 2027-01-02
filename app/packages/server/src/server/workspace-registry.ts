// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { constants as fsConstants, promises as fs } from "node:fs";
import { randomUUID } from "node:crypto";
import { basename, dirname } from "node:path";

import type { Logger } from "pino";
import { z } from "zod";

import {
  GitToolsBranchProtectionSchema,
  GitToolsFullRefSchema,
  GitToolsRemoteProtectionDecisionSchema,
  GitToolsRemoteProtectionKeySchema,
  type GitToolsRemoteProtectionDecision,
  type GitToolsRemoteProtectionKey,
  GitToolsRemoteTagProtectionDecisionSchema,
  GitToolsRemoteTagProtectionKeySchema,
  type GitToolsRemoteTagProtectionDecision,
  type GitToolsRemoteTagProtectionKey,
} from "@getpaseo/protocol/git-tools";

import {
  existsWorkspaceRegistryOnDisk,
  loadWorkspaceRecords,
  readRegistryRecordsFile,
  type StoredRecords,
  WorkspaceRegistryStorageError,
} from "./workspace-registry-storage.js";
import { writeJsonFileAtomic, type AtomicWriteOptions } from "./atomic-file.js";
import { fileSignature, type RecordDatabase } from "./record-database/index.js";
import { applyRecordPatch } from "./record-patch.js";
import { areEquivalentPaths } from "../utils/path.js";
import {
  generateProjectId,
  type PersistedProjectKind,
  type PersistedWorkspaceKind,
} from "./workspace-registry-model.js";
import type { UntrustedWorkspaceSource } from "./workspace-automation-gate.js";
import { ProjectRemoteTagPolicy } from "./workspace-registry-tag-policy.js";

const UntrustedWorkspaceSourceSchema = z.object({
  kind: z.literal("change_request"),
  forge: z.string(),
  number: z.number().int().positive(),
  headRepository: z.string(),
});

export interface ProjectRemoteTagProtectionUpdate extends Omit<
  ProjectRemoteProtectionUpdate,
  "key"
> {
  key: GitToolsRemoteTagProtectionKey;
}

// Private host storage. Repository configuration and ordinary record writes cannot set it.
const ProjectGitPolicyEntrySchema = z
  .object({
    ref: GitToolsFullRefSchema.refine((ref) => ref.startsWith("refs/heads/")),
    status: GitToolsBranchProtectionSchema.shape.status.exclude(["unknown"]),
  })
  .strict();
const ProjectGitPolicyEntriesSchema = z
  .array(ProjectGitPolicyEntrySchema)
  .max(1000)
  .refine((entries) => new Set(entries.map((entry) => entry.ref)).size === entries.length);
const StoredProjectGitPolicySchema = z
  .object({
    version: z.literal(1),
    revision: z.string().min(1).max(160),
    entries: ProjectGitPolicyEntriesSchema,
  })
  .strict();
export type StoredProjectGitPolicy = z.infer<typeof StoredProjectGitPolicySchema>;
export type ProjectGitPolicyEntry = z.infer<typeof ProjectGitPolicyEntrySchema>;
export interface ProjectGitPolicyUpdate {
  projectId: string;
  rootPath: string;
  expectedRevision: string | null;
  entries: readonly ProjectGitPolicyEntry[];
  /** Trusted Session Owner admission; storage itself does not grant authority. */
  authorize: () => Promise<void>;
}

export interface ProjectRemoteProtectionUpdate {
  projectId: string;
  rootPath: string;
  key: GitToolsRemoteProtectionKey;
  expectedRevision: string | null;
  status: GitToolsRemoteProtectionDecision["status"];
  authorize: () => Promise<void>;
}

function remoteProtectionKey(key: GitToolsRemoteProtectionKey): string {
  return JSON.stringify([key.remote, key.destinationIdentity, key.ref]);
}

const RemoteProtectionDecisionsSchema = z
  .array(GitToolsRemoteProtectionDecisionSchema)
  .max(1000)
  .refine((entries) => new Set(entries.map(remoteProtectionKey)).size === entries.length);

function policyFailure(reason: string): never {
  throw new Error(`GIT_TOOLS_PROJECT_POLICY_${reason}`);
}
function policyUnknown(): never {
  throw new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
}

const PersistedProjectRecordSchema = z.object({
  projectId: z.string(),
  rootPath: z.string(),
  kind: z.enum(["git", "non_git"]),
  displayName: z.string(),
  // COMPAT(projectKey): added in v0.2.4 on 2026-07-28; remove optional after 2027-01-28.
  projectKey: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  // User-set override layered over the derived displayName. Reconciliation
  // never touches this. Null means "use the derived name". Added for #987.
  customName: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  // Identifies the project's stored custom icon; null means automatic.
  customIconRevision: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  gitPolicy: StoredProjectGitPolicySchema.optional(),
  remoteProtection: RemoteProtectionDecisionsSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  archivedAt: z.string().nullable(),
});

// Persisted JSON records treat `null` and omission identically for optional and defaulted fields.
function nullishOptional<TSchema extends z.ZodType>(schema: TSchema) {
  return schema
    .nullable()
    .transform((value): z.output<TSchema> | undefined => value ?? undefined)
    .optional();
}

function nullishDefault<TSchema extends z.ZodType>(
  schema: TSchema,
  fallback: () => z.output<TSchema>,
) {
  return schema
    .nullable()
    .optional()
    .transform((value): z.output<TSchema> => value ?? fallback());
}

const PersistedWorkspaceRecordSchema = z.object({
  parentWorkspaceId: nullishOptional(z.string()),
  workspaceId: z.string(),
  projectId: z.string().nullable(),
  cwd: z.string(),
  kind: z.enum(["local_checkout", "worktree", "directory"]),
  displayName: z.string(),
  // User-set title layered over the derived displayName. In Model B the title is
  // the workspace identity; branch/directory are backing metadata. Reconciliation
  // never touches this. Null means "use the derived displayName".
  title: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  // The worktree's git branch. Decoupled from displayName/title by construction:
  // displayName holds the human name (title), branch holds the git branch. Only
  // worktree workspaces carry a branch; directory/local_checkout leave it null.
  branch: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  head: nullishOptional(z.string()),
  // Exact checkout/worktree root backing cwd. This differs from cwd when the
  // selected project is a subdirectory inside a repository. Persist it so
  // archive and recovery do not need the directory to still exist in order to
  // recover placement.
  worktreeRoot: z.string().nullable().default(null),
  // Current base preserved across worktree deletion and restore. New branch-off
  // workspaces store the resolved ref (e.g. refs/remotes/upstream/main); legacy and
  // PR checkout records may contain a bare branch name. Null means no recorded base.
  baseBranch: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  isPaseoOwnedWorktree: nullishDefault(z.boolean(), () => false),
  isPaseoOwnedDirectory: nullishDefault(z.boolean(), () => false),
  mainRepoRoot: z.string().nullable().default(null),
  worktreeManagerPluginId: nullishOptional(z.string().min(1)),
  createdAt: z.string(),
  updatedAt: z.string(),
  archivedAt: z.string().nullable(),
  // COMPAT(autoArchivedChangeRequestUrl): added in v0.2.6, remove optional parsing after 2027-01-31.
  // Records the merged change request whose automatic archive was consumed.
  autoArchivedChangeRequestUrl: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  pinnedAt: z
    .string()
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  labels: nullishOptional(z.array(z.string())),
  // Plugin-owned data. Amble stores it and never reads a key.
  metadata: nullishDefault(z.record(z.string(), z.custom<JsonValue>()), () => ({})),
  untrustedSource: nullishOptional(UntrustedWorkspaceSourceSchema),
  // Set when the record was archived as a stale duplicate of another record (see
  // workspace-registry-dedupe.ts). The archived record stays resolvable by id; this names
  // the record that took over. Ignored once the record is restored (archivedAt cleared).
  supersededByWorkspaceId: z.string().nullable().optional(),
  // Public discovery visibility. Contents retain their ordinary lifecycle.
  background: nullishDefault(z.boolean(), () => false),
  // Why the host created this workspace, when a host-owned flow created it.
  // Absent for a workspace a person created and for records that predate this
  // field, so cleanup never labels those. Host-only; not part of the workspace
  // descriptor sent to clients.
  origin: nullishOptional(z.enum(["bot-run", "automation-run"])),
});

export type PersistedProjectRecord = z.infer<typeof PersistedProjectRecordSchema>;
export type PersistedWorkspaceRecord = z.infer<typeof PersistedWorkspaceRecordSchema>;

export interface WorkspaceMutation {
  kind: "upsert" | "archive" | "remove";
  workspaceId: string;
  workspace: PersistedWorkspaceRecord | null;
  expectsInitialAgent?: boolean;
}

export interface ProjectMutationContext {
  /** Current caller/project authority, rechecked after queueing and at the atomic commit. */
  assertCurrent?(): void;
}

export interface WorkspaceMutationContext extends ProjectMutationContext {
  expectsInitialAgent?: boolean;
  publish?: boolean;
  deferToken?: symbol;
}

export interface WorkspaceArchiveContext extends ProjectMutationContext {
  autoArchivedChangeRequestUrl?: string;
  head?: string;
}

export interface ProjectMutation {
  kind: "upsert" | "archive" | "remove";
  projectId: string;
  project: PersistedProjectRecord | null;
}

/** Host-only retained proof; synchronous checks perform no filesystem work. */
export interface RegistryPlacementGuard<TRecord> {
  readonly record: Readonly<TRecord>;
  assertCurrent(): void;
}

export interface ProjectRegistry {
  initialize(): Promise<void>;
  existsOnDisk(): Promise<boolean>;
  list(): Promise<PersistedProjectRecord[]>;
  get(projectId: string): Promise<PersistedProjectRecord | null>;
  /** Durable authority requires this proof; a legacy registry's absence grants nothing. */
  capturePlacement?(projectId: string): Promise<RegistryPlacementGuard<PersistedProjectRecord>>;
  getOrCreateActiveByRoot(input: {
    rootPath: string;
    kind: PersistedProjectKind;
    displayName: string;
    projectKey?: string;
    timestamp: string;
  }): Promise<PersistedProjectRecord>;
  upsert(record: PersistedProjectRecord, context?: ProjectMutationContext): Promise<void>;
  update(
    projectId: string,
    updater: (record: PersistedProjectRecord) => PersistedProjectRecord,
  ): Promise<PersistedProjectRecord | null>;
  archive(projectId: string, archivedAt: string): Promise<void>;
  remove(projectId: string): Promise<void>;
  /** Optional for legacy registries; absence never grants an unprotected default. */
  readGitPolicy?(projectId: string, rootPath: string): Promise<StoredProjectGitPolicy | null>;
  compareAndSetGitPolicy?(input: ProjectGitPolicyUpdate): Promise<StoredProjectGitPolicy>;
  readRemoteProtection?(
    projectId: string,
    rootPath: string,
    key: GitToolsRemoteProtectionKey,
  ): Promise<GitToolsRemoteProtectionDecision | null>;
  compareAndSetRemoteProtection?(
    input: ProjectRemoteProtectionUpdate,
  ): Promise<GitToolsRemoteProtectionDecision>;
  readRemoteTagProtection?(
    projectId: string,
    rootPath: string,
    key: GitToolsRemoteTagProtectionKey,
  ): Promise<GitToolsRemoteTagProtectionDecision | null>;
  compareAndSetRemoteTagProtection?(
    input: ProjectRemoteTagProtectionUpdate,
  ): Promise<GitToolsRemoteTagProtectionDecision>;
  /** Central lifecycle seam for daemon-global project observers. */
  subscribeToMutations?(listener: (mutation: ProjectMutation) => void | Promise<void>): () => void;
}

export interface WorkspaceRegistry {
  initialize(): Promise<void>;
  existsOnDisk(): Promise<boolean>;
  listAll(): Promise<PersistedWorkspaceRecord[]>;
  listActive(): Promise<PersistedWorkspaceRecord[]>;
  /** True when the file holds records these lists leave out. Optional for legacy registries. */
  hasSkippedRecords?(): Promise<boolean>;
  get(workspaceId: string): Promise<PersistedWorkspaceRecord | null>;
  /** Invalidated before a placement-changing write, including held or uncertain writes. */
  capturePlacement?(workspaceId: string): Promise<RegistryPlacementGuard<PersistedWorkspaceRecord>>;
  peekSync?(workspaceId: string): PersistedWorkspaceRecord | null | undefined;
  update(
    workspaceId: string,
    updater: (record: PersistedWorkspaceRecord) => PersistedWorkspaceRecord,
  ): Promise<PersistedWorkspaceRecord | null>;
  upsert(record: PersistedWorkspaceRecord, context?: WorkspaceMutationContext): Promise<void>;
  /**
   * Hold `workspace_update` broadcasts for an already-active workspace until `publishUpsert`
   * releases `token`, without hiding the workspace from `WorkspaceDirectory` reads.
   */
  deferBroadcast?(workspaceId: string, token: symbol): void;
  /** Broadcast a previously persisted workspace upsert after dependent state finishes restoring. */
  publishUpsert?(
    record: PersistedWorkspaceRecord,
    context?: Omit<WorkspaceMutationContext, "publish">,
  ): Promise<void>;
  /** True while an unarchive persisted the workspace record with `publish: false` and has not published yet. */
  isPublicationDeferred?(workspaceId: string): boolean;
  /** True while `workspace_update` broadcasts are held (either deferred publication or deferred broadcast). */
  isBroadcastDeferred?(workspaceId: string): boolean;
  /**
   * Resolves once any in-flight deferred or settling publication for `workspaceId` completes.
   * Returns true if this call waited on an active publication barrier.
   */
  waitForDeferredPublication?(workspaceId: string): Promise<boolean>;
  archive(
    workspaceId: string,
    archivedAt: string,
    context?: WorkspaceArchiveContext,
  ): Promise<boolean>;
  remove(workspaceId: string): Promise<void>;
  /**
   * Archives stale duplicate records in one write, recording the record that took over
   * each. Only active duplicates whose replacement is also active are touched. Returns
   * the records that were archived.
   */
  archiveSupersededDuplicates?(
    entries: ReadonlyArray<{ workspaceId: string; supersededByWorkspaceId: string }>,
    archivedAt: string,
  ): Promise<PersistedWorkspaceRecord[]>;
  /**
   * Follows `supersededByWorkspaceId` from an archived duplicate to the active record
   * that replaced it. Returns the id unchanged when the record is active, unknown, or
   * not a superseded duplicate.
   */
  resolveSupersededWorkspaceId?(workspaceId: string): Promise<string>;
  /** Central lifecycle seam for daemon-global workspace observers. */
  subscribeToMutations?(
    listener: (mutation: WorkspaceMutation) => void | Promise<void>,
  ): () => void;
  /** Runs while a deferred workspace unarchive is still hidden so sessions can flush dependent agent updates first. */
  subscribeBeforePublish?(listener: (workspaceId: string) => void | Promise<void>): () => void;
}

type RegistryRecord = PersistedProjectRecord | PersistedWorkspaceRecord;

const UNPARSED_SUFFIX = "-unparsed";

function placementIdentity(record: RegistryRecord | undefined): string {
  if (!record) return "missing";
  return "workspaceId" in record
    ? JSON.stringify([
        record.workspaceId,
        record.projectId,
        record.cwd,
        record.archivedAt,
        record.untrustedSource,
      ])
    : JSON.stringify([record.projectId, record.rootPath, record.archivedAt]);
}

class FileBackedRegistry<TRecord extends RegistryRecord> {
  protected readonly filePath: string;
  protected readonly logger: Logger;
  private readonly schema: z.ZodType<TRecord, unknown>;
  private readonly getId: (record: TRecord) => string;
  private readonly activeIds = new Set<string>();
  private loaded = false;
  private loading: Promise<void> | null = null;
  private readError: unknown = null;
  /** Some of the file could not be parsed; copy it aside before the first write replaces it. */
  private damaged = false;
  /** The file as a whole could not be parsed, so its copy is the only trace of its records. */
  private unparsed = false;
  /** An earlier run replaced a file it could not parse, and that copy is still there. */
  private replacedUnparsed = false;
  /** Entries that failed the schema, written back as they were so no write loses them. */
  private skipped: unknown[] = [];
  private readonly cache = new Map<string, TRecord>();
  private mutationQueue: Promise<void> = Promise.resolve();
  private mutationsBlockedUntilRestart = false;
  private readonly placementEpochs = new Map<string, number>();
  private readonly pendingPlacements = new Set<string>();
  private readonly uncertainPlacements = new Set<string>();
  protected readonly writeRecords: (
    filePath: string,
    records: readonly TRecord[],
    options?: AtomicWriteOptions,
  ) => Promise<void>;

  constructor(options: {
    filePath: string;
    logger: Logger;
    schema: z.ZodType<TRecord, unknown>;
    getId: (record: TRecord) => string;
    component: string;
    writeRecords?: (
      filePath: string,
      records: readonly TRecord[],
      options?: AtomicWriteOptions,
    ) => Promise<void>;
  }) {
    this.filePath = options.filePath;
    this.schema = options.schema;
    this.getId = options.getId;
    this.logger = options.logger.child({
      module: "workspace-registry",
      component: options.component,
    });
    this.writeRecords = options.writeRecords ?? writeJsonFileAtomic;
  }

  async initialize(): Promise<void> {
    await this.load();
  }

  async existsOnDisk(): Promise<boolean> {
    try {
      await fs.access(this.filePath);
      return true;
    } catch {
      return false;
    }
  }

  async listAll(): Promise<TRecord[]> {
    await this.load();
    return Array.from(this.cache.values());
  }

  /** The lists may be missing records, so absence from them does not prove a record is gone. */
  async hasSkippedRecords(): Promise<boolean> {
    await this.load();
    return !this.loaded || this.skipped.length > 0 || this.unparsed || this.replacedUnparsed;
  }

  async listActive(): Promise<TRecord[]> {
    await this.load();
    return Array.from(this.activeIds, (id) => this.cache.get(id)!);
  }

  async get(id: string): Promise<TRecord | null> {
    await this.load();
    return this.cache.get(id) ?? null;
  }

  peekSync(id: string): TRecord | null | undefined {
    return this.loaded ? (this.cache.get(id) ?? null) : undefined;
  }

  async capturePlacement(id: string): Promise<RegistryPlacementGuard<TRecord>> {
    await this.load();
    const record = this.cache.get(id);
    if (!record || record.archivedAt) throw new Error("DEVELOPER_ACCESS_DENIED");
    const identity = placementIdentity(record);
    const epoch = this.placementEpochs.get(id) ?? 0;
    const assertCurrent = () => {
      if (
        this.mutationsBlockedUntilRestart ||
        this.pendingPlacements.has(id) ||
        this.uncertainPlacements.has(id) ||
        (this.placementEpochs.get(id) ?? 0) !== epoch ||
        placementIdentity(this.cache.get(id)) !== identity
      )
        throw new Error("DEVELOPER_ACCESS_DENIED");
    };
    assertCurrent();
    return Object.freeze({ record: structuredClone(record), assertCurrent });
  }

  private stagePlacementChanges(
    staged: ReadonlyMap<string, TRecord>,
  ): (committed: boolean) => void {
    const changed = [...new Set([...this.cache.keys(), ...staged.keys()])].filter(
      (id) => placementIdentity(this.cache.get(id)) !== placementIdentity(staged.get(id)),
    );
    for (const id of changed) {
      this.placementEpochs.set(id, (this.placementEpochs.get(id) ?? 0) + 1);
      this.pendingPlacements.add(id);
    }
    return (committed) => {
      for (const id of changed) {
        this.pendingPlacements.delete(id);
        if (!committed) this.uncertainPlacements.add(id);
      }
    };
  }

  async upsert(record: TRecord, context?: ProjectMutationContext): Promise<void> {
    const parsed = this.schema.parse(record);
    await this.mutateCache(
      (records) => {
        records.set(this.getId(parsed), parsed);
        return undefined;
      },
      { assertCurrent: context?.assertCurrent },
    );
  }

  async update(id: string, updater: (record: TRecord) => TRecord): Promise<TRecord | null> {
    return this.mutateCache((records) => {
      const existing = records.get(id);
      if (!existing) return null;
      const next = this.schema.parse(updater(existing));
      records.set(id, next);
      return next;
    });
  }

  protected async archiveIfActive(id: string, archivedAt: string): Promise<TRecord | null> {
    return this.mutateCache((records) => {
      const existing = records.get(id);
      if (!existing || existing.archivedAt) return null;
      const next = this.schema.parse({ ...existing, updatedAt: archivedAt, archivedAt });
      records.set(id, next);
      return next;
    });
  }

  async remove(id: string): Promise<void> {
    await this.removeIfPresent(id);
  }

  protected async removeIfPresent(id: string): Promise<TRecord | null> {
    return this.mutateCache((records) => {
      const existing = records.get(id);
      if (!existing) return null;
      records.delete(id);
      return existing;
    });
  }

  /**
   * The records on disk when the registry first loads. A missing file loads empty. Invalid
   * entries are reported beside the valid ones so that no write loses them. A read failure
   * throws. A subclass whose file needs different handling (e.g. the legacy workspace
   * migration) overrides this.
   */
  protected async readStoredRecords(): Promise<StoredRecords<TRecord>> {
    const stored = await readRegistryRecordsFile(this.filePath, this.schema);
    return stored.found ? stored : { records: [], skipped: [], invalid: null, unparsed: false };
  }

  private async load(): Promise<void> {
    if (this.loaded) {
      return;
    }
    // A failed load is retried by the next caller.
    this.loading ??= this.loadFromDisk().finally(() => {
      this.loading = null;
    });
    await this.loading;
  }

  private async loadFromDisk(): Promise<void> {
    this.cache.clear();
    this.skipped = [];
    let stored: StoredRecords<TRecord>;
    try {
      stored = await this.readStoredRecords();
    } catch (error) {
      this.logger.error({ err: error, filePath: this.filePath }, "Failed to load registry file");
      // A failed upgrade to a new file fails loudly; the next caller retries it.
      if (error instanceof WorkspaceRegistryStorageError) throw error;
      // The records may be fine. Stay unloaded so the next call reads again.
      this.readError = error;
      return;
    }
    for (const record of stored.records) this.cache.set(this.getId(record), record);
    this.skipped = stored.skipped;
    if (stored.unparsed) {
      this.logger.error(
        { err: stored.invalid, filePath: this.filePath },
        "Failed to load registry file",
      );
      this.damaged = true;
      this.unparsed = true;
    } else if (stored.skipped.length > 0) {
      this.damaged = true;
      this.logger.error(
        { err: stored.invalid, filePath: this.filePath, skipped: stored.skipped.length },
        "Skipped invalid records in registry file",
      );
    }
    this.replacedUnparsed = await this.hasUnparsedCopy();
    this.rebuildActiveIndex();
    this.loaded = true;
  }

  /** Read from disk so that a replaced file is still known about after a restart. */
  private async hasUnparsedCopy(): Promise<boolean> {
    const prefix = `${basename(this.filePath)}.corrupt-`;
    try {
      const names = await fs.readdir(dirname(this.filePath));
      return names.some((name) => name.startsWith(prefix) && name.endsWith(UNPARSED_SUFFIX));
    } catch (error) {
      // Only a missing directory proves there is no copy.
      return (error as NodeJS.ErrnoException).code !== "ENOENT";
    }
  }

  private async loadForMutation(): Promise<void> {
    await this.load();
    // Writing now would replace records that were never read.
    if (!this.loaded) throw this.readError;
  }

  private async keepDamagedCopy(replacing: boolean): Promise<void> {
    if (!replacing || !this.damaged) return;
    const suffix = this.unparsed ? UNPARSED_SUFFIX : "";
    const copy = `${this.filePath}.corrupt-${Date.now()}${suffix}`;
    await fs.copyFile(this.filePath, copy, fsConstants.COPYFILE_EXCL);
    this.damaged = false;
    this.logger.warn(
      { filePath: this.filePath, copiedTo: copy },
      "Kept a copy of the damaged registry file before replacing it",
    );
  }

  protected async mutateMany(
    updater: (records: ReadonlyMap<string, TRecord>) => readonly TRecord[],
    context?: ProjectMutationContext,
  ): Promise<TRecord[]> {
    return this.mutateCache(
      (records) => {
        const changed = updater(records);
        if (changed.length === 0) return [];
        const parsed = changed.map((record) => this.schema.parse(record));
        for (const record of parsed) records.set(this.getId(record), record);
        return parsed;
      },
      { assertCurrent: context?.assertCurrent },
    );
  }

  protected async mutateCache<TResult>(
    updater: (records: Map<string, TRecord>) => TResult,
    hooks?: {
      forcePersist?: (result: TResult) => boolean;
      beforeWrite?: (records: readonly TRecord[]) => Promise<void>;
      afterWrite?: () => Promise<void>;
      afterCommit?: () => void;
      assertCurrent?: () => void;
    },
  ): Promise<TResult> {
    const previous = this.mutationQueue;
    let release!: () => void;
    this.mutationQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      await this.loadForMutation();
      if (this.mutationsBlockedUntilRestart) {
        throw new Error("Workspace registry mutations are blocked until daemon restart");
      }
      hooks?.assertCurrent?.();
      const staged = new Map(this.cache);
      const result = updater(staged);
      const recordsChanged = !mapsEqual(this.cache, staged);
      if (!recordsChanged && !hooks?.forcePersist?.(result)) return result;
      const records = Array.from(staged.values());
      // Outside the write itself: a failed copy is a known non-commit.
      await this.keepDamagedCopy(recordsChanged);
      const finishPlacement = this.stagePlacementChanges(staged);
      let committed = false;
      try {
        await hooks?.beforeWrite?.(records);
        hooks?.assertCurrent?.();
        if (recordsChanged) await this.persistRecords(records, hooks?.assertCurrent);
        await hooks?.afterWrite?.();
        if (recordsChanged) {
          this.cache.clear();
          for (const [id, record] of staged) this.cache.set(id, record);
        }
        this.rebuildActiveIndex();
        hooks?.afterCommit?.();
        committed = true;
        return result;
      } finally {
        finishPlacement(committed);
      }
    } finally {
      release();
    }
  }

  private rebuildActiveIndex(): void {
    this.activeIds.clear();
    for (const [id, record] of this.cache) if (!record.archivedAt) this.activeIds.add(id);
  }

  private async persistRecords(
    records: readonly TRecord[],
    assertCurrent?: () => void,
  ): Promise<void> {
    const contents = [...records, ...(this.skipped as TRecord[])];
    if (assertCurrent) await this.writeRecords(this.filePath, contents, { assertCurrent });
    else await this.writeRecords(this.filePath, contents);
  }

  protected freezeMutationsUntilRestart(): void {
    this.mutationsBlockedUntilRestart = true;
  }
}

function mapsEqual<TKey, TValue>(left: Map<TKey, TValue>, right: Map<TKey, TValue>): boolean {
  if (left.size !== right.size) return false;
  for (const [key, value] of left) {
    if (right.get(key) !== value) return false;
  }
  return true;
}

export class FileBackedProjectRegistry
  extends FileBackedRegistry<PersistedProjectRecord>
  implements ProjectRegistry
{
  async list(): Promise<PersistedProjectRecord[]> {
    const records = await this.listAll();
    if (this.policyPersistenceUncertain) policyUnknown();
    return records.map((record) => PersistedProjectRecordSchema.parse(record));
  }

  override async get(projectId: string): Promise<PersistedProjectRecord | null> {
    const record = await super.get(projectId);
    if (this.policyPersistenceUncertain) policyUnknown();
    return record ? PersistedProjectRecordSchema.parse(record) : null;
  }

  private allocationQueue: Promise<void> = Promise.resolve();
  private readonly projectIdFactory: () => string;
  private policyPersistenceUncertain = false;
  private readonly mutationListeners = new Set<
    (mutation: {
      kind: "upsert" | "archive" | "remove";
      projectId: string;
      project: PersistedProjectRecord | null;
    }) => void | Promise<void>
  >();

  constructor(
    filePath: string,
    logger: Logger,
    options?: {
      projectIdFactory?: () => string;
      writeRemoteTagPolicy?: (filePath: string, value: unknown) => Promise<void>;
      writeRecords?: (
        filePath: string,
        records: readonly PersistedProjectRecord[],
        options?: AtomicWriteOptions,
      ) => Promise<void>;
    },
  ) {
    super({
      filePath,
      logger,
      schema: PersistedProjectRecordSchema,
      getId: (record) => record.projectId,
      component: "projects",
      writeRecords: options?.writeRecords,
    });
    this.projectIdFactory = options?.projectIdFactory ?? generateProjectId;
    this.remoteTagPolicy = new ProjectRemoteTagPolicy(
      `${filePath}.remote-tag-protection.json`,
      options?.writeRemoteTagPolicy,
    );
  }

  private requirePolicyProject(
    record: PersistedProjectRecord | undefined | null,
    rootPath: string,
  ) {
    if (this.policyPersistenceUncertain) policyUnknown();
    if (
      !record ||
      record.archivedAt !== null ||
      record.kind !== "git" ||
      record.rootPath !== rootPath
    )
      policyFailure("UNAVAILABLE");
    return record;
  }

  async readGitPolicy(projectId: string, rootPath: string): Promise<StoredProjectGitPolicy | null> {
    const record = this.requirePolicyProject(await super.get(projectId), rootPath);
    return record.gitPolicy ? StoredProjectGitPolicySchema.parse(record.gitPolicy) : null;
  }

  private async mutateProjects<TResult>(
    updater: (records: Map<string, PersistedProjectRecord>) => TResult,
    authorize?: () => Promise<void>,
    context?: ProjectMutationContext,
  ): Promise<TResult> {
    let attempted = false;
    let committed = false;
    const assertion: { denied?: { error: unknown } } = {};
    const assertCurrent = context?.assertCurrent
      ? () => {
          try {
            context.assertCurrent?.();
          } catch (error) {
            assertion.denied = { error };
            throw error;
          }
        }
      : undefined;
    try {
      return await this.mutateCache(updater, {
        assertCurrent,
        beforeWrite: async () => {
          await authorize?.();
          attempted = true;
        },
        afterCommit: () => {
          committed = true;
        },
      });
    } catch (error) {
      // This assertion runs before rename, so its own rejection is a known non-commit.
      if (assertion.denied && error === assertion.denied.error) throw error;
      if (attempted) {
        if (!committed) {
          this.policyPersistenceUncertain = true;
          this.freezeMutationsUntilRestart();
        }
        policyUnknown();
      }
      throw error;
    }
  }

  async compareAndSetGitPolicy(input: ProjectGitPolicyUpdate): Promise<StoredProjectGitPolicy> {
    await input.authorize();
    const entries = ProjectGitPolicyEntriesSchema.parse(input.entries);
    const expectedRevision = z.string().min(1).max(160).nullable().parse(input.expectedRevision);
    const { projectId, rootPath, authorize } = input;
    const changed = await this.mutateProjects((records) => {
      const current = this.requirePolicyProject(records.get(projectId), rootPath);
      if ((current.gitPolicy?.revision ?? null) !== expectedRevision) policyFailure("STALE");
      const next = PersistedProjectRecordSchema.parse({
        ...current,
        updatedAt: new Date().toISOString(),
        gitPolicy: { version: 1, revision: randomUUID(), entries },
      });
      records.set(projectId, next);
      return next;
    }, authorize);
    try {
      await this.notifyMutation({
        kind: "upsert",
        projectId,
        project: changed,
      });
      await authorize();
      const current = await this.readGitPolicy(projectId, rootPath);
      if (!current || current.revision !== changed.gitPolicy?.revision) policyUnknown();
      return current;
    } catch {
      policyUnknown();
    }
  }

  private preservePolicy(
    current: PersistedProjectRecord | undefined,
    requested: PersistedProjectRecord,
  ) {
    const next = { ...requested };
    delete next.gitPolicy;
    delete next.remoteProtection;
    if (current?.gitPolicy && current.rootPath === next.rootPath && next.kind === "git") {
      next.gitPolicy = StoredProjectGitPolicySchema.parse(current.gitPolicy);
      // Keep the Owner's decisions, while retiring reviews across archive/restore lifecycles.
      if (current.archivedAt !== next.archivedAt) next.gitPolicy.revision = randomUUID();
    }
    if (current?.remoteProtection && current.rootPath === next.rootPath && next.kind === "git") {
      next.remoteProtection = RemoteProtectionDecisionsSchema.parse(current.remoteProtection);
      if (current.archivedAt !== next.archivedAt)
        next.remoteProtection = next.remoteProtection.map((entry) => ({
          ...entry,
          revision: randomUUID(),
        }));
    }
    return PersistedProjectRecordSchema.parse(next);
  }

  async compareAndSetRemoteProtection(
    input: ProjectRemoteProtectionUpdate,
  ): Promise<GitToolsRemoteProtectionDecision> {
    await input.authorize();
    const key = GitToolsRemoteProtectionKeySchema.parse(input.key);
    const expected = z.string().min(1).max(160).nullable().parse(input.expectedRevision);
    const status = GitToolsBranchProtectionSchema.shape.status
      .exclude(["unknown"])
      .parse(input.status);
    const entry = GitToolsRemoteProtectionDecisionSchema.parse({
      ...key,
      status,
      revision: randomUUID(),
    });
    const changed = await this.mutateProjects((records) => {
      const current = this.requirePolicyProject(records.get(input.projectId), input.rootPath);
      const entries = current.remoteProtection ?? [];
      const found = entries.find(
        (value) => remoteProtectionKey(value) === remoteProtectionKey(key),
      );
      if ((found?.revision ?? null) !== expected) policyFailure("STALE");
      if (!found && entries.length >= 1000) policyFailure("OUTPUT_LIMIT");
      const next = PersistedProjectRecordSchema.parse({
        ...current,
        updatedAt: new Date().toISOString(),
        remoteProtection: [
          ...entries.filter((value) => remoteProtectionKey(value) !== remoteProtectionKey(key)),
          entry,
        ],
      });
      records.set(input.projectId, next);
      return next;
    }, input.authorize);
    try {
      await this.notifyMutation({
        kind: "upsert",
        projectId: input.projectId,
        project: changed,
      });
      await input.authorize();
      const retained = await this.readRemoteProtection(input.projectId, input.rootPath, key);
      if (!retained || retained.revision !== entry.revision) policyUnknown();
      return retained;
    } catch {
      policyUnknown();
    }
  }

  async readRemoteProtection(
    projectId: string,
    rootPath: string,
    input: GitToolsRemoteProtectionKey,
  ) {
    const key = GitToolsRemoteProtectionKeySchema.parse(input);
    const record = this.requirePolicyProject(await super.get(projectId), rootPath);
    const entry = record.remoteProtection?.find(
      (value) => remoteProtectionKey(value) === remoteProtectionKey(key),
    );
    return entry ? GitToolsRemoteProtectionDecisionSchema.parse(entry) : null;
  }

  async getOrCreateActiveByRoot(input: {
    rootPath: string;
    kind: PersistedProjectKind;
    displayName: string;
    projectKey?: string;
    timestamp: string;
  }): Promise<PersistedProjectRecord> {
    const previous = this.allocationQueue;
    let release!: () => void;
    this.allocationQueue = new Promise<void>((resolve) => (release = resolve));
    await previous;
    try {
      const active = (await this.list())
        .filter(
          (project) => !project.archivedAt && areEquivalentPaths(project.rootPath, input.rootPath),
        )
        .sort(
          (left, right) =>
            Date.parse(left.createdAt) - Date.parse(right.createdAt) ||
            left.projectId.localeCompare(right.projectId),
        )[0];
      if (active) {
        if (active.kind === input.kind && active.projectKey === (input.projectKey ?? null))
          return active;
        const refreshed = {
          ...active,
          kind: input.kind,
          projectKey: input.projectKey ?? null,
          updatedAt: input.timestamp,
        };
        await this.upsert(refreshed);
        const retained = await this.get(active.projectId);
        if (!retained) policyFailure("UNAVAILABLE");
        return retained;
      }

      for (;;) {
        const projectId = this.projectIdFactory();
        if (await this.get(projectId)) continue;
        const record = createPersistedProjectRecord({
          projectId,
          rootPath: input.rootPath,
          kind: input.kind,
          displayName: input.displayName,
          projectKey: input.projectKey ?? null,
          createdAt: input.timestamp,
          updatedAt: input.timestamp,
        });
        await this.upsert(record);
        return record;
      }
    } finally {
      release();
    }
  }

  subscribeToMutations(
    listener: (mutation: {
      kind: "upsert" | "archive" | "remove";
      projectId: string;
      project: PersistedProjectRecord | null;
    }) => void | Promise<void>,
  ): () => void {
    this.mutationListeners.add(listener);
    return () => this.mutationListeners.delete(listener);
  }

  override async upsert(
    record: PersistedProjectRecord,
    context?: ProjectMutationContext,
  ): Promise<void> {
    const requested = { ...record };
    delete requested.gitPolicy;
    delete requested.remoteProtection;
    const project = await this.mutateProjects(
      (records) => {
        const next = this.preservePolicy(records.get(requested.projectId), requested);
        records.set(next.projectId, next);
        return next;
      },
      undefined,
      context,
    );
    await this.notifyMutation({ kind: "upsert", projectId: project.projectId, project });
  }

  override async update(
    projectId: string,
    updater: (record: PersistedProjectRecord) => PersistedProjectRecord,
  ): Promise<PersistedProjectRecord | null> {
    const project = await this.mutateProjects((records) => {
      const existing = records.get(projectId);
      if (!existing) return null;
      const next = this.preservePolicy(
        existing,
        updater(PersistedProjectRecordSchema.parse(existing)),
      );
      if (next.projectId !== projectId) policyFailure("INVALID_PROJECT");
      records.set(projectId, next);
      return next;
    });
    if (!project) return null;
    await this.notifyMutation({ kind: "upsert", projectId, project });
    return PersistedProjectRecordSchema.parse(project);
  }

  async archive(projectId: string, archivedAt: string): Promise<void> {
    const project = await this.mutateProjects((records) => {
      const existing = records.get(projectId);
      if (!existing || existing.archivedAt) return null;
      const next = this.preservePolicy(existing, {
        ...existing,
        archivedAt,
        updatedAt: archivedAt,
      });
      records.set(projectId, next);
      return next;
    });
    if (!project) return;
    await this.notifyMutation({ kind: "archive", projectId, project });
  }

  override async remove(projectId: string): Promise<void> {
    const project = await this.mutateProjects((records) => {
      const current = records.get(projectId);
      if (!current) return null;
      records.delete(projectId);
      return current;
    });
    if (!project) return;
    await this.notifyMutation({ kind: "remove", projectId, project: null });
  }

  private async notifyMutation(mutation: {
    kind: "upsert" | "archive" | "remove";
    projectId: string;
    project: PersistedProjectRecord | null;
  }): Promise<void> {
    await Promise.all(
      [...this.mutationListeners].map((listener) =>
        listener({
          ...mutation,
          project: mutation.project ? PersistedProjectRecordSchema.parse(mutation.project) : null,
        }),
      ),
    );
  }

  private readonly remoteTagPolicy: ProjectRemoteTagPolicy;

  async readRemoteTagProtection(
    projectId: string,
    rootPath: string,
    input: GitToolsRemoteTagProtectionKey,
  ) {
    const key = GitToolsRemoteTagProtectionKeySchema.parse(input);
    const record = this.requirePolicyProject(await super.get(projectId), rootPath);
    return this.remoteTagPolicy.read(record, key);
  }

  async compareAndSetRemoteTagProtection(
    input: ProjectRemoteTagProtectionUpdate,
  ): Promise<GitToolsRemoteTagProtectionDecision> {
    await input.authorize();
    const key = GitToolsRemoteTagProtectionKeySchema.parse(input.key);
    const expected = z.string().min(1).max(160).nullable().parse(input.expectedRevision);
    const entry = GitToolsRemoteTagProtectionDecisionSchema.parse({
      ...key,
      status: GitToolsBranchProtectionSchema.shape.status.exclude(["unknown"]).parse(input.status),
      revision: randomUUID(),
    });
    let plan: Awaited<ReturnType<ProjectRemoteTagPolicy["prepare"]>>;
    const changed = await this.mutateCache(
      (records) => this.requirePolicyProject(records.get(input.projectId), input.rootPath),
      {
        forcePersist: () => true,
        beforeWrite: async () => {
          // The project queue binds the current retained record through this single-file write.
          const record = this.requirePolicyProject(
            await super.get(input.projectId),
            input.rootPath,
          );
          plan = await this.remoteTagPolicy.prepare(record, entry, expected);
          await input.authorize();
        },
        afterWrite: () => plan.write(),
        afterCommit: () => plan.commit(),
      },
    );
    try {
      await this.notifyMutation({
        kind: "upsert",
        projectId: input.projectId,
        project: changed,
      });
      await input.authorize();
      const retained = await this.readRemoteTagProtection(input.projectId, input.rootPath, key);
      if (!retained || retained.revision !== entry.revision) policyUnknown();
      return retained;
    } catch {
      policyUnknown();
    }
  }
}

export class FileBackedWorkspaceRegistry
  extends FileBackedRegistry<PersistedWorkspaceRecord>
  implements WorkspaceRegistry
{
  private readonly mutationListeners = new Set<
    (mutation: WorkspaceMutation) => void | Promise<void>
  >();
  private readonly beforePublishListeners = new Set<
    (workspaceId: string) => void | Promise<void>
  >();
  private readonly deferredPublications = new Map<string, Set<symbol>>();
  private readonly deferredBroadcasts = new Map<string, Set<symbol>>();
  private readonly settlingPublicationCounts = new Map<string, number>();
  private readonly deferredWaiters = new Map<string, Set<() => void>>();

  private readonly legacyFilePath: string | null;
  private readonly recordDatabase: RecordDatabase | undefined;

  /**
   * `filePath` is `workspaces.v2.json`. `legacyFilePath` is the `workspaces.json` it replaces,
   * read once on the first start after an upgrade. See `workspace-registry-storage.ts`.
   */
  constructor(
    filePath: string,
    logger: Logger,
    options?: {
      legacyFilePath?: string;
      writeRecords?: (
        filePath: string,
        records: readonly PersistedWorkspaceRecord[],
        options?: AtomicWriteOptions,
      ) => Promise<void>;
      recordDatabase?: RecordDatabase;
    },
  ) {
    const recordDatabase = options?.recordDatabase;
    const writeFile = options?.writeRecords ?? writeJsonFileAtomic;
    super({
      filePath,
      logger,
      schema: PersistedWorkspaceRecordSchema,
      getId: (record) => record.workspaceId,
      component: "workspaces",
      writeRecords: recordDatabase
        ? async (target, records, writeOptions) => {
            await writeFile(target, records, writeOptions);
            recordDatabase.writeWorkspaces(await fileSignature(target), records);
          }
        : options?.writeRecords,
    });
    this.recordDatabase = recordDatabase;
    this.legacyFilePath = options?.legacyFilePath ?? null;
  }

  override existsOnDisk(): Promise<boolean> {
    return existsWorkspaceRegistryOnDisk({
      filePath: this.filePath,
      legacyFilePath: this.legacyFilePath,
    });
  }

  protected override async readStoredRecords(): Promise<StoredRecords<PersistedWorkspaceRecord>> {
    // Before the read, so a file changed in between is read again next time.
    const signature = this.recordDatabase ? await fileSignature(this.filePath) : null;
    const copy = signature ? this.recordDatabase?.readWorkspaces(signature) : null;
    const parsed = copy
      ? z.array(PersistedWorkspaceRecordSchema).safeParse(copy)
      : { success: false as const };
    if (parsed.success) {
      return { records: parsed.data, skipped: [], invalid: null, unparsed: false };
    }
    const stored = await loadWorkspaceRecords({
      filePath: this.filePath,
      legacyFilePath: this.legacyFilePath,
      schema: PersistedWorkspaceRecordSchema,
      writeRecords: this.writeRecords,
      logger: this.logger,
    });
    // A damaged file is always read itself, so it is handled as it was.
    if (signature && !stored.unparsed && stored.skipped.length === 0) {
      this.recordDatabase?.writeWorkspaces(signature, stored.records);
    }
    return stored;
  }

  subscribeToMutations(
    listener: (mutation: WorkspaceMutation) => void | Promise<void>,
  ): () => void {
    this.mutationListeners.add(listener);
    return () => this.mutationListeners.delete(listener);
  }

  subscribeBeforePublish(listener: (workspaceId: string) => void | Promise<void>): () => void {
    this.beforePublishListeners.add(listener);
    return () => this.beforePublishListeners.delete(listener);
  }

  deferBroadcast(workspaceId: string, token: symbol): void {
    let tokens = this.deferredBroadcasts.get(workspaceId);
    if (!tokens) {
      tokens = new Set();
      this.deferredBroadcasts.set(workspaceId, tokens);
    }
    tokens.add(token);
  }

  private acquireDeferredPublication(workspaceId: string, token: symbol): void {
    let tokens = this.deferredPublications.get(workspaceId);
    if (!tokens) {
      tokens = new Set();
      this.deferredPublications.set(workspaceId, tokens);
    }
    tokens.add(token);
  }

  private hasDeferredToken(workspaceId: string, token?: symbol): boolean {
    const pubTokens = this.deferredPublications.get(workspaceId);
    if (pubTokens && pubTokens.size > 0 && (!token || pubTokens.has(token))) return true;
    const broadcastTokens = this.deferredBroadcasts.get(workspaceId);
    if (broadcastTokens && broadcastTokens.size > 0 && (!token || broadcastTokens.has(token))) {
      return true;
    }
    return false;
  }

  private clearAllDeferredHolds(workspaceId: string): void {
    this.deferredPublications.delete(workspaceId);
    this.deferredBroadcasts.delete(workspaceId);
  }

  private resolveDeferredWaitersIfSettled(workspaceId: string): void {
    if (
      this.isBroadcastDeferred(workspaceId) ||
      (this.settlingPublicationCounts.get(workspaceId) ?? 0) > 0
    ) {
      return;
    }
    const waiters = this.deferredWaiters.get(workspaceId);
    if (!waiters) return;
    this.deferredWaiters.delete(workspaceId);
    for (const resolve of waiters) {
      resolve();
    }
  }

  private releaseDeferredPublication(
    workspaceId: string,
    token?: symbol,
    options?: { resolveWaiters?: boolean },
  ): void {
    const releaseFrom = (store: Map<string, Set<symbol>>): boolean => {
      const tokens = store.get(workspaceId);
      if (!tokens) return false;
      if (token) {
        if (!tokens.delete(token)) return false;
      } else {
        const first = tokens.values().next().value;
        if (!first) return false;
        tokens.delete(first);
      }
      if (tokens.size === 0) {
        store.delete(workspaceId);
      }
      return true;
    };
    if (!releaseFrom(this.deferredPublications)) {
      releaseFrom(this.deferredBroadcasts);
    }
    if (options?.resolveWaiters !== false) {
      this.resolveDeferredWaitersIfSettled(workspaceId);
    }
  }

  override async update(
    workspaceId: string,
    updater: (record: PersistedWorkspaceRecord) => PersistedWorkspaceRecord,
  ): Promise<PersistedWorkspaceRecord | null> {
    const workspace = await super.update(workspaceId, updater);
    if (!workspace) return null;
    if (workspace.archivedAt) {
      this.clearAllDeferredHolds(workspaceId);
    }
    if (!this.isBroadcastDeferred(workspaceId)) {
      await this.notifyMutation({ kind: "upsert", workspaceId, workspace });
      this.resolveDeferredWaitersIfSettled(workspaceId);
    }
    return workspace;
  }

  override async upsert(
    record: PersistedWorkspaceRecord,
    context?: WorkspaceMutationContext,
  ): Promise<void> {
    if (context?.publish === false) {
      const token = context.deferToken ?? Symbol("workspace-defer");
      this.acquireDeferredPublication(record.workspaceId, token);
      try {
        await super.upsert(record, context);
      } catch (error) {
        this.releaseDeferredPublication(record.workspaceId, token);
        throw error;
      }
      return;
    }
    await super.upsert(record, context);
    if (record.archivedAt) {
      this.clearAllDeferredHolds(record.workspaceId);
    }
    if (this.isBroadcastDeferred(record.workspaceId)) {
      return;
    }
    try {
      await this.notifyMutation({
        kind: "upsert",
        workspaceId: record.workspaceId,
        workspace: record,
        ...(context?.expectsInitialAgent ? { expectsInitialAgent: true } : {}),
      });
    } finally {
      this.resolveDeferredWaitersIfSettled(record.workspaceId);
    }
  }

  async publishUpsert(
    record: PersistedWorkspaceRecord,
    context?: Omit<WorkspaceMutationContext, "publish">,
  ): Promise<void> {
    const token = context?.deferToken;
    if (!this.hasDeferredToken(record.workspaceId, token)) {
      return;
    }
    const workspaceId = record.workspaceId;
    this.settlingPublicationCounts.set(
      workspaceId,
      (this.settlingPublicationCounts.get(workspaceId) ?? 0) + 1,
    );
    // Keep the workspace deferred until every session finishes flushing dependent agent
    // updates, so no per-agent workspace update can race ahead of remaining agents.
    try {
      let stillOwnedAfterHook = false;
      try {
        await this.notifyBeforePublish(workspaceId);
        stillOwnedAfterHook = this.hasDeferredToken(workspaceId, token);
      } finally {
        if (this.hasDeferredToken(workspaceId, token)) {
          this.releaseDeferredPublication(workspaceId, token, { resolveWaiters: false });
        }
      }
      if (!stillOwnedAfterHook || this.isBroadcastDeferred(workspaceId)) {
        return;
      }
      const current = await this.get(workspaceId);
      if (!current || current.archivedAt) {
        return;
      }
      await this.notifyMutation({
        kind: "upsert",
        workspaceId: current.workspaceId,
        workspace: current,
        ...(context?.expectsInitialAgent ? { expectsInitialAgent: true } : {}),
      });
    } finally {
      const remaining = (this.settlingPublicationCounts.get(workspaceId) ?? 1) - 1;
      if (remaining <= 0) {
        this.settlingPublicationCounts.delete(workspaceId);
      } else {
        this.settlingPublicationCounts.set(workspaceId, remaining);
      }
      this.resolveDeferredWaitersIfSettled(workspaceId);
    }
  }

  isPublicationDeferred(workspaceId: string): boolean {
    return (this.deferredPublications.get(workspaceId)?.size ?? 0) > 0;
  }

  isBroadcastDeferred(workspaceId: string): boolean {
    return (
      this.isPublicationDeferred(workspaceId) ||
      (this.deferredBroadcasts.get(workspaceId)?.size ?? 0) > 0
    );
  }

  async waitForDeferredPublication(workspaceId: string): Promise<boolean> {
    let waited = false;
    while (
      this.isBroadcastDeferred(workspaceId) ||
      (this.settlingPublicationCounts.get(workspaceId) ?? 0) > 0
    ) {
      waited = true;
      await new Promise<void>((resolve) => {
        let waiters = this.deferredWaiters.get(workspaceId);
        if (!waiters) {
          waiters = new Set();
          this.deferredWaiters.set(workspaceId, waiters);
        }
        waiters.add(resolve);
      });
    }
    return waited;
  }

  async archive(
    workspaceId: string,
    archivedAt: string,
    context?: WorkspaceArchiveContext,
  ): Promise<boolean> {
    const [workspace] = await this.mutateMany((records) => {
      const existing = records.get(workspaceId);
      if (!existing || existing.archivedAt) return [];
      return [
        {
          ...existing,
          updatedAt: archivedAt,
          archivedAt,
          head: context?.head,
          ...(context?.autoArchivedChangeRequestUrl
            ? { autoArchivedChangeRequestUrl: context.autoArchivedChangeRequestUrl }
            : {}),
        },
      ];
    }, context);
    if (!workspace) return false;
    this.clearAllDeferredHolds(workspaceId);
    try {
      await this.notifyMutation({ kind: "archive", workspaceId, workspace });
    } finally {
      this.resolveDeferredWaitersIfSettled(workspaceId);
    }
    return true;
  }

  override async remove(workspaceId: string): Promise<void> {
    const workspace = await this.removeIfPresent(workspaceId);
    if (!workspace) return;
    this.clearAllDeferredHolds(workspaceId);
    try {
      await this.notifyMutation({ kind: "remove", workspaceId, workspace });
    } finally {
      this.resolveDeferredWaitersIfSettled(workspaceId);
    }
  }

  async archiveSupersededDuplicates(
    entries: ReadonlyArray<{ workspaceId: string; supersededByWorkspaceId: string }>,
    archivedAt: string,
  ): Promise<PersistedWorkspaceRecord[]> {
    const archived = await this.mutateMany((records) => {
      const changed: PersistedWorkspaceRecord[] = [];
      const replaced = new Set(entries.map((entry) => entry.workspaceId));
      for (const entry of entries) {
        const existing = records.get(entry.workspaceId);
        const replacement = records.get(entry.supersededByWorkspaceId);
        if (!existing || existing.archivedAt) continue;
        // The replacement must be a different, active record that is itself kept.
        if (
          !replacement ||
          replacement.archivedAt ||
          replacement.workspaceId === existing.workspaceId ||
          replaced.has(replacement.workspaceId)
        ) {
          continue;
        }
        changed.push({
          ...existing,
          updatedAt: archivedAt,
          archivedAt,
          supersededByWorkspaceId: replacement.workspaceId,
        });
      }
      return changed;
    });
    await Promise.all(
      archived.map((workspace) =>
        this.notifyMutation({ kind: "archive", workspaceId: workspace.workspaceId, workspace }),
      ),
    );
    return archived;
  }

  async resolveSupersededWorkspaceId(workspaceId: string): Promise<string> {
    let current = workspaceId;
    const seen = new Set<string>();
    for (;;) {
      const record = await this.get(current);
      if (!record || !record.archivedAt || !record.supersededByWorkspaceId) return current;
      if (seen.has(current)) return workspaceId;
      seen.add(current);
      current = record.supersededByWorkspaceId;
    }
  }

  async commitWorkspaceLabelMutation<TResult>(input: {
    stage: (records: ReadonlyMap<string, PersistedWorkspaceRecord>) => {
      updates: readonly PersistedWorkspaceRecord[];
      result: TResult;
      forcePersist: boolean;
    };
    beforeWorkspaceWrite: (records: readonly PersistedWorkspaceRecord[]) => Promise<void>;
    afterWorkspaceWrite: () => Promise<void>;
    afterCommit: () => void;
    publish?: boolean;
  }): Promise<TResult> {
    let changed: PersistedWorkspaceRecord[] = [];
    const committed = await this.mutateCache(
      (records) => {
        const staged = input.stage(records);
        changed = staged.updates.map((record) => PersistedWorkspaceRecordSchema.parse(record));
        for (const record of changed) records.set(record.workspaceId, record);
        return { result: staged.result, forcePersist: staged.forcePersist };
      },
      {
        forcePersist: (output) => output.forcePersist,
        beforeWrite: input.beforeWorkspaceWrite,
        afterWrite: input.afterWorkspaceWrite,
        afterCommit: input.afterCommit,
      },
    );
    if (input.publish !== false) {
      await Promise.all(
        changed
          .filter((workspace) => !this.isBroadcastDeferred(workspace.workspaceId))
          .map((workspace) =>
            this.notifyMutation({ kind: "upsert", workspaceId: workspace.workspaceId, workspace }),
          ),
      );
    }
    return committed.result;
  }

  blockAllMutationsUntilRestart(): void {
    this.freezeMutationsUntilRestart();
  }

  private async notifyBeforePublish(workspaceId: string): Promise<void> {
    await Promise.all(
      [...this.beforePublishListeners].map(async (listener) => {
        try {
          await listener(workspaceId);
        } catch (error) {
          this.logger.error(
            { err: error, workspaceId },
            "Workspace before-publish listener failed",
          );
        }
      }),
    );
  }

  private async notifyMutation(mutation: WorkspaceMutation): Promise<void> {
    await Promise.all(
      [...this.mutationListeners].map(async (listener) => {
        try {
          await listener(mutation);
        } catch (error) {
          // Publication happens after the registry commit and cannot make durable state fail.
          this.logger.error({ err: error, mutation }, "Workspace mutation listener failed");
        }
      }),
    );
  }
}

export function createPersistedProjectRecord(input: {
  projectId: string;
  rootPath: string;
  kind: PersistedProjectKind;
  displayName: string;
  customName?: string | null;
  projectKey?: string | null;
  customIconRevision?: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string | null;
}): PersistedProjectRecord {
  return PersistedProjectRecordSchema.parse({
    ...input,
    customName: input.customName ?? null,
    projectKey: input.projectKey ?? null,
    customIconRevision: input.customIconRevision ?? null,
    archivedAt: input.archivedAt ?? null,
  });
}

export function resolveProjectDisplayName(record: PersistedProjectRecord): string {
  return record.customName ?? record.displayName;
}

export function createPersistedWorkspaceRecord(input: {
  parentWorkspaceId?: string;
  workspaceId: string;
  projectId: string | null;
  cwd: string;
  kind: PersistedWorkspaceKind;
  displayName: string;
  title?: string | null;
  branch?: string | null;
  worktreeRoot?: string | null;
  baseBranch?: string | null;
  isPaseoOwnedWorktree?: boolean;
  isPaseoOwnedDirectory?: boolean;
  mainRepoRoot?: string | null;
  worktreeManagerPluginId?: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string | null;
  autoArchivedChangeRequestUrl?: string | null;
  pinnedAt?: string | null;
  labels?: string[];
  metadata?: Record<string, JsonValue>;
  untrustedSource?: UntrustedWorkspaceSource;
  background?: boolean;
  origin?: "bot-run" | "automation-run";
}): PersistedWorkspaceRecord {
  const { background, worktreeManagerPluginId, origin, ...rest } = input;
  return PersistedWorkspaceRecordSchema.parse({
    ...rest,
    ...(origin ? { origin } : {}),
    background: background ?? false,
    title: input.title ?? null,
    branch: input.branch ?? null,
    worktreeRoot: input.worktreeRoot ?? null,
    baseBranch: input.baseBranch ?? null,
    isPaseoOwnedWorktree: input.isPaseoOwnedWorktree ?? false,
    isPaseoOwnedDirectory: input.isPaseoOwnedDirectory ?? false,
    mainRepoRoot: input.mainRepoRoot ?? null,
    ...(worktreeManagerPluginId ? { worktreeManagerPluginId } : {}),
    archivedAt: input.archivedAt ?? null,
    autoArchivedChangeRequestUrl: input.autoArchivedChangeRequestUrl ?? null,
    pinnedAt: input.pinnedAt ?? null,
    ...(input.metadata !== undefined
      ? { metadata: applyRecordPatch<JsonValue>({}, input.metadata) }
      : {}),
  });
}

// The single workspace-name rule: the title always wins; otherwise fall back to
// the freshest available derived display name (a live branch snapshot when the
// caller has one, the persisted displayName otherwise).
export function resolveWorkspaceName(input: {
  title: string | null;
  derivedDisplayName: string;
}): string {
  return input.title ?? input.derivedDisplayName;
}

export function resolveWorkspaceDisplayName(record: PersistedWorkspaceRecord): string {
  return resolveWorkspaceName({ title: record.title, derivedDisplayName: record.displayName });
}
