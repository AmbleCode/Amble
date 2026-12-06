// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PromptTaskMode } from "@getpaseo/protocol/messages";
import { createHostMetadataWriteGuard } from "../file-explorer/host-metadata-policy.js";
import { providerRunOptions } from "../../features/agent-session/agent-run-options/index.js";
import type { McpServerRegistry } from "@getpaseo/protocol/mcp-registry";
import {
  declareExternalMcpServers,
  projectMcpServers,
  withHostMcpServers,
  type McpLaunchProjection,
} from "../../features/mcp/mcp-servers/index.js";
import {
  LYRE_PRODUCT_LANGUAGE_INSTRUCTIONS,
  readProjectDesign,
} from "../../features/knowledge-and-memory/project-instructions/design-document.js";
import { LYRE_CAPABILITY_INSTRUCTIONS } from "../../features/agent-session/agent-capabilities/index.js";
import { admitHarnessExperiment } from "../../features/providers/harness-experiments/index.js";
import type {
  RunEvidenceAdmissionPort,
  RunEvidenceAdmissionBinding,
} from "../../features/verification/run-evidence-admission/index.js";
import type { AmbleRoutingStrategy } from "@getpaseo/protocol/amble-routing";
import {
  createAgentAssists,
  type AgentAssists,
  type AgentAssistsOptions,
} from "../../features/queueing/side-questions/index.js";
import {
  HostImageValidator,
  InputImageStaging,
  ImageInputError,
  hasPromptImages,
  type ImagePromptValidator,
  type ImageInputLease,
  type ImageInputStagingOwner,
} from "../../features/file-previews/image-input/index.js";
import { ManagerError } from "../../features/manager-suite/manager/index.js";
import {
  assertManagerResumeContext,
  assertManagerTaskMode,
  managerCoordinatorConfig,
} from "../../features/manager-suite/manager/index.js";
import { MANAGER_TOOL_NAMES } from "../../features/manager-suite/manager/index.js";
import { managerContextTransition } from "../../features/manager-suite/manager/index.js";
import { storedRestartRecovery, type RestartRecovery } from "./restart-recovery/contracts.js";
import {
  IdleRuntimeActivity,
  IdleRuntimeMemoryPressure,
  MEMORY_PRESSURE_IDLE_MS,
  storedHistorySession,
  type HostMemorySnapshot,
} from "./idle-runtime/index.js";
import {
  isRoutingSwitchableFailure,
  parseLimitInfo,
  stripRoutingLabels,
  type AmbleRoutingCoordinator,
  type RoutingConnection,
  type RoutingEnrollment,
  type RoutingStart,
} from "../../features/routing/amble-routing/index.js";
import type { AutoRestartPort } from "../../features/routing/auto-restart/index.js";
import { UsageResetResolver } from "../../features/providers/usage-resets/index.js";
import { classifyProviderAccountFailure } from "./providers/account-switching/index.js";
import { readThrownLimitSignal } from "./providers/account-switching/limit-signal.js";
import { ProviderKeyHealth } from "./providers/account-switching/key-health.js";
import { providerSwitchingSource } from "@getpaseo/protocol/provider-switching";
import type { NativeAccountProvider } from "@getpaseo/protocol/native-cli-accounts";
import { getAutomaticKeySelection } from "@getpaseo/protocol/automatic-key-selection";
import { reconcileConnectionSwitchingSelection } from "@getpaseo/protocol/connection-switching";
import {
  TaskBudgetController,
  readTaskBudgetLimits,
  TASK_BUDGET_LABEL,
} from "../../features/agent-session/task-budgets/index.js";
import { TaskBudgetLimitsSchema, type TaskBudgetLimits } from "@getpaseo/protocol/task-budgets";
import {
  NativeReviewClaims,
  retainNativeReview,
  NativeReviewStartUnknown,
  type NativeReviewBinding,
} from "../../features/review/native-review/index.js";
import {
  NativeReviewTargetSchema,
  type NativeReviewTarget,
} from "@getpaseo/protocol/native-review";
import type { RunEvidenceAdmissionLease } from "../../features/verification/run-evidence-admission/index.js";
import type { PromptNotificationSource } from "../../features/navigation/notifications/index.js";
import type { OwnerConnectionActor } from "../../features/pairing/owner-connection-authority/index.js";
import {
  SystemNotificationQueue,
  type NotificationDelivery,
} from "./system-notifications/index.js";
import type {
  RunEvidenceScope,
  RunEvidenceSource,
} from "../../features/verification/run-evidence/index.js";
import type {
  AttachedAgentTool,
  PluginSessionsRuntime,
  SessionOpenAgentFacts,
} from "../plugins/agent-tools.js";
import { LaunchWrapUnsupportedError, ProviderOptionsValidationError } from "./provider-options.js";
import type { AgentToolResult } from "@getpaseo/plugin/server";
import type { RuntimeCleanupCandidate } from "./idle-runtime-cleanup/index.js";
import { AgentNotFoundError, ensureAgentLoaded } from "./agent-loading.js";
import { AgentTurnChangedError } from "./agent-prompt.js";
import {
  continuesAssistantMessage,
  projectTimelineRows,
  TimelineProjection,
} from "./timeline-projection.js";
import {
  ManagedGoalController,
  restoreManagedGoal,
  hasNativeGoalRuntime,
  withGoalCommand,
  parseManagedGoalCommand,
  type GoalAdmission,
  type ManagedGoal,
  type GoalHistoryProof,
  sanitizeGoalHistoryItem,
} from "../../features/agent-session/agent-goals/index.js";
import type { AgentGoalModeChange } from "@getpaseo/protocol/agent-goal";
import { archivedBeyondAttachmentRetention } from "./attachment-retention.js";
import type { SentAttachmentArchive } from "./sent-attachment-archive.js";
import {
  assertActorMayChangeFeature,
  assertActorMayChangeMode,
  type ModeChangeActor,
} from "../../features/agent-session/agent-mode-guard/index.js";
import {
  applyDangerousCommandFloor,
  clampResponse,
} from "../../features/safety/dangerous-commands/index.js";
import {
  DurableTimelineWriter,
  type DurableTimelineFailure,
  type DurableTimelineWriterHost,
} from "../../features/agent-tools/agent-history/index.js";
import { isDeepStrictEqual } from "node:util";
import type { PluginLifecycle } from "../plugins/lifecycle/index.js";
import { describeHookAgent, publishAgentStream } from "../plugins/lifecycle/index.js";
import { applyRecordPatch } from "../record-patch.js";
import type { PluginSessionOpenRequest } from "@getpaseo/plugin/server";
import {
  observeToolConnectionLaunch,
  readToolConnectionLaunch,
} from "../../features/diagnostics/tool-connection-diagnostics/index.js";
import {
  automaticChatUnloadGraceMs,
  EXPLICIT_UNLOAD_GRACE_MS,
  finishedChatCanUnload,
  type ChatUnloadSettings,
} from "../../features/conversations/chat-unloading/index.js";
import type { UnloadAgentAdmission } from "../../features/conversations/chat-unloading/index.js";
import { createHash, randomUUID } from "node:crypto";
import { basename, resolve } from "node:path";
import { stat } from "node:fs/promises";
import {
  AGENT_LIFECYCLE_STATUSES,
  type AgentLifecycleStatus,
} from "@getpaseo/protocol/agent-lifecycle";
import {
  getParentAgentIdFromLabels,
  hasOpenAgentTab,
  isDelegatedAgent,
  isOpenAgentTabLabel,
  PARENT_AGENT_ID_LABEL,
} from "@getpaseo/protocol/agent-labels";
import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";
import {
  BotsNativeMcpAuthority,
  assertBotsNativeMcpClient,
} from "../../features/agent-session/bots/native-mcp/index.js";
import type { WorkspaceShareAuthority } from "../../features/conversations/workspace-share/index.js";
import { WORKSPACE_SHARE_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import type { Logger } from "pino";
import type { ToolPolicy } from "@getpaseo/protocol/agent-types";
import type { ProviderPaseoToolsPolicy } from "@getpaseo/protocol/provider-config";
import { z } from "zod";
import type { TerminalManager } from "../../terminal/terminal-manager.js";

import {
  AgentTurnStartCanceledError,
  getAgentStreamEventTurnId,
  type AgentCapabilityFlags,
  type AgentClient,
  type AgentCreateSessionOptions,
  type AgentResumePurpose,
  type AgentManagerContext,
  type AgentResumeSessionOptions,
  type AgentDraftControls,
  type AgentOptionControl,
  type AgentLaunchContext,
  type AgentSlashCommand,
  type AgentMode,
  type AgentPermissionRequest,
  type AgentPermissionResponse,
  type AgentPermissionResult,
  type AgentPersistenceHandle,
  type AgentProviderNotice,
  type AgentPromptInput,
  type AgentProvider,
  type AgentRunOptions,
  type AgentSteerOptions,
  type AgentRunResult,
  type AgentSession,
  type AgentSessionConfig,
  type SteerResult,
  type AgentStreamEvent,
  type AgentTimelineItem,
  type AgentMetric,
  type AgentUsage,
  type AgentRuntimeInfo,
  type ImportedTimelineEntry,
  type ImportableProviderSession,
  type ListImportableSessionsOptions,
  type ProviderLimitSignal,
} from "./agent-sdk-types.js";
import { buildArchivedAgentRecord, type ArchivedStoredAgentRecord } from "./agent-archive.js";
import type { JsonValue, ProviderOptions, UploadedImage } from "@getpaseo/protocol/agent-types";
import { toStoredAgentRecord } from "./agent-projections.js";
import { sanitizeAgentMetrics, withModelMetric } from "./agent-metrics.js";
import {
  applyProviderOptionsPatch,
  exposeFeatureValuesToHook,
  convertLegacyOptions,
  convertLegacyClaudeUltracode,
  MalformedLegacyOptionError,
  resolveAdapter,
  foldHookFeatureValues,
  type ProviderOptionsPatch,
} from "./option-controls.js";
import type { StoredAgentRecord, AgentStorage } from "./agent-storage.js";
import type { AgentOwner } from "./agent-owner.js";
import {
  buildUnattendedHubPermissionDenyResponse,
  isUnattendedHubExecutionAgent,
  type UnattendedPermissionPolicyAgent,
} from "./unattended-permission-policy.js";
import {
  InMemoryAgentTimelineStore,
  type AgentCompletionCursor,
  type SeedAgentTimelineOptions,
} from "./agent-timeline-store.js";
import type {
  AgentTimelineFetchOptions,
  AgentTimelineFetchResult,
  AgentTimelineRow,
  AgentTimelineStore,
} from "./agent-timeline-store-types.js";
import {
  AGENT_STREAM_COALESCE_DEFAULT_WINDOW_MS,
  AgentStreamCoalescer,
} from "./agent-stream-coalescer.js";
import { limitAgentTimelineItemContent } from "./agent-timeline-content.js";
import {
  AgentRunState,
  type ForegroundPromptStart,
  type ForegroundTurnWaiter,
  type PendingForegroundRun,
} from "./agent-run-state.js";
import { invokeRewindCapability, type RewindMode } from "./rewind/rewind.js";
import { RewindReviews, type RewindScope } from "../../features/agent-session/safe-rewind/index.js";
import type { AgentRewindPreview } from "@getpaseo/protocol/messages";
import { parseAgentMessage, projectAgentMessages } from "./agent-messages/index.js";
import { isStaleProviderSessionError } from "./stale-provider-session-error.js";
import { stripInternalPaseoMcpServer, withRuntimePaseoMcpServer } from "./runtime-mcp-config.js";
import { createOpeningAgentDiscovery } from "../../features/agent-tools/agent-mcp-auth/index.js";
import { isAmbleMcpServerName } from "@getpaseo/protocol/tool-name-normalization";
import { resolveCreateAgentTitles } from "./create-agent-title.js";
import type { PaseoToolCatalogFactory } from "./tools/types.js";
import { isPaseoToolPolicyEnabled } from "./paseo-tool-policy.js";
import {
  ProviderSubagentStore,
  type ProviderSubagentDescriptor,
  type ProviderSubagentStoreEvent,
} from "./provider-subagents/store.js";
import {
  AccountSwitchCoordinator,
  turnFailureText,
  type AccountContinuation,
  type AccountSwitchHost,
  type AgentReloadOptions,
  type ProviderContinuationAssessment,
  type SteerContinuationTracker,
} from "../../features/agent-session/agent-account-switch/index.js";
export type { ProviderContinuationAssessment };
import { StartupCleanupOwner } from "./startup-cleanup/index.js";
import { beginMultitaskTeam, finishMultitaskTeam } from "./multitask-team/index.js";
import {
  AgentBackgroundWorkStore,
  isDaemonBackgroundWorkItem,
  type AgentBackgroundWorkItem,
  type DaemonBackgroundWorkInput,
  type DaemonBackgroundWorkKey,
} from "./background-work/index.js";
import { withTimeout } from "../../utils/promise-timeout.js";
import { buildSessionConfig, extractAttention } from "../persistence-hooks.js";

const RELOAD_SESSION_CLOSE_TIMEOUT_MS = 3_000;
const INTERRUPT_SESSION_TIMEOUT_MS = 15_000;
const INTERRUPT_SETTLEMENT_TIMEOUT_MS = 2_000;
const IMPORTABLE_SESSION_LIST_TIMEOUT_MS = 90_000;
const STORED_AGENT_CAPABILITIES: AgentCapabilityFlags = {
  supportsStreaming: false,
  supportsSessionPersistence: true,
  supportsDynamicModes: false,
  supportsMcpServers: false,
  supportsReasoningStream: false,
  supportsToolInvocations: true,
  supportsRewindConversation: false,
  supportsRewindFiles: false,
  supportsRewindBoth: false,
};

type TimeoutResult = "completed" | "timed_out";

/** Who answered an Amble-owned prompt, as the answering session knows it (never a client claim). */
export type SitePromptResponder = object;

function submittedPromptText(prompt: AgentPromptInput): string {
  if (typeof prompt === "string") {
    return prompt;
  }
  return prompt
    .flatMap((block) => (block.type === "text" && !("mimeType" in block) ? [block.text] : []))
    .join("\n")
    .trim();
}

function submittedPromptImages(
  prompt: AgentPromptInput,
): Array<{ data: string; mimeType: string }> | undefined {
  if (typeof prompt === "string") return undefined;
  const images = prompt.flatMap((block) =>
    block.type === "image" ? [{ data: block.data, mimeType: block.mimeType }] : [],
  );
  return images.length > 0 ? images : undefined;
}

export class AgentManagerShuttingDownError extends Error {
  constructor() {
    super("Agent manager is shutting down");
    this.name = "AgentManagerShuttingDownError";
  }
}

type RunCancellationCause = "reload" | "replace" | "rewind" | "stop";

export class AgentRunCancellationError extends Error {
  constructor(agentId: string, action: RunCancellationCause) {
    super(
      `Cannot ${action} agent ${agentId} because its active run cancellation was not acknowledged`,
    );
    this.name = "AgentRunCancellationError";
  }
}

export type AgentRunCancellationResult =
  | { status: "not_running" }
  | { status: "settled" }
  | { status: "refused" };

/** A session that will run in a directory needs that directory to be there. */
async function assertUsableWorkingDirectory(cwd: string): Promise<void> {
  try {
    const stats = await stat(cwd);
    if (!stats.isDirectory()) {
      throw new Error(`Working directory is not a directory: ${cwd}`);
    }
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      (error as NodeJS.ErrnoException).code === "ENOENT"
    ) {
      throw new Error(`Working directory does not exist: ${cwd}`, { cause: error });
    }
    if (error instanceof Error) {
      throw error;
    }
    throw new Error(`Failed to access working directory: ${cwd}`, { cause: error });
  }
}

interface ResumeAgentOptions {
  createdAt?: Date;
  updatedAt?: Date;
  lastUserMessageAt?: Date | null;
  labels?: Record<string, string>;
  metadata?: AgentMetadata;
  workspaceId?: string;
  owner?: AgentOwner;
  background?: boolean;
  attention?: AttentionState;
}

interface PluginToolCall {
  pluginId: string;
  toolName: string;
  agentId: string;
  input: unknown;
  signal?: AbortSignal;
}

interface StopAgentBackgroundWorkOptions {
  agentId: string;
  itemId: string;
  stopToken: string;
  canManageAutomation?: boolean;
}

async function resolveResumePurpose(
  record: StoredAgentRecord | null,
  requested: AgentResumePurpose | undefined,
  cwd: string,
): Promise<AgentResumePurpose> {
  if (!record) return requested ?? "interactive";
  if (record.archivedAt) return "history";
  if (requested !== "history") return "interactive";
  try {
    await stat(cwd);
    return "interactive";
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "history";
    throw error;
  }
}

interface PreparedSessionConfig {
  storedConfig: AgentSessionConfig;
  launchConfig: AgentSessionConfig;
  paseoToolPolicy: ProviderPaseoToolsPolicy | undefined;
  mcpProjection: McpLaunchProjection;
}

interface NormalizeConfigOptions {
  resolveDefaultModel?: boolean;
  env?: Record<string, string>;
  /** Defaults to interactive. A history load reads persisted state and runs nothing. */
  purpose?: AgentResumePurpose;
}

interface TimeoutOptions {
  operation: Promise<void>;
  timeoutMs: number;
  onLateError?: (error: unknown) => void;
}

function withReviewedResumeMcp(
  handle: AgentPersistenceHandle,
  storedConfig: AgentSessionConfig,
): AgentPersistenceHandle {
  // Only reviewed persistent choices belong here. Host-only launch defaults and
  // run credentials stay with their existing owners; opaque metadata is not an
  // origin declaration. Keep the caller's handle and non-MCP metadata untouched.
  const servers = stripInternalPaseoMcpServer(storedConfig).mcpServers;
  const metadata = { ...handle.metadata };
  if (servers !== undefined) metadata.mcpServers = servers;
  else delete metadata.mcpServers;
  return {
    ...handle,
    ...(handle.metadata !== undefined || servers !== undefined ? { metadata } : {}),
  };
}

function formatProviderList(providers: readonly string[]): string {
  return providers.length > 0 ? providers.join(", ") : "none";
}

/** Account-replacement context is host-owned: only the stored record may supply it on reopen. */
function restoreAccountForkContext(
  config: AgentSessionConfig,
  record: StoredAgentRecord | null,
): void {
  if (record?.config?.accountForkContext)
    config.accountForkContext = record.config.accountForkContext;
  else delete config.accountForkContext;
}

/** Host-owned isolation and Manager role survive resume, including mutable client overrides. */
function restoreHostRoleFlags(config: AgentSessionConfig, record: StoredAgentRecord | null): void {
  if (record?.config?.remoteInference === true) config.remoteInference = true;
  if (record?.config?.managerCoordinator === true) config.managerCoordinator = true;
  if (record?.config?.managerContextKey) config.managerContextKey = record.config.managerContextKey;
}

function buildStoredAgentConfig(record: StoredAgentRecord): AgentSessionConfig {
  // The private host config is distinct from the native persistence handle.
  declareExternalMcpServers(record.config?.mcpServers ?? undefined);
  const config: AgentSessionConfig = {
    provider: record.provider,
    cwd: record.cwd,
  };
  // lastModeId is the last live mode — it also covers provider-side switches
  // that never reach record.config.modeId.
  const modeId = record.config?.managerCoordinator
    ? record.config.modeId
    : (record.lastModeId ?? record.config?.modeId);
  if (modeId != null) config.modeId = modeId;
  if (!record.config) {
    return config;
  }
  if (record.config.model != null) config.model = record.config.model;
  if (record.config.thinkingOptionId != null) {
    config.thinkingOptionId = record.config.thinkingOptionId;
  }
  if (record.config.providerOptions != null) {
    config.providerOptions = record.config.providerOptions;
  }
  if (record.config.toolPolicy != null) config.toolPolicy = record.config.toolPolicy;
  if (record.config.remoteInference === true) config.remoteInference = true;
  if (record.config.managerCoordinator === true) config.managerCoordinator = true;
  if (record.config.managerContextKey) config.managerContextKey = record.config.managerContextKey;
  if (record.config.systemPrompt != null) {
    config.systemPrompt = record.config.systemPrompt;
  }
  if (record.config.accountForkContext)
    config.accountForkContext = record.config.accountForkContext;
  if (record.config.mcpServers != null) config.mcpServers = record.config.mcpServers;
  return stripInternalPaseoMcpServer(config);
}

export { AGENT_LIFECYCLE_STATUSES, type AgentLifecycleStatus };
export type {
  AgentTimelineCursor,
  AgentTimelineFetchDirection,
  AgentTimelineFetchOptions,
  AgentTimelineFetchResult,
  AgentTimelineRow,
  AgentTimelineWindow,
} from "./agent-timeline-store-types.js";

export type UsageObservedListener = (
  agentId: string,
  observation: Extract<AgentStreamEvent, { type: "usage_observed" }>,
) => void;

export type AgentManagerEvent =
  | { type: "agent_state"; agent: ManagedAgent }
  | { type: "agent_removed"; agentId: string; workspaceId?: string; internal: boolean }
  | { type: "provider_subagent"; event: ProviderSubagentStoreEvent }
  | { type: "background_work"; agentId: string; items: AgentBackgroundWorkItem[] }
  | { type: "timeline_replacement"; agentId: string; epoch: string }
  | {
      type: "agent_stream";
      agentId: string;
      event: AgentStreamEvent;
      seq?: number;
      epoch?: string;
      timestamp?: string;
    };

export type AgentSubscriber = (event: AgentManagerEvent) => void;

export interface SubscribeOptions {
  agentId?: string;
  replayState?: boolean;
  /** Receive events for internal agents too. Off by default for global subscribers. */
  includeInternal?: boolean;
}

interface HydrateTimelineOptions {
  force?: boolean;
  broadcast?: boolean | (() => boolean);
  broadcastTimeline?: boolean;
}

export type ImportablePersistedAgentQueryOptions = Omit<ListImportableSessionsOptions, "signal"> & {
  /**
   * When set, only providers in this set are scanned, in addition to the
   * built-in importable allowlist + enabled + non-derived rules.
   */
  providerFilter?: Set<string>;
};

export interface ManagedImportableProviderSession extends ImportableProviderSession {
  provider: AgentProvider;
}

export interface ImportableSessionProviderError {
  provider: AgentProvider;
  message: string;
}

export interface ManagedImportableSessionsResult {
  sessions: ManagedImportableProviderSession[];
  providerErrors: ImportableSessionProviderError[];
}

export type AgentAttentionCallback = (params: {
  agentId: string;
  provider: AgentProvider;
  reason: "finished" | "error" | "permission";
  sources?: readonly PromptNotificationSource[];
  /** When the agent's current unread attention started; null when the agent is read. */
  attentionTimestamp: Date | null;
  /** Host-written notification text that must stay free of page content and secrets. */
  notice?: { title: string; body: string };
}) => void;

export type AgentArchivedCallback = (agentId: string) => Promise<void> | void;

export interface ProviderAvailability {
  provider: AgentProvider;
  available: boolean;
  error: string | null;
}

interface AgentManagerRescueTimeouts {
  reloadSessionCloseMs?: number;
  interruptSessionMs?: number;
}

interface ProviderEnabledFlag {
  enabled: boolean;
  /** Display name used in switching notices. */
  label?: string;
  derivedFromProviderId?: string | null;
  /** Remote-model providers cannot be Manager coordinators; set by the provider snapshot. */
  isRemoteModel?: boolean;
  supportsHarnessExperiments?: boolean;
  /** Saved-key and native-account switching sources, supplied by the provider catalog. */
  directKeySource?: string;
  cliAccountSource?: NativeAccountProvider;
  cliAccountService?: string;
  cliAccountKey?: string;
  applyToolPolicy?: (
    config: AgentSessionConfig,
    toolPolicy: ToolPolicy | undefined,
  ) => AgentSessionConfig;
}
type ProviderEnabledMap = Partial<Record<AgentProvider, ProviderEnabledFlag>>;
type ProviderClientMap = Partial<Record<AgentProvider, AgentClient>>;

/** Host-only admission for a concrete native initialization, after config/plugin resolution. */
export interface AgentInitializationContext {
  agentId: string;
  config: AgentSessionConfig;
  launchConfig: AgentSessionConfig;
  workspaceId: string | undefined;
  owner?: AgentOwner;
  labels?: Record<string, string>;
  crossHostLocalWorker?: boolean;
}

export interface AgentInitializationAdmission {
  recheck?(context: AgentInitializationContext): Promise<void>;
  assertCurrent(context: AgentInitializationContext): void;
}

export interface CreateAgentOptions {
  labels?: Record<string, string>;
  /**
   * Host-only: the chat starts routed. Set by the creation seam after it resolved the list; never
   * read from a client request, and `lyre.routing.*` labels from callers are dropped.
   */
  routing?: RoutingEnrollment;
  metadata?: AgentMetadata;
  initialPrompt?: string;
  env?: Record<string, string>;
  /** Host-owned provenance for a bounded local-model orchestration worker. */
  crossHostLocalWorker?: boolean;
  persistSession?: boolean;
  initialTitle?: string | null;
  // undefined is an explicit decision: the agent never appears in the sidebar.
  workspaceId: string | undefined;
  owner?: AgentOwner;
  /** Background agents stay out of discovery, tabs, tracks and attention. Fixed at creation. */
  background?: boolean;
  /** Never serialized or passed to a provider. Owns this initialization only. */
  initializationAdmission?: AgentInitializationAdmission;
}

export interface AgentManagerOptions {
  /** Host/testing clock; never supplied by a client or persisted in agent config. */
  idleRuntimeClock?: () => number;
  /** Host-only memory observations; never accepted from clients or agent settings. */
  idleRuntimeMemory?: () => HostMemorySnapshot | null;
  idleRuntimeSettings?: () => ChatUnloadSettings;
  /** Synchronous live terminal/queue proof, rechecked immediately before close. */
  idleRuntimeHasExternalWork?: (agent: ManagedAgent) => boolean;
  /** Capture schedule state after persistence; the returned proof must detect mutations. */
  idleRuntimeScheduleGuard?: (agentId: string) => Promise<() => boolean>;
  imageValidator?: ImagePromptValidator;
  imageInputStaging?: ImageInputStagingOwner;
  // COMPAT(amble-routing): added in v0.1.10, remove after 2027-05-01.
  /** Host routing decisions for chats labeled lyre.routing.enabled. Absent disables routing. */
  ambleRouting?: AmbleRoutingCoordinator;
  /**
   * When a connection has usage again. Fed with the usage each agent's provider reports while
   * working; absent, a resolver without the usage registry is used.
   */
  usageResets?: UsageResetResolver;
  /** Credential pool bridge (ADR-0208): pooled logins refresh on a 401 and persist benches. */
  credentialPoolBridge?: import("../../features/providers/credential-pool/index.js").PoolConnectionBridge;
  /** Host-owned side-question and Goal judge ports. Absent leaves side questions unavailable. */
  agentAssists?: Omit<AgentAssistsOptions, "authorizeGoal">;
  /** Host check that the actor may drive a Managed Goal on this agent. */
  authorizeManagedGoal?: (agent: ManagedAgent, principalId?: string) => Promise<GoalAdmission>;
  /** Defers Goal continuation while the context-handoff owner is transitioning the agent. */
  deferGoalContinuation?: (agentId: string) => boolean;
  /** Host-only source evidence capture at actual foreground admission; never a provider option. */
  runEvidenceAdmission?: RunEvidenceAdmissionPort;
  pluginLifecycle?: PluginLifecycle;
  /** An internal workspace makes every agent created inside it internal. */
  clients?: ProviderClientMap;
  providerDefinitions?: ProviderEnabledMap;
  idFactory?: () => string;
  registry?: AgentStorage;
  onAgentAttention?: AgentAttentionCallback;
  onWorkspaceStateMayHaveChanged?: (params: { cwd: string }) => void;
  timelineStore?: InMemoryAgentTimelineStore;
  durableTimelineStore?: AgentTimelineStore;
  sentAttachmentArchive?: SentAttachmentArchive;
  /** Regenerable chat snapshot sink; never delays the canonical timeline. */
  onTimelineSnapshot?: (agent: ManagedAgent, page: AgentTimelineFetchResult) => void;
  onTimelineInvalidated?: (agentId: string) => void;
  terminalManager?: TerminalManager | null;
  mcpBaseUrl?: string;
  mcpSocketPath?: string;
  mcpAuthToken?: string;
  pluginSessions?: PluginSessionsRuntime;
  paseoToolsEnabled?: boolean;
  paseoToolCatalogFactory?: PaseoToolCatalogFactory;
  resolvePaseoToolPolicy?: (provider: AgentProvider) => ProviderPaseoToolsPolicy | undefined;
  appendSystemPrompt?: string;
  agentStreamCoalesceWindowMs?: number;
  rescueTimeouts?: AgentManagerRescueTimeouts;
  beforeSteerUnavailableFallback?: (input: {
    agentId: string;
    expectedTurnId: string;
  }) => Promise<void>;
  logger: Logger;
}

export type ActiveTurnSteerDispatchResult =
  | { status: "inactive" | "steered" }
  | { status: "replaced"; iterator: AsyncGenerator<AgentStreamEvent> };

export interface AgentPromptSubmissionOptions extends AgentRunOptions {
  /**
   * Daemon metadata for uploaded image attachments; never forwarded to providers. Amble records
   * the inline image bytes on the timeline instead, so previous-release apps can show them.
   */
  uploadedImages?: readonly UploadedImage[];
}

export interface AgentPromptSteerOptions extends AgentSteerOptions {
  /** Daemon timeline metadata for uploaded image attachments; never forwarded to providers. */
  uploadedImages?: readonly UploadedImage[];
}

function stripSteerOptions(
  options?: AgentPromptSteerOptions,
): AgentPromptSubmissionOptions | undefined {
  if (!options) return undefined;
  const { clearPendingPermissions: _, ...runOptions } = options;
  return runOptions;
}

export interface WaitForAgentOptions {
  signal?: AbortSignal;
  waitForActive?: boolean;
}

export interface WaitForAgentResult {
  status: AgentLifecycleStatus;
  permission: AgentPermissionRequest | null;
  lastMessage: string | null;
}

export interface WaitForAgentStartOptions {
  signal?: AbortSignal;
}

export type AttentionState =
  | { requiresAttention: false }
  | {
      requiresAttention: true;
      attentionReason: "finished" | "error" | "permission";
      attentionTimestamp: Date;
    };

/** Private helpers and background agents report to their creator, never to the user. */
function raisesAttention(agent: Pick<ManagedAgent, "internal" | "background">): boolean {
  return !agent.internal && !agent.background;
}

/** The attention a read agent gets back when marked unread; null while it is still working. */
function unreadAttentionReason(status: AgentLifecycleStatus): "finished" | "error" | null {
  if (status === "idle" || status === "closed") return "finished";
  if (status === "error") return "error";
  return null;
}

function resolveInitialAttention(input: AttentionState | undefined): AttentionState {
  if (input == null || !input.requiresAttention) {
    return { requiresAttention: false };
  }
  return {
    requiresAttention: true,
    attentionReason: input.attentionReason,
    attentionTimestamp: new Date(input.attentionTimestamp),
  };
}

interface StreamEventFlags {
  shouldDispatchEvent: boolean;
  shouldNotifyWaiters: boolean;
}

type ActiveTurnTerminalDisposition = "closed_current" | "stale" | "untracked";

interface HandleStreamEventOptions {
  fromHistory?: boolean;
}

interface ManagedAgentBase {
  restartRecovery?: RestartRecovery;
  /** Host-owned Manager coordinator context; never read from a client request. */
  managerContext?: AgentManagerContext;
  /** Host-owned provenance for a bounded local-model orchestration worker. */
  crossHostLocalWorker?: boolean;
  /** Set by the Goal controller; absent while no Goal is managed for this agent. */
  managedGoal?: ManagedGoal;
  managedGoalObserved?: boolean;
  goalHistoryProofs?: GoalHistoryProof[];
  nativeGoalCommands?: boolean;
  id: string;
  provider: AgentProvider;
  cwd: string;
  /**
   * Workspace this agent belongs to, stamped at creation. Independent of cwd:
   * cwd answers "where does it run", workspaceId answers "which workspace owns it".
   * Null/undefined for legacy agents created before ownership stamping.
   */
  workspaceId?: string;
  owner?: AgentOwner;
  capabilities: AgentCapabilityFlags;
  config: AgentSessionConfig;
  /** Explicit launch overrides, before per-opening hooks and daemon-owned variables. */
  launchEnv?: Record<string, string>;
  runtimeInfo?: AgentRuntimeInfo;
  createdAt: Date;
  updatedAt: Date;
  availableModes: AgentMode[];
  controls?: AgentOptionControl[];
  /** `config.json` defaults deep-merged with `config.providerOptions`; refreshed on every state emit. */
  effectiveOptions?: ProviderOptions;
  currentModeId: string | null;
  pendingPermissions: Map<string, AgentPermissionRequest>;
  bufferedPermissionResolutions: Map<
    string,
    Extract<AgentStreamEvent, { type: "permission_resolved" }>
  >;
  inFlightPermissionResponses: Set<string>;
  pendingReplacement: boolean;
  persistence: AgentPersistenceHandle | null;
  historyPrimed: boolean;
  lastUserMessageAt: Date | null;
  activeTurnId: string | null;
  activeTurnStartedAt: Date | null;
  lastUsage?: AgentUsage;
  /** Provider-owned session metrics, replaced whole on every provider update. */
  sessionMetrics?: AgentMetric[];
  lastError?: string;
  attention: AttentionState;
  foregroundTurnWaiters: Set<ForegroundTurnWaiter>;
  finalizedForegroundTurnIds: Set<string>;
  unsubscribeSession: (() => void) | null;
  /**
   * Internal agents are hidden from listings and don't trigger notifications.
   */
  internal?: boolean;
  /**
   * Background agents are durable but hidden from default discovery and never raise attention.
   * Fixed at creation.
   */
  background?: boolean;
  /**
   * User-defined labels for categorizing agents (e.g., { surface: "workspace" }).
   */
  labels: Record<string, string>;
  /** Plugin-owned data. Amble persists and forwards it and never reads a key. */
  metadata: AgentMetadata;
}

type ManagedAgentWithSession = ManagedAgentBase & {
  session: AgentSession;
};

type ManagedAgentInitializing = ManagedAgentWithSession & {
  lifecycle: "initializing";
  activeForegroundTurnId: null;
};

type ManagedAgentIdle = ManagedAgentWithSession & {
  lifecycle: "idle";
  activeForegroundTurnId: null;
};

type ManagedAgentRunning = ManagedAgentWithSession & {
  lifecycle: "running";
  activeForegroundTurnId: string | null;
};

type ManagedAgentError = ManagedAgentWithSession & {
  lifecycle: "error";
  activeForegroundTurnId: null;
  lastError: string;
};

type ManagedAgentClosed = ManagedAgentBase & {
  lifecycle: "closed";
  session: null;
  activeForegroundTurnId: null;
};

export type ManagedAgent =
  | ManagedAgentInitializing
  | ManagedAgentIdle
  | ManagedAgentRunning
  | ManagedAgentError
  | ManagedAgentClosed;

export interface AgentMetricsSnapshot {
  total: number;
  subscriptionCount: number;
  byLifecycle: Record<string, number>;
  withActiveForegroundTurn: number;
  timelineStats: {
    totalItems: number;
    maxItemsPerAgent: number;
    /** Closed agents whose in-memory timeline was released after canonical storage was proven. */
    evictions?: number;
    evictionSkips?: { noDurableStore: number; writeFailure: number; uncertain: number };
  };
}

type ActiveManagedAgent =
  | ManagedAgentInitializing
  | ManagedAgentIdle
  | ManagedAgentRunning
  | ManagedAgentError;

type LiveManagedAgent = ActiveManagedAgent;
type AgentLabelPatch = Record<string, string | null>;
type AgentMetadata = Record<string, JsonValue>;

/**
 * What a provider replay contributes: timeline rows, the metrics of the turn that
 * wrote the rows before them, and the session's metrics as they stood at that point.
 */
type ProviderHistoryEntry =
  | { type: "row"; event: Extract<AgentStreamEvent, { type: "timeline" }> }
  | { type: "turn_metrics"; metrics: AgentMetric[] }
  | { type: "session_metrics"; metrics: AgentMetric[] };

interface ReplayedTimelineRow {
  event: Extract<AgentStreamEvent, { type: "timeline" }>;
  row: AgentTimelineRow;
}

function providerHistoryEntries(event: AgentStreamEvent): ProviderHistoryEntry[] {
  if (event.type === "timeline") {
    return projectAgentMessages(event.item).map((item) => ({
      type: "row",
      event: { ...event, item },
    }));
  }
  if (event.type === "turn_completed") {
    const metrics = sanitizeAgentMetrics(event.metrics);
    return metrics.length > 0 ? [{ type: "turn_metrics", metrics }] : [];
  }
  if (event.type === "session_metrics_updated") {
    return [{ type: "session_metrics", metrics: sanitizeAgentMetrics(event.metrics) }];
  }
  return [];
}

function attachManagedTurnIdentity(
  agent: ActiveManagedAgent,
  event: AgentStreamEvent,
  fromHistory: boolean,
): { event: AgentStreamEvent; turnId: string | undefined } {
  const existingTurnId = getAgentStreamEventTurnId(event);
  if (fromHistory || existingTurnId !== undefined) {
    return { event, turnId: existingTurnId };
  }
  switch (event.type) {
    case "turn_started": {
      const turnId =
        agent.activeForegroundTurnId ?? agent.activeTurnId ?? `autonomous-${randomUUID()}`;
      return { event: { ...event, turnId }, turnId };
    }
    case "turn_completed":
    case "turn_failed":
    case "turn_canceled": {
      const turnId = agent.activeForegroundTurnId ?? agent.activeTurnId ?? undefined;
      return turnId ? { event: { ...event, turnId }, turnId } : { event, turnId };
    }
    case "timeline": {
      // A notice with no open run is a display turn of its own.
      const turnId =
        agent.activeForegroundTurnId ??
        agent.activeTurnId ??
        (event.item.type === "notification" ? randomUUID() : undefined);
      return turnId ? { event: { ...event, turnId }, turnId } : { event, turnId };
    }
    default:
      return { event, turnId: undefined };
  }
}

function limitAgentStreamEventContent(event: AgentStreamEvent): AgentStreamEvent {
  return event.type === "timeline"
    ? { ...event, item: limitAgentTimelineItemContent(event.item) }
    : event;
}

interface WriteLabelsResult {
  record: StoredAgentRecord | null;
  live: boolean;
}

interface AgentMetadataPatch {
  title?: string;
  labels?: AgentLabelPatch;
  metadata?: Record<string, JsonValue | null>;
}

const SYSTEM_ERROR_PREFIX = "[System Error]";

function normalizePersistenceForConfig(
  handle: AgentPersistenceHandle | null,
  config: AgentSessionConfig,
): AgentPersistenceHandle | null {
  if (!handle) {
    return null;
  }
  const {
    mcpServers: _launchMcpServers,
    pluginAppendSystemPrompt: _pluginAppendSystemPrompt,
    daemonAppendSystemPrompt: _daemonAppendSystemPrompt,
    ...metadata
  } = handle.metadata ?? {};
  return {
    ...handle,
    metadata: {
      ...metadata,
      cwd: config.cwd,
      ...(config.mcpServers ? { mcpServers: config.mcpServers } : {}),
    },
  };
}

interface SubscriptionRecord {
  callback: AgentSubscriber;
  agentId: string | null;
  includeInternal: boolean;
}

interface SteerEventBarrier {
  events: AgentStreamEvent[];
}

const BUSY_STATUSES: Set<AgentLifecycleStatus> = new Set(["initializing", "running"]);
const AgentIdSchema = z.guid();

function isAgentBusy(status: AgentLifecycleStatus): boolean {
  return BUSY_STATUSES.has(status);
}

function isTurnTerminalEvent(event: AgentStreamEvent): boolean {
  return (
    event.type === "turn_completed" ||
    event.type === "turn_failed" ||
    event.type === "turn_canceled"
  );
}

function abortMessage(reason: unknown, fallbackMessage: string): string {
  if (typeof reason === "string") return reason;
  if (reason instanceof Error) return reason.message;
  return fallbackMessage;
}

function createAbortError(signal: AbortSignal | undefined, fallbackMessage: string): Error {
  const message = abortMessage(signal?.reason, fallbackMessage);
  return Object.assign(new Error(message), { name: "AbortError" });
}

/** The user labels and plugin metadata an agent carries; both default to empty. */
function agentEntityData(source?: { labels?: Record<string, string>; metadata?: AgentMetadata }) {
  return { labels: source?.labels ?? {}, metadata: source?.metadata ?? {} };
}

// PASEO_WORKSPACE_ID lets an agent rename or archive its own workspace; several workspaces can
// share one cwd, so the agent can't work it out from PASEO_AGENT_CWD.
function agentIdentityEnv({
  agentId,
  cwd,
  opening,
}: {
  agentId: string;
  cwd: string;
  opening: { workspaceId?: string | null } | undefined;
}): Record<string, string> {
  const workspaceId = opening?.workspaceId;
  return {
    PASEO_AGENT_ID: agentId,
    PASEO_AGENT_CWD: cwd,
    ...(workspaceId ? { PASEO_WORKSPACE_ID: workspaceId } : {}),
  };
}

// Launch env and the registered agent must agree, or the next snapshot erases the stored workspace.
function resolveResumeWorkspaceId({
  options,
  record,
}: {
  options: { workspaceId?: string } | undefined;
  record: Pick<StoredAgentRecord, "workspaceId"> | null;
}): string | undefined {
  return options?.workspaceId ?? record?.workspaceId;
}

function validateAgentId(agentId: string, source: string): string {
  const result = AgentIdSchema.safeParse(agentId);
  if (!result.success) {
    throw new Error(`${source}: agentId must be a UUID`);
  }
  return result.data;
}

function buildExplicitTimelineSeedForRegister(
  now: Date,
  options:
    | {
        timeline?: AgentTimelineItem[];
        timelineRows?: AgentTimelineRow[];
        timelineNextSeq?: number;
        createdAt?: Date;
        updatedAt?: Date;
      }
    | undefined,
): SeedAgentTimelineOptions | null {
  const hasTimeline = Boolean(options?.timeline?.length);
  const hasTimelineRows = Boolean(options?.timelineRows?.length);
  const hasTimelineNextSeq = options?.timelineNextSeq !== undefined;
  if (!hasTimeline && !hasTimelineRows && !hasTimelineNextSeq) {
    return null;
  }
  return {
    items: options?.timeline,
    rows: options?.timelineRows,
    nextSeq: options?.timelineNextSeq,
    timestamp: (options?.updatedAt ?? options?.createdAt ?? now).toISOString(),
  };
}

function buildImportedTimelineRows(entries: readonly ImportedTimelineEntry[]): AgentTimelineRow[] {
  const rows: AgentTimelineRow[] = [];
  // Finds the footer row a turn's stats belong on, by the same rule live turns use.
  const projection = new TimelineProjection();
  for (const entry of entries) {
    for (const item of projectAgentMessages(entry.item)) {
      const row: AgentTimelineRow = {
        seq: rows.length + 1,
        timestamp: entry.timestamp ?? new Date().toISOString(),
        item: limitAgentTimelineItemContent(item),
      };
      rows.push(row);
      projection.append(row);
    }
    if (entry.turnMetrics) {
      const footer = projection.stampTurnMetrics(entry.turnMetrics);
      if (footer)
        rows[footer.seq - 1] = { ...rows[footer.seq - 1], turnMetrics: entry.turnMetrics };
    }
  }
  return rows;
}

function resolveImportedAgentTitle(
  config: AgentSessionConfig,
  timelineRows: readonly AgentTimelineRow[],
): string | null {
  const initialPrompt = getFirstUserMessageTextFromRows(timelineRows);
  if (!initialPrompt) {
    return null;
  }
  const { explicitTitle, provisionalTitle } = resolveCreateAgentTitles({
    configTitle: config.title,
    initialPrompt,
  });
  return explicitTitle ?? provisionalTitle ?? null;
}

function getFirstUserMessageTextFromRows(rows: readonly AgentTimelineRow[]): string | null {
  for (const row of rows) {
    const item = row.item;
    if (item.type !== "user_message") {
      continue;
    }
    const text = item.text.trim();
    if (text) {
      return text;
    }
  }
  return null;
}

function shouldDetachFromArchivedParent(
  parent: Pick<StoredAgentRecord, "workspaceId">,
  child: StoredAgentRecord,
): boolean {
  const isCrossWorkspace =
    parent.workspaceId !== undefined &&
    child.workspaceId !== undefined &&
    parent.workspaceId !== child.workspaceId;
  return isCrossWorkspace || hasOpenAgentTab(child.labels);
}

function detachedAgentLabelPatch(labels: Record<string, string>): AgentLabelPatch {
  const patch: AgentLabelPatch = { [PARENT_AGENT_ID_LABEL]: null };
  for (const label of Object.keys(labels)) {
    if (isOpenAgentTabLabel(label)) {
      patch[label] = null;
    }
  }
  return patch;
}

/**
 * How long an archived internal agent stays readable by id. Storage plays this
 * role for public agents; internal agents never reach it, and a one-shot helper
 * can finish and auto-archive before its creator's `waitForFinish` arrives.
 */
const RETIRED_INTERNAL_AGENT_TTL_MS = 10 * 60 * 1000;
const RETIRED_INTERNAL_AGENT_LIMIT = 500;

export interface RetiredInternalAgent {
  record: ArchivedStoredAgentRecord;
  lastMessage: string | null;
}

/**
 * Host policy for one agent messaging another (or the Owner messaging an agent). Resolves when
 * allowed, rejects when not.
 */
export type AgentMessageAuthority = (
  sourceAgentId: string,
  targetAgentId: string,
  actor?: OwnerConnectionActor,
) => Promise<void>;

/** Host composition owns Song membership, durable pause and prompt preparation. */
const TURN_ENDED_TIMELINE_LIMIT = 500;

export interface BotsTurnAdmission {
  prepare(
    agentId: string,
    runToken: string,
    prompt: AgentPromptInput,
    settledPromise: Promise<void>,
    isCurrent: () => boolean,
  ): Promise<AgentPromptInput>;
  assertRunning(agentId: string): Promise<void>;
}

interface ExpectedForegroundCancellation {
  agent: ActiveManagedAgent;
  session: AgentSession;
  run: PendingForegroundRun;
  turnId: string;
  assertCurrent?: () => void;
}

function displacedCancellationResult(settled: boolean): AgentRunCancellationResult {
  return { status: settled ? "settled" : "refused" };
}

/** Something else steered into the turn, and the caller did not ask to stop it regardless. */
function amendmentBlocks(owner: { amended?: boolean }, includeAmended: boolean | undefined) {
  return Boolean(owner.amended) && !includeAmended;
}

export class AgentManager {
  /** Host-only support for trusted per-request admission inside the foreground queue. */
  readonly supportsExpectedRunCancellationAdmission = true;
  private readonly pluginLifecycle: PluginLifecycle | undefined;
  private readonly retiredInternalAgents = new Map<
    string,
    RetiredInternalAgent & { expiresAt: number }
  >();
  private readonly clients = new Map<AgentProvider, AgentClient>();
  /** Host-owned cleanup of provider processes whose startup did not finish registering. */
  private readonly startupCleanup = new StartupCleanupOwner((operation) =>
    this.trackBackgroundTask(operation),
  );
  private readonly providerEnabled = new Map<AgentProvider, boolean>();
  private readonly warmedProviders = new Set<AgentProvider>();
  private readonly providerDefinitions = new Map<AgentProvider, ProviderEnabledFlag>();
  private readonly agents = new Map<string, LiveManagedAgent>();
  private readonly timelineStore: InMemoryAgentTimelineStore;
  private readonly providerSubagents = new ProviderSubagentStore();
  private readonly backgroundWork = new AgentBackgroundWorkStore();
  private readonly agentsAwaitingInitialSnapshotPersist = new Set<string>();
  private readonly sessionEventTails = new Map<string, Promise<void>>();
  private readonly steerEventBarriers = new Map<string, SteerEventBarrier>();
  private readonly foregroundMutationTails = new Map<string, Promise<void>>();
  private readonly replacementMutationTails = new Map<string, Promise<void>>();
  private readonly runs = new AgentRunState();
  private readonly systemNotifications = new SystemNotificationQueue((agentId, changed) =>
    this.subscribe(
      (event) => {
        if (
          event.type === "agent_state" ||
          (event.type === "agent_stream" &&
            [
              "turn_started",
              "turn_completed",
              "turn_canceled",
              "turn_failed",
              "permission_resolved",
            ].includes(event.event.type))
        )
          changed();
      },
      { agentId, replayState: false },
    ),
  );
  private readonly providerKeyHealth = new ProviderKeyHealth();
  private ambleRouting: AmbleRoutingCoordinator | undefined;
  private autoRestart: AutoRestartPort | undefined;
  private usageResets = new UsageResetResolver();
  private credentialPoolBridge: AgentManagerOptions["credentialPoolBridge"];
  private readonly accountContinuations = new Map<string, AccountContinuation>();
  readonly agentAssists: AgentAssists;
  private readonly accountSwitchSnapshots = new Map<string, ManagedAgentClosed>();
  private readonly accountSwitch = new AccountSwitchCoordinator(this.accountSwitchHost());
  private readonly taskBudgets = new TaskBudgetController({
    current: (id, runId) =>
      this.runs.getRun(id)?.token === runId && !!this.agents.get(id)?.activeTurnId,
    cancel: (id, runId) => this.cancelTaskBudgetRun(id, runId),
  });
  private readonly automaticArchives = new Set<string>();
  private readonly foregroundRunOwners = new WeakMap<
    PendingForegroundRun,
    {
      clientMessageId: string;
      continuation: AccountContinuation;
      session: AgentSession;
      /** An accepted steer from another input amended the turn; the original request no longer owns it. */
      amended?: boolean;
    }
  >();
  private runEvidenceAdmission: RunEvidenceAdmissionPort | null = null;
  private songTurnAdmission: BotsTurnAdmission | null = null;
  private agentMessageAuthority?: AgentMessageAuthority;
  private readonly nativeReviewClaims = new NativeReviewClaims();
  private readonly subscribers = new Set<SubscriptionRecord>();
  private readonly stopListeners = new Set<(agentId: string) => void>();
  private readonly usageListeners = new Set<UsageObservedListener>();
  private readonly idFactory: () => string;
  private readonly registry?: AgentStorage;
  private readonly durableTimelineStore?: AgentTimelineStore;
  private readonly managedGoals: ManagedGoalController;
  private readonly authorizeManagedGoal: AgentManagerOptions["authorizeManagedGoal"];
  private readonly sentAttachmentArchive?: SentAttachmentArchive;
  private attachmentRetentionAgentCursor = 0;
  private readonly durableTimelineWrites = new Map<string, Set<Promise<void>>>();
  private readonly durableTimelineWriteFailures = new Map<string, DurableTimelineFailure>();
  private readonly durableTimeline = new DurableTimelineWriter(this.durableTimelineHost());
  private readonly managerCoordinatorProfiles = new Map<string, boolean>();
  private timelineEvictions = 0;
  private readonly timelineEvictionSkips = { noDurableStore: 0, writeFailure: 0, uncertain: 0 };
  private readonly onTimelineSnapshot?: AgentManagerOptions["onTimelineSnapshot"];
  private readonly onTimelineInvalidated?: AgentManagerOptions["onTimelineInvalidated"];
  private readonly previousStatuses = new Map<string, AgentLifecycleStatus>();
  private readonly backgroundTasks = new Set<Promise<void>>();
  private readonly agentRegistrationTasks = new Set<Promise<void>>();
  private readonly inFlightAgentCloses = new Map<string, Promise<void>>();
  private readonly historySessions = new WeakSet<AgentSession>();
  private readonly reloadedSessionCloses = new WeakMap<AgentSession, Promise<void>>();
  private readonly runtimeCleanupIdentities = new WeakMap<
    AgentSession,
    { readonly openedAt: number }
  >();
  private readonly collectingRuntimes = new Set<string>();
  private cloudRuntimeAdmissionGuard: (() => void) | undefined;
  private cloudBotPermissionPolicy: ((agentId: string) => Promise<"allow" | "deny">) | undefined;
  private readonly idleRuntimeActivity: IdleRuntimeActivity;
  private readonly idleRuntimeSettings: () => ChatUnloadSettings;
  private readonly idleRuntimeHasExternalWork: (agent: ManagedAgent) => boolean;
  private readonly idleRuntimeScheduleGuard: (agentId: string) => Promise<() => boolean>;
  private readonly idleRuntimeMemoryPressure: IdleRuntimeMemoryPressure;
  private readonly idleRuntimeTimer: ReturnType<typeof setInterval> | undefined;
  private idleRuntimeSweep: Promise<number> | null = null;
  private idleRuntimeCursor = 0;
  private readonly idleRuntimeCloses = new Map<string, Promise<void>>();
  private readonly lifecycleMutationTails = new Map<string, Promise<void>>();
  private readonly pendingCancellations = new Map<string, Promise<unknown>>();
  private readonly agentStreamCoalescer: AgentStreamCoalescer;
  private mcpBaseUrl: string | null;
  private mcpSocketPath: string | null;
  private readonly mcpAuthToken: string | null;
  private readonly pluginSessions: PluginSessionsRuntime | undefined;
  private paseoToolsEnabled = true;
  private hostMcpServers: McpServerRegistry = {};
  private songNativeMcp: BotsNativeMcpAuthority | null = null;
  private workspaceShare: WorkspaceShareAuthority | null = null;
  private readonly labelWriteListeners = new Set<
    (agentId: string, labels: Record<string, string>) => void
  >();
  private songSlackToolProfileAuthority: (agentId: string) => Promise<boolean> = async () => false;
  private paseoToolCatalogFactory: PaseoToolCatalogFactory | null = null;
  private readonly paseoToolPolicies = new Map<string, ProviderPaseoToolsPolicy | undefined>();
  private readonly resolvePaseoToolPolicy: (
    provider: AgentProvider,
  ) => ProviderPaseoToolsPolicy | undefined;
  private appendSystemPrompt: string;
  private onAgentAttention?: AgentAttentionCallback;
  private onAgentArchived?: AgentArchivedCallback;
  private onWorkspaceStateMayHaveChanged?: (params: { cwd: string }) => void;
  private logger: Logger;
  private readonly rescueTimeouts: Required<AgentManagerRescueTimeouts>;
  private readonly beforeSteerUnavailableFallback?: AgentManagerOptions["beforeSteerUnavailableFallback"];
  private acceptingAgentRegistrations = true;
  private readonly imageValidator: ImagePromptValidator;
  private readonly imageValidations = new Map<string, Set<AbortController>>();
  private readonly imageInputStaging: ImageInputStagingOwner;
  private readonly imageInputUnknownErrors = new WeakMap<
    Error,
    { agent: ActiveManagedAgent; session: AgentSession; turnId: string }
  >();
  private readonly imageInputLeases = new Map<
    string,
    Set<{ lease: ImageInputLease; turnId: string | null }>
  >();

  constructor(options: AgentManagerOptions) {
    this.imageValidator = options.imageValidator ?? new HostImageValidator();
    this.imageInputStaging = options.imageInputStaging ?? new InputImageStaging();
    this.pluginLifecycle = options.pluginLifecycle;
    this.pluginSessions = options.pluginSessions;
    this.timelineStore = options.timelineStore ?? new InMemoryAgentTimelineStore();
    this.idFactory = options.idFactory ?? (() => randomUUID());
    this.registry = options?.registry;
    this.durableTimelineStore = options?.durableTimelineStore;
    this.sentAttachmentArchive = options?.sentAttachmentArchive;
    this.onTimelineSnapshot = options?.onTimelineSnapshot;
    this.onTimelineInvalidated = options?.onTimelineInvalidated;
    this.configureHostIntegrations(options);
    this.onAgentAttention = options?.onAgentAttention;
    this.onWorkspaceStateMayHaveChanged = options?.onWorkspaceStateMayHaveChanged;
    this.mcpBaseUrl = options?.mcpBaseUrl ?? null;
    this.mcpSocketPath = options?.mcpSocketPath ?? null;
    this.mcpAuthToken = options?.mcpAuthToken ?? null;
    this.configurePaseoTools(options);
    this.resolvePaseoToolPolicy = options.resolvePaseoToolPolicy ?? (() => undefined);
    this.appendSystemPrompt = options.appendSystemPrompt ?? "";
    this.logger = options.logger.child({ module: "agent", component: "agent-manager" });
    this.authorizeManagedGoal = options.authorizeManagedGoal;
    this.agentAssists = createAgentAssists(this, {
      ...options.agentAssists,
      authorizeGoal: options.authorizeManagedGoal,
    });
    this.managedGoals = new ManagedGoalController({
      validateJudge: this.agentAssists.validateJudge,
      judge: this.agentAssists.judge,
      read: (agentId) => {
        const agent = this.agents.get(agentId);
        if (!agent) return null;
        return {
          identity: agent,
          provider: agent.provider,
          state: agent.managedGoal,
          native: hasNativeGoalRuntime(agent.runtimeInfo) || agent.nativeGoalCommands === true,
          available:
            !agent.internal &&
            !agent.config.remoteInference &&
            this.acceptingAgentRegistrations &&
            Boolean(this.authorizeManagedGoal),
          running: this.hasInFlightRun(agentId),
          pendingInput: agent.pendingPermissions.size > 0,
        };
      },
      write: async (agentId, state) => {
        const agent = this.requireAgent(agentId);
        const previous = agent.managedGoal;
        agent.managedGoal = state;
        agent.managedGoalObserved = true;
        this.touchUpdatedAt(agent);
        try {
          await this.persistSnapshot(agent);
        } catch {
          if (agent.managedGoal === state) agent.managedGoal = previous;
          throw new Error("AGENT_GOAL_UNAVAILABLE");
        }
        if (this.agents.get(agentId) === agent) this.emitState(agent, { persist: false });
      },
      serialize: (agentId, action) => this.runLifecycleMutation(agentId, action),
      enqueue: (agentId, deliver) => this.enqueueSystemNotification(agentId, deliver),
      start: (agentId, prompt, admission) =>
        this.deliverSystemNotification(agentId, prompt, admission),
      authorize: async (agentId, admission) => {
        const agent = this.requireSessionAgent(agentId);
        if (!this.authorizeManagedGoal) throw new Error("AGENT_GOAL_UNAVAILABLE");
        const guard = await this.authorizeManagedGoal(agent, admission?.restartPrincipalId);
        const assertOrigin = () => {
          admission?.assertGoalOriginCurrent?.();
          guard.assertGoalOriginCurrent?.();
        };
        return {
          ...admission,
          assertGoalOriginCurrent: assertOrigin,
          goalAuthorityForAgent: (targetId) => ({
            ...(admission?.goalAuthorityForAgent?.(targetId) ?? admission),
            assertGoalOriginCurrent: assertOrigin,
          }),
          assertCanRun: () => {
            assertOrigin();
            admission?.assertCanRun?.();
            guard.assertCanRun?.();
          },
          assertAdmissionCurrent: async () => {
            await admission?.assertAdmissionCurrent?.();
            await guard.assertAdmissionCurrent?.();
            assertOrigin();
            admission?.assertCanRun?.();
            guard.assertCanRun?.();
          },
        };
      },
      append: (agentId, text, turnId) => {
        this.agentStreamCoalescer.flushFor(agentId);
        this.recordAndDispatchTimelineItem(
          agentId,
          { type: "assistant_message", text },
          this.requireAgent(agentId).provider,
          turnId,
        );
      },
      attention: (agentId, reason) =>
        this.broadcastAgentAttention(this.requireAgent(agentId), reason),
      deferContinuation: (agentId) => options.deferGoalContinuation?.(agentId) ?? false,
      remember: (agentId, proof) => {
        const agent = this.requireAgent(agentId);
        (agent.goalHistoryProofs ??= []).push(proof);
      },
      bindHistory: (agentId, nonce, turnId) => {
        const proof = this.requireAgent(agentId).goalHistoryProofs?.find(
          (entry) => entry.nonce === nonce,
        );
        if (proof) proof.turnId = turnId;
      },
    });
    this.rescueTimeouts = {
      reloadSessionCloseMs:
        options.rescueTimeouts?.reloadSessionCloseMs ?? RELOAD_SESSION_CLOSE_TIMEOUT_MS,
      interruptSessionMs:
        options.rescueTimeouts?.interruptSessionMs ?? INTERRUPT_SESSION_TIMEOUT_MS,
    };
    this.beforeSteerUnavailableFallback = options.beforeSteerUnavailableFallback;
    this.agentStreamCoalescer = new AgentStreamCoalescer({
      windowMs: options.agentStreamCoalesceWindowMs ?? AGENT_STREAM_COALESCE_DEFAULT_WINDOW_MS,
      timers: { setTimeout, clearTimeout },
      onFlush: ({ agentId, item, provider, turnId }) => {
        const event = this.recordAndDispatchTimelineItem(agentId, item, provider, turnId);
        this.notifyForegroundTurnWaiters(agentId, event);
      },
    });
    this.updateProviderRegistry({
      providerDefinitions: options.providerDefinitions ?? {},
      clients: options.clients ?? {},
    });
    this.idleRuntimeActivity = new IdleRuntimeActivity(options.idleRuntimeClock);
    this.idleRuntimeSettings = options.idleRuntimeSettings ?? (() => ({}));
    this.idleRuntimeHasExternalWork = options.idleRuntimeHasExternalWork ?? (() => true);
    this.idleRuntimeScheduleGuard = options.idleRuntimeScheduleGuard ?? (async () => () => false);
    this.idleRuntimeMemoryPressure = new IdleRuntimeMemoryPressure(
      options.idleRuntimeMemory,
      options.idleRuntimeClock,
    );
    // A bare manager has no unload settings, so a sweep could never release anything; only
    // hosts that supply settings pay for the periodic timer.
    this.idleRuntimeTimer = options.idleRuntimeSettings
      ? setInterval(() => {
          void this.releaseIdleAgentRuntimes().catch((err) => {
            this.logger.warn({ err }, "agent.manager.idle_release.sweep_failed");
          });
        }, 60_000)
      : undefined;
    this.idleRuntimeTimer?.unref();
  }

  /** Host-composed integrations that are optional for a bare manager. */
  /** Chats replacing their provider context; new input waits until the fresh session registers. */
  private readonly contextRefreshes = new Set<string>();

  private configureHostIntegrations(options: AgentManagerOptions): void {
    this.runEvidenceAdmission = options.runEvidenceAdmission ?? null;
    this.ambleRouting = options.ambleRouting;
    if (options.usageResets) this.usageResets = options.usageResets;
    this.credentialPoolBridge = options.credentialPoolBridge;
  }

  private configurePaseoTools(options: AgentManagerOptions): void {
    this.paseoToolsEnabled = options.paseoToolsEnabled ?? true;
    this.paseoToolCatalogFactory = options.paseoToolCatalogFactory ?? null;
  }

  registerClient(provider: AgentProvider, client: AgentClient): void {
    this.clients.set(provider, client);
    this.warmedProviders.delete(provider);
    this.warmEnabledProviders();
  }

  private warmEnabledProviders(): void {
    for (const [provider, client] of this.clients) {
      if (this.providerEnabled.get(provider) === false) continue;
      if (this.warmedProviders.has(provider) || !client.warm) continue;
      this.warmedProviders.add(provider);
      void client.warm().catch((error) => {
        this.warmedProviders.delete(provider);
        this.logger.warn({ err: error, provider }, "Provider warm-up failed");
      });
    }
  }

  updateProviderRegistry(input: {
    providerDefinitions: ProviderEnabledMap;
    clients: ProviderClientMap;
    retiredProviders?: readonly AgentProvider[];
  }): void {
    this.providerEnabled.clear();
    this.providerDefinitions.clear();
    for (const [provider, definition] of Object.entries(input.providerDefinitions)) {
      if (definition) {
        this.providerEnabled.set(provider, definition.enabled);
        this.providerDefinitions.set(provider, definition);
      }
    }

    this.clients.clear();
    for (const [provider, client] of Object.entries(input.clients)) {
      if (client) {
        this.clients.set(provider, client);
      }
    }
    this.warmedProviders.clear();
    this.warmEnabledProviders();

    for (const provider of input.retiredProviders ?? []) {
      for (const agent of this.agents.values()) {
        if (agent.provider !== provider) continue;
        void this.closeAgent(agent.id).catch((error) => {
          this.logger.warn(
            { err: error, agentId: agent.id, provider },
            "Failed to close agent after provider retirement",
          );
        });
      }
    }
  }

  getRegisteredProviderIds(): AgentProvider[] {
    return Array.from(this.clients.keys());
  }

  setAgentAttentionCallback(callback: AgentAttentionCallback): void {
    this.onAgentAttention = callback;
  }

  setAgentArchivedCallback(callback: AgentArchivedCallback): void {
    this.onAgentArchived = callback;
  }

  setMcpBaseUrl(url: string | null): void {
    this.mcpBaseUrl = url;
  }

  setMcpSocketPath(socketPath: string | null): void {
    this.mcpSocketPath = socketPath;
  }

  /** Optional cloud assembly seam; local hosts keep their existing lifecycle. */
  setCloudRuntimeAdmissionGuard(guard: (() => void) | undefined): void {
    this.cloudRuntimeAdmissionGuard = guard;
  }

  /**
   * COMPAT(botRunTarget): trusted Cloud composition. A Cloud Bot run never waits
   * for a native permission prompt: the policy returns "deny" and the request is
   * refused with a visible report. No client or provider prompt supplies this.
   */
  setCloudBotPermissionPolicy(
    policy: ((agentId: string) => Promise<"allow" | "deny">) | undefined,
  ): void {
    this.cloudBotPermissionPolicy = policy;
  }

  getCloudRuntimePendingOperations(): number {
    return this.backgroundTasks.size + this.agentRegistrationTasks.size;
  }

  getCloudRuntimeActiveWorkCount(): number {
    let active = this.agentRegistrationTasks.size;
    for (const agent of this.agents.values()) {
      // A pending provider approval is parked, not working: it must not hold a
      // Cloud computer on while nobody is there to answer (ADR-0086).
      if (agent.pendingPermissions.size > 0) continue;
      if (
        agent.lifecycle === "running" ||
        agent.lifecycle === "initializing" ||
        agent.pendingReplacement ||
        this.runs.getPendingRun(agent.id)
      )
        active++;
    }
    return active;
  }

  async flushCloudRuntimePersistence(): Promise<void> {
    await this.flushTasks({ includeAgentRegistrations: true });
  }

  prepareForShutdown(): void {
    this.startupCleanup.shutdown();
    this.agentAssists.close();
    this.managedGoals.dispose();
    this.acceptingAgentRegistrations = false;
    if (this.idleRuntimeTimer) clearInterval(this.idleRuntimeTimer);
    this.taskBudgets.dispose();
    this.systemNotifications.dispose();
    this.imageValidator.dispose();
    for (const agentId of this.imageValidations.keys()) this.abortImageValidations(agentId);
    for (const agentId of this.imageInputLeases.keys()) this.releaseImageInputs(agentId);
  }

  async validateImagePrompt(
    prompt: AgentPromptInput,
    options?: AgentRunOptions,
    agentId?: string,
  ): Promise<AgentPromptInput> {
    options?.assertCanRun?.();
    if (!hasPromptImages(prompt)) return prompt;
    this.assertAcceptingAgentRegistrations();
    const controller = new AbortController();
    const owned = agentId
      ? (this.imageValidations.get(agentId) ?? new Set<AbortController>())
      : null;
    if (agentId && owned) {
      owned.add(controller);
      this.imageValidations.set(agentId, owned);
    }
    const signal = options?.imageValidationSignal
      ? AbortSignal.any([controller.signal, options.imageValidationSignal])
      : controller.signal;
    try {
      const validated = await this.imageValidator.validate(prompt, {
        signal,
        assertCanRun: options?.assertCanRun,
      });
      if (signal.aborted) throw new ImageInputError("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
      this.assertAcceptingAgentRegistrations();
      options?.assertCanRun?.();
      return validated;
    } finally {
      owned?.delete(controller);
      if (agentId && owned?.size === 0) this.imageValidations.delete(agentId);
    }
  }

  private async withImageInputLease<T>(
    agent: ActiveManagedAgent,
    prompt: AgentPromptInput,
    options: AgentRunOptions | undefined,
    operation: (options: AgentRunOptions | undefined) => Promise<{ result: T; turnId?: string }>,
  ): Promise<T> {
    if (!hasPromptImages(prompt)) return (await operation(providerRunOptions(options))).result;
    const session = agent.session;
    const owned = this.imageInputLeases.get(agent.id) ?? new Set();
    const entry = {
      lease: this.imageInputStaging.open(prompt, {
        signal: options?.imageValidationSignal,
        ownershipSignal: options?.imageInputOwnershipSignal,
        assertCanRun: () => {
          this.assertAcceptingAgentRegistrations();
          if (this.agents.get(agent.id) !== agent || agent.session !== session)
            throw new ImageInputError("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
          options?.assertCanRun?.();
        },
      }),
      turnId: null as string | null,
    };
    owned.add(entry);
    this.imageInputLeases.set(agent.id, owned);
    try {
      const { result, turnId } = await operation({
        ...providerRunOptions(options),
        imageInputFiles: entry.lease,
      });
      if (entry.lease.admission === "dispatched") throw new Error("agent_request_outcome_unknown");
      if (turnId) {
        entry.turnId = turnId;
        if (entry.lease.admission !== "accepted") entry.lease.admit();
      } else {
        entry.lease.dispose();
        owned.delete(entry);
      }
      return result;
    } catch (error) {
      if (entry.lease.admission === "dispatched" && entry.lease.dispatchedTurnId) {
        entry.turnId = entry.lease.dispatchedTurnId;
        const unknown = new Error("agent_request_outcome_unknown");
        this.imageInputUnknownErrors.set(unknown, { agent, session, turnId: entry.turnId });
        throw unknown;
      }
      entry.lease.dispose();
      owned.delete(entry);
      throw error;
    } finally {
      if (owned.size === 0) this.imageInputLeases.delete(agent.id);
    }
  }

  private releaseImageInputs(agentId: string, turnId?: string): void {
    const entries = this.imageInputLeases.get(agentId);
    if (!entries) return;
    for (const entry of entries) {
      if (turnId && entry.turnId !== turnId) continue;
      try {
        entry.lease.dispose();
        entries.delete(entry);
      } catch {
        this.logger.error(
          { code: "IMAGE_ATTACHMENT_CLEANUP_FAILED", agentId },
          "Temporary image cleanup could not finish",
        );
      }
    }
    if (entries.size === 0) this.imageInputLeases.delete(agentId);
  }

  setAgentMessageAuthority(authorize: AgentMessageAuthority): void {
    this.agentMessageAuthority = authorize;
  }

  authorizeAgentMessage(
    sourceAgentId: string,
    targetAgentId: string,
    actor?: OwnerConnectionActor,
  ): Promise<void> | undefined {
    return this.agentMessageAuthority?.(sourceAgentId, targetAgentId, actor);
  }

  /**
   * Records a live Owner as the stored owner of an agent whose own credential was revoked,
   * typically because the device that created it was re-paired. The caller has already shown
   * that the Owner is live and that the stored owner is dead; archived agents are never
   * touched. Agents created afterwards inherit the new owner.
   */
  async adoptAgentOwner(agentId: string, principalId: string): Promise<boolean> {
    const owner: AgentOwner = { kind: "device", principalId };
    const live = this.agents.get(agentId);
    if (live) {
      if (live.owner?.kind === "device" && live.owner.principalId === principalId) return false;
      live.owner = owner;
      await this.persistSnapshot(live);
      return true;
    }
    const stored = await this.registry?.get(agentId);
    if (!stored || stored.archivedAt) return false;
    await this.registry?.upsert({ ...stored, owner });
    return true;
  }

  /**
   * The host-wide MCP registry, replaced wholesale on each edit. Applied to launch configs only,
   * so an edit reaches the next agent started or reloaded instead of being frozen into stored
   * agents. Remote-model, remote-inference and Manager agents never receive it.
   */
  setHostMcpServers(servers: McpServerRegistry): void {
    this.hostMcpServers = servers;
  }

  /** Which chats a collaborator can message (ADR-0357). */
  setWorkspaceShareAuthority(authority: WorkspaceShareAuthority): void {
    this.workspaceShare = authority;
  }

  /** Marks requests already waiting in a chat that has just been shared (ADR-0357). */
  markSharedPermissions(agentId: string): void {
    const agent = this.agents.get(agentId);
    if (!agent || agent.pendingPermissions.size === 0 || !this.workspaceShare?.isShared(agentId))
      return;
    for (const request of agent.pendingPermissions.values())
      request.metadata = { ...request.metadata, workspaceShare: true };
    this.emitState(agent);
  }

  /** The adapter a provider runs on, following custom providers to the one they extend. */
  providerAdapter(provider: AgentProvider): AgentProvider {
    return this.adapterOf(provider);
  }

  /** Called after a client's label change is saved, for live and stored chats alike. */
  subscribeLabelWrites(
    listener: (agentId: string, labels: Record<string, string>) => void,
  ): () => void {
    this.labelWriteListeners.add(listener);
    return () => this.labelWriteListeners.delete(listener);
  }

  /** Host composition supplies durable reservation authority before native creation. */
  setSongNativeMcpAuthority(isManaged: (agentId: string) => Promise<boolean>): void {
    this.songNativeMcp = new BotsNativeMcpAuthority(isManaged, (id) =>
      this.songSlackToolProfileAuthority(id),
    );
  }

  setSongSlackToolProfileAuthority(isManaged: (agentId: string) => Promise<boolean>): void {
    this.songSlackToolProfileAuthority = isManaged;
  }

  async isSongSlackToolProfileVerified(agentId: string): Promise<boolean> {
    const authority = this.songNativeMcp;
    const session = this.agents.get(agentId)?.session;
    return (
      !!authority &&
      (await authority.isSlackVerified(agentId, session)) &&
      this.songNativeMcp === authority &&
      this.agents.get(agentId)?.session === session
    );
  }

  /** No old/replaced session can borrow proof; current authority/config are checked each time. */
  async isSongNativeMcpSuppressed(agentId: string): Promise<boolean> {
    const authority = this.songNativeMcp;
    const session = this.agents.get(agentId)?.session;
    if (!authority || !session) return false;
    const suppressed = await authority.isSuppressed(agentId, session);
    return (
      suppressed &&
      this.songNativeMcp === authority &&
      this.agents.get(agentId)?.session === session
    );
  }

  /** Prospective adapter policy only. This never substitutes for live session attestation. */
  isSongNativeMcpProviderQualified(provider: AgentProvider): boolean {
    try {
      assertBotsNativeMcpClient(this.requireClient(provider));
      return true;
    } catch {
      return false;
    }
  }

  setPaseoToolsEnabled(enabled: boolean): void {
    this.paseoToolsEnabled = enabled;
  }

  setPaseoToolCatalogFactory(factory: PaseoToolCatalogFactory | null): void {
    this.paseoToolCatalogFactory = factory;
  }

  /**
   * Reopens an idle agent whose plugin attachment changed in a way the running provider session cannot pick up:
   * env, instructions, MCP servers, or tool definitions. A plugin change that leaves the agent's launch as it was
   * keeps the session, with its background work and subagents.
   */
  async reloadStalePluginSession(agentId: string): Promise<void> {
    if (!(await this.needsPluginSessionReload(agentId))) return;
    await this.trackAgentRegistrationOperation(
      this.runLifecycleMutation(agentId, async () => {
        if (!(await this.needsPluginSessionReload(agentId))) return;
        await this.reloadAgentSessionInternal(agentId);
      }),
    );
  }

  private async needsPluginSessionReload(agentId: string): Promise<boolean> {
    const agent = this.getAgent(agentId);
    if (!agent || agent.lifecycle === "closed" || this.hasInFlightRun(agentId)) return false;
    return (await this.refreshPluginTools(agentId)).stale;
  }

  getPluginTools(agentId: string): readonly AttachedAgentTool[] {
    return this.pluginSessions?.sessionTools(agentId) ?? [];
  }

  /**
   * Brings a live session's plugin tools up to date with the running plugins. A plugin restart gives it a new
   * instance; only that plugin's open is rerun for the session, without reopening it or interrupting its turn.
   */
  async refreshPluginTools(agentId: string): Promise<{ stale: boolean }> {
    if (!this.pluginSessions) return { stale: false };
    return this.pluginSessions.refreshSession(agentId, {
      reservedToolNames: () => this.reservedAgentToolNames(agentId),
      agentFacts: () => this.pluginOpenAgentFacts(agentId),
    });
  }

  /** The agent fields a reopen would put in its plugin open request. */
  private async pluginOpenAgentFacts(agentId: string): Promise<SessionOpenAgentFacts> {
    const agent = this.requireAgent(agentId);
    return {
      workspaceId: agent.workspaceId ?? null,
      title: await this.resolveInitialPersistedTitle(agentId, agent.config, null),
      background: agent.background === true,
      ...agentEntityData(agent),
    };
  }

  /**
   * Resolves the plugin's current instance of the tool at call time, so a launch-time catalog reaches a restarted
   * plugin and never a different plugin that took the name.
   */
  async executePluginTool({
    pluginId,
    toolName,
    agentId,
    input,
    signal,
  }: PluginToolCall): Promise<AgentToolResult> {
    const agent = this.getAgent(agentId);
    if (!agent || agent.lifecycle === "closed") throw new Error(`Agent is not live: ${agentId}`);
    if (!this.pluginSessions) throw new Error("Plugin tools are unavailable");
    await this.refreshPluginTools(agentId);
    const tool = this.getPluginTools(agentId).find(
      (entry) => entry.pluginId === pluginId && entry.name === toolName,
    );
    if (!tool) return { isError: true, text: `Plugin tool is not available: ${toolName}` };
    const record = await this.registry?.get(agentId);
    return this.pluginSessions.callTool(
      tool.pluginId,
      tool.pluginInstanceId,
      describeHookAgent({ ...agent, title: record?.title ?? agent.config.title }),
      tool.name,
      input,
      signal,
    );
  }

  /**
   * Amble's own tool names for the agent, including the ones its provider disables. The catalog also lists the
   * agent's plugin tools; the plugin session owner settles those names between plugins itself.
   */
  private async reservedAgentToolNames(agentId: string): Promise<ReadonlySet<string>> {
    if (!this.paseoToolCatalogFactory) return new Set();
    const pluginToolNames = new Set(this.getPluginTools(agentId).map((tool) => tool.name));
    const catalog = await this.paseoToolCatalogFactory({
      callerAgentId: agentId,
      paseoToolPolicy: {},
    });
    return new Set([...catalog.tools.keys()].filter((name) => !pluginToolNames.has(name)));
  }

  private detachPluginTools(agentId: string): void {
    this.pluginSessions?.closeSession(agentId);
  }

  getPaseoToolPolicy(agentId: string): ProviderPaseoToolsPolicy | undefined {
    return this.paseoToolPolicies.get(agentId);
  }

  isRemoteModelProvider(provider: AgentProvider): boolean {
    return this.providerDefinitions.get(provider)?.isRemoteModel === true;
  }

  supportsHarnessExperiments(provider: AgentProvider): boolean {
    return this.providerDefinitions.get(provider)?.supportsHarnessExperiments === true;
  }

  /** Live adapter/tool policy, shared by advertised readiness and native admission. */
  managerCoordinatorUnavailableReason(provider: AgentProvider): string | undefined {
    const capabilities = this.clients.get(provider)?.capabilities;
    if (
      !capabilities?.supportsManagerCoordinator ||
      !capabilities.supportsSessionPersistence ||
      !capabilities.supportsToolInvocations ||
      this.isRemoteModelProvider(provider)
    )
      return "This provider integration cannot restrict coordination to Manager tools. Update its Amble integration or choose another provider for the coordinator; it can still perform specialist work.";
    if (
      !this.paseoToolsEnabled ||
      !isPaseoToolPolicyEnabled(this.resolvePaseoToolPolicy(provider)) ||
      MANAGER_TOOL_NAMES.some((name) =>
        this.resolvePaseoToolPolicy(provider)?.disabledTools?.includes(name),
      ) ||
      (!(capabilities.supportsNativePaseoTools && this.paseoToolCatalogFactory) &&
        !(
          capabilities.supportsMcpServers &&
          (this.mcpBaseUrl || (this.mcpSocketPath && this.mcpAuthToken))
        ))
    )
      return "Enable Amble tools for this provider in Agent software on this computer, then retry Manager.";
    return undefined;
  }

  /**
   * Capability token the daemon's own MCP clients must present to the Agent MCP
   * endpoint when a daemon password is configured. Read by the per-client
   * session to authenticate its own MCP connection. Stays in the daemon — never
   * sent to remote clients.
   */
  getMcpAuthToken(): string | null {
    return this.mcpAuthToken;
  }

  setAppendSystemPrompt(prompt: string | null | undefined): void {
    this.appendSystemPrompt = prompt ?? "";
  }

  public getMetricsSnapshot(): AgentMetricsSnapshot {
    const byLifecycle: Record<string, number> = {};
    let withActiveForegroundTurn = 0;

    for (const agent of this.agents.values()) {
      byLifecycle[agent.lifecycle] = (byLifecycle[agent.lifecycle] ?? 0) + 1;

      if (agent.activeForegroundTurnId !== null) {
        withActiveForegroundTurn++;
      }
    }

    return {
      total: this.agents.size,
      subscriptionCount: this.subscribers.size,
      byLifecycle,
      withActiveForegroundTurn,
      timelineStats: {
        ...this.timelineStore.getMetricsSnapshot((id) => this.agents.has(id)),
        evictions: this.timelineEvictions,
        evictionSkips: { ...this.timelineEvictionSkips },
      },
    };
  }

  private touchUpdatedAt(agent: ManagedAgent): Date {
    const nowMs = Date.now();
    const previousMs = agent.updatedAt.getTime();
    const nextMs = nowMs > previousMs ? nowMs : previousMs + 1;
    const next = new Date(nextMs);
    agent.updatedAt = next;
    return next;
  }

  private nextStoredUpdatedAt(record: StoredAgentRecord): string {
    const previousMs = Date.parse(record.updatedAt);
    const nowMs = Date.now();
    const nextMs = nowMs > previousMs ? nowMs : previousMs + 1;
    return new Date(nextMs).toISOString();
  }

  hasPendingPermissions(agentId: string): boolean {
    return (this.agents.get(agentId)?.pendingPermissions.size ?? 0) > 0;
  }

  /**
   * The agent's session can take a prompt into a running turn. A session declares it by offering
   * steerActiveTurn. A provider can still refuse one steer; the prompt then replaces the turn.
   */
  canSteer(agentId: string): boolean {
    return Boolean(this.agents.get(agentId)?.session?.steerActiveTurn);
  }

  hasInFlightRun(agentId: string): boolean {
    const agent = this.agents.get(agentId);
    if (!agent) {
      return false;
    }

    return (
      agent.lifecycle === "running" ||
      Boolean(agent.activeForegroundTurnId) ||
      this.runs.hasRun(agentId)
    );
  }

  getTaskBudget(agentId: string) {
    const agent = this.requireAgent(agentId);
    return this.taskBudgets.snapshot(
      agentId,
      readTaskBudgetLimits(agent.labels[TASK_BUDGET_LABEL]),
      agent.provider,
    );
  }

  async setTaskBudget(
    agentId: string,
    limits: TaskBudgetLimits,
    assertCurrent: () => Promise<void>,
  ) {
    const parsed = TaskBudgetLimitsSchema.parse(limits);
    await this.runLifecycleMutation(agentId, async () => {
      await assertCurrent();
      const agent = this.requireAgent(agentId);
      if (parsed.reportedCostUsd !== null) throw new Error("task_budget_cost_unsupported");
      if (!this.registry || agent.internal) throw new Error("task_budget_persistence_unavailable");
      const previous = agent.labels[TASK_BUDGET_LABEL];
      const nextLabels = { ...agent.labels, [TASK_BUDGET_LABEL]: JSON.stringify(parsed) };
      try {
        await this.persistSnapshot({ ...agent, labels: nextLabels });
        await assertCurrent();
      } catch (error) {
        if (previous === undefined) delete agent.labels[TASK_BUDGET_LABEL];
        else agent.labels[TASK_BUDGET_LABEL] = previous;
        // Roll back the retained durable record too; rejected authority never arms enforcement.
        await this.persistSnapshot(agent);
        throw error;
      }
      agent.labels = nextLabels;
      this.taskBudgets.configure(agentId, parsed);
      this.emitState(agent, { persist: false });
    });
    return this.getTaskBudget(agentId);
  }

  /** Account usage an agent's provider observed while working (see `usage_observed`). */
  onUsageObserved(listener: UsageObservedListener): () => void {
    this.usageListeners.add(listener);
    return () => this.usageListeners.delete(listener);
  }

  private cancelTaskBudgetRun(agentId: string, runId: string) {
    return this.runForegroundMutation(agentId, async () => {
      if (this.runs.getRun(agentId)?.token !== runId || !this.agents.get(agentId)?.activeTurnId)
        return "not_running" as const;
      return (await this.cancelAgentRunNow(agentId)).status;
    });
  }

  /** Host composition can compare an observed canonical run; no cancellation authority is granted. */
  getCurrentForegroundRun(
    agentId: string,
  ): Readonly<{ clientMessageId: string; turnId: string | null }> | null {
    const agent = this.agents.get(agentId);
    const pending = this.runs.getPendingRun(agentId);
    const owner = pending ? this.foregroundRunOwners.get(pending) : undefined;
    if (!agent || !pending || !owner || agent.session !== owner.session) return null;
    return Object.freeze({
      clientMessageId: owner.clientMessageId,
      turnId: agent.activeForegroundTurnId,
    });
  }

  /** Inert snapshot for trusted runtime cleanup; never resumes or fabricates a run. */
  getSongRunIdentity(agentId: string): { runToken: string; turnId: string | null } | null {
    const run = this.runs.getRun(agentId);
    if (!run || run.settled) return null;
    return { runToken: run.token, turnId: this.runs.getTurnId(agentId) };
  }

  /** Host composition owns Song membership, durable pause and prompt preparation. */
  setSongTurnAdmission(admission: BotsTurnAdmission): void {
    this.songTurnAdmission = admission;
  }

  setRunEvidenceAdmission(admission: RunEvidenceAdmissionPort): void {
    this.runEvidenceAdmission = admission;
  }

  /** Host-only exact receipt lookup. The caller retains current project/grant authority. */
  readRunEvidenceAdmission(
    scope: RunEvidenceScope,
    binding: RunEvidenceAdmissionBinding,
  ): RunEvidenceSource | null {
    const agent = this.agents.get(scope.agentId);
    if (!agent?.session || agent.workspaceId !== scope.workspaceId || agent.internal) return null;
    const native = this.getSongRunIdentity(scope.agentId);
    if (
      native &&
      (native.runToken !== binding.nativeRunToken || native.turnId !== binding.nativeTurnId)
    )
      return null;
    const foreground = this.getCurrentForegroundRun(scope.agentId);
    if (foreground && foreground.clientMessageId !== binding.clientMessageId) return null;
    return (
      this.runEvidenceAdmission?.lookup?.({
        scope,
        ...binding,
        root: agent.config.cwd,
        provider: agent.provider,
        session: agent.session,
      }) ?? null
    );
  }

  /** Resolves only an accepted exact canonical turn, including first inspection after settlement. */
  readRunEvidenceAdmissionBinding(
    scope: RunEvidenceScope,
    turn: Omit<RunEvidenceAdmissionBinding, "nativeRunToken">,
  ): RunEvidenceAdmissionBinding | null {
    const agent = this.agents.get(scope.agentId);
    if (!agent?.session || agent.workspaceId !== scope.workspaceId || agent.internal) return null;
    const binding = this.runEvidenceAdmission?.readBinding?.({
      scope,
      ...turn,
      root: agent.config.cwd,
      provider: agent.provider,
      session: agent.session,
    });
    if (!binding) return null;
    const native = this.getSongRunIdentity(scope.agentId);
    if (
      native &&
      (native.runToken !== binding.nativeRunToken || native.turnId !== binding.nativeTurnId)
    )
      return null;
    const foreground = this.getCurrentForegroundRun(scope.agentId);
    if (foreground && foreground.clientMessageId !== binding.clientMessageId) return null;
    return binding;
  }

  /**
   * Notify before a running turn is stopped with no prompt replacing it: Stop and `cancel_agent`,
   * not a replacing prompt, a reload, or a rewind. Listeners run before the agent settles.
   */
  onStop(listener: (agentId: string) => void): () => void {
    this.stopListeners.add(listener);
    return () => this.stopListeners.delete(listener);
  }

  subscribe(callback: AgentSubscriber, options?: SubscribeOptions): () => void {
    const targetAgentId =
      options?.agentId == null ? null : validateAgentId(options.agentId, "subscribe");
    const record: SubscriptionRecord = {
      callback,
      agentId: targetAgentId,
      includeInternal: options?.includeInternal === true,
    };
    this.subscribers.add(record);

    if (options?.replayState !== false) {
      if (record.agentId) {
        const agent = this.agents.get(record.agentId);
        if (agent) {
          callback({
            type: "agent_state",
            agent: { ...agent },
          });
        }
      } else {
        // Global subscribers skip internal agents unless they opted in.
        for (const agent of this.agents.values()) {
          if (agent.internal && !record.includeInternal) {
            continue;
          }
          callback({
            type: "agent_state",
            agent: { ...agent },
          });
        }
      }
    }

    return () => {
      this.subscribers.delete(record);
    };
  }

  subscriptionCount(): number {
    return this.subscribers.size;
  }

  listAgents(options?: { includeInternal?: boolean }): ManagedAgent[] {
    return Array.from(this.agents.values())
      .filter((agent) => options?.includeInternal === true || !agent.internal)
      .map((agent) => Object.assign({}, agent));
  }

  /** Archived internal agents still readable by id; see getRetiredInternalAgent. */
  listRetiredInternalAgents(): RetiredInternalAgent[] {
    const now = Date.now();
    const retired: RetiredInternalAgent[] = [];
    for (const [agentId, entry] of this.retiredInternalAgents) {
      if (entry.expiresAt <= now) {
        this.retiredInternalAgents.delete(agentId);
        continue;
      }
      retired.push({ record: entry.record, lastMessage: entry.lastMessage });
    }
    return retired;
  }

  async listImportableSessions(
    options?: ImportablePersistedAgentQueryOptions,
  ): Promise<ManagedImportableSessionsResult> {
    const providerEntries = Array.from(this.clients.entries()).filter(
      ([provider, client]) =>
        client.capabilities.supportsSessionListing &&
        !!client.listImportableSessions &&
        this.isProviderImportable(provider, options?.providerFilter),
    );
    const providerResults = await Promise.all(
      providerEntries.map(async ([provider, client]) => {
        const cancellation = new AbortController();
        try {
          const sessions = await withTimeout(
            client.listImportableSessions!({
              signal: cancellation.signal,
              limit: options?.limit,
              query: options?.query,
              scanLimit: options?.scanLimit,
              scanAll: options?.scanAll,
              cwd: options?.cwd,
            }),
            IMPORTABLE_SESSION_LIST_TIMEOUT_MS,
            `Timed out listing importable sessions for provider '${provider}' after ${IMPORTABLE_SESSION_LIST_TIMEOUT_MS}ms`,
          );
          return {
            sessions: sessions
              .filter((session) => matchesImportableSessionQuery(session, options?.query))
              .map((session) => Object.assign(session, { provider })),
            error: null,
          };
        } catch (error) {
          cancellation.abort(error);
          this.logger.warn(
            { err: error, provider },
            "Failed to list importable sessions for provider",
          );
          return {
            sessions: [],
            error: {
              provider,
              message: error instanceof Error ? error.message : String(error),
            },
          };
        }
      }),
    );
    const sessions = providerResults.flatMap((result) => result.sessions);

    const limit = options?.limit ?? 20;
    return {
      sessions: sessions
        .sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime())
        .slice(0, limit),
      providerErrors: [
        ...providerResults.flatMap((result) => (result.error ? [result.error] : [])),
        ...(options?.scanAll && options.providerFilter
          ? [...options.providerFilter]
              .filter((provider) => !providerEntries.some(([id]) => id === provider))
              .map((provider) => ({
                provider,
                message:
                  "provider_history_unavailable: Saved history discovery is not supported for this app on this computer.",
              }))
          : []),
      ],
    };
  }

  private isProviderImportable(
    provider: AgentProvider,
    providerFilter: Set<string> | undefined,
  ): boolean {
    if (this.providerEnabled.get(provider) === false) {
      return false;
    }
    if (providerFilter && !providerFilter.has(provider)) {
      return false;
    }
    return true;
  }

  async listProviderAvailability(): Promise<ProviderAvailability[]> {
    return Promise.all(
      Array.from(this.clients.keys()).map((provider) => this.getProviderAvailability(provider)),
    );
  }

  async getProviderAvailability(provider: AgentProvider): Promise<ProviderAvailability> {
    const client = this.clients.get(provider);
    if (!client) {
      return {
        provider,
        available: false,
        error: `No client registered for provider '${provider}'`,
      };
    }

    try {
      const available = await client.isAvailable();
      return {
        provider,
        available,
        error: null,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn({ err: error, provider }, "Failed to check provider availability");
      return {
        provider,
        available: false,
        error: message,
      };
    }
  }

  async listAgentCommands(agentId: string): Promise<AgentSlashCommand[]> {
    const agent = this.requireSessionAgent(agentId);
    const commands = (await agent.session.listCommands?.()) ?? [];
    agent.nativeGoalCommands = commands.some(
      (command) => command.name.replace(/^\//u, "") === "goal",
    );
    this.trackBackgroundTask(this.managedGoals.suspendNative(agentId));
    return agent.internal || agent.config.remoteInference || !this.authorizeManagedGoal
      ? commands
      : withGoalCommand(commands);
  }

  async listDraftCommands(config: AgentSessionConfig): Promise<AgentSlashCommand[]> {
    this.cloudRuntimeAdmissionGuard?.();
    const normalizedConfig = await this.normalizeConfig(config, { resolveDefaultModel: false });
    const client = this.requireClient(normalizedConfig.provider);
    if (!normalizedConfig.model) {
      return [];
    }
    const available = await client.isAvailable();
    if (!available) {
      throw new Error(
        `Provider '${normalizedConfig.provider}' is not available. Please ensure the CLI is installed.`,
      );
    }

    if (client.listCommands) {
      const commands = await client.listCommands(normalizedConfig);
      return this.authorizeManagedGoal ? withGoalCommand(commands) : commands;
    }

    const session = await client.createSession(normalizedConfig);
    try {
      if (!session.listCommands) {
        throw new Error(
          `Provider '${normalizedConfig.provider}' does not support listing commands`,
        );
      }
      const commands = await session.listCommands();
      return this.authorizeManagedGoal ? withGoalCommand(commands) : commands;
    } finally {
      try {
        await session.close();
      } catch (error) {
        this.logger.warn(
          { err: error, provider: normalizedConfig.provider },
          "Failed to close draft command listing session",
        );
      }
    }
  }

  async listDraftControls(config: AgentSessionConfig): Promise<AgentDraftControls> {
    this.cloudRuntimeAdmissionGuard?.();
    const normalizedConfig = await this.normalizeConfig(config, { resolveDefaultModel: false });
    const client = this.requireClient(normalizedConfig.provider);
    const options = this.effectiveOptionsFor(
      normalizedConfig.provider,
      normalizedConfig.providerOptions,
    );
    if (!normalizedConfig.model && !client.listControls) {
      return { controls: [], options };
    }
    const available = await client.isAvailable();
    if (!available) {
      throw new Error(
        `Provider '${normalizedConfig.provider}' is not available. Please ensure the CLI is installed.`,
      );
    }

    if (client.listControls) {
      return await client.listControls(normalizedConfig);
    }

    const session = await client.createSession(normalizedConfig);
    try {
      // The options a session opens with, as create would report them, so the controls'
      // selection matches what the first turn runs with.
      return {
        controls: session.controls ?? [],
        options: this.openedEffectiveOptions({ session, launchedOptions: options }),
      };
    } finally {
      try {
        await session.close();
      } catch (error) {
        this.logger.warn(
          { err: error, provider: normalizedConfig.provider },
          "Failed to close draft feature listing session",
        );
      }
    }
  }

  usageSession(id: string) {
    const agent = this.agents.get(id);
    return agent?.session?.usageSession?.() ?? null;
  }

  getAgent(id: string): ManagedAgent | null {
    const agent = this.agents.get(id) ?? this.accountSwitchSnapshots.get(id);
    return agent ? { ...agent } : null;
  }

  async waitForAgentClose(agentId: string): Promise<void> {
    // Loading during reload must wait for the replacement, not resume another writer.
    await this.lifecycleMutationTails.get(agentId);
    await this.inFlightAgentCloses?.get(agentId)?.catch(() => undefined);
  }

  getTimeline(id: string): AgentTimelineItem[] {
    this.requireAgent(id);
    return this.timelineStore.getItems(id);
  }

  /** Quiesced snapshot of the canonical timeline; fails when a write may still be pending. */
  async readCommittedTimeline(
    id: string,
  ): Promise<{ epoch: string; sequence: number; rows: AgentTimelineRow[] }> {
    this.requireAgent(id);
    if (!this.durableTimelineStore) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    await this.drainSessionEvents(id);
    this.agentStreamCoalescer.flushFor(id);
    while (this.durableTimelineWrites.get(id)?.size)
      await Promise.all(this.durableTimelineWrites.get(id)!);
    if (this.durableTimelineWriteFailures.has(id)) throw new ManagerError("MANAGER_STORAGE_FAILED");
    const cursor = this.timelineStore.getCursor(id);
    const rows = await this.getTimelineRows(id);
    const durableEpoch = await this.durableTimelineStore.getCommittedEpoch?.(id);
    const current = this.timelineStore.getCursor(id);
    if (
      current.epoch !== cursor.epoch ||
      current.seq !== cursor.seq ||
      this.durableTimelineWrites.get(id)?.size
    )
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    if (durableEpoch && durableEpoch !== cursor.epoch)
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    return { epoch: cursor.epoch, sequence: cursor.seq, rows };
  }

  async getTimelineRows(id: string): Promise<AgentTimelineRow[]> {
    this.requireAgent(id);
    if (this.durableTimelineStore) {
      // Read your own writes: rows queued for this agent are committed before they are projected.
      while (this.durableTimelineWrites.get(id)?.size)
        await Promise.all(this.durableTimelineWrites.get(id)!);
      return projectTimelineRows({
        rows: await this.durableTimelineStore.getCommittedRows(id),
        mode: "projected",
      }).map((entry) => Object.assign({ seq: entry.seqEnd }, entry));
    }
    return this.timelineStore.getRows(id);
  }

  /** The timeline head of a loaded agent, or null when this agent is not loaded. Never loads. */
  getLoadedTimelineHead(id: string): { epoch: string; seq: number } | null {
    return this.getAgent(id) ? this.timelineStore.getHead(id) : null;
  }

  fetchTimeline(id: string, options?: AgentTimelineFetchOptions): AgentTimelineFetchResult {
    this.requireAgent(id);
    return this.timelineStore.fetch(id, options);
  }

  getToolConnectionLaunch(agentId: string, name: string) {
    const agent = this.agents.get(agentId);
    if (!agent || agent.internal) return undefined;
    const active = agent.session !== null && !this.historySessions.has(agent.session);
    const adapter =
      this.providerDefinitions.get(agent.provider)?.derivedFromProviderId ?? agent.provider;
    return {
      agentId,
      provider: agent.provider,
      active,
      supportsMcpServers: agent.capabilities.supportsMcpServers,
      nativeMcpSupported: adapter === "codex" || adapter === "claude",
      ...(active && agent.session
        ? readToolConnectionLaunch(agent.session, name, this.nativeMcpLineage(agent.provider))
        : { known: false }),
    };
  }

  getNativeMcpConnection(agentId: string, name: string) {
    this.cloudRuntimeAdmissionGuard?.();
    const agent = this.agents.get(agentId);
    const session = agent?.session;
    const adapter =
      agent &&
      (this.providerDefinitions.get(agent.provider)?.derivedFromProviderId ?? agent.provider);
    if (
      !agent ||
      !session ||
      agent.internal ||
      this.historySessions.has(session) ||
      !agent.capabilities.supportsMcpServers ||
      (adapter !== "codex" && adapter !== "claude")
    )
      return null;
    const native = session.nativeMcpSession?.();
    if (!native) return null;
    const provider = agent.provider;
    const client = this.clients.get(provider);
    const identity = JSON.stringify({
      config: agent.config,
      persistence: session.describePersistence(),
    });
    const current = () => {
      try {
        this.cloudRuntimeAdmissionGuard?.();
        return (
          this.agents.get(agentId) === agent &&
          agent.session === session &&
          agent.provider === provider &&
          this.clients.get(provider) === client &&
          !this.historySessions.has(session) &&
          native.current() &&
          session.nativeMcpSession?.()?.runtime === native.runtime &&
          JSON.stringify({ config: agent.config, persistence: session.describePersistence() }) ===
            identity
        );
      } catch {
        return false;
      }
    };
    const read = (check: () => void, signal: AbortSignal) => native.read(name, check, signal);
    const reconnect = native.reconnect;
    return {
      provider,
      current,
      read,
      ...(reconnect
        ? { reconnect: (check: () => void, signal: AbortSignal) => reconnect(name, check, signal) }
        : {}),
    };
  }

  private nativeMcpLineage(provider: AgentProvider, client?: AgentClient) {
    // Registry derivation selects the actual native adapter; account IDs stay opaque.
    if (client && this.clients.get(provider) !== client) return undefined;
    const adapter = this.providerDefinitions.get(provider)?.derivedFromProviderId ?? provider;
    return adapter === "codex" ? { provider, nativeMcpAdapter: "codex" as const } : undefined;
  }

  /** Runtime demand only. Reading history and changing sidebar metadata do not reset this clock. */
  noteAgentActivity(agentId: string): void {
    if (this.agents.has(agentId)) this.idleRuntimeActivity.touch(agentId);
  }

  /** Bounded, serialized host maintenance. */
  releaseIdleAgentRuntimes(): Promise<number> {
    if (this.idleRuntimeSweep) return this.idleRuntimeSweep;
    const sweep = this.sweepIdleAgentRuntimes();
    this.idleRuntimeSweep = sweep;
    void sweep
      .finally(() => {
        if (this.idleRuntimeSweep === sweep) this.idleRuntimeSweep = null;
      })
      .catch(() => undefined);
    return sweep;
  }

  private async sweepIdleAgentRuntimes(): Promise<number> {
    if (!this.acceptingAgentRegistrations) return 0;
    const ids = [...this.agents.keys()];
    if (!ids.length) return 0;
    let released = 0;
    const count = Math.min(ids.length, 20);
    for (let offset = 0; offset < count; offset++) {
      const id = ids[(this.idleRuntimeCursor + offset) % ids.length];
      const original = this.agents.get(id);
      if (!original) continue;
      const minimumIdleMs = this.chatUnloadGrace(original, "automatic");
      if (minimumIdleMs === undefined) continue;
      const revision = this.idleRuntimeActivity.due(id, minimumIdleMs);
      if (revision === undefined) continue;
      try {
        const current = () => {
          const grace = this.chatUnloadGrace(original, "automatic");
          return (
            grace !== undefined &&
            this.idleRuntimeActivity.due(id, Math.max(minimumIdleMs, grace)) === revision
          );
        };
        if (await this.releaseFinishedAgentRuntime(original, current)) released++;
      } catch (err) {
        this.logger.warn({ err, agentId: id }, "agent.manager.idle_release.failed");
      }
    }
    this.idleRuntimeCursor = (this.idleRuntimeCursor + count) % ids.length;
    return released;
  }

  private chatUnloadGrace(
    agent: LiveManagedAgent,
    reason: "automatic" | "tool" | "user",
  ): number | undefined {
    // The person chose to free this idle chat, so visibility and the wait do not apply.
    // Lifecycle, work, schedule and provider-safety checks still gate the release.
    if (reason === "user") return EXPLICIT_UNLOAD_GRACE_MS;
    const settings = this.idleRuntimeSettings();
    return automaticChatUnloadGraceMs(
      agent,
      reason === "tool" ? { ...settings, autoUnloadHiddenChats: true } : settings,
      this.idleRuntimeMemoryPressure.minimumIdleMs() === MEMORY_PRESSURE_IDLE_MS,
    );
  }

  /** Explicit unload keeps visibility, grace and work safety even with automation off. */
  async unloadAgent(
    agentId: string,
    assertAuthorized: UnloadAgentAdmission = () => {},
    reason: "tool" | "user" = "tool",
  ): Promise<boolean> {
    assertAuthorized();
    const agent = this.agents.get(agentId);
    if (!agent) return false;
    const grace = this.chatUnloadGrace(agent, reason);
    if (grace === undefined) return false;
    const revision = this.idleRuntimeActivity.due(agentId, grace);
    if (revision === undefined) return false;
    return this.releaseFinishedAgentRuntime(
      agent,
      () => {
        assertAuthorized();
        const currentGrace = this.chatUnloadGrace(agent, reason);
        return (
          currentGrace !== undefined &&
          this.idleRuntimeActivity.due(agentId, Math.max(grace, currentGrace)) === revision
        );
      },
      assertAuthorized.assertPlacementCurrent,
    );
  }

  private async releaseFinishedAgentRuntime(
    original: LiveManagedAgent,
    admit: () => boolean,
    assertPlacementCurrent?: () => Promise<void>,
  ): Promise<boolean> {
    const id = original.id;
    let unloaded = false;
    const current = () =>
      this.agents.get(id) === original && admit() && this.canReleaseIdleRuntime(original);
    if (!current()) return false;
    // Block prompt admission before entering the close lane; a skipped close releases the barrier.
    this.collectingRuntimes.add(id);
    let release!: Promise<void>;
    release = this.runLifecycleMutation(id, async () => {
      if (!current()) return;
      this.refreshSessionPersistence(original);
      if (!original.persistence) return;
      await this.persistSnapshot(original);
      if (this.durableTimelineStore) {
        // Projection rows are not canonical source rows. Drain their owning writes.
        while (this.durableTimelineWrites.get(id)?.size)
          await Promise.all(this.durableTimelineWrites.get(id)!);
        // A merge conflict keeps canonical rows valid; only a real storage failure may
        // keep an otherwise finished runtime alive.
        if (this.durableTimeline.hasDurableTimelineStorageFailure(id))
          throw new ManagerError("MANAGER_STORAGE_FAILED");
      }
      if (!current()) return;
      let scheduleCurrent = () => false;
      try {
        await this.closeAgentRuntime(id, () => current() && scheduleCurrent(), {
          inspectClose: async () => {
            if (!current()) return false;
            scheduleCurrent = await this.idleRuntimeScheduleGuard(id);
            if (!scheduleCurrent() || !current()) return false;
            const safety = await original.session.getIdleRuntimeReleaseSafety?.();
            if (safety === "busy") this.noteAgentActivity(id);
            await assertPlacementCurrent?.();
            return finishedChatCanUnload({
              status: original.lifecycle,
              ownedWork: this.hasOwnedAgentWork(original),
              externalWork: this.idleRuntimeHasExternalWork(original) || !scheduleCurrent(),
              providerSafety: safety,
            });
          },
        });
        if (!this.agents.has(id)) await this.evictClosedAgentTimeline(id);
      } finally {
        if (this.agents.get(id) !== original) {
          unloaded = true;
          this.logger.info({ agentId: id }, "agent.manager.idle_release.complete");
        }
      }
    });
    this.idleRuntimeCloses.set(id, release);
    try {
      await release;
      return unloaded;
    } catch (err) {
      if (!unloaded) throw err;
      this.logger.warn({ err, agentId: id }, "agent.manager.idle_release.closed_write_failed");
      return true;
    } finally {
      if (this.idleRuntimeCloses.get(id) === release) this.idleRuntimeCloses.delete(id);
      this.collectingRuntimes.delete(id);
    }
  }

  private canReleaseIdleRuntime(agent: LiveManagedAgent): boolean {
    if (
      !this.acceptingAgentRegistrations ||
      !this.registry ||
      agent.lifecycle !== "idle" ||
      this.idleRuntimeHasExternalWork(agent) ||
      agent.internal ||
      !agent.persistence ||
      !agent.session.getIdleRuntimeReleaseSafety ||
      this.inFlightAgentCloses.has(agent.id)
    ) {
      return false;
    }
    const busy = (candidate: LiveManagedAgent) => this.hasOwnedAgentWork(candidate);
    if (busy(agent)) {
      this.noteAgentActivity(agent.id);
      return false;
    }
    // Managed descendants can own independent runtimes and completion notifications.
    const descendants = new Set([agent.id]);
    for (let previous = -1; previous !== descendants.size; ) {
      previous = descendants.size;
      for (const child of this.agents.values()) {
        const parent = getParentAgentIdFromLabels(child.labels);
        if (parent && descendants.has(parent)) descendants.add(child.id);
      }
    }
    for (const id of descendants) {
      const child = this.agents.get(id);
      if (child && busy(child)) {
        this.noteAgentActivity(agent.id);
        return false;
      }
    }
    return true;
  }

  listProviderSubagents(parentAgentId: string): ProviderSubagentDescriptor[] {
    this.requirePublicAgent(parentAgentId);
    return this.providerSubagents.list(parentAgentId);
  }

  listAgentBackgroundWork(agentId: string): AgentBackgroundWorkItem[] {
    const agent = this.agents.get(agentId);
    if (agent?.internal || (!agent && !this.backgroundWork.summary(agentId))) {
      throw new Error(`Unknown agent '${agentId}'`);
    }
    return this.backgroundWork.list(agentId);
  }

  setDaemonBackgroundWork(input: DaemonBackgroundWorkInput): void {
    this.publishBackgroundWork(input.agentId, this.backgroundWork.setDaemonBackgroundWork(input));
  }

  removeDaemonBackgroundWork(key: DaemonBackgroundWorkKey): void {
    this.publishBackgroundWork(key.agentId, this.backgroundWork.removeDaemonBackgroundWork(key));
  }

  async stopAgentBackgroundWork({
    agentId,
    itemId,
    stopToken,
    canManageAutomation,
  }: StopAgentBackgroundWorkOptions): Promise<void> {
    if (isDaemonBackgroundWorkItem({ id: itemId })) {
      if (this.agents.get(agentId)?.internal) throw new Error(`Unknown agent '${agentId}'`);
      if (!canManageAutomation)
        throw new Error("Managing automation is required to stop daemon background work");
      await this.backgroundWork.stopDaemon(agentId, itemId, stopToken);
      return;
    }
    this.requirePublicAgent(agentId);
    // Inventory events share the session queue; drain events already received before
    // authorizing the token, including a reconnect's ownership revocation.
    await this.sessionEventTails.get(agentId)?.catch(() => undefined);
    const { session } = this.requirePublicAgent(agentId);
    if (!session?.stopBackgroundWork) throw new Error("Background work cannot be stopped");
    const providerItemId = this.backgroundWork.authorizeProviderStop(agentId, itemId, stopToken);
    await session.stopBackgroundWork(providerItemId);
  }

  getAgentBackgroundWorkSummary(agentId: string) {
    return this.backgroundWork.summary(agentId);
  }

  /** The live session started work that will start another turn by itself. */
  hasPendingWakeup(agentId: string): boolean {
    return this.agents.get(agentId)?.session.hasPendingWakeup?.() ?? false;
  }

  private publishBackgroundWork(agentId: string, items: AgentBackgroundWorkItem[] | null): void {
    if (items) this.dispatch({ type: "background_work", agentId, items });
  }

  private clearProviderBackgroundWork(agentId: string): void {
    this.publishBackgroundWork(agentId, this.backgroundWork.clear(agentId));
  }

  listProviderSubagentActivity(): ProviderSubagentDescriptor[] {
    const publicParentIds = new Set(
      Array.from(this.agents.values())
        .filter((agent) => !agent.internal)
        .map((agent) => agent.id),
    );
    return this.providerSubagents
      .listAll()
      .filter((subagent) => publicParentIds.has(subagent.parentAgentId));
  }

  getProviderSubagent(
    parentAgentId: string,
    subagentId: string,
  ): ProviderSubagentDescriptor | null {
    this.requirePublicAgent(parentAgentId);
    return this.providerSubagents.get(parentAgentId, subagentId);
  }

  fetchProviderSubagentTimeline(
    parentAgentId: string,
    subagentId: string,
    options?: AgentTimelineFetchOptions,
  ): AgentTimelineFetchResult {
    this.requirePublicAgent(parentAgentId);
    return this.providerSubagents.fetchTimeline(parentAgentId, subagentId, options);
  }

  async createAgent(
    config: AgentSessionConfig,
    agentId: string | undefined,
    options: CreateAgentOptions,
  ): Promise<ManagedAgent> {
    const resolvedAgentId = validateAgentId(agentId ?? this.idFactory(), "createAgent");
    return this.trackAgentRegistrationOperation(
      this.runLifecycleMutation(resolvedAgentId, () =>
        this.createAgentInternal(config, resolvedAgentId, options),
      ),
    );
  }

  /**
   * Opens a stored agent whose provider left no session to resume: its first session, created
   * from the record as it is when the lane reaches it. A write queued ahead (`setMetadata`,
   * `setLabels`) is in that record; one queued behind applies to the live agent.
   */
  createAgentFromRecord(
    agentId: string,
    admission?: Pick<CreateAgentOptions, "initializationAdmission">,
  ): Promise<ManagedAgent> {
    const resolvedAgentId = validateAgentId(agentId, "createAgentFromRecord");
    return this.trackAgentRegistrationOperation(
      this.runLifecycleMutation(resolvedAgentId, async () => {
        const record = await this.requireRegistry().get(resolvedAgentId);
        if (!record) throw new AgentNotFoundError(resolvedAgentId);
        const config = buildSessionConfig(record, {
          validProviders: this.getRegisteredProviderIds(),
        });
        if (!config) {
          throw new Error(
            `Agent ${resolvedAgentId} references unavailable provider '${record.provider}'`,
          );
        }
        return this.createAgentInternal(config, resolvedAgentId, {
          labels: record.labels,
          metadata: record.metadata,
          workspaceId: record.workspaceId,
          owner: record.owner,
          background: record.background,
          env: record.launchEnv,
          initializationAdmission: admission?.initializationAdmission,
        });
      }),
    );
  }

  private createAgentInternal(
    config: AgentSessionConfig,
    resolvedAgentId: string,
    options: CreateAgentOptions,
  ): Promise<ManagedAgent> {
    return this.launchAgent(resolvedAgentId, () =>
      this.createAgentSession(config, resolvedAgentId, options),
    );
  }

  private async createAgentSession(
    config: AgentSessionConfig,
    resolvedAgentId: string,
    options: CreateAgentOptions,
  ): Promise<ManagedAgent> {
    this.cloudRuntimeAdmissionGuard?.();
    this.assertAcceptingAgentRegistrations();
    options = this.accountSwitch.withHostRoutingLabels(options);
    config = this.withConvertedOptions(config);
    if (this.pluginLifecycle && !config.internal) {
      const sent = exposeFeatureValuesToHook(config);
      const request = await this.pluginLifecycle.before("agent.create.before", {
        config: sent,
        env: options.env,
        metadata: options.metadata ?? {},
        workspaceId: options.workspaceId ?? null,
      });
      // Public plugin config validation omits remoteInference and managerCoordinator below: host-owned.
      // COMPAT(featureValues): added in v0.15.0, remove after 2027-05-01. A plugin written
      // against the previous SDK edits `config.featureValues`.
      config = {
        ...foldHookFeatureValues({
          returned: request.config,
          sent,
          convert: (values) => this.convertLegacyOptions(request.config.provider, values),
        }),
        internal: config.internal,
        remoteInference: config.remoteInference,
        managerCoordinator: config.managerCoordinator,
      };
      options = { ...options, env: request.env, metadata: request.metadata ?? options.metadata };
    }
    // This entry receives a current explicit creation request, not handle metadata.
    declareExternalMcpServers(config.mcpServers);
    await this.assertMcpCollisionBeforeReplace(config, resolvedAgentId);
    await this.deleteAgentState(resolvedAgentId);
    const { storedConfig, launchConfig, paseoToolPolicy } = await this.prepareSessionConfig(
      config,
      resolvedAgentId,
      { env: options?.env },
    );
    this.requireEnabledProvider(storedConfig.provider);
    const client = await this.requireAvailableClient({
      provider: storedConfig.provider,
    });
    this.paseoToolPolicies.set(resolvedAgentId, paseoToolPolicy);
    const launchContext = await this.buildLaunchContext(
      resolvedAgentId,
      client,
      storedConfig.cwd,
      paseoToolPolicy,
      options?.env,
      {
        reason: "create",
        purpose: "interactive",
        workspaceId: options.workspaceId ?? null,
        owner: options.owner,
        title: options.initialTitle ?? storedConfig.title ?? null,
        background: options.background,
        labels: options.labels ?? {},
        metadata: options.metadata ?? {},
      },
    );
    const providerLaunchConfig = this.resolveProviderLaunchConfig(launchConfig, launchContext);
    const createOptions = this.buildCreateSessionOptions(options);
    const launchedOptions = this.launchOptionsFor({ client, own: storedConfig.providerOptions });
    await this.admitInitialization(options.initializationAdmission, {
      agentId: resolvedAgentId,
      config: storedConfig,
      launchConfig: providerLaunchConfig,
      workspaceId: options.workspaceId,
      owner: options.owner,
      labels: options.labels,
    });
    const session = await client.createSession(providerLaunchConfig, launchContext, createOptions);
    await this.requireExternalMcpSupport(session, providerLaunchConfig, launchContext);
    const agent = await this.registerSession(session, storedConfig, resolvedAgentId, {
      launchedOptions,
      labels: options.labels,
      metadata: options.metadata,
      initialTitle: options.initialTitle,
      workspaceId: options.workspaceId,
      owner: options.owner,
      background: options.background,
      launchEnv: options.env ? { ...options.env } : undefined,
      crossHostLocalWorker: options.crossHostLocalWorker,
      historyPrimed: true,
    });
    this.accountSwitch.enrollRoutedChat(resolvedAgentId, options.routing);
    if (!agent.internal) {
      this.pluginLifecycle?.emit("agent.create.after", {
        agent: describeHookAgent({ ...agent, title: agent.config.title }),
      });
    }
    return agent;
  }

  /** Host admission for a concrete native initialization, immediately before the session opens. */
  private async admitInitialization(
    admission: AgentInitializationAdmission | undefined,
    initialization: AgentInitializationContext,
  ): Promise<void> {
    if (admission) await admission.recheck?.(initialization);
    this.assertAcceptingAgentRegistrations();
    admission?.assertCurrent(initialization);
  }

  private buildCreateSessionOptions(options?: {
    persistSession?: boolean;
  }): AgentCreateSessionOptions | undefined {
    return options?.persistSession === undefined
      ? undefined
      : { persistSession: options.persistSession };
  }

  // Reconstruct an agent from provider persistence. Callers should explicitly
  // hydrate timeline history after resume.
  resumeAgentFromPersistence(
    handle: AgentPersistenceHandle,
    overrides?: Partial<AgentSessionConfig>,
    agentId?: string,
    options?: {
      createdAt?: Date;
      updatedAt?: Date;
      lastUserMessageAt?: Date | null;
      labels?: Record<string, string>;
      metadata?: AgentMetadata;
      workspaceId?: string;
      owner?: AgentOwner;
      background?: boolean;
      attention?: AttentionState;
      crossHostLocalWorker?: boolean;
      restartRecovery?: RestartRecovery;
      managerContext?: AgentManagerContext;
      initializationAdmission?: AgentInitializationAdmission;
    },
    resumeOptions?: AgentResumeSessionOptions,
  ): Promise<ManagedAgent> {
    const resolvedAgentId = validateAgentId(
      agentId ?? this.idFactory(),
      "resumeAgentFromPersistence",
    );
    // Stored automatic loads use their existing sanitizer before this boundary;
    // only the explicit overrides, never the opaque handle, declare user choices.
    declareExternalMcpServers(overrides?.mcpServers);
    return this.trackAgentRegistrationOperation(
      this.runLifecycleMutation(resolvedAgentId, () =>
        this.resumeAgentFromPersistenceInternal(
          handle,
          overrides,
          resolvedAgentId,
          options,
          resumeOptions,
        ),
      ),
    );
  }

  private resumeAgentFromPersistenceInternal(
    handle: AgentPersistenceHandle,
    overrides: Partial<AgentSessionConfig> | undefined,
    agentId: string,
    options?: ResumeAgentOptions,
    resumeOptions?: AgentResumeSessionOptions,
  ): Promise<ManagedAgent> {
    return this.launchAgent(agentId, () =>
      this.resumeAgentSession(handle, overrides, agentId, options, resumeOptions),
    );
  }

  private async resumeAgentSession(
    handle: AgentPersistenceHandle,
    overrides?: Partial<AgentSessionConfig>,
    agentId?: string,
    options?: {
      createdAt?: Date;
      updatedAt?: Date;
      lastUserMessageAt?: Date | null;
      labels?: Record<string, string>;
      metadata?: AgentMetadata;
      workspaceId?: string;
      owner?: AgentOwner;
      background?: boolean;
      attention?: AttentionState;
      crossHostLocalWorker?: boolean;
      restartRecovery?: RestartRecovery;
      managerContext?: AgentManagerContext;
      initializationAdmission?: AgentInitializationAdmission;
    },
    resumeOptions?: AgentResumeSessionOptions,
  ): Promise<ManagedAgent> {
    this.cloudRuntimeAdmissionGuard?.();
    this.assertAcceptingAgentRegistrations();
    const resolvedAgentId = validateAgentId(
      agentId ?? this.idFactory(),
      "resumeAgentFromPersistence",
    );
    const metadata = (handle.metadata ?? {}) as Partial<AgentSessionConfig>;
    const mergedConfig = {
      ...metadata,
      ...overrides,
      provider: handle.provider,
    } as AgentSessionConfig;
    // Decide residency from durable state inside the lifecycle lane. A loader may
    // have read the record before a queued archive or restore completed. Residency is
    // settled before the config is prepared, because a history load reads an archived
    // agent whose working directory may be gone.
    const record = this.registry ? await this.registry.get(resolvedAgentId) : null;
    restoreAccountForkContext(mergedConfig, record);
    restoreHostRoleFlags(mergedConfig, record);
    assertManagerResumeContext(record, handle);
    const { initializationAdmission, ...registerOptions } = options ?? {};
    const purpose = await resolveResumePurpose(record, resumeOptions?.purpose, mergedConfig.cwd);
    const currentResumeOptions = { purpose } satisfies AgentResumeSessionOptions;

    const launchEnv = record?.launchEnv;
    const workspaceId = resolveResumeWorkspaceId({ options, record });
    const { storedConfig, launchConfig, paseoToolPolicy } = await this.prepareSessionConfig(
      mergedConfig,
      resolvedAgentId,
      { purpose, env: launchEnv },
    );
    // Resolve persistence before provider activation and before its first snapshot.
    // The original handle may still contain unknown superseded MCP objects.
    const persistence = withReviewedResumeMcp(handle, storedConfig);
    const client = this.requireClient(handle.provider);
    const available = await client.isAvailable();
    if (!available) {
      throw new Error(
        `Provider '${handle.provider}' is not available. Please ensure the CLI is installed.`,
      );
    }
    this.paseoToolPolicies.set(resolvedAgentId, paseoToolPolicy);
    const launchContext = await this.buildLaunchContext(
      resolvedAgentId,
      client,
      storedConfig.cwd,
      paseoToolPolicy,
      launchEnv,
      {
        reason: "resume",
        purpose,
        workspaceId,
        owner: registerOptions.owner,
        title: record?.title ?? mergedConfig.title ?? null,
        background: options?.background,
        ...agentEntityData(record ?? options),
      },
    );
    const providerLaunchConfig = this.resolveProviderLaunchConfig(launchConfig, launchContext);
    const launchedOptions = this.launchOptionsFor({ client, own: storedConfig.providerOptions });
    await this.admitInitialization(initializationAdmission, {
      agentId: resolvedAgentId,
      config: storedConfig,
      launchConfig: providerLaunchConfig,
      workspaceId,
      owner: options?.owner,
      labels: record?.labels ?? options?.labels,
    });
    const session = await client.resumeSession(
      persistence,
      providerLaunchConfig,
      launchContext,
      currentResumeOptions,
    );
    if (purpose === "history") this.historySessions.add(session);
    await this.requireExternalMcpSupport(session, providerLaunchConfig, launchContext);
    try {
      return await this.registerSession(session, storedConfig, resolvedAgentId, {
        launchedOptions,
        ...registerOptions,
        crossHostLocalWorker: registerOptions.crossHostLocalWorker ?? record?.crossHostLocalWorker,
        restartRecovery:
          registerOptions.restartRecovery ?? (record ? storedRestartRecovery(record) : undefined),
        managerContext: registerOptions.managerContext ?? record?.managerContext,
        runtimePurpose: purpose,
        // The caller read its metadata before this turn in the lane; a setMetadata queued ahead of
        // it has saved a newer record, the one the open hooks saw.
        ...(record
          ? {
              metadata: record.metadata,
              attention: extractAttention(record),
              // Shown until the reopened session reports its own.
              sessionMetrics: record.sessionMetrics,
            }
          : {}),
        workspaceId,
        launchEnv,
        persistence:
          purpose === "interactive" && session.persistenceUpdatedOnResume
            ? (session.describePersistence() ?? persistence)
            : persistence,
        restoring: true,
      });
    } catch (error) {
      // Registration already owns failures before adoption. If the first save
      // failed after activation, close only this exact resumed session through
      // the existing close owner, inside the lifecycle lane we already hold.
      if (this.agents.get(resolvedAgentId)?.session === session) {
        try {
          this.accountSwitch.retireAccountContinuation(resolvedAgentId);
          await this.closeAgentRuntime(resolvedAgentId);
        } catch (cleanupError) {
          this.logger.warn(
            { err: cleanupError, agentId: resolvedAgentId },
            "Failed to close resumed session after registration failed",
          );
        }
      }
      throw error;
    }
  }

  importProviderSession(input: {
    provider: AgentProvider;
    providerHandleId: string;
    cwd: string;
    workspaceId: string;
    labels?: Record<string, string>;
  }): Promise<ManagedAgent> {
    const resolvedAgentId = validateAgentId(this.idFactory(), "importProviderSession");
    return this.trackAgentRegistrationOperation(
      this.launchAgent(resolvedAgentId, () => this.importAgentSession(input, resolvedAgentId)),
    );
  }

  private async importAgentSession(
    input: {
      provider: AgentProvider;
      providerHandleId: string;
      cwd: string;
      workspaceId: string;
      labels?: Record<string, string>;
    },
    resolvedAgentId: string,
  ): Promise<ManagedAgent> {
    this.assertAcceptingAgentRegistrations();
    this.requireEnabledProvider(input.provider);

    const client = await this.requireAvailableClient({ provider: input.provider });
    if (!client.importSession) {
      throw new Error(`Provider '${input.provider}' does not support importing sessions`);
    }

    const { storedConfig, launchConfig, paseoToolPolicy } = await this.prepareSessionConfig(
      {
        provider: input.provider,
        cwd: input.cwd,
      },
      resolvedAgentId,
      { resolveDefaultModel: false },
    );
    this.paseoToolPolicies.set(resolvedAgentId, paseoToolPolicy);
    const launchContext = await this.buildLaunchContext(
      resolvedAgentId,
      client,
      storedConfig.cwd,
      paseoToolPolicy,
      undefined,
      {
        reason: "import",
        purpose: "interactive",
        workspaceId: input.workspaceId,
        labels: input.labels ?? {},
      },
    );
    const providerLaunchConfig = this.resolveProviderLaunchConfig(launchConfig, launchContext);
    const launchedOptions = this.launchOptionsFor({ client, own: storedConfig.providerOptions });
    const imported = await client.importSession(
      {
        providerHandleId: input.providerHandleId,
        cwd: input.cwd,
      },
      { config: providerLaunchConfig, storedConfig, launchContext },
    );
    await this.requireExternalMcpSupport(imported.session, providerLaunchConfig, launchContext);
    let handedToRegistration = false;
    try {
      const runtimeInfo = await imported.session.getRuntimeInfo();
      const importedConfig = await this.normalizeConfig(
        stripInternalPaseoMcpServer({
          ...imported.config,
          model: runtimeInfo.model ?? imported.config.model,
        }),
        { resolveDefaultModel: false },
      );
      const timelineRows = buildImportedTimelineRows(imported.timeline);
      const initialTitle = resolveImportedAgentTitle(importedConfig, timelineRows);

      handedToRegistration = true;
      const agent = await this.registerSession(imported.session, importedConfig, resolvedAgentId, {
        launchedOptions,
        labels: input.labels,
        workspaceId: input.workspaceId,
        timelineRows,
        timelineNextSeq: timelineRows.length + 1,
        sessionMetrics: imported.sessionMetrics,
        persistence: imported.persistence,
        historyPrimed: true,
        initialTitle,
        publishWhenReady: true,
      });
      for (const event of imported.providerSubagentEvents ?? []) {
        const update = this.providerSubagents.apply(agent.id, event.provider, event.event);
        this.dispatch({ type: "provider_subagent", event: update });
      }
      return agent;
    } finally {
      if (!handedToRegistration) {
        await this.closeUnregisteredSession(imported.session);
      }
    }
  }

  // Hot-reload an active agent session with config overrides. By default the
  // in-memory timeline is preserved (used for voice-mode toggles and similar
  // config swaps). When `rehydrateFromDisk` is set, the timeline is wiped so a
  // new epoch is minted and provider history is re-streamed — this is what the
  // user-facing "Reload agent" action wants when the on-disk session was
  // mutated outside Amble.
  reloadAgentSession(
    agentId: string,
    overrides?: Partial<AgentSessionConfig>,
    options?: AgentReloadOptions,
  ): Promise<ManagedAgent> {
    if (!options?.directKeyAdmission) this.accountSwitch.retireAccountContinuation(agentId);
    return this.trackAgentRegistrationOperation(
      this.runLifecycleMutation(agentId, () =>
        this.reloadAgentSessionInternal(agentId, overrides, options),
      ),
    );
  }

  private reloadAgentSessionInternal(
    agentId: string,
    overrides?: Partial<AgentSessionConfig>,
    options?: AgentReloadOptions,
  ): Promise<ManagedAgent> {
    return this.launchAgent(agentId, () => this.reopenAgentSession(agentId, overrides, options));
  }

  /**
   * Runs one provider launch: create, resume, import, or reopen. Its plugin open takes over the session once
   * `registerSession` admits the agent. A launch that fails before then discards that open, so a session still
   * running keeps its plugin tools.
   */
  private async launchAgent<T>(agentId: string, launch: () => Promise<T>): Promise<T> {
    try {
      return await launch();
    } catch (error) {
      this.pluginSessions?.sessionLaunchFailed(agentId);
      throw error;
    }
  }

  private async reopenAgentSession(
    agentId: string,
    overrides?: Partial<AgentSessionConfig>,
    options?: AgentReloadOptions,
  ): Promise<ManagedAgent> {
    this.assertAcceptingAgentRegistrations();
    this.accountSwitch.assertReloadAdmission(options);
    let existing = this.requireSessionAgent(agentId);
    // Only this exact Goal survives fresh-context replacement. All other callers,
    // including idle unloading and descendant checks, still count active Goals as work.
    const retainedGoal = options?.freshContext ? existing.managedGoal : undefined;
    const assertFreshIdle = () => {
      if (!options?.freshContext) return;
      options.freshContext();
      if (
        this.agents.get(agentId) !== existing ||
        existing.lifecycle !== "idle" ||
        existing.managedGoal !== retainedGoal ||
        this.hasOwnedAgentWork(existing, retainedGoal)
      )
        throw new Error("CONTEXT_HANDOFF_CANCELED");
      // Managed descendants own independent runtimes; none may be working.
      const descendants = new Set([agentId]);
      for (let previous = -1; previous !== descendants.size; ) {
        previous = descendants.size;
        for (const child of this.agents.values()) {
          const parent = getParentAgentIdFromLabels(child.labels);
          if (!parent || !descendants.has(parent) || descendants.has(child.id)) continue;
          if (this.hasOwnedAgentWork(child)) throw new Error("CONTEXT_HANDOFF_CANCELED");
          descendants.add(child.id);
        }
      }
    };
    assertFreshIdle();
    this.accountSwitch.assertSwitchingIdle(existing, options);
    if (this.hasInFlightRun(agentId)) {
      await this.cancelAgentRunBefore(agentId, "reload");
      existing = this.requireSessionAgent(agentId);
    }
    const rehydrateFromDisk = options?.rehydrateFromDisk ?? false;
    const preservedHistoryPrimed = existing.historyPrimed;
    const preservedLastUsage = existing.lastUsage;
    const preservedSessionMetrics = existing.sessionMetrics;
    const preservedLastError = existing.lastError;
    const preservedAttention = existing.attention;
    const handle = existing.persistence;
    const provider = this.accountSwitch.reloadTargetProvider(existing, options);
    options = this.accountSwitch.accountForkReloadOptions(existing, provider, options);
    const client = this.requireClient(provider);
    const refreshConfig = this.accountSwitch.refreshConfigForReload(
      existing,
      provider,
      overrides,
      options,
    );
    const { storedConfig, launchConfig, paseoToolPolicy } = await this.prepareSessionConfig(
      refreshConfig,
      agentId,
      { env: existing.launchEnv },
    );
    const hadPreviousPaseoToolPolicy = this.paseoToolPolicies.has(agentId);
    const previousPaseoToolPolicy = this.paseoToolPolicies.get(agentId);
    const launchContext = await this.buildLaunchContext(
      agentId,
      client,
      storedConfig.cwd,
      paseoToolPolicy,
      existing.launchEnv,
      {
        reason: "refresh",
        purpose: "interactive",
        workspaceId: existing.workspaceId,
        owner: existing.owner,
        title: await this.resolveInitialPersistedTitle(agentId, existing.config, null),
        background: existing.background,
        labels: existing.labels,
        metadata: existing.metadata,
      },
    );
    let providerLaunchConfig = this.resolveReloadLaunchConfig(
      existing,
      launchConfig,
      launchContext,
    );

    let session: AgentSession | undefined;
    let closedExisting: ManagedAgentClosed | undefined;
    let handedToRegistration = false;
    try {
      // A persisted thread can have only one writer, even when its turn is idle.
      assertFreshIdle();
      if (options?.freshContext && existing.session.getIdleRuntimeReleaseSafety) {
        const safety = await existing.session.getIdleRuntimeReleaseSafety();
        assertFreshIdle();
        if (safety !== "safe") throw new Error("CONTEXT_HANDOFF_CANCELED");
      }
      await this.accountSwitch.primeAccountForkHistory(existing, options);
      this.accountSwitch.assertReloadAdmission(options);
      if (options?.freshContext) this.contextRefreshes.add(agentId);
      await this.closeReloadedSession(existing.session, agentId);
      await this.drainSessionEvents(agentId);
      assertFreshIdle();
      providerLaunchConfig = await this.accountSwitch.prepareAccountForkReload(
        agentId,
        storedConfig,
        providerLaunchConfig,
        options,
      );
      this.cancelRunningProviderSubagents(agentId);
      this.clearProviderBackgroundWork(agentId);
      closedExisting = this.prepareAgentForClosure(
        existing,
        "agent reloaded",
        Boolean(options?.freshContext || options?.accountFork),
      );
      this.accountSwitch.stageAccountSwitchIdentity(closedExisting, storedConfig, options);
      if (options?.managerContextTransition) {
        closedExisting.config = storedConfig;
        closedExisting.persistence = options.managerContextTransition.resume;
        closedExisting.managerContext = options.managerContextTransition.context;
      }
      await this.persistSnapshot(closedExisting);
      this.assertAcceptingAgentRegistrations();
      this.accountSwitch.assertReloadAdmission(options, true);

      this.paseoToolPolicies.set(agentId, paseoToolPolicy);
      const launchedOptions = this.launchOptionsFor({ client, own: storedConfig.providerOptions });
      await this.accountSwitch.admitReloadInitialization(
        existing,
        storedConfig,
        providerLaunchConfig,
        options,
      );
      session = await this.accountSwitch.openReloadedSession({
        client,
        provider,
        existing,
        handle,
        options,
        config: providerLaunchConfig,
        context: launchContext,
      });
      await this.requireExternalMcpSupport(session, providerLaunchConfig, launchContext);
      this.assertAcceptingAgentRegistrations();
      this.accountSwitch.assertReloadAdmission(options, true);

      if (rehydrateFromDisk) {
        // Wipe the in-memory timeline so registerSession mints a new epoch and
        // hydrateTimelineFromProvider re-streams the freshly read provider history.
        this.timelineStore.delete(agentId);
        for (const event of this.providerSubagents.deleteParent(agentId)) {
          this.dispatch({ type: "provider_subagent", event });
        }
      }

      // Preserve existing labels and timeline during reload.
      handedToRegistration = true;
      return this.registerSession(session, storedConfig, agentId, {
        launchedOptions,
        labels: existing.labels,
        metadata: existing.metadata,
        workspaceId: existing.workspaceId,
        owner: existing.owner,
        background: existing.background,
        launchEnv: existing.launchEnv,
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
        lastUserMessageAt: existing.lastUserMessageAt,
        historyPrimed: rehydrateFromDisk ? false : preservedHistoryPrimed,
        lastUsage: options?.accountFork || options?.freshContext ? undefined : preservedLastUsage,
        sessionMetrics: preservedSessionMetrics,
        lastError: preservedLastError,
        attention: preservedAttention,
        restoring: true,
        crossHostLocalWorker: existing.crossHostLocalWorker,
        managerContext: options?.managerContextTransition?.context ?? existing.managerContext,
        retainedIdentity: options?.freshContext || options?.accountFork ? existing : undefined,
      });
    } catch (error) {
      const canceledRenewal =
        Boolean(options?.freshContext) &&
        error instanceof Error &&
        ["CONTEXT_HANDOFF_CANCELED", "CONTEXT_HANDOFF_DENIED"].includes(error.message);
      if (closedExisting) {
        this.emitClosedAgent(closedExisting, { persist: false });
      } else if (this.agents.get(agentId) === existing && !canceledRenewal) {
        existing.lifecycle = "error";
        existing.lastError = error instanceof Error ? error.message : String(error);
        this.raiseErrorAttention(existing);
        this.emitState(existing);
      }
      throw error;
    } finally {
      if (options?.freshContext) this.contextRefreshes.delete(agentId);
      this.accountSwitch.finishReloadScopes(agentId, options);
      if (!handedToRegistration) {
        // The closed agent drops its plugin record; a launch that never closed it leaves the rollback to launchAgent.
        if (closedExisting) this.detachPluginTools(agentId);
        if (hadPreviousPaseoToolPolicy) {
          this.paseoToolPolicies.set(agentId, previousPaseoToolPolicy);
        } else {
          this.paseoToolPolicies.delete(agentId);
        }
        if (session) {
          await this.closeUnregisteredSession(session);
        }
      }
    }
  }

  /** No provider discovery or process creation for a stored chat without a native handle. */
  loadStoredAgentHistory(agentId: string): Promise<ManagedAgent> {
    return this.trackAgentRegistrationOperation(
      this.runLifecycleMutation(agentId, async () => {
        const existing = this.agents.get(agentId);
        if (existing) return { ...existing };
        const record = await this.requireRegistry().get(agentId);
        if (!record) throw new Error(`Agent not found: ${agentId}`);
        const session = storedHistorySession(record);
        this.historySessions.add(session);
        return this.registerSession(session, buildStoredAgentConfig(record), agentId, {
          launchedOptions: {},
          createdAt: new Date(record.createdAt),
          updatedAt: new Date(record.updatedAt),
          lastUserMessageAt: record.lastUserMessageAt ? new Date(record.lastUserMessageAt) : null,
          labels: record.labels,
          attention: extractAttention(record),
          lastError: record.lastError ?? undefined,
          crossHostLocalWorker: record.crossHostLocalWorker,
          workspaceId: record.workspaceId,
          owner: record.owner,
          restoring: true,
          runtimePurpose: "history",
          restartRecovery: storedRestartRecovery(record),
          managerContext: record.managerContext,
          historyPrimed: true,
        });
      }),
    );
  }

  /** Fresh provider context, retaining this chat's identity and history. */
  renewAgentContext(
    agentId: string,
    overrides: Partial<AgentSessionConfig>,
    assertCanRenew: () => void,
  ): Promise<ManagedAgent> {
    return this.trackAgentRegistrationOperation(
      this.runLifecycleMutation(agentId, () =>
        this.reloadAgentSessionInternal(agentId, overrides, { freshContext: assertCanRenew }),
      ),
    );
  }

  /** Explicit host admission owns role changes; public config and model text cannot set this policy. */
  async setManagerCoordinatorRole(
    agentId: string,
    enabled: boolean,
    admission: AgentInitializationAdmission,
    contextKey?: string,
  ): Promise<ManagedAgent> {
    if (!this.getAgent(agentId)) await this.loadStoredAgentHistory(agentId);
    return this.trackAgentRegistrationOperation(
      this.runLifecycleMutation(agentId, async () => {
        const agent = this.requireAgent(agentId);
        if (enabled && this.managerCoordinatorUnavailableReason(agent.provider))
          throw new ManagerError("MANAGER_PROVIDER_UNSUPPORTED");
        const inert = agent.session === null || this.historySessions.has(agent.session);
        const { key, same, context, resume } = managerContextTransition(agent, enabled, contextKey);
        if (!inert && same) {
          const current: AgentInitializationContext = {
            agentId,
            config: agent.config,
            launchConfig: agent.config,
            workspaceId: agent.workspaceId,
            owner: agent.owner,
            labels: agent.labels,
            crossHostLocalWorker: agent.crossHostLocalWorker,
          };
          await admission.recheck?.(current);
          admission.assertCurrent(current);
          return { ...agent };
        }
        if (this.hasInFlightRun(agentId) || agent.pendingPermissions.size)
          throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
        // Stored-history registration never initializes a native provider, so the admitted
        // role is persisted inside this lifecycle lane before the first promotion starts one.
        if (inert) {
          const configured = {
            ...agent,
            config: { ...agent.config, managerCoordinator: enabled, managerContextKey: key },
            persistence: resume,
            managerContext: context,
          };
          const input: AgentInitializationContext = {
            agentId,
            config: configured.config,
            launchConfig: configured.config,
            workspaceId: configured.workspaceId,
            owner: configured.owner,
            labels: configured.labels,
            crossHostLocalWorker: configured.crossHostLocalWorker,
          };
          await admission.recheck?.(input);
          admission.assertCurrent(input);
          // Closure persists the registered inert snapshot as well. Give that same lifecycle
          // owner the admitted role before it can write an older profile.
          agent.config = configured.config;
          agent.persistence = configured.persistence;
          agent.managerContext = context;
          await this.persistSnapshot(configured);
          admission.assertCurrent(input);
        }
        // The reload re-admits the exact configuration before any native session starts.
        return this.reloadAgentSessionInternal(
          agentId,
          { managerCoordinator: enabled, managerContextKey: key },
          {
            managerRoleChange: true,
            initializationAdmission: admission,
            managerContextTransition: { context, resume },
          },
        );
      }),
    );
  }

  isManagerCoordinator(agentId: string): boolean {
    return (
      this.managerCoordinatorProfiles.get(agentId) ??
      this.agents.get(agentId)?.config.managerCoordinator === true
    );
  }

  async switchAgentDirectKey(
    agentId: string,
    provider: string,
    modelId: string,
    admission?: Pick<AgentReloadOptions, "directKeyAdmission" | "initializationAdmission">,
  ): Promise<void> {
    return this.accountSwitch.switchAgentDirectKey(agentId, provider, modelId, admission);
  }

  async continueOnProvider(
    agentId: string,
    target: { provider: string; model?: string },
    admission?: Pick<AgentReloadOptions, "directKeyAdmission" | "initializationAdmission">,
  ): Promise<void> {
    return this.accountSwitch.continueOnProvider(agentId, target, admission);
  }

  async continueOnRouting(
    agentId: string,
    start: RoutingStart,
    admission?: Pick<AgentReloadOptions, "directKeyAdmission" | "initializationAdmission">,
  ): Promise<void> {
    return this.accountSwitch.continueOnRouting(agentId, start, admission);
  }

  async assessProviderContinuation(
    agentId: string,
    provider: string,
    options?: { waitForTurn?: boolean },
  ): Promise<ProviderContinuationAssessment> {
    return this.accountSwitch.assessProviderContinuation(agentId, provider, options);
  }

  async setAutoKeyFailover(agentId: string, enabled: boolean): Promise<void> {
    return this.accountSwitch.setAutoKeyFailover(agentId, enabled);
  }

  async leaveRouting(agentId: string): Promise<void> {
    return this.accountSwitch.leaveRouting(agentId);
  }

  resolveRoutingStart(strategy?: AmbleRoutingStrategy): RoutingStart | null {
    return this.accountSwitch.resolveRoutingStart(strategy);
  }

  /**
   * When the connection an agent is on has usage again: the failure's own time, else the live
   * usage window its provider last reported, else the usage registry's cached report. Null when
   * none is known. Read-only; no provider is contacted.
   */
  async resolveUsageReset(agentId: string, message: string): Promise<number | null> {
    const agent = this.agents.get(agentId);
    if (!agent) return null;
    const hint = parseLimitInfo({ message, now: Date.now() }).resetsAt;
    const resolved = await this.usageResets.resolve({
      connectionId: agent.provider,
      agentId,
      failure: { message, ...(hint !== undefined ? { resetsAt: hint } : {}) },
    });
    return resolved?.resetsAt ?? null;
  }

  /** Composed after the schedule service, which holds the pending continuations. */
  setAutoRestart(autoRestart: AutoRestartPort): void {
    this.autoRestart = autoRestart;
  }

  describeRoutingConnection(providerId: string): RoutingConnection | undefined {
    return this.accountSwitch.describeRoutingConnection(providerId);
  }

  private shouldFailoverDirectKey(
    agent: ActiveManagedAgent,
    error: string,
    limit?: ProviderLimitSignal,
  ): boolean {
    // A chat uses Amble Routing or Automatic, never both.
    if (this.ambleRouting?.chats.has(agent.id) === true)
      return isRoutingSwitchableFailure(error) || limit !== undefined;
    return (
      agent.labels["lyre.keys.autoFailover"] === "true" &&
      Boolean(providerSwitchingSource(this.providerDefinitions.get(agent.provider))) &&
      classifyProviderAccountFailure(error, limit) !== null
    );
  }

  private failoverAfterTurnFailure(
    agent: ActiveManagedAgent,
    failure: string,
    continuation: AccountContinuation,
    options?: AgentRunOptions,
    limit?: ProviderLimitSignal,
  ): Promise<ActiveManagedAgent | null> {
    return this.accountSwitch.failoverAfterTurnFailure(
      agent,
      failure,
      continuation,
      options,
      false,
      limit,
    );
  }

  private durableTimelineHost(): DurableTimelineWriterHost {
    return ((manager: AgentManager): DurableTimelineWriterHost => ({
      get durableTimelineStore() {
        return manager.durableTimelineStore;
      },
      get durableTimelineWrites() {
        return manager.durableTimelineWrites;
      },
      get durableTimelineWriteFailures() {
        return manager.durableTimelineWriteFailures;
      },
      get logger() {
        return manager.logger;
      },
      trackBackgroundTask: (task) => manager.trackBackgroundTask(task),
    }))(this);
  }

  private accountSwitchHost(): AccountSwitchHost {
    return ((manager: AgentManager): AccountSwitchHost => ({
      get accountContinuations() {
        return manager.accountContinuations;
      },
      get accountSwitchSnapshots() {
        return manager.accountSwitchSnapshots;
      },
      get agents() {
        return manager.agents;
      },
      get ambleRouting() {
        return manager.ambleRouting;
      },
      get autoRestart() {
        return manager.autoRestart;
      },
      get usageResets() {
        return manager.usageResets;
      },
      get credentialPoolBridge() {
        return manager.credentialPoolBridge;
      },
      get clients() {
        return manager.clients;
      },
      get foregroundRunOwners() {
        return manager.foregroundRunOwners;
      },
      get logger() {
        return manager.logger;
      },
      get providerDefinitions() {
        return manager.providerDefinitions;
      },
      get providerEnabled() {
        return manager.providerEnabled;
      },
      get providerKeyHealth() {
        return manager.providerKeyHealth;
      },
      get providerSubagents() {
        return manager.providerSubagents;
      },
      get registry() {
        return manager.registry;
      },
      get runs() {
        return manager.runs;
      },
      get startupCleanup() {
        return manager.startupCleanup;
      },
      get timelineStore() {
        return manager.timelineStore;
      },
      appendTimelineItem: (agentId, item) => manager.appendTimelineItem(agentId, item),
      applyDaemonAppendSystemPrompt: (config) => manager.applyDaemonAppendSystemPrompt(config),
      assertAcceptingAgentRegistrations: () => manager.assertAcceptingAgentRegistrations(),
      dispatchStream: (agentId, event, metadata) =>
        manager.dispatchStream(agentId, event, metadata),
      failoverAfterTurnFailure: (agent, failure, continuation, options, limit) =>
        manager.failoverAfterTurnFailure(agent, failure, continuation, options, limit),
      getAgent: (id) => manager.getAgent(id),
      getProviderAvailability: (provider) => manager.getProviderAvailability(provider),
      getTimelineRows: (id) => manager.getTimelineRows(id),
      hasInFlightRun: (agentId) => manager.hasInFlightRun(agentId),
      hydrateTimelineFromProvider: (agentId) => manager.hydrateTimelineFromProvider(agentId),
      recordTimeline: (agentId, item, options) => manager.recordTimeline(agentId, item, options),
      reloadAgentSession: (agentId, overrides, options) =>
        manager.reloadAgentSession(agentId, overrides, options),
      requireAgent: (id) => manager.requireAgent(id),
      requireClient: (provider) => manager.requireClient(provider),
      requireEnabledProvider: (provider) => manager.requireEnabledProvider(provider),
      requireSessionAgent: (id) => manager.requireSessionAgent(id),
      runLifecycleMutation: (agentId, mutation) => manager.runLifecycleMutation(agentId, mutation),
      setLabels: (agentId, labels) => manager.setLabels(agentId, labels),
      shouldFailoverDirectKey: (agent, error, limit) =>
        manager.shouldFailoverDirectKey(agent, error, limit),
      streamAgent: (agentId, prompt, options, promptStart) =>
        manager.streamAgent(agentId, prompt, options, promptStart),
      streamAgentTurn: (agentId, prompt, options, continuation, promptStart) =>
        manager.streamAgentTurn(agentId, prompt, options, continuation, promptStart),
      stripSteerOptions,
      trackBackgroundTask: (task) => manager.trackBackgroundTask(task),
      continueAgent: async (agentId, prompt) => {
        await manager.runAgent(agentId, prompt);
      },
      updateLabels: (agentId, update) => manager.updateLabels(agentId, update),
      writeLabels: (agentId, patch) => manager.writeLabels(agentId, patch),
    }))(this);
  }

  /** Validates a reload's launch before it closes the running session. */
  private resolveReloadLaunchConfig(
    existing: ActiveManagedAgent,
    launchConfig: AgentSessionConfig,
    launchContext: AgentLaunchContext,
  ): AgentSessionConfig {
    const providerLaunchConfig = this.resolveProviderLaunchConfig(launchConfig, launchContext);
    const mcpServers = stripInternalPaseoMcpServer(providerLaunchConfig).mcpServers ?? {};
    if (
      Object.keys(mcpServers).length > 0 &&
      existing.session.capabilities.supportsMcpServers !== true &&
      // A history session reports read-only capabilities; the reopened session is checked below.
      !this.historySessions.has(existing.session)
    ) {
      throw this.unsupportedMcpError(providerLaunchConfig, launchContext);
    }
    return providerLaunchConfig;
  }

  private async closeReloadedSession(session: AgentSession, agentId: string): Promise<void> {
    let operation = this.reloadedSessionCloses.get(session);
    if (!operation) {
      operation = session.close();
      this.reloadedSessionCloses.set(session, operation);
      // Keep pending closes across request timeouts; a retry must await the same release.
      void operation.catch(() => this.reloadedSessionCloses.delete(session));
    }
    const result = await this.waitWithTimeout({
      operation,
      timeoutMs: this.rescueTimeouts.reloadSessionCloseMs,
      onLateError: (error) => {
        this.logger.warn(
          { err: error, agentId },
          "Previous session close failed after refresh timeout",
        );
      },
    });
    if (result === "timed_out") {
      throw new Error("Timed out closing previous session during refresh");
    }
  }

  private async waitWithTimeout(options: TimeoutOptions): Promise<TimeoutResult> {
    let didTimeOut = false;
    let timer: NodeJS.Timeout | null = null;
    const operation = options.operation
      .then((): TimeoutResult => "completed")
      .catch((error) => {
        if (didTimeOut) {
          options.onLateError?.(error);
          return "timed_out" as const;
        }
        throw error;
      });

    try {
      return await Promise.race([
        operation,
        new Promise<TimeoutResult>((resolvePromise) => {
          timer = setTimeout(() => {
            didTimeOut = true;
            resolvePromise("timed_out");
          }, options.timeoutMs);
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  /**
   * The archived snapshot of an internal agent, for a while after archive.
   * Null once it has expired or was never an internal agent.
   */
  getRetiredInternalAgent(agentId: string): RetiredInternalAgent | null {
    const entry = this.retiredInternalAgents.get(agentId);
    if (!entry) {
      return null;
    }
    if (entry.expiresAt <= Date.now()) {
      this.retiredInternalAgents.delete(agentId);
      return null;
    }
    return { record: entry.record, lastMessage: entry.lastMessage };
  }

  private retireInternalAgent(entry: RetiredInternalAgent): void {
    const now = Date.now();
    for (const [agentId, retired] of this.retiredInternalAgents) {
      if (retired.expiresAt <= now) {
        this.retiredInternalAgents.delete(agentId);
      }
    }
    while (this.retiredInternalAgents.size >= RETIRED_INTERNAL_AGENT_LIMIT) {
      const oldest = this.retiredInternalAgents.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      this.retiredInternalAgents.delete(oldest);
    }
    this.retiredInternalAgents.set(entry.record.id, {
      ...entry,
      expiresAt: now + RETIRED_INTERNAL_AGENT_TTL_MS,
    });
  }

  /** Capture runtime capabilities without handing lifecycle ownership to the collector. */
  getRuntimeCleanupCandidates(): RuntimeCleanupCandidate[] {
    if (!this.registry) return [];
    const candidates: RuntimeCleanupCandidate[] = [];
    for (const agent of this.agents.values()) {
      const updatedAt = agent.updatedAt;
      let identity = this.runtimeCleanupIdentities.get(agent.session);
      if (!identity) {
        identity = Object.freeze({ openedAt: Date.now() });
        this.runtimeCleanupIdentities.set(agent.session, identity);
      }
      const isEligible = () =>
        this.agents.get(agent.id) === agent &&
        agent.updatedAt === updatedAt &&
        this.runtimeHasNoPendingWork(agent);
      candidates.push({
        identity,
        agentId: agent.id,
        parentAgentId: getParentAgentIdFromLabels(agent.labels) ?? undefined,
        provider: agent.provider,
        sessionId: agent.persistence?.sessionId ?? null,
        lastActivityAt: Math.max(updatedAt.getTime(), identity.openedAt),
        isEligible,
        canStopRuntime: agent.session.canStopRuntime?.bind(agent.session),
        closeIfEligible: async (revalidate) => {
          if (!agent.persistence?.sessionId) return false;
          // Block prompt admission before entering the close lane. A skipped close also
          // releases this barrier, so the waiting prompt keeps the existing runtime.
          this.collectingRuntimes.add(agent.id);
          try {
            return Boolean(
              await this.runLifecycleMutation(agent.id, () =>
                this.closeAgentRuntime(agent.id, () => isEligible() && revalidate()),
              ),
            );
          } finally {
            this.collectingRuntimes.delete(agent.id);
          }
        },
      });
    }
    return candidates;
  }

  private runtimeHasNoPendingWork(agent: LiveManagedAgent): boolean {
    return (
      agent.lifecycle === "idle" &&
      !agent.internal &&
      agent.activeForegroundTurnId === null &&
      !this.runs.hasRun(agent.id) &&
      !agent.pendingReplacement &&
      agent.pendingPermissions.size === 0 &&
      agent.inFlightPermissionResponses.size === 0 &&
      (this.collectingRuntimes.has(agent.id) || !this.lifecycleMutationTails.has(agent.id)) &&
      !this.foregroundMutationTails.has(agent.id) &&
      !this.replacementMutationTails.has(agent.id) &&
      !this.sessionEventTails.has(agent.id) &&
      !this.providerSubagents.list(agent.id).some((child) => child.status === "running")
    );
  }

  private abortImageValidations(agentId: string): void {
    for (const controller of this.imageValidations.get(agentId) ?? []) controller.abort();
    this.releaseImageInputs(agentId);
  }

  closeAgent(agentId: string): Promise<void> {
    this.accountSwitch.retireAccountContinuation(agentId);
    this.taskBudgets.clear(agentId);
    this.abortImageValidations(agentId);
    const existing = this.inFlightAgentCloses.get(agentId);
    if (existing) {
      return existing;
    }

    const close = this.runLifecycleMutation(agentId, async () => {
      // A preceding reload or archive may already have closed the durable agent.
      if (this.agents.has(agentId)) await this.closeAgentRuntime(agentId);
      await this.evictClosedAgentTimeline(agentId);
    });
    this.inFlightAgentCloses.set(agentId, close);
    const clearClose = () => {
      if (this.inFlightAgentCloses.get(agentId) === close) {
        this.inFlightAgentCloses.delete(agentId);
      }
    };
    void close.then(clearClose, clearClose);
    return close;
  }

  /** Called inside the lifecycle lane, only after a normal runtime closure. */
  private async evictClosedAgentTimeline(agentId: string): Promise<void> {
    if (this.agents.has(agentId)) return;
    const eviction = this.timelineStore.captureEviction(agentId);
    if (!eviction) return;
    if (!this.durableTimelineStore) {
      this.timelineEvictionSkips.noDurableStore++;
      return;
    }
    try {
      while (this.durableTimelineWrites.get(agentId)?.size)
        await Promise.all(this.durableTimelineWrites.get(agentId)!);
      if (this.durableTimeline.hasDurableTimelineStorageFailure(agentId)) {
        this.timelineEvictionSkips.writeFailure++;
        return;
      }
      // Project canonical SQLite rows. Projected RAM rows must never be written
      // back as source events: merged entries can cover several source sequences.
      const snapshot = await this.durableTimelineStore.getCommittedSnapshot?.(agentId);
      if (
        !snapshot ||
        this.agents.has(agentId) ||
        this.durableTimelineWrites.get(agentId)?.size ||
        this.durableTimeline.hasDurableTimelineStorageFailure(agentId) ||
        snapshot.epoch !== eviction.cursor.epoch ||
        snapshot.nextSeq !== eviction.cursor.seq + 1 ||
        !this.timelineStore.has(agentId)
      ) {
        this.timelineEvictionSkips.uncertain++;
        return;
      }
      const projected = projectTimelineRows({ rows: snapshot.rows, mode: "projected" }).map(
        (entry) => Object.assign({ seq: entry.seqEnd }, entry),
      );
      const resident = this.timelineStore.getRows(agentId);
      // JSON persistence erases optional undefined properties. Compare its value
      // representation on that uncommon path, retaining all projection metadata.
      const matches =
        isDeepStrictEqual(projected, resident) ||
        isDeepStrictEqual(
          JSON.parse(JSON.stringify(projected)),
          JSON.parse(JSON.stringify(resident)),
        );
      if (!matches || !eviction.commit()) {
        this.timelineEvictionSkips.uncertain++;
        return;
      }
      this.timelineEvictions++;
    } catch (error) {
      // Optional cleanup must retain the only copy when storage cannot be proved.
      this.timelineEvictionSkips.uncertain++;
      this.logger.warn(
        { err: error, agentId, code: "MANAGER_STORAGE_FAILED" },
        "agent.timeline.eviction.skipped",
      );
    }
  }

  private async closeAgentRuntime(
    agentId: string,
    canClose?: () => boolean,
    options?: { emitState?: boolean; inspectClose?: () => Promise<boolean> },
  ): Promise<ManagedAgentClosed | null> {
    const agent = this.requireAgent(agentId);
    this.logger.trace(
      {
        agentId,
        provider: agent.provider,
        sessionId: agent.persistence?.sessionId ?? undefined,
        turnId: agent.activeForegroundTurnId ?? undefined,
        lifecycle: agent.lifecycle,
        activeForegroundTurnId: agent.activeForegroundTurnId,
        pendingPermissions: agent.pendingPermissions.size,
      },
      "agent.manager.close.start",
    );
    await this.drainSessionEvents(agentId);
    if (options?.inspectClose && !(await options.inspectClose())) return null;
    if (canClose && !canClose()) return null;
    // Retain ownership until shutdown succeeds. A failed close may still own a
    // native writer, so publishing a resumable closed snapshot would orphan it.
    await agent.session.close();
    await this.drainSessionEvents(agentId);
    this.cancelRunningProviderSubagents(agentId);
    // close() drops the session's subscribers before the provider could report an empty list.
    this.clearProviderBackgroundWork(agentId);
    const closedAgent = this.prepareAgentForClosure(agent, "agent closed");
    // An explicit close is a cancellation: nothing should resume it after a restart.
    if (this.acceptingAgentRegistrations) closedAgent.restartRecovery = undefined;

    let persistError: unknown;
    try {
      await this.persistSnapshot(closedAgent);
    } catch (error) {
      persistError = error;
    }
    this.detachPluginTools(agentId);
    this.emitClosedAgent(closedAgent, {
      persist: false,
      emitState: persistError !== undefined ? true : options?.emitState,
    });
    this.logger.trace(
      {
        agentId,
        provider: closedAgent.provider,
        sessionId: closedAgent.persistence?.sessionId ?? undefined,
      },
      "agent.manager.close.complete",
    );

    if (persistError !== undefined) {
      throw persistError;
    }
    return closedAgent;
  }

  private cancelRunningProviderSubagents(parentAgentId: string): void {
    for (const subagent of this.providerSubagents.list(parentAgentId)) {
      if (subagent.status !== "running") {
        continue;
      }
      const event = this.providerSubagents.apply(parentAgentId, subagent.provider, {
        type: "upsert",
        id: subagent.id,
        status: "canceled",
      });
      this.dispatch({ type: "provider_subagent", event });
    }
  }

  /** Only the host's finished-child policy calls this guarded, agent-only archive. */
  archiveFinishedSubagent(
    agentId: string,
    session: ManagedAgent["session"],
    enabled: () => boolean,
  ): Promise<void> {
    return this.runLifecycleMutation(agentId, async () => {
      const agent = this.agents.get(agentId);
      if (!this.canArchiveFinishedSubagent(agent, session, enabled)) return;
      // Bots are background automation even when created with a parent label. Their descriptor
      // is published after the agent exists, so recheck inside the child's lifecycle lane.
      if (await this.isHostMetadataProtectedAgent(agentId)) return;
      if (this.hasBusyArchiveDescendants(agentId)) return;
      const parentId = getParentAgentIdFromLabels(agent.labels);
      if (
        agent.session?.getIdleRuntimeReleaseSafety &&
        (await agent.session.getIdleRuntimeReleaseSafety()) !== "safe"
      )
        return;
      if (
        !enabled() ||
        this.agents.get(agentId) !== agent ||
        getParentAgentIdFromLabels(agent.labels) !== parentId ||
        this.hasOwnedAgentWork(agent) ||
        (agent.managedGoal && agent.managedGoal.goal.status !== "complete")
      )
        return;
      if (this.hasBusyArchiveDescendants(agentId)) return;
      this.automaticArchives.add(agentId);
      try {
        await this.archiveAgentUnlocked(agentId);
      } finally {
        this.automaticArchives.delete(agentId);
      }
    });
  }

  private canArchiveFinishedSubagent(
    agent: LiveManagedAgent | undefined,
    session: ManagedAgent["session"],
    enabled: () => boolean,
  ): agent is LiveManagedAgent {
    return Boolean(
      enabled() &&
      agent &&
      agent.session === session &&
      !agent.internal &&
      getParentAgentIdFromLabels(agent.labels) &&
      agent.lifecycle === "idle" &&
      !this.hasOwnedAgentWork(agent) &&
      (!agent.managedGoal || agent.managedGoal.goal.status === "complete"),
    );
  }

  private hasBusyArchiveDescendants(agentId: string): boolean {
    const descendants = new Set([agentId]);
    for (let previous = -1; previous !== descendants.size; ) {
      previous = descendants.size;
      for (const child of this.agents.values()) {
        const parent = getParentAgentIdFromLabels(child.labels);
        if (parent && descendants.has(parent)) {
          if (
            this.hasOwnedAgentWork(child) ||
            (child.managedGoal && child.managedGoal.goal.status !== "complete")
          )
            return true;
          descendants.add(child.id);
        }
      }
    }
    return false;
  }

  /** Foreground turns, replacements, permissions, mutations and running provider children. */
  private hasOwnedAgentWork(
    candidate: LiveManagedAgent,
    retainedGoal?: LiveManagedAgent["managedGoal"],
  ): boolean {
    return (
      candidate.lifecycle === "running" ||
      candidate.lifecycle === "initializing" ||
      (candidate.managedGoal !== retainedGoal && candidate.managedGoal?.goal.status === "active") ||
      candidate.activeForegroundTurnId !== null ||
      candidate.activeTurnId !== null ||
      this.runs.hasRun(candidate.id) ||
      candidate.pendingReplacement ||
      candidate.pendingPermissions.size > 0 ||
      candidate.inFlightPermissionResponses.size > 0 ||
      this.systemNotifications.hasPending(candidate.id) ||
      this.imageValidations.has(candidate.id) ||
      this.foregroundMutationTails.has(candidate.id) ||
      this.providerSubagents.list(candidate.id).some((child) => child.status === "running")
    );
  }

  /**
   * True for a Chords bot, anything descended from one, or a caller with no record. Used to keep
   * such agents from being archived by the finished-child policy and from detaching from their
   * parent chain.
   */
  async isHostMetadataProtectedAgent(agentId: string): Promise<boolean> {
    const seen = new Set<string>();
    let current: string | null = agentId;
    for (let depth = 0; current && depth < 8 && !seen.has(current); depth++) {
      seen.add(current);
      const labels: Record<string, string> | undefined =
        this.agents.get(current)?.labels ??
        (this.registry ? (await this.registry.get(current))?.labels : undefined);
      // The caller itself has no record: it cannot be shown to be an ordinary agent, so guard it.
      if (!labels) return depth === 0;
      if (readSongAgentDescriptor(labels)) return true;
      current = getParentAgentIdFromLabels(labels);
    }
    return false;
  }

  async archiveAgent(agentId: string, archivedAt?: string): Promise<{ archivedAt: string }> {
    this.accountSwitch.retireAccountContinuation(agentId);
    return this.runLifecycleMutation(agentId, () => this.archiveAgentUnlocked(agentId, archivedAt));
  }

  /** Bounded host sweep. Rechecks archival inside the same per-agent lifecycle lane as unarchive. */
  async pruneArchivedAttachments(now = Date.now(), maxAgents = 20): Promise<number> {
    const registry = this.registry;
    const archive = this.sentAttachmentArchive;
    if (!registry || !archive) return 0;
    const due = (await registry.listAll())
      .filter(
        (record) => !record.internal && archivedBeyondAttachmentRetention(record.archivedAt, now),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    if (due.length === 0) {
      this.attachmentRetentionAgentCursor = 0;
      return 0;
    }
    let removed = 0;
    const count = Math.min(Math.max(0, maxAgents), due.length);
    for (let offset = 0; offset < count; offset++) {
      const record = due[(this.attachmentRetentionAgentCursor + offset) % due.length];
      removed += await this.runLifecycleMutation(record.id, async () => {
        const current = await registry.get(record.id);
        if (
          !current ||
          current.internal ||
          !archivedBeyondAttachmentRetention(current.archivedAt, now)
        )
          return 0;
        const pruned = archive.pruneAgent(record.id, current.archivedAt, now);
        if (pruned > 0 && this.timelineStore.has(record.id)) {
          this.agentStreamCoalescer.flushFor(record.id);
          while (this.durableTimelineWrites.get(record.id)?.size)
            await Promise.all(this.durableTimelineWrites.get(record.id)!);
          const rows = this.timelineStore.getRows(record.id);
          const rewritten = rows.map((row) =>
            row.item.type === "user_message"
              ? { ...row, item: archive.enrich(record.id, row.item) }
              : row,
          );
          if (rewritten.some((row, index) => row.item !== rows[index].item)) {
            const epoch = randomUUID();
            if (this.durableTimelineStore?.replaceCommitted)
              await this.durableTimelineStore.replaceCommitted(record.id, {
                epoch,
                rows: rewritten,
              });
            this.timelineStore.initialize(record.id, { rows: rewritten, epoch });
            this.dispatch({
              type: "timeline_replacement",
              agentId: record.id,
              epoch: this.timelineStore.getEpoch(record.id),
            });
          }
        }
        return pruned;
      });
    }
    this.attachmentRetentionAgentCursor =
      (this.attachmentRetentionAgentCursor + count) % due.length;
    return removed;
  }

  private async archiveAgentUnlocked(
    agentId: string,
    requestedArchivedAt?: string,
  ): Promise<{ archivedAt: string }> {
    const agent = this.requireAgent(agentId);
    if (agent.internal) {
      // Nothing about an internal agent is on disk, and archiving must not put
      // it there. Its final snapshot is kept in memory for a while (see
      // getRetiredInternalAgent); the runtime is closed and the committed
      // timeline dropped, so `getAgent` returns null from here on.
      const archivedAt = requestedArchivedAt ?? new Date().toISOString();
      const lastMessage = await this.getLastAssistantMessage(agentId);
      const record = buildArchivedAgentRecord(
        toStoredAgentRecord(agent, { title: agent.config.title ?? null, internal: true }),
        { archivedAt, updatedAt: archivedAt },
      );
      await this.closeAgentRuntime(agentId);
      await this.deleteAgentState(agentId);
      this.retireInternalAgent({ record, lastMessage });
      await this.cascadeArchiveChildren(record);
      return { archivedAt };
    }
    if (!this.registry) {
      throw new Error("Agent storage is not configured");
    }

    await this.registry.applySnapshot(agent, {
      internal: agent.internal,
    });
    const stored = await this.registry.get(agentId);
    if (!stored) {
      throw new Error(`Agent ${agentId} not found in storage after snapshot`);
    }

    const archivedRecord = await this.markRecordArchived(stored, requestedArchivedAt);
    const { archivedAt } = archivedRecord;
    agent.updatedAt = new Date(archivedRecord.updatedAt);
    await this.closeAgentRuntime(agentId);
    await this.syncNativeArchiveState(stored.provider, stored.persistence, "archive");
    this.discardRetainedAgentState(agentId);

    await this.cascadeArchiveChildren(archivedRecord);

    return { archivedAt };
  }

  // Children created via the MCP `create_agent` tool carry the parent-agent-id
  // label pointing back at the caller. Archiving the parent cascades to those
  // children so subagent fleets don't outlive their orchestrator. Detached
  // handoff agents omit this label, so they stand outside the cascade.
  private async cascadeArchiveChildren(
    parent: Pick<ArchivedStoredAgentRecord, "id" | "workspaceId" | "archivedAt">,
  ): Promise<void> {
    const registry = this.registry;
    if (!registry) {
      return;
    }
    const parentAgentId = parent.id;
    const records = await registry.listActive();
    for (const record of records) {
      if (record.archivedAt) {
        continue;
      }
      if (record.labels?.[PARENT_AGENT_ID_LABEL] !== parentAgentId) {
        continue;
      }
      const child = await registry.get(record.id);
      if (!child || child.archivedAt || child.labels?.[PARENT_AGENT_ID_LABEL] !== parentAgentId) {
        continue;
      }
      await this.runLifecycleMutation(child.id, async () => {
        const currentChild = await registry.get(child.id);
        if (
          !currentChild ||
          currentChild.archivedAt ||
          currentChild.labels?.[PARENT_AGENT_ID_LABEL] !== parentAgentId
        ) {
          return;
        }
        if (shouldDetachFromArchivedParent(parent, currentChild)) {
          const detached = await this.detachAgentUnlocked(currentChild.id);
          if (!detached.live) {
            this.dispatchStoredAgentState(detached.record);
          }
        } else if (this.agents.has(currentChild.id)) {
          await this.archiveAgentUnlocked(currentChild.id, parent.archivedAt);
        } else {
          await this.archiveSnapshotUnlocked(currentChild.id, parent.archivedAt);
        }
      });
    }
    // Internal children never reach storage, so the scan above cannot see them.
    // They have no tab to keep open and no listing to detach into, so they
    // always archive with the parent.
    for (const child of Array.from(this.agents.values())) {
      if (!child.internal || getParentAgentIdFromLabels(child.labels) !== parentAgentId) {
        continue;
      }
      await this.runLifecycleMutation(child.id, async () => {
        const current = this.agents.get(child.id);
        if (!current || getParentAgentIdFromLabels(current.labels) !== parentAgentId) {
          return;
        }
        await this.archiveAgentUnlocked(current.id, parent.archivedAt);
      });
    }
  }

  private async markRecordArchived(
    record: StoredAgentRecord,
    archivedAt = new Date().toISOString(),
  ): Promise<ArchivedStoredAgentRecord> {
    const archivedRecord = await this.persistArchivedRecord(record, {
      archivedAt: record.archivedAt ?? archivedAt,
      updatedAt: archivedAt,
    });

    if (this.agents.has(record.id)) {
      this.notifyAgentState(record.id);
    } else if (!archivedRecord.internal) {
      this.dispatchStoredAgentState(archivedRecord);
    }

    await this.fireAgentArchived(record.id);

    return archivedRecord;
  }

  private async persistArchivedRecord(
    record: StoredAgentRecord,
    options: { archivedAt: string; updatedAt: string },
  ): Promise<ArchivedStoredAgentRecord> {
    const { restartRecovery: _restartRecovery, ...archivedRecord } = buildArchivedAgentRecord(
      record,
      options,
    );
    await this.requireRegistry().upsert(archivedRecord);
    if (!record.archivedAt && !record.internal) {
      this.pluginLifecycle?.emit("agent.archive.after", {
        agent: describeHookAgent(archivedRecord),
        archivedAt: archivedRecord.archivedAt,
      });
    }
    return archivedRecord;
  }

  private async fireAgentArchived(agentId: string): Promise<void> {
    const callback = this.onAgentArchived;
    if (!callback) {
      return;
    }
    try {
      await callback(agentId);
    } catch (error) {
      this.logger.warn({ err: error, agentId }, "onAgentArchived callback failed");
    }
  }

  private dispatchStoredAgentState(record: StoredAgentRecord): void {
    const updatedAt = new Date(record.updatedAt);
    const attention = extractAttention(record);
    this.dispatch({
      type: "agent_state",
      agent: {
        id: record.id,
        provider: record.provider,
        cwd: record.cwd,
        workspaceId: record.workspaceId,
        owner: record.owner,
        session: null,
        capabilities: STORED_AGENT_CAPABILITIES,
        config: buildStoredAgentConfig(record),
        runtimeInfo: record.runtimeInfo,
        lifecycle: "closed",
        createdAt: new Date(record.createdAt),
        updatedAt,
        availableModes: [],
        controls: record.controls,
        effectiveOptions: this.effectiveOptionsFor(
          record.provider,
          record.config?.providerOptions ?? undefined,
        ),
        currentModeId: record.lastModeId ?? null,
        pendingPermissions: new Map(),
        bufferedPermissionResolutions: new Map(),
        inFlightPermissionResponses: new Set(),
        pendingReplacement: false,
        activeForegroundTurnId: null,
        activeTurnId: null,
        activeTurnStartedAt: null,
        foregroundTurnWaiters: new Set(),
        finalizedForegroundTurnIds: new Set(),
        unsubscribeSession: null,
        persistence: record.persistence ?? null,
        historyPrimed: true,
        lastUserMessageAt: record.lastUserMessageAt ? new Date(record.lastUserMessageAt) : null,
        lastUsage: undefined,
        sessionMetrics: record.sessionMetrics,
        lastError: record.lastError ?? undefined,
        attention,
        internal: record.internal,
        background: record.background,
        labels: record.labels,
        metadata: record.metadata,
      },
    });
  }

  // Mode, model, thinking and options change inside the agent's lifecycle lane, like every other
  // mutation of one agent. A provider session therefore never has two of `setMode`, `setModel`,
  // `setThinkingOption` and `applyOptions` in flight at once, and none of them overlaps an open,
  // reload or close; providers do no sequencing of their own.

  async setAgentMode(
    agentId: string,
    modeId: string,
    actor: ModeChangeActor,
  ): Promise<AgentProviderNotice | null> {
    return this.runLifecycleMutation(agentId, () =>
      this.withLiveInteractiveSessionUnlocked(agentId, async (agent) => {
        assertActorMayChangeMode(actor, this, agentId, modeId);
        const notice = (await agent.session.setMode(modeId)) ?? null;
        await this.drainSessionEvents(agentId);
        const currentMode = (await agent.session.getCurrentMode()) ?? modeId;
        agent.config.modeId = currentMode ?? undefined;
        agent.currentModeId = currentMode;
        // Update runtimeInfo to reflect the new mode
        if (agent.runtimeInfo) {
          agent.runtimeInfo = { ...agent.runtimeInfo, modeId: currentMode };
        }
        this.touchUpdatedAt(agent);
        this.emitState(agent);
        return notice;
      }),
    );
  }

  async setAgentModel(agentId: string, modelId: string | null): Promise<void> {
    return this.runLifecycleMutation(agentId, () =>
      this.withLiveInteractiveSessionUnlocked(agentId, async (agent) => {
        const normalizedModelId =
          typeof modelId === "string" && modelId.trim().length > 0 ? modelId : null;
        // Choosing a model by hand ends routing for this chat; the choice then sticks.
        await this.accountSwitch.leaveRoutingWithinMutation(agentId);

        const selection = await agent.session.setModel?.(normalizedModelId);
        await this.drainSessionEvents(agentId);

        // A reset clears the preference even when the provider retains its active model.
        let effectiveModelId = normalizedModelId;
        if (normalizedModelId !== null && selection) effectiveModelId = selection.model;

        agent.config.model = effectiveModelId ?? undefined;
        if (agent.runtimeInfo) {
          agent.runtimeInfo = { ...agent.runtimeInfo, model: effectiveModelId };
        }
        this.refreshSessionPersistence(agent);
        this.touchUpdatedAt(agent);
        this.emitState(agent);
      }),
    );
  }

  async setAgentThinkingOption(
    agentId: string,
    thinkingOptionId: string | null,
  ): Promise<AgentProviderNotice | null> {
    return this.runLifecycleMutation(agentId, () =>
      this.withLiveInteractiveSessionUnlocked(agentId, async (agent) => {
        const normalizedThinkingOptionId =
          typeof thinkingOptionId === "string" && thinkingOptionId.trim().length > 0
            ? thinkingOptionId
            : null;

        let notice: AgentProviderNotice | null = null;
        if (agent.session.setThinkingOption) {
          notice = (await agent.session.setThinkingOption(normalizedThinkingOptionId)) ?? null;
        }
        await this.drainSessionEvents(agentId);

        let effectiveThinkingOptionId = normalizedThinkingOptionId;
        const runtimeInfo = await agent.session.getRuntimeInfo();
        if (runtimeInfo.thinkingOptionId !== undefined) {
          effectiveThinkingOptionId = runtimeInfo.thinkingOptionId;
        }

        agent.config.thinkingOptionId = effectiveThinkingOptionId ?? undefined;
        if (agent.runtimeInfo) {
          agent.runtimeInfo = {
            ...agent.runtimeInfo,
            thinkingOptionId: effectiveThinkingOptionId,
          };
        }
        this.touchUpdatedAt(agent);
        this.emitState(agent);
        return notice;
      }),
    );
  }

  /**
   * Applies an options patch to a running agent (see `AgentSession.applyOptions`). The provider
   * gets each key the patch touches, resolved against the `config.json` defaults, with `null`
   * where nothing is set. The patch and whatever the provider says it ended up with are stored in
   * one step once the provider accepts. Patches to one agent run one at a time, in arrival order.
   */
  async setAgentOptions(
    agentId: string,
    requested: ProviderOptionsPatch,
    actor: ModeChangeActor,
  ): Promise<void> {
    return this.runLifecycleMutation(agentId, () =>
      this.withLiveInteractiveSessionUnlocked(agentId, async (agent) => {
        for (const [key, value] of Object.entries(requested)) {
          assertActorMayChangeFeature(actor, this, agentId, key, value);
        }
        const patch = this.convertLegacyOptions(agent.provider, requested);
        let ended: ProviderOptionsPatch = {};
        let sent: ProviderOptionsPatch = {};
        if (Object.keys(patch).length > 0) {
          // A provider that cannot apply options to a running agent must not store them either.
          if (!agent.session.applyOptions) {
            throw new ProviderOptionsValidationError(
              agent.provider,
              Object.keys(patch).map((key) => ({
                path: [key],
                message: "cannot change on a running session; it applies when the agent is opened",
              })),
            );
          }
          const set = Object.fromEntries(
            Object.entries(patch).filter(([, value]) => value != null),
          );
          const resolved = this.effectiveOptionsFor(agent.provider, set);
          sent = Object.fromEntries(Object.keys(patch).map((key) => [key, resolved[key] ?? null]));
          const modelBefore = agent.runtimeInfo?.model;
          ended = (await agent.session.applyOptions(sent)) ?? {};
          // Changes the provider made on its own while applying are older than its final answer.
          await this.drainSessionEvents(agentId);
          await this.refreshRuntimeInfo(agent, { emit: false });
          // An option can choose the model too, as an fx connection does. Reopening the agent on
          // the earlier preference would send that model to the new connection.
          const modelAfter = agent.runtimeInfo?.model;
          if (agent.config.model && modelAfter && modelAfter !== modelBefore) {
            agent.config.model = modelAfter;
          }
        }
        this.storeOptionsPatch({ agent, patch: { ...patch, ...ended } });
        this.updateEffectiveOptions({ agent, sent, reported: ended });
        this.touchUpdatedAt(agent);
        this.emitState(agent);
      }),
    );
  }

  /** The config as the opened session left it: its own difference from the options it was given. */
  private withOpenedOptions(input: {
    config: AgentSessionConfig;
    session: AgentSession;
  }): AgentSessionConfig {
    const { config } = input;
    const opened = input.session.openOptionsPatch;
    if (!opened || Object.keys(opened).length === 0) return config;
    const own = applyProviderOptionsPatch({ options: config.providerOptions, patch: opened });
    return { ...config, providerOptions: Object.keys(own).length > 0 ? own : undefined };
  }

  private storeOptionsPatch(input: { agent: ManagedAgent; patch: ProviderOptionsPatch }): void {
    const { agent } = input;
    const own = applyProviderOptionsPatch({
      options: agent.config.providerOptions,
      patch: input.patch,
    });
    agent.config.providerOptions = Object.keys(own).length > 0 ? own : undefined;
  }

  /**
   * What the running session has: the options it opened with, moved only by what an apply sent
   * it (defaults merged in, `null` where a removal left nothing) and by what the provider reports
   * back. The agent's own stored options keep only the raw patch.
   */
  private updateEffectiveOptions(input: {
    agent: ManagedAgent;
    sent: ProviderOptionsPatch;
    reported: ProviderOptionsPatch;
  }): void {
    input.agent.effectiveOptions = applyProviderOptionsPatch({
      options: input.agent.effectiveOptions,
      patch: { ...input.sent, ...input.reported },
    });
  }

  /**
   * Defaults merge into what the session was given; what it reports it ended up with comes
   * after, so an option it dropped does not come back from a default.
   */
  private openedEffectiveOptions(input: {
    session: AgentSession;
    launchedOptions: ProviderOptions;
  }): ProviderOptions {
    return applyProviderOptionsPatch({
      options: input.launchedOptions,
      patch: input.session.openOptionsPatch ?? {},
    });
  }

  /** The options a client opens with: its own defaults merged under the agent's. */
  private launchOptionsFor(input: {
    client: AgentClient;
    own: ProviderOptions | undefined;
  }): ProviderOptions {
    return input.client.effectiveOptions?.(input.own) ?? input.own ?? {};
  }

  /**
   * What an agent of this provider runs with, given its own options: the defaults under them.
   * Stored records are read through here before they are reopened, so the legacy conversion
   * runs here too; a record converted on open passes through unchanged. A legacy value the
   * conversion cannot read stays as stored: this describes the record, and opening or changing
   * the agent is what rejects the value.
   */
  effectiveOptionsFor(provider: AgentProvider, own: ProviderOptions | undefined): ProviderOptions {
    const client = this.clients.get(provider);
    const converted = this.convertStoredOptions(provider, own);
    return client ? this.launchOptionsFor({ client, own: converted }) : (converted ?? {});
  }

  private convertStoredOptions(
    provider: AgentProvider,
    own: ProviderOptions | undefined,
  ): ProviderOptions | undefined {
    try {
      return this.convertLegacyOptions(provider, own);
    } catch (error) {
      if (error instanceof MalformedLegacyOptionError) return own;
      throw error;
    }
  }

  async setTitle(agentId: string, title: string): Promise<void> {
    const agent = this.requireAgent(agentId);
    const normalizedTitle = title.trim();
    if (!normalizedTitle) {
      return;
    }
    if (
      this.agentsAwaitingInitialSnapshotPersist.has(agent.id) &&
      this.registry &&
      (await this.registry.get(agent.id)) === null
    ) {
      return;
    }
    this.touchUpdatedAt(agent);
    await this.persistSnapshot(agent, { title: normalizedTitle });
    this.emitState(agent, { persist: false });
  }

  async setLabels(agentId: string, labels: Record<string, string>): Promise<void> {
    // Clients reach this method; routing state is not theirs to write.
    labels = stripRoutingLabels(labels);
    this.noteChatVisibilityDemand(agentId, labels);
    if (
      labels["lyre.keys.autoFailover"] === "false" ||
      Object.hasOwn(labels, "lyre.keys.selection") ||
      Object.hasOwn(labels, "lyre.keys.order")
    )
      this.accountSwitch.retireAccountContinuation(agentId);
    await this.updateLabels(agentId, () => labels);
  }

  /** Derive metadata while holding the existing per-agent lifecycle lock. */
  async updateLabels(
    agentId: string,
    update: (labels: Readonly<Record<string, string>>) => Record<string, string>,
  ): Promise<void> {
    await this.runLifecycleMutation(agentId, async () => {
      const agent = this.requireAgent(agentId);
      const patch = update({ ...agent.labels });
      const selection = getAutomaticKeySelection(patch);
      if (selection) {
        patch["lyre.keys.selection"] = JSON.stringify(
          reconcileConnectionSwitchingSelection(
            getAutomaticKeySelection(agent.labels),
            selection,
            Array.from(this.providerDefinitions.entries()).map(([id, definition]) => ({
              id,
              directKeySource: definition.directKeySource,
              cliAccountSource: definition.cliAccountSource,
              cliAccountService: definition.cliAccountService,
            })),
          ),
        );
      }
      await this.writeLabels(agent.id, patch);
    });
  }

  /** Applies a plugin-metadata patch (null removes a key) and returns the stored result. */
  async setMetadata(
    agentId: string,
    patch: Record<string, JsonValue | null>,
  ): Promise<AgentMetadata> {
    return this.runLifecycleMutation(agentId, async () => {
      const liveAgent = this.agents.get(agentId);
      if (liveAgent) {
        liveAgent.metadata = applyRecordPatch<JsonValue>(liveAgent.metadata, patch);
        this.touchUpdatedAt(liveAgent);
        await this.persistSnapshot(liveAgent);
        this.emitState(liveAgent, { persist: false });
        return liveAgent.metadata;
      }
      const record = await this.writeStoredMetadata(agentId, { metadata: patch });
      if (!record.internal) this.dispatchStoredAgentState(record);
      return record.metadata;
    });
  }

  private async writeLabels(agentId: string, patch: AgentLabelPatch): Promise<WriteLabelsResult> {
    const liveAgent = this.agents.get(agentId);
    if (liveAgent) {
      liveAgent.labels = applyRecordPatch(liveAgent.labels, patch);
      this.touchUpdatedAt(liveAgent);
      await this.persistSnapshot(liveAgent);
      this.emitState(liveAgent, { persist: false });
      const record = this.registry ? await this.registry.get(agentId) : null;
      return { record, live: true };
    }

    const nextRecord = await this.writeStoredMetadata(agentId, { labels: patch });
    return { record: nextRecord, live: false };
  }

  private async writeStoredMetadata(
    agentId: string,
    patch: AgentMetadataPatch,
  ): Promise<StoredAgentRecord> {
    const registry = this.requireRegistry();
    const record = await registry.get(agentId);
    if (!record) {
      throw new Error(`Agent not found: ${agentId}`);
    }

    const nextRecord = {
      ...record,
      ...(patch.title ? { title: patch.title } : {}),
      ...(patch.labels ? { labels: applyRecordPatch(record.labels, patch.labels) } : {}),
      ...(patch.metadata ? { metadata: applyRecordPatch(record.metadata, patch.metadata) } : {}),
      updatedAt: this.nextStoredUpdatedAt(record),
    };
    await registry.upsert(nextRecord);
    return nextRecord;
  }

  async detachAgent(agentId: string): Promise<{
    record: StoredAgentRecord;
    live: boolean;
    previousParentAgentId: string | null;
  }> {
    return this.runLifecycleMutation(agentId, () => this.detachAgentUnlocked(agentId));
  }

  private async detachAgentUnlocked(agentId: string): Promise<{
    record: StoredAgentRecord;
    live: boolean;
    previousParentAgentId: string | null;
  }> {
    const registry = this.requireRegistry();
    const liveAgent = this.agents.get(agentId);
    if (liveAgent) {
      const previousParentAgentId = getParentAgentIdFromLabels(liveAgent.labels);
      if (!previousParentAgentId) {
        await this.persistSnapshot(liveAgent);
        const record = await registry.get(agentId);
        if (!record) {
          throw new Error(`Agent not found in storage after detach: ${agentId}`);
        }
        return { record, live: true, previousParentAgentId: null };
      }

      const { record } = await this.writeLabels(agentId, detachedAgentLabelPatch(liveAgent.labels));
      if (!record) {
        throw new Error(`Agent not found in storage after detach: ${agentId}`);
      }
      return { record, live: true, previousParentAgentId };
    }

    const record = await registry.get(agentId);
    if (!record) {
      throw new Error(`Agent not found: ${agentId}`);
    }
    const previousParentAgentId = getParentAgentIdFromLabels(record.labels);
    if (!previousParentAgentId) {
      return { record, live: false, previousParentAgentId: null };
    }

    const result = await this.writeLabels(agentId, detachedAgentLabelPatch(record.labels));
    if (!result.record) {
      throw new Error(`Agent not found in storage after detach: ${agentId}`);
    }
    return { record: result.record, live: false, previousParentAgentId };
  }

  notifyAgentState(agentId: string): void {
    const agent = this.agents.get(agentId);
    if (!agent || agent.internal) {
      return;
    }
    this.touchUpdatedAt(agent);
    this.emitState(agent);
  }

  async clearAgentAttention(agentId: string): Promise<void> {
    return this.runLifecycleMutation(agentId, () => this.clearAgentAttentionUnlocked(agentId));
  }

  private async clearAgentAttentionUnlocked(agentId: string): Promise<void> {
    const agent = this.agents.get(agentId);
    if (agent) {
      if (agent.attention.requiresAttention) {
        if ((await this.registry?.get(agentId))?.archivedAt) {
          return;
        }
        agent.attention = { requiresAttention: false };
        await this.persistSnapshot(agent);
        this.emitState(agent, { persist: false });
      }
      return;
    }

    const registry = this.requireRegistry();
    const record = await registry.get(agentId);
    if (!record || record.internal || record.archivedAt || record.requiresAttention !== true) {
      return;
    }
    const nextRecord: StoredAgentRecord = {
      ...record,
      updatedAt: this.nextStoredUpdatedAt(record),
      requiresAttention: false,
      attentionReason: null,
      attentionTimestamp: null,
    };
    await registry.upsert(nextRecord);
    this.dispatchStoredAgentState(nextRecord);
  }

  /**
   * Activity "Needs your input" plus one Owner push for a Bot waiting in its browser. The fixed
   * host notice is deliberately generic: the request's own reason may contain page content.
   * Raises once per open request; an existing permission attention is left alone.
   */
  async raiseBotBrowserHelpAttention(agentId: string): Promise<void> {
    const agent = this.agents.get(agentId);
    if (!agent || !raisesAttention(agent)) return;
    if (agent.attention.requiresAttention && agent.attention.attentionReason === "permission")
      return;
    agent.attention = {
      requiresAttention: true,
      attentionReason: "permission",
      attentionTimestamp: new Date(),
    };
    await this.persistSnapshot(agent);
    this.emitState(agent, { persist: false });
    this.broadcastAgentAttention(agent, "permission", undefined, {
      title: "A Bot needs your help",
      body: "Open the Bot's browser to take over.",
    });
  }

  /**
   * One host-written notification for a chat, with no change to its unread or attention state.
   * It goes through the same presence plan, user preferences and workspace mutes as every other
   * attention event: `error` for something the person should look at, `finished` for news.
   * The text is fixed by the host and never carries message content.
   */
  announceAttention(
    agentId: string,
    reason: "finished" | "error",
    notice: { title: string; body: string },
  ): void {
    const agent = this.agents.get(agentId);
    if (!agent) return;
    this.broadcastAgentAttention(agent, reason, undefined, notice);
  }

  /** Clears the browser-help attention only: a real pending permission keeps its own attention. */
  async clearBotBrowserHelpAttention(agentId: string): Promise<void> {
    const agent = this.agents.get(agentId);
    if (!agent || agent.pendingPermissions.size > 0) return;
    if (!agent.attention.requiresAttention || agent.attention.attentionReason !== "permission")
      return;
    agent.attention = { requiresAttention: false };
    await this.persistSnapshot(agent);
    this.emitState(agent, { persist: false });
  }

  /** Ordered responsibility outboxes use one durable last-delivery fence per record. */
  async raiseSongResponsibilityAttention(
    agentId: string,
    input: {
      responsibilityId: string;
      updateId: string;
      assertAdmissionCurrent(): Promise<void>;
      assertCurrent(): void;
    },
  ): Promise<void> {
    const original = this.requireAgent(agentId);
    await input.assertAdmissionCurrent();
    input.assertCurrent();
    if (this.agents.get(agentId) !== original) throw new Error("SONG_RESPONSIBILITY_STALE");
    const key =
      "lyre.song.attention." + createHash("sha256").update(input.responsibilityId).digest("hex");
    if (original.labels[key] === input.updateId) return;
    const previousLabel = original.labels[key];
    const previousAttention = original.attention;
    const pendingAttention: typeof original.attention = {
      requiresAttention: true,
      attentionReason: "finished",
      attentionTimestamp: new Date(),
    };
    const assertCurrent = input.assertCurrent;
    const check = () => {
      assertCurrent.call(input);
      if (this.agents.get(agentId) !== original || original.internal)
        throw new Error("SONG_RESPONSIBILITY_STALE");
    };
    await this.requireRegistry().applySnapshot(original, {
      guardedAttention: {
        labelKey: key,
        labelValue: input.updateId,
        attention: pendingAttention,
        assertCurrent: check,
        committed: () => {
          // Only committed fields enter live state; queued ordinary snapshots run
          // after this publication. Preserve concurrent unrelated/explicit changes.
          if (original.labels[key] === previousLabel)
            original.labels = { ...original.labels, [key]: input.updateId };
          if (original.attention === previousAttention) original.attention = pendingAttention;
        },
      },
    });
    await input.assertAdmissionCurrent();
    input.assertCurrent();
    if (this.agents.get(agentId) !== original) throw new Error("SONG_RESPONSIBILITY_STALE");
    this.emitState(original, { persist: false });
    this.broadcastAgentAttention(original, "finished");
  }

  async markAgentUnread(agentId: string): Promise<void> {
    const liveAgent = this.agents.get(agentId);
    if (liveAgent) {
      const attentionReason = unreadAttentionReason(liveAgent.lifecycle);
      const hasPendingPermissions = liveAgent.pendingPermissions.size > 0;
      const canMarkUnread =
        attentionReason && !liveAgent.attention.requiresAttention && !hasPendingPermissions;
      if (!canMarkUnread) {
        throw new Error(`Agent is no longer settled and read: ${agentId}`);
      }
      liveAgent.attention = {
        requiresAttention: true,
        attentionReason,
        attentionTimestamp: new Date(),
      };
      await this.persistSnapshot(liveAgent);
      this.emitState(liveAgent, { persist: false });
      return;
    }

    const registry = this.requireRegistry();
    const record = await registry.get(agentId);
    const attentionReason = record?.lastStatus ? unreadAttentionReason(record.lastStatus) : null;
    const canMarkUnread =
      record && !record.internal && !record.archivedAt && !record.requiresAttention;
    if (!canMarkUnread || !attentionReason) {
      throw new Error(`Agent is no longer settled and read: ${agentId}`);
    }
    const updatedAt = this.nextStoredUpdatedAt(record);
    const nextRecord: StoredAgentRecord = {
      ...record,
      updatedAt,
      requiresAttention: true,
      attentionReason,
      attentionTimestamp: updatedAt,
    };
    await registry.upsert(nextRecord);
    this.dispatchStoredAgentState(nextRecord);
  }

  async archiveSnapshot(agentId: string, archivedAt: string): Promise<StoredAgentRecord> {
    return this.runLifecycleMutation(agentId, () =>
      this.archiveSnapshotUnlocked(agentId, archivedAt),
    );
  }

  private async archiveSnapshotUnlocked(
    agentId: string,
    archivedAt: string,
  ): Promise<StoredAgentRecord> {
    const registry = this.requireRegistry();
    // A stored-only archive can have waited behind a persisted resume. Reuse the
    // live archive transition so its newly acquired runtime is closed as well.
    if (this.agents.has(agentId)) {
      await this.archiveAgentUnlocked(agentId, archivedAt);
      const archivedRecord = await registry.get(agentId);
      if (!archivedRecord) throw new Error(`Agent not found: ${agentId}`);
      return archivedRecord;
    }

    const record = await registry.get(agentId);
    if (!record) {
      throw new Error(`Agent not found: ${agentId}`);
    }

    // Archiving is the agent's latest change, as markRecordArchived records it for a loaded agent.
    const nextRecord = await this.persistArchivedRecord(record, {
      archivedAt,
      updatedAt: archivedAt,
    });

    await this.syncNativeArchiveState(record.provider, record.persistence, "archive");

    this.discardRetainedAgentState(agentId);
    if (!nextRecord.internal) this.dispatchStoredAgentState(nextRecord);

    await this.fireAgentArchived(agentId);
    await this.cascadeArchiveChildren(nextRecord);

    return nextRecord;
  }

  async unarchiveSnapshot(
    agentId: string,
    updates?: { workspaceId?: string; labels?: AgentLabelPatch },
  ): Promise<boolean> {
    return this.runLifecycleMutation(agentId, () =>
      this.unarchiveSnapshotUnlocked(agentId, updates),
    );
  }

  private async unarchiveSnapshotUnlocked(
    agentId: string,
    updates?: { workspaceId?: string; labels?: AgentLabelPatch },
  ): Promise<boolean> {
    const registry = this.requireRegistry();
    const record = await registry.get(agentId);
    if (!record || !record.archivedAt) {
      return false;
    }

    // Close and native restore share the lifecycle lane with persisted resume.
    // No new history or interactive runtime can acquire the writer between them.
    // Defer state emission across the close so closing an archived history runtime
    // does not broadcast a spurious archived removal before the unarchived snapshot lands.
    const closedAgent = this.agents.has(agentId)
      ? await this.closeAgentRuntime(agentId, undefined, { emitState: false })
      : null;

    let nextRecord: StoredAgentRecord;
    try {
      await this.syncNativeArchiveState(record.provider, record.persistence, "restore");

      nextRecord = {
        ...record,
        ...(updates?.workspaceId ? { workspaceId: updates.workspaceId } : {}),
        ...(updates?.labels ? { labels: applyRecordPatch(record.labels, updates.labels) } : {}),
        archivedAt: null,
        updatedAt: new Date().toISOString(),
      };
      await registry.upsert(nextRecord);
    } catch (error) {
      if (closedAgent) {
        this.emitState(closedAgent, { persist: false });
      }
      throw error;
    }

    if (this.getAgent(agentId)) {
      this.notifyAgentState(agentId);
    } else if (!nextRecord.internal) {
      // Same publication archiveSnapshot makes, so a stored-only agent reappears for every client.
      this.dispatchStoredAgentState(nextRecord);
    }
    return true;
  }

  async unarchiveSnapshotByHandle(handle: AgentPersistenceHandle): Promise<void> {
    const registry = this.requireRegistry();
    // Restoring an archived provider session is an explicit recovery operation.
    const records = await registry.listAll();
    const matched = records.find(
      (record) =>
        record.persistence?.provider === handle.provider &&
        record.persistence?.sessionId === handle.sessionId,
    );
    if (!matched) {
      return;
    }

    await this.unarchiveSnapshot(matched.id);
  }

  async updateAgentMetadata(
    agentId: string,
    updates: {
      title?: string;
      labels?: Record<string, string>;
    },
  ): Promise<void> {
    this.noteChatVisibilityDemand(agentId, updates.labels);
    await this.runLifecycleMutation(agentId, () =>
      this.updateAgentMetadataUnlocked(agentId, updates),
    );
    if (updates.labels)
      for (const listener of this.labelWriteListeners) listener(agentId, updates.labels);
  }

  private noteChatVisibilityDemand(agentId: string, labels?: Record<string, string>): void {
    if (
      labels &&
      Object.keys(labels).some(
        (key) => key === "lyre.chat.visibility" || key.startsWith("paseo.open-agent-tab."),
      )
    )
      this.noteAgentActivity(agentId);
  }

  private async updateAgentMetadataUnlocked(
    agentId: string,
    updates: {
      title?: string;
      labels?: Record<string, string>;
    },
  ): Promise<void> {
    const liveAgent = this.getAgent(agentId);
    if (liveAgent) {
      if (updates.title) {
        await this.setTitle(agentId, updates.title);
      }
      if (updates.labels) {
        await this.writeLabels(agentId, updates.labels);
      }
      return;
    }

    await this.writeStoredMetadata(agentId, updates);
  }

  private async runLifecycleMutation<T>(agentId: string, mutation: () => Promise<T>): Promise<T> {
    // Parent cascade classifies a child inside the same lane used by open-tab
    // label writes, so a received ownership update cannot be overtaken.
    const previous = this.lifecycleMutationTails.get(agentId) ?? Promise.resolve();
    const result = previous.catch(() => undefined).then(mutation);
    const tail = result.then(
      () => undefined,
      () => undefined,
    );
    this.lifecycleMutationTails.set(agentId, tail);
    void tail.finally(() => {
      if (this.lifecycleMutationTails.get(agentId) === tail) {
        this.lifecycleMutationTails.delete(agentId);
      }
    });
    return result;
  }

  async inspectNativeReview(
    agentId: string,
    actor: object,
    assertCanRun: () => void,
  ): Promise<string | null> {
    assertCanRun();
    // Do not wake an unloaded or history-only runtime for capability inspection.
    const agent = this.agents.get(agentId);
    if (!agent || this.historySessions.has(agent.session) || this.collectingRuntimes.has(agentId))
      return null;
    const session = agent.session;
    if (
      !session.inspectNativeReview ||
      this.hasInFlightRun(agentId) ||
      session.getPendingPermissions().length
    )
      return null;
    const configuration = JSON.stringify(agent.config);
    const native = await session.inspectNativeReview();
    assertCanRun();
    if (
      !native ||
      this.agents.get(agentId) !== agent ||
      agent.session !== session ||
      JSON.stringify(agent.config) !== configuration ||
      this.hasInFlightRun(agentId)
    )
      return null;
    return this.nativeReviewClaims.issue(actor, { agentId, agent, session, configuration, native });
  }

  async startNativeReview(input: {
    agentId: string;
    actor: object;
    token: string;
    target: NativeReviewTarget;
    source?: import("@getpaseo/protocol/provider-workbench").NativeReviewSource;
    assertCanRun: () => void;
    assertAdmissionCurrent: () => Promise<void>;
  }): Promise<string> {
    const target = NativeReviewTargetSchema.parse(input.target);
    input.assertCanRun();
    const claim = this.nativeReviewClaims.consume<{
      agentId: string;
      agent: LiveManagedAgent;
      session: AgentSession;
      configuration: string;
      native: NativeReviewBinding;
    }>(input.actor, input.token);
    const assertCurrent = () => {
      input.assertCanRun();
      if (
        claim.agentId !== input.agentId ||
        this.agents.get(input.agentId) !== claim.agent ||
        claim.agent.session !== claim.session ||
        JSON.stringify(claim.agent.config) !== claim.configuration
      )
        throw new Error("NATIVE_REVIEW_REFRESH_REQUIRED");
    };
    assertCurrent();
    if (this.hasInFlightRun(input.agentId) || claim.session.getPendingPermissions().length)
      throw new Error("NATIVE_REVIEW_BUSY");
    const stream = this.streamAgent(input.agentId, "", {
      nativeReview: { ...claim.native, target, ...(input.source ? { source: input.source } : {}) },
      assertCanRun: assertCurrent,
      assertAdmissionCurrent: async () => {
        await input.assertAdmissionCurrent();
        assertCurrent();
      },
    });
    const first = await stream.next();
    if (first.done || first.value.type !== "turn_started" || !first.value.turnId)
      throw new Error("NATIVE_REVIEW_START_UNKNOWN");
    // Existing manager ingestion owns canonical events, persistence, Stop and disposal.
    // Continue consuming the existing run stream, never create a second provider loop.
    this.trackBackgroundTask(
      (async () => {
        try {
          for await (const _event of stream) {
            /* canonical ingestion already owns events */
          }
        } catch {
          /* the owning run publishes its real failure; never replay review */
        }
      })(),
    );
    return first.value.turnId;
  }

  async runAgent(
    agentId: string,
    prompt: AgentPromptInput,
    options?: AgentPromptSubmissionOptions,
  ): Promise<AgentRunResult> {
    try {
      return await this.runAgentOnce(agentId, prompt, options);
    } catch (error) {
      if (!isStaleProviderSessionError(error)) {
        throw error;
      }
      this.logger.info(
        { agentId, err: error },
        "Provider session went stale during runAgent; reopening from persistence",
      );
      await this.reloadAgentSession(agentId);
      return await this.runAgentOnce(agentId, prompt, options);
    }
  }

  private async runAgentOnce(
    agentId: string,
    prompt: AgentPromptInput,
    options?: AgentPromptSubmissionOptions,
  ): Promise<AgentRunResult> {
    const events = this.streamAgent(agentId, prompt, options);
    const timeline: AgentTimelineItem[] = [];
    let finalText = "";
    let usage: AgentUsage | undefined;
    let canceled = false;

    for await (const event of events) {
      if (event.type === "timeline") {
        timeline.push(event.item);
      } else if (event.type === "turn_completed") {
        usage = event.usage;
      } else if (event.type === "turn_failed") {
        throw new Error(this.formatTurnFailedMessage(event));
      } else if (event.type === "turn_canceled") {
        canceled = true;
      }
    }

    finalText = this.getLastAssistantMessageFromTimeline(timeline) ?? "";

    const agent = this.requireAgent(agentId);
    const sessionId = agent.persistence?.sessionId;
    if (!sessionId) {
      throw new Error(`Agent ${agentId} has no persistence.sessionId after run completed`);
    }
    return {
      sessionId,
      finalText,
      usage,
      timeline,
      canceled,
    };
  }

  /**
   * Try to run a prompt out-of-band — i.e. without allocating a foreground turn
   * and without canceling any active turn. Returns true when the session
   * accepted the prompt as a side-effect command (e.g. /goal pause). Events
   * emitted by the handler flow through dispatchStream so they persist and
   * broadcast like normal timeline events.
   */
  async setAgentGoalMode(
    agentId: string,
    input: AgentGoalModeChange,
    assertCanChange: () => Promise<void>,
  ): Promise<void> {
    await assertCanChange();
    if (input.mode === "manager" && !this.isManagerCoordinator(agentId))
      throw new ManagerError("MANAGER_PROVIDER_UNSUPPORTED");
    const agent = await this.ensureInteractiveSession(agentId);
    await assertCanChange();
    if (
      agent.managedGoal &&
      !hasNativeGoalRuntime(agent.runtimeInfo) &&
      !agent.nativeGoalCommands
    ) {
      await this.managedGoals.changeMode(agentId, input, assertCanChange);
      return;
    }
    if (!agent.session.setGoalMode) throw new Error("AGENT_GOAL_MODE_UNSUPPORTED");
    await agent.session.setGoalMode(input, assertCanChange);
    await assertCanChange();
  }

  tryRunOutOfBand(
    agentId: string,
    prompt: AgentPromptInput,
    options?: AgentPromptSubmissionOptions,
    onAccepted?: () => void,
  ): Promise<boolean> {
    // Stopping commands must stay reachable while cloud or Music admission is closed.
    const message = typeof prompt === "string" ? parseAgentMessage(prompt) : null;
    const command = parseManagedGoalCommand(message?.source ? message.text : prompt);
    const stopping = Boolean(command && ["pause", "clear", "usage"].includes(command.kind));
    if (!stopping) this.cloudRuntimeAdmissionGuard?.();
    return this.runOutOfBandAfterAdmission(agentId, prompt, options, stopping, onAccepted);
  }

  /** A Manager prompt is only ever admitted for a chat that holds the Manager role. */
  private assertManagerPromptAdmitted(agentId: string, options?: AgentRunOptions): void {
    if (options?.taskMode === "manager" && !this.isManagerCoordinator(agentId))
      throw new ManagerError("MANAGER_PROVIDER_UNSUPPORTED");
  }

  private async runOutOfBandAfterAdmission(
    agentId: string,
    prompt: AgentPromptInput,
    options?: AgentPromptSubmissionOptions,
    stopping = false,
    onAccepted?: () => void,
  ): Promise<boolean> {
    if (!stopping) await this.songTurnAdmission?.assertRunning(agentId);
    options?.assertCanRun?.();
    this.assertManagerPromptAdmitted(agentId, options);
    // Image bytes must pass host validation and consent; a side-effect command never carries them.
    if (hasPromptImages(prompt)) return false;
    this.noteAgentActivity(agentId);
    const agent = await this.findOutOfBandRecipient(agentId);
    if (!agent) return false;
    // Providers parse slash commands from the raw text, so a command another agent sent
    // must reach them without its sender envelope.
    const agentMessage = typeof prompt === "string" ? parseAgentMessage(prompt) : null;
    const commandPrompt = agentMessage?.source ? agentMessage.text : prompt;
    const providerHandler = agent.session.tryHandleOutOfBand?.(commandPrompt, {
      taskMode: options?.taskMode,
    });
    if (!providerHandler && parseManagedGoalCommand(commandPrompt) && agent.nativeGoalCommands)
      return false;
    const handler = providerHandler ?? this.managedGoals.command(agentId, commandPrompt, options);
    if (!handler) {
      return false;
    }
    this.accountSwitch.retireAccountContinuation(agentId);
    onAccepted?.();
    this.touchUpdatedAt(agent);
    if (options?.clientMessageId) {
      this.recordSubmittedPrompt(agent, prompt, options.clientMessageId, "accepted");
      this.emitState(agent);
    }
    const dispatch = (event: AgentStreamEvent): void => {
      // Persist timeline items so they show up in fetchAgentTimeline; broadcast
      // for live subscribers. Other event types are broadcast only.
      if (event.type === "timeline") {
        this.touchUpdatedAt(agent);
        const row = this.recordTimeline(agent.id, event.item);
        this.dispatchStream(agent.id, event, {
          seq: row.seq,
          epoch: this.timelineStore.getEpoch(agent.id),
          timestamp: row.timestamp,
        });
        return;
      }
      this.dispatchStream(agent.id, event, { timestamp: new Date().toISOString() });
    };
    void this.runForegroundMutation(agentId, async () => {
      try {
        await handler.run({ emit: dispatch });
      } catch (error) {
        const text = error instanceof Error ? error.message : "Out-of-band command failed";
        dispatch({
          type: "timeline",
          provider: agent.provider,
          item: { type: "assistant_message", text: `[Error] ${text}` },
        });
      }
    });
    return true;
  }

  private async findOutOfBandRecipient(agentId: string): Promise<ActiveManagedAgent | null> {
    const live = this.agents.get(agentId);
    const collecting = this.collectingRuntimes.has(agentId);
    if (live?.session && !collecting && !this.historySessions.has(live.session)) {
      return live;
    }
    if (collecting || !live) {
      await this.waitForAgentClose(agentId);
      const storage = this.requireRegistry();
      // Normal dispatch owns unarchiving. Decline without loading archived history.
      if ((await storage.get(agentId))?.archivedAt) return null;
      await ensureAgentLoaded(agentId, {
        agentManager: this,
        agentStorage: storage,
        logger: this.logger,
      });
    }
    return this.runLifecycleMutation(agentId, async () => {
      const record = await this.registry?.get(agentId);
      // Restore closes any history session. Normal dispatch can reopen the stored agent.
      if (record && (record.archivedAt || !this.agents.get(agentId)?.session)) return null;
      return this.upgradeHistorySessionUnlocked(this.requireSessionAgent(agentId));
    });
  }

  async appendTimelineItem(
    agentId: string,
    item: AgentTimelineItem,
  ): Promise<{ seq: number; epoch: string }> {
    const agent = this.requireAgent(agentId);
    item = limitAgentTimelineItemContent(item);
    this.touchUpdatedAt(agent);
    const row = this.recordTimeline(agentId, item);
    this.dispatchStream(
      agentId,
      {
        type: "timeline",
        item,
        provider: agent.provider,
      },
      {
        seq: row.seq,
        epoch: this.timelineStore.getEpoch(agentId),
        timestamp: row.timestamp,
      },
    );
    await this.persistSnapshot(agent);
    return { seq: row.seq, epoch: this.timelineStore.getEpoch(agentId) };
  }

  async emitLiveTimelineItem(agentId: string, item: AgentTimelineItem): Promise<void> {
    const agent = this.requireAgent(agentId);
    this.touchUpdatedAt(agent);
    this.dispatchStream(agentId, {
      type: "timeline",
      item,
      provider: agent.provider,
    });
  }

  private async startPendingForegroundTurn(params: {
    agent: ActiveManagedAgent;
    agentId: string;
    pendingRun: PendingForegroundRun;
    prompt: AgentPromptInput;
    options?: AgentPromptSubmissionOptions;
    accountContinuation?: AccountContinuation;
    promptStart?: ForegroundPromptStart;
  }): Promise<string | null> {
    this.cloudRuntimeAdmissionGuard?.();
    const { agent, agentId, pendingRun, prompt, options, promptStart } = params;
    if (promptStart?.admit?.() === false) {
      this.runs.settleForegroundRun(agentId, pendingRun.token);
      return null;
    }
    const attempt: { providerTurnAttempted: boolean; harness?: { finalize?(): unknown } } = {
      providerTurnAttempted: false,
    };
    try {
      this.assertAcceptingAgentRegistrations();
      options?.assertCanRun?.();
      assertManagerTaskMode(options, agent.config.managerCoordinator);
      const validated = hasPromptImages(prompt)
        ? await this.validateImagePrompt(prompt, options, agentId)
        : prompt;
      if (pendingRun.settled || this.agents.get(agentId) !== agent)
        throw new ImageInputError("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
      options?.assertCanRun?.();
      const admitted = { ...params, prompt: validated };
      const result = hasPromptImages(validated)
        ? await this.withImageInputLease(agent, validated, options, async (providerOptions) => {
            const started = await this.startAdmittedProviderTurn(
              admitted,
              attempt,
              providerOptions,
            );
            return { result: started, turnId: started.turnId };
          })
        : await this.startAdmittedProviderTurn(admitted, attempt);
      if (pendingRun.settled) {
        throw new Error(`Agent ${agentId} run was canceled before its turn started`);
      }
      return result.turnId;
    } catch (error) {
      await Promise.resolve()
        .then(() => attempt.harness?.finalize?.())
        .catch(() => {});
      finishMultitaskTeam(this, agentId, pendingRun.token);
      if (error instanceof AgentTurnStartCanceledError) {
        if (!pendingRun.settled) {
          if (options?.clientMessageId) {
            this.recordSubmittedPrompt(agent, prompt, options.clientMessageId, "rejected", {
              messageId: options.clientMessageId,
            });
          }
          await this.handleStreamEvent(agent, {
            type: "turn_canceled",
            provider: agent.provider,
            reason: "interrupted",
          });
          this.finalizeForegroundTurn(agent);
          this.runs.settleForegroundRun(agentId, pendingRun.token);
        }
        return null;
      }
      if (await this.refuseSettledGoalStart(params, attempt.providerTurnAttempted)) throw error;
      await this.rejectManagedGoalStart(params);
      if (error instanceof NativeReviewStartUnknown)
        return this.failUnknownNativeStart(params, error);
      const unknownImage =
        error instanceof Error ? this.imageInputUnknownErrors.get(error) : undefined;
      if (unknownImage && error instanceof Error) {
        this.imageInputUnknownErrors.delete(error);
        if (unknownImage.session !== agent.session) throw error;
        return this.failUnknownNativeStart(
          params,
          Object.assign(error, { turnId: unknownImage.turnId }),
        );
      }
      if (pendingRun.settled) {
        throw error;
      }
      if (isStaleProviderSessionError(error)) {
        this.runs.settleForegroundStart(pendingRun, {
          status: "failed",
          error: error.message,
          stale: true,
        });
        agent.pendingReplacement = false;
        if (!agent.activeForegroundTurnId) agent.lifecycle = "idle";
        this.runs.settleForegroundRun(agentId, pendingRun.token);
        this.systemNotifications.wake(agentId);
        throw error;
      }
      agent.pendingReplacement = false;
      const errorMsg = error instanceof Error ? error.message : "Failed to start turn";
      if (attempt.providerTurnAttempted)
        this.accountSwitch.rememberAccountStartFailure(
          params,
          errorMsg,
          readThrownLimitSignal(error),
        );
      this.runs.settleForegroundStart(pendingRun, { status: "failed", error: errorMsg });
      try {
        // A terminal rejection belongs after the submitted prompt even though no provider turn exists.
        if (options?.clientMessageId) {
          this.recordSubmittedPrompt(agent, prompt, options.clientMessageId, "rejected", {
            messageId: options.clientMessageId,
            taskMode: options.taskMode,
          });
        }
        await this.handleStreamEvent(agent, {
          type: "turn_failed",
          provider: agent.provider,
          error: errorMsg,
        });
        this.finalizeForegroundTurn(agent);
      } finally {
        // A steer waiting on this start is released only once the run is cleared.
        this.runs.settleForegroundRun(agentId, pendingRun.token);
      }
      throw error;
    }
  }

  /**
   * The host admission fences around the provider's startTurn: Song prompt preparation, the
   * authorization rechecks the host stamped on the run, and run-evidence capture.
   */
  private startAdmittedProviderTurn(
    params: Parameters<AgentManager["startPendingForegroundTurn"]>[0],
    attempt: { providerTurnAttempted: boolean; harness?: { finalize?(): unknown } },
    providerOptions: AgentRunOptions | undefined = providerRunOptions(params.options),
  ): Promise<{ turnId: string }> {
    const { agent, pendingRun, prompt, options } = params;
    const hostAdmitted =
      Boolean(options?.assertAdmissionCurrent) ||
      Boolean(options?.resolveHarnessExperiment) ||
      Boolean(this.runEvidenceAdmission) ||
      Boolean(this.authorizeManagedGoal) ||
      (Boolean(this.songTurnAdmission) && !options?.nativeReview);
    // Both are recorded for every foreground turn, host-admitted or not: the Multitask team that
    // this turn's workers join, and the origin its delegated managed work is attributed to.
    if (options?.taskMode === "multitask" && !options.multitaskWorkerFollowup) {
      beginMultitaskTeam(this, agent.id, pendingRun.token, submittedPromptText(prompt));
    }
    if (!hostAdmitted) {
      // No host fence to wait on: hand the provider's own promise straight back.
      attempt.providerTurnAttempted = true;
      return agent.session.startTurn(prompt, providerOptions);
    }
    const start = async () => {
      const evidenceSession = agent.session;
      this.assertAcceptingAgentRegistrations();
      // Project consent is resolved once per foreground turn and re-proved before dispatch.
      const harnessAdmission = admitHarnessExperiment(
        options,
        this.supportsHarnessExperiments(agent.provider),
      );
      const harnessExperiment = harnessAdmission ? await harnessAdmission : undefined;
      attempt.harness = harnessExperiment;
      this.assertPendingHarnessRunCurrent(params.agentId, agent, pendingRun, options);
      if (harnessExperiment) {
        await harnessExperiment.assertCurrent();
        this.assertAcceptingAgentRegistrations();
        this.assertPendingHarnessRunCurrent(params.agentId, agent, pendingRun, options);
      }
      const goalPrompt = options?.nativeReview
        ? prompt
        : this.managedGoals.prepare(params.agentId, pendingRun.token, prompt, options);
      // A native review is an operation on the inspected runtime, never a Song prompt.
      const turnPrompt = options?.nativeReview
        ? prompt
        : await this.prepareSongForegroundPrompt(params, goalPrompt);
      const goalMode = this.managedGoals.requestMode(params.agentId, pendingRun.token);
      let admittedOptions = providerOptions;
      if (goalMode) admittedOptions = { ...admittedOptions, taskMode: goalMode };
      if (harnessExperiment) admittedOptions = { ...admittedOptions, harnessExperiment };
      const evidenceBinding = this.bindPendingRunEvidence(params, evidenceSession, goalMode);
      const evidence = evidenceBinding ? await evidenceBinding.prepare() : null;
      try {
        evidenceBinding?.assertPrepared(evidence);
        options?.assertCanRun?.();
        attempt.providerTurnAttempted = true;
        const starting = agent.session.startTurn(turnPrompt, admittedOptions);
        // Preserve the existing native promise adoption when evidence capture is absent.
        if (!evidenceBinding) return await starting;
        const started = await starting;
        this.acceptRunEvidenceLease(evidence, started.turnId);
        return started;
      } catch (error) {
        evidence?.reject();
        throw error;
      }
    };
    if (options?.assertAdmissionCurrent)
      return this.startAfterCurrentAdmission(
        { agent, agentId: params.agentId, pendingRun, options },
        options.assertAdmissionCurrent,
        start,
      );
    return start();
  }

  private async cancelSupersededGoalStart(
    params: Parameters<AgentManager["startPendingForegroundTurn"]>[0],
  ): Promise<void> {
    const { agent, agentId, pendingRun } = params;
    agent.pendingReplacement = false;
    this.runs.settleForegroundStart(pendingRun, {
      status: "failed",
      error: "AGENT_GOAL_IDENTITY_CHANGED",
    });
    await this.handleStreamEvent(agent, {
      type: "turn_canceled",
      provider: agent.provider,
      reason: "Goal changed before continuation started",
    });
    this.finalizeForegroundTurn(agent);
    this.runs.settleForegroundRun(agentId, pendingRun.token);
    this.managedGoals.wake(agentId);
  }

  private async refuseSettledGoalStart(
    params: Parameters<AgentManager["startPendingForegroundTurn"]>[0],
    providerAttempted: boolean,
  ): Promise<boolean> {
    if (params.pendingRun.settled) return true;
    if (
      providerAttempted ||
      !this.managedGoals.continuationSuperseded(
        params.agentId,
        params.pendingRun.token,
        params.options?.managedGoalContinuation,
      )
    )
      return false;
    await this.cancelSupersededGoalStart(params);
    return true;
  }

  private rejectManagedGoalStart(
    params: Parameters<AgentManager["startPendingForegroundTurn"]>[0],
  ) {
    return this.managedGoals.rejected(
      params.agentId,
      params.pendingRun.token,
      params.options?.managedGoalContinuation,
    );
  }

  private assertPendingHarnessRunCurrent(
    agentId: string,
    agent: ActiveManagedAgent,
    pendingRun: PendingForegroundRun,
    options: AgentRunOptions | undefined,
  ): void {
    options?.assertCanRun?.();
    if (pendingRun.settled || this.agents.get(agentId) !== agent)
      throw new Error("HARNESS_EXPERIMENT_DENIED");
  }

  private async startAfterCurrentAdmission<T>(
    params: {
      agent: ActiveManagedAgent;
      agentId: string;
      pendingRun: PendingForegroundRun;
      options?: AgentRunOptions;
    },
    assertCurrent: () => Promise<void>,
    start: () => Promise<T>,
  ): Promise<T> {
    await assertCurrent();
    params.options?.assertCanRun?.();
    if (params.pendingRun.settled || this.agents.get(params.agentId) !== params.agent)
      throw new Error("event_workflow_denied");
    return start();
  }

  private bindPendingRunEvidence(
    params: Parameters<AgentManager["startPendingForegroundTurn"]>[0],
    session: ActiveManagedAgent["session"],
    goalMode: string | null | undefined,
  ) {
    const admission = this.runEvidenceAdmission;
    if (!admission) return null;
    const { agent, agentId, pendingRun, options } = params;
    const assertCurrent = () => {
      this.assertAcceptingAgentRegistrations();
      options?.assertCanRun?.();
      if (
        pendingRun.settled ||
        this.agents.get(agentId) !== agent ||
        agent.session !== session ||
        this.runs.getPendingRun(agentId) !== pendingRun
      )
        throw new Error("RUN_EVIDENCE_ADMISSION_SCOPE_CHANGED");
    };
    return {
      assertPrepared(evidence: RunEvidenceAdmissionLease | null) {
        assertCurrent();
        evidence?.assertCurrent();
      },
      prepare: () =>
        admission.prepare({
          agentId,
          workspaceId: agent.workspaceId,
          cwd: agent.config.cwd,
          provider: agent.provider,
          session,
          runToken: pendingRun.token,
          clientMessageId: options?.clientMessageId ?? null,
          taskMode: goalMode ?? options?.taskMode ?? null,
          settled: pendingRun.settledPromise,
          assertCurrent,
        }),
    };
  }

  private acceptRunEvidenceLease(evidence: RunEvidenceAdmissionLease | null, turnId: string): void {
    // Evidence capture must not replace native accepted/unknown lifecycle authority.
    try {
      evidence?.accept(turnId);
    } catch {
      /* Missing receipt stays unknown. */
    }
  }

  private async prepareSongForegroundPrompt(
    params: Parameters<AgentManager["startPendingForegroundTurn"]>[0],
    prompt: AgentPromptInput,
  ): Promise<AgentPromptInput> {
    if (!this.songTurnAdmission) return prompt;
    const { agent, agentId, pendingRun, options } = params;
    const session = agent.session;
    const isCurrent = () =>
      !pendingRun.settled &&
      this.agents.get(agentId) === agent &&
      agent.session === session &&
      this.runs.getPendingRun(agentId) === pendingRun;
    const prepared = await this.songTurnAdmission.prepare(
      agentId,
      pendingRun.token,
      prompt,
      pendingRun.settledPromise,
      isCurrent,
    );
    if (!isCurrent()) throw new Error("SONG_RUNTIME_CANCELLED");
    this.assertAcceptingAgentRegistrations();
    options?.assertCanRun?.();
    return prepared;
  }

  /**
   * A native review whose start outcome is unknown: the provider may be running it. Record the
   * failure for the submitter, but keep observation and Stop ownership of the possible turn.
   */
  private async failUnknownNativeStart(
    params: { agent: ActiveManagedAgent; agentId: string; pendingRun: PendingForegroundRun },
    error: Error & { turnId: string },
  ): Promise<never> {
    const { agent, agentId, pendingRun } = params;
    const session = agent.session;
    if (this.agents.get(agentId) !== agent || this.runs.getPendingRun(agentId) !== pendingRun)
      throw error;
    const errorMsg = error.message;
    agent.pendingReplacement = false;
    this.runs.settleForegroundStart(pendingRun, { status: "failed", error: errorMsg });
    agent.lastError = errorMsg;
    if (!agent.activeForegroundTurnId) agent.lifecycle = "error";
    this.finalizeForegroundTurn(agent);
    this.runs.settleForegroundRun(agentId, pendingRun.token);
    // Observation/Stop ownership only, never an accepted prompt or synthetic start.
    this.runs.trackAutonomousRun(agentId, error.turnId);
    this.emitState(agent);
    await this.appendSystemErrorTimelineMessage(agent, agent.provider, errorMsg);
    if (this.agents.get(agentId) === agent && agent.session === session) {
      for (const event of pendingRun.stagedEvents.splice(0))
        if (getAgentStreamEventTurnId(event) === error.turnId)
          this.enqueueSessionEvent(agentId, event);
      await this.drainSessionEvents(agentId);
    }
    throw error;
  }

  private async ensureInteractiveSession(agentId: string): Promise<ActiveManagedAgent> {
    const agent = this.requireSessionAgent(agentId);
    if (this.historySessions.has(agent.session)) {
      await this.runLifecycleMutation(agentId, () =>
        this.ensureInteractiveSessionUnlocked(agentId),
      );
    }
    return this.requireSessionAgent(agentId);
  }

  /** Inside the agent's lane: a history session is upgraded before anything is applied to it. */
  private async ensureInteractiveSessionUnlocked(agentId: string): Promise<ActiveManagedAgent> {
    const agent = this.requireSessionAgent(agentId);
    if (
      this.historySessions.has(agent.session) &&
      (await this.registry?.get(agentId))?.archivedAt
    ) {
      throw new Error(`Agent is archived: ${agentId}`);
    }
    return this.upgradeHistorySessionUnlocked(agent);
  }

  private async upgradeHistorySessionUnlocked(
    agent: ActiveManagedAgent,
  ): Promise<ActiveManagedAgent> {
    if (!this.historySessions.has(agent.session)) return agent;
    // Reload validates the directory before releasing readable history.
    await this.trackAgentRegistrationOperation(this.reloadAgentSessionInternal(agent.id));
    return this.requireSessionAgent(agent.id);
  }

  /** Inside the agent's lane: transparently reopens a retired plugin session before applying config. */
  private async withLiveInteractiveSessionUnlocked<T>(
    agentId: string,
    operation: (agent: ActiveManagedAgent) => Promise<T>,
  ): Promise<T> {
    const pendingCancellation = this.pendingCancellations.get(agentId);
    if (pendingCancellation) {
      await this.waitWithTimeout({
        operation: pendingCancellation.then(
          () => undefined,
          () => undefined,
        ),
        timeoutMs: this.rescueTimeouts.interruptSessionMs,
      });
    }
    const agent = await this.ensureInteractiveSessionUnlocked(agentId);
    try {
      return await operation(agent);
    } catch (error) {
      if (!isStaleProviderSessionError(error)) throw error;
      await this.runs.getPendingRun(agentId)?.settledPromise.catch(() => undefined);
      if (this.hasInFlightRun(agentId)) throw error;
      await this.trackAgentRegistrationOperation(this.reloadAgentSessionInternal(agentId));
      return await operation(this.requireSessionAgent(agentId));
    }
  }

  private async *streamAfterHistoryLoad(
    agentId: string,
    prompt: AgentPromptInput,
    options: AgentPromptSubmissionOptions | undefined,
    accountContinuation: AccountContinuation,
    promptStart?: ForegroundPromptStart,
  ): AsyncGenerator<AgentStreamEvent> {
    await this.ensureInteractiveSession(agentId);
    yield* this.streamAgentTurn(agentId, prompt, options, accountContinuation, promptStart);
  }

  private async *streamAfterRuntimeCollection(
    agentId: string,
    prompt: AgentPromptInput,
    options: AgentPromptSubmissionOptions | undefined,
    accountContinuation: AccountContinuation,
    promptStart?: ForegroundPromptStart,
  ): AsyncGenerator<AgentStreamEvent> {
    options?.assertCanRun?.();
    // A failed idle close keeps its owner; never start another writer behind it.
    await this.idleRuntimeCloses.get(agentId);
    await this.waitForAgentClose(agentId);
    await ensureAgentLoaded(agentId, {
      agentManager: this,
      agentStorage: this.requireRegistry(),
      logger: this.logger,
    });
    yield* this.streamAgentTurn(agentId, prompt, options, accountContinuation, promptStart);
  }

  streamAgent(
    agentId: string,
    prompt: AgentPromptInput,
    options?: AgentPromptSubmissionOptions,
    promptStart?: ForegroundPromptStart,
  ): AsyncGenerator<AgentStreamEvent> {
    this.cloudRuntimeAdmissionGuard?.();
    if (this.ambleRouting && !options?.nativeReview && this.accountSwitch.isRouted(agentId)) {
      return async function* (this: AgentManager) {
        await this.accountSwitch.prepareRoutingRequest(agentId, options);
        yield* this.accountSwitch.streamAccountAgent(agentId, prompt, options, promptStart);
      }.call(this);
    }
    return this.accountSwitch.streamAccountAgent(agentId, prompt, options, promptStart);
  }

  private noteAccountAttempt(continuation: AccountContinuation, agent: ActiveManagedAgent): void {
    continuation.agent = agent;
    continuation.attempted.add(agent.provider);
    const accountHome = this.providerDefinitions.get(agent.provider)?.cliAccountKey;
    if (accountHome) continuation.attemptedHomes.add(accountHome);
  }

  /** The foreground reservation, stamped with who owns it and how its completion is reported. */
  private createForegroundRun(
    agent: ActiveManagedAgent,
    options: AgentRunOptions | undefined,
    accountContinuation: AccountContinuation,
  ): PendingForegroundRun {
    const pendingRun = this.runs.createPendingRun(agent.id);
    if (options?.clientMessageId) {
      this.foregroundRunOwners.set(pendingRun, {
        clientMessageId: options.clientMessageId,
        continuation: accountContinuation,
        session: agent.session,
      });
    }
    pendingRun.notificationSources = options?.notificationSource
      ? [options.notificationSource]
      : [];
    pendingRun.suppressRoutineCompletion = options?.suppressRoutineCompletion === true;
    pendingRun.deferSystemNotifications = options?.deferSystemNotifications === true;
    return pendingRun;
  }

  private streamAgentTurn(
    agentId: string,
    prompt: AgentPromptInput,
    options: AgentRunOptions | undefined,
    accountContinuation: AccountContinuation,
    promptStart?: ForegroundPromptStart,
  ): AsyncGenerator<AgentStreamEvent> {
    if (this.contextRefreshes.has(agentId))
      throw new Error(
        "CONTEXT_HANDOFF_FAILED: This chat is refreshing its context. Try sending again in a moment.",
      );
    this.noteAgentActivity(agentId);
    if (this.collectingRuntimes.has(agentId) || (!this.agents.has(agentId) && this.registry))
      return this.streamAfterRuntimeCollection(
        agentId,
        prompt,
        options,
        accountContinuation,
        promptStart,
      );
    const existingAgent = this.requireSessionAgent(agentId);
    if (this.historySessions.has(existingAgent.session))
      return this.streamAfterHistoryLoad(
        agentId,
        prompt,
        options,
        accountContinuation,
        promptStart,
      );
    this.noteAccountAttempt(accountContinuation, existingAgent);
    this.logger.trace(
      {
        agentId,
        provider: existingAgent.provider,
        sessionId: existingAgent.persistence?.sessionId ?? undefined,
        turnId: existingAgent.activeForegroundTurnId ?? undefined,
        lifecycle: existingAgent.lifecycle,
        activeForegroundTurnId: existingAgent.activeForegroundTurnId,
        hasTrackedRun: this.runs.hasRun(agentId),
        promptType: typeof prompt === "string" ? "string" : "structured",
        hasRunOptions: Boolean(options),
      },
      "agent.manager.stream.request",
    );
    if (this.automaticArchives.has(agentId)) throw new Error("SUBAGENT_ARCHIVE_IN_PROGRESS");
    if (existingAgent.activeForegroundTurnId || this.runs.hasRun(agentId)) {
      this.logger.trace(
        {
          agentId,
          provider: existingAgent.provider,
          sessionId: existingAgent.persistence?.sessionId ?? undefined,
          turnId: existingAgent.activeForegroundTurnId ?? undefined,
          lifecycle: existingAgent.lifecycle,
          hasTrackedRun: this.runs.hasRun(agentId),
        },
        "agent.manager.stream.reject",
      );
      throw new Error(`Agent ${agentId} already has an active run`);
    }

    const agent = existingAgent;
    const isReplacement = agent.pendingReplacement;
    agent.lastError = undefined;

    const pendingRun = this.createForegroundRun(agent, options, accountContinuation);
    promptStart?.bind(pendingRun);

    const streamForwarder = async function* streamForwarder(this: AgentManager) {
      let turnId: string | null;
      let turnStream: ReturnType<AgentRunState["createTurnStream"]> | null = null;
      turnId = await this.startPendingForegroundTurn({
        agent,
        agentId,
        pendingRun,
        prompt,
        options,
        accountContinuation,
        promptStart,
      });
      if (turnId === null) {
        const canceledEvent: AgentStreamEvent = {
          type: "turn_canceled",
          provider: agent.provider,
          reason: "interrupted",
        };
        yield canceledEvent;
        return;
      }

      if (isReplacement) {
        agent.pendingReplacement = false;
      }
      const turnStartedAt = new Date();
      this.trackBackgroundTask(
        this.managedGoals.accepted(agentId, pendingRun.token, turnId).catch(() => {
          this.managedGoals.forget(agentId);
          if (agent.managedGoal)
            agent.managedGoal = {
              ...agent.managedGoal,
              goal: { ...agent.managedGoal.goal, status: "paused" },
              error: "AGENT_GOAL_UNAVAILABLE",
            };
          this.logger.warn(
            { code: "AGENT_GOAL_UNAVAILABLE", agentId },
            "Goal acknowledgement could not be saved",
          );
          this.emitState(agent, { persist: false });
        }),
      );
      this.runs.settleForegroundStart(pendingRun, { status: "started", turnId });
      agent.activeForegroundTurnId = turnId;
      this.openActiveTurn(agent, turnId, turnStartedAt);
      agent.attention = { requiresAttention: false };
      agent.lifecycle = "running";
      this.setRestartRecoveryIntent(agent, turnId, options);
      this.touchUpdatedAt(agent);
      // AgentManager owns the accepted-turn boundary. Publish liveness before the canonical
      // prompt so clients can retire optimistic activity without painting an idle frame.
      // The provider's duplicate start for this turn is suppressed at the ingestion boundary.
      this.dispatchStream(
        agent.id,
        { type: "turn_started", provider: agent.provider, turnId },
        { timestamp: turnStartedAt.toISOString() },
      );
      const stagedSubmittedPromptEcho = options?.clientMessageId
        ? pendingRun.stagedEvents.find(
            (event): event is Extract<AgentStreamEvent, { type: "timeline" }> =>
              event.type === "timeline" &&
              event.item.type === "user_message" &&
              event.item.clientMessageId === options.clientMessageId,
          )
        : undefined;
      this.rememberSubmittedGoalEcho(agent, turnId, stagedSubmittedPromptEcho);
      if (options?.clientMessageId) {
        this.recordSubmittedPrompt(agent, prompt, options.clientMessageId, "accepted", {
          messageId: options.clientMessageId,
          taskMode: options.taskMode,
          turnId,
          providerMessageId:
            stagedSubmittedPromptEcho?.item.type === "user_message"
              ? stagedSubmittedPromptEcho.item.messageId
              : undefined,
        });
      }
      for (const stagedEvent of pendingRun.stagedEvents.splice(0)) {
        const isAcceptedTurnStart =
          stagedEvent.type === "turn_started" && getAgentStreamEventTurnId(stagedEvent) === turnId;
        if (isAcceptedTurnStart || stagedEvent === stagedSubmittedPromptEcho) {
          continue;
        }
        this.enqueueSessionEvent(agent.id, stagedEvent);
      }
      this.emitState(agent);
      this.logger.trace(
        {
          agentId,
          provider: agent.provider,
          sessionId: agent.persistence?.sessionId ?? undefined,
          turnId,
          lifecycle: agent.lifecycle,
          activeForegroundTurnId: agent.activeForegroundTurnId,
        },
        "agent.manager.stream.start",
      );

      turnStream = this.runs.createTurnStream(turnId);
      this.runs.addWaiter(agent, turnStream.waiter);

      try {
        const acceptedTurnStartedEvent: AgentStreamEvent = {
          type: "turn_started",
          provider: agent.provider,
          turnId,
        };
        yield acceptedTurnStartedEvent;
        for await (const event of turnStream.events(isTurnTerminalEvent)) {
          this.observeAccountTurnEvent(agent, event, accountContinuation);
          yield event;
        }
      } finally {
        if (turnStream) {
          this.runs.deleteWaiter(agent, turnStream.waiter);
        }
        this.runs.settleForegroundRun(agentId, pendingRun.token);
        this.managedGoals.wake(agentId);
        if (!agent.activeForegroundTurnId) {
          await this.refreshRuntimeInfo(agent);
        }
      }
    }.call(this);

    return streamForwarder;
  }

  /** Records what a failover or a routing decision needs to know about this attempt's events. */
  private observeAccountTurnEvent(
    agent: ActiveManagedAgent,
    event: AgentStreamEvent,
    accountContinuation: AccountContinuation,
  ): void {
    if (event.type === "turn_failed") {
      const failure = turnFailureText(event);
      if (this.accountSwitch.handlesTurnFailure(agent, failure)) {
        accountContinuation.failure = failure;
      }
    } else if (event.type === "turn_completed" && this.accountSwitch.isRouted(agent.id)) {
      this.ambleRouting?.recordAgentSuccess(agent, accountContinuation.startedAt);
    }
    if (event.type === "turn_completed") this.accountSwitch.recordSuccess(agent);
  }

  private finalizeForegroundTurn(
    agent: ActiveManagedAgent,
    turnId?: string,
    notificationSources?: PromptNotificationSource[],
    suppressRoutineCompletion = false,
  ): void {
    const mutableAgent = agent;
    if (turnId) {
      this.runs.rememberFinalizedTurn(mutableAgent, turnId);
    }
    mutableAgent.activeForegroundTurnId = null;
    this.applyActiveTurnTerminal(mutableAgent, turnId);
    const terminalError = mutableAgent.lastError;
    const shouldHoldBusyForReplacement = mutableAgent.pendingReplacement && !terminalError;
    let nextLifecycle: "running" | "error" | "idle";
    if (shouldHoldBusyForReplacement) {
      nextLifecycle = "running";
    } else if (terminalError) {
      nextLifecycle = "error";
    } else {
      nextLifecycle = "idle";
    }
    mutableAgent.lifecycle = nextLifecycle;
    if (this.acceptingAgentRegistrations && !shouldHoldBusyForReplacement)
      mutableAgent.restartRecovery = undefined;
    const persistenceHandle =
      mutableAgent.session.describePersistence() ??
      (mutableAgent.runtimeInfo?.sessionId
        ? { provider: mutableAgent.provider, sessionId: mutableAgent.runtimeInfo.sessionId }
        : null);
    if (persistenceHandle) {
      mutableAgent.persistence = normalizePersistenceForConfig(
        persistenceHandle,
        mutableAgent.config,
      );
    }
    this.logger.trace(
      {
        agentId: agent.id,
        provider: agent.provider,
        sessionId: mutableAgent.persistence?.sessionId ?? undefined,
        turnId,
        lifecycle: mutableAgent.lifecycle,
        terminalError,
        pendingReplacement: mutableAgent.pendingReplacement,
      },
      "agent.manager.finalize",
    );
    if (!shouldHoldBusyForReplacement) {
      this.touchUpdatedAt(mutableAgent);
      this.emitState(mutableAgent, { notificationSources, suppressRoutineCompletion });
    }
  }

  private openActiveTurn(agent: ActiveManagedAgent, turnId: string, startedAt: Date): void {
    agent.activeTurnId = turnId;
    agent.activeTurnStartedAt = startedAt;
    this.timelineStore.beginTurn(agent.id, turnId);
    const run = this.runs.getRun(agent.id);
    if (run)
      this.taskBudgets.start(
        agent.id,
        run.token,
        agent.provider,
        readTaskBudgetLimits(agent.labels[TASK_BUDGET_LABEL]),
        startedAt,
      );
  }

  private applyActiveTurnTerminal(
    agent: ActiveManagedAgent,
    turnId?: string,
    fromHistory = false,
  ): ActiveTurnTerminalDisposition {
    if (fromHistory) return "stale";
    if (!agent.activeTurnId) return "untracked";
    if (turnId && agent.activeTurnId !== turnId) return "stale";
    const run = this.runs.getRun(agent.id);
    if (run) this.taskBudgets.finish(agent.id, run.token);
    agent.activeTurnId = null;
    agent.activeTurnStartedAt = null;
    return "closed_current";
  }

  async replaceAgentRun(
    agentId: string,
    prompt: AgentPromptInput,
    options?: AgentPromptSubmissionOptions,
    promptStart?: ForegroundPromptStart,
  ): Promise<AsyncGenerator<AgentStreamEvent>> {
    this.cloudRuntimeAdmissionGuard?.();
    this.requireSessionAgent(agentId);
    return this.replaceRunInForegroundLane(agentId, prompt, options, promptStart);
  }

  async steerAgentRun(
    agentId: string,
    prompt: AgentPromptInput,
    options?: AgentPromptSteerOptions,
  ): Promise<SteerResult> {
    const agent = this.requireSessionAgent(agentId);
    const expectedTurnId = agent.activeForegroundTurnId ?? agent.activeTurnId;
    if (!expectedTurnId || !agent.session.steerActiveTurn) {
      this.accountSwitch.retireAccountContinuation(agentId);
      return { status: "unavailable" };
    }
    // Steering updates the running turn in place. Its account continuation survives, rebased
    // on each accepted steer, so a later limit or auth failure still fails over with the
    // current intent; a switch in flight, a denial or an ambiguous delivery retires it.
    const tracker = this.accountSwitch.beginSteerContinuation(agentId);
    const result = await this.runSteerAdmission(
      agent,
      expectedTurnId,
      async () => {
        options?.assertCanRun?.();
        const validated = hasPromptImages(prompt)
          ? await this.validateImagePrompt(prompt, options, agentId)
          : prompt;
        if (hasPromptImages(prompt)) this.assertImageSteerCurrent(agent, expectedTurnId);
        options?.assertCanRun?.();
        prompt = validated;
        const deliver = async (providerOptions: AgentRunOptions | undefined) => {
          await this.admitSteerDelivery(agent, expectedTurnId, options);
          tracker.delivering = true;
          return agent.session.steerActiveTurn!(validated, {
            ...providerOptions,
            expectedTurnId,
          });
        };
        const admission = hasPromptImages(validated)
          ? await this.withImageInputLease(agent, validated, options, async (providerOptions) => {
              const steered = await deliver(providerOptions);
              return {
                result: steered,
                ...(steered.status === "accepted" ? { turnId: expectedTurnId } : {}),
              };
            })
          : await deliver(providerRunOptions(options));
        if (admission.status === "accepted") {
          if (options?.notificationSource)
            this.runs.getPendingRun(agentId)?.notificationSources?.push(options.notificationSource);
          this.setRestartRecoveryIntent(agent, expectedTurnId, options);
          this.accountSwitch.markForegroundRunAmended(agentId);
          this.accountSwitch.rebaseAccountContinuation(agentId, tracker, prompt, options);
          await this.recordAcceptedSteer(
            agent,
            prompt,
            options?.clientMessageId,
            expectedTurnId,
            admission.providerMessageId,
            options?.taskMode,
          );
          await this.persistSnapshot(agent);
        }
        return admission;
      },
      tracker,
    );
    // An unavailable answer is only safe to fall back from while this admission
    // still owns the active turn. Never let an A admission replace a later B.
    if (result.status === "unavailable" && agent.activeTurnId !== expectedTurnId) {
      throw new AgentTurnChangedError("Active turn changed before steering could be delivered");
    }
    return result;
  }

  enqueueSystemNotification(
    agentId: string,
    deliver: () => Promise<NotificationDelivery>,
  ): Promise<void> {
    return this.systemNotifications.enqueue(agentId, deliver);
  }

  transferGoalForContextHandoff(
    sourceId: string,
    targetId: string,
    options: AgentRunOptions,
  ): Promise<GoalAdmission> {
    return this.managedGoals.transferHandoff(sourceId, targetId, options);
  }

  goalOptionsForContextHandoffSource(agentId: string, options: AgentRunOptions): AgentRunOptions {
    return this.managedGoals.handoffSourceOptions(agentId, options);
  }

  wakeGoalContinuation(agentId: string, failedGoal?: { goalId: string; revision: number }): void {
    if (failedGoal) this.trackBackgroundTask(this.managedGoals.handoffFailed(agentId, failedGoal));
    else this.managedGoals.wake(agentId);
  }

  async deliverSystemNotification(
    agentId: string,
    prompt: AgentPromptInput,
    options?: Pick<
      AgentRunOptions,
      "clientMessageId" | "assertAdmissionCurrent" | "assertCanRun" | "taskMode"
    >,
  ): Promise<NotificationDelivery> {
    if (!this.acceptingAgentRegistrations) return "discarded";
    const agent = this.requireSessionAgent(agentId);
    // Starting or steering can discard provider question cards. Their explicit
    // permission owner must resolve them before background results are delivered.
    if (
      agent.pendingPermissions.size > 0 ||
      this.runs.getPendingRun(agentId)?.deferSystemNotifications
    )
      return "deferred";
    if (this.hasInFlightRun(agentId)) {
      if (!agent.session.steerActiveTurn) return "deferred";
      const inputPending = Symbol("notification-input-pending");
      try {
        const result = await this.steerAgentRun(agentId, prompt, {
          ...options,
          assertCanRun: () => {
            options?.assertCanRun?.();
            if (
              agent.pendingPermissions.size > 0 ||
              this.runs.getPendingRun(agentId)?.deferSystemNotifications
            )
              throw inputPending;
          },
        });
        return result.status === "accepted" ? "delivered" : "deferred";
      } catch (error) {
        if (error === inputPending) return "deferred";
        throw error;
      }
    }
    // streamAgent reserves the foreground run synchronously. There is no await
    // between the idle check and reservation, and this path never replaces work.
    const iterator = this.streamAgent(agentId, prompt, options);
    void (async () => {
      try {
        for await (const _event of iterator) {
          // The manager's canonical stream owns persistence and broadcast.
        }
      } catch (error) {
        this.logger.error({ err: error, agentId }, "System notification stream failed");
      }
    })();
    return "delivered";
  }

  /** Competing automatic work only; the current foreground reservation is excluded. */
  hasPendingBackgroundWork(agentId: string): boolean {
    return (
      (this.agents.get(agentId)?.managedGoal?.goal.status ?? "complete") !== "complete" ||
      this.systemNotifications.hasPending(agentId)
    );
  }

  async steerOrReplaceActiveTurn(
    agentId: string,
    prompt: AgentPromptInput,
    options?: AgentPromptSteerOptions,
    promptStart?: ForegroundPromptStart,
  ): Promise<ActiveTurnSteerDispatchResult> {
    // A turn that is still starting has no id to steer yet. Replacing it would drop its
    // prompt, so wait until it is accepted (or fails) and steer the turn it became.
    await this.runs.waitForForegroundStart(agentId);
    const agent = this.requireSessionAgent(agentId);
    const expectedTurnId = agent.activeForegroundTurnId ?? agent.activeTurnId;
    if (!expectedTurnId) {
      this.accountSwitch.retireAccountContinuation(agentId);
      return { status: "inactive" };
    }
    // A provider that steers in place keeps (and rebases) the continuation; one that falls
    // back to replacing the turn retires it (streamAgent also retires the previous owner).
    const tracker = this.accountSwitch.beginSteerContinuation(agentId);
    if (!agent.session.steerActiveTurn) this.accountSwitch.retireAccountContinuation(agentId);

    const result = agent.session.steerActiveTurn
      ? await this.runSteerAdmission(
          agent,
          expectedTurnId,
          async () => {
            options?.assertCanRun?.();
            const validated = hasPromptImages(prompt)
              ? await this.validateImagePrompt(prompt, options, agentId)
              : prompt;
            if (hasPromptImages(prompt)) this.assertImageSteerCurrent(agent, expectedTurnId);
            options?.assertCanRun?.();
            prompt = validated;
            const deliver = async (providerOptions: AgentRunOptions | undefined) => {
              await this.admitSteerDelivery(agent, expectedTurnId, options);
              tracker.delivering = true;
              return agent.session.steerActiveTurn!(validated, {
                ...providerOptions,
                expectedTurnId,
              });
            };
            const admission = hasPromptImages(validated)
              ? await this.withImageInputLease(
                  agent,
                  validated,
                  options,
                  async (providerOptions) => {
                    const steered = await deliver(providerOptions);
                    return {
                      result: steered,
                      ...(steered.status === "accepted" ? { turnId: expectedTurnId } : {}),
                    };
                  },
                )
              : await deliver(providerRunOptions(options));
            if (admission.status === "accepted") {
              if (options?.notificationSource)
                this.runs
                  .getPendingRun(agentId)
                  ?.notificationSources?.push(options.notificationSource);
              this.setRestartRecoveryIntent(agent, expectedTurnId, options);
              this.accountSwitch.markForegroundRunAmended(agentId);
              this.accountSwitch.rebaseAccountContinuation(agentId, tracker, prompt, options);
              await this.recordAcceptedSteer(
                agent,
                prompt,
                options?.clientMessageId,
                expectedTurnId,
                admission.providerMessageId,
                options?.taskMode,
              );
            }
            return admission;
          },
          tracker,
        )
      : { status: "unavailable" as const };
    if (result.status === "accepted") {
      return { status: "steered" };
    }

    // Providers without autonomous steering keep their existing dispatch behavior. The shared
    // admission may recognize the turn, but only an accepted steer can own it without replacement.
    if (agent.activeForegroundTurnId === null && agent.activeTurnId === expectedTurnId) {
      return { status: "inactive" };
    }

    await this.beforeSteerUnavailableFallback?.({ agentId, expectedTurnId });
    this.assertSteerAdmissionOwnsTurn(agent, expectedTurnId);
    return {
      status: "replaced",
      iterator: await this.replaceAdmittedForegroundTurn(
        agent,
        expectedTurnId,
        prompt,
        stripSteerOptions(options),
        promptStart,
      ),
    };
  }

  /** The host's rechecks, in order, immediately before a steer reaches the provider. */
  private async admitSteerDelivery(
    agent: ActiveManagedAgent,
    expectedTurnId: string,
    options: AgentSteerOptions | undefined,
  ): Promise<void> {
    options?.assertCanRun?.();
    await options?.assertAdmissionCurrent?.();
    this.assertSteerAdmissionOwnsTurn(agent, expectedTurnId);
    await this.songTurnAdmission?.assertRunning(agent.id);
    this.assertSteerAdmissionOwnsTurn(agent, expectedTurnId);
    options?.assertCanRun?.();
    this.cloudRuntimeAdmissionGuard?.();
  }

  private assertImageSteerCurrent(agent: ActiveManagedAgent, expectedTurnId: string): void {
    this.assertSteerAdmissionOwnsTurn(agent, expectedTurnId);
    if (
      this.agents.get(agent.id) !== agent ||
      this.steerEventBarriers
        .get(agent.id)
        ?.events.some(
          (event) =>
            ["turn_completed", "turn_canceled", "turn_failed"].includes(event.type) &&
            (!getAgentStreamEventTurnId(event) ||
              getAgentStreamEventTurnId(event) === expectedTurnId),
        )
    )
      throw new ImageInputError("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
  }

  private assertSteerAdmissionOwnsTurn(agent: ActiveManagedAgent, expectedTurnId: string): void {
    if (agent.activeTurnId !== expectedTurnId) {
      throw new AgentTurnChangedError("Active turn changed before steering could be delivered");
    }
  }

  private async runSteerAdmission<T extends { status: string }>(
    agent: ActiveManagedAgent,
    expectedTurnId: string,
    operation: () => Promise<T>,
    tracker?: SteerContinuationTracker,
  ): Promise<T> {
    this.cloudRuntimeAdmissionGuard?.();
    return this.runForegroundMutation(agent.id, async () => {
      await this.drainSessionEvents(agent.id);
      this.agentStreamCoalescer.flushFor(agent.id);
      this.assertSteerAdmissionOwnsTurn(agent, expectedTurnId);
      this.cloudRuntimeAdmissionGuard?.();
      const barrier: SteerEventBarrier = { events: [] };
      this.steerEventBarriers.set(agent.id, barrier);
      try {
        const result = await operation();
        // Only an accepted steer keeps recovery; anything else falls back to replacement.
        if (result.status !== "accepted")
          this.accountSwitch.retireCapturedAccountContinuation(agent.id, tracker);
        return result;
      } catch (error) {
        // A failure after delivery began is ambiguous: never replay on top of it.
        if (tracker?.delivering)
          this.accountSwitch.retireCapturedAccountContinuation(agent.id, tracker);
        throw error;
      } finally {
        if (this.steerEventBarriers.get(agent.id) === barrier) {
          this.steerEventBarriers.delete(agent.id);
        }
        for (const event of barrier.events) {
          this.enqueueSessionEvent(agent.id, event);
        }
        await this.drainSessionEvents(agent.id);
      }
    });
  }

  private async runForegroundMutation<T>(agentId: string, operation: () => Promise<T>): Promise<T> {
    return this.runQueuedMutation(this.foregroundMutationTails, agentId, operation);
  }

  private async runQueuedMutation<T>(
    tails: Map<string, Promise<void>>,
    agentId: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const previous = tails.get(agentId) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(operation);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    tails.set(agentId, tail);
    try {
      return await run;
    } finally {
      if (tails.get(agentId) === tail) {
        tails.delete(agentId);
      }
    }
  }

  private async replaceAdmittedForegroundTurn(
    agent: ActiveManagedAgent,
    expectedTurnId: string,
    prompt: AgentPromptInput,
    options?: AgentPromptSubmissionOptions,
    promptStart?: ForegroundPromptStart,
  ): Promise<AsyncGenerator<AgentStreamEvent>> {
    this.assertSteerAdmissionOwnsTurn(agent, expectedTurnId);
    return this.replaceRunInForegroundLane(agent.id, prompt, options, promptStart, (live) =>
      this.assertSteerAdmissionOwnsTurn(live, expectedTurnId),
    );
  }

  /**
   * Cancels the current run and reserves its replacement in one foreground mutation, so a
   * concurrent replacement or Stop cannot land between the cancel and the new run's start.
   */
  private async replaceRunInForegroundLane(
    agentId: string,
    prompt: AgentPromptInput,
    options: AgentPromptSubmissionOptions | undefined,
    promptStart?: ForegroundPromptStart,
    assertAdmission?: (agent: ActiveManagedAgent) => void,
  ): Promise<AsyncGenerator<AgentStreamEvent>> {
    // Replacements queue in arrival order; each one holds the foreground lane only while
    // it cancels and reserves, so Stop is never stuck behind a replacement that is waiting.
    return this.runQueuedMutation(this.replacementMutationTails, agentId, () =>
      this.replaceRunWhenAdmitted(agentId, prompt, options, promptStart, assertAdmission),
    );
  }

  private async replaceRunWhenAdmitted(
    agentId: string,
    prompt: AgentPromptInput,
    options: AgentPromptSubmissionOptions | undefined,
    promptStart?: ForegroundPromptStart,
    assertAdmission?: (agent: ActiveManagedAgent) => void,
  ): Promise<AsyncGenerator<AgentStreamEvent>> {
    let stalledStart: PendingForegroundRun | null = null;
    for (;;) {
      const admission = await this.runForegroundMutation(agentId, async () => {
        // Resolve the agent inside the lane: a reload while this send waited replaces it.
        const agent = this.requireSessionAgent(agentId);
        // A run that is still starting has no turn to interrupt yet. Canceling it would drop
        // its prompt, so wait for it outside the lane, where Stop can still reach it. A start
        // that outlasts the rescue timeout is canceled like any other run.
        const starting = this.runs.getPendingRun(agent.id);
        if (starting && starting.start.status !== "started" && starting !== stalledStart) {
          return { status: "starting" as const, run: starting };
        }
        assertAdmission?.(agent);
        if (!this.hasInFlightRun(agent.id)) {
          return {
            status: "reserved" as const,
            iterator: this.streamAgent(agent.id, prompt, options, promptStart),
          };
        }
        agent.pendingReplacement = true;
        agent.lifecycle = "running";
        this.touchUpdatedAt(agent);
        this.emitState(agent);
        try {
          const result = await this.cancelAgentRunNow(agent.id, "replace");
          if (result.status === "refused") {
            throw new AgentRunCancellationError(agent.id, "replace");
          }
          return {
            status: "reserved" as const,
            iterator: this.streamAgent(agent.id, prompt, options, promptStart),
          };
        } catch (error) {
          agent.pendingReplacement = false;
          throw error;
        }
      });
      if (admission.status === "reserved") {
        return admission.iterator;
      }
      const started = await this.waitWithTimeout({
        operation: Promise.race([admission.run.turnStartedPromise, admission.run.settledPromise]),
        timeoutMs: Math.min(
          INTERRUPT_SETTLEMENT_TIMEOUT_MS,
          this.rescueTimeouts.interruptSessionMs,
        ),
      });
      if (started === "timed_out") {
        stalledStart = admission.run;
      }
    }
  }

  private async recordAcceptedSteer(
    agent: ActiveManagedAgent,
    prompt: AgentPromptInput,
    clientMessageId: string | undefined,
    expectedTurnId: string,
    providerMessageId: string | undefined,
    taskMode?: PromptTaskMode,
  ): Promise<void> {
    if (!clientMessageId) {
      return;
    }
    this.recordSubmittedPrompt(agent, prompt, clientMessageId, "accepted", {
      messageId: clientMessageId,
      taskMode,
      turnId: expectedTurnId,
      ...(providerMessageId ? { providerMessageId } : {}),
    });
    this.emitState(agent);
  }

  async waitForAgentRunStart(agentId: string, options?: WaitForAgentStartOptions): Promise<void> {
    const continuation = this.accountContinuations.get(agentId);
    const snapshot = this.getAgent(agentId);
    if (!snapshot && !continuation) {
      throw new Error(`Agent ${agentId} not found`);
    }

    const pendingRun = this.runs.getPendingRun(agentId);
    if (
      (snapshot?.lifecycle === "running" || pendingRun?.start.status === "started") &&
      !snapshot?.pendingReplacement
    ) {
      return;
    }

    if (
      !snapshot?.activeForegroundTurnId &&
      !pendingRun &&
      !snapshot?.pendingReplacement &&
      !continuation
    ) {
      throw new Error(`Agent ${agentId} has no pending run`);
    }

    if (options?.signal?.aborted) {
      throw createAbortError(options.signal, "wait_for_agent_start aborted");
    }

    await new Promise<void>((resolvePromise, reject) => {
      if (options?.signal?.aborted) {
        reject(createAbortError(options.signal, "wait_for_agent_start aborted"));
        return;
      }

      let unsubscribe: (() => void) | null = null;
      let abortHandler: (() => void) | null = null;

      const cleanup = () => {
        continuation?.onSettled.delete(checkCurrentState);
        if (unsubscribe) {
          try {
            unsubscribe();
          } catch {
            // ignore cleanup errors
          }
          unsubscribe = null;
        }
        if (abortHandler && options?.signal) {
          try {
            options.signal.removeEventListener("abort", abortHandler);
          } catch {
            // ignore cleanup errors
          }
          abortHandler = null;
        }
      };

      const finishOk = () => {
        cleanup();
        resolvePromise();
      };

      const finishErr = (error: unknown) => {
        cleanup();
        reject(error);
      };

      if (options?.signal) {
        abortHandler = () =>
          finishErr(createAbortError(options.signal, "wait_for_agent_start aborted"));
        options.signal.addEventListener("abort", abortHandler, { once: true });
      }

      const checkCurrentState = () => {
        // A failed attempt that is being replaced on another account has not failed to start.
        const recovering = this.accountContinuations.get(agentId);
        if (recovering && (recovering.failure || recovering.switching)) return false;
        const current = this.getAgent(agentId);
        if (!current) {
          finishErr(new Error(`Agent ${agentId} not found`));
          return true;
        }

        const currentPendingRun = this.runs.getPendingRun(agentId);
        if (
          (current.lifecycle === "running" || currentPendingRun?.start.status === "started") &&
          !current.pendingReplacement
        ) {
          finishOk();
          return true;
        }

        if (currentPendingRun?.start.status === "failed") {
          finishErr(new Error(currentPendingRun.start.error));
          return true;
        }

        if (current.lifecycle === "error" && !currentPendingRun) {
          finishErr(new Error(current.lastError ?? `Agent ${agentId} failed to start`));
          return true;
        }

        if (!currentPendingRun && !current.activeForegroundTurnId && !current.pendingReplacement) {
          finishErr(new Error(`Agent ${agentId} run finished before starting`));
          return true;
        }

        return false;
      };

      unsubscribe = this.subscribe(
        (event) => {
          if (event.type !== "agent_state" || event.agent.id !== agentId) {
            return;
          }
          checkCurrentState();
        },
        { agentId, replayState: false },
      );

      continuation?.onSettled.add(checkCurrentState);
      checkCurrentState();
    });
  }

  async respondToPermission(
    agentId: string,
    requestId: string,
    response: AgentPermissionResponse,
    options?: { ownerDecision?: boolean },
  ): Promise<AgentPermissionResult | void> {
    const agent = this.requireAgent(agentId);
    // In a shared chat only the Owner's own client can allow anything: agents, channels and
    // plugins never pass `ownerDecision`. Anyone may still deny.
    if (
      response.behavior !== "deny" &&
      !options?.ownerDecision &&
      this.workspaceShare?.isShared(agentId)
    )
      throw new Error(WORKSPACE_SHARE_DIAGNOSTIC_CODES.OWNER_APPROVAL_REQUIRED);
    if (agent.inFlightPermissionResponses.has(requestId)) {
      throw new Error("A response to this permission request is already being submitted");
    }
    agent.inFlightPermissionResponses.add(requestId);

    try {
      const pendingRequest = agent.pendingPermissions.get(requestId);
      const floored = pendingRequest ? clampResponse(pendingRequest, response) : response;
      const result = await agent.session.respondToPermission(requestId, floored);
      agent.pendingPermissions.delete(requestId);

      try {
        await this.refreshSessionState(agent);
      } catch {
        // Ignore refresh errors - state sync after permission approval is best effort.
      }
      agent.pendingPermissions.delete(requestId);

      this.touchUpdatedAt(agent);
      await this.persistSnapshot(agent);
      this.emitState(agent);

      const bufferedResolution = agent.bufferedPermissionResolutions.get(requestId);
      if (bufferedResolution) {
        agent.bufferedPermissionResolutions.delete(requestId);
        this.dispatchStream(agent.id, bufferedResolution, { timestamp: new Date().toISOString() });
      }

      return result;
    } finally {
      agent.inFlightPermissionResponses.delete(requestId);
      agent.bufferedPermissionResolutions.delete(requestId);
    }
  }

  /** Host callers retain authorization; this only admits the exact live foreground turn. */
  async cancelAgentRunIfCurrent(
    agentId: string,
    expected: {
      clientMessageId: string;
      turnId?: string;
      assertAdmissionCurrent?: () => Promise<void>;
      assertCurrent?: () => void;
      /** Cancel even after something else steered into the turn (ADR-0357 revocation). */
      includeAmended?: boolean;
    },
  ): Promise<AgentRunCancellationResult | { status: "not_current" }> {
    const { clientMessageId, turnId, assertAdmissionCurrent, assertCurrent } = expected;
    return this.runForegroundMutation(agentId, async () => {
      await assertAdmissionCurrent?.();
      const agent = this.agents.get(agentId);
      const pendingRun = this.runs.getPendingRun(agentId);
      const owner = pendingRun ? this.foregroundRunOwners.get(pendingRun) : undefined;
      if (
        !clientMessageId ||
        !agent ||
        !pendingRun ||
        pendingRun.settled ||
        pendingRun.start.status !== "started" ||
        !owner ||
        amendmentBlocks(owner, expected.includeAmended) ||
        owner.clientMessageId !== clientMessageId ||
        owner.continuation.switching ||
        owner.continuation.agent !== agent ||
        owner.session !== agent.session ||
        this.accountContinuations.get(agentId) !== owner.continuation ||
        agent.pendingReplacement ||
        agent.activeForegroundTurnId !== pendingRun.start.turnId ||
        (turnId !== undefined && turnId !== pendingRun.start.turnId)
      ) {
        return { status: "not_current" as const };
      }
      // No awaited gap precedes interrupt dispatch. Never remove an account continuation
      // before this exact match.
      assertCurrent?.();
      this.accountSwitch.retireAccountContinuation(agentId);
      return this.cancelAgentRunNow(agentId, {
        agent,
        session: owner.session,
        run: pendingRun,
        turnId: pendingRun.start.turnId,
        assertCurrent,
      });
    });
  }

  /** Trusted Song runtime cancellation is tied to the observed canonical run. */
  cancelSongRunIfCurrent(
    agentId: string,
    runToken: string,
  ): Promise<AgentRunCancellationResult | { status: "not_current" }> {
    return this.runForegroundMutation(agentId, async () => {
      const run = this.runs.getRun(agentId);
      const agent = this.agents.get(agentId);
      if (!run || run.settled || run.token !== runToken || !agent?.session)
        return { status: "not_current" as const };
      const active = this.requireSessionAgent(agentId);
      if (run.kind === "foreground" && run.start.status === "started") {
        const expected = { agent: active, session: active.session, run, turnId: run.start.turnId };
        return this.cancelAgentRunNow(agentId, expected);
      }
      const session = active.session;
      const current = () =>
        this.agents.get(agentId) === active &&
        active.session === session &&
        this.runs.getRun(agentId) === run &&
        !run.settled;
      const acknowledged = await this.interruptSession(session, agentId);
      if (!current())
        return { status: run.settled ? ("settled" as const) : ("not_current" as const) };
      const settlement = await this.waitWithTimeout({
        operation: run.settledPromise,
        timeoutMs: acknowledged
          ? INTERRUPT_SESSION_TIMEOUT_MS
          : this.rescueTimeouts.interruptSessionMs,
      });
      if (!current())
        return { status: run.settled ? ("settled" as const) : ("not_current" as const) };
      if (!acknowledged) return { status: "refused" as const };
      if (settlement === "timed_out") {
        if (run.kind === "foreground" && run.start.status === "started")
          await this.finishExpectedCancellationTimeout(agentId, {
            agent: active,
            session,
            run,
            turnId: run.start.turnId,
          });
        else if (run.kind === "foreground") this.runs.settleForegroundRun(agentId, run.token);
        else
          await this.dispatchSessionEvent(active, {
            type: "turn_canceled",
            provider: active.provider,
            reason: "interrupted",
            ...(run.turnId ? { turnId: run.turnId } : {}),
          });
      }
      return { status: "settled" as const };
    });
  }

  /** Stop the running turn. Nothing replaces it, so `onStop` listeners hear about it first. */
  async cancelAgentRun(agentId: string): Promise<AgentRunCancellationResult> {
    const switching = this.accountContinuations.get(agentId)?.switching;
    this.accountSwitch.retireAccountContinuation(agentId);
    // Abort before the admission/lifecycle queue: that queue may itself be waiting
    // for a validation worker's checked cancellation.
    this.abortImageValidations(agentId);
    if (switching)
      return this.runLifecycleMutation(agentId, async () => {
        if (!this.agents.has(agentId)) return { status: "settled" as const };
        this.requireSessionAgent(agentId).pendingReplacement = false;
        return this.cancelAgentRunNow(agentId, "stop");
      });
    return this.cancelRun(agentId, "stop");
  }

  private async cancelExpectedAgentRunNow(
    agentId: string,
    expected: ExpectedForegroundCancellation,
  ): Promise<AgentRunCancellationResult> {
    const { agent, run } = expected;
    const stillOwnsRun = () =>
      this.agents.get(agentId) === expected.agent &&
      expected.agent.session === expected.session &&
      this.runs.getPendingRun(agentId) === expected.run &&
      !expected.run.settled &&
      expected.run.start.status === "started" &&
      expected.run.start.turnId === expected.turnId &&
      expected.agent.activeForegroundTurnId === expected.turnId;
    if (!stillOwnsRun()) return displacedCancellationResult(run.settled);
    const interruptAcknowledged = await this.interruptSession(expected.session, agentId);
    if (!stillOwnsRun()) return displacedCancellationResult(run.settled);
    expected.assertCurrent?.();
    if (interruptAcknowledged) finishMultitaskTeam(this, agentId, run.token);
    // A terminal can release the old run while its native interrupt ACK waits.
    // New foreground work is not serialized behind this mutation's whole lifetime.
    const settlement = await this.waitWithTimeout({
      operation: run.settledPromise,
      timeoutMs: interruptAcknowledged
        ? INTERRUPT_SESSION_TIMEOUT_MS
        : this.rescueTimeouts.interruptSessionMs,
    });
    if (!stillOwnsRun()) return displacedCancellationResult(run.settled);
    expected.assertCurrent?.();
    if (!interruptAcknowledged)
      return { status: settlement === "completed" ? "settled" : "refused" };
    if (settlement === "timed_out") await this.finishExpectedCancellationTimeout(agentId, expected);
    if (!stillOwnsRun()) return displacedCancellationResult(run.settled);
    expected.assertCurrent?.();
    if (agent.pendingPermissions.size > 0) {
      this.resolvePendingPermissionsForAgent(agent, agent.provider, undefined, "Interrupted");
      this.touchUpdatedAt(agent);
      this.emitState(agent);
    }
    return { status: "settled" };
  }

  private async finishExpectedCancellationTimeout(
    agentId: string,
    { agent, run, turnId }: ExpectedForegroundCancellation,
  ): Promise<void> {
    if (turnId) {
      this.logger.warn(
        { agentId, turnId, kind: run.kind },
        "cancelAgentRun: acknowledged turn still active after timeout, force-canceling",
      );
      await this.dispatchSessionEvent(agent, {
        type: "turn_canceled",
        provider: agent.provider,
        reason: "interrupted",
        turnId,
      });
      await run.settledPromise;
    } else {
      this.logger.warn(
        { agentId, kind: run.kind },
        "cancelAgentRun: acknowledged pending turn still active after timeout, clearing it",
      );
      this.runs.settleForegroundRun(agentId, run.token);
      if (!agent.pendingReplacement) {
        agent.lifecycle = "idle";
        this.touchUpdatedAt(agent);
        this.emitState(agent);
      }
    }
  }

  private async cancelRun(
    agentId: string,
    cause: RunCancellationCause,
  ): Promise<AgentRunCancellationResult> {
    const cancellation = this.runForegroundMutation(agentId, () => {
      this.requireSessionAgent(agentId).pendingReplacement = false;
      return this.cancelAgentRunNow(agentId, cause);
    });
    this.pendingCancellations.set(agentId, cancellation);
    try {
      return await cancellation;
    } finally {
      if (this.pendingCancellations.get(agentId) === cancellation) {
        this.pendingCancellations.delete(agentId);
      }
    }
  }

  private async cancelAgentRunNow(
    agentId: string,
    causeOrExpected: RunCancellationCause | ExpectedForegroundCancellation = "stop",
  ): Promise<AgentRunCancellationResult> {
    if (typeof causeOrExpected === "object") {
      return this.cancelExpectedAgentRunNow(agentId, causeOrExpected);
    }
    const cause = causeOrExpected;
    const agent = this.requireSessionAgent(agentId);
    const run =
      this.runs.getRun(agentId) ??
      (agent.lifecycle === "running" ? this.runs.trackAutonomousRun(agentId, null) : null);
    if (!run) {
      return { status: "not_running" };
    }
    if (cause === "stop") {
      for (const listener of this.stopListeners) listener(agentId);
    }

    const interruptAcknowledged = await this.interruptSession(agent.session, agentId);
    if (interruptAcknowledged) finishMultitaskTeam(this, agentId);
    const settlement = await this.waitWithTimeout({
      operation: run.settledPromise,
      timeoutMs: Math.min(INTERRUPT_SETTLEMENT_TIMEOUT_MS, this.rescueTimeouts.interruptSessionMs),
    });

    if (!interruptAcknowledged) {
      return { status: settlement === "completed" ? "settled" : "refused" };
    }

    const runTurnId = this.runs.getTurnId(agentId);
    if (settlement === "timed_out" && runTurnId) {
      this.logger.warn(
        { agentId, turnId: runTurnId, kind: run.kind },
        "cancelAgentRun: acknowledged turn still active after timeout, force-canceling",
      );
      await this.dispatchSessionEvent(agent, {
        type: "turn_canceled",
        provider: agent.provider,
        reason: "interrupted",
        turnId: runTurnId,
      });
      await run.settledPromise;
    } else if (settlement === "timed_out" && run.kind === "foreground") {
      this.logger.warn(
        { agentId, kind: run.kind },
        "cancelAgentRun: acknowledged pending turn still active after timeout, clearing it",
      );
      this.runs.settleForegroundRun(agentId, run.token);
      if (!agent.pendingReplacement) {
        agent.lifecycle = "idle";
        this.touchUpdatedAt(agent);
        this.emitState(agent);
      }
    } else if (settlement === "timed_out" && run.kind === "autonomous") {
      this.logger.warn(
        { agentId, kind: run.kind },
        "cancelAgentRun: acknowledged turn still active after timeout, force-canceling",
      );
      await this.dispatchSessionEvent(agent, {
        type: "turn_canceled",
        provider: agent.provider,
        reason: "interrupted",
      });
    }

    if (agent.pendingPermissions.size > 0) {
      this.resolvePendingPermissionsForAgent(agent, agent.provider, undefined, "Interrupted");
      this.touchUpdatedAt(agent);
      this.emitState(agent);
    }
    return { status: "settled" };
  }

  private async cancelAgentRunBefore(agentId: string, action: "reload" | "rewind"): Promise<void> {
    const result = await this.cancelRun(agentId, action);
    if (result.status === "refused") {
      throw new AgentRunCancellationError(agentId, action);
    }
  }

  private async interruptSession(session: AgentSession, agentId: string): Promise<boolean> {
    try {
      const result = await this.waitWithTimeout({
        operation: session.interrupt(),
        timeoutMs: this.rescueTimeouts.interruptSessionMs,
        onLateError: (error) => {
          this.logger.warn(
            { err: error, agentId },
            "Session interrupt failed after timeout during cancel",
          );
        },
      });

      if (result === "timed_out") {
        this.logger.warn(
          { agentId, timeoutMs: this.rescueTimeouts.interruptSessionMs },
          "Timed out interrupting session during cancel",
        );
        return false;
      }
      return true;
    } catch (error) {
      this.logger.error({ err: error, agentId }, "Failed to interrupt session");
      return false;
    }
  }

  /**
   * Amble-owned prompts (site sign-in) that ride the permission stream so every client sees them,
   * without belonging to the provider session. They survive provider state refreshes.
   */
  private readonly sitePrompts = new Map<string, Map<string, AgentPermissionRequest>>();

  private sitePromptResponder:
    | ((
        agentId: string,
        requestId: string,
        response: AgentPermissionResponse,
        responder: SitePromptResponder,
      ) => Promise<AgentPermissionResponse | null>)
    | null = null;

  setSitePromptResponder(responder: AgentManager["sitePromptResponder"]): void {
    this.sitePromptResponder = responder;
  }

  /**
   * Answers an Amble-owned prompt; null when the id is not one. Returns a response safe to echo.
   * `responder` is what the session knows about who answered, never a client-supplied claim.
   */
  respondSitePrompt(
    agentId: string,
    requestId: string,
    response: AgentPermissionResponse,
    responder: SitePromptResponder,
  ): Promise<AgentPermissionResponse | null> {
    return (
      this.sitePromptResponder?.(agentId, requestId, response, responder) ?? Promise.resolve(null)
    );
  }

  private siteLoginAdmin: {
    list(): Array<{ origin: string; username: string; savedAt: string }>;
    forget(origin: string): void;
  } | null = null;

  setSiteLoginAdmin(admin: AgentManager["siteLoginAdmin"]): void {
    this.siteLoginAdmin = admin;
  }

  /** Saved site sign-ins for Settings. Never includes passwords. */
  listSiteLogins(): Array<{ origin: string; username: string; savedAt: string }> {
    return this.siteLoginAdmin?.list() ?? [];
  }

  forgetSiteLogin(origin: string): void {
    this.siteLoginAdmin?.forget(origin);
  }

  private passwordManagersAdmin: {
    list(): Promise<
      Array<{
        id: "1password" | "bitwarden";
        detected: boolean;
        enabled: boolean;
        unlocked: boolean;
        version?: string;
      }>
    >;
    unlock(id: "1password" | "bitwarden", masterPassword?: string): Promise<void>;
    lock(id?: "1password" | "bitwarden"): void;
    setEnabled(id: "1password" | "bitwarden", enabled: boolean): Promise<void>;
  } | null = null;

  setPasswordManagersAdmin(admin: AgentManager["passwordManagersAdmin"]): void {
    this.passwordManagersAdmin = admin;
  }

  /** Owner-only password manager control for Settings. Never exposes a saved login. */
  getPasswordManagersAdmin(): AgentManager["passwordManagersAdmin"] {
    return this.passwordManagersAdmin;
  }

  private withSitePrompts(
    agentId: string,
    pending: AgentPermissionRequest[],
  ): Map<string, AgentPermissionRequest> {
    const merged = new Map(pending.map((request) => [request.id, request]));
    for (const [id, request] of this.sitePrompts.get(agentId) ?? []) merged.set(id, request);
    return merged;
  }

  hasSitePrompt(agentId: string, requestId: string): boolean {
    return this.sitePrompts.get(agentId)?.has(requestId) === true;
  }

  async publishSitePrompt(agentId: string, request: AgentPermissionRequest): Promise<void> {
    const agent = this.requireAgent(agentId);
    const prompts = this.sitePrompts.get(agentId) ?? new Map<string, AgentPermissionRequest>();
    prompts.set(request.id, request);
    this.sitePrompts.set(agentId, prompts);
    await this.handleStreamEvent(agent, {
      type: "permission_requested",
      provider: agent.provider,
      request,
    });
  }

  async resolveSitePrompt(
    agentId: string,
    requestId: string,
    resolution: AgentPermissionResponse,
  ): Promise<void> {
    const prompts = this.sitePrompts.get(agentId);
    if (!prompts?.delete(requestId)) return;
    if (prompts.size === 0) this.sitePrompts.delete(agentId);
    if (!this.getAgent(agentId)) return;
    const agent = this.requireAgent(agentId);
    await this.handleStreamEvent(agent, {
      type: "permission_resolved",
      provider: agent.provider,
      requestId,
      resolution,
    });
  }

  getPendingPermissions(agentId: string): AgentPermissionRequest[] {
    const agent = this.requireSessionAgent(agentId);
    return Array.from(agent.pendingPermissions.values());
  }

  private peekPendingPermission(agent: ManagedAgent): AgentPermissionRequest | null {
    const iterator = agent.pendingPermissions.values().next();
    return iterator.done ? null : iterator.value;
  }

  /**
   * Hydrates the runtime timeline from provider history. No-ops if already hydrated.
   */
  async hydrateTimelineFromProvider(
    agentId: string,
    options?: HydrateTimelineOptions,
  ): Promise<void> {
    const agent = this.requireSessionAgent(agentId);
    await this.hydrateTimelineFromLegacyProviderHistory(agent, options);
  }

  private readonly rewindReviews = new RewindReviews();

  async previewRewind(
    agentId: string,
    messageId: string,
    mode: "files" | "both",
    actor: object,
    authorize: (file: string) => Promise<boolean>,
  ): Promise<AgentRewindPreview> {
    // Do not hydrate, resume or launch retained sessions for inspection.
    const agent = this.agents.get(agentId);
    if (
      !agent?.session.previewRewindFiles ||
      this.hasInFlightRun(agentId) ||
      this.historySessions.has(agent.session)
    )
      throw new Error("REWIND_PREVIEW_UNAVAILABLE");
    const data = await agent.session.previewRewindFiles({ messageId });
    if (this.agents.get(agentId)?.session !== agent.session || this.hasInFlightRun(agentId))
      throw new Error("REWIND_STALE_REVIEW");
    return this.rewindReviews.create(
      {
        actor,
        agentId,
        messageId,
        mode,
        workspaceId: agent.workspaceId,
        cwd: agent.config.cwd,
        session: agent.session,
      },
      data,
      authorize,
    );
  }

  async rewind(
    agentId: string,
    messageId: string,
    mode: RewindMode,
    protectedRestore?: {
      actor: object;
      reviewToken?: string;
      authorize: (file: string) => Promise<boolean>;
      write: (file: AgentRewindPreview["files"][number], cwd: string) => Promise<void>;
    },
  ): Promise<void> {
    if (mode !== "conversation" && !protectedRestore) throw new Error("REWIND_REVIEW_REQUIRED");
    let agent = this.requireSessionAgent(agentId);
    if (this.historySessions.has(agent.session)) {
      agent = await this.ensureInteractiveSession(agentId);
    }
    if (mode !== "files") this.invalidateTimelineSnapshot(agentId);
    // An interactive session must acquire its rewind lock without yielding.

    const submittedRow = this.timelineStore
      .getRows(agentId)
      .find(
        (row) =>
          row.item.type === "user_message" &&
          row.item.messageId === messageId &&
          row.item.clientMessageId === messageId,
      );
    if (submittedRow && !submittedRow.providerMessageId) {
      throw new Error("Cannot rewind before the provider acknowledges the submitted prompt");
    }
    const providerMessageId = submittedRow?.providerMessageId ?? messageId;

    if (this.hasInFlightRun(agentId)) {
      await this.cancelAgentRunBefore(agentId, "rewind");
    }

    const lock = this.runs.createPendingRun(agentId);
    try {
      this.logger.info(
        { agentId, provider: agent.provider, messageId, mode },
        "agent.rewind.start",
      );
      if (mode === "conversation") {
        await invokeRewindCapability(agent.session, { messageId: providerMessageId, mode });
      } else {
        const scope: RewindScope = {
          actor: protectedRestore!.actor,
          agentId,
          messageId,
          mode,
          workspaceId: agent.workspaceId,
          cwd: agent.config.cwd,
          session: agent.session,
        };
        const review = await this.rewindReviews.consume(
          protectedRestore!.reviewToken,
          scope,
          protectedRestore!.authorize,
        );
        // Revision checks and backup capture belong to the existing filesystem writer.
        // Never call SDK rewindFiles(false): its write is not a host CAS operation.
        try {
          for (const file of review.files) await protectedRestore!.write(file, agent.config.cwd);
          if (agent.session.completeRewindFiles)
            await agent.session.completeRewindFiles({
              messageId: providerMessageId,
              files: review.files,
            });
          else agent.session.invalidateRewindCoverage?.();
        } catch (error) {
          agent.session.invalidateRewindCoverage?.();
          throw error;
        }
        if (mode === "both")
          await invokeRewindCapability(agent.session, {
            messageId: providerMessageId,
            mode: "conversation",
          });
      }
      if (mode !== "files") {
        await this.hydrateTimelineFromProvider(agentId, {
          force: true,
          broadcast: true,
          broadcastTimeline: false,
        });
        this.dispatch({
          type: "timeline_replacement",
          agentId,
          epoch: this.timelineStore.getEpoch(agentId),
        });
      }
      // Rewind stages provider events under the run lock; publish its final state directly.
      this.refreshSessionPersistence(agent);
      await this.refreshSessionState(agent, { emit: false });
      await this.persistSnapshot(agent);
      this.emitState(agent, { persist: false });
      this.logger.info(
        { agentId, provider: agent.provider, messageId, mode },
        "agent.rewind.complete",
      );
    } catch (error) {
      // Native rewind can commit a fork before history refresh fails. Recovery
      // must resume that latest handle rather than the abandoned conversation.
      this.refreshSessionPersistence(agent);
      await this.persistSnapshot(agent);
      this.logger.warn(
        { err: error, agentId, provider: agent.provider, messageId, mode },
        "agent.rewind.failed",
      );
      throw error;
    } finally {
      this.runs.settleForegroundRun(agentId, lock.token);
    }
  }

  async deleteAgentState(agentId: string): Promise<void> {
    this.ambleRouting?.chats.leave(agentId);
    finishMultitaskTeam(this, agentId);
    this.invalidateTimelineSnapshot(agentId);
    this.discardRetainedAgentState(agentId);
    await this.deleteCommittedTimeline(agentId);
  }

  notifyAgentRemoved(agent: Pick<StoredAgentRecord, "id" | "workspaceId" | "internal">): void {
    this.dispatch({
      type: "agent_removed",
      agentId: agent.id,
      workspaceId: agent.workspaceId,
      internal: agent.internal === true,
    });
  }

  async deleteCommittedTimeline(agentId: string): Promise<void> {
    this.invalidateTimelineSnapshot(agentId);
    while (this.durableTimelineWrites.get(agentId)?.size)
      await Promise.all(this.durableTimelineWrites.get(agentId)!);
    await this.durableTimelineStore?.deleteAgent(agentId);
    this.durableTimelineWriteFailures.delete(agentId);
  }

  captureAgentTimelineCursor(agentId: string): AgentCompletionCursor | null {
    return this.timelineStore.getCompletionCursor(agentId);
  }

  async getLastAssistantMessage(
    agentId: string,
    cursor?: AgentCompletionCursor | null,
  ): Promise<string | null> {
    if (cursor === undefined) {
      if (!this.timelineStore.has(agentId)) {
        return (await this.durableTimelineStore?.getLastAssistantMessage(agentId)) ?? null;
      }
      return await this.getLastAssistantMessageFromStores(agentId);
    }
    if (!this.agents.has(agentId)) return null;
    if (
      !cursor ||
      cursor.agentId !== agentId ||
      !cursor.turnId ||
      !Number.isSafeInteger(cursor.afterSeq) ||
      !Number.isSafeInteger(cursor.seq) ||
      cursor.afterSeq < 0 ||
      cursor.afterSeq > cursor.seq ||
      !this.timelineStore.has(agentId) ||
      this.timelineStore.getEpoch(agentId) !== cursor.epoch
    )
      return null;
    const rows = await this.getTimelineRows(agentId);
    if (!this.timelineStore.has(agentId) || this.timelineStore.getEpoch(agentId) !== cursor.epoch)
      return null;
    return this.getLastAssistantMessageFromTimeline(
      rows
        .filter(
          (row) =>
            row.seq > cursor.afterSeq && row.seq <= cursor.seq && row.turnId === cursor.turnId,
        )
        .map((row) => row.item),
    );
  }

  private getLastAssistantMessageFromTimeline(
    timeline: readonly AgentTimelineItem[],
  ): string | null {
    return (
      this.getLastAssistantMessageSegmentFromTimeline(timeline.map((item) => ({ item })))?.text ??
      null
    );
  }

  private getLastAssistantMessageSegmentFromTimeline(
    timeline: readonly Pick<AgentTimelineRow, "item" | "turnId">[],
  ): { text: string; startsAtBeginning: boolean } | null {
    // Collect the chunks of the last assistant message (Claude streams chunks). A turn the
    // provider starts on its own has no user message before its reply.
    const chunks: string[] = [];
    let startsAtBeginning = false;
    for (let i = timeline.length - 1; i >= 0; i--) {
      const { item } = timeline[i];
      if (chunks.length > 0 && !continuesAssistantMessage(timeline[i], timeline[i + 1])) {
        break;
      }
      if (item.type !== "assistant_message") continue;
      chunks.push(item.text);
      startsAtBeginning = i === 0;
    }

    if (!chunks.length) {
      return null;
    }

    return {
      text: chunks.toReversed().join(""),
      startsAtBeginning,
    };
  }

  private async getLastAssistantMessageFromStores(agentId: string): Promise<string | null> {
    const liveSegment = this.getLastAssistantMessageSegmentFromTimeline(
      this.timelineStore.getRows(agentId),
    );
    if (!this.durableTimelineStore) {
      return liveSegment?.text ?? null;
    }
    if (!liveSegment) {
      return await this.durableTimelineStore.getLastAssistantMessage(agentId);
    }
    if (!liveSegment.startsAtBeginning) {
      return liveSegment.text;
    }
    const lastDurableItem = await this.durableTimelineStore.getLastItem(agentId);
    if (lastDurableItem?.type !== "assistant_message") {
      return liveSegment.text;
    }
    const durableMessage = await this.durableTimelineStore.getLastAssistantMessage(agentId);
    return durableMessage ? `${durableMessage}${liveSegment.text}` : liveSegment.text;
  }

  private async getLastItemFromStores(agentId: string): Promise<AgentTimelineItem | null> {
    const lastLiveItem = this.timelineStore.getLastItem(agentId);
    return lastLiveItem ?? (await this.durableTimelineStore?.getLastItem(agentId)) ?? null;
  }

  async waitForAgentEvent(
    agentId: string,
    options?: WaitForAgentOptions,
  ): Promise<WaitForAgentResult> {
    const snapshot = this.getAgent(agentId);
    if (!snapshot) {
      throw new Error(`Agent ${agentId} not found`);
    }

    const pendingForegroundRun = this.runs.getPendingRun(agentId);
    const hasForegroundTurn =
      Boolean(snapshot.activeForegroundTurnId) || Boolean(pendingForegroundRun);

    const immediatePermission = this.peekPendingPermission(snapshot);
    if (immediatePermission) {
      return {
        status: snapshot.lifecycle,
        permission: immediatePermission,
        lastMessage: await this.getLastAssistantMessage(agentId),
      };
    }

    const initialStatus = snapshot.lifecycle;
    const initialBusy = isAgentBusy(initialStatus) || hasForegroundTurn;
    const waitForActive = options?.waitForActive ?? false;
    if (!waitForActive && !initialBusy) {
      return {
        status: initialStatus,
        permission: null,
        lastMessage: await this.getLastAssistantMessage(agentId),
      };
    }
    if (waitForActive && !initialBusy && !hasForegroundTurn) {
      return {
        status: initialStatus,
        permission: null,
        lastMessage: await this.getLastAssistantMessage(agentId),
      };
    }

    if (options?.signal?.aborted) {
      throw createAbortError(options.signal, "wait_for_agent aborted");
    }

    return await new Promise<WaitForAgentResult>((resolvePromise, reject) => {
      // Bug #1 Fix: Check abort signal AGAIN inside Promise constructor
      // to avoid race condition between pre-Promise check and abort listener registration
      if (options?.signal?.aborted) {
        reject(createAbortError(options.signal, "wait_for_agent aborted"));
        return;
      }

      let currentStatus: AgentLifecycleStatus = initialStatus;
      let hasStarted =
        isAgentBusy(initialStatus) ||
        Boolean(snapshot.activeForegroundTurnId) ||
        pendingForegroundRun?.start.status === "started";
      let terminalStatusOverride: AgentLifecycleStatus | null = null;
      let finished = false;

      // Bug #3 Fix: Declare unsubscribe and abortHandler upfront so cleanup can reference them
      let unsubscribe: (() => void) | null = null;
      let abortHandler: (() => void) | null = null;

      const cleanup = () => {
        // Clean up subscription
        if (unsubscribe) {
          try {
            unsubscribe();
          } catch {
            // ignore cleanup errors
          }
          unsubscribe = null;
        }

        // Clean up abort listener
        if (abortHandler && options?.signal) {
          try {
            options.signal.removeEventListener("abort", abortHandler);
          } catch {
            // ignore cleanup errors
          }
          abortHandler = null;
        }
      };

      const finish = (permission: AgentPermissionRequest | null) => {
        if (finished) {
          return;
        }
        finished = true;
        cleanup();
        void this.getLastAssistantMessage(agentId)
          .then((lastMessage) => {
            resolvePromise({
              status: currentStatus,
              permission,
              lastMessage,
            });
            return;
          })
          .catch(reject);
      };

      // Bug #3 Fix: Set up abort handler BEFORE subscription
      // to ensure cleanup handlers exist before callback can fire
      if (options?.signal) {
        abortHandler = () => {
          cleanup();
          reject(createAbortError(options.signal, "wait_for_agent aborted"));
        };
        options.signal.addEventListener("abort", abortHandler, { once: true });
      }

      // Bug #3 Fix: Now subscribe with cleanup handlers already in place
      // This prevents race condition if callback fires synchronously with replayState: true
      unsubscribe = this.subscribe(
        (event) => {
          if (event.type === "agent_state") {
            currentStatus = event.agent.lifecycle;
            const pending = this.peekPendingPermission(event.agent);
            if (pending) {
              finish(pending);
              return;
            }
            if (isAgentBusy(event.agent.lifecycle)) {
              hasStarted = true;
              return;
            }
            if (!waitForActive || hasStarted) {
              if (terminalStatusOverride) {
                currentStatus = terminalStatusOverride;
              }
              finish(null);
            }
            return;
          }

          if (event.type === "agent_stream") {
            if (event.event.type === "permission_requested") {
              finish(event.event.request);
              return;
            }
            if (event.event.type === "turn_failed") {
              hasStarted = true;
              terminalStatusOverride = "error";
              return;
            }
            if (event.event.type === "turn_completed") {
              hasStarted = true;
            }
            if (event.event.type === "turn_canceled") {
              hasStarted = true;
            }
          }
        },
        { agentId, replayState: true },
      );
    });
  }

  private async registerSession(
    session: AgentSession,
    openedConfig: AgentSessionConfig,
    agentId: string,
    options: {
      runtimePurpose?: AgentResumePurpose;
      restartRecovery?: RestartRecovery;
      crossHostLocalWorker?: boolean;
      managerContext?: AgentManagerContext;
      createdAt?: Date;
      updatedAt?: Date;
      lastUserMessageAt?: Date | null;
      labels?: Record<string, string>;
      metadata?: AgentMetadata;
      timeline?: AgentTimelineItem[];
      timelineRows?: AgentTimelineRow[];
      timelineNextSeq?: number;
      persistence?: AgentPersistenceHandle;
      historyPrimed?: boolean;
      lastUsage?: AgentUsage;
      sessionMetrics?: AgentMetric[];
      lastError?: string;
      attention?: AttentionState;
      /**
       * Bringing a known agent back, rather than starting a new one. Its timestamps and
       * attention come from what was already recorded, and installing the session is not
       * activity in it.
       */
      /**
       * The effective options the opening resolved before the session started. Registration
       * starts from these rather than reading the defaults again, which may have been edited
       * while the provider was opening.
       */
      launchedOptions: ProviderOptions;
      restoring?: boolean;
      /** A context rotation keeps the live identity, and with it the managed Goal. */
      retainedIdentity?: ActiveManagedAgent;
      initialTitle?: string | null;
      publishWhenReady?: boolean;
      workspaceId?: string;
      owner?: AgentOwner;
      background?: boolean;
      launchEnv?: Record<string, string>;
    },
  ): Promise<ManagedAgent> {
    let registered = false;
    try {
      this.assertAcceptingAgentRegistrations();
      const config = this.withOpenedOptions({ config: openedConfig, session });
      const resolvedAgentId = validateAgentId(agentId, "registerSession");
      if (this.agents.has(resolvedAgentId)) {
        throw new Error(`Agent with id ${resolvedAgentId} already exists`);
      }
      const initialPersistedTitle = await this.resolveInitialPersistedTitle(
        resolvedAgentId,
        config,
        options?.initialTitle ?? null,
      );

      const now = new Date();
      const { durableTimelineHasRows } = await this.initializeAgentTimelineForRegister({
        agentId: resolvedAgentId,
        now,
        options,
      });

      const replacement = this.buildManagedAgentForRegister({
        resolvedAgentId,
        session,
        config,
        effectiveOptions: this.openedEffectiveOptions({
          session,
          launchedOptions: options.launchedOptions,
        }),
        now,
        durableTimelineHasRows,
        background: options?.background === true,
        options,
      });
      const retainedGoal = options?.retainedIdentity
        ? {
            managedGoal: options.retainedIdentity.managedGoal,
            managedGoalObserved: options.retainedIdentity.managedGoalObserved,
            goalHistoryProofs: options.retainedIdentity.goalHistoryProofs,
          }
        : undefined;
      // A context rotation retains the managed Goal's original live identity and authority.
      const managed = options?.retainedIdentity
        ? Object.assign(options.retainedIdentity, replacement)
        : replacement;
      await this.restoreManagerContextForRegistration(managed, options);
      if (retainedGoal) Object.assign(managed, retainedGoal);
      else await this.restoreManagedGoalForRegister(managed, options);
      const previousReview = await this.readNativeReviewForRegistration(
        resolvedAgentId,
        options?.restoring,
      );

      // Read history before publishing the agent: a provider failure must leave the
      // session unregistered so the registration catch closes it.
      const startupHistory: AgentStreamEvent[] = [];
      if (session.initialTimeline?.length && !managed.historyPrimed) {
        for await (const event of session.streamHistory()) {
          startupHistory.push(limitAgentStreamEventContent(event));
        }
      }

      this.assertAcceptingAgentRegistrations();
      this.runtimeCleanupIdentities.set(session, Object.freeze({ openedAt: Date.now() }));
      this.agents.set(resolvedAgentId, managed);
      await this.activateRegisteredSession(managed);
      this.adoptRegisteredSession(session, config, resolvedAgentId, managed, options);
      this.idleRuntimeActivity.touch(resolvedAgentId);
      registered = true;
      // The agent now runs this launch, so its plugin open describes the running session.
      this.pluginSessions?.sessionLaunched(resolvedAgentId);
      // Initialize previousStatus to track transitions
      this.previousStatuses.set(resolvedAgentId, managed.lifecycle);
      if (session.initialTimeline?.length) {
        if (!managed.historyPrimed) {
          // Legacy/imported chats need their existing history before startup rows.
          await this.primeTimelineFromLegacyProviderHistory(managed, false, startupHistory);
        } else {
          for (const entry of buildImportedTimelineRows(session.initialTimeline)) {
            this.recordTimeline(managed.id, entry.item, { timestamp: entry.timestamp });
          }
        }
        this.refreshSessionPersistence(managed);
      }
      await this.refreshRuntimeInfo(managed, { emit: false });
      this.restoreNativeReviewForRegistration(managed, previousReview, config, session);
      this.assertAgentRegistrationActive(managed);
      await this.persistSnapshot(managed, {
        title: initialPersistedTitle,
      });
      this.assertAgentRegistrationActive(managed);
      if (!options?.publishWhenReady) {
        this.emitState(managed, { persist: false });
      }

      await this.refreshSessionState(managed, { emit: false });
      this.assertAgentRegistrationActive(managed);
      managed.lifecycle = "idle";
      // Stamping now over a restored timestamp rewrote the workspace's "last used" in the
      // sidebar every time a chat was reopened, because workspace `statusEnteredAt` is
      // re-derived from persisted agent `updatedAt` on every daemon start.
      if (!options?.restoring) {
        this.touchUpdatedAt(managed);
      }
      await this.persistSnapshot(managed);
      this.assertAgentRegistrationActive(managed);
      this.emitState(managed, { persist: false });
      this.subscribeToSession(managed);
      await this.drainSessionEvents(managed.id);
      this.assertAgentRegistrationActive(managed);
      return { ...managed };
    } catch (error) {
      if (!registered) {
        await this.closeUnregisteredSession(session);
      }
      throw error;
    }
  }

  private setRestartRecoveryIntent(
    agent: ManagedAgent,
    turnId: string | undefined,
    options?: AgentRunOptions,
  ): void {
    agent.restartRecovery = {
      turnId,
      clientMessageId: options?.clientMessageId,
      principalId: options?.restartPrincipalId ?? agent.restartRecovery?.principalId,
      requiresLiveSession:
        Boolean(
          options?.managedGoalContinuation ||
          options?.goalHandoffStart ||
          options?.goalHandoffSource,
        ) ||
        (Boolean(options?.assertCanRun) &&
          !options?.restartPrincipalId &&
          !options?.isRestartRecovery &&
          options?.durableLocalOwner !== true) ||
        this.isRemoteModelProvider(agent.provider) ||
        agent.crossHostLocalWorker === true,
    };
  }

  private async restoreManagedGoalForRegister(
    agent: ActiveManagedAgent,
    options?: { restoring?: boolean },
  ): Promise<void> {
    if (!options?.restoring) return;
    const record = await this.registry?.get(agent.id);
    agent.managedGoal = restoreManagedGoal(record?.managedGoal);
    agent.managedGoalObserved = Boolean(record?.managedGoalObserved || agent.managedGoal);
    agent.goalHistoryProofs = record?.goalHistoryProofs;
  }

  private async restoreManagerContextForRegistration(
    managed: ManagedAgent,
    options?: { managerContext?: AgentManagerContext; runtimePurpose?: AgentResumePurpose },
  ): Promise<void> {
    const storedContext =
      options?.managerContext ?? (await this.registry?.get(managed.id))?.managerContext;
    if (storedContext)
      managed.managerContext = {
        ...storedContext,
        state: options?.runtimePurpose === "history" ? storedContext.state : "ready",
      };
  }

  private async readNativeReviewForRegistration(
    agentId: string,
    restoring: boolean | undefined,
  ): Promise<StoredAgentRecord | null | undefined> {
    if (!restoring) return null;
    return this.registry?.get(agentId);
  }

  /** Historical findings survive a restore only across the exactly identified native session. */
  private restoreNativeReviewForRegistration(
    managed: ActiveManagedAgent,
    previousReview: StoredAgentRecord | null | undefined,
    config: AgentSessionConfig,
    session: AgentSession,
  ): void {
    if (
      previousReview &&
      previousReview.cwd === config.cwd &&
      previousReview.provider === config.provider &&
      managed.runtimeInfo
    )
      managed.runtimeInfo = retainNativeReview(
        previousReview.runtimeInfo,
        managed.runtimeInfo,
        previousReview.persistence,
        session.describePersistence(),
      );
  }

  private assertAcceptingAgentRegistrations(): void {
    if (!this.acceptingAgentRegistrations) {
      throw new AgentManagerShuttingDownError();
    }
  }

  private assertAgentRegistrationActive(agent: ActiveManagedAgent): void {
    if (!this.acceptingAgentRegistrations || this.agents.get(agent.id) !== agent) {
      throw new AgentManagerShuttingDownError();
    }
  }

  private adoptRegisteredSession(
    session: AgentSession,
    config: AgentSessionConfig,
    agentId: string,
    managed: ActiveManagedAgent,
    options?: { workspaceId?: string; owner?: AgentOwner },
  ): void {
    try {
      this.startupCleanup.adopt(session, {
        agentId,
        cwd: config.cwd,
        workspaceId: options?.workspaceId,
        owner: options?.owner,
      });
    } catch (error) {
      if (this.agents.get(agentId) === managed) this.agents.delete(agentId);
      throw error;
    }
  }

  private async activateRegisteredSession(agent: ActiveManagedAgent): Promise<void> {
    // Scoped native initialization needs the staged caller, but must succeed
    // before idle publication/persistence. The registration catch owns disposal.
    try {
      await agent.session.activateAfterRegistration?.();
      this.assertAgentRegistrationActive(agent);
    } catch (error) {
      if (this.agents.get(agent.id) === agent) this.agents.delete(agent.id);
      throw error;
    }
  }

  private async closeUnregisteredSession(session: AgentSession): Promise<void> {
    this.startupCleanup.quarantine(session);
    try {
      await session.close();
    } catch (error) {
      this.logger.warn({ err: error }, "Failed to close unregistered agent session");
    }
  }

  private async requireExternalMcpSupport(
    session: AgentSession,
    launchConfig: AgentSessionConfig,
    launchContext: AgentLaunchContext = {},
  ): Promise<void> {
    try {
      if (this.songNativeMcp && !(await this.songNativeMcp.register(session, launchConfig)))
        throw new Error("SONG_CONNECTIONS_PROVIDER_UNSUPPORTED");
    } catch (error) {
      await this.closeUnregisteredSession(session);
      throw error;
    }
    if (
      Object.keys(stripInternalPaseoMcpServer(launchConfig).mcpServers ?? {}).length === 0 ||
      session.capabilities.supportsMcpServers === true
    ) {
      // Saved-connection diagnostics read the launch this session actually received.
      observeToolConnectionLaunch(
        session,
        launchConfig.mcpServers,
        this.nativeMcpLineage(launchConfig.provider),
      );
      return;
    }
    await this.closeUnregisteredSession(session);
    throw this.unsupportedMcpError(launchConfig, launchContext);
  }

  private unsupportedMcpError(config: AgentSessionConfig, context: AgentLaunchContext): Error {
    const owners = [...new Set(Object.values(context.mcpServerOwners ?? {}))];
    const source = owners.length ? ` (plugin ${owners.join(", ")})` : "";
    return new Error(`Provider '${config.provider}' does not support MCP servers${source}`);
  }

  private async initializeAgentTimelineForRegister(params: {
    agentId: string;
    now: Date;
    options:
      | {
          timeline?: AgentTimelineItem[];
          timelineRows?: AgentTimelineRow[];
          timelineNextSeq?: number;
          persistence?: AgentPersistenceHandle;
          createdAt?: Date;
          updatedAt?: Date;
        }
      | undefined;
  }): Promise<{ durableTimelineHasRows: boolean }> {
    const { agentId, now, options } = params;
    const timelineAlreadyPrimed = this.timelineStore.has(agentId);
    const explicitTimelineSeed = buildExplicitTimelineSeedForRegister(now, options);
    const shouldSeedFromDurable =
      !explicitTimelineSeed && !this.timelineStore.has(agentId) && this.durableTimelineStore;
    const durableTimelineSeed = shouldSeedFromDurable
      ? await this.loadCommittedTimelineSeed(agentId, now)
      : null;
    const durableTimelineHasRows =
      timelineAlreadyPrimed ||
      (durableTimelineSeed != null && (durableTimelineSeed.nextSeq ?? 1) > 1);
    const timelineSeed = explicitTimelineSeed ?? durableTimelineSeed;
    if (timelineSeed || !this.timelineStore.has(agentId)) {
      this.timelineStore.initialize(agentId, timelineSeed ?? { timestamp: now.toISOString() });
    }
    if (this.durableTimelineStore?.ensureCommittedEpoch) {
      const epoch = await this.durableTimelineStore.ensureCommittedEpoch(
        agentId,
        this.timelineStore.getEpoch(agentId),
      );
      if (epoch !== this.timelineStore.getEpoch(agentId))
        this.timelineStore.initialize(agentId, {
          ...timelineSeed,
          epoch,
          rows: this.timelineStore.getRows(agentId),
          nextSeq: this.timelineStore.getCursor(agentId).seq + 1,
        });
    }
    if (options?.timelineRows?.length) {
      this.durableTimeline.enqueueDurableTimelineBulkInsert(agentId, options.timelineRows);
    }
    return { durableTimelineHasRows };
  }

  private buildManagedAgentForRegister(params: {
    resolvedAgentId: string;
    session: AgentSession;
    config: AgentSessionConfig;
    effectiveOptions: ProviderOptions;
    now: Date;
    durableTimelineHasRows: boolean;
    background: boolean;
    options:
      | {
          createdAt?: Date;
          updatedAt?: Date;
          lastUserMessageAt?: Date | null;
          labels?: Record<string, string>;
          metadata?: AgentMetadata;
          historyPrimed?: boolean;
          lastUsage?: AgentUsage;
          sessionMetrics?: AgentMetric[];
          lastError?: string;
          attention?: AttentionState;
          persistence?: AgentPersistenceHandle;
          workspaceId?: string;
          owner?: AgentOwner;
          launchEnv?: Record<string, string>;
          restartRecovery?: RestartRecovery;
          crossHostLocalWorker?: boolean;
        }
      | undefined;
  }): ActiveManagedAgent {
    const {
      resolvedAgentId,
      session,
      config,
      effectiveOptions,
      now,
      durableTimelineHasRows,
      options,
    } = params;
    return {
      id: resolvedAgentId,
      provider: config.provider,
      cwd: config.cwd,
      workspaceId: options?.workspaceId,
      owner: options?.owner,
      launchEnv: options?.launchEnv,
      session,
      capabilities: session.capabilities,
      config,
      // What the session opened with. Provider defaults edited later reach it when it next opens.
      effectiveOptions,
      runtimeInfo: undefined,
      lifecycle: "initializing",
      createdAt: options?.createdAt ?? now,
      updatedAt: options?.updatedAt ?? now,
      availableModes: [],
      currentModeId: null,
      pendingPermissions: new Map<string, AgentPermissionRequest>(),
      bufferedPermissionResolutions: new Map(),
      inFlightPermissionResponses: new Set(),
      pendingReplacement: false,
      activeForegroundTurnId: null,
      activeTurnId: null,
      activeTurnStartedAt: null,
      foregroundTurnWaiters: new Set<ForegroundTurnWaiter>(),
      finalizedForegroundTurnIds: new Set<string>(),
      unsubscribeSession: null,
      persistence: normalizePersistenceForConfig(
        options?.persistence ?? session.describePersistence(),
        config,
      ),
      historyPrimed: options?.historyPrimed ?? durableTimelineHasRows,
      lastUserMessageAt: options?.lastUserMessageAt ?? null,
      lastUsage: options?.lastUsage,
      sessionMetrics: options?.sessionMetrics,
      lastError: options?.lastError,
      attention: resolveInitialAttention(options?.attention),
      internal: config.internal ?? false,
      background: params.background,
      ...agentEntityData(options),
      restartRecovery: options?.restartRecovery,
      crossHostLocalWorker: options?.crossHostLocalWorker,
    } as ActiveManagedAgent;
  }

  private async loadCommittedTimelineSeed(
    agentId: string,
    now: Date,
  ): Promise<SeedAgentTimelineOptions> {
    if (!this.durableTimelineStore) {
      return { timestamp: now.toISOString() };
    }
    if (this.durableTimelineStore.getCommittedSnapshot) {
      const snapshot = await this.durableTimelineStore.getCommittedSnapshot(agentId);
      return { ...snapshot, timestamp: now.toISOString() };
    }
    const rows = await this.durableTimelineStore.getCommittedRows(agentId);
    const proposed = (await this.durableTimelineStore.getCommittedEpoch?.(agentId)) ?? randomUUID();
    const epoch =
      (await this.durableTimelineStore.ensureCommittedEpoch?.(agentId, proposed)) ?? proposed;
    return {
      rows,
      epoch,
      nextSeq: (await this.durableTimelineStore.getLatestCommittedSeq(agentId)) + 1,
      timestamp: now.toISOString(),
    };
  }

  private prepareAgentForClosure(
    agent: LiveManagedAgent,
    cancelReason: string,
    retainGoal = false,
  ): ManagedAgentClosed {
    this.agentStreamCoalescer.flushAndDiscard(agent.id);
    if (!retainGoal) this.managedGoals.forget(agent.id);
    this.agents.delete(agent.id);
    this.idleRuntimeActivity.forget(agent.id);
    this.previousStatuses.delete(agent.id);
    if (agent.unsubscribeSession) {
      agent.unsubscribeSession();
      agent.unsubscribeSession = null;
    }
    this.runs.cancelWaiters(agent, (turnId) => ({
      type: "turn_canceled",
      provider: agent.provider,
      reason: cancelReason,
      turnId,
    }));
    this.runs.clearAgentRun(agent.id);
    return {
      ...agent,
      lifecycle: "closed",
      session: null,
      activeForegroundTurnId: null,
      activeTurnId: null,
      activeTurnStartedAt: null,
      pendingPermissions: new Map(),
      bufferedPermissionResolutions: new Map(),
      inFlightPermissionResponses: new Set(),
      pendingReplacement: false,
      foregroundTurnWaiters: new Set(),
      finalizedForegroundTurnIds: new Set(),
      unsubscribeSession: null,
    };
  }

  private discardRetainedAgentState(agentId: string): void {
    this.timelineStore.delete(agentId);
    this.paseoToolPolicies.delete(agentId);
    this.detachPluginTools(agentId);
    for (const event of this.providerSubagents.deleteParent(agentId)) {
      this.dispatch({ type: "provider_subagent", event });
    }
    this.clearProviderBackgroundWork(agentId);
  }

  private emitClosedAgent(
    agent: ManagedAgentClosed,
    options?: { persist?: boolean; emitState?: boolean },
  ): void {
    if (options?.emitState !== false) {
      this.emitState(agent, options);
    }
    if (!agent.internal) {
      this.pluginLifecycle?.emit("agent.close.after", {
        agent: describeHookAgent({ ...agent, title: agent.config.title }),
      });
    }
  }
  private subscribeToSession(agent: ActiveManagedAgent): void {
    if (agent.unsubscribeSession) {
      return;
    }
    const agentId = agent.id;
    const unsubscribe = agent.session.subscribe((event: AgentStreamEvent) => {
      if (this.agents.get(agentId) === agent) this.noteAgentActivity(agentId);
      this.enqueueSessionEvent(agentId, event);
    });
    agent.unsubscribeSession = unsubscribe;
  }

  private enqueueSessionEvent(agentId: string, event: AgentStreamEvent): void {
    this.logger.trace(
      {
        agentId,
        provider: event.provider,
        sessionId: this.agents.get(agentId)?.persistence?.sessionId ?? undefined,
        turnId: getAgentStreamEventTurnId(event),
        event,
      },
      "agent.manager.enqueue",
    );
    const steerBarrier = this.steerEventBarriers.get(agentId);
    if (steerBarrier) {
      steerBarrier.events.push(event);
      return;
    }
    const pendingRun = this.runs.getPendingRun(agentId);
    if (pendingRun?.start.status === "pending") {
      pendingRun.stagedEvents.push(event);
      return;
    }
    const previous = this.sessionEventTails.get(agentId) ?? Promise.resolve();
    const next = previous
      .catch(() => undefined)
      .then(async () => {
        const current = this.agents.get(agentId);
        if (!current) {
          return;
        }
        if (current.session == null) {
          return;
        }
        this.logger.trace(
          {
            agentId,
            provider: event.provider,
            sessionId: current.persistence?.sessionId ?? undefined,
            turnId: getAgentStreamEventTurnId(event),
            event,
          },
          "agent.manager.dequeue",
        );
        await this.dispatchSessionEvent(current, event);
        return;
      })
      .catch((err) => {
        this.logger.error(
          { err, agentId, eventType: event.type },
          "Failed to process session event",
        );
      });

    this.sessionEventTails.set(agentId, next);
    this.trackBackgroundTask(next);
    void next.finally(() => {
      if (this.sessionEventTails.get(agentId) === next) {
        this.sessionEventTails.delete(agentId);
      }
    });
  }

  /**
   * Provider mutations may synchronously emit config events that are processed through the
   * asynchronous session queue. Apply those events before committing the mutation's explicit
   * manager state so call order remains authoritative.
   */
  private async drainSessionEvents(agentId: string): Promise<void> {
    while (true) {
      const tail = this.sessionEventTails.get(agentId);
      if (!tail) {
        return;
      }
      await tail;
      if (this.sessionEventTails.get(agentId) === tail) {
        return;
      }
    }
  }

  private async dispatchSessionEvent(
    agent: ActiveManagedAgent,
    event: AgentStreamEvent,
  ): Promise<void> {
    const terminalTurnId = getAgentStreamEventTurnId(event) ?? agent.activeForegroundTurnId;
    if (isTurnTerminalEvent(event) && terminalTurnId === agent.activeForegroundTurnId) {
      finishMultitaskTeam(this, agent.id);
    }
    if (event.type === "provider_subagent") {
      const update = this.providerSubagents.apply(agent.id, event.provider, event.event);
      this.dispatch({ type: "provider_subagent", event: update });
      return;
    }
    if (event.type === "usage_observed") {
      this.usageResets.observe(agent.provider, event.windows);
      for (const listener of this.usageListeners) listener(agent.id, event);
      return;
    }
    if (event.type === "background_work") {
      const items =
        event.items === null
          ? this.backgroundWork.clear(agent.id)
          : this.backgroundWork.apply(agent.id, event.items);
      this.publishBackgroundWork(agent.id, items);
      return;
    }
    // Resolve notice membership before selecting the foreground run's waiters.
    if (event.type === "timeline" && event.item.type === "notification") {
      event = attachManagedTurnIdentity(agent, event, false).event;
    }
    const turnId = getAgentStreamEventTurnId(event);
    const matchingWaiters = this.runs.getMatchingWaiters(agent, turnId);
    this.logger.trace(
      {
        agentId: agent.id,
        provider: event.provider,
        sessionId: agent.persistence?.sessionId ?? undefined,
        turnId,
        matchingWaiterCount: matchingWaiters.length,
        event,
      },
      "agent.manager.dispatch_session_event",
    );

    const shouldNotifyWaiters = await this.handleStreamEvent(agent, event);

    if (!shouldNotifyWaiters) {
      return;
    }

    this.runs.notifyWaiters(matchingWaiters, event, {
      terminal: isTurnTerminalEvent(event),
    });
    this.logger.trace(
      {
        agentId: agent.id,
        provider: event.provider,
        sessionId: agent.persistence?.sessionId ?? undefined,
        turnId,
        notifiedWaiterCount: matchingWaiters.length,
        terminal: isTurnTerminalEvent(event),
        event,
      },
      "agent.manager.notify_waiters",
    );
  }

  private async resolveInitialPersistedTitle(
    agentId: string,
    config: AgentSessionConfig,
    fallbackTitle: string | null,
  ): Promise<string | null> {
    const existing = await this.registry?.get(agentId);
    if (existing) {
      return existing.title ?? null;
    }
    const explicitTitle =
      typeof config.title === "string" && config.title.trim().length > 0
        ? config.title.trim()
        : null;
    return explicitTitle ?? fallbackTitle;
  }

  private async persistSnapshot(
    agent: ManagedAgent,
    options?: { title?: string | null; internal?: boolean },
  ): Promise<void> {
    if (!this.registry) {
      return;
    }
    // Don't persist internal agents - they're ephemeral system tasks
    if (agent.internal) {
      return;
    }
    await this.registry.applySnapshot(agent, options);
  }

  private requireRegistry(): AgentStorage {
    if (!this.registry) {
      throw new Error("Agent storage unavailable");
    }
    return this.registry;
  }

  /**
   * Provider-side mode switches (ACP current_mode_update, in-session
   * commands, permission-driven transitions) must land in config.modeId too —
   * reloadAgentSession and the persisted record derive the resumed session's
   * mode from it, so leaving it stale silently downgrades the mode on resume.
   */
  private applyObservedMode(agent: ActiveManagedAgent, modeId: string | null): void {
    agent.currentModeId = modeId;
    // A Manager launches under its own strict profile: that mode must not overwrite the
    // ordinary mode saved for the conversation, or turning the role off would lose it.
    if (modeId != null && !agent.config.managerCoordinator) {
      agent.config.modeId = modeId;
    }
  }

  private async refreshSessionState(
    agent: ActiveManagedAgent,
    options?: { emit?: boolean },
  ): Promise<void> {
    try {
      const modes = await agent.session.getAvailableModes();
      agent.availableModes = modes;
    } catch {
      agent.availableModes = [];
    }

    try {
      this.applyObservedMode(agent, await agent.session.getCurrentMode());
    } catch {
      agent.currentModeId = null;
    }

    try {
      const pending = agent.session.getPendingPermissions();
      agent.pendingPermissions = this.withSitePrompts(agent.id, pending);
    } catch {
      agent.pendingPermissions.clear();
    }

    this.syncControls(agent);
    await this.refreshRuntimeInfo(agent, options);
  }

  private async refreshRuntimeInfo(
    agent: ActiveManagedAgent,
    options?: { emit?: boolean },
  ): Promise<void> {
    try {
      const newInfo = retainNativeReview(
        agent.runtimeInfo,
        await agent.session.getRuntimeInfo(),
        agent.persistence,
        agent.session.describePersistence(),
      );
      const changed =
        newInfo.model !== agent.runtimeInfo?.model ||
        newInfo.thinkingOptionId !== agent.runtimeInfo?.thinkingOptionId ||
        newInfo.sessionId !== agent.runtimeInfo?.sessionId ||
        newInfo.modeId !== agent.runtimeInfo?.modeId;
      agent.runtimeInfo = newInfo;
      if (hasNativeGoalRuntime(newInfo))
        this.trackBackgroundTask(this.managedGoals.suspendNative(agent.id));
      if (this.authorizeManagedGoal && agent.nativeGoalCommands === undefined) {
        const commands = (await agent.session.listCommands?.()) ?? [];
        agent.nativeGoalCommands = commands.some(
          (command) => command.name.replace(/^\//u, "") === "goal",
        );
      }
      if (!agent.persistence && newInfo.sessionId) {
        agent.persistence = normalizePersistenceForConfig(
          { provider: agent.provider, sessionId: newInfo.sessionId },
          agent.config,
        );
      }
      // Emit state if runtimeInfo changed so clients get the updated model
      if (changed && options?.emit !== false) {
        this.emitState(agent);
      }
    } catch {
      // Keep existing runtimeInfo if refresh fails.
    }
  }

  private async hydrateTimelineFromLegacyProviderHistory(
    agent: ActiveManagedAgent,
    options?: HydrateTimelineOptions,
  ): Promise<void> {
    if (agent.historyPrimed && !options?.force) {
      return;
    }

    const broadcast = options?.broadcast ?? false;
    const broadcastTimeline = options?.broadcastTimeline ?? broadcast;

    if (options?.force) {
      await this.forceHydrateTimelineFromLegacyProviderHistory(
        agent,
        typeof broadcast === "function" ? broadcast() : broadcast,
        typeof broadcastTimeline === "function" ? broadcastTimeline() : broadcastTimeline,
      );
      return;
    }

    await this.primeTimelineFromLegacyProviderHistory(agent, broadcast);
  }

  private async forceHydrateTimelineFromLegacyProviderHistory(
    agent: ActiveManagedAgent,
    broadcast: boolean,
    broadcastTimeline: boolean,
  ): Promise<void> {
    this.invalidateTimelineSnapshot(agent.id);
    const historyEntries: ProviderHistoryEntry[] = [];
    const providerSubagentEvents: Extract<AgentStreamEvent, { type: "provider_subagent" }>[] = [];
    for await (const rawEvent of agent.session.streamHistory()) {
      const event = limitAgentStreamEventContent(rawEvent);
      if (event.type === "provider_subagent") {
        providerSubagentEvents.push(event);
      } else {
        historyEntries.push(...providerHistoryEntries(this.sanitizedHistoryEvent(agent, event)));
      }
    }

    this.agentStreamCoalescer.flushAndDiscard(agent.id);
    await this.deleteCommittedTimeline(agent.id);
    this.timelineStore.delete(agent.id);
    this.timelineStore.initialize(agent.id, { timestamp: new Date().toISOString() });
    agent.historyPrimed = true;

    for (const event of this.providerSubagents.deleteParent(agent.id)) {
      if (broadcast) {
        this.dispatch({ type: "provider_subagent", event });
      }
    }
    for (const event of providerSubagentEvents) {
      const update = this.providerSubagents.apply(agent.id, event.provider, event.event);
      if (broadcast) {
        this.dispatch({ type: "provider_subagent", event: update });
      }
    }
    for (const entry of historyEntries) {
      const replayed = this.replayProviderHistoryEntry(agent, entry);
      if (replayed && broadcastTimeline) {
        this.dispatchStream(agent.id, replayed.event, {
          seq: replayed.row.seq,
          epoch: this.timelineStore.getEpoch(agent.id),
          timestamp: replayed.row.timestamp,
        });
      }
    }
    this.publishTimelineSnapshot(agent);
    this.touchUpdatedAt(agent);
    this.emitState(agent);
  }

  /** Goal-mode proofs are checked before a replayed row can claim a goal change. */
  private sanitizedHistoryEvent(
    agent: ActiveManagedAgent,
    event: AgentStreamEvent,
  ): AgentStreamEvent {
    if (event.type !== "timeline") return event;
    return {
      ...event,
      item: sanitizeGoalHistoryItem(event.item, agent.goalHistoryProofs ?? [], event.turnId),
    };
  }

  /**
   * Returns the row a replayed timeline event wrote. Metrics write no row: turn
   * metrics land on one already written, session metrics on the agent.
   */
  private replayProviderHistoryEntry(
    agent: ActiveManagedAgent,
    entry: ProviderHistoryEntry,
  ): ReplayedTimelineRow | null {
    if (entry.type === "turn_metrics") {
      this.stampTurnMetrics(agent.id, entry.metrics);
      return null;
    }
    if (entry.type === "session_metrics") {
      agent.sessionMetrics = entry.metrics;
      return null;
    }
    const { event: rawEvent } = entry;
    // A replayed prompt shows the attachments it was sent with, from the retained archive.
    const event =
      rawEvent.item.type === "user_message"
        ? {
            ...rawEvent,
            item: this.sentAttachmentArchive?.enrich(agent.id, rawEvent.item) ?? rawEvent.item,
          }
        : rawEvent;
    const row = this.recordTimeline(
      agent.id,
      event.item,
      event.timestamp ? { timestamp: event.timestamp } : undefined,
    );
    return { event, row };
  }

  private async primeTimelineFromLegacyProviderHistory(
    agent: ActiveManagedAgent,
    broadcast: boolean | (() => boolean),
    history:
      | AsyncIterable<AgentStreamEvent>
      | Iterable<AgentStreamEvent> = agent.session.streamHistory(),
  ): Promise<void> {
    const deferredBroadcast = typeof broadcast === "function";
    const historyEntries: ProviderHistoryEntry[] = [];
    const historySubagentEvents: Extract<AgentStreamEvent, { type: "provider_subagent" }>[] = [];
    agent.historyPrimed = false;
    try {
      // Collect the whole replay before touching either store. A stream that fails
      // halfway then leaves the committed timeline as it was, instead of a partial
      // copy the next attempt would append to.
      for await (const rawEvent of history) {
        const event = limitAgentStreamEventContent(rawEvent);
        if (event.type === "provider_subagent") {
          historySubagentEvents.push(event);
          continue;
        }
        historyEntries.push(...providerHistoryEntries(this.sanitizedHistoryEvent(agent, event)));
      }
    } catch (error) {
      this.logger.warn({ err: error, agentId: agent.id }, "Failed to hydrate provider history");
      throw error;
    }

    // The replay is the timeline, so drop the rows a previous hydration committed.
    // Keeping them would leave getTimelineRows reading one copy per hydration.
    await this.deleteCommittedTimeline(agent.id);

    const timelineEvents: ReplayedTimelineRow[] = [];
    const providerSubagentEvents: AgentManagerEvent[] = [];
    for (const event of historySubagentEvents) {
      const update = this.providerSubagents.apply(agent.id, event.provider, event.event);
      const managerEvent: AgentManagerEvent = { type: "provider_subagent", event: update };
      if (deferredBroadcast) {
        providerSubagentEvents.push(managerEvent);
      } else if (broadcast) {
        this.dispatch(managerEvent);
      }
    }
    for (const entry of historyEntries) {
      const replayed = this.replayProviderHistoryEntry(agent, entry);
      if (!replayed) continue;
      if (deferredBroadcast) {
        timelineEvents.push(replayed);
      } else if (broadcast) {
        this.dispatchStream(agent.id, replayed.event, {
          seq: replayed.row.seq,
          epoch: this.timelineStore.getEpoch(agent.id),
          timestamp: replayed.row.timestamp,
        });
      }
    }
    agent.historyPrimed = true;
    this.publishTimelineSnapshot(agent);
    if (historyEntries.some((entry) => entry.type === "session_metrics")) {
      this.emitState(agent);
    }

    if (typeof broadcast !== "function" || !broadcast()) {
      return;
    }
    for (const event of providerSubagentEvents) {
      this.dispatch(event);
    }
    for (const { event, row } of timelineEvents) {
      this.dispatchStream(agent.id, event, {
        seq: row.seq,
        epoch: this.timelineStore.getEpoch(agent.id),
        timestamp: row.timestamp,
      });
    }
  }

  private notifyForegroundTurnWaiters(agentId: string, event: AgentStreamEvent): void {
    const turnId = getAgentStreamEventTurnId(event);
    if (turnId == null) {
      return;
    }

    const agent = this.agents.get(agentId);
    if (!agent) {
      return;
    }

    this.runs.notifyAgentWaiters(agent, event);
    this.logger.trace(
      {
        agentId,
        provider: event.provider,
        sessionId: agent.persistence?.sessionId ?? undefined,
        turnId,
        event,
      },
      "agent.manager.notify_waiters.coalesced",
    );
  }

  private observeManagedGoalMessage(
    agent: ActiveManagedAgent,
    event: AgentStreamEvent,
    isForeground: boolean,
    options?: HandleStreamEventOptions,
  ): AgentStreamEvent {
    if (event.type !== "timeline") return event;
    if (options?.fromHistory)
      return {
        ...event,
        item: sanitizeGoalHistoryItem(event.item, agent.goalHistoryProofs ?? [], event.turnId),
      };
    if (event.item.type === "user_message" && event.item.messageId && event.turnId) {
      const proofTurnId = event.turnId;
      const proof = agent.goalHistoryProofs?.find((entry) => entry.turnId === proofTurnId);
      if (proof && event.item.text.endsWith(proof.instructions))
        this.rememberGoalMessageId(proof, event.item.messageId);
    }
    if (event.item.type === "user_message")
      event = {
        ...event,
        item: sanitizeGoalHistoryItem(event.item, agent.goalHistoryProofs ?? [], event.turnId),
      };
    const token = isForeground ? this.runs.getPendingRun(agent.id)?.token : undefined;
    if (event.item.type !== "assistant_message") {
      if (event.item.type === "tool_call" || event.item.type === "user_message")
        this.managedGoals.boundary(agent.id, token, event.item.type === "tool_call");
      return event;
    }
    return {
      ...event,
      item: {
        ...event.item,
        text: this.managedGoals.assistantText(
          agent.id,
          token,
          event.item.text,
          event.item.messageId,
        ),
      },
    };
  }

  private rememberSubmittedGoalEcho(
    agent: ManagedAgent,
    turnId: string,
    echo: Extract<AgentStreamEvent, { type: "timeline" }> | undefined,
  ): void {
    const proof = agent.goalHistoryProofs?.find((entry) => entry.turnId === turnId);
    if (proof && echo?.item.type === "user_message" && echo.item.messageId)
      this.rememberGoalMessageId(proof, echo.item.messageId);
  }

  private rememberGoalMessageId(proof: GoalHistoryProof, messageId: string): void {
    if (!proof.messageId) {
      proof.messageId = messageId;
      return;
    }
    if (proof.messageId === messageId) return;
    const aliases = (proof.messageIdAliases ??= []);
    if (aliases.length < 32 && !aliases.includes(messageId)) aliases.push(messageId);
  }

  private settleManagedGoalEvent(
    agent: ActiveManagedAgent,
    event: AgentStreamEvent,
    token: string | undefined,
    disposition: ActiveTurnTerminalDisposition,
  ): void {
    if (
      disposition !== "closed_current" ||
      (!agent.managedGoal && !this.managedGoals.hasTurn(agent.id, token))
    )
      return;
    if (
      event.type !== "turn_completed" &&
      event.type !== "turn_canceled" &&
      event.type !== "turn_failed"
    )
      return;
    const task = this.managedGoals
      .settled(agent.id, token, event.type, getAgentStreamEventTurnId(event))
      .catch(() => {
        this.logger.warn({ code: "AGENT_GOAL_UNAVAILABLE" }, "Goal lifecycle update failed");
      });
    this.backgroundTasks.add(task);
    void task.finally(() => this.backgroundTasks.delete(task));
  }

  private async handleStreamEvent(
    agent: ActiveManagedAgent,
    event: AgentStreamEvent,
    options?: HandleStreamEventOptions,
  ): Promise<boolean> {
    event = limitAgentStreamEventContent(event);
    const identified = attachManagedTurnIdentity(agent, event, options?.fromHistory === true);
    event = identified.event;
    const eventTurnId = identified.turnId;
    const isForegroundEvent = agent.activeForegroundTurnId === eventTurnId;
    event = this.observeManagedGoalMessage(agent, event, isForegroundEvent, options);
    if (this.isHiddenGoalChunk(event, isForegroundEvent)) return false;
    this.traceHandleStreamEventStart(agent, event, eventTurnId, isForegroundEvent);
    if (
      eventTurnId &&
      isTurnTerminalEvent(event) &&
      this.runs.hasFinalizedTurn(agent, eventTurnId) &&
      this.runs.getTurnId(agent.id) !== eventTurnId
    ) {
      return false;
    }

    // Only update timestamp for live events, not history replay
    if (!options?.fromHistory) {
      this.touchUpdatedAt(agent);
      if (this.agentStreamCoalescer.handle(agent.id, event)) {
        this.traceCoalescerBuffered(agent, event, eventTurnId);
        return false;
      }
      this.agentStreamCoalescer.flushFor(agent.id);
    }

    let terminalDisposition: ActiveTurnTerminalDisposition = "untracked";
    if (isTurnTerminalEvent(event)) {
      terminalDisposition = this.applyActiveTurnTerminal(
        agent,
        eventTurnId,
        options?.fromHistory === true,
      );
    }

    event = this.settleTurnMetrics({ agent, event, options, terminalDisposition });

    const flags: StreamEventFlags = { shouldDispatchEvent: true, shouldNotifyWaiters: true };

    const dispatchPromise = this.dispatchStreamEventByType({
      agent,
      event,
      options,
      isForegroundEvent,
      eventTurnId,
      terminalDisposition,
      flags,
    });
    if (dispatchPromise) {
      await dispatchPromise;
    }

    if (!options?.fromHistory) {
      if (isTurnTerminalEvent(event)) {
        const pendingRun = this.runs.getPendingRun(agent.id);
        const notificationSources = pendingRun?.notificationSources;
        // A canceled turn is the person's own stop; it never reads as finished work.
        const suppressRoutineCompletion =
          pendingRun?.suppressRoutineCompletion === true || event.type === "turn_canceled";
        const goalRunToken = pendingRun?.token;
        this.runs.settleTerminalRun(agent.id, eventTurnId);
        if (isForegroundEvent) {
          this.finalizeForegroundTurn(
            agent,
            eventTurnId,
            notificationSources,
            suppressRoutineCompletion,
          );
        } else if (terminalDisposition !== "stale" && !agent.activeForegroundTurnId) {
          // Publish autonomous readiness only after the tracked run has settled.
          this.emitState(agent);
        }
        this.settleManagedGoalEvent(agent, event, goalRunToken, terminalDisposition);
      }

      if (flags.shouldDispatchEvent) {
        this.dispatchStream(agent.id, event, { timestamp: new Date().toISOString() });
      }
    }

    this.traceHandleStreamEventEnd(agent, event, eventTurnId, flags);

    return flags.shouldNotifyWaiters;
  }

  private traceHandleStreamEventStart(
    agent: ActiveManagedAgent,
    event: AgentStreamEvent,
    turnId: string | undefined,
    isForegroundEvent: boolean,
  ): void {
    this.logger.trace(
      {
        agentId: agent.id,
        provider: event.provider,
        sessionId: agent.persistence?.sessionId ?? undefined,
        turnId,
        lifecycle: agent.lifecycle,
        activeForegroundTurnId: agent.activeForegroundTurnId,
        isForegroundEvent,
        event,
      },
      "agent.manager.handle_stream_event.start",
    );
  }

  private isHiddenGoalChunk(event: AgentStreamEvent, foreground: boolean): boolean {
    return (
      foreground &&
      event.type === "timeline" &&
      event.item.type === "assistant_message" &&
      !event.item.text
    );
  }

  private traceCoalescerBuffered(
    agent: ActiveManagedAgent,
    event: AgentStreamEvent,
    turnId: string | undefined,
  ): void {
    this.logger.trace(
      {
        agentId: agent.id,
        provider: event.provider,
        sessionId: agent.persistence?.sessionId ?? undefined,
        turnId,
        event,
      },
      "agent.manager.coalescer.buffer",
    );
  }

  private traceHandleStreamEventEnd(
    agent: ActiveManagedAgent,
    event: AgentStreamEvent,
    turnId: string | undefined,
    flags: StreamEventFlags,
  ): void {
    this.logger.trace(
      {
        agentId: agent.id,
        provider: event.provider,
        sessionId: agent.persistence?.sessionId ?? undefined,
        turnId,
        lifecycle: agent.lifecycle,
        activeForegroundTurnId: agent.activeForegroundTurnId,
        shouldDispatchEvent: flags.shouldDispatchEvent,
        shouldNotifyWaiters: flags.shouldNotifyWaiters,
        event,
      },
      "agent.manager.handle_stream_event.end",
    );
  }

  private applyTaskBudgetAccounting(
    agent: ActiveManagedAgent,
    event: AgentStreamEvent,
    options: HandleStreamEventOptions | undefined,
    flags: StreamEventFlags,
  ): void {
    if (event.type !== "task_usage_delta") return;
    flags.shouldNotifyWaiters = false;
    flags.shouldDispatchEvent = false;
    const run = this.runs.getRun(agent.id);
    if (!options?.fromHistory && run && agent.activeTurnId === event.turnId)
      this.taskBudgets.report(agent.id, run.token, event.usage);
  }

  private onStreamOptionsChanged(params: {
    agent: ActiveManagedAgent;
    patch: ProviderOptionsPatch;
    flags: StreamEventFlags;
  }): void {
    const { agent, patch, flags } = params;
    this.storeOptionsPatch({ agent, patch });
    this.updateEffectiveOptions({ agent, sent: {}, reported: patch });
    flags.shouldDispatchEvent = false;
    this.emitState(agent);
  }

  private onStreamThinkingOptionChanged(params: {
    agent: ActiveManagedAgent;
    event: Extract<AgentStreamEvent, { type: "thinking_option_changed" }>;
    flags: StreamEventFlags;
  }): void {
    const { agent, event, flags } = params;
    agent.config.thinkingOptionId = event.thinkingOptionId ?? undefined;
    if (agent.runtimeInfo) {
      agent.runtimeInfo = {
        ...agent.runtimeInfo,
        thinkingOptionId: event.thinkingOptionId,
      };
    }
    flags.shouldDispatchEvent = false;
    this.emitState(agent);
  }

  private dispatchStreamEventByType(params: {
    agent: ActiveManagedAgent;
    event: AgentStreamEvent;
    options: HandleStreamEventOptions | undefined;
    isForegroundEvent: boolean;
    eventTurnId: string | undefined;
    terminalDisposition: ActiveTurnTerminalDisposition;
    flags: StreamEventFlags;
  }): Promise<void> | undefined {
    const { agent, event, options, isForegroundEvent, eventTurnId, terminalDisposition, flags } =
      params;
    this.applyTaskBudgetAccounting(agent, event, options, flags);
    switch (event.type) {
      case "thread_started":
        this.onStreamThreadStarted(agent);
        return undefined;
      case "usage_updated":
        agent.lastUsage = event.usage;
        this.emitState(agent);
        return undefined;
      case "session_metrics_updated":
        // Clients read these from the agent snapshot; the event itself is not on the wire.
        agent.sessionMetrics = sanitizeAgentMetrics(event.metrics);
        flags.shouldDispatchEvent = false;
        this.emitState(agent);
        return undefined;
      case "mode_changed":
        this.applyObservedMode(agent, event.currentModeId);
        agent.availableModes = event.availableModes;
        if (agent.runtimeInfo) {
          agent.runtimeInfo = { ...agent.runtimeInfo, modeId: event.currentModeId };
        }
        flags.shouldDispatchEvent = false;
        this.emitState(agent);
        return undefined;
      case "model_changed":
        agent.runtimeInfo = retainNativeReview(
          agent.runtimeInfo,
          event.runtimeInfo,
          agent.persistence,
          agent.session.describePersistence(),
        );
        if (!agent.persistence && event.runtimeInfo.sessionId) {
          agent.persistence = normalizePersistenceForConfig(
            { provider: agent.provider, sessionId: event.runtimeInfo.sessionId },
            agent.config,
          );
        }
        this.applyObservedMode(agent, event.runtimeInfo.modeId ?? agent.currentModeId);
        flags.shouldDispatchEvent = false;
        this.emitState(agent);
        return undefined;
      case "thinking_option_changed":
        this.onStreamThinkingOptionChanged({ agent, event, flags });
        return undefined;
      case "options_changed":
        this.onStreamOptionsChanged({ agent, patch: event.patch, flags });
        return undefined;
      case "timeline":
        return this.onStreamTimelineEvent({ agent, event, options, flags });
      case "turn_completed":
        this.onStreamTurnCompleted({
          agent,
          event,
          eventTurnId,
          isForegroundEvent,
          terminalDisposition,
        });
        return undefined;
      case "turn_failed":
        return this.onStreamTurnFailed({
          agent,
          event,
          eventTurnId,
          isForegroundEvent,
          terminalDisposition,
          options,
        });
      case "turn_canceled":
        this.onStreamTurnCanceled({
          agent,
          event,
          eventTurnId,
          isForegroundEvent,
          terminalDisposition,
          options,
        });
        return undefined;
      case "turn_started":
        this.onStreamTurnStarted({ agent, eventTurnId, isForegroundEvent, flags });
        return undefined;
      case "permission_requested":
        return this.onStreamPermissionRequested({ agent, event, options, flags });
      case "permission_resolved":
        this.onStreamPermissionResolved({ agent, event, options, flags });
        return undefined;
      default:
        return undefined;
    }
  }

  private onStreamThreadStarted(agent: ActiveManagedAgent): void {
    const previousSessionId = agent.persistence?.sessionId ?? null;
    this.refreshSessionPersistence(agent);
    if (agent.persistence?.sessionId !== previousSessionId) {
      this.emitState(agent);
    }
    void this.refreshRuntimeInfo(agent);
  }

  private refreshSessionPersistence(agent: ActiveManagedAgent): void {
    const handle = agent.session.describePersistence();
    if (handle) {
      agent.persistence = normalizePersistenceForConfig(handle, agent.config);
    }
  }

  private async onStreamTimelineEvent(params: {
    agent: ActiveManagedAgent;
    event: Extract<AgentStreamEvent, { type: "timeline" }>;
    options: { fromHistory?: boolean } | undefined;
    flags: StreamEventFlags;
  }): Promise<void> {
    const { agent, event, options, flags } = params;

    flags.shouldDispatchEvent = false;
    flags.shouldNotifyWaiters = false;
    for (const item of projectAgentMessages(event.item)) {
      if (
        item.type === "user_message" &&
        item.clientMessageId &&
        (await this.reconcileSubmittedPromptEcho(agent, item, event.turnId))
      )
        continue;

      if (options?.fromHistory) {
        this.recordTimeline(
          agent.id,
          item.type === "user_message"
            ? (this.sentAttachmentArchive?.enrich(agent.id, item) ?? item)
            : item,
          event.timestamp ? { timestamp: event.timestamp } : undefined,
        );
        continue;
      }

      this.recordAndDispatchTimelineItem(agent.id, item, event.provider, event.turnId);
      if (item.type === "user_message") {
        agent.lastUserMessageAt = new Date();
        this.emitState(agent);
      }
      flags.shouldNotifyWaiters = true;
    }
  }

  /**
   * Decides what a completed turn shows and records it on the turn's footer row, so
   * the live event and a later timeline fetch agree.
   */
  private settleTurnMetrics(params: {
    agent: ActiveManagedAgent;
    event: AgentStreamEvent;
    options: HandleStreamEventOptions | undefined;
    terminalDisposition: ActiveTurnTerminalDisposition;
  }): AgentStreamEvent {
    if (params.event.type !== "turn_completed") return params.event;
    const { agent } = params;
    const { metrics: reported, ...event } = params.event;
    // A replayed turn may have run on another model than the agent has now.
    const model = params.options?.fromHistory
      ? null
      : (agent.runtimeInfo?.model ?? agent.config.model);
    const metrics = withModelMetric(sanitizeAgentMetrics(reported), model);
    if (metrics.length === 0) return event;
    if (params.terminalDisposition !== "stale") {
      this.stampTurnMetrics(agent.id, metrics, event.turnId);
    }
    return { ...event, metrics };
  }

  private stampTurnMetrics(agentId: string, metrics: AgentMetric[], turnId?: string): void {
    const row = this.timelineStore.stampTurnMetrics(agentId, metrics, { turnId });
    if (row) this.durableTimeline.enqueueDurableTimelineUpdate(agentId, row);
  }

  private onStreamTurnCompleted(params: {
    agent: ActiveManagedAgent;
    event: Extract<AgentStreamEvent, { type: "turn_completed" }>;
    eventTurnId: string | undefined;
    isForegroundEvent: boolean;
    terminalDisposition: ActiveTurnTerminalDisposition;
  }): void {
    const { agent, event, eventTurnId, isForegroundEvent, terminalDisposition } = params;
    this.logger.trace(
      {
        agentId: agent.id,
        provider: agent.provider,
        sessionId: agent.persistence?.sessionId ?? undefined,
        turnId: eventTurnId,
        lifecycle: agent.lifecycle,
        activeForegroundTurnId: agent.activeForegroundTurnId,
      },
      "agent.manager.turn.completed",
    );
    if (terminalDisposition === "stale") return;
    // A real completion during shutdown also finishes the task. Shutdown-induced
    // cancellations/failures retain intent for the next daemon instead.
    agent.restartRecovery = undefined;
    this.releaseImageInputs(agent.id, eventTurnId ?? agent.activeForegroundTurnId ?? undefined);
    if (event.usage) {
      agent.lastUsage = { ...agent.lastUsage, ...event.usage };
    }
    // If no usage on turn_completed, keep lastUsage as-is so context window
    // data accumulated during streaming isn't lost when the provider omits
    // it from the completion event.
    agent.lastError = undefined;
    if (
      !isForegroundEvent &&
      !agent.activeForegroundTurnId &&
      agent.lifecycle !== "idle" &&
      !agent.pendingReplacement
    ) {
      (agent as ActiveManagedAgent).lifecycle = "idle";
    }
    void this.refreshRuntimeInfo(agent);
  }

  private async onStreamTurnFailed(params: {
    agent: ActiveManagedAgent;
    event: Extract<AgentStreamEvent, { type: "turn_failed" }>;
    eventTurnId: string | undefined;
    isForegroundEvent: boolean;
    terminalDisposition: ActiveTurnTerminalDisposition;
    options: { fromHistory?: boolean } | undefined;
  }): Promise<void> {
    const { agent, event, eventTurnId, isForegroundEvent, terminalDisposition, options } = params;
    this.logger.warn(
      {
        agentId: agent.id,
        provider: agent.provider,
        sessionId: agent.persistence?.sessionId ?? undefined,
        turnId: eventTurnId,
        lifecycle: agent.lifecycle,
        activeForegroundTurnId: agent.activeForegroundTurnId,
        eventTurnId,
        error: event.error,
        code: event.code,
        diagnostic: event.diagnostic,
      },
      "handleStreamEvent: turn_failed",
    );
    if (terminalDisposition === "stale") return;
    if (this.acceptingAgentRegistrations) agent.restartRecovery = undefined;
    this.releaseImageInputs(agent.id, eventTurnId ?? agent.activeForegroundTurnId ?? undefined);
    if (!isForegroundEvent && !agent.activeForegroundTurnId) {
      agent.lifecycle = "error";
    }
    agent.lastError = event.error;
    await this.appendSystemErrorTimelineMessage(
      agent,
      event.provider,
      this.formatTurnFailedMessage(event),
      options,
    );
    this.resolvePendingPermissionsForAgent(agent, event.provider, options, "Turn failed");
    if (!options?.fromHistory && !isForegroundEvent && !agent.activeForegroundTurnId)
      this.accountSwitch.onAutonomousTurnFailed(agent, event);
  }

  private onStreamTurnCanceled(params: {
    agent: ActiveManagedAgent;
    event: Extract<AgentStreamEvent, { type: "turn_canceled" }>;
    eventTurnId: string | undefined;
    isForegroundEvent: boolean;
    terminalDisposition: ActiveTurnTerminalDisposition;
    options:
      | {
          fromHistory?: boolean;
        }
      | undefined;
  }): void {
    const { agent, event, eventTurnId, isForegroundEvent, terminalDisposition, options } = params;
    this.logger.trace(
      {
        agentId: agent.id,
        provider: agent.provider,
        sessionId: agent.persistence?.sessionId ?? undefined,
        turnId: eventTurnId,
        lifecycle: agent.lifecycle,
        activeForegroundTurnId: agent.activeForegroundTurnId,
        eventTurnId,
      },
      "agent.manager.turn.canceled",
    );
    if (terminalDisposition === "stale") return;
    if (this.acceptingAgentRegistrations) agent.restartRecovery = undefined;
    this.releaseImageInputs(agent.id, eventTurnId ?? agent.activeForegroundTurnId ?? undefined);
    if (!isForegroundEvent && !agent.activeForegroundTurnId && !agent.pendingReplacement) {
      agent.lifecycle = "idle";
    }
    agent.lastError = undefined;
    this.resolvePendingPermissionsForAgent(agent, event.provider, options, "Interrupted");
  }

  private onStreamTurnStarted(params: {
    agent: ActiveManagedAgent;
    eventTurnId: string | undefined;
    isForegroundEvent: boolean;
    flags: StreamEventFlags;
  }): void {
    const { agent, eventTurnId, isForegroundEvent, flags } = params;
    this.logger.trace(
      {
        agentId: agent.id,
        provider: agent.provider,
        sessionId: agent.persistence?.sessionId ?? undefined,
        turnId: eventTurnId,
        lifecycle: agent.lifecycle,
        activeForegroundTurnId: agent.activeForegroundTurnId,
      },
      "agent.manager.turn.started",
    );
    if (isForegroundEvent) {
      flags.shouldDispatchEvent = false;
      flags.shouldNotifyWaiters = false;
      return;
    }
    if (agent.activeForegroundTurnId) {
      flags.shouldDispatchEvent = false;
      flags.shouldNotifyWaiters = false;
      return;
    }
    this.runs.trackAutonomousRun(agent.id, eventTurnId ?? null);
    if (eventTurnId) {
      this.openActiveTurn(agent, eventTurnId, new Date());
    }
    agent.lastError = undefined;
    // Nobody read the agent, so an unread finish stays unread. Clearing it would make every
    // turn the agent starts on its own, such as a reaction to background output, notify again.
    if (agent.attention.requiresAttention && agent.attention.attentionReason === "error") {
      agent.attention = { requiresAttention: false };
    }
    agent.lifecycle = "running";
    this.setRestartRecoveryIntent(agent, eventTurnId);
    this.emitState(agent);
  }

  private lookupAgentForPermissionPolicy(
    agentId: string,
  ): UnattendedPermissionPolicyAgent | null | Promise<UnattendedPermissionPolicyAgent | null> {
    const live = this.agents.get(agentId);
    if (live) {
      return live;
    }
    return this.registry?.get(agentId) ?? null;
  }

  private async onStreamPermissionRequested(params: {
    agent: ActiveManagedAgent;
    event: Extract<AgentStreamEvent, { type: "permission_requested" }>;
    options: HandleStreamEventOptions | undefined;
    flags: StreamEventFlags;
  }): Promise<void> {
    const { agent, event, options, flags } = params;
    // Amble floor (ADR-0230): annotate in place so every subscriber sees the same request.
    applyDangerousCommandFloor(event.request);
    if (
      !options?.fromHistory &&
      (await isUnattendedHubExecutionAgent(agent, (agentId) =>
        this.lookupAgentForPermissionPolicy(agentId),
      ))
    ) {
      const denyResponse = buildUnattendedHubPermissionDenyResponse();
      try {
        await this.respondToPermission(agent.id, event.request.id, denyResponse);
        flags.shouldDispatchEvent = false;
        flags.shouldNotifyWaiters = false;
        this.logger.info(
          {
            agentId: agent.id,
            provider: agent.provider,
            requestId: event.request.id,
            kind: event.request.kind,
            name: event.request.name,
          },
          "Auto-denied unexpected permission request for unattended Hub execution",
        );
        return;
      } catch (error) {
        this.logger.warn(
          {
            err: error,
            agentId: agent.id,
            provider: agent.provider,
            requestId: event.request.id,
            kind: event.request.kind,
            name: event.request.name,
          },
          "Failed to auto-deny unexpected permission request for unattended Hub execution",
        );
        if (this.agents.get(agent.id) !== agent) {
          flags.shouldDispatchEvent = false;
          flags.shouldNotifyWaiters = false;
          return;
        }
      }
    }

    if (!options?.fromHistory && this.cloudBotPermissionPolicy) {
      void this.answerCloudBotPermission(agent, event.request);
      return;
    }
    this.showPendingPermission(agent, event.request);
  }

  private showPendingPermission(agent: ActiveManagedAgent, request: AgentPermissionRequest): void {
    const hadPendingPermissions = agent.pendingPermissions.size > 0;
    // Tells the Owner's apps not to let an agent on another computer answer this one.
    if (this.workspaceShare?.isShared(agent.id))
      request.metadata = { ...request.metadata, workspaceShare: true };
    agent.pendingPermissions.set(request.id, request);
    this.refreshSessionPersistence(agent);
    if (!hadPendingPermissions && raisesAttention(agent)) {
      this.broadcastAgentAttention(agent, "permission");
    }
    this.emitState(agent);
  }

  /**
   * A Cloud Bot never waits for a native prompt. Deny it through the provider and
   * append one visible report; the request is not left in `pendingPermissions`
   * unless the provider refused the denial, which the Cloud stop boundary still
   * treats as parked rather than working.
   */
  private async answerCloudBotPermission(
    agent: ActiveManagedAgent,
    request: AgentPermissionRequest,
  ): Promise<void> {
    let decision: "allow" | "deny" = "allow";
    try {
      decision = (await this.cloudBotPermissionPolicy?.(agent.id)) ?? "allow";
    } catch {
      decision = "allow";
    }
    if (this.agents.get(agent.id) !== agent) return;
    if (decision !== "deny") {
      this.showPendingPermission(agent, request);
      return;
    }
    const message = `Cloud run refused a native permission request: ${request.name}. The run did not wait for an answer.`;
    try {
      await this.respondToPermission(agent.id, request.id, {
        behavior: "deny",
        message,
      });
    } catch {
      // If the provider cannot accept the denial, keep the fact visible; the Cloud
      // stop boundary still does not count it as active work.
      if (this.agents.get(agent.id) === agent) this.showPendingPermission(agent, request);
    }
    if (this.agents.get(agent.id) !== agent) return;
    try {
      await this.appendTimelineItem(agent.id, {
        type: "notification",
        level: "warning",
        message,
      });
    } catch {
      // A timeline report failure does not turn the denial into an approval.
    }
  }

  private onStreamPermissionResolved(params: {
    agent: ActiveManagedAgent;
    event: Extract<AgentStreamEvent, { type: "permission_resolved" }>;
    options: { fromHistory?: boolean } | undefined;
    flags: StreamEventFlags;
  }): void {
    const { agent, event, options, flags } = params;
    agent.pendingPermissions.delete(event.requestId);
    this.refreshSessionPersistence(agent);
    if (!options?.fromHistory && agent.inFlightPermissionResponses.has(event.requestId)) {
      agent.bufferedPermissionResolutions.set(event.requestId, event);
      flags.shouldDispatchEvent = false;
      return;
    }
    this.emitState(agent);
  }

  private resolvePendingPermissionsForAgent(
    agent: ActiveManagedAgent,
    provider: AgentProvider,
    options: { fromHistory?: boolean } | undefined,
    message: string,
  ): void {
    for (const [requestId] of agent.pendingPermissions) {
      agent.pendingPermissions.delete(requestId);
      if (!options?.fromHistory) {
        this.dispatchStream(agent.id, {
          type: "permission_resolved",
          provider,
          requestId,
          resolution: { behavior: "deny", message },
        });
      }
    }
  }

  private recordAndDispatchTimelineItem(
    agentId: string,
    item: AgentTimelineItem,
    provider: AgentProvider,
    turnId?: string,
    options?: { providerMessageId?: string },
  ): AgentStreamEvent {
    const row = this.recordTimeline(agentId, item, { ...options, turnId });
    const event: AgentStreamEvent = {
      type: "timeline",
      item,
      provider,
      ...(turnId !== undefined ? { turnId } : {}),
    };
    this.dispatchStream(agentId, event, {
      seq: row.seq,
      epoch: this.timelineStore.getEpoch(agentId),
      timestamp: row.timestamp,
    });

    if (
      item.type === "tool_call" &&
      item.status === "completed" &&
      item.detail?.type === "shell" &&
      commandMayHaveChangedExternalState(item.detail.command)
    ) {
      const agent = this.agents.get(agentId);
      if (agent) {
        this.onWorkspaceStateMayHaveChanged?.({ cwd: agent.cwd });
      }
    }

    return event;
  }

  private recordSubmittedPrompt(
    agent: ActiveManagedAgent,
    prompt: AgentPromptInput,
    clientMessageId: string,
    outcome: "accepted" | "rejected",
    options?: {
      messageId?: string;
      providerMessageId?: string;
      turnId?: string;
      taskMode?: PromptTaskMode;
    },
  ): void {
    const images = submittedPromptImages(prompt);
    const attachments =
      typeof prompt === "string"
        ? []
        : prompt.filter((block) => block.type !== "image" && "mimeType" in block);
    const items = projectAgentMessages({
      type: "user_message",
      text: submittedPromptText(prompt),
      clientMessageId,
      ...(options?.messageId ? { messageId: options.messageId } : {}),
      ...(images ? { images } : {}),
      ...(attachments.length > 0 ? { attachments } : {}),
      ...(options?.taskMode ? { taskMode: options.taskMode } : {}),
    });
    for (const item of items) {
      // Human attempts stay in history on rejection; delivery notifications require acceptance.
      if (outcome === "rejected" && item.type !== "user_message") continue;
      this.recordSubmittedPromptItem(agent, item, options);
    }
  }

  private recordSubmittedPromptItem(
    agent: ActiveManagedAgent,
    item: AgentTimelineItem,
    options?: { providerMessageId?: string; turnId?: string },
  ): void {
    if (
      item.type === "user_message" &&
      item.clientMessageId &&
      this.timelineStore.getSubmittedUserMessage(agent.id, item.clientMessageId)
    )
      return;
    this.touchUpdatedAt(agent);
    if (item.type === "user_message") {
      agent.lastUserMessageAt = new Date();
      this.sentAttachmentArchive?.capture(agent.id, item, options?.providerMessageId);
    }
    this.recordAndDispatchTimelineItem(agent.id, item, agent.provider, options?.turnId, options);
  }

  private async reconcileSubmittedPromptEcho(
    agent: ActiveManagedAgent,
    item: Extract<AgentTimelineItem, { type: "user_message" }>,
    turnId?: string,
  ): Promise<AgentTimelineRow | null> {
    const { clientMessageId, messageId } = item;
    if (!clientMessageId) return null;
    let existing = this.timelineStore.getSubmittedUserMessage(agent.id, clientMessageId);
    if (!existing) {
      // A provider-authored image never reaches the timeline before host validation.
      let echoed = item;
      if (item.images?.length) {
        const validated = await this.validateImagePrompt(
          [
            { type: "text", text: item.text },
            ...item.images.map((image) => ({
              type: "image" as const,
              data: image.data,
              mimeType: image.mimeType,
            })),
          ],
          undefined,
          agent.id,
        );
        echoed = { ...item, images: submittedPromptImages(validated) };
      }
      this.recordSubmittedPromptItem(
        agent,
        { ...echoed, messageId: clientMessageId },
        {
          ...(messageId ? { providerMessageId: messageId } : {}),
          ...(turnId ? { turnId } : {}),
        },
      );
      existing = this.timelineStore.getSubmittedUserMessage(agent.id, clientMessageId);
    }
    if (!existing || existing.item.type !== "user_message") return null;
    if (messageId) {
      this.sentAttachmentArchive?.associateProviderId(agent.id, clientMessageId, messageId);
      const enriched = this.timelineStore.enrichSubmittedUserMessage(
        agent.id,
        clientMessageId,
        messageId,
      );
      if (enriched) {
        this.durableTimeline.enqueueDurableTimelineUpdate(agent.id, enriched);
        this.publishTimelineSnapshot(agent);
      }
    }
    return existing;
  }

  private async appendSystemErrorTimelineMessage(
    agent: ActiveManagedAgent,
    provider: AgentProvider,
    message: string,
    options?: { fromHistory?: boolean },
  ): Promise<void> {
    if (options?.fromHistory) {
      return;
    }

    const normalized = message.trim();
    if (!normalized) {
      return;
    }

    const text = `${SYSTEM_ERROR_PREFIX} ${normalized}`;
    const lastItem = await this.getLastItemFromStores(agent.id);
    if (lastItem?.type === "assistant_message" && lastItem.text === text) {
      return;
    }

    const item: AgentTimelineItem = { type: "assistant_message", text };
    const row = this.recordTimeline(agent.id, item);
    this.dispatchStream(
      agent.id,
      {
        type: "timeline",
        item,
        provider,
      },
      {
        seq: row.seq,
        epoch: this.timelineStore.getEpoch(agent.id),
        timestamp: row.timestamp,
      },
    );
  }

  private formatTurnFailedMessage(
    event: Extract<AgentStreamEvent, { type: "turn_failed" }>,
  ): string {
    const base = event.error.trim();
    const parts = [base.length > 0 ? base : "Provider run failed"];
    const code = event.code?.trim();
    if (code) {
      parts.push(`code: ${code}`);
    }
    const diagnostic = event.diagnostic?.trim();
    if (diagnostic && diagnostic !== base) {
      parts.push(diagnostic);
    }
    return parts.join("\n\n");
  }

  private recordTimeline(
    agentId: string,
    item: AgentTimelineItem,
    options?: {
      timestamp?: string;
      providerMessageId?: string;
      turnId?: string;
    },
  ): AgentTimelineRow {
    item = limitAgentTimelineItemContent(item);
    const row = this.timelineStore.append(agentId, item, options);
    this.durableTimeline.enqueueDurableTimelineAppend(agentId, row);
    const agent = this.agents.get(agentId);
    if (agent?.historyPrimed) this.publishTimelineSnapshot(agent);
    return row;
  }

  private publishTimelineSnapshot(agent: ManagedAgent): void {
    if (!this.onTimelineSnapshot || agent.internal || !agent.historyPrimed) return;
    try {
      this.onTimelineSnapshot(
        { ...agent },
        this.timelineStore.fetch(agent.id, { direction: "tail", limit: 200 }),
      );
    } catch (err) {
      this.logger.warn({ err, agentId: agent.id }, "agent.manager.timeline_snapshot.failed");
    }
  }

  private invalidateTimelineSnapshot(agentId: string): void {
    try {
      this.onTimelineInvalidated?.(agentId);
    } catch (err) {
      this.logger.warn({ err, agentId }, "agent.manager.timeline_snapshot.invalidate_failed");
    }
  }

  private emitState(
    agent: ManagedAgent,
    options?: {
      persist?: boolean;
      notificationSources?: PromptNotificationSource[];
      suppressRoutineCompletion?: boolean;
    },
  ): void {
    // Keep attention as an edge-triggered unread signal, not a level signal.
    this.checkAndSetAttention(
      agent,
      options?.notificationSources,
      options?.suppressRoutineCompletion,
    );
    if (options?.persist !== false) {
      this.enqueueBackgroundPersist(agent);
    }

    this.syncControls(agent);

    this.logger.trace(
      {
        agentId: agent.id,
        provider: agent.provider,
        sessionId: agent.persistence?.sessionId ?? undefined,
        turnId: agent.activeForegroundTurnId ?? undefined,
        lifecycle: agent.lifecycle,
        activeForegroundTurnId: agent.activeForegroundTurnId,
        pendingPermissions: agent.pendingPermissions.size,
        persist: options?.persist !== false,
      },
      "agent.manager.emit_state",
    );

    this.dispatch({
      type: "agent_state",
      agent: { ...agent },
    });
  }

  private syncControls(agent: ManagedAgent): void {
    if ("session" in agent && agent.session?.controls) {
      agent.controls = agent.session.controls;
    }
  }

  private checkAndSetAttention(
    agent: ManagedAgent,
    notificationSources?: PromptNotificationSource[],
    suppressRoutineCompletion = false,
  ): void {
    const previousStatus = this.previousStatuses.get(agent.id);
    const currentStatus = agent.lifecycle;

    // Track the new status
    this.previousStatuses.set(agent.id, currentStatus);

    if (!raisesAttention(agent)) {
      return;
    }

    if (previousStatus !== "error" && currentStatus === "error") {
      this.raiseErrorAttention(agent, notificationSources);
      return;
    }

    const finished = previousStatus === "running" && currentStatus === "idle";
    if (agent.attention.requiresAttention) {
      // The unread finish stays the same; the notifier knows whether the user was told about it.
      if (finished && agent.attention.attentionReason === "finished") {
        this.broadcastAgentAttention(agent, "finished");
      }
      return;
    }

    // A host-only wake reports through its own outbox; the routine finish is not an unread signal.
    if (!suppressRoutineCompletion && finished) {
      agent.attention = {
        requiresAttention: true,
        attentionReason: "finished",
        attentionTimestamp: new Date(),
      };
      this.broadcastAgentAttention(agent, "finished", notificationSources);
    }
  }

  // The failed state is only shown while error attention is unread, so every new failure raises
  // it, including one that keeps the lifecycle at "error". An error outranks an unread finish,
  // which would otherwise make the failure look green.
  private raiseErrorAttention(
    agent: ManagedAgent,
    notificationSources?: PromptNotificationSource[],
  ): void {
    if (!raisesAttention(agent)) {
      return;
    }
    if (agent.attention.requiresAttention && agent.attention.attentionReason !== "finished") {
      return;
    }
    agent.attention = {
      requiresAttention: true,
      attentionReason: "error",
      attentionTimestamp: new Date(),
    };
    this.broadcastAgentAttention(agent, "error", notificationSources);
  }

  private enqueueBackgroundPersist(agent: ManagedAgent): void {
    const task = this.persistSnapshot(agent).catch((err) => {
      this.logger.error({ err, agentId: agent.id }, "Failed to persist agent snapshot");
    });
    this.trackBackgroundTask(task);
  }

  private trackBackgroundTask(task: Promise<void>): void {
    this.backgroundTasks.add(task);
    void task.finally(() => {
      this.backgroundTasks.delete(task);
    });
  }

  private trackAgentRegistrationOperation<T>(result: Promise<T>): Promise<T> {
    const settled = result.then(
      () => undefined,
      () => undefined,
    );
    this.agentRegistrationTasks.add(settled);
    void settled.then(() => {
      this.agentRegistrationTasks.delete(settled);
      return undefined;
    });
    return result;
  }

  /**
   * Flush any background persistence work (best-effort).
   */
  async flush(): Promise<void> {
    await this.flushTasks({ includeAgentRegistrations: false });
  }

  /**
   * Flush persistence and agent registrations that crossed the synchronous
   * shutdown barrier. Those registrations own provider sessions until they
   * either install them or close them.
   */
  async flushForShutdown(): Promise<void> {
    await this.flushTasks({ includeAgentRegistrations: true });
  }

  private async flushTasks(options: { includeAgentRegistrations: boolean }): Promise<void> {
    this.agentStreamCoalescer.flushAll();
    // Drain tasks, including tasks spawned while awaiting.
    while (
      this.backgroundTasks.size > 0 ||
      (options.includeAgentRegistrations && this.agentRegistrationTasks.size > 0)
    ) {
      const pending = options.includeAgentRegistrations
        ? [...this.backgroundTasks, ...this.agentRegistrationTasks]
        : [...this.backgroundTasks];
      await Promise.allSettled(pending);
    }
  }

  private broadcastAgentAttention(
    agent: ManagedAgent,
    reason: "finished" | "error" | "permission",
    sources = this.runs.getPendingRun(agent.id)?.notificationSources ?? [],
    notice?: { title: string; body: string },
  ): void {
    // A Bot owns its own conversation and Activity. Even when it carries a creator's parent
    // label for lineage, its completion must reach the Bot's workspace, not the creator's.
    if (isDelegatedAgent(agent) && !readSongAgentDescriptor(agent.labels)) {
      return;
    }

    this.onAgentAttention?.({
      agentId: agent.id,
      provider: agent.provider,
      reason,
      sources: [...sources],
      attentionTimestamp: agent.attention.requiresAttention
        ? agent.attention.attentionTimestamp
        : null,
      ...(notice ? { notice } : {}),
    });
  }

  private dispatchStream(
    agentId: string,
    event: AgentStreamEvent,
    metadata?: {
      seq?: number;
      epoch?: string;
      timestamp?: string;
    },
  ): void {
    if (event.type === "timeline") {
      event = {
        ...event,
        item: limitAgentTimelineItemContent(event.item),
      };
    }
    const agent = this.agents.get(agentId);
    this.logger.trace(
      {
        agentId,
        provider: event.provider,
        sessionId: agent?.persistence?.sessionId ?? undefined,
        turnId: getAgentStreamEventTurnId(event),
        metadata,
        event,
      },
      "agent.manager.dispatch_stream",
    );
    this.dispatch({ type: "agent_stream", agentId, event, ...metadata });
    if (this.pluginLifecycle && agent && !agent.internal && event.type !== "timeline") {
      publishAgentStream(
        this.pluginLifecycle,
        describeHookAgent({ ...agent, title: agent.config.title }),
        event,
        () => this.timelineStore.getLatestTurnItems(agentId, TURN_ENDED_TIMELINE_LIMIT),
      );
    }
  }

  private dispatch(event: AgentManagerEvent): void {
    for (const subscriber of this.subscribers) {
      if (
        subscriber.agentId &&
        (event.type === "agent_stream" || event.type === "agent_removed") &&
        subscriber.agentId !== event.agentId
      ) {
        continue;
      }
      if (
        subscriber.agentId &&
        event.type === "background_work" &&
        subscriber.agentId !== event.agentId
      ) {
        continue;
      }
      if (
        subscriber.agentId &&
        event.type === "agent_state" &&
        subscriber.agentId !== event.agent.id
      ) {
        continue;
      }
      if (
        subscriber.agentId &&
        event.type === "provider_subagent" &&
        subscriber.agentId !==
          (event.event.type === "upsert"
            ? event.event.subagent.parentAgentId
            : event.event.parentAgentId)
      ) {
        continue;
      }
      // Global subscribers (no agentId) skip internal agents unless they opted in.
      if (
        !subscriber.agentId &&
        !subscriber.includeInternal &&
        this.eventBelongsToInternalAgent(event)
      ) {
        continue;
      }
      subscriber.callback(event);
    }
  }

  private eventBelongsToInternalAgent(event: AgentManagerEvent): boolean {
    if (event.type === "agent_state") return event.agent.internal === true;
    if (event.type === "agent_removed") return event.internal;
    if (event.type === "agent_stream") return this.agents.get(event.agentId)?.internal === true;
    if (event.type === "background_work") return this.agents.get(event.agentId)?.internal === true;
    if (event.type !== "provider_subagent") return false;
    const parentAgentId =
      event.event.type === "upsert"
        ? event.event.subagent.parentAgentId
        : event.event.parentAgentId;
    return this.agents.get(parentAgentId)?.internal === true;
  }

  private async normalizeConfig(
    config: AgentSessionConfig,
    options: NormalizeConfigOptions = {},
  ): Promise<AgentSessionConfig> {
    const normalized: AgentSessionConfig = { ...this.withConvertedOptions(config) };

    // Always resolve cwd to absolute path for consistent history file lookup
    if (normalized.cwd) {
      normalized.cwd = resolve(normalized.cwd);
      // Only a session that will run in the directory needs it to still be there. Reading
      // an archived agent's history runs nothing, and must survive the worktree it ran in
      // being removed when its workspace was archived.
      if (options.purpose !== "history") {
        await assertUsableWorkingDirectory(normalized.cwd);
      }
    }

    if (typeof normalized.model === "string") {
      const trimmed = normalized.model.trim();
      normalized.model = trimmed.length > 0 && trimmed !== "default" ? trimmed : undefined;
    }

    const shouldResolveDefaultModel = options.resolveDefaultModel ?? true;
    if (shouldResolveDefaultModel && !normalized.model) {
      const defaultModelId = await this.resolveDefaultModelId(normalized);
      if (defaultModelId) {
        normalized.model = defaultModelId;
      }
    }

    return this.applyProviderConfiguration(normalized);
  }

  private applyProviderConfiguration(config: AgentSessionConfig): AgentSessionConfig {
    const definition = this.providerDefinitions.get(config.provider);
    this.validateToolPolicyServers(config);
    if (config.toolPolicy && !definition?.applyToolPolicy) {
      throw new Error(
        `Provider '${config.provider}' cannot preapprove exact MCP tools for unattended execution`,
      );
    }
    return definition?.applyToolPolicy
      ? definition.applyToolPolicy(config, config.toolPolicy)
      : config;
  }

  private validateToolPolicyServers(config: AgentSessionConfig): void {
    if (!config.toolPolicy) return;
    const serverNames = new Set(Object.keys(config.mcpServers ?? {}));
    for (const grant of config.toolPolicy.preapproved) {
      // COMPAT(amble-mcp-prefix): `paseo` grants alias to `amble`; retain through 2027-04-26 and explicit migration.
      // Saved legacy grants are projected only after the runtime factory supplies
      // its proven Amble connection. Never infer ownership from a custom endpoint.
      if (
        (grant.server === "paseo" || grant.server === "lyre") &&
        !serverNames.has("paseo") &&
        !serverNames.has("lyre") &&
        !serverNames.has("amble") &&
        !this.hostMcpServers.paseo &&
        !this.hostMcpServers.lyre &&
        !this.hostMcpServers.amble &&
        !config.remoteInference &&
        !!(this.mcpBaseUrl || (this.mcpSocketPath && this.mcpAuthToken)) &&
        this.shouldInjectRuntimeMcp(
          this.isRemoteModelProvider(config.provider),
          this.resolvePaseoToolPolicy(config.provider),
        )
      )
        continue;
      if (!serverNames.has(grant.server)) {
        throw new Error(
          `toolPolicy preapproval '${grant.server}.${grant.tool}' requires MCP server '${grant.server}' in the same agent request`,
        );
      }
    }
  }

  private mergeSessionMcpConfig(
    config: AgentSessionConfig,
    remoteModel: boolean,
  ): AgentSessionConfig {
    if (config.remoteInference) return { ...config, mcpServers: {} };
    if (remoteModel || config.managerCoordinator) return managerCoordinatorConfig(config);
    return withHostMcpServers({ config, servers: this.hostMcpServers });
  }

  private shouldInjectRuntimeMcp(
    remoteModel: boolean,
    policy: ProviderPaseoToolsPolicy | undefined,
  ): boolean {
    return !remoteModel && this.paseoToolsEnabled && isPaseoToolPolicyEnabled(policy);
  }

  private async resolveDefaultModelId(config: AgentSessionConfig): Promise<string | undefined> {
    const client = this.clients.get(config.provider);
    if (!client) {
      return undefined;
    }
    try {
      const catalog = await client.fetchCatalog({
        scope: "workspace",
        cwd: config.cwd,
        force: false,
      });
      return (catalog.models.find((model) => model.isDefault) ?? catalog.models[0])?.id;
    } catch {
      // Provider may not support model listing — leave model undefined.
      return undefined;
    }
  }

  /** The adapter a provider id runs on: a custom provider is named by the one it extends. */
  private adapterOf(provider: AgentProvider): AgentProvider {
    return resolveAdapter({
      provider,
      extendsOf: (id) => this.providerDefinitions.get(id)?.derivedFromProviderId,
    });
  }

  /**
   * Options older data carries are converted for the adapter the provider runs on, before
   * defaults merge and before anything is stored; nothing past the manager sees the old keys.
   */
  private convertLegacyOptions<T extends ProviderOptions | undefined>(
    provider: AgentProvider,
    options: T,
  ): T {
    return convertLegacyOptions({ provider: this.adapterOf(provider), options }) as T;
  }

  private withConvertedOptions(config: AgentSessionConfig): AgentSessionConfig {
    const providerOptions = this.convertLegacyOptions(config.provider, config.providerOptions);
    return this.convertLegacySessionConfig(
      providerOptions === config.providerOptions ? config : { ...config, providerOptions },
    );
  }

  convertLegacySessionConfig<T extends Parameters<typeof convertLegacyClaudeUltracode>[0]>(
    config: T,
  ): T {
    return convertLegacyClaudeUltracode(config, this.adapterOf(config.provider));
  }

  private async prepareSessionConfig(
    config: AgentSessionConfig,
    agentId: string,
    options: NormalizeConfigOptions = {},
  ): Promise<PreparedSessionConfig> {
    const reviewedConfig = stripInternalPaseoMcpServer(config);
    const normalizedConfig = await this.normalizeConfig(reviewedConfig, {
      env: options.env,
      purpose: options.purpose,
      resolveDefaultModel: options.resolveDefaultModel,
    });
    // Provider configuration is a host-owned typed transform of reviewed input.
    declareExternalMcpServers(normalizedConfig.mcpServers);
    const storedConfig = stripInternalPaseoMcpServer(normalizedConfig);
    if (
      storedConfig.managerCoordinator &&
      (projectMcpServers(storedConfig.mcpServers).externalServers.amble ||
        projectMcpServers(storedConfig.mcpServers).externalServers.lyre)
    )
      throw new ManagerError("MANAGER_UNAVAILABLE");
    if (
      storedConfig.managerCoordinator &&
      this.managerCoordinatorUnavailableReason(storedConfig.provider)
    )
      throw new ManagerError("MANAGER_PROVIDER_UNSUPPORTED");
    // Catalog construction during native initialization sees the admitted launch role.
    this.managerCoordinatorProfiles.set(agentId, storedConfig.managerCoordinator === true);
    const projectConfig = await this.withProjectInstructions(storedConfig);
    const paseoToolPolicy =
      this.paseoToolsEnabled && !storedConfig.remoteInference
        ? this.resolvePaseoToolPolicy(storedConfig.provider)
        : { enabled: false };
    const remoteModel = this.isRemoteModelProvider(storedConfig.provider);
    const managerConfig = this.mergeSessionMcpConfig(projectConfig, remoteModel);
    // A Song-managed agent gets only the Amble gateway: saved, host and plugin servers are dropped.
    const botsLaunch = this.songNativeMcp
      ? await this.songNativeMcp.prepare(agentId, managerConfig)
      : { managed: false, slackProfile: false, config: managerConfig };
    const launchConfig = this.applyDaemonAppendSystemPrompt(
      withRuntimePaseoMcpServer({
        // A Manager runs the strict delegation-only profile, whatever the saved config carries.
        config: botsLaunch.config,
        agentId,
        mcpBaseUrl: this.shouldInjectRuntimeMcp(remoteModel, paseoToolPolicy)
          ? this.mcpBaseUrl
          : null,
        mcpAuthToken: this.mcpAuthToken,
        mcpSocketPath: this.shouldInjectRuntimeMcp(remoteModel, paseoToolPolicy)
          ? this.mcpSocketPath
          : null,
      }),
    );
    const mcpProjection = projectMcpServers(launchConfig.mcpServers);
    this.songNativeMcp?.remember(
      agentId,
      launchConfig,
      botsLaunch.managed,
      botsLaunch.slackProfile,
    );
    if (botsLaunch.managed) {
      if (!mcpProjection.runtimeServers.amble)
        throw new Error("SONG_CONNECTIONS_GATEWAY_UNAVAILABLE");
      assertBotsNativeMcpClient(this.requireClient(storedConfig.provider));
    }
    this.assertPreparedManagerAvailable(storedConfig, mcpProjection);
    return { storedConfig, launchConfig, paseoToolPolicy, mcpProjection };
  }

  private assertPreparedManagerAvailable(
    storedConfig: AgentSessionConfig,
    mcpProjection: McpLaunchProjection,
  ): void {
    if (
      storedConfig.managerCoordinator &&
      !mcpProjection.runtimeServers.amble &&
      !(
        this.clients.get(storedConfig.provider)?.capabilities.supportsNativePaseoTools &&
        this.paseoToolCatalogFactory
      )
    )
      throw new ManagerError("MANAGER_UNAVAILABLE");
  }

  /** Reject new provenance/collision failures before replacing stored state. */
  private async assertMcpCollisionBeforeReplace(
    config: AgentSessionConfig,
    agentId: string,
  ): Promise<void> {
    const current = stripInternalPaseoMcpServer(config);
    const explicit = projectMcpServers(current.mcpServers);
    if (
      current.managerCoordinator &&
      (explicit.externalServers.amble || explicit.externalServers.lyre)
    )
      throw new ManagerError("MANAGER_UNAVAILABLE");
    const merged =
      this.isRemoteModelProvider(current.provider) || current.managerCoordinator
        ? managerCoordinatorConfig(current)
        : withHostMcpServers({ config: current, servers: this.hostMcpServers });
    // The common path makes no additional asynchronous profile lookup.
    const mergedExternal = projectMcpServers(merged.mcpServers).externalServers;
    if (!(mergedExternal.amble || mergedExternal.lyre) || !this.songNativeMcp) return;
    if ((await this.songNativeMcp.prepare(agentId, merged)).managed)
      throw new Error("SONG_CONNECTIONS_GATEWAY_UNAVAILABLE");
  }

  /** Amble: the selected project's Design.md reaches the agent as guidance, never as authority. */
  private async withProjectInstructions(config: AgentSessionConfig): Promise<AgentSessionConfig> {
    if (config.managerCoordinator || config.remoteInference) return config;
    const projectDesign = await readProjectDesign(config.cwd);
    return projectDesign
      ? {
          ...config,
          systemPrompt: [config.systemPrompt, projectDesign].filter(Boolean).join("\n\n"),
        }
      : config;
  }

  private applyDaemonAppendSystemPrompt(config: AgentSessionConfig): AgentSessionConfig {
    const next = { ...config };
    delete next.daemonAppendSystemPrompt;
    if (config.remoteInference) return next;
    const daemonAppendSystemPrompt = [
      this.appendSystemPrompt.trim(),
      LYRE_PRODUCT_LANGUAGE_INSTRUCTIONS,
      LYRE_CAPABILITY_INSTRUCTIONS,
      config.accountForkContext,
    ]
      .filter(Boolean)
      .join("\n\n");

    return daemonAppendSystemPrompt
      ? {
          ...next,
          daemonAppendSystemPrompt,
        }
      : next;
  }

  private async buildLaunchContext(
    agentId: string,
    client: AgentClient,
    cwd: string,
    paseoToolPolicy: ProviderPaseoToolsPolicy | undefined,
    env?: Record<string, string>,
    opening?: {
      reason: PluginSessionOpenRequest["reason"];
      purpose: PluginSessionOpenRequest["purpose"];
      workspaceId?: string | null;
      /** The registered agent's owner, so startup cleanup adopts the same scope it reserved. */
      owner?: AgentOwner;
      title?: string | null;
      background?: boolean;
      labels?: Record<string, string>;
      metadata?: AgentMetadata;
    },
  ): Promise<AgentLaunchContext> {
    let appendSystemPrompt: string[] | undefined;
    let mcpServers: AgentSessionConfig["mcpServers"];
    let mcpServerOwners: Record<string, string> | undefined;
    let wrap: AgentLaunchContext["wrap"];
    if (this.pluginSessions) {
      const request = {
        agentId,
        provider: client.provider,
        cwd,
        workspaceId: opening?.workspaceId ?? null,
        reason: opening?.reason ?? "resume",
        purpose: opening?.purpose ?? "interactive",
        env: { ...env },
        title: opening?.title ?? null,
        background: opening?.background === true,
        ...agentEntityData(opening),
        tools: [],
        mcpServers: {},
      };
      const transformed = await this.pluginSessions.openSession(request);
      env = transformed.env;
      wrap = transformed.wrap;
      if (request.purpose === "interactive") {
        appendSystemPrompt = transformed.appendSystemPrompt;
        mcpServers = transformed.mcpServers;
        mcpServerOwners = transformed.mcpServerOwners;
      }
      // launchAgent discards this open when the wrap is refused, so a running session keeps its tools.
      if (wrap) await requireLaunchWrap(client);
    }
    const context: AgentLaunchContext = {
      agentId,
      startupCleanup: this.startupCleanup.launch({
        agentId,
        cwd,
        workspaceId: opening?.workspaceId ?? undefined,
        owner: opening?.owner,
      }),
      wrap,
      ...pluginPromptContext(appendSystemPrompt),
      mcpServers,
      mcpServerOwners,
      env: {
        ...env,
        ...agentIdentityEnv({ agentId, cwd, opening }),
      },
      guardWorkspaceWrite: this.createWorkspaceWriteGuard(agentId, cwd),
      ...(this.paseoToolsEnabled && isPaseoToolPolicyEnabled(paseoToolPolicy)
        ? { openToolDiscovery: () => this.openingAgentDiscovery.open(agentId) }
        : {}),
    };
    const useNativeTools =
      this.paseoToolsEnabled &&
      isPaseoToolPolicyEnabled(paseoToolPolicy) &&
      client.capabilities.supportsNativePaseoTools;
    if (
      this.paseoToolCatalogFactory &&
      (useNativeTools || this.getPluginTools(agentId).length > 0)
    ) {
      // Building the catalog checks the plugin tools against Amble's own names.
      const catalog = await this.paseoToolCatalogFactory({
        callerAgentId: agentId,
        paseoToolPolicy,
      });
      if (useNativeTools) context.paseoTools = catalog;
    }
    return context;
  }

  /** Agents whose native session is opening and may list their tools. */
  readonly openingAgentDiscovery = createOpeningAgentDiscovery();

  /**
   * Chords bots (and agents a bot started) may only PROPOSE project Memory; the owner RPC applies it.
   * Evaluated per write, not at launch: the Chords descriptor label is published after the agent is
   * created. Every other agent gets a no-op, so user projects that use `.lyre/` are unchanged.
   */
  private createWorkspaceWriteGuard(agentId: string, cwd: string) {
    const guard = createHostMetadataWriteGuard(cwd);
    return async (targetPath: string): Promise<void> => {
      if (await this.isHostMetadataProtectedAgent(agentId)) await guard(targetPath);
    };
  }

  private resolveProviderLaunchConfig(
    launchConfig: AgentSessionConfig,
    launchContext: AgentLaunchContext,
  ): AgentSessionConfig {
    this.songNativeMcp?.configureContext(launchConfig, launchContext);
    // A Song-managed launch is already the exact filtered gateway config: no host or plugin servers.
    if (launchContext.mcpIsolation === "amble-only") return launchConfig;
    const savedServerNames = new Set(
      Object.keys(stripInternalPaseoMcpServer(launchConfig).mcpServers ?? {}),
    );
    for (const name of Object.keys(launchContext.mcpServers ?? {})) {
      const owner = launchContext.mcpServerOwners?.[name];
      if (isAmbleMcpServerName(name) || savedServerNames.has(name)) {
        const existingOwner = savedServerNames.has(name)
          ? "agent saved configuration"
          : "Amble internal MCP server";
        throw new Error(`MCP server '${name}' from plugin ${owner} collides with ${existingOwner}`);
      }
    }
    launchConfig = { ...launchConfig, pluginAppendSystemPrompt: launchContext.appendSystemPrompt };
    const merged =
      Object.keys(launchContext.mcpServers ?? {}).length > 0
        ? {
            ...launchConfig,
            mcpServers: { ...launchConfig.mcpServers, ...launchContext.mcpServers },
          }
        : launchConfig;
    const withTools = launchContext.paseoTools ? stripInternalPaseoMcpServer(merged) : merged;
    return this.isRemoteModelProvider(withTools.provider) ||
      withTools.remoteInference ||
      withTools.managerCoordinator
      ? withTools
      : withHostMcpServers({ config: withTools, servers: this.hostMcpServers });
  }

  private async requireAvailableClient(options: { provider: AgentProvider }): Promise<AgentClient> {
    const client = this.clients.get(options.provider);
    if (!client) {
      const configuredProviders = this.getConfiguredProviderIds();
      throw new Error(
        `Unknown provider '${options.provider}'. Configured providers: ${formatProviderList(
          configuredProviders,
        )}.`,
      );
    }

    let unavailableReason: string | null = null;
    try {
      const available = await client.isAvailable();
      if (available) {
        return client;
      }
    } catch (error) {
      unavailableReason = error instanceof Error ? error.message : String(error);
    }

    const availableProviders = (await this.listProviderAvailability())
      .filter((entry) => entry.available)
      .map((entry) => entry.provider);
    const providerList = formatProviderList(availableProviders);
    const reason = unavailableReason ? ` Reason: ${unavailableReason}.` : "";
    throw new Error(
      `Provider '${options.provider}' is not available.${reason} Available providers: ${providerList}. Use one of those providers, or install/configure '${options.provider}'.`,
    );
  }

  private requireEnabledProvider(provider: AgentProvider): void {
    if (this.providerEnabled.get(provider) === false) {
      throw new Error(`Provider '${provider}' is disabled`);
    }
  }

  private getConfiguredProviderIds(): AgentProvider[] {
    return Array.from(new Set([...this.providerEnabled.keys(), ...this.clients.keys()]));
  }

  private requireClient(provider: AgentProvider): AgentClient {
    const client = this.clients.get(provider);
    if (!client) {
      throw new Error(`No client registered for provider '${provider}'`);
    }
    return client;
  }

  private async syncNativeArchiveState(
    provider: AgentProvider,
    persistence: AgentPersistenceHandle | null | undefined,
    state: "archive" | "restore",
  ): Promise<void> {
    if (!persistence) return;
    const client = this.clients.get(provider);
    const sync =
      state === "archive" ? client?.archiveNativeSession : client?.unarchiveNativeSession;
    if (!sync) return;
    if (state === "restore") {
      await sync.call(client, persistence);
      return;
    }
    try {
      await sync.call(client, persistence);
    } catch (error) {
      this.logger.warn(
        { error, provider, sessionId: persistence.sessionId },
        "Failed to archive native session (best-effort)",
      );
    }
  }

  private requireAgent(id: string): LiveManagedAgent {
    const normalizedId = validateAgentId(id, "requireAgent");
    const agent = this.agents.get(normalizedId);
    if (!agent) {
      throw new Error(`Unknown agent '${normalizedId}'`);
    }
    return agent;
  }

  private requireSessionAgent(id: string): ActiveManagedAgent {
    const agent = this.requireAgent(id);
    if (agent.session === null) {
      throw new Error(`Agent '${agent.id}' has no managed session`);
    }
    return agent;
  }

  private requirePublicAgent(id: string): LiveManagedAgent {
    const agent = this.requireAgent(id);
    if (agent.internal) {
      throw new Error(`Unknown agent '${agent.id}'`);
    }
    return agent;
  }
}

function matchesImportableSessionQuery(
  session: ImportableProviderSession,
  rawQuery: string | undefined,
): boolean {
  const query = rawQuery?.trim().toLowerCase();
  if (!query) return true;
  const cwdBasename = basename(session.cwd.replaceAll("\\", "/"));
  return [session.title, session.firstPromptPreview, session.lastPromptPreview, cwdBasename].some(
    (value) => value?.toLowerCase().includes(query),
  );
}

export function commandMayHaveChangedExternalState(command: string): boolean {
  const normalized = command.toLowerCase();
  // Commands that operate on remote state and do NOT trigger local file
  // watchers. Local git mutations (commit, checkout, merge, rebase, reset,
  // pull) are already caught by watchers on .git/HEAD and refs/heads/.
  return (
    // GitHub PR operations (merge, close, create, edit, comment, review)
    /\bgh\s+pr\s+(merge|close|create|edit|comment|review)\b/.test(normalized) ||
    // Pushes to remote — local refs unchanged, but remote state (PR checks,
    // mergeable status) may shift immediately after.
    /\bgit\s+push\b/.test(normalized) ||
    // Fetches update refs/remotes/ which our watchers do not watch, so
    // ahead/behind counts can drift stale until the next refresh.
    /\bgit\s+fetch\b/.test(normalized)
  );
}

function pluginPromptContext(
  appendSystemPrompt: string[] | undefined,
): Pick<AgentLaunchContext, "appendSystemPrompt"> {
  return appendSystemPrompt?.length ? { appendSystemPrompt } : {};
}

async function requireLaunchWrap(client: AgentClient): Promise<void> {
  if (client.supportsLaunchWrap !== true) throw new LaunchWrapUnsupportedError(client.provider);
  await client.requireLaunchWrap?.();
}
