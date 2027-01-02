// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { z } from "zod";
import {
  AgentBackgroundWorkSummarySchema,
  AgentMetricSchema,
  AgentStatusSchema,
  AgentTimelineItemPayloadSchema,
  WorkspaceScriptPayloadSchema,
  type WorkspaceDescriptorPayload,
  type WorkspaceProjectDescriptorPayload,
  type WorkspaceScriptPayload,
} from "@getpaseo/protocol/messages";
import { AgentProviderSchema } from "@getpaseo/protocol/provider-manifest";
import type { PluginTimelineData } from "@lyre/plugin";
import {
  normalizeProjectDescriptor,
  normalizeWorkspaceDescriptor,
  type Agent,
  type AgentTimelineCursorState,
  type ProjectDescriptor,
  type WorkspaceDescriptor,
} from "@/stores/session-store";
import {
  isUnreconciledLocalUserMessage,
  type AgentToolCallData,
  type StreamItem,
  type TimelinePosition,
} from "@/types/stream";
import type { UnsettledTurn } from "@/timeline/turn-liveness";
import { normalizeAgentSnapshot } from "@/utils/agent-snapshots";
import { clearLegacyReplicaCache } from "./legacy-cleanup";
import { createHostMutationTracker } from "./host-mutation-tracker";
import { replicaPayloadBytes } from "./payload-bytes";
import { replicaPayloadHash } from "./payload-hash";
import {
  REPLICA_SINGLETON_ROW_ID,
  type ReplicaRow,
  type ReplicaRowChanges,
  type ReplicaRowKey,
  type ReplicaRowKind,
  type ReplicaRowSize,
  type ReplicaRowStore,
} from "./row-store";

export type DirectoryReplicaMutation =
  | { kind: "agent"; type: "upsert"; id: string; value: Agent }
  | { kind: "agent"; type: "delete"; id: string }
  | { kind: "workspace"; type: "upsert"; id: string; value: WorkspaceDescriptor }
  | { kind: "workspace"; type: "delete"; id: string }
  | { kind: "project"; type: "upsert"; id: string; value: ProjectDescriptor }
  | { kind: "project"; type: "delete"; id: string };

export interface CachedDirectory {
  agents: Map<string, Agent>;
  workspaces: Map<string, WorkspaceDescriptor>;
  projects: Map<string, ProjectDescriptor>;
  checkpoint?: DirectoryCheckpoint;
}

export interface CachedWorkspace {
  workspace: WorkspaceDescriptor;
  project?: ProjectDescriptor;
}

export interface DirectoryCursor {
  generation: string;
  afterSeq: number;
}

export interface DirectoryCheckpoint {
  projects?: DirectoryCursor;
  workspaces?: DirectoryCursor;
  agents?: DirectoryCursor;
}

export interface CachedTimeline {
  agentId: string;
  items: StreamItem[];
  range: AgentTimelineCursorState | null;
  /** History exists before the first item, on the host or dropped to fit the cache. */
  hasOlder: boolean;
  /** Set when these messages were captured while a turn was open and not yet caught up. */
  unsettledTurn?: UnsettledTurn;
}

// Retain complete message heads, but coalesce their growing snapshots rather
// than rewriting the full timeline for every stream update. Explicit flushes
// and terminal agent updates bypass this bounded crash-recovery window.
const PERSIST_DELAY_MS = 1_500;
const MAX_TIMELINE_ITEMS = 200;
// UTF-8 bytes of one chat's stored payload. A chat that outgrows the host budget would evict every
// other row of its host.
const MAX_TIMELINE_BYTES = 2 * 1024 * 1024;
const MAX_CACHE_BYTES = 32 * 1024 * 1024;
const IsoDateSchema = z.iso.datetime();
const TimelinePositionSchema = z.strictObject({
  epoch: z.string(),
  seq: z.number().int().nonnegative(),
  // COMPAT(timelineRewindOperations): absent on caches written before rows were anchored, added in
  // v0.18.0, remove after 2027-05-25. Such a cache is not restored; the chat loads its tail instead.
  anchorSeq: z.number().int().nonnegative().optional(),
});
type StoredTimelinePosition = z.infer<typeof TimelinePositionSchema>;

function isAnchored(position: StoredTimelinePosition | undefined): boolean {
  return position === undefined || position.anchorSeq !== undefined;
}
const PluginTimelineDataSchema: z.ZodType<PluginTimelineData> = z.lazy(() =>
  z.union([
    z.null(),
    z.boolean(),
    z.number(),
    z.string(),
    z.array(PluginTimelineDataSchema),
    z.record(z.string(), PluginTimelineDataSchema),
  ]),
);

const TimelineItemBaseShape = {
  id: z.string(),
  timelineCursor: TimelinePositionSchema.optional(),
  turnMetrics: z.array(AgentMetricSchema).optional(),
  // COMPAT(active-turn-membership): absent on caches written before turn membership.
  turnId: z.string().optional(),
  timestamp: IsoDateSchema,
};

const TodoEntrySchema = z.strictObject({
  text: z.string(),
  completed: z.boolean(),
  id: z.string().optional(),
  status: z.enum(["pending", "in_progress", "completed"]).optional(),
  activeForm: z.string().optional(),
});

const TaskActivitySchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("created"), count: z.number().int().nonnegative() }),
  z.strictObject({
    type: z.enum(["added", "started", "completed"]),
    task: z.string(),
  }),
]);

const StoredTimelineItemSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...TimelineItemBaseShape,
    kind: z.literal("user_message"),
    clientMessageId: z.string().optional(),
    messageId: z.string().optional(),
    text: z.string(),
  }),
  z.strictObject({
    ...TimelineItemBaseShape,
    kind: z.literal("assistant_message"),
    messageId: z.string().optional(),
    text: z.string(),
    // Reject old caches containing display fragments; refetch the complete source text.
  }),
  z.strictObject({
    ...TimelineItemBaseShape,
    kind: z.literal("thought"),
    text: z.string(),
    status: z.enum(["loading", "ready"]),
  }),
  z.strictObject({
    ...TimelineItemBaseShape,
    kind: z.literal("todo_list"),
    provider: AgentProviderSchema,
    items: z.array(TodoEntrySchema),
    activity: TaskActivitySchema,
  }),
  z.strictObject({
    ...TimelineItemBaseShape,
    kind: z.literal("notification"),
    sourceType: z.enum(["error", "notification"]),
    level: z.enum(["info", "warning", "error"]),
    message: z.string(),
    nudgeId: z.string().optional(),
  }),
  z.strictObject({
    ...TimelineItemBaseShape,
    kind: z.literal("compaction"),
    status: z.enum(["loading", "completed"]),
    trigger: z.enum(["auto", "manual"]).optional(),
    preTokens: z.number().nonnegative().optional(),
  }),
  z.strictObject({
    ...TimelineItemBaseShape,
    kind: z.literal("provider_switch"),
    fromProvider: AgentProviderSchema,
    toProvider: AgentProviderSchema,
    fromModel: z.string().nullable().optional(),
    toModel: z.string().nullable().optional(),
    fromSessionId: z.string().nullable().optional(),
    toSessionId: z.string().nullable().optional(),
    context: z.strictObject({
      includedItems: z.number().int().nonnegative(),
      truncated: z.boolean(),
      charCount: z.number().int().nonnegative(),
      budgetChars: z.number().int().positive(),
      omittedReasons: z.array(z.string()).optional(),
    }),
  }),
  z.strictObject({
    ...TimelineItemBaseShape,
    kind: z.literal("tool_call"),
    provider: AgentProviderSchema,
    item: AgentTimelineItemPayloadSchema.refine((item) => item.type === "tool_call"),
  }),
  z.strictObject({
    ...TimelineItemBaseShape,
    kind: z.literal("plugin"),
    pluginId: z.string(),
    pluginItemId: z.string(),
    itemKind: z.string(),
    version: z.number().int().positive(),
    data: PluginTimelineDataSchema,
  }),
]);

const AgentCapabilitiesSchema = z.strictObject({
  supportsStreaming: z.boolean(),
  supportsSessionPersistence: z.boolean(),
  supportsSessionListing: z.boolean().optional(),
  supportsDynamicModes: z.boolean(),
  supportsMcpServers: z.boolean(),
  supportsReasoningStream: z.boolean(),
  supportsToolInvocations: z.boolean(),
  supportsRewindConversation: z.boolean().optional(),
  supportsRewindFiles: z.boolean().optional(),
  supportsRewindBoth: z.boolean().optional(),
  // COMPAT(supportsActiveTurnSteering): written by v0.21.1 caches, remove after 2027-06-16.
  supportsActiveTurnSteering: z.boolean().optional(),
});

const StoredProjectCheckoutSchema = z.union([
  z.strictObject({
    cwd: z.string(),
    isGit: z.literal(false),
    currentBranch: z.null(),
    remoteUrl: z.null(),
    worktreeRoot: z.null(),
    isPaseoOwnedWorktree: z.literal(false),
    mainRepoRoot: z.null(),
  }),
  z.strictObject({
    cwd: z.string(),
    isGit: z.literal(true),
    currentBranch: z.string().nullable(),
    remoteUrl: z.string().nullable(),
    worktreeRoot: z.string(),
    isPaseoOwnedWorktree: z.literal(false),
    mainRepoRoot: z.string().nullable(),
  }),
  z.strictObject({
    cwd: z.string(),
    isGit: z.literal(true),
    currentBranch: z.string().nullable(),
    remoteUrl: z.string().nullable(),
    worktreeRoot: z.string(),
    isPaseoOwnedWorktree: z.literal(true),
    mainRepoRoot: z.string(),
  }),
]);

