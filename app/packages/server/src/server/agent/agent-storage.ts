// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { withBothLabelNames } from "@getpaseo/protocol/amble-labels";
import {
  legacyLyreWireProviderId,
  normalizeLyreWireProviderId,
} from "@getpaseo/protocol/lyre-wire-names";
import { promises as fs, type Dirent } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { Logger } from "pino";
import type { JsonValue } from "@getpaseo/protocol/agent-types";

import { writeJsonFileAtomic, type AtomicWriteOptions } from "../atomic-file.js";
import {
  AgentFeatureSchema,
  AgentMetricSchema,
  AgentOptionControlSchema,
  AgentStatusSchema,
} from "@getpaseo/protocol/messages";
import { TeamAssignmentStore } from "./multitask-team/index.js";
import { quarantineIfCorrupt } from "../corrupt-file-quarantine.js";
import {
  fileSignature,
  type CachedAgentRecord,
  type RecordDatabase,
} from "../record-database/index.js";
import { toStoredAgentRecord } from "./agent-projections.js";
import type { ManagedAgent } from "./agent-manager.js";
import type { AgentSessionConfig } from "./agent-sdk-types.js";
import { RestartRecoverySchema } from "./restart-recovery/index.js";
import {
  ManagedGoalSchema,
  GoalHistoryProofSchema,
} from "../../features/agent-session/agent-goals/index.js";
import { AgentOwnerSchema, daemonExecutionKey, type DaemonAgentOwner } from "./agent-owner.js";
import { controlsFromFeatures } from "@getpaseo/protocol/option-controls";
import { foldFeatureValues } from "./option-controls.js";

const SERIALIZABLE_CONFIG_SCHEMA = z
  .object({
    modeId: z.string().nullable().optional(),
    model: z.string().nullable().optional(),
    thinkingOptionId: z.string().nullable().optional(),
    // COMPAT(featureValues): added in v0.15.0, remove after 2027-05-01. Read-only; folded on parse.
    featureValues: z.record(z.string(), z.unknown()).nullable().optional(),
    providerOptions: z.record(z.string(), z.unknown()).nullable().optional(),
    toolPolicy: z
      .object({
        preapproved: z.array(
          z.discriminatedUnion("kind", [
            z.object({ kind: z.literal("mcp"), server: z.string(), tool: z.string() }).strict(),
            z.object({ kind: z.literal("tool"), name: z.string() }).strict(),
          ]),
        ),
        unmatched: z.enum(["ask", "deny"]).optional(),
        denyMessage: z.string().optional(),
      })
      .strict()
      .nullable()
      .optional(),
    systemPrompt: z.string().nullable().optional(),
    accountForkContext: z.string().optional(),
    mcpServers: z.record(z.string(), z.any()).nullable().optional(),
    /** Host-owned tools-disabled profile; absent from public create/update schemas. */
    remoteInference: z.boolean().optional(),
    managerCoordinator: z.boolean().optional(),
    managerContextKey: z.string().min(1).max(256).optional(),
  })
  .nullable()
  .optional();

const PERSISTENCE_HANDLE_OBJECT_SCHEMA = z.object({
  provider: z.string(),
  sessionId: z.string(),
  nativeHandle: z.any().optional(),
  metadata: z.record(z.string(), z.any()).optional(),
});

const PERSISTENCE_HANDLE_SCHEMA = PERSISTENCE_HANDLE_OBJECT_SCHEMA.nullable().optional();