const StoredProjectPlacementSchema = z.strictObject({
  projectKey: z.string(),
  projectName: z.string(),
  workspaceName: z.string().nullable().optional(),
  checkout: StoredProjectCheckoutSchema,
});

const StoredAgentSnapshotSchema = z.strictObject({
  id: z.string(),
  provider: AgentProviderSchema,
  cwd: z.string(),
  workspaceId: z.string().optional(),
  model: z.string().nullable(),
  thinkingOptionId: z.string().nullable().optional(),
  createdAt: IsoDateSchema,
  updatedAt: IsoDateSchema,
  lastUserMessageAt: IsoDateSchema.nullable(),
  status: AgentStatusSchema,
  backgroundWork: AgentBackgroundWorkSummarySchema.optional(),
  waitingOn: z.number().int().nonnegative().optional(),
  activeTurn: z
    .strictObject({
      turnId: z.string(),
      startedAt: IsoDateSchema.nullable(),
    })
    .nullable()
    .optional(),
  capabilities: AgentCapabilitiesSchema,
  currentModeId: z.string().nullable(),
  availableModes: z.array(z.never()).max(0),
  pendingPermissions: z.array(z.never()).max(0),
  persistence: z.null(),
  lastError: z.string().optional(),
  title: z.string().nullable(),
  labels: z.record(z.string(), z.string()),
  // Require metadata so older rows invalidate the agent cursor and refetch from the daemon.
  metadata: z.record(z.string(), z.unknown() as z.ZodType<JsonValue>),
  // Optional: clients without background_agents never received a background agent to cache.
  background: z.boolean().optional(),
  requiresAttention: z.boolean().optional(),
  attentionReason: z.enum(["finished", "error", "permission"]).nullable().optional(),
  attentionTimestamp: IsoDateSchema.nullable().optional(),
  archivedAt: IsoDateSchema.nullable().optional(),
});

const StoredAgentSchema = z.strictObject({
  snapshot: StoredAgentSnapshotSchema,
  turn: z
    .discriminatedUnion("phase", [
      z.strictObject({ phase: z.literal("idle") }),
      z.strictObject({
        phase: z.literal("open"),
        turnId: z.string().nullable(),
        startedAt: IsoDateSchema.nullable(),
      }),
    ])
    .optional(),
  // Null: the agent's workspace belongs to no project. Absent: no placement has arrived yet.
  projectPlacement: StoredProjectPlacementSchema.nullable().optional(),
  lastActivityAt: IsoDateSchema,
});

// A saved chat is trusted only when this version wrote it. Earlier builds could save a chat with
// rows missing, repeated or stuck in an old state, under a range the computer answers as current,
// so it would never be corrected. Their copies have no version. A rejected chat is read from the
// computer when it is next opened; no other row kind is touched.
const TIMELINE_VERSION = 1 as const;

const StoredTimelineSchema = z.strictObject({
  version: z.literal(TIMELINE_VERSION),
  agentId: z.string(),
  attachmentCoverageVersion: z.literal(1).optional(),
  items: z.array(StoredTimelineItemSchema),
  range: z
    .strictObject({
      epoch: z.string(),
      startSeq: z.number().int().nonnegative(),
      endSeq: z.number().int().nonnegative(),
      activeSegmentStartSeq: z.number().int().nonnegative().optional(),
    })
    .nullable(),
  hasOlder: z.boolean(),
  unsettledTurn: z
    .strictObject({ turnId: z.string().nullable(), startedAt: IsoDateSchema.nullable() })
    .optional(),
});

type StoredAgent = z.infer<typeof StoredAgentSchema>;
type StoredTimeline = z.infer<typeof StoredTimelineSchema>;
type StoredTimelineItem = z.infer<typeof StoredTimelineItemSchema>;
type StoredToolCall = Extract<StoredTimelineItem, { kind: "tool_call" }>["item"];
type StoredWorkspace = Omit<
  WorkspaceDescriptorPayload,
  "createdAt" | "lastUserMessageAt" | "waitingOn" | "heartbeatCount" | "metadata" | "scripts"
> & {
  createdAt: string | null;
  lastUserMessageAt: string | null;
  background: boolean;
  metadata: Record<string, JsonValue>;
  waitingOn: number | null;
  heartbeatCount: number | null;
  activityAt: null;
  scripts: WorkspaceScriptPayload[];
};

type StoredProject = WorkspaceProjectDescriptorPayload;

interface ReplicaCacheOptions {
  maxBytes?: number;
  clearLegacyCache?: () => Promise<void>;
}

/** A timeline within the per-chat budget, as the value to restore and as the payload to store. */
interface EncodedTimeline {
  stored: StoredTimeline;
  payload: string;
}

type StructuredReplicaUpsert =
  | { serverId: string; kind: "agent"; id: string; value: Agent }
  | { serverId: string; kind: "workspace"; id: string; value: WorkspaceDescriptor }
  | { serverId: string; kind: "project"; id: string; value: ProjectDescriptor }
  | { serverId: string; kind: "timeline"; id: string; value: CachedTimeline }
  | { serverId: string; kind: "checkpoint"; id: string; value: DirectoryCheckpoint };

// Match Paseo's directory checkpoint version. Older cursors trigger one fresh
// directory snapshot without discarding readable cached rows or timelines.
const DIRECTORY_CHECKPOINT_VERSION = 5;

const CHECKPOINT_CURSOR_KEYS = new Set<string>(["projects", "workspaces", "agents"]);

function serializeDirectoryCheckpoint(cursors: DirectoryCheckpoint) {
  return { version: DIRECTORY_CHECKPOINT_VERSION, cursors };
}

function deserializeDirectoryCheckpoint(payload: string): DirectoryCheckpoint {
  const raw: unknown = JSON.parse(payload);
  if (!isRecord(raw) || raw.version !== DIRECTORY_CHECKPOINT_VERSION || !isRecord(raw.cursors)) {
    throw new Error("Invalid replica checkpoint payload");
  }
  for (const [key, value] of Object.entries(raw.cursors)) {
    if (!CHECKPOINT_CURSOR_KEYS.has(key) || (value !== undefined && !isDirectoryCursor(value))) {
      throw new Error("Invalid replica checkpoint cursor");
    }
  }
  return raw.cursors as DirectoryCheckpoint;
}

function deserializeTimeline(stored: StoredTimeline | null): CachedTimeline | null {
  if (!stored) {
    return null;
  }
  // Older caches could certify text-only rows after dropping remote image bytes.
  const needsAttachmentRefresh =
    stored.attachmentCoverageVersion !== 1 &&
    stored.items.some((item) => item.kind === "user_message");
  // A rewind retires rows by anchor, so an unanchored row could not be retired.
  if (!stored.items.every((item) => isAnchored(item.timelineCursor))) {
    return null;
  }
  return {
    agentId: stored.agentId,
    items: stored.items.map(deserializeTimelineItem),
    range: needsAttachmentRefresh ? null : stored.range,
    hasOlder: needsAttachmentRefresh ? false : stored.hasOlder,
    ...(stored.unsettledTurn
      ? {
          unsettledTurn: {
            turnId: stored.unsettledTurn.turnId,
            startedAt: stored.unsettledTurn.startedAt
              ? new Date(stored.unsettledTurn.startedAt)
              : null,
          },
        }
      : {}),
  };
}

function timelineBase(item: StreamItem) {
  return {
    id: item.id,
    ...(item.timelineCursor ? { timelineCursor: item.timelineCursor } : {}),
    ...(item.turnId ? { turnId: item.turnId } : {}),
    ...(item.turnMetrics ? { turnMetrics: item.turnMetrics } : {}),
    timestamp: item.timestamp.toISOString(),
  };
}

function serializeAgentToolCall(data: AgentToolCallData): StoredToolCall {
  const base = {
    type: "tool_call" as const,
    callId: data.callId,
    name: data.name,
    detail: data.detail,
    ...(data.mcp ? { mcp: data.mcp } : {}),
    ...(data.metadata ? { metadata: data.metadata } : {}),
    ...(data.agentMessage ? { agentMessage: data.agentMessage } : {}),
  };
  switch (data.status) {
    case "running":
    case "completed":
    case "canceled":
      return { ...base, status: data.status, error: null };
    case "failed":
      return { ...base, status: data.status, error: data.error };
  }
}

function serializeProviderSwitchItem(
  base: ReturnType<typeof timelineBase>,
  item: Extract<StreamItem, { kind: "provider_switch" }>,
): StoredTimelineItem | null {
  if (!item.context || item.pendingClientMessageId !== undefined) {
    return null;
  }
  return {
    ...base,
    kind: item.kind,
    fromProvider: item.fromProvider,
    toProvider: item.toProvider,
    ...(item.fromModel !== undefined ? { fromModel: item.fromModel } : {}),
    ...(item.toModel !== undefined ? { toModel: item.toModel } : {}),
    ...(item.fromSessionId !== undefined ? { fromSessionId: item.fromSessionId } : {}),
    ...(item.toSessionId !== undefined ? { toSessionId: item.toSessionId } : {}),
    context: item.context,
  };
}

function serializeTimelineItem(item: StreamItem): StoredTimelineItem | null {
  const base = timelineBase(item);
  switch (item.kind) {
    case "user_message":
      return {
        ...base,
        kind: item.kind,
        ...(item.clientMessageId ? { clientMessageId: item.clientMessageId } : {}),
        ...(item.messageId ? { messageId: item.messageId } : {}),
        text: item.text,
      };
    case "assistant_message":
      return {
        ...base,
        kind: item.kind,
        ...(item.messageId ? { messageId: item.messageId } : {}),
        text: item.text,
      };
    case "thought":
      return { ...base, kind: item.kind, text: item.text, status: item.status };
    case "todo_list":
      return {
        ...base,
        kind: item.kind,
        provider: item.provider,
        items: item.items,
        activity: item.activity,
      };
    case "notification":
      return {
        ...base,
        kind: item.kind,
        sourceType: item.sourceType,
        level: item.level,
        message: item.message,
        ...(item.nudgeId ? { nudgeId: item.nudgeId } : {}),
      };
    case "compaction":
      return {
        ...base,
        kind: item.kind,
        status: item.status,
        ...(item.trigger ? { trigger: item.trigger } : {}),
        ...(item.preTokens !== undefined ? { preTokens: item.preTokens } : {}),
      };
    case "provider_switch":
      return serializeProviderSwitchItem(base, item);
    case "tool_call":
      if (item.payload.source !== "agent") return null;
      return {
        ...base,
        kind: item.kind,
        provider: item.payload.data.provider,
        item: serializeAgentToolCall(item.payload.data),
      };
    case "plugin":
      return {
        ...base,
        kind: item.kind,
        pluginId: item.pluginId,
        pluginItemId: item.pluginItemId,
        itemKind: item.itemKind,
        version: item.version,
        data: item.data,
      };
    // A folded turn's summary row is presentation, not timeline.
    case "turn_summary":
      return null;
  }
}

function anchoredPosition(position: StoredTimelinePosition | undefined): {
  timelineCursor?: TimelinePosition;
} {
  if (!position || position.anchorSeq === undefined) return {};
  return {
    timelineCursor: { epoch: position.epoch, seq: position.seq, anchorSeq: position.anchorSeq },
  };
}

function deserializeTimelineItem(item: StoredTimelineItem): StreamItem {
  if (item.kind === "plugin") {
    return {
      id: item.id,
      ...anchoredPosition(item.timelineCursor),
      ...(item.turnId ? { turnId: item.turnId } : {}),
      ...(item.turnMetrics ? { turnMetrics: item.turnMetrics } : {}),
      timestamp: new Date(item.timestamp),
      kind: item.kind,
      pluginId: item.pluginId,
      pluginItemId: item.pluginItemId,
      itemKind: item.itemKind,
      version: item.version,
      data: item.data,
    };
  }
  return deserializeBuiltinTimelineItem(item);
}

// COMPAT(userMessageRowId): added in v0.18.2, remove after 2027-06-01.
// Earlier builds stored batched user rows under the shared provider messageId instead of clientMessageId.
function storedUserMessageRowId(
  item: Extract<StoredTimelineItem, { kind: "user_message" }>,
): string {
  return item.clientMessageId && item.id === item.messageId ? item.clientMessageId : item.id;
}

function deserializeProviderSwitchItem(
  base: { id: string; timelineCursor?: TimelinePosition; turnId?: string; timestamp: Date },
  item: Extract<StoredTimelineItem, { kind: "provider_switch" }>,
): StreamItem {
  return {
    ...base,
    kind: item.kind,
    fromProvider: item.fromProvider,
    toProvider: item.toProvider,
    ...(item.fromModel !== undefined ? { fromModel: item.fromModel } : {}),
    ...(item.toModel !== undefined ? { toModel: item.toModel } : {}),
    ...(item.fromSessionId !== undefined ? { fromSessionId: item.fromSessionId } : {}),
    ...(item.toSessionId !== undefined ? { toSessionId: item.toSessionId } : {}),
    context: item.context,
  };
}

function deserializeBuiltinTimelineItem(
  item: Exclude<StoredTimelineItem, { kind: "plugin" }>,
): StreamItem {
  const base = {
    id: item.id,
    ...anchoredPosition(item.timelineCursor),
    ...(item.turnId ? { turnId: item.turnId } : {}),
    ...(item.turnMetrics ? { turnMetrics: item.turnMetrics } : {}),
    timestamp: new Date(item.timestamp),
  };
  switch (item.kind) {
    case "user_message":
      return {
        ...base,
        id: storedUserMessageRowId(item),
        kind: item.kind,
        ...(item.clientMessageId ? { clientMessageId: item.clientMessageId } : {}),
        ...(item.messageId ? { messageId: item.messageId } : {}),
        text: item.text,
      };
    case "assistant_message":
      return {
        ...base,
        kind: item.kind,
        ...(item.messageId ? { messageId: item.messageId } : {}),
        text: item.text,
      };
    case "thought":
      return { ...base, kind: item.kind, text: item.text, status: item.status };
    case "todo_list":
      return {
        ...base,
        kind: item.kind,
        provider: item.provider,
        items: item.items,
        activity: item.activity,
      };
    case "notification":
      return {
        ...base,
        kind: item.kind,
        sourceType: item.sourceType,
        level: item.level,
        message: item.message,
        ...(item.nudgeId ? { nudgeId: item.nudgeId } : {}),
      };
    case "compaction":
      return {
        ...base,
        kind: item.kind,
        status: item.status,
        ...(item.trigger ? { trigger: item.trigger } : {}),
        ...(item.preTokens !== undefined ? { preTokens: item.preTokens } : {}),
      };
    case "provider_switch":
      return deserializeProviderSwitchItem(base, item);
    case "tool_call":
      return {
        ...base,
        kind: item.kind,
        payload: { source: "agent", data: deserializeAgentToolCall(item) },
      };
  }
}

function deserializeAgentToolCall(
  stored: Extract<StoredTimelineItem, { kind: "tool_call" }>,
): AgentToolCallData {
  const tool = stored.item;
  if (tool.type !== "tool_call") {
    throw new Error("Stored tool call contains a non-tool timeline item");
  }
  return {
    provider: stored.provider,
    callId: tool.callId,
    name: tool.name,
    status: tool.status,
    error: tool.error,
    detail: tool.detail,
    ...(tool.mcp ? { mcp: tool.mcp } : {}),
    ...(tool.metadata ? { metadata: tool.metadata } : {}),
    ...(tool.agentMessage ? { agentMessage: tool.agentMessage } : {}),
  };
}

function serializeAgentTurn(agent: Agent): NonNullable<StoredAgent["turn"]> {
  if (agent.turn.phase !== "open") return { phase: "idle" };
  return {
    phase: "open",
    turnId: agent.turn.turnId,
    startedAt: agent.turn.startedAt?.toISOString() ?? null,
  };
}

function serializeAgentCapabilities(
  capabilities: Agent["capabilities"],
): StoredAgent["snapshot"]["capabilities"] {
  return {
    supportsStreaming: capabilities.supportsStreaming,
    supportsSessionPersistence: capabilities.supportsSessionPersistence,
    ...(capabilities.supportsSessionListing !== undefined
      ? { supportsSessionListing: capabilities.supportsSessionListing }
      : {}),
    supportsDynamicModes: capabilities.supportsDynamicModes,
    supportsMcpServers: capabilities.supportsMcpServers,
    supportsReasoningStream: capabilities.supportsReasoningStream,
    supportsToolInvocations: capabilities.supportsToolInvocations,
    ...(capabilities.supportsRewindConversation !== undefined
      ? { supportsRewindConversation: capabilities.supportsRewindConversation }
      : {}),
    ...(capabilities.supportsRewindFiles !== undefined
      ? { supportsRewindFiles: capabilities.supportsRewindFiles }
      : {}),
    ...(capabilities.supportsRewindBoth !== undefined
      ? { supportsRewindBoth: capabilities.supportsRewindBoth }
      : {}),
  };
}

function serializeAgent(agent: Agent): StoredAgent {
  const snapshot = {
    id: agent.id,
    provider: agent.provider,
    cwd: agent.cwd,
    ...(agent.workspaceId ? { workspaceId: agent.workspaceId } : {}),
    model: agent.model,
    thinkingOptionId: agent.thinkingOptionId ?? null,
    createdAt: agent.createdAt.toISOString(),
    updatedAt: agent.updatedAt.toISOString(),
    lastUserMessageAt: agent.lastUserMessageAt?.toISOString() ?? null,
    status: agent.status,
    ...(agent.turn.phase === "open" && agent.turn.turnId
      ? {
          activeTurn: {
            turnId: agent.turn.turnId,
            startedAt: agent.turn.startedAt?.toISOString() ?? null,
          },
        }
      : {}),
    capabilities: serializeAgentCapabilities(agent.capabilities),
    currentModeId: agent.currentModeId,
    availableModes: [],
    pendingPermissions: [],
    persistence: null,
    ...(agent.lastError ? { lastError: agent.lastError } : {}),
    title: agent.title,
    labels: agent.labels,
    metadata: agent.metadata ?? {},
    ...(agent.background ? { background: true } : {}),
    requiresAttention: agent.requiresAttention ?? false,
    backgroundWork: agent.backgroundWork,
    waitingOn: agent.waitingOn,
    attentionReason: agent.attentionReason ?? null,
    attentionTimestamp: agent.attentionTimestamp?.toISOString() ?? null,
    archivedAt: agent.archivedAt?.toISOString() ?? null,
  };
  return {
    snapshot,
    turn: serializeAgentTurn(agent),
    projectPlacement: agent.projectPlacement,
    lastActivityAt: agent.lastActivityAt.toISOString(),
  };
}