const RAW_STORED_AGENT_SCHEMA = z.object({
  id: z.string(),
  provider: z.string(),
  cwd: z.string(),
  workspaceId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastActivityAt: z.string().optional(),
  lastUserMessageAt: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
  labels: z.record(z.string(), z.string()).default({}),
  /** Host-owned provenance; no runtime config or credential is persisted. */
  crossHostLocalWorker: z.boolean().optional(),
  metadata: z.record(z.string(), z.custom<JsonValue>()).default({}),
  lastStatus: AgentStatusSchema.default("closed"),
  resumeOnStartup: z.boolean().optional(),
  lastModeId: z.string().nullable().optional(),
  config: SERIALIZABLE_CONFIG_SCHEMA,
  launchEnv: z.record(z.string(), z.string()).optional(),
  runtimeInfo: z
    .object({
      provider: z.string(),
      sessionId: z.string().nullable(),
      model: z.string().nullable().optional(),
      thinkingOptionId: z.string().nullable().optional(),
      modeId: z.string().nullable().optional(),
      extra: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
  controls: z.array(AgentOptionControlSchema).optional(),
  // COMPAT(featureValues): added in v0.15.0, remove after 2027-05-01. Read-only; becomes controls.
  features: z.array(AgentFeatureSchema).optional(),
  persistence: PERSISTENCE_HANDLE_SCHEMA,
  managerContext: z
    .object({
      key: z.string().min(1).max(256),
      state: z.enum(["preparing", "ready"]),
      ordinary: PERSISTENCE_HANDLE_SCHEMA.unwrap(),
      predecessors: z.array(PERSISTENCE_HANDLE_SCHEMA.unwrap().unwrap()),
    })
    .strict()
    .optional(),
  previousSessions: z.array(PERSISTENCE_HANDLE_OBJECT_SCHEMA).optional(),
  sessionMetrics: z.array(AgentMetricSchema).optional(),
  lastError: z.string().nullable().optional(),
  lastSettledTurnId: z.string().nullable().optional(),
  requiresAttention: z.boolean().optional(),
  attentionReason: z.enum(["finished", "error", "permission"]).nullable().optional(),
  attentionTimestamp: z.string().nullable().optional(),
  internal: z.boolean().optional(),
  background: z.boolean().optional(),
  archivedAt: z.string().nullable().optional(),
  /** Queued message IDs cleared by an archive whose durable store removal is not yet confirmed. */
  archivedQueueIds: z.array(z.string().min(1)).optional(),
  owner: AgentOwnerSchema.optional(),
  restartRecovery: RestartRecoverySchema.optional(),
  managedGoal: ManagedGoalSchema.optional(),
  managedGoalObserved: z.boolean().optional(),
  goalHistoryProofs: z.array(GoalHistoryProofSchema).optional(),
});

export type SerializableAgentConfig = Pick<
  AgentSessionConfig,
  | "modeId"
  | "model"
  | "thinkingOptionId"
  | "providerOptions"
  | "toolPolicy"
  | "systemPrompt"
  | "accountForkContext"
  | "mcpServers"
  | "remoteInference"
  | "managerCoordinator"
  | "managerContextKey"
>;

type RawStoredAgentRecord = z.infer<typeof RAW_STORED_AGENT_SCHEMA>;
type RawStoredAgentConfig = NonNullable<RawStoredAgentRecord["config"]>;

/** Records carry `providerOptions` and `controls` only; legacy fields are folded when read. */
export type StoredAgentRecord = Omit<RawStoredAgentRecord, "config" | "features"> & {
  config?: Omit<RawStoredAgentConfig, "featureValues"> | null;
};

// COMPAT(daemonOwnedToolPolicy): added in v0.21.0, remove after 2027-06-08.
// A daemon-owned agent stored without `unmatched` was refused everything it had not been granted.
function foldDaemonOwnedToolPolicy(record: RawStoredAgentRecord): RawStoredAgentRecord["config"] {
  const { config, owner } = record;
  if (owner?.kind !== "daemon" || config?.toolPolicy?.unmatched) return config;
  return {
    ...config,
    toolPolicy: { preapproved: [], ...config?.toolPolicy, unmatched: "deny" },
  };
}

// COMPAT(featureValues): added in v0.15.0, remove after 2027-05-01.
function foldLegacyRecordFields(record: RawStoredAgentRecord): StoredAgentRecord {
  const { features, config: _config, controls, ...rest } = record;
  const config = foldDaemonOwnedToolPolicy(record);
  // COMPAT(lyreWireNames): records written by v0.1.11 carry `lyre-ai` / `lyre-routing`. Read
  // them as the current ids; the file is only rewritten (lazily) when the agent next saves.
  // Remove after 2027-05-16.
  const persistence = rest.persistence
    ? { ...rest.persistence, provider: normalizeLyreWireProviderId(rest.persistence.provider) }
    : rest.persistence;
  return {
    ...rest,
    provider: normalizeLyreWireProviderId(rest.provider),
    persistence,
    ...(rest.runtimeInfo
      ? {
          runtimeInfo: {
            ...rest.runtimeInfo,
            provider: normalizeLyreWireProviderId(rest.runtimeInfo.provider),
          },
        }
      : {}),
    ...(config ? { config: foldFeatureValues(config) } : { config }),
    ...((controls ?? features) ? { controls: controls ?? controlsFromFeatures(features) } : {}),
  };
}

/**
 * COMPAT(lyreWireNames): records stay readable by a downgraded v0.1.11 host, which knows only
 * `lyre-ai` / `lyre-routing`. The in-memory record keeps the current ids; only the bytes
 * written use the old spelling. Remove after 2027-05-16.
 */
export function recordForDisk(record: StoredAgentRecord): StoredAgentRecord {
  return {
    ...record,
    labels: withBothLabelNames(record.labels),
    provider: legacyLyreWireProviderId(record.provider),
    ...(record.persistence
      ? {
          persistence: {
            ...record.persistence,
            provider: legacyLyreWireProviderId(record.persistence.provider),
          },
        }
      : {}),
    ...(record.runtimeInfo
      ? {
          runtimeInfo: {
            ...record.runtimeInfo,
            provider: legacyLyreWireProviderId(record.runtimeInfo.provider),
          },
        }
      : {}),
  };
}

const STORED_AGENT_SCHEMA = RAW_STORED_AGENT_SCHEMA.transform(foldLegacyRecordFields);

export function parseStoredAgentRecord(value: unknown): StoredAgentRecord {
  const record = STORED_AGENT_SCHEMA.parse(value);
  // An earlier host, run after a downgrade, changes only the earlier spelling.
  return { ...record, labels: withBothLabelNames(record.labels, "earlier") };
}

export interface AgentSnapshotOptions {
  title?: string | null;
  internal?: boolean;
  /** A provider switch appends its retired handle so the chat can reopen on either provider. */
  previousSessions?: StoredPersistenceHandle[];
  /**
   * A patch the live agent takes only if it is stored. Built inside the write queue, so it starts
   * from what earlier writes published.
   */
  pendingFields?: () => Pick<ManagedAgent, "metadata"> | Pick<ManagedAgent, "labels">;
  /** Host-only staged attention projection. Never mutate live state before commit. */
  guardedAttention?: {
    labelKey: string;
    labelValue: string;
    attention: ManagedAgent["attention"];
    assertCurrent(): void;
    /** Synchronous publication of committed fields, before the next queued projection. */
    committed(): void;
  };
}

/** Later than the previous update even when the clock has not moved. */
export function nextAgentUpdatedAt(previousMs: number): Date {
  return new Date(Math.max(Date.now(), previousMs + 1));
}

type StoredPersistenceHandle = z.infer<typeof PERSISTENCE_HANDLE_OBJECT_SCHEMA>;

/** Appends a prior persistence handle to `previousSessions`, deduplicating by provider + id. */
export function appendUniquePreviousSession(
  previousSessions: readonly StoredPersistenceHandle[] | undefined,
  handle: StoredPersistenceHandle | null | undefined,
): StoredPersistenceHandle[] | undefined {
  const existing = previousSessions ? [...previousSessions] : [];
  if (!handle) return existing.length > 0 ? existing : undefined;
  const alreadyPresent = existing.some(
    (entry) =>
      entry.provider === handle.provider &&
      entry.sessionId === handle.sessionId &&
      entry.nativeHandle === handle.nativeHandle,
  );
  if (!alreadyPresent) existing.push(handle);
  return existing;
}

function resolveSnapshotFields(
  agent: ManagedAgent,
  existing: StoredAgentRecord | null | undefined,
  overrides: {
    hasTitleOverride: boolean;
    hasInternalOverride: boolean;
    options?: { title?: string | null; internal?: boolean };
  },
) {
  const title = overrides.hasTitleOverride
    ? (overrides.options?.title ?? null)
    : (existing?.title ?? null);
  const internal = overrides.hasInternalOverride
    ? overrides.options?.internal
    : (agent.internal ?? existing?.internal);
  return { title, createdAt: existing?.createdAt, internal };
}

function mergeStoredAgentSnapshot(
  agent: ManagedAgent,
  existing: StoredAgentRecord | null | undefined,
  overrides: {
    hasTitleOverride: boolean;
    hasInternalOverride: boolean;
    hasPreviousSessionsOverride: boolean;
    options?: AgentSnapshotOptions;
  },
): StoredAgentRecord {
  const record = toStoredAgentRecord(agent, resolveSnapshotFields(agent, existing, overrides));
  if (existing && existing.archivedAt !== undefined) {
    record.archivedAt = existing.archivedAt;
  }
  if (existing?.archivedQueueIds?.length) {
    record.archivedQueueIds = [...existing.archivedQueueIds];
  }
  if (existing?.background) {
    record.background = true;
  }
  if (!record.lastSettledTurnId && existing?.lastSettledTurnId) {
    record.lastSettledTurnId = existing.lastSettledTurnId;
  }
  const previousSessions = overrides.hasPreviousSessionsOverride
    ? overrides.options?.previousSessions
    : existing?.previousSessions;
  if (previousSessions && previousSessions.length > 0) {
    record.previousSessions = previousSessions;
  }
  record.resumeOnStartup =
    Boolean(existing?.resumeOnStartup) && agent.lifecycle !== "idle" && agent.lifecycle !== "error";
  return record;
}

export interface AgentRecordChange {
  /** Null when the record is new. */
  previous: StoredAgentRecord | null;
  /** Null when the record was removed. */
  next: StoredAgentRecord | null;
}

export type AgentRecordChangeListener = (change: AgentRecordChange) => void;

export interface AgentStorageOptions {
  /** Keeps a copy of each record file so a later start does not have to read them all. */
  recordDatabase?: RecordDatabase;
  /**
   * Persists one record to disk. Defaults to the atomic JSON writer; tests
   * inject a writer that signals when a write starts and can reject on
   * demand, so queue-timing regressions are controlled deterministically
   * instead of through private promise maps.
   */
  writeRecord?: (filePath: string, record: StoredAgentRecord) => Promise<void>;
}

export class AgentStorage {
  readonly multitaskAssignments: TeamAssignmentStore;
  private cache: Map<string, StoredAgentRecord> = new Map();
  private readonly recordChangeListeners = new Set<AgentRecordChangeListener>();
  private pathById: Map<string, string> = new Map();
  private pathsById: Map<string, Set<string>> = new Map();
  private pendingWrites: Map<string, Promise<void>> = new Map();
  private deleting: Set<string> = new Set();
  private daemonAgentIdsByExecution: Map<string, string> = new Map();
  private daemonExecutionKeysByAgentId: Map<string, string> = new Map();
  private readonly idsByWorkspace = new Map<string, Set<string>>();
  private readonly workspaceById = new Map<string, string>();
  private readonly activeIds = new Set<string>();
  private readonly promptTimeByAgent = new Map<string, string>();
  private readonly promptTimes = new Map<string, string>();
  private loaded = false;
  private baseDir: string;
  private loadPromise: Promise<void> | null = null;
  private logger: Logger;
  private readonly writeRecordToDisk: (
    filePath: string,
    record: StoredAgentRecord,
    options?: AtomicWriteOptions,
  ) => Promise<void>;
  private readonly recordDatabase: RecordDatabase | undefined;

  constructor(baseDir: string, logger: Logger, options?: AgentStorageOptions) {
    this.multitaskAssignments = new TeamAssignmentStore(path.join(baseDir, ".multitask", "teams"));
    this.baseDir = baseDir;
    this.logger = logger.child({ module: "agent", component: "agent-storage" });
    this.writeRecordToDisk = options?.writeRecord ?? writeJsonFileAtomic;
    this.recordDatabase = options?.recordDatabase;
  }

  async initialize(): Promise<void> {
    await this.load();
  }

  /**
   * Called after a record is stored or removed, once the cache holds the change. Runs on every
   * write, including each snapshot of a streaming agent, so a listener must stay cheap. A
   * listener that throws is logged and does not fail the write.
   */
  onRecordChange(listener: AgentRecordChangeListener): () => void {
    this.recordChangeListeners.add(listener);
    return () => {
      this.recordChangeListeners.delete(listener);
    };
  }

  private emitRecordChange(change: AgentRecordChange): void {
    for (const listener of Array.from(this.recordChangeListeners)) {
      try {
        listener(change);
      } catch (error) {
        const agentId = change.next?.id ?? change.previous?.id;
        this.logger.error({ err: error, agentId }, "Agent record change listener failed");
      }
    }
  }

  async listAll(): Promise<StoredAgentRecord[]> {
    await this.load();
    return Array.from(this.cache.values());
  }

  async listActive(options?: { includeArchived?: boolean }): Promise<StoredAgentRecord[]> {
    await this.load();
    return Array.from(
      options?.includeArchived ? this.cache.keys() : this.activeIds,
      (id) => this.cache.get(id)!,
    );
  }

  async listByWorkspaces(
    workspaceIds: Iterable<string>,
    options?: { includeArchived?: boolean },
  ): Promise<StoredAgentRecord[]> {
    await this.load();
    const records: StoredAgentRecord[] = [];
    for (const workspaceId of new Set(workspaceIds)) {
      for (const id of this.idsByWorkspace.get(workspaceId) ?? []) {
        const record = this.cache.get(id)!;
        if (options?.includeArchived || !record.archivedAt) records.push(record);
      }
    }
    return records;
  }

  async lastUserMessageAtByWorkspace(
    workspaceIds?: Iterable<string>,
    options?: { excludeAgentIds?: Iterable<string> },
  ): Promise<ReadonlyMap<string, string>> {
    await this.load();
    const times = new Map<string, string>();
    const excluded = new Set(options?.excludeAgentIds);
    const affected = new Set(Array.from(excluded, (id) => this.workspaceById.get(id)));
    for (const id of workspaceIds ?? this.promptTimes.keys()) {
      let at = this.promptTimes.get(id);
      if (affected.has(id)) {
        at = undefined;
        for (const agentId of this.idsByWorkspace.get(id) ?? []) {
          const record = this.cache.get(agentId)!;
          if (
            !excluded.has(agentId) &&
            !record.internal &&
            !record.background &&
            record.lastUserMessageAt &&
            record.lastUserMessageAt > (at ?? "")
          ) {
            at = record.lastUserMessageAt;
          }
        }
      }
      if (at) times.set(id, at);
    }
    return times;
  }

  /** Each workspace's latest archived agent update per provider, for history after a restart. */
  async archivedAgentUpdates(workspaceIds: readonly string[]) {
    await this.load();
    return workspaceIds.flatMap((workspaceId) =>
      [...(this.idsByWorkspace.get(workspaceId) ?? [])].flatMap((id) => {
        const record = this.cache.get(id)!;
        return record.archivedAt && !record.internal && !record.background
          ? [{ workspaceId, provider: record.provider, updatedAt: record.updatedAt }]
          : [];
      }),
    );
  }

  private indexWorkspace(record: StoredAgentRecord): void {
    const previous = this.workspaceById.get(record.id);
    if (previous) this.unindexWorkspaceMember(previous, record.id);
    this.workspaceById.delete(record.id);
    this.activeIds.delete(record.id);
    if (!record.archivedAt) this.activeIds.add(record.id);
    if (record.workspaceId) {
      const ids = this.idsByWorkspace.get(record.workspaceId) ?? new Set<string>();
      ids.add(record.id);
      this.idsByWorkspace.set(record.workspaceId, ids);
      this.workspaceById.set(record.id, record.workspaceId);
    }
    this.indexPromptTime(record, previous);
  }

  private unindexWorkspaceMember(workspaceId: string, agentId: string): void {
    const ids = this.idsByWorkspace.get(workspaceId);
    if (!ids) return;
    ids.delete(agentId);
    if (ids.size === 0) this.idsByWorkspace.delete(workspaceId);
  }

  private indexPromptTime(record: StoredAgentRecord, previous: string | undefined): void {
    const previousTime = this.promptTimeByAgent.get(record.id);
    const nextTime =
      !record.internal && !record.background ? (record.lastUserMessageAt ?? undefined) : undefined;
    if (nextTime) this.promptTimeByAgent.set(record.id, nextTime);
    else this.promptTimeByAgent.delete(record.id);
    if (previous === record.workspaceId && previousTime === nextTime) return;
    if (
      previous &&
      previousTime &&
      this.promptTimes.get(previous) === previousTime &&
      (previous !== record.workspaceId || !nextTime || nextTime < previousTime)
    ) {
      this.refreshPromptTime(previous);
    }
    if (
      record.workspaceId &&
      nextTime &&
      nextTime > (this.promptTimes.get(record.workspaceId) ?? "")
    ) {
      this.promptTimes.set(record.workspaceId, nextTime);
    }
  }

  private refreshPromptTime(workspaceId: string): void {
    this.promptTimes.delete(workspaceId);
    let latest = "";
    for (const id of this.idsByWorkspace.get(workspaceId) ?? []) {
      const record = this.cache.get(id)!;
      if (
        !record.internal &&
        !record.background &&
        record.lastUserMessageAt &&
        record.lastUserMessageAt > latest
      )
        latest = record.lastUserMessageAt;
    }
    if (latest) this.promptTimes.set(workspaceId, latest);
  }

  async get(agentId: string): Promise<StoredAgentRecord | null> {
    await this.load();
    return this.cache.get(agentId) ?? null;
  }

  async listByProviderSession(
    provider: string | readonly string[],
    providerHandleId: string,
    options?: { includePreviousSessions?: boolean },
  ): Promise<StoredAgentRecord[]> {
    await this.load();
    const includePrevious = options?.includePreviousSessions === true;
    const matchesHandle = (handle: StoredPersistenceHandle | null | undefined) =>
      !!handle &&
      (handle.sessionId === providerHandleId || handle.nativeHandle === providerHandleId) &&
      (typeof provider === "string"
        ? handle.provider === provider
        : provider.includes(handle.provider));
    return Array.from(this.cache.values()).filter(
      (record) =>
        matchesHandle(record.persistence) ||
        (includePrevious && (record.previousSessions?.some(matchesHandle) ?? false)),
    );
  }

  async listByWorkspace(workspaceId: string): Promise<StoredAgentRecord[]> {
    return this.listByWorkspaces([workspaceId], { includeArchived: true });
  }

  async findByDaemonExecution(owner: DaemonAgentOwner): Promise<StoredAgentRecord | null> {
    await this.load();
    const agentId = this.daemonAgentIdsByExecution.get(daemonExecutionKey(owner));
    return agentId ? (this.cache.get(agentId) ?? null) : null;
  }

  async upsert(record: StoredAgentRecord): Promise<void> {
    await this.load();
    await this.queueRecordWrite(record);
  }

  private queueRecordWrite(record: StoredAgentRecord): Promise<void> {
    return this.queueRecordMutation(record.id, () => record);
  }

  private queueRecordMutation(
    agentId: string,
    mutate: (existing: StoredAgentRecord | null) => StoredAgentRecord | null,
    guarded?: { assertCurrent(): void; committed(): void },
    onStored?: () => void,
  ): Promise<void> {
    const previous = this.waitForPendingWrite(agentId);
    const next = previous.then(async () => {
      if (this.deleting.has(agentId)) {
        if (guarded) throw new Error("AGENT_STORAGE_WRITE_DENIED");
        return undefined;
      }

      guarded?.assertCurrent();
      const record = mutate(this.cache.get(agentId) ?? null);
      if (!record) {
        return undefined;
      }
      await this.writeRecord(record, guarded, onStored);
      guarded?.committed();
      // After publication, still inside this agent's write queue.
      if (this.recordDatabase) await this.copyToDatabase(record);
      return undefined;
    });

    const tracked = next.finally(() => {
      if (this.pendingWrites.get(agentId) === tracked) {
        this.pendingWrites.delete(agentId);
      }
    });

    this.pendingWrites.set(agentId, tracked);
    return tracked;
  }

  private async writeRecord(
    record: StoredAgentRecord,
    options?: AtomicWriteOptions,
    onStored?: () => void,
  ): Promise<void> {
    const agentId = record.id;
    const nextPath = this.buildRecordPath(record);
    const previousPath = this.pathById.get(agentId);

    await this.writeRecordToDisk(nextPath, recordForDisk(record), options);
    onStored?.();
    this.addIndexedPath(agentId, nextPath);

    if (previousPath && previousPath !== nextPath) {
      try {
        // Compare the entries after the atomic replacement. On a case-insensitive
        // volume both spellings can now address the file we just wrote.
        const [previous, next] = await Promise.all([
          fs.lstat(previousPath, { bigint: true }),
          fs.lstat(nextPath, { bigint: true }),
        ]);
        if (previous.dev !== next.dev || previous.ino !== next.ino) {
          await fs.unlink(previousPath);
          this.recordDatabase?.writeAgents({ remove: [this.databaseKey(previousPath)] });
        }
      } catch {
        // ignore cleanup errors
      }
      this.removeIndexedPath(agentId, previousPath);
    }

    const previousRecord = this.cache.get(agentId) ?? null;
    this.cache.set(agentId, record);
    this.indexOwner(record);
    this.pathById.set(agentId, nextPath);
    this.emitRecordChange({ previous: previousRecord, next: record });
  }

  beginDelete(agentId: string): void {
    this.deleting.add(agentId);
  }

  /** Ends a delete that did not happen; the agent's record takes writes again. */
  abandonDelete(agentId: string): void {
    this.deleting.delete(agentId);
  }

  async remove(agentId: string): Promise<void> {
    await this.load();
    this.beginDelete(agentId);
    await this.waitForPendingWrite(agentId);
    const paths = Array.from(this.pathsById.get(agentId) ?? []);
    await Promise.all(
      paths.map(async (filePath) => {
        try {
          await fs.unlink(filePath);
        } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (code && code !== "ENOENT") {
            this.logger.warn(
              { err: error, agentId, filePath },
              "Failed to remove agent record file",
            );
          }
        }
      }),
    );
    this.recordDatabase?.writeAgents({
      remove: paths.map((filePath) => this.databaseKey(filePath)),
    });

    const workspaceId = this.workspaceById.get(agentId);
    this.workspaceById.delete(agentId);
    this.promptTimeByAgent.delete(agentId);
    this.activeIds.delete(agentId);
    if (workspaceId) {
      this.unindexWorkspaceMember(workspaceId, agentId);
      this.refreshPromptTime(workspaceId);
    }
    const removed = this.cache.get(agentId) ?? null;
    this.cache.delete(agentId);
    this.removeOwnerIndex(agentId);
    this.pathById.delete(agentId);
    this.pathsById.delete(agentId);
    if (removed) this.emitRecordChange({ previous: removed, next: null });
  }

  async applySnapshot(agent: ManagedAgent, options?: AgentSnapshotOptions): Promise<void> {
    const attention = options?.guardedAttention;
    const proof = attention?.assertCurrent;
    const publish = attention?.committed;
    if (attention && (typeof proof !== "function" || typeof publish !== "function"))
      throw new Error("AGENT_STORAGE_WRITE_DENIED");
    const guarded =
      attention && proof && publish
        ? {
            assertCurrent: () => proof.call(attention),
            committed: () => publish.call(attention),
          }
        : undefined;
    const overlay = attention
      ? {
          labelKey: attention.labelKey,
          labelValue: attention.labelValue,
          attention: { ...attention.attention },
        }
      : undefined;
    guarded?.assertCurrent();
    await this.load();
    const patch = options?.pendingFields;
    let fields: Pick<ManagedAgent, "metadata"> | Pick<ManagedAgent, "labels"> | undefined;
    let updatedAt: Date;
    let published = false;
    const hasTitleOverride =
      options !== undefined && Object.prototype.hasOwnProperty.call(options, "title");
    const hasInternalOverride =
      options !== undefined && Object.prototype.hasOwnProperty.call(options, "internal");
    const hasPreviousSessionsOverride =
      options !== undefined && Object.prototype.hasOwnProperty.call(options, "previousSessions");
    await this.queueRecordMutation(
      agent.id,
      (existing) => {
        // Copied here, not before queueing, so an earlier write's published labels are kept.
        let snapshot = overlay
          ? {
              ...agent,
              labels: { ...agent.labels, [overlay.labelKey]: overlay.labelValue },
              attention: overlay.attention,
            }
          : agent;
        if (patch) {
          fields = patch();
          updatedAt = nextAgentUpdatedAt(agent.updatedAt.getTime());
          snapshot = { ...snapshot, ...fields, updatedAt };
        }
        return mergeStoredAgentSnapshot(snapshot, existing, {
          hasTitleOverride,
          hasInternalOverride,
          hasPreviousSessionsOverride,
          options,
        });
      },
      guarded,
      // The live agent changes inside the write queue, and only once the record is stored.
      patch
        ? () => {
            // Events can move the agent on while the write is in flight; never go back.
            const at =
              updatedAt > agent.updatedAt
                ? updatedAt
                : nextAgentUpdatedAt(agent.updatedAt.getTime());
            Object.assign(agent, fields, { updatedAt: at });
            published = true;
          }
        : undefined,
    );
    if (patch && !published) {
      throw new Error(`Agent ${agent.id} is being deleted`);
    }
  }

  async setArchivedQueueIds(
    agentId: string,
    ids: readonly string[] | undefined,
    options?: { mode?: "replace" | "merge" | "remove" },
  ): Promise<void> {
    await this.load();
    const mode = options?.mode ?? "replace";
    await this.queueRecordMutation(agentId, (existing) => {
      if (!existing) return null;
      const prev = existing.archivedQueueIds ?? [];
      let next: string[];
      if (mode === "merge") {
        next = Array.from(new Set([...prev, ...(ids ?? [])]));
      } else if (mode === "remove") {
        const toRemove = new Set(ids ?? []);
        next = prev.filter((id) => !toRemove.has(id));
      } else {
        next = Array.from(new Set(ids ?? []));
      }
      if (prev.length === next.length && prev.every((id, index) => id === next[index])) {
        return null;
      }
      if (!next.length) {
        const { archivedQueueIds: _removed, ...rest } = existing;
        return rest;
      }
      return { ...existing, archivedQueueIds: next };
    });
  }

  async setTitle(agentId: string, title: string): Promise<void> {
    await this.load();
    await this.waitForPendingWrite(agentId);
    const record = await this.get(agentId);
    if (!record) {
      throw new Error(`Agent ${agentId} not found`);
    }
    await this.upsert({ ...record, title });
  }

  /** Marks the one resume attempt as used and returns the record as saved, or null if it is gone. */
  async claimRestartRecovery(agentId: string): Promise<StoredAgentRecord | null> {
    await this.load();
    let claimed = false;
    await this.queueRecordMutation(agentId, (existing) => {
      if (!existing) throw new Error("Agent not found");
      if (existing.archivedAt) return existing;
      if (!existing.restartRecovery && existing.lastStatus !== "running") return existing;
      claimed = true;
      return {
        ...existing,
        resumeOnStartup: false,
        restartRecovery: { ...existing.restartRecovery, resumed: true },
      };
    });
    return claimed ? await this.get(agentId) : null;
  }

  /** Forgets an unfinished turn that will not be continued. A chat with none is left alone. */
  async dropRestartRecovery(agentId: string): Promise<void> {
    await this.load();
    if (!(await this.get(agentId))?.restartRecovery) return;
    await this.queueRecordMutation(agentId, (existing) => {
      if (!existing) throw new Error("Agent not found");
      const { restartRecovery: _recovery, resumeOnStartup: _resume, ...record } = existing;
      return {
        ...record,
        resumeOnStartup: false,
        lastStatus: record.lastStatus === "error" ? "error" : "closed",
      };
    });
  }

  async markRestartRecoveryFailed(agentId: string, code: string): Promise<void> {
    await this.load();
    await this.queueRecordMutation(agentId, (existing) => {
      if (!existing) throw new Error("Agent not found");
      if (existing.archivedAt) return existing;
      const { restartRecovery: _recovery, ...record } = existing;
      return {
        ...record,
        lastStatus: "error",
        lastError: `${code}: Could not continue this task after restart. Check the provider and send a message to continue.`,
        requiresAttention: true,
        attentionReason: "error",
        attentionTimestamp: new Date().toISOString(),
      };
    });
  }

  async flush(): Promise<void> {
    await this.multitaskAssignments.flush();
    await this.load().catch(() => undefined);
    const writes = Array.from(this.pendingWrites.values());
    await Promise.allSettled(writes);
  }

  private async load(): Promise<void> {
    if (this.loaded) {
      return;
    }

    if (!this.loadPromise) {
      this.loadPromise = this.doLoad();
    }

    return this.loadPromise;
  }

  private async doLoad(): Promise<void> {
    this.cache.clear();
    this.pathById.clear();
    this.pathsById.clear();
    this.daemonAgentIdsByExecution.clear();
    this.daemonExecutionKeysByAgentId.clear();

    try {
      await this.scanDisk();
      this.loaded = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        this.loaded = true;
        return;
      }
      this.logger.error({ err: error }, "Failed to load agents");
      this.loaded = true;
    }
  }

  private async scanDisk(): Promise<void> {
    let entries: Dirent[] = [];
    try {
      entries = await fs.readdir(this.baseDir, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return;
      }
      throw error;
    }

    const rootRecordPaths = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
      .map((entry) => path.join(this.baseDir, entry.name));

    const projectDirs = entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(this.baseDir, entry.name));

    const projectFileLists = await Promise.all(
      projectDirs.map(async (projectDir) => {
        try {
          const files = await fs.readdir(projectDir, { withFileTypes: true });
          return files
            .filter((file) => file.isFile() && file.name.endsWith(".json"))
            .map((file) => path.join(projectDir, file.name));
        } catch {
          return [];
        }
      }),
    );

    const allFilePaths = [...rootRecordPaths, ...projectFileLists.flat()];
    const cached = this.recordDatabase?.readAgents();
    const changed: [string, CachedAgentRecord][] = [];
    const loaded = await Promise.all(
      allFilePaths.map(async (filePath) => {
        if (!cached) {
          const read = await this.readRecordFile(filePath);
          return read ? { record: read.record, filePath } : null;
        }
        const key = this.databaseKey(filePath);
        // Before the read, so a file changed in between is read again next time.
        const signature = await fileSignature(filePath);
        const copy = cached.get(key);
        if (copy && copy.signature === signature) {
          const record = parseCopy(copy.content);
          if (record) {
            cached.delete(key);
            return { record, filePath };
          }
        }
        const read = await this.readRecordFile(filePath);
        if (!read) return null;
        cached.delete(key);
        if (signature) changed.push([key, { signature, content: read.content }]);
        return { record: read.record, filePath };
      }),
    );
    // What is left in `cached` has no readable record file any more.
    if (cached && (changed.length > 0 || cached.size > 0)) {
      this.recordDatabase?.writeAgents({ put: changed, remove: cached.keys() });
    }

    for (const item of loaded) {
      if (!item) continue;
      const { record, filePath } = item;
      this.cache.set(record.id, record);
      this.indexOwner(record);
      this.pathById.set(record.id, filePath);
      this.addIndexedPath(record.id, filePath);
    }
  }

  /** Corrupt record files moved aside since this process started. */
  quarantinedRecordCount = 0;

  private databaseKey(filePath: string): string {
    return path.relative(this.baseDir, filePath).split(path.sep).join("/");
  }

  private async copyToDatabase(record: StoredAgentRecord): Promise<void> {
    const filePath = this.pathById.get(record.id);
    if (!filePath) return;
    const signature = await fileSignature(filePath);
    if (!signature) return;
    const content = JSON.stringify(recordForDisk(record), null, 2);
    this.recordDatabase?.writeAgents({
      put: [[this.databaseKey(filePath), { signature, content }]],
    });
  }

  private async readRecordFile(
    filePath: string,
  ): Promise<{ record: StoredAgentRecord; content: string } | null> {
    try {
      const content = await fs.readFile(filePath, "utf8");
      const parsed = JSON.parse(content);
      return { record: parseStoredAgentRecord(parsed), content };
    } catch (error) {
      if (
        await quarantineIfCorrupt({
          filePath,
          storeDir: this.baseDir,
          storeLabel: "agent record",
          logger: this.logger,
        })
      ) {
        this.quarantinedRecordCount += 1;
        return null;
      }
      this.logger.error({ err: error, filePath }, "Skipping invalid agent record");
      return null;
    }
  }

  private buildRecordPath(record: StoredAgentRecord): string {
    const projectDir = projectDirNameFromCwd(record.cwd);
    return path.join(this.baseDir, projectDir, `${record.id}.json`);
  }

  private addIndexedPath(agentId: string, filePath: string): void {
    const paths = this.pathsById.get(agentId) ?? new Set<string>();
    paths.add(filePath);
    this.pathsById.set(agentId, paths);
  }

  private removeIndexedPath(agentId: string, filePath: string): void {
    const paths = this.pathsById.get(agentId);
    if (!paths) {
      return;
    }
    paths.delete(filePath);
    if (paths.size === 0) {
      this.pathsById.delete(agentId);
    }
  }

  private indexOwner(record: StoredAgentRecord): void {
    this.indexWorkspace(record);
    this.removeOwnerIndex(record.id);
    if (record.owner?.kind === "daemon") {
      const key = daemonExecutionKey(record.owner);
      const previousAgentId = this.daemonAgentIdsByExecution.get(key);
      if (previousAgentId && previousAgentId !== record.id) {
        this.daemonExecutionKeysByAgentId.delete(previousAgentId);
      }
      this.daemonAgentIdsByExecution.set(key, record.id);
      this.daemonExecutionKeysByAgentId.set(record.id, key);
    }
  }

  private removeOwnerIndex(agentId: string): void {
    const key = this.daemonExecutionKeysByAgentId.get(agentId);
    if (!key) return;
    if (this.daemonAgentIdsByExecution.get(key) === agentId) {
      this.daemonAgentIdsByExecution.delete(key);
    }
    this.daemonExecutionKeysByAgentId.delete(agentId);
  }

  /**
   * The caught tail of the agent's write queue: resolves once every write
   * queued so far has settled, absorbing any rejection so waiting never
   * fails just because an earlier write did. Callers that must observe their
   * own write's outcome await the promise queueRecordMutation returns.
   */
  private waitForPendingWrite(agentId: string): Promise<void> {
    return (this.pendingWrites.get(agentId) ?? Promise.resolve()).catch(() => undefined);
  }
}

function parseCopy(content: string): StoredAgentRecord | null {
  try {
    return parseStoredAgentRecord(JSON.parse(content));
  } catch {
    return null;
  }
}

function projectDirNameFromCwd(cwd: string): string {
  // path.win32.parse handles drive letters, UNC roots, and Unix roots on all platforms
  const { root } = path.win32.parse(cwd);
  const withoutRoot = cwd.slice(root.length).replace(/[\\/]+$/, "");
  // Sanitize root: strip colons and separators, keep letters (e.g. "C:\" → "C", "\\server\share\" → "server-share")
  const sanitizedRoot = root.replace(/[:\\/]+/g, "-").replace(/^-+|-+$/g, "");
  const prefix = sanitizedRoot ? sanitizedRoot + "-" : "";
  if (!withoutRoot) {
    return sanitizedRoot || "root";
  }
  return prefix + withoutRoot.replace(/[\\/]+/g, "-");
}