function deserializeAgent(serverId: string, stored: StoredAgent): Agent {
  const normalized = normalizeAgentSnapshot(stored.snapshot, serverId);
  let turn = normalized.turn;
  if (stored.turn?.phase === "idle") turn = { phase: "idle", cancellationRequestId: null };
  if (stored.turn?.phase === "open") {
    turn = {
      phase: "open",
      turnId: stored.turn.turnId,
      startedAt: stored.turn.startedAt ? new Date(stored.turn.startedAt) : null,
      cancellationRequestId: null,
    };
  }
  return {
    ...normalized,
    turn,
    lastActivityAt: new Date(stored.lastActivityAt),
    projectPlacement: stored.projectPlacement,
  };
}

const PROJECT_KINDS = new Set<string>(["git", "non_git", "directory"]);
const WORKSPACE_KINDS = new Set<string>(["directory", "local_checkout", "checkout", "worktree"]);
const WORKSPACE_STATUSES = new Set<string>([
  "needs_input",
  "failed",
  "running",
  "waiting",
  "attention",
  "done",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isDirectoryCursor(value: unknown): value is DirectoryCursor {
  return (
    isRecord(value) && typeof value.generation === "string" && isNonNegativeInt(value.afterSeq)
  );
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && value.length >= 10 && !Number.isNaN(Date.parse(value));
}

function isNullableIsoDate(value: unknown): value is string | null {
  return value === null || isIsoDate(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isStoredWorkspaceIdentity(raw: Record<string, unknown>): boolean {
  return (
    isNullableString(raw.projectId) &&
    isNullableString(raw.projectDisplayName) &&
    isNullableString(raw.projectCustomName) &&
    isNullableString(raw.projectCustomIconRevision) &&
    isNullableString(raw.projectRootPath) &&
    (raw.parentWorkspaceId === undefined || typeof raw.parentWorkspaceId === "string") &&
    typeof raw.workspaceDirectory === "string" &&
    (raw.projectKind === null ||
      (typeof raw.projectKind === "string" && PROJECT_KINDS.has(raw.projectKind))) &&
    typeof raw.workspaceKind === "string" &&
    WORKSPACE_KINDS.has(raw.workspaceKind) &&
    typeof raw.name === "string" &&
    isNullableString(raw.title) &&
    isNullableString(raw.pinnedAt)
  );
}

function isNullableDiffStat(value: unknown): boolean {
  return (
    value === null ||
    (isRecord(value) && typeof value.additions === "number" && typeof value.deletions === "number")
  );
}

function isStoredWorkspaceState(raw: Record<string, unknown>): boolean {
  return (
    // Require sort timestamps, background, metadata, waitingOn, and heartbeatCount so older rows
    // invalidate the workspace cursor and refetch from the daemon.
    isNullableIsoDate(raw.createdAt) &&
    isNullableIsoDate(raw.lastUserMessageAt) &&
    isNullableIsoDate(raw.statusEnteredAt) &&
    typeof raw.background === "boolean" &&
    (raw.labels === undefined || Array.isArray(raw.labels)) &&
    isRecord(raw.metadata) &&
    typeof raw.status === "string" &&
    WORKSPACE_STATUSES.has(raw.status) &&
    (raw.waitingOn === null || isNonNegativeInt(raw.waitingOn)) &&
    (raw.heartbeatCount === null || isNonNegativeInt(raw.heartbeatCount)) &&
    raw.activityAt === null &&
    isNullableString(raw.archivingAt) &&
    isNullableDiffStat(raw.diffStat) &&
    Array.isArray(raw.scripts) &&
    raw.scripts.every((script) => WorkspaceScriptPayloadSchema.safeParse(script).success)
  );
}

function parseStoredWorkspace(payload: string, expectedId: string): StoredWorkspace {
  const raw: unknown = JSON.parse(payload);
  if (!isRecord(raw)) throw new Error("Invalid replica workspace payload");
  if (raw.id !== expectedId) throw new Error("Replica workspace row id mismatch");
  if (!isStoredWorkspaceIdentity(raw) || !isStoredWorkspaceState(raw)) {
    throw new Error("Invalid replica workspace payload");
  }
  return raw as unknown as StoredWorkspace;
}

function parseStoredProject(payload: string, expectedId: string): StoredProject {
  const raw: unknown = JSON.parse(payload);
  if (!isRecord(raw)) throw new Error("Invalid replica project payload");
  if (raw.projectId !== expectedId) throw new Error("Replica project row id mismatch");
  if (
    typeof raw.projectDisplayName !== "string" ||
    !isNullableString(raw.projectCustomName) ||
    !isNullableString(raw.projectCustomIconRevision) ||
    typeof raw.projectRootPath !== "string" ||
    typeof raw.projectKind !== "string" ||
    !PROJECT_KINDS.has(raw.projectKind)
  ) {
    throw new Error("Invalid replica project payload");
  }
  return raw as unknown as StoredProject;
}

function restoreWorkspace(stored: StoredWorkspace): WorkspaceDescriptor {
  return normalizeWorkspaceDescriptor({
    ...stored,
    createdAt: stored.createdAt ?? undefined,
    waitingOn: stored.waitingOn ?? undefined,
    heartbeatCount: stored.heartbeatCount ?? undefined,
  });
}

function serializeWorkspace(workspace: WorkspaceDescriptor): StoredWorkspace {
  return {
    parentWorkspaceId: workspace.parentWorkspaceId,
    createdAt: workspace.createdAt?.toISOString() ?? null,
    lastUserMessageAt: workspace.lastUserMessageAt?.toISOString() ?? null,
    id: workspace.id,
    projectId: workspace.projectId,
    projectDisplayName: workspace.projectDisplayName,
    projectCustomName: workspace.projectCustomName ?? null,
    projectCustomIconRevision: workspace.projectCustomIconRevision ?? null,
    projectRootPath: workspace.projectRootPath,
    workspaceDirectory: workspace.workspaceDirectory,
    worktreeSlug: workspace.worktreeSlug,
    projectKind: workspace.projectKind,
    workspaceKind: workspace.workspaceKind,
    background: workspace.background ?? false,
    name: workspace.name,
    title: workspace.title ?? null,
    branch: workspace.branch ?? null,
    pinnedAt: workspace.pinnedAt ?? null,
    labels: workspace.labels,
    metadata: workspace.metadata ?? {},
    status: workspace.status,
    statusEnteredAt: workspace.statusEnteredAt?.toISOString() ?? null,
    waitingOn: workspace.waitingOn ?? null,
    heartbeatCount: workspace.heartbeatCount ?? null,
    activityAt: null,
    archivingAt: workspace.archivingAt,
    diffStat: workspace.diffStat,
    scripts: workspace.scripts.map((script) => ({
      scriptName: script.scriptName,
      type: script.type,
      hostname: script.hostname,
      port: script.port,
      ...(script.localProxyUrl !== undefined ? { localProxyUrl: script.localProxyUrl } : {}),
      ...(script.publicProxyUrl !== undefined ? { publicProxyUrl: script.publicProxyUrl } : {}),
      proxyUrl: script.proxyUrl,
      ...(script.tunnel !== undefined ? { tunnel: script.tunnel } : {}),
      lifecycle: script.lifecycle,
      health: script.health,
      exitCode: script.exitCode,
      terminalId: script.terminalId,
    })),
    gitRuntime: workspace.gitRuntime,
    githubRuntime: workspace.githubRuntime,
    forge: workspace.forge,
    forgeWeb: workspace.forgeWeb,
  };
}

function serializeProject(project: ProjectDescriptor): StoredProject {
  return {
    projectId: project.projectId,
    ...(project.projectKey ? { projectKey: project.projectKey } : {}),
    projectDisplayName: project.projectDisplayName,
    projectCustomName: project.projectCustomName,
    projectCustomIconRevision: project.projectCustomIconRevision ?? null,
    projectIconRevision: project.projectIconRevision,
    projectRootPath: project.projectRootPath,
    projectKind: project.projectKind,
  };
}

function isTimelineItemStoredLosslessly(item: StreamItem): boolean {
  switch (item.kind) {
    case "user_message":
      return (
        (item.images?.length ?? 0) === 0 &&
        (item.inlineImages?.length ?? 0) === 0 &&
        (item.attachments?.length ?? 0) === 0
      );
    case "tool_call":
      return item.payload.source === "agent";
    default:
      return true;
  }
}

/** The range a restored copy of every item may claim, or null when the copy is for display only. */
function storableRange(timeline: CachedTimeline, items: StreamItem[]): StoredTimeline["range"] {
  const range = timeline.range;
  if (range === null || range.retainedRanges !== undefined) return null;
  const covered = items.every(
    (item) =>
      isTimelineItemStoredLosslessly(item) &&
      item.timelineCursor?.epoch === range.epoch &&
      item.timelineCursor.seq >= range.startSeq &&
      item.timelineCursor.seq <= range.endSeq,
  );
  if (!covered || !items.some((item) => item.timelineCursor?.seq === range.endSeq)) return null;
  return {
    epoch: range.epoch,
    startSeq: range.startSeq,
    endSeq: range.endSeq,
    ...(range.activeSegmentStartSeq !== undefined
      ? { activeSegmentStartSeq: range.activeSegmentStartSeq }
      : {}),
  };
}

/** Everything a stored timeline holds except its items, which are appended as the last key. */
function encodeTimelineEnvelope(
  timeline: CachedTimeline,
  coverage: Pick<StoredTimeline, "range" | "hasOlder">,
) {
  const fields = {
    version: TIMELINE_VERSION,
    agentId: timeline.agentId,
    attachmentCoverageVersion: 1 as const,
    ...coverage,
    ...(timeline.unsettledTurn
      ? {
          unsettledTurn: {
            turnId: timeline.unsettledTurn.turnId,
            startedAt: timeline.unsettledTurn.startedAt?.toISOString() ?? null,
          },
        }
      : {}),
  };
  const opening = `${JSON.stringify(fields).slice(0, -1)},"items":[`;
  return { fields, opening, bytes: replicaPayloadBytes(`${opening}]}`) };
}

/** Encodes items from the newest back, until the row or byte budget is spent. */
function encodeNewestItems(items: StreamItem[], maxBytes: number) {
  const encoded: Array<{ item: StoredTimelineItem; json: string }> = [];
  let bytes = 0;
  let start = items.length;
  while (start > 0 && encoded.length < MAX_TIMELINE_ITEMS) {
    const item = serializeTimelineItem(items[start - 1]);
    if (item) {
      const json = JSON.stringify(item);
      const separatorBytes = encoded.length > 0 ? 1 : 0;
      const itemBytes = replicaPayloadBytes(json) + separatorBytes;
      if (bytes + itemBytes > maxBytes) break;
      encoded.push({ item, json });
      bytes += itemBytes;
    }
    start -= 1;
  }
  return { encoded: encoded.toReversed(), bytes, reachesOldest: start === 0 };
}

function encodeTimeline(
  envelope: ReturnType<typeof encodeTimelineEnvelope>,
  encoded: ReturnType<typeof encodeNewestItems>["encoded"],
): EncodedTimeline {
  return {
    stored: { ...envelope.fields, items: encoded.map(({ item }) => item) },
    payload: `${envelope.opening}${encoded.map(({ json }) => json).join(",")}]}`,
  };
}

/** Null when not even the newest item fits the per-chat budget. */
function serializeTimeline(timeline: CachedTimeline): EncodedTimeline | null {
  const items = timeline.items.filter(
    (item) => item.kind !== "user_message" || !isUnreconciledLocalUserMessage(item),
  );
  // A copy without its oldest items claims no range, and there is history before it.
  const trimmed = encodeTimelineEnvelope(timeline, { range: null, hasOlder: true });
  const newest = encodeNewestItems(items, MAX_TIMELINE_BYTES - trimmed.bytes);
  if (newest.reachesOldest) {
    const storedEveryItem = newest.encoded.length === items.length;
    const whole = encodeTimelineEnvelope(timeline, {
      range: storedEveryItem ? storableRange(timeline, items) : null,
      hasOlder: timeline.hasOlder,
    });
    if (whole.bytes + newest.bytes <= MAX_TIMELINE_BYTES) {
      return encodeTimeline(whole, newest.encoded);
    }
  }
  // Every item may fit beside the smaller envelope only: drop one so that envelope holds.
  const kept = newest.reachesOldest ? newest.encoded.slice(1) : newest.encoded;
  return kept.length > 0 ? encodeTimeline(trimmed, kept) : null;
}

function rowKey(key: Pick<ReplicaRowKey, "kind" | "id">): string {
  return `${key.kind}\u0000${key.id}`;
}

function pendingRowKey(key: ReplicaRowKey): string {
  return `${key.serverId}\u0000${rowKey(key)}`;
}

// A write is sized twice, once to fit the budget and once when it is stored. Sizing walks the
// whole payload, so each written row is measured once.
const writtenRowSizes = new WeakMap<ReplicaRow, ReplicaRowSize>();

function rowSize(row: ReplicaRow): ReplicaRowSize {
  let size = writtenRowSizes.get(row);
  if (!size) {
    size = {
      serverId: row.serverId,
      kind: row.kind,
      id: row.id,
      bytes: replicaPayloadBytes(row.payload),
    };
    writtenRowSizes.set(row, size);
  }
  return size;
}

// Amble: an index entry may carry a fingerprint of the payload it last wrote, so an unchanged
// upsert is skipped without holding payloads in memory. Entries read back from the row store
// have none until the row is written again.
type StoredReplicaRow = ReplicaRowSize & { payloadHash?: string };

const writtenRowHashes = new WeakMap<ReplicaRow, string>();

function rowPayloadHash(row: ReplicaRow): string {
  let hash = writtenRowHashes.get(row);
  if (hash === undefined) {
    hash = replicaPayloadHash(row.payload);
    writtenRowHashes.set(row, hash);
  }
  return hash;
}

function sumBytes(rows: Iterable<ReplicaRowSize>): number {
  let bytes = 0;
  for (const row of rows) bytes += row.bytes;
  return bytes;
}

function parseJsonPayload(payload: string): unknown {
  return JSON.parse(payload);
}

function parseStoredPayload<Value>(schema: z.ZodType<Value>, payload: string): Value {
  const parsed = schema.safeParse(parseJsonPayload(payload));
  if (!parsed.success) throw new Error("Invalid replica row payload");
  return parsed.data;
}

function parseTimelineRow(row: ReplicaRow, agentId: string): CachedTimeline | null {
  const stored = parseStoredPayload(StoredTimelineSchema, row.payload);
  if (stored.agentId !== agentId) return null;
  return deserializeTimeline(stored);
}

interface DirectoryReadAccumulator {
  agents: Map<string, Agent>;
  workspaces: Map<string, WorkspaceDescriptor>;
  projects: Map<string, ProjectDescriptor>;
  checkpoint?: DirectoryCheckpoint;
}

interface PendingReplicaBatch {
  upserts: Map<string, StructuredReplicaUpsert>;
  deletes: Map<string, ReplicaRowKey>;
  baselines: Set<string>;
}

function createPendingBatch(): PendingReplicaBatch {
  return { upserts: new Map(), deletes: new Map(), baselines: new Set() };
}

function isPendingBatchEmpty(batch: PendingReplicaBatch): boolean {
  return batch.upserts.size === 0 && batch.deletes.size === 0 && batch.baselines.size === 0;
}

function dropBatchHost(batch: PendingReplicaBatch, serverId: string): void {
  batch.baselines.delete(serverId);
  for (const [key, row] of batch.upserts) {
    if (row.serverId === serverId) batch.upserts.delete(key);
  }
  for (const [key, row] of batch.deletes) {
    if (row.serverId === serverId) batch.deletes.delete(key);
  }
}

function hasBatchChangesForRead(batch: PendingReplicaBatch, read: ReplicaRead): boolean {
  if (batch.baselines.has(read.serverId) && read.kinds.some((kind) => kind !== "timeline")) {
    return true;
  }
  for (const row of batch.upserts.values()) {
    if (matchesReplicaRead(read, row)) return true;
  }
  for (const row of batch.deletes.values()) {
    if (matchesReplicaRead(read, row)) return true;
  }
  return false;
}

function hasBatchHostChanges(batch: PendingReplicaBatch, serverId: string): boolean {
  if (batch.baselines.has(serverId)) return true;
  for (const row of batch.upserts.values()) {
    if (row.serverId === serverId) return true;
  }
  for (const row of batch.deletes.values()) {
    if (row.serverId === serverId) return true;
  }
  return false;
}

function applyDirectoryRow(
  serverId: string,
  row: ReplicaRow,
  result: DirectoryReadAccumulator,
): void {
  switch (row.kind) {
    case "agent": {
      const stored = parseStoredPayload(StoredAgentSchema, row.payload);
      if (stored.snapshot.id !== row.id) throw new Error("Replica agent row id mismatch");
      result.agents.set(row.id, deserializeAgent(serverId, stored));
      return;
    }
    case "workspace": {
      const stored = parseStoredWorkspace(row.payload, row.id);
      result.workspaces.set(row.id, restoreWorkspace(stored));
      return;
    }
    case "project": {
      const stored = parseStoredProject(row.payload, row.id);
      result.projects.set(row.id, normalizeProjectDescriptor(stored));
      return;
    }
    case "checkpoint":
      if (row.id !== REPLICA_SINGLETON_ROW_ID) {
        throw new Error("Replica checkpoint row id mismatch");
      }
      result.checkpoint = deserializeDirectoryCheckpoint(row.payload);
      return;
    default:
      return;
  }
}

function directoryEntityForRow(row: ReplicaRow): keyof DirectoryCheckpoint | undefined {
  if (row.kind === "agent") return "agents";
  if (row.kind === "workspace") return "workspaces";
  if (row.kind === "project") return "projects";
  return undefined;
}

interface ReplicaRead {
  serverId: string;
  kinds: readonly ReplicaRowKind[];
  ids?: readonly string[];
  invalidated: boolean;
}

function matchesReplicaRead(read: ReplicaRead, row: ReplicaRowKey): boolean {
  return (
    read.serverId === row.serverId &&
    read.kinds.includes(row.kind) &&
    (!read.ids || read.ids.includes(row.id))
  );
}

export class ReplicaCache {
  private readonly activeServerIds = new Set<string>();
  private readonly activeReads = new Set<ReplicaRead>();
  // Key and size of every stored row, by host. Payloads stay in the row store.
  private readonly storedRows = new Map<string, Map<string, StoredReplicaRow>>();
  private readonly hostBytes = new Map<string, number>();
  private readonly hostWriteOrder = new Map<string, true>();
  private pending = createPendingBatch();
  // Drained batch held only while a persist() write executes, so sync/async reads see in-flight
  // changes without blocking on unrelated keys or retaining payloads after flush.
  private inFlightBatch: PendingReplicaBatch | null = null;
  private readonly hostMutations = createHostMutationTracker();
  // Hosts whose stored directory was evicted. Only a baseline stores their directory again.
  private readonly invalidatedHosts = new Set<string>();
  private readonly maxBytes: number;
  private totalBytes = 0;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private writeQueue: Promise<void> = Promise.resolve();
  private preparePromise: Promise<void> | null = null;
  private storePrepared = false;
  private storedIndexPromise: Promise<void> | null = null;

  constructor(
    private readonly rowStore: ReplicaRowStore,
    options: ReplicaCacheOptions = {},
  ) {
    this.maxBytes = Math.max(options.maxBytes ?? MAX_CACHE_BYTES, 0);
    this.clearLegacyCache = options.clearLegacyCache ?? clearLegacyReplicaCache;
  }

  private readonly clearLegacyCache: () => Promise<void>;

  async readAgent(serverId: string, agentId: string): Promise<Agent | undefined> {
    const rows = await this.readRows(serverId, ["agent"], [agentId]);
    const row = rows[0];
    if (!row) return undefined;
    try {
      const stored = parseStoredPayload(StoredAgentSchema, row.payload);
      if (stored.snapshot.id !== row.id) throw new Error("Replica agent row id mismatch");
      return deserializeAgent(serverId, stored);
    } catch {
      await this.deleteInvalidRow(row);
      return undefined;
    }
  }

  async readWorkspace(serverId: string, workspaceId: string): Promise<CachedWorkspace | undefined> {
    const workspaceRow = (await this.readRows(serverId, ["workspace"], [workspaceId]))[0];
    if (!workspaceRow) return undefined;
    let workspace: WorkspaceDescriptor;
    try {
      const stored = parseStoredWorkspace(workspaceRow.payload, workspaceRow.id);
      workspace = restoreWorkspace(stored);
    } catch {
      await this.deleteInvalidRow(workspaceRow);
      return undefined;
    }

    if (workspace.projectId === null) {
      return { workspace };
    }
    let project: ProjectDescriptor | undefined;
    const projectRow = (await this.readRows(serverId, ["project"], [workspace.projectId]))[0];
    if (projectRow) {
      try {
        const stored = parseStoredProject(projectRow.payload, projectRow.id);
        project = normalizeProjectDescriptor(stored);
      } catch {
        await this.deleteInvalidRow(projectRow);
      }
    }

    return { workspace, ...(project ? { project } : {}) };
  }

  async readDirectory(serverId: string): Promise<CachedDirectory> {
    const rows = await this.readRows(serverId, ["agent", "workspace", "project", "checkpoint"]);
    const result: DirectoryReadAccumulator = {
      agents: new Map(),
      workspaces: new Map(),
      projects: new Map(),
    };
    const invalidEntities = new Set<keyof DirectoryCheckpoint>();
    const invalidRows: ReplicaRow[] = [];
    for (const row of rows) {
      try {
        applyDirectoryRow(serverId, row, result);
      } catch {
        const invalidEntity = directoryEntityForRow(row);
        if (invalidEntity) invalidEntities.add(invalidEntity);
        invalidRows.push(row);
      }
    }
    if (result.checkpoint && invalidEntities.size > 0) {
      result.checkpoint = { ...result.checkpoint };
      for (const entity of invalidEntities) delete result.checkpoint[entity];
    }
    if (invalidRows.length > 0) {
      await this.repairInvalidDirectoryRows(serverId, invalidRows, result.checkpoint);
    }
    return result;
  }

  async readTimeline(serverId: string, agentId: string): Promise<CachedTimeline | undefined> {
    const rows = await this.readRows(serverId, ["timeline"], [agentId]);
    const row = rows[0];
    if (!row) return undefined;
    try {
      return parseTimelineRow(row, agentId) ?? undefined;
    } catch {
      await this.deleteInvalidRow(row);
      return undefined;
    }
  }

  /**
   * Reads a cached timeline synchronously without retaining payloads in memory. Returns:
   * - `CachedTimeline` when present in pending writes or SQLite,
   * - `null` when definitely absent (removed host, pending delete, or SQLite miss),
   * - `undefined` when unavailable (store not open, no sync read support, host mutation in flight,
   *   store returned `undefined` / threw, or stored row is unreadable) so callers fall back to
   *   `readTimeline()`.
   */
  readTimelineSync(serverId: string, agentId: string): CachedTimeline | null | undefined {
    if (!this.storePrepared || typeof this.rowStore.readSync !== "function") return undefined;
    if (!this.activeServerIds.has(serverId)) return null;

    const key = pendingRowKey({ serverId, kind: "timeline", id: agentId });
    const pendingMatch = this.readTimelineFromBatch(this.pending, key);
    if (pendingMatch.found) return pendingMatch.value;

    if (this.hostMutations.has(serverId)) return undefined;

    if (this.inFlightBatch) {
      const inFlightMatch = this.readTimelineFromBatch(this.inFlightBatch, key);
      if (inFlightMatch.found) return inFlightMatch.value;
    }

    let rows: ReplicaRow[] | undefined;
    try {
      rows = this.rowStore.readSync(serverId, ["timeline"], [agentId]);
    } catch {
      return undefined;
    }
    if (rows === undefined) return undefined;
    const row = rows[0];
    if (!row) return null;
    try {
      return parseTimelineRow(row, agentId) ?? undefined;
    } catch {
      // Leave invalid-row deletion to the async read path.
      return undefined;
    }
  }

  private readTimelineFromBatch(
    batch: PendingReplicaBatch,
    key: string,
  ): { found: true; value: CachedTimeline | null | undefined } | { found: false } {
    if (batch.deletes.has(key)) return { found: true, value: null };
    const upsert = batch.upserts.get(key);
    if (upsert?.kind === "timeline") {
      return { found: true, value: this.parsePendingTimeline(upsert.value) };
    }
    return { found: false };
  }

  private parsePendingTimeline(timeline: CachedTimeline): CachedTimeline | null | undefined {
    try {
      return deserializeTimeline(serializeTimeline(timeline)?.stored ?? null);
    } catch {
      return undefined;
    }
  }

  private async readRows(
    serverId: string,
    kinds: readonly ReplicaRowKind[],
    ids?: readonly string[],
  ): Promise<ReplicaRow[]> {
    if (!this.activeServerIds.has(serverId)) return [];
    try {
      await this.prepareStore();
      while (this.activeServerIds.has(serverId)) {
        // A read may only answer from rows the store already holds, so it waits only for
        // overlapping accepted commits or host mutations to land. A store that rejects them will
        // keep rejecting them: fail closed rather than re-attempt the write on every pass. A
        // write rejected for another host leaves this host's stored rows readable.
        const read: ReplicaRead = { serverId, kinds, ids, invalidated: false };
        this.activeReads.add(read);
        try {
          const canRead = await this.waitForReadVisibility(read);
          if (!canRead) return [];
          if (read.invalidated || this.hasPendingReadChanges(read)) continue;
          const rows = await this.rowStore.read(serverId, kinds, ids);
          if (
            this.activeServerIds.has(serverId) &&
            !read.invalidated &&
            !this.hasPendingReadChanges(read) &&
            !this.hasInFlightReadChanges(read)
          ) {
            return rows;
          }
        } finally {
          this.activeReads.delete(read);
        }
      }
      return [];
    } catch {
      return [];
    }
  }

  private async waitForReadVisibility(read: ReplicaRead): Promise<boolean> {
    if (this.hasPendingReadChanges(read)) {
      const persisted = await this.syncPending();
      return persisted || !this.hasPendingHostChanges(read.serverId);
    }
    if (this.hasInFlightReadChanges(read) || this.hostMutations.has(read.serverId)) {
      await this.waitForQueuedWrites();
    }
    return true;
  }

  private async deleteInvalidRow(row: ReplicaRow): Promise<void> {
    const invalidEntity = directoryEntityForRow(row);
    if (!invalidEntity) {
      await this.applyRepair(row.serverId, { upserts: [], deletes: [row] });
      return;
    }

    const checkpointRow = (
      await this.readRows(row.serverId, ["checkpoint"], [REPLICA_SINGLETON_ROW_ID])
    )[0];
    let checkpoint: DirectoryCheckpoint | undefined;
    if (checkpointRow) {
      try {
        checkpoint = deserializeDirectoryCheckpoint(checkpointRow.payload);
        checkpoint = { ...checkpoint };
        delete checkpoint[invalidEntity];
      } catch {
        checkpoint = undefined;
      }
    }
    const changes: ReplicaRowChanges = {
      deletes: [row, ...(checkpointRow && !checkpoint ? [checkpointRow] : [])],
      upserts:
        checkpointRow && checkpoint
          ? [
              {
                serverId: row.serverId,
                kind: "checkpoint",
                id: REPLICA_SINGLETON_ROW_ID,
                payload: JSON.stringify(serializeDirectoryCheckpoint(checkpoint)),
              },
            ]
          : [],
    };
    await this.applyRepair(row.serverId, changes);
  }

  private async repairInvalidDirectoryRows(
    serverId: string,
    invalidRows: ReplicaRow[],
    checkpoint: DirectoryCheckpoint | undefined,
  ): Promise<void> {
    const checkpointWasInvalid = invalidRows.some((row) => row.kind === "checkpoint");
    const changes: ReplicaRowChanges = {
      deletes: invalidRows,
      upserts:
        checkpoint !== undefined && !checkpointWasInvalid
          ? [
              {
                serverId,
                kind: "checkpoint",
                id: REPLICA_SINGLETON_ROW_ID,
                payload: JSON.stringify(serializeDirectoryCheckpoint(checkpoint)),
              },
            ]
          : [],
    };
    await this.applyRepair(serverId, changes);
  }

  // A repair is queued behind writes that can evict its host. If one did, the host has no
  // directory left for the repaired checkpoint to describe, so only the deletes still apply.
  // A shared store also rejects the repair when another connection rewrote the directory.
  private applyRepair(serverId: string, changes: ReplicaRowChanges): Promise<void> {
    return this.queueOperation(async () => {
      const applied = this.invalidatedHosts.has(serverId) ? { ...changes, upserts: [] } : changes;
      const accepted = await this.rowStore.apply(applied, { directoryBaselines: new Set() });
      this.applyStoredChanges(accepted ?? applied);
    });
  }

  commitDirectoryMutations(
    serverId: string,
    mutations: readonly DirectoryReplicaMutation[],
    checkpoint?: DirectoryCheckpoint,
  ): void {
    if (!this.activeServerIds.has(serverId)) return;
    for (const mutation of mutations) {
      if (mutation.type === "delete") {
        this.queueEntityDelete(serverId, mutation.kind, mutation.id);
      } else {
        this.queueUpsert({
          serverId,
          kind: mutation.kind,
          id: mutation.id,
          value: mutation.value,
        } as StructuredReplicaUpsert);
      }
    }
    if (checkpoint) {
      this.queueUpsert({
        serverId,
        kind: "checkpoint",
        id: REPLICA_SINGLETON_ROW_ID,
        value: checkpoint,
      });
    }
    if (
      mutations.some(
        (mutation) =>
          mutation.kind === "agent" &&
          mutation.type === "upsert" &&
          mutation.value.turn.phase === "idle",
      )
    ) {
      void this.flush();
    } else {
      this.schedulePersist();
    }
  }

  replaceDirectoryBaseline(serverId: string, directory: CachedDirectory): void {
    if (!this.activeServerIds.has(serverId)) return;
    this.invalidateHostReads(serverId, ["agent", "workspace", "project", "checkpoint"]);
    // Replacing the directory must not discard independently accepted timeline changes.
    for (const [key, row] of this.pending.upserts) {
      if (row.serverId === serverId && row.kind !== "timeline") this.pending.upserts.delete(key);
    }
    for (const [key, row] of this.pending.deletes) {
      if (row.serverId === serverId && row.kind !== "timeline") this.pending.deletes.delete(key);
    }
    this.pending.baselines.add(serverId);
    for (const [id, value] of directory.agents) {
      this.queueUpsert({ serverId, kind: "agent", id, value });
    }
    for (const [id, value] of directory.workspaces) {
      this.queueUpsert({ serverId, kind: "workspace", id, value });
    }
    for (const [id, value] of directory.projects) {
      this.queueUpsert({ serverId, kind: "project", id, value });
    }
    if (directory.checkpoint) {
      this.queueUpsert({
        serverId,
        kind: "checkpoint",
        id: REPLICA_SINGLETON_ROW_ID,
        value: directory.checkpoint,
      });
    }
    this.schedulePersist();
  }

  commitTimeline(serverId: string, agentId: string, timeline: CachedTimeline): void {
    if (!this.activeServerIds.has(serverId)) return;
    if (timeline.agentId !== agentId) throw new Error("Timeline cache key does not match payload");
    this.queueUpsert({ serverId, kind: "timeline", id: agentId, value: timeline });
    this.schedulePersist();
  }

  deleteTimeline(serverId: string, agentId: string): void {
    if (!this.activeServerIds.has(serverId)) return;
    this.queueEntityDelete(serverId, "timeline", agentId);
    this.schedulePersist();
  }

  setHosts(serverIds: Iterable<string>): void {
    const next = new Set(serverIds);
    const removed = [...this.activeServerIds].filter((serverId) => !next.has(serverId));
    const added = [...next].filter((serverId) => !this.activeServerIds.has(serverId));
    for (const serverId of [...removed, ...added]) this.invalidateHostReads(serverId);
    this.activeServerIds.clear();
    for (const serverId of next) this.activeServerIds.add(serverId);
    for (const serverId of removed) {
      this.removeStoredHost(serverId);
      this.dropPendingHostChanges(serverId);
      this.invalidatedHosts.delete(serverId);
      this.queueHostMutation([serverId], () => this.rowStore.deleteHost(serverId));
    }
  }

  reconcileServerId(oldServerId: string, newServerId: string): void {
    this.invalidateHostReads(oldServerId);
    this.invalidateHostReads(newServerId);
    const rows = this.storedRows.get(oldServerId);
    if (rows) {
      const newRows = this.storedRows.get(newServerId) ?? new Map<string, StoredReplicaRow>();
      this.totalBytes -=
        (this.hostBytes.get(oldServerId) ?? 0) + (this.hostBytes.get(newServerId) ?? 0);
      this.storedRows.delete(oldServerId);
      for (const [key, row] of rows) newRows.set(key, { ...row, serverId: newServerId });
      this.storedRows.set(newServerId, newRows);
      const bytes = sumBytes(newRows.values());
      this.hostBytes.delete(oldServerId);
      this.hostBytes.set(newServerId, bytes);
      this.totalBytes += bytes;
      this.hostWriteOrder.delete(oldServerId);
      this.touchHost(newServerId);
    }
    this.renamePendingHostChanges(oldServerId, newServerId);
    if (this.activeServerIds.delete(oldServerId)) this.activeServerIds.add(newServerId);
    const affectedHosts = oldServerId === newServerId ? [oldServerId] : [oldServerId, newServerId];
    this.queueHostMutation(affectedHosts, () => this.rowStore.renameHost(oldServerId, newServerId));
  }

  async flush(): Promise<void> {
    await this.syncPending();
  }

  /** Resolves to whether every pending change reached the store. */
  private async syncPending(): Promise<boolean> {
    const persisted = await this.persist();
    await this.waitForQueuedWrites();
    return persisted;
  }

  private waitForQueuedWrites(): Promise<void> {
    return this.writeQueue.catch(() => undefined);
  }

  private async flushPending(): Promise<void> {
    await this.persist();
  }

  private async persist(): Promise<boolean> {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    if (!this.hasPendingChanges()) return true;
    return this.enqueueWrite(async () => {
      const batch = this.drainPendingChanges();
      this.inFlightBatch = batch;
      try {
        await this.prepareStore();
        await this.ensureStoredIndex();
        const changes = this.materializePendingChanges(batch);
        const boundedChanges = await this.fitChangesToBudget(changes, batch);
        const baselines = new Set(batch.baselines);
        if (
          baselines.size > 0 ||
          boundedChanges.upserts.length > 0 ||
          boundedChanges.deletes.length > 0
        ) {
          const accepted = await this.rowStore.apply(boundedChanges, {
            directoryBaselines: baselines,
          });
          this.applyStoredChanges(accepted ?? boundedChanges);
        }
        for (const serverId of baselines) {
          this.invalidatedHosts.delete(serverId);
        }
      } catch {
        this.restorePendingChanges(batch);
        if (this.hasPendingChanges()) this.schedulePersist();
        return false;
      } finally {
        this.inFlightBatch = null;
      }
      return true;
    });
  }

  private queueEntityDelete(serverId: string, kind: ReplicaRowKind, id: string): void {
    this.queueDelete({ serverId, kind, id });
  }

  private queueUpsert(row: StructuredReplicaUpsert): void {
    this.invalidateRowReads(row);
    const key = pendingRowKey(row);
    this.pending.deletes.delete(key);
    this.pending.upserts.set(key, row);
  }

  private queueDelete(key: ReplicaRowKey): void {
    this.invalidateRowReads(key);
    const pendingKey = pendingRowKey(key);
    this.pending.upserts.delete(pendingKey);
    this.pending.deletes.set(pendingKey, key);
  }

  private hasPendingChanges(): boolean {
    return !isPendingBatchEmpty(this.pending);
  }

  private hasPendingReadChanges(read: ReplicaRead): boolean {
    return hasBatchChangesForRead(this.pending, read);
  }

  private hasInFlightReadChanges(read: ReplicaRead): boolean {
    return this.inFlightBatch ? hasBatchChangesForRead(this.inFlightBatch, read) : false;
  }

  private queueHostMutation(serverIds: readonly string[], operation: () => Promise<void>): void {
    void this.hostMutations.track(serverIds, () => this.queueOperation(operation));
  }

  private invalidateRowReads(row: ReplicaRowKey): void {
    for (const read of this.activeReads) {
      if (matchesReplicaRead(read, row)) read.invalidated = true;
    }
  }

  private invalidateHostReads(serverId: string, kinds?: readonly ReplicaRowKind[]): void {
    for (const read of this.activeReads) {
      if (
        read.serverId === serverId &&
        (!kinds || kinds.some((kind) => read.kinds.includes(kind)))
      ) {
        read.invalidated = true;
      }
    }
  }

  private hasPendingHostChanges(serverId: string): boolean {
    return hasBatchHostChanges(this.pending, serverId);
  }

  private drainPendingChanges(): PendingReplicaBatch {
    const batch = this.pending;
    this.pending = createPendingBatch();
    return batch;
  }

  private materializePendingChanges(batch: PendingReplicaBatch): ReplicaRowChanges {
    // Decided here, inside the serialized write, because eviction happens there too. A mutation
    // queued before its host was evicted would otherwise store a checkpoint without its directory.
    const isStorable = (row: ReplicaRowKey): boolean =>
      row.kind === "timeline" ||
      !this.invalidatedHosts.has(row.serverId) ||
      batch.baselines.has(row.serverId);
    const deletes = new Map<string, ReplicaRowKey>();
    for (const row of batch.deletes.values()) {
      if (isStorable(row)) deletes.set(pendingRowKey(row), row);
    }
    const upserts: ReplicaRow[] = [];
    for (const upsert of batch.upserts.values()) {
      if (!isStorable(upsert)) continue;
      const row = this.materializeUpsert(upsert);
      if (row) upserts.push(row);
      else deletes.set(pendingRowKey(upsert), upsert);
    }
    for (const serverId of batch.baselines) {
      const replacementKeys = new Set(
        upserts.filter((row) => row.serverId === serverId && row.kind !== "timeline").map(rowKey),
      );
      for (const row of this.storedRows.get(serverId)?.values() ?? []) {
        if (row.kind !== "timeline" && !replacementKeys.has(rowKey(row))) {
          deletes.set(pendingRowKey(row), row);
        }
      }
    }
    return {
      upserts: upserts.filter((row) => {
        // Directory rows and their checkpoint are written together, as in Paseo.
        // Timeline writes are independent of a directory baseline.
        if (row.kind !== "timeline") return true;
        const stored = this.storedRows.get(row.serverId)?.get(rowKey(row))?.payloadHash;
        return stored === undefined || stored !== rowPayloadHash(row);
      }),
      deletes: [...deletes.values()].filter(
        (row) => row.kind !== "timeline" || this.storedRows.get(row.serverId)?.has(rowKey(row)),
      ),
    };
  }

  private materializeUpsert(upsert: StructuredReplicaUpsert): ReplicaRow | null {
    const payload = this.serializeUpsert(upsert);
    if (payload === null) return null;
    return { serverId: upsert.serverId, kind: upsert.kind, id: upsert.id, payload };
  }

  private serializeUpsert(upsert: StructuredReplicaUpsert): string | null {
    let value: unknown;
    switch (upsert.kind) {
      case "agent":
        value = serializeAgent(upsert.value);
        break;
      case "workspace":
        value = serializeWorkspace(upsert.value);
        break;
      case "project":
        value = serializeProject(upsert.value);
        break;
      case "timeline":
        return serializeTimeline(upsert.value)?.payload ?? null;
      case "checkpoint":
        value = serializeDirectoryCheckpoint(upsert.value);
        break;
    }
    return JSON.stringify(value);
  }

  private restorePendingChanges(batch: PendingReplicaBatch): void {
    for (const serverId of batch.baselines) {
      if (this.activeServerIds.has(serverId)) this.pending.baselines.add(serverId);
    }
    for (const key of batch.deletes.values()) {
      const pendingKey = pendingRowKey(key);
      if (
        this.activeServerIds.has(key.serverId) &&
        !this.pending.upserts.has(pendingKey) &&
        !this.pending.deletes.has(pendingKey)
      ) {
        this.queueDelete(key);
      }
    }
    for (const row of batch.upserts.values()) {
      const pendingKey = pendingRowKey(row);
      if (
        this.activeServerIds.has(row.serverId) &&
        !this.pending.upserts.has(pendingKey) &&
        !this.pending.deletes.has(pendingKey)
      ) {
        this.queueUpsert(row);
      }
    }
  }

  private applyStoredChanges(changes: ReplicaRowChanges): void {
    const touchedServerIds = new Set<string>();
    for (const key of changes.deletes) {
      const rows = this.storedRows.get(key.serverId);
      const previous = rows?.get(rowKey(key));
      if (previous) {
        rows?.delete(rowKey(key));
        this.adjustHostBytes(key.serverId, -previous.bytes);
      }
      touchedServerIds.add(key.serverId);
    }
    for (const row of changes.upserts) {
      const rows = this.storedRows.get(row.serverId) ?? new Map<string, StoredReplicaRow>();
      const previous = rows.get(rowKey(row));
      const size = rowSize(row);
      rows.set(
        rowKey(row),
        row.kind === "timeline" ? { ...size, payloadHash: rowPayloadHash(row) } : size,
      );
      this.storedRows.set(row.serverId, rows);
      this.adjustHostBytes(row.serverId, size.bytes - (previous?.bytes ?? 0));
      touchedServerIds.add(row.serverId);
    }
    for (const serverId of touchedServerIds) {
      if ((this.storedRows.get(serverId)?.size ?? 0) === 0) {
        this.removeStoredHost(serverId);
      } else {
        this.touchHost(serverId);
      }
    }
  }

  private adjustHostBytes(serverId: string, delta: number): void {
    this.hostBytes.set(serverId, (this.hostBytes.get(serverId) ?? 0) + delta);
    this.totalBytes += delta;
  }

  private touchHost(serverId: string): void {
    this.hostWriteOrder.delete(serverId);
    this.hostWriteOrder.set(serverId, true);
  }

  private async fitChangesToBudget(
    changes: ReplicaRowChanges,
    batch: PendingReplicaBatch,
  ): Promise<ReplicaRowChanges> {
    const touchedServerIds = new Set<string>();
    for (const key of changes.deletes) touchedServerIds.add(key.serverId);
    for (const row of changes.upserts) touchedServerIds.add(row.serverId);

    const projectedRows = new Map<string, Map<string, ReplicaRowSize>>();
    const projectedBytes = new Map(this.hostBytes);
    for (const serverId of touchedServerIds) {
      projectedRows.set(serverId, new Map(this.storedRows.get(serverId)));
    }
    for (const key of changes.deletes) {
      projectedRows.get(key.serverId)?.delete(rowKey(key));
    }
    for (const row of changes.upserts) {
      projectedRows.get(row.serverId)?.set(rowKey(row), rowSize(row));
    }
    for (const [serverId, rows] of projectedRows) {
      projectedBytes.set(serverId, sumBytes(rows.values()));
    }

    const writeOrder = [...this.hostWriteOrder.keys()].filter(
      (serverId) => !touchedServerIds.has(serverId),
    );
    writeOrder.push(...touchedServerIds);
    let projectedTotal = [...projectedBytes.values()].reduce((sum, bytes) => sum + bytes, 0);
    const evicted = new Set<string>();
    while (projectedTotal > this.maxBytes) {
      const serverId = writeOrder.shift();
      if (serverId === undefined) break;
      const bytes = projectedBytes.get(serverId) ?? 0;
      projectedTotal -= bytes;
      projectedBytes.delete(serverId);
      evicted.add(serverId);
      if (this.storedRows.has(serverId)) {
        await this.hostMutations.track([serverId], () => this.rowStore.deleteHost(serverId));
      }
      // Only after the delete commits: a failed eviction leaves the rows stored, and writers that
      // check this set must keep their checkpoint in step with those rows.
      this.invalidatedHosts.add(serverId);
      // Drop the evicted host immediately so neither sync reads nor retry on a later apply()
      // failure reintroduce rows or baselines that were already evicted.
      dropBatchHost(batch, serverId);
      this.removeStoredHost(serverId);
    }

    return {
      upserts: changes.upserts.filter((row) => !evicted.has(row.serverId)),
      deletes: changes.deletes.filter((key) => !evicted.has(key.serverId)),
    };
  }

  private removeStoredHost(serverId: string): void {
    this.totalBytes -= this.hostBytes.get(serverId) ?? 0;
    this.storedRows.delete(serverId);
    this.hostBytes.delete(serverId);
    this.hostWriteOrder.delete(serverId);
  }

  private dropPendingHostChanges(serverId: string): void {
    dropBatchHost(this.pending, serverId);
  }

  private renamePendingHostChanges(oldServerId: string, newServerId: string): void {
    const changes = this.drainPendingChanges();
    for (const key of changes.deletes.values()) {
      this.queueDelete(key.serverId === oldServerId ? { ...key, serverId: newServerId } : key);
    }
    for (const row of changes.upserts.values()) {
      this.queueUpsert(row.serverId === oldServerId ? { ...row, serverId: newServerId } : row);
    }
    for (const serverId of changes.baselines) {
      this.pending.baselines.add(serverId === oldServerId ? newServerId : serverId);
    }
    if (this.invalidatedHosts.delete(oldServerId)) this.invalidatedHosts.add(newServerId);
  }

  private prepareStore(): Promise<void> {
    this.preparePromise ??= (async () => {
      await this.rowStore.open();
      // COMPAT(replica-blob-cache): remove after 2026-11
      await this.clearLegacyCache().catch(() => undefined);
      this.storePrepared = true;
    })();
    return this.preparePromise;
  }

  private ensureStoredIndex(): Promise<void> {
    this.storedIndexPromise ??= this.rowStore.readIndex().then(async (hosts) => {
      this.storedRows.clear();
      this.hostBytes.clear();
      this.hostWriteOrder.clear();
      this.totalBytes = 0;
      for (const host of hosts) {
        if (!this.activeServerIds.has(host.serverId)) {
          await this.rowStore.deleteHost(host.serverId);
          continue;
        }
        const rows = new Map(host.rows.map((row) => [rowKey(row), row]));
        const bytes = sumBytes(host.rows);
        this.storedRows.set(host.serverId, rows);
        this.hostBytes.set(host.serverId, bytes);
        this.totalBytes += bytes;
        this.touchHost(host.serverId);
      }
      return undefined;
    });
    return this.storedIndexPromise;
  }

  private enqueueWrite<Result>(operation: () => Promise<Result>): Promise<Result> {
    const task = this.writeQueue.catch(() => undefined).then(operation);
    // The queue only sequences writes; every consumer decides for itself what a failure means.
    this.writeQueue = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  }

  private queueOperation(operation: () => Promise<void>): Promise<void> {
    return this.enqueueWrite(async () => {
      await this.prepareStore();
      await operation();
    }).catch(() => undefined);
  }

  private schedulePersist(): void {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.flushPending();
    }, PERSIST_DELAY_MS);
  }
}
