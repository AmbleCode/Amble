import { withBothLabelNames } from "@getpaseo/protocol/amble-labels";
import { setImmediate } from "node:timers/promises";
// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { stripGenerativeUiInstructions } from "@getpaseo/protocol/retired-generative-ui";
import type { InitialPromptHold } from "../../features/queueing/agent-limit/index.js";
import type { AgentAttachment, AgentRecap, PromptTaskMode } from "@getpaseo/protocol/messages";
import { autoCompactEnv } from "./auto-compact-env.js";
import {
  CONNECTED_ACCOUNTS_CHAT_DENIED,
  mayReachChat,
  withoutHostAccountServers,
} from "../../features/connections/device-access/index.js";
import {
  CONNECTIONS_PLAN_REQUIRED,
  connectorIdForToolCall,
  connectorServers,
  connectorServersForIds,
  isConnectorToolName,
} from "../../features/connections/plan/index.js";
import {
  isConnectorDisabledForAgent,
  readConnectorAvailability,
} from "../../features/connections/connectors/index.js";
import { createHostMetadataWriteGuard } from "../file-explorer/host-metadata-policy.js";
import { providerRunOptions } from "../../features/agent-session/agent-run-options/index.js";
import type { StandingIntentHost } from "../../features/chat-agents/standing-intents/index.js";
import type { McpServerRegistry } from "@getpaseo/protocol/mcp-registry";
import {
  declareExternalMcpServers,
  projectMcpServers,
  withHostMcpServers,
} from "../../features/mcp/mcp-servers/index.js";
import {
  AMBLE_PRODUCT_LANGUAGE_INSTRUCTIONS,
  readProjectDesign,
} from "../../features/knowledge-and-memory/project-instructions/design-document.js";
import { buildDefaultSystemPrompt } from "./system-prompt.js";
import { AMBLE_CAPABILITY_INSTRUCTIONS } from "../../features/agent-session/agent-capabilities/index.js";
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
import type { AgentProcessStore } from "./agent-process/agent-process-store.js";
import { supervisorKeepsAgents, survivesUpdateRestart } from "./agent-process/update-restart.js";
import type {
  AttachedAgentTool,
  PluginSessionsRuntime,
  SessionOpenAgentFacts,
  SessionOpenWireRequest,
} from "../plugins/agent-tools.js";
import { LaunchWrapUnsupportedError, ProviderOptionsValidationError } from "./provider-options.js";
import type { AgentToolResult } from "@getpaseo/plugin/server";
import type { RuntimeCleanupCandidate } from "./idle-runtime-cleanup/index.js";
import { AgentNotFoundError, ensureAgentLoaded } from "./agent-loading.js";
import {
  AgentModeUnavailableError,
  AgentTurnBusyError,
  AgentTurnChangedError,
} from "./agent-prompt.js";
import { TimelineProjection, projectTimelineRows } from "./timeline-projection.js";
import { lastAssistantMessageText } from "./assistant-message.js";
import {
  ManagedGoalController,
  restoreManagedGoal,
  hasNativeGoalRuntime,
  carriedManagedGoal,
  nativeGoalCommands,
  withGoalCommand,
  parseManagedGoalCommand,
  type GoalAdmission,
  type ManagedGoal,
  type GoalHistoryProof,
  sanitizeGoalHistoryItem,
} from "../../features/agent-session/agent-goals/index.js";
import type { AgentGoalEdit, AgentGoalModeChange } from "@getpaseo/protocol/agent-goal";
import { archivedBeyondAttachmentRetention } from "./attachment-retention.js";
import type { SentAttachmentArchive } from "./sent-attachment-archive.js";
import {
  assertActorMayChangeFeature,
  assertActorMayChangeMode,
  callerCeiling,
  featureGrantsPermissions,
  modeStateOfAgent,
  requestedTier,
  type ModeChangeActor,
} from "../../features/agent-session/agent-mode-guard/index.js";
import {
  applyDangerousCommandFloor,
  clampResponse,
} from "../../features/safety/dangerous-commands/index.js";
import { dangerousCommandOf } from "../../features/safety/dangerous-commands/floor.js";
import {
  createPreapprovedChats,
  refuseWhilePreapprovedOnly,
  type PreapprovedChats,
} from "../../features/safety/preapproved-chats/index.js";
import type { PreapprovedReport } from "@getpaseo/protocol/preapproved-chats";
import {
  annotateApprovalFacts,
  AnsweredRequests,
  changedApprovedTarget,
  clampSharedChatResponse,
  PERMISSION_ALREADY_ANSWERED,
} from "../../features/safety/approval-card-facts/index.js";
import {
  applyToolApprovalRules,
  clampToolRuleResponse,
  recordExpiredPrompt,
} from "../../features/safety/tool-approval-rules/index.js";
import { resolveAmbleHome } from "../amble-home.js";
import type { PluginLifecycle } from "../plugins/lifecycle/index.js";
import { describeHookAgent, publishAgentStream } from "../plugins/lifecycle/index.js";
import { applyRecordPatch } from "../record-patch.js";
import type {
  PluginSessionOpenCapabilities,
  PluginSessionOpenRequest,
} from "@getpaseo/plugin/server";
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
import { resolve } from "node:path";
import {
  matchesSessionQuery,
  normalizeImportSessionQuery,
} from "@getpaseo/plugin/internal/session-search";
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
  PARENT_SERVER_ID_LABEL,
} from "@getpaseo/protocol/agent-labels";
import type { AgentProtections } from "@getpaseo/protocol/agent-protections";
import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import {
  isOwnersBotChat,
  renderMemoryPrompt,
  resolveChatMemory,
  type MemoryAccessPorts,
  type HostMemory,
  type MemoryChatFacts,
  type PastChat,
  type PastChatMessage,
} from "../../features/agent-tools/host-memory/index.js";
import {
  BotsNativeMcpAuthority,
  assertBotsNativeMcpClient,
} from "../../features/agent-session/bots/native-mcp/index.js";
import type { WorkspaceShareAuthority } from "../../features/conversations/workspace-share/index.js";
import { WORKSPACE_SHARE_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import type { Logger } from "pino";
import type { ApiKeys } from "../../features/connections/api-keys/index.js";
import type { ProviderPaseoToolsPolicy } from "@getpaseo/protocol/provider-config";
import { z } from "zod";
import type { TerminalManager } from "../../terminal/terminal-manager.js";

import {
  AgentTurnStartCanceledError,
  getAgentStreamEventTurnId,
  turnStoppedEarly,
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
  type TimelineDelivery,
  type AgentMetric,
  type HistoryReply,
  type AgentUsage,
  type AgentRuntimeInfo,
  type ConversationRewindResult,
  type ImportedTimelineEntry,
  type ImportableProviderSession,
  type ListImportableSessionsOptions,
  type ProviderSwitchContextSummary,
  type ProviderSwitchTimelineItem,
  RewindAppliedError,
  RewindNotAppliedError,
  type ProviderLimitSignal,
} from "./agent-sdk-types.js";
import { buildArchivedAgentRecord, type ArchivedStoredAgentRecord } from "./agent-archive.js";
import type { JsonValue, ProviderOptions, UploadedImage } from "@getpaseo/protocol/agent-types";
import { toStoredAgentRecord } from "./agent-projections.js";
import { markPromptCacheCold, resolvePromptCacheWarmUntil } from "./prompt-cache.js";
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
import { answerFromToolPolicy, inheritToolPolicy, preapprovedMcpTools } from "./tool-policy.js";
import { stripVoiceModeToolPolicy } from "../voice-config.js";
import { startAgentRun } from "./agent-prompt.js";
import {
  appendUniquePreviousSession,
  nextAgentUpdatedAt,
  type SerializableAgentConfig,
  type StoredAgentRecord,
  type AgentStorage,
} from "./agent-storage.js";
import {
  buildProviderSwitchHandoff,
  HANDOFF_TAIL_LIMIT,
  prependHandoffAttachment,
  readHandoffRows,
  promptHasChatHistoryAttachment,
  renderProviderPromptText,
} from "./provider-switch/index.js";
import type { AgentOwner } from "./agent-owner.js";
import type {
  AgentCompletionCursor,
  AgentTimelineFetchOptions,
  AgentTimelineFetchResult,
  AgentTimelineRow,
} from "./agent-timeline-store-types.js";
import {
  AgentTimeline,
  type TimelineAppendResult,
  type TimelineCommit,
  type TimelineHead,
  type TimelinePrompts,
  type TimelineEntry,
  type TimelineIngestResult,
  type TimelineProviderSwitchIntent,
  type TimelineRetirementCommit,
  type TimelineRewindIntent,
  type TimelineScope,
} from "./timeline/index.js";
import {
  AGENT_STREAM_COALESCE_DEFAULT_WINDOW_MS,
  AgentStreamCoalescer,
} from "./agent-stream-coalescer.js";
import {
  isCutImage,
  limitAgentTimelineItemContent,
  limitTimelinePageImages,
} from "./agent-timeline-content.js";
import {
  AgentRunState,
  type ForegroundPromptStart,
  type ForegroundTurnWaiter,
  type PendingForegroundRun,
  type SessionEvent,
} from "./agent-run-state.js";
import {
  invokeRewindCapability,
  RewindOutcomeUnknownError,
  type RewindMode,
} from "./rewind/rewind.js";
import { RewindReviews } from "../../features/agent-session/safe-rewind/index.js";
import type { AgentRewindPreview } from "@getpaseo/protocol/messages";
import { isProviderSwitchHandoff } from "@getpaseo/protocol/provider-switch-handoff";
import {
  getNotificationOnlySourceAgentIds,
  parseAgentMessage,
  projectAgentMessages,
  type AgentPromptSource,
} from "./agent-messages/index.js";
import { isStaleProviderSessionError } from "./stale-provider-session-error.js";
import { AgentMcpTokenRegistry } from "./mcp-token-registry.js";
import {
  hasInternalAmbleMcpServer,
  stripInternalAmbleMcpServer,
  withRuntimePaseoMcpServer,
} from "./runtime-mcp-config.js";
import { createOpeningAgentDiscovery } from "../../features/agent-tools/agent-mcp-auth/index.js";
import { DefaultProviderExecutableNotFoundError } from "./provider-launch-config.js";
import {
  AMBLE_MCP_SERVER_NAME,
  isAmbleMcpServerName,
} from "@getpaseo/protocol/tool-name-normalization";
import { resolveCreateAgentTitles } from "./create-agent-title.js";
import type { AmbleToolCatalogFactory } from "./tools/types.js";
import { isAmbleToolPolicyEnabled } from "./paseo-tool-policy.js";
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
  SYSTEM_ERROR_PREFIX,
  type PersonSwitchOptions,
} from "../../features/agent-session/agent-account-switch/index.js";
export type { ProviderContinuationAssessment };
import { turnFailureMessageId } from "../../features/agent-session/failed-reply/index.js";
import { TimelineGuarantees } from "../../features/agent-session/timeline-guarantees/index.js";
import { StartupCleanupOwner } from "./startup-cleanup/index.js";
import { beginMultitaskTeam, finishMultitaskTeam } from "./multitask-team/index.js";
import {
  AgentBackgroundWorkStore,
  isDaemonBackgroundWorkItem,
  type AgentBackgroundWorkItem,
  type DaemonBackgroundWorkInput,
  type DaemonBackgroundWorkKey,
} from "./background-work/index.js";
import { countedBackgroundWork } from "@getpaseo/protocol/agent-state-bucket";
import { withTimeout } from "../../utils/promise-timeout.js";
import { buildSessionConfig, extractAttention } from "../persistence-hooks.js";

const RELOAD_SESSION_CLOSE_TIMEOUT_MS = 3_000;
const INTERRUPT_SESSION_TIMEOUT_MS = 30_000;
const FORCE_INTERRUPT_MIN_ELAPSED_MS = 2_000;
const FORCE_INTERRUPT_RESCUE_TIMEOUT_MS = 10_000;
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

/** How settling an open rewind ended: nothing open, retired, abandoned unchanged, or still open. */
type RewindSettlement = "none" | "retired" | "abandoned" | "open";

interface ActiveStopCancellation {
  canForce: boolean;
  startedAt: number;
  forceRequested: boolean;
  forcePromise: Promise<void> | null;
  forceStarted: Promise<void>;
  notifyForceStarted: () => void;
  startForce: (() => Promise<void> | null) | null;
  resultPromise: Promise<AgentRunCancellationResult>;
}

/** The part of the Bot corrections service a turn uses. */
interface BotCorrectionsTurnHost {
  /** The Bot a chat belongs to, including one made in the app, which has no label. */
  botIdOf(agent: { id: string; labels: Record<string, string> }): Promise<string | null>;
  observeOwnerMessage(message: { agentId: string; dotId: string; text: string }): Promise<void>;
  turnContext(dotId: string, missed?: () => void): Promise<string | null>;
  /** Says in the chat that the learned rules did not load for a turn. */
  missed?(agentId: string): void;
}

function submittedPromptText(prompt: AgentPromptInput): string {
  if (typeof prompt === "string") {
    return prompt;
  }
  if (!Array.isArray(prompt)) {
    return "";
  }
  return prompt
    .flatMap((block) => (block.type === "text" && !("mimeType" in block) ? [block.text] : []))
    .join("\n")
    .trim();
}

function toSerializableAgentConfig(config: AgentSessionConfig): SerializableAgentConfig {
  return {
    ...(config.modeId ? { modeId: config.modeId } : {}),
    ...(config.model ? { model: config.model } : {}),
    ...(config.thinkingOptionId ? { thinkingOptionId: config.thinkingOptionId } : {}),
    ...(config.providerOptions !== undefined ? { providerOptions: config.providerOptions } : {}),
    ...(config.toolPolicy ? { toolPolicy: structuredClone(config.toolPolicy) } : {}),
    ...(config.systemPrompt ? { systemPrompt: config.systemPrompt } : {}),
    ...(config.mcpServers ? { mcpServers: config.mcpServers } : {}),
  };
}

/** The session lists the modes it accepts. A mode it does not list can never succeed. */
function assertModeListed(params: {
  agent: Pick<ManagedAgent, "provider" | "availableModes" | "availableModesLoaded">;
  modeId: string;
  cause?: unknown;
}): void {
  const { agent, modeId, cause } = params;
  if (!agent.availableModesLoaded) return;
  if (agent.availableModes.length === 0) {
    const message =
      cause instanceof Error && cause.message
        ? cause.message
        : `${agent.provider} does not expose selectable modes`;
    throw new AgentModeUnavailableError(message, cause !== undefined ? { cause } : undefined);
  }
  if (agent.availableModes.some((mode) => mode.id === modeId)) return;
  const valid = agent.availableModes.map((mode) => mode.id).join(", ");
  throw new AgentModeUnavailableError(
    `Invalid mode "${modeId}" for ${agent.provider}. Valid modes are: ${valid}`,
    cause !== undefined ? { cause } : undefined,
  );
}

export class AgentManagerShuttingDownError extends Error {
  constructor() {
    super("Agent manager is shutting down");
    this.name = "AgentManagerShuttingDownError";
  }
}

/**
 * Thrown when a provider switch committed (the live agent is now on the target provider)
 * but starting the first turn on the new provider failed.
 */
export class AgentProviderSwitchStartError extends Error {
  constructor(
    readonly agent: ManagedAgent,
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = "AgentProviderSwitchStartError";
  }
}

/** A provider switch named the provider the agent is already on. */
export class AgentAlreadyOnProviderError extends Error {
  constructor(agentId: string, provider: AgentProvider) {
    super(`Agent ${agentId} is already using provider '${provider}'`);
    this.name = "AgentAlreadyOnProviderError";
  }
}

export interface SwitchAgentProviderInput {
  toProvider: AgentProvider;
  model?: string | null;
  modeId?: string | null;
  thinkingOptionId?: string | null;
  providerOptions?: ProviderOptions | null;
  prompt: AgentPromptInput;
  messageId: string;
  /**
   * Cut a running turn for the switch instead of rejecting it. The cut is not a Stop. A target
   * that is disabled or unavailable leaves the turn running.
   */
  interruptRunning?: boolean;
  /**
   * Optional hook invoked while the switch still holds exclusive admission on `agentId`,
   * after the target session is registered. Callers pass `switchReservationToken` into
   * `startAgentRun` / `streamAgent` so the first turn atomically swaps the switch reservation
   * for its foreground run without waking `waitForAgentEvent` mid-handoff. Must not invoke
   * lifecycle-mutating `AgentManager` methods on `agentId`.
   */
  admitFirstTurn?: (
    switched: SwitchAgentProviderResult,
    switchReservationToken: string,
  ) => Promise<void>;
}

export interface SwitchAgentProviderResult {
  agent: ManagedAgent;
  handoffPrompt: AgentPromptInput;
  markerSeq: number;
  context: ProviderSwitchContextSummary;
}

type RunCancellationCause = "reload" | "replace" | "rewind" | "stop" | "switch";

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
  internal?: boolean;
  approveProjectResources?: boolean;
  crossHostLocalWorker?: boolean;
  restartRecovery?: RestartRecovery;
  managerContext?: AgentManagerContext;
  initializationAdmission?: AgentInitializationAdmission;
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
  const servers = stripInternalAmbleMcpServer(storedConfig).mcpServers;
  const metadata = { ...handle.metadata };
  if (servers !== undefined) metadata.mcpServers = servers;
  else delete metadata.mcpServers;
  // COMPAT(retiredGenerativeUi): providers merge this metadata under the reviewed config.
  if (typeof metadata.systemPrompt === "string") {
    const systemPrompt = stripGenerativeUiInstructions(metadata.systemPrompt);
    if (systemPrompt) metadata.systemPrompt = systemPrompt;
    else delete metadata.systemPrompt;
  }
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
  return stripInternalAmbleMcpServer(config);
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
import {
  ambleCeilingLifted,
  ambleGatesOff,
  isOutsideMessageId,
  outsideSteeringFor,
  isOutsideWork,
  ambleMayLaunchOpen,
  decideAmbleLaunch,
  type LaunchingAgent,
} from "../../features/safety/amble-permissions/index.js";

export type UsageObservedListener = (
  agentId: string,
  observation: Extract<AgentStreamEvent, { type: "usage_observed" }>,
) => void;

export type AgentManagerEvent =
  /** A command that never starts a turn has finished all its work while the chat is idle. */
  | { type: "out_of_band_completed"; agentId: string; commandId: string }
  | { type: "agent_state"; agent: ManagedAgent }
  | {
      type: "agent_removed";
      agentId: string;
      workspaceId?: string;
      internal: boolean;
      title?: string | null;
      wasActive?: boolean;
      hasQueuedMessageFrom?: (subscriberAgentId: string) => boolean;
    }
  | { type: "provider_subagent"; event: ProviderSubagentStoreEvent }
  | {
      /** Active rows anchored in `[retireFromSeq, seq)` left the conversation; they stay stored. */
      type: "timeline_retirement";
      agentId: string;
      epoch: string;
      seq: number;
      retireFromSeq: number;
      /** Retirements of this history so far, including this one. */
      retirementCount: number;
    }
  | { type: "background_work"; agentId: string; items: AgentBackgroundWorkItem[] }
  /** The agent's history was rewritten (an archived attachment pruned) under a new epoch. */
  | { type: "timeline_replacement"; agentId: string; epoch: string }
  /** The agents `agentId` awaits a finish notification from changed in number. */
  | { type: "waiting_on"; agentId: string }
  | {
      type: "agent_stream";
      agentId: string;
      event: AgentStreamEvent;
      seq?: number;
      /** Canonical stored row anchor (`timeline_rows.seq_start`); present for committed timeline rows. */
      seqStart?: number;
      epoch?: string;
      /** Retirements of the history when this row committed; present with `seq`. */
      retirementCount?: number;
      timestamp?: string;
    };

export type AgentSubscriber = (event: AgentManagerEvent) => void;

/**
 * A chat's user-level lifecycle: its tab was closed on any device, archived, unarchived, or
 * deleted. Runtime close for memory release is not a chat lifecycle event (see `closeAgent`).
 */
export type AgentLifecycleEvent =
  | { type: "closed"; agentId: string }
  | { type: "archived"; agentId: string }
  | { type: "unarchived"; agentId: string }
  | { type: "deleted"; agentId: string };

export type AgentLifecycleListener = (event: AgentLifecycleEvent) => void | Promise<void>;

function closesChatLabels(labels: Record<string, string>): boolean {
  const raw = labels["amble.chat.visibility"];
  if (!raw || raw.length > 256) return false;
  try {
    const value: unknown = JSON.parse(raw);
    return (
      value !== null &&
      typeof value === "object" &&
      "visible" in value &&
      (value as { visible?: unknown }).visible === false
    );
  } catch {
    return false;
  }
}

export interface SubscribeOptions {
  agentId?: string;
  replayState?: boolean;
  /** Receive events for internal agents too. Off by default for global subscribers. */
  includeInternal?: boolean;
}

type ProviderSubagentStreamEvent = Extract<AgentStreamEvent, { type: "provider_subagent" }>;

interface ProviderHistory {
  entries: TimelineEntry[];
  subagents: ProviderSubagentStreamEvent[];
  sessionMetrics?: AgentMetric[];
  replies: HistoryReply[];
}

/** What Reload agent found in the provider's history; see `reconcileProviderHistory`. */
export type ProviderHistoryReconcile =
  | { kind: "unchanged" }
  | { kind: "appended" }
  | { kind: "diverged"; reason: string }
  | { kind: "rewind_open" };

export type ImportablePersistedAgentQueryOptions = Omit<ListImportableSessionsOptions, "signal"> & {
  /**
   * When set, only providers in this set are scanned, in addition to the
   * built-in importable allowlist + enabled + non-derived rules.
   */
  providerFilter?: Set<string>;
};

interface ImportAgentSessionInput {
  provider: AgentProvider;
  providerHandleId: string;
  cwd: string;
  workspaceId: string;
  assertWorkspaceActive: () => Promise<void>;
  labels?: Record<string, string>;
}

interface ProviderImportRegistration {
  history: readonly TimelineEntry[];
  assertWorkspaceActive: ImportAgentSessionInput["assertWorkspaceActive"];
}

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

export interface AgentAttentionEvent {
  agentId: string;
  provider: AgentProvider;
  reason: "finished" | "error" | "permission";
  sources?: readonly PromptNotificationSource[];
  finishedTurnId?: string;
  /** When the agent's current unread attention started; null when the agent is read. */
  attentionTimestamp: Date | null;
  /** Host-written notification text that must stay free of page content and secrets. */
  notice?: { title: string; body: string };
}

export type AgentAttentionCallback = (event: AgentAttentionEvent) => void;

/** Which agents each agent awaits updates from. Agent subscriptions own the answer. */
export interface AwaitedAgents {
  awaitedCount(agentId: string): number;
  localAwaitedCount?(agentId: string): number;
  onAwaitedChange(listener: (agentId: string) => void): () => void;
  beginAgentArchive?(agentId: string): () => void;
}

export interface AgentArchivedContext {
  actorAgentId?: string;
  title?: string | null;
  wasActive: boolean;
  hasQueuedMessageFrom?: (subscriberAgentId: string) => boolean;
}

export type AgentArchivedCallback = (
  agentId: string,
  context?: AgentArchivedContext,
) => Promise<void> | void;

export interface AgentRemovedContext {
  title?: string | null;
  wasActive: boolean;
  hasQueuedMessageFrom?: (subscriberAgentId: string) => boolean;
}

export type AgentRemovedCallback = (
  agentId: string,
  context?: AgentRemovedContext,
) => Promise<void> | void;

export type AgentDetachedCallback = (agentId: string) => Promise<void> | void;

export interface ArchivedQueueBoundary {
  /** Message IDs currently queued or awaiting startup purge for `agentId`. */
  pendingIds(agentId: string): readonly string[];
  /** Sources of messages currently queued in memory for `agentId`, captured before clearing. */
  pendingSources?(agentId: string): ReadonlyArray<AgentPromptSource | null>;
  /** Clears the recipient's durable queue on archive and reports whether storage succeeded. */
  clearArchived(
    agentId: string,
    options?: { actorAgentId?: string; recipientTitle?: string | null },
  ): Promise<{ cleared: true } | { cleared: false; unclearedIds: readonly string[] }>;
}

interface LifecycleMutationTail {
  settled: Promise<void>;
  archive?: { requestedArchivedAt?: string; result: Promise<{ archivedAt: string }> };
}

interface LifecycleMutationTail {
  settled: Promise<void>;
  archive?: { requestedArchivedAt?: string; result: Promise<{ archivedAt: string }> };
}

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
  nativeSessionStoreKey?: AgentClient["nativeSessionStoreKey"];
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
  /** Provider copies only: whether the copy's own folder holds a sign-in now. */
  signedIn?: () => boolean;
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
  /** Runtime-only intent from an interactive user-session boundary. */
  approveProjectResources?: boolean;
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

interface CreateAgentRegistrationOptions {
  history: "discard" | "keep";
  publishWhenReady?: boolean;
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
  /**
   * The Owner's monthly spending cap, asked before every new foreground turn. Returns null without
   * reading anything when no cap is set, so an uncapped start stays synchronous.
   */
  spendRefusal?: (agentId: string) => Promise<string | null> | null;
  /** The Owner's agent protections, read on every check. Absent keeps helpers limited. */
  agentProtections?: () => AgentProtections;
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
  /** Whether a stored agent owner is still an Owner of this computer. */
  agentOwnerCheck?: (owner: AgentOwner) => boolean;
  /** Whether agents with this stored owner may use the computer's connected accounts. */
  connectedAccountsCheck?: (owner: AgentOwner) => boolean;
  /** Whether this computer's plan includes Connections. */
  connectionsPlanCheck?: () => boolean;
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
  onAgentClosedOrArchived?: (agentId: string) => Promise<void> | void;
  timeline?: AgentTimeline;
  sentAttachmentArchive?: SentAttachmentArchive;
  /** Base64 of an image a client uploaded to this host. Rejects when the file is gone. */
  readUploadedImage?: (image: UploadedImage) => Promise<string>;
  /** Regenerable chat snapshot sink; never delays the canonical timeline. */
  onTimelineSnapshot?: (agent: ManagedAgent, page: AgentTimelineFetchResult) => void;
  onTimelineInvalidated?: (agentId: string) => void;
  terminalManager?: TerminalManager | null;
  mcpBaseUrl?: string;
  mcpSocketPath?: string;
  mcpTokenRegistry?: AgentMcpTokenRegistry;
  /** Runs provider processes so that they survive this daemon. */
  agentProcesses?: AgentProcessStore;
  pluginSessions?: PluginSessionsRuntime;
  paseoToolsEnabled?: boolean;
  paseoToolCatalogFactory?: AmbleToolCatalogFactory;
  hasActiveVoiceTools?: (agentId: string) => boolean;
  resolvePaseoToolPolicy?: (provider: AgentProvider) => ProviderPaseoToolsPolicy | undefined;
  /** Resolve project-resource trust by opaque workspace ID. Missing/error is untrusted. */
  resolveWorkspaceProjectResourceApproval?: (workspaceId: string, cwd: string) => Promise<boolean>;
  appendSystemPrompt?: string;
  /** The host's "compact at N%" setting, 0 when off. Read at each provider launch. */
  autoCompactAtPercent?: () => number;
  /** Adds the built-in prompt about Amble to interactive agents. Off unless the host turns it on. */
  defaultSystemPromptEnabled?: boolean;
  /** Whether the host offers browser tools now, so the built-in prompt may name them. */
  browserToolsOffered?: () => boolean;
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
  | { status: "busy"; reason?: string }
  | { status: "replaced"; iterator: AsyncGenerator<AgentStreamEvent> };

export interface AgentPromptSubmissionOptions extends AgentRunOptions {
  /**
   * Daemon metadata for uploaded image attachments; never forwarded to providers. Amble records
   * the inline image bytes on the timeline instead, so previous-release apps can show them.
   */
  uploadedImages?: readonly UploadedImage[];
  /** Per-message uploaded images for multi-row queued batches so images never leak across rows. */
  uploadedImagesByMessageId?: ReadonlyMap<string, readonly UploadedImage[]>;
}

export interface AgentPromptSteerOptions extends AgentSteerOptions {
  /** Daemon timeline metadata for uploaded image attachments; never forwarded to providers. */
  uploadedImages?: readonly UploadedImage[];
  /** Per-message uploaded images for multi-row queued batches so images never leak across rows. */
  uploadedImagesByMessageId?: ReadonlyMap<string, readonly UploadedImage[]>;
  /** Whether unavailable/rejected mid-turn steering may cancel and replace the running turn. */
  allowReplace?: boolean;
}

function stripSteerOptions(
  options?: AgentPromptSteerOptions,
): AgentPromptSubmissionOptions | undefined {
  if (!options) return undefined;
  const { clearPendingPermissions: _, allowReplace: _allowReplace, ...runOptions } = options;
  return runOptions;
}

type TimelineImage = NonNullable<
  Extract<AgentTimelineItem, { type: "user_message" }>["images"]
>[number] & { id?: string };

function formatSubmittedTimelineItem(input: {
  item: AgentTimelineItem;
  clientMessageId: string;
  messageId: string | undefined;
  perMessageImages: ReadonlyMap<string, readonly UploadedImage[]> | undefined;
  inlinedImages: readonly TimelineImage[];
}): AgentTimelineItem {
  const { item, clientMessageId, messageId, perMessageImages, inlinedImages } = input;
  if (item.type !== "user_message") return item;
  const rowClientMessageId = item.clientMessageId ?? messageId ?? clientMessageId;
  // A row carries the bytes of its own uploads, never another row's.
  const rowIds = new Set(perMessageImages?.get(rowClientMessageId)?.map((image) => image.id));
  const rowImages = inlinedImages.filter((image) => image.id && rowIds.has(image.id));
  return {
    ...item,
    ...(messageId ? { messageId: item.clientMessageId ?? messageId } : {}),
    ...(rowImages.length > 0 ? { images: rowImages } : {}),
  };
}

/** Run options without any host-only admission field. */
function toProviderRunOptions(options?: AgentPromptSubmissionOptions): AgentRunOptions | undefined {
  const providerOptions: AgentPromptSubmissionOptions | undefined = providerRunOptions(options);
  if (!providerOptions) return undefined;
  const { uploadedImagesByMessageId: _byMsg, ...runOptions } = providerOptions;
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
interface HostMemoryOwners {
  isOwnerDevice(principalId: string): boolean;
  /** The Bot a chat was enrolled as, if it was. */
  enrolledBot(agentId: string): Promise<string | null>;
}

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
  delivery?: TimelineDelivery;
  fromHistory?: boolean;
}

interface StreamEventDispatch {
  agent: ActiveManagedAgent;
  event: AgentStreamEvent;
  options: HandleStreamEventOptions | undefined;
  isForegroundEvent: boolean;
  eventTurnId: string | undefined;
  terminalDisposition: ActiveTurnTerminalDisposition;
  flags: StreamEventFlags;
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
  /** True once the session has reported its modes, so an empty list means it has none. */
  availableModesLoaded?: boolean;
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
  /** Requests the tool policy answered, whose resolution no client has to hear about. */
  policyAnsweredPermissions: Set<string>;
  /** Claims the next turn across a replacement or ready queued follow-up without falsifying raw lifecycle. */
  pendingTurnClaim: "replacement" | "queued_follow_up" | null;
  persistence: AgentPersistenceHandle | null;
  lastUserMessageAt: Date | null;
  activeTurnId: string | null;
  activeTurnStartedAt: Date | null;
  lastUsage?: AgentUsage;
  /** Provider-owned session metrics, replaced whole on every provider update. */
  sessionMetrics?: AgentMetric[];
  lastError?: string;
  /** Display-only note about the last finished turn; never part of the provider's context. */
  recap?: AgentRecap;
  lastSettledTurnId?: string | null;
  /**
   * Set when a timeline write the run did not wait for failed, so the history is missing items.
   * Kept as `lastError` and an error lifecycle through the turn's end; the next run clears it.
   */
  historySaveError?: string;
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

interface HydrateTimelineOptions {
  force?: boolean;
  /** Older callers ask for a broadcast; imports publish through the replacement signal instead. */
  broadcast?: boolean | (() => boolean);
  broadcastTimeline?: boolean;
}

/** The prompt's inline image blocks, the shape a user row records. */
function submittedPromptImages(
  prompt: AgentPromptInput,
): Array<{ data: string; mimeType: string }> | undefined {
  if (typeof prompt === "string") return undefined;
  const images = prompt.flatMap((block) =>
    block.type === "image" ? [{ data: block.data, mimeType: block.mimeType }] : [],
  );
  return images.length > 0 ? images : undefined;
}

type ActiveManagedAgent =
  | ManagedAgentInitializing
  | ManagedAgentIdle
  | ManagedAgentRunning
  | ManagedAgentError;

type LiveManagedAgent = ActiveManagedAgent;
type AgentLabelPatch = Record<string, string | null>;
type AgentMetadata = Record<string, JsonValue>;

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

function streamEventRecordsActivity({
  event,
  lifecycle,
}: {
  event: AgentStreamEvent;
  lifecycle: ActiveManagedAgent["lifecycle"];
}): boolean {
  // A reopened runtime can announce its thread and replay its token count without a turn.
  return (
    event.type !== "thread_started" && (event.type !== "usage_updated" || lifecycle === "running")
  );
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

type SessionEventQueueItem =
  | ({ kind: "event" } & SessionEvent)
  | { kind: "barrier"; wait: Promise<unknown> };

const MAX_PROVIDER_SUBAGENT_TIMELINE_BATCH = 256;
const HISTORY_SAVE_ERROR_PREFIX = "Conversation history could not be saved";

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
  events: SessionEvent[];
}

const STARTING_OR_RUNNING: Set<AgentLifecycleStatus> = new Set(["initializing", "running"]);
const AgentIdSchema = z.guid();

// Not the protocol's isAgentBusy, which also counts what the agent waits on after its turn.
function isStartingOrRunning(status: AgentLifecycleStatus): boolean {
  return STARTING_OR_RUNNING.has(status);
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
  return { labels: withBothLabelNames(source?.labels ?? {}), metadata: source?.metadata ?? {} };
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

function toTimelineEntry(event: Extract<AgentStreamEvent, { type: "timeline" }>): TimelineEntry {
  return {
    item: event.item,
    provider: event.provider,
    ...(event.timestamp ? { timestamp: event.timestamp } : {}),
  };
}

/** The live event that publishes a row committed from provider history. */
function historyEvent(provider: AgentProvider, commit: TimelineCommit): AgentStreamEvent {
  return {
    type: "timeline",
    provider,
    item: commit.row.item,
    ...(commit.row.turnMetrics ? { turnMetrics: commit.row.turnMetrics } : {}),
  };
}

function projectImportedTimelineEntries(
  provider: AgentProvider,
  entries: readonly ImportedTimelineEntry[],
): TimelineEntry[] {
  const projected: TimelineEntry[] = [];
  // Finds the footer row a turn's stats belong on, by the same rule live turns use.
  const projection = new TimelineProjection();
  for (const entry of entries) {
    for (const item of projectAgentMessages(entry.item)) {
      const timelineEntry: TimelineEntry = {
        item,
        provider,
        ...(entry.timestamp ? { timestamp: entry.timestamp } : {}),
      };
      projected.push(timelineEntry);
      projection.append({
        seq: projected.length,
        timestamp: entry.timestamp ?? "",
        item,
      });
    }
    if (entry.turnMetrics) {
      const metrics = sanitizeAgentMetrics(entry.turnMetrics);
      if (metrics.length > 0) {
        const footer = projection.stampTurnMetrics(metrics);
        if (footer) {
          projected[footer.seqEnd - 1] = {
            ...projected[footer.seqEnd - 1],
            turnMetrics: metrics,
          };
        }
      }
    }
  }
  return projected;
}

function resolveImportedAgentTitle(
  config: AgentSessionConfig,
  entries: readonly Pick<TimelineEntry, "item">[],
): string | null {
  const initialPrompt = getFirstUserMessageTextFromEntries(entries);
  if (!initialPrompt) {
    return null;
  }
  const { explicitTitle, provisionalTitle } = resolveCreateAgentTitles({
    configTitle: config.title,
    initialPrompt,
  });
  return explicitTitle ?? provisionalTitle ?? null;
}

function getFirstUserMessageTextFromEntries(
  entries: readonly Pick<TimelineEntry, "item">[],
): string | null {
  for (const entry of entries) {
    const item = entry.item;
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
  const patch: AgentLabelPatch = {
    [PARENT_AGENT_ID_LABEL]: null,
    [PARENT_SERVER_ID_LABEL]: null,
  };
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

/** Host composition owns Bot membership, durable pause and prompt preparation. */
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

function toPersistenceHandle(
  stored: NonNullable<StoredAgentRecord["persistence"]>,
): AgentPersistenceHandle {
  return {
    provider: stored.provider,
    sessionId: stored.sessionId,
    ...(stored.nativeHandle !== undefined ? { nativeHandle: stored.nativeHandle } : {}),
    ...(stored.metadata ? { metadata: stored.metadata } : {}),
  };
}

function toResumeConfigFromStored(storedRecord: StoredAgentRecord): AgentSessionConfig {
  return {
    provider: storedRecord.provider,
    cwd: storedRecord.cwd,
    modeId: storedRecord.lastModeId ?? storedRecord.config?.modeId ?? undefined,
    model: storedRecord.config?.model ?? undefined,
    thinkingOptionId: storedRecord.config?.thinkingOptionId ?? undefined,
    providerOptions: storedRecord.config?.providerOptions ?? undefined,
    toolPolicy: storedRecord.config?.toolPolicy ?? undefined,
    systemPrompt: storedRecord.config?.systemPrompt ?? undefined,
    mcpServers: storedRecord.config?.mcpServers ?? undefined,
  };
}

function toResumeOptionsFromStored(storedRecord: StoredAgentRecord) {
  return {
    createdAt: new Date(storedRecord.createdAt),
    updatedAt: new Date(storedRecord.updatedAt),
    lastUserMessageAt: storedRecord.lastUserMessageAt
      ? new Date(storedRecord.lastUserMessageAt)
      : null,
    labels: storedRecord.labels,
    metadata: storedRecord.metadata,
    workspaceId: storedRecord.workspaceId,
    owner: storedRecord.owner,
    background: storedRecord.background,
    attention: extractAttention(storedRecord),
    lastSettledTurnId: storedRecord.lastSettledTurnId ?? null,
    approveProjectResources: !storedRecord.archivedAt,
  };
}

function buildSwitchTargetSessionConfig(
  input: SwitchAgentProviderInput,
  source: {
    cwd: string;
    baseConfig: Partial<AgentSessionConfig> | StoredAgentRecord["config"] | undefined;
    internal: boolean;
    persistedTitle: string | null;
  },
): AgentSessionConfig {
  return stripInternalAmbleMcpServer({
    provider: input.toProvider,
    cwd: source.cwd,
    ...(input.model ? { model: input.model } : {}),
    ...(input.modeId ? { modeId: input.modeId } : {}),
    ...(input.thinkingOptionId ? { thinkingOptionId: input.thinkingOptionId } : {}),
    ...(input.providerOptions ? { providerOptions: input.providerOptions } : {}),
    ...(source.baseConfig?.toolPolicy ? { toolPolicy: source.baseConfig.toolPolicy } : {}),
    ...(source.baseConfig?.systemPrompt ? { systemPrompt: source.baseConfig.systemPrompt } : {}),
    ...(source.baseConfig?.mcpServers ? { mcpServers: source.baseConfig.mcpServers } : {}),
    ...(source.internal ? { internal: true } : {}),
    ...(source.persistedTitle ? { title: source.persistedTitle } : {}),
  });
}

function buildInitialRegisterPersistOptions(
  title: string | null,
  previousSessions: AgentPersistenceHandle[] | undefined,
): { title: string | null; previousSessions?: AgentPersistenceHandle[] } {
  return previousSessions !== undefined ? { title, previousSessions } : { title };
}

function extractSwitchSourceFromLive(
  live: ActiveManagedAgent,
  storedRecord: StoredAgentRecord | null,
) {
  return {
    fromProvider: live.provider,
    fromPersistence: live.persistence ?? null,
    fromModel: live.runtimeInfo?.model ?? live.config.model ?? null,
    cwd: live.cwd,
    workspaceId: live.workspaceId,
    labels: live.labels,
    metadata: live.metadata,
    owner: live.owner,
    background: live.background,
    launchEnv: live.launchEnv,
    createdAt: live.createdAt,
    lastUserMessageAt: live.lastUserMessageAt,
    baseConfig: live.config as Partial<AgentSessionConfig>,
    internal: Boolean(live.internal || storedRecord?.internal),
    titleCandidate: live.config.title ?? storedRecord?.title ?? undefined,
    storedTitle: storedRecord?.title ?? null,
  };
}

function extractSwitchSourceFromStored(storedRecord: StoredAgentRecord) {
  return {
    fromProvider: storedRecord.provider,
    fromPersistence: storedRecord.persistence
      ? toPersistenceHandle(storedRecord.persistence)
      : null,
    fromModel: storedRecord.runtimeInfo?.model ?? storedRecord.config?.model ?? null,
    cwd: storedRecord.cwd,
    workspaceId: storedRecord.workspaceId,
    labels: storedRecord.labels ?? {},
    metadata: storedRecord.metadata ?? {},
    owner: storedRecord.owner,
    background: storedRecord.background ?? false,
    launchEnv: storedRecord.launchEnv,
    createdAt: new Date(storedRecord.createdAt),
    lastUserMessageAt: storedRecord.lastUserMessageAt
      ? new Date(storedRecord.lastUserMessageAt)
      : null,
    baseConfig: storedRecord.config ?? undefined,
    internal: Boolean(storedRecord.internal),
    titleCandidate: storedRecord.title ?? undefined,
    storedTitle: storedRecord.title ?? null,
  };
}

const PROVIDER_AVAILABILITY_TTL_MS = 60_000;
const PROVIDER_AVAILABILITY_ERROR_TTL_MS = 10_000;

/** COMPAT(retiredGenerativeUi): an agent made before 0.2.10 still carries its card instructions. */
function withoutGenerativeUiInstructions(config: AgentSessionConfig): AgentSessionConfig {
  if (!config.systemPrompt) return config;
  const systemPrompt = stripGenerativeUiInstructions(config.systemPrompt);
  if (systemPrompt === config.systemPrompt) return config;
  const { systemPrompt: _retired, ...rest } = config;
  return systemPrompt ? { ...rest, systemPrompt } : rest;
}

export class AgentManager {
  /** Host-only support for trusted per-request admission inside the foreground queue. */
  readonly supportsExpectedRunCancellationAdmission = true;
  private readonly pluginLifecycle: PluginLifecycle | undefined;
  private readonly retiredInternalAgents = new Map<
    string,
    RetiredInternalAgent & { expiresAt: number }
  >();
  private readonly sessionStoreProviders = new Map<AgentProvider, readonly AgentProvider[]>();
  private readonly clients = new Map<AgentProvider, AgentClient>();
  /** Host-owned cleanup of provider processes whose startup did not finish registering. */
  private readonly startupCleanup = new StartupCleanupOwner((operation) =>
    this.trackBackgroundTask(operation),
  );
  private readonly providerAvailabilityCache = new Map<
    AgentProvider,
    { result: ProviderAvailability; expiresAtMs: number }
  >();
  private readonly providerAvailabilityInFlight = new Map<
    AgentProvider,
    { generation: number; promise: Promise<ProviderAvailability> }
  >();
  private readonly providerAvailabilityGeneration = new Map<AgentProvider, number>();
  private readonly draftCommandsInFlight = new Map<string, Promise<AgentSlashCommand[]>>();
  private readonly draftControlsInFlight = new Map<string, Promise<AgentDraftControls>>();
  private readonly providerEnabled = new Map<AgentProvider, boolean>();
  private readonly warmedProviders = new Set<AgentProvider>();
  private readonly providerDefinitions = new Map<AgentProvider, ProviderEnabledFlag>();
  private readonly agents = new Map<string, LiveManagedAgent>();
  private readonly localWorkflowOrigins = new WeakMap<LiveManagedAgent, string>();
  private readonly timeline: AgentTimeline;
  private readonly providerSubagents: ProviderSubagentStore;
  /**
   * Provider children each parent's current runtime reported running. A stored descriptor's status
   * is only the last report, possibly from provider history or an earlier runtime, so workspace
   * activity and idle cleanup read this instead.
   */
  private readonly pendingProviderStarts = new Set<Promise<unknown>>();
  private readonly runningProviderSubagents = new Map<string, Set<string>>();
  private readonly backgroundWork = new AgentBackgroundWorkStore();
  private awaitedAgents?: AwaitedAgents;
  private readonly agentsAwaitingInitialSnapshotPersist = new Set<string>();
  private readonly sessionEventTails = new Map<string, Promise<void>>();
  private readonly sessionEventQueues = new Map<string, SessionEventQueueItem[]>();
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
    exempt: ambleGatesOff,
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
  private spendRefusal: AgentManagerOptions["spendRefusal"];
  private botTurnAdmission: BotsTurnAdmission | null = null;
  private standingIntents: Pick<StandingIntentHost, "beginAppTurn"> | null = null;
  private botCorrections: BotCorrectionsTurnHost | null = null;
  private agentMessageAuthority?: AgentMessageAuthority;
  private readonly subscribers = new Set<SubscriptionRecord>();
  private readonly stopListeners = new Set<(agentId: string) => void>();
  private queuedFollowUpHook: {
    hasReadyFollowUp: (agentId: string) => boolean;
    onForegroundTurnFinalized: (agentId: string) => void;
  } | null = null;
  private readonly usageListeners = new Set<UsageObservedListener>();
  private readonly idFactory: () => string;
  private readonly registry?: AgentStorage;
  private readonly managedGoals: ManagedGoalController;
  private readonly authorizeManagedGoal: AgentManagerOptions["authorizeManagedGoal"];
  private readonly sentAttachmentArchive?: SentAttachmentArchive;
  private readonly readUploadedImage?: AgentManagerOptions["readUploadedImage"];
  private attachmentRetentionAgentCursor = 0;
  private agentStateDeletedListener?: (agentId: string) => Promise<void>;
  private readonly timelineGuarantees = new TimelineGuarantees();
  /** The turn in progress, bounded; the ended-turn hook payload reads it without a store. */
  private readonly currentTurnRows = new Map<string, AgentTimelineRow[]>();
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
  private readonly activeProviderSwitches = new Map<
    string,
    Set<{ handedOff: boolean; waitPromise: Promise<void>; resolveWait: () => void }>
  >();
  private readonly providerSwitchReservations = new Map<
    string,
    { token: string; promise: Promise<void>; resolve: () => void; onRelease?: () => void }
  >();
  private readonly lifecycleMutationTails = new Map<string, LifecycleMutationTail>();
  private readonly pendingCancellations = new Map<string, Promise<unknown>>();
  private readonly activeStopCancellations = new Map<string, ActiveStopCancellation>();
  private readonly timedOutStopRuns = new WeakSet<object>();
  private readonly pendingSubmittedPrompts = new Map<
    string,
    { displayText: string; providerPromptText: string }
  >();
  private readonly agentStreamCoalescer: AgentStreamCoalescer;
  private mcpBaseUrl: string | null;
  private voiceMcpBaseUrl: string | null = null;
  private mcpSocketPath: string | null;
  private readonly mcpTokenRegistry: AgentMcpTokenRegistry;
  private readonly agentProcesses: AgentProcessStore | undefined;
  /** Positions waiting for buffered stream output to be recorded; see `saveHandledOutput`. */
  private readonly unsavedPositions = new Map<string, () => void>();
  private readonly launchingAgents = new Set<string>();
  private readonly pluginSessions: PluginSessionsRuntime | undefined;
  private paseoToolsEnabled = true;
  private hostMcpServers: McpServerRegistry = {};
  private botNativeMcp: BotsNativeMcpAuthority | null = null;
  private workspaceShare: WorkspaceShareAuthority | null = null;
  private hostMemory: HostMemory | null = null;
  private memoryOwners: HostMemoryOwners | null = null;
  private readonly plannedBotChats = new Map<string, string>();
  private readonly openingMemoryFacts = new Map<string, MemoryChatFacts>();
  private readonly memoryLoaded = new Set<string>();
  private ownerBotPrompt?: () => Promise<string>;
  private readonly memoryReloads = new Set<string>();
  private readonly labelWriteListeners = new Set<
    (agentId: string, labels: Record<string, string>) => void
  >();
  private readonly lifecycleListeners = new Set<AgentLifecycleListener>();
  private botSlackToolProfileAuthority: (agentId: string) => Promise<boolean> = async () => false;
  private paseoToolCatalogFactory: AmbleToolCatalogFactory | null = null;
  private hasActiveVoiceTools: (agentId: string) => boolean = () => false;
  private readonly paseoToolPolicies = new Map<string, ProviderPaseoToolsPolicy | undefined>();
  private readonly resolvePaseoToolPolicy: (
    provider: AgentProvider,
  ) => ProviderPaseoToolsPolicy | undefined;
  private appendSystemPrompt: string;
  private readonly autoCompactAtPercent: () => number;
  private defaultSystemPromptEnabled: boolean;
  private readonly browserToolsOffered: () => boolean;
  private onAgentAttention?: AgentAttentionCallback;
  private onAgentArchived?: AgentArchivedCallback;
  private onAgentRemoved?: AgentRemovedCallback;
  private onAgentDetached?: AgentDetachedCallback;
  private archivedQueueBoundary?: ArchivedQueueBoundary;
  private onWorkspaceStateMayHaveChanged?: (params: { cwd: string }) => void;
  private readonly onAgentClosedOrArchived?: AgentManagerOptions["onAgentClosedOrArchived"];
  private logger: Logger;
  private readonly rescueTimeouts: Required<AgentManagerRescueTimeouts>;
  private readonly beforeSteerUnavailableFallback?: AgentManagerOptions["beforeSteerUnavailableFallback"];
  private readonly resolveWorkspaceProjectResourceApproval:
    | AgentManagerOptions["resolveWorkspaceProjectResourceApproval"]
    | undefined;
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

  private readonly agentOwnerCheck: AgentManagerOptions["agentOwnerCheck"];
  private readonly agentProtections: AgentManagerOptions["agentProtections"];
  private readonly connectedAccountsCheck: AgentManagerOptions["connectedAccountsCheck"];
  private readonly connectionsPlanCheck: AgentManagerOptions["connectionsPlanCheck"];

  connectionsIncluded(): boolean {
    return this.connectionsPlanCheck?.() ?? true;
  }

  /** No stored owner (this computer's own chats), or a device that has been given them. */
  mayUseConnectedAccounts(owner: AgentOwner | undefined): boolean {
    return !owner || (this.connectedAccountsCheck?.(owner) ?? true);
  }

  /** The same, for a running agent asking through a tool. An unknown caller is refused. */
  agentMayUseConnectedAccounts(agentId: string): boolean {
    const agent = this.agents.get(agentId);
    return !!agent && this.mayUseConnectedAccounts(agent.owner);
  }

  /**
   * Refuses a message, schedule run or approval from a device without the connected accounts when
   * it is aimed at a chat that has them, loaded or not. `senders` are everyone it speaks for.
   */
  async assertMaySpeakInto(
    senders: readonly (AgentOwner | undefined)[],
    agentId: string,
  ): Promise<void> {
    if (senders.every((owner) => this.mayUseConnectedAccounts(owner))) return;
    const chat = this.agents.get(agentId) ?? (await this.registry?.get(agentId));
    if (chat) this.assertReachable(senders, chat.owner);
  }

  /** The same at a synchronous turn admission, where the chat is already loaded. */
  assertMaySpeakIntoLoaded(senders: readonly (AgentOwner | undefined)[], agentId: string): void {
    const chat = this.agents.get(agentId);
    if (chat) this.assertReachable(senders, chat.owner);
  }

  private assertReachable(
    senders: readonly (AgentOwner | undefined)[],
    chat: AgentOwner | undefined,
  ): void {
    if (!mayReachChat((owner) => this.mayUseConnectedAccounts(owner), senders, chat))
      throw new Error(CONNECTED_ACCOUNTS_CHAT_DENIED);
  }

  /** No stored owner (this computer's own chats), or one verified as an Owner now. */
  isOwnerHeld(owner: AgentOwner | undefined): boolean {
    return !owner || this.agentOwnerCheck?.(owner) === true;
  }

  constructor(options: AgentManagerOptions) {
    this.agentOwnerCheck = options.agentOwnerCheck;
    this.agentProtections = options.agentProtections;
    this.connectedAccountsCheck = options.connectedAccountsCheck;
    this.connectionsPlanCheck = options.connectionsPlanCheck;
    this.imageValidator = options.imageValidator ?? new HostImageValidator();
    this.imageInputStaging = options.imageInputStaging ?? new InputImageStaging();
    this.pluginLifecycle = options.pluginLifecycle;
    this.pluginSessions = options.pluginSessions;
    this.timeline = options.timeline ?? new AgentTimeline();
    this.providerSubagents = new ProviderSubagentStore(this.timeline);
    this.idFactory = options.idFactory ?? (() => randomUUID());
    this.registry = options?.registry;
    this.sentAttachmentArchive = options?.sentAttachmentArchive;
    this.readUploadedImage = options?.readUploadedImage;
    this.onTimelineSnapshot = options?.onTimelineSnapshot;
    this.onTimelineInvalidated = options?.onTimelineInvalidated;
    this.configureHostIntegrations(options);
    this.onAgentAttention = options?.onAgentAttention;
    this.onWorkspaceStateMayHaveChanged = options?.onWorkspaceStateMayHaveChanged;
    this.onAgentClosedOrArchived = options?.onAgentClosedOrArchived;
    this.mcpBaseUrl = options?.mcpBaseUrl ?? null;
    this.mcpSocketPath = options?.mcpSocketPath ?? null;
    this.mcpTokenRegistry = options?.mcpTokenRegistry ?? new AgentMcpTokenRegistry();
    this.agentProcesses = options.agentProcesses;
    this.configurePaseoTools(options);
    this.resolvePaseoToolPolicy = options.resolvePaseoToolPolicy ?? (() => undefined);
    this.resolveWorkspaceProjectResourceApproval = options.resolveWorkspaceProjectResourceApproval;
    this.appendSystemPrompt = options.appendSystemPrompt ?? "";
    this.autoCompactAtPercent = options.autoCompactAtPercent ?? (() => 0);
    this.defaultSystemPromptEnabled = options.defaultSystemPromptEnabled === true;
    this.browserToolsOffered = options.browserToolsOffered ?? (() => false);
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
        this.trackTimelineWrite(
          agentId,
          this.recordAndDispatchTimelineItem(agentId, item, provider, turnId, {
            notifyWaiters: true,
          }),
        );
      },
      onFlushed: (agentId) => this.saveFlushedPosition(agentId),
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
    this.spendRefusal = options.spendRefusal;
    this.credentialPoolBridge = options.credentialPoolBridge;
  }

  private configurePaseoTools(options: AgentManagerOptions): void {
    this.paseoToolsEnabled = options.paseoToolsEnabled ?? true;
    this.paseoToolCatalogFactory = options.paseoToolCatalogFactory ?? null;
    this.hasActiveVoiceTools = options.hasActiveVoiceTools ?? (() => false);
  }

  registerClient(provider: AgentProvider, client: AgentClient): void {
    this.clients.set(provider, client);
    this.warmedProviders.delete(provider);
    this.warmEnabledProviders();
    this.invalidateProviderAvailability(provider);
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

  invalidateProviderAvailability(provider?: AgentProvider): void {
    if (provider !== undefined) {
      this.providerAvailabilityGeneration.set(
        provider,
        (this.providerAvailabilityGeneration.get(provider) ?? 0) + 1,
      );
      this.providerAvailabilityCache.delete(provider);
      this.providerAvailabilityInFlight.delete(provider);
      return;
    }

    const keys = new Set<AgentProvider>([
      ...this.clients.keys(),
      ...this.providerAvailabilityCache.keys(),
      ...this.providerAvailabilityInFlight.keys(),
      ...this.providerAvailabilityGeneration.keys(),
    ]);
    for (const key of keys) {
      this.providerAvailabilityGeneration.set(
        key,
        (this.providerAvailabilityGeneration.get(key) ?? 0) + 1,
      );
    }
    this.providerAvailabilityCache.clear();
    this.providerAvailabilityInFlight.clear();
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
    this.sessionStoreProviders.clear();
    for (const [provider, client] of Object.entries(input.clients)) {
      if (client) this.clients.set(provider, client);
    }
    // Disabling a profile removes its client, but its unarchived agents still own threads.
    const stores = new Map<string, AgentProvider[]>();
    for (const provider of this.getConfiguredProviderIds()) {
      const key =
        this.clients.get(provider)?.nativeSessionStoreKey?.() ??
        this.providerDefinitions.get(provider)?.nativeSessionStoreKey?.();
      if (!key) continue;
      const group = stores.get(key) ?? [];
      group.push(provider);
      stores.set(key, group);
    }
    for (const group of stores.values()) {
      // The first id represents this store for import filtering and serialization.
      group.sort();
      for (const provider of group) this.sessionStoreProviders.set(provider, group);
    }
    this.warmedProviders.clear();
    this.warmEnabledProviders();
    this.invalidateProviderAvailability();

    for (const provider of input.retiredProviders ?? []) {
      for (const agent of this.agents.values()) {
        if (agent.provider !== provider) continue;
        // Amble: the chat survives a retired provider, so its terminals do too.
        void this.closeAgent(agent.id, { keepTerminals: true }).catch((error) => {
          this.logger.warn(
            { err: error, agentId: agent.id, provider },
            "Failed to close agent after provider retirement",
          );
        });
      }
    }
  }

  getSessionStoreProviders(provider: AgentProvider): readonly AgentProvider[] {
    return this.sessionStoreProviders.get(provider) ?? [provider];
  }

  getRegisteredProviderIds(): AgentProvider[] {
    return Array.from(this.clients.keys());
  }

  setAgentAttentionCallback(callback: AgentAttentionCallback): void {
    this.onAgentAttention = callback;
  }

  setHostMemory(memory: HostMemory, owners: HostMemoryOwners): void {
    this.hostMemory = memory;
    this.memoryOwners = owners;
    this.subscribe(
      (event) => {
        if (event.type !== "agent_stream" || !this.memoryReloads.has(event.agentId)) return;
        if (!["turn_completed", "turn_failed", "turn_canceled"].includes(event.event.type)) return;
        // After the turn has finished settling.
        setImmediate(() => {
          this.retireMemory(event.agentId).catch((error) =>
            this.logger.warn({ err: error, agentId: event.agentId }, "Memory was not withdrawn"),
          );
        });
      },
      { replayState: false },
    );
  }

  setArchivedQueueBoundary(boundary: ArchivedQueueBoundary): void {
    this.archivedQueueBoundary = boundary;
  }

  /** Removes archived queue IDs whose durable queue rows were confirmed purged at startup. */
  async removeArchivedQueueIds(agentId: string, ids: readonly string[]): Promise<void> {
    if (!this.registry || !ids.length) return;
    try {
      await this.runLifecycleMutation(agentId, () =>
        this.registry!.setArchivedQueueIds(agentId, ids, { mode: "remove" }),
      );
    } catch (error) {
      this.logger.warn({ err: error, agentId }, "Could not remove purged archived queue ids");
    }
  }

  /** What the owner shares with all of their Bots, read each time a Bot chat's session opens. */
  setOwnerBotPrompt(prompt: () => Promise<string>): void {
    this.ownerBotPrompt = prompt;
  }

  /** A Bot chat that is about to be created, before it carries anything that says so. */
  noteBotChat(agentId: string, botId: string): void {
    this.plannedBotChats.set(agentId, botId);
  }

  private async botOfChat(agentId: string, facts: MemoryChatFacts): Promise<string | null> {
    return (
      readBotAgentDescriptor(facts.labels)?.dotId ??
      this.plannedBotChats.get(agentId) ??
      (await this.memoryOwners?.enrolledBot(agentId)) ??
      null
    );
  }

  private memoryPorts(memory: HostMemory, owners: HostMemoryOwners): MemoryAccessPorts {
    return {
      memory,
      facts: async (id) =>
        this.agents.get(id) ??
        this.openingMemoryFacts.get(id) ??
        (await this.registry?.get(id)) ??
        null,
      isShared: (id) => this.workspaceShare?.isShared(id) === true || this.isGuestTurn(id),
      botOf: (id, chat) => this.botOfChat(id, chat),
      isBotHelper: (id) => this.isHostMetadataProtectedAgent(id),
      isOwnerDevice: (principalId) => owners.isOwnerDevice(principalId),
    };
  }

  private async sharedBotPrompt(agentId: string, opening: MemoryChatFacts): Promise<string> {
    const memory = this.hostMemory;
    const owners = this.memoryOwners;
    if (!this.ownerBotPrompt || !memory || !owners) return "";
    try {
      const ports = this.memoryPorts(memory, owners);
      if (!(await isOwnersBotChat(ports, agentId, opening))) return "";
      return await this.ownerBotPrompt();
    } catch (error) {
      this.logger.warn({ err: error, agentId }, "Shared Bot facts could not be loaded");
      return "";
    }
  }

  /** Which memory a chat reads and writes; the rule is in `host-memory/access.ts`. */
  async memoryForAgent(agentId: string, facts?: MemoryChatFacts): Promise<HostMemory | null> {
    const memory = this.hostMemory;
    const owners = this.memoryOwners;
    if (!memory || !owners) return null;
    return resolveChatMemory(this.memoryPorts(memory, owners), agentId, facts);
  }

  /**
   * Somebody else can now write into this chat. It loses memory for good, and a running session
   * that already holds a copy is reopened without it, at once or when its turn ends.
   */
  async retireMemory(agentId: string): Promise<void> {
    if (!this.hostMemory) return;
    await this.hostMemory.markShared(agentId);
    if (!this.memoryLoaded.has(agentId) || !this.agents.has(agentId)) return;
    if (this.hasInFlightRun(agentId)) {
      this.memoryReloads.add(agentId);
      return;
    }
    this.memoryLoaded.delete(agentId);
    this.memoryReloads.delete(agentId);
    await this.reloadAgentSession(agentId);
  }

  async listPastChats(): Promise<PastChat[]> {
    return (await this.registry?.listAll()) ?? [];
  }

  /** What was said in a stored chat, without loading it. */
  async readPastChat(agentId: string): Promise<PastChatMessage[]> {
    if (!(await this.timeline.describe({ agentId }))) return [];
    const { rows } = await this.timeline.fetch({ agentId }, { direction: "tail", limit: 2000 });
    return rows.flatMap((row) =>
      row.item.type === "user_message" || row.item.type === "assistant_message"
        ? [
            {
              seq: row.seq,
              role: row.item.type === "user_message" ? ("user" as const) : ("assistant" as const),
              text: row.item.text,
              timestamp: row.timestamp,
            },
          ]
        : [],
    );
  }

  private async hostMemoryPrompt(
    agentId: string,
    opening: MemoryChatFacts & { title?: string | null },
  ): Promise<string> {
    try {
      const memory = await this.memoryForAgent(agentId, opening);
      if (!memory) return "";
      if (memory === this.hostMemory) {
        // Leave ordinary sessions unmarked when both stores are off so nothing is injected or reloaded.
        const prompt = renderMemoryPrompt(await memory.state());
        if (prompt) this.memoryLoaded.add(agentId);
        return prompt;
      }
      this.memoryLoaded.add(agentId);
      const name = readBotAgentDescriptor(opening.labels)?.name ?? opening.title;
      if (name) await memory.rememberName(name);
      return renderMemoryPrompt(await memory.state(), "yours alone as this Bot");
    } catch (error) {
      this.logger.warn({ err: error, agentId }, "Memory could not be loaded for this session");
      return "";
    }
  }

  setAgentArchivedCallback(callback: AgentArchivedCallback): void {
    this.onAgentArchived = callback;
  }

  setAgentRemovedCallback(callback: AgentRemovedCallback): void {
    this.onAgentRemoved = callback;
  }

  setAgentDetachedCallback(callback: AgentDetachedCallback): void {
    this.onAgentDetached = callback;
  }

  /** The loopback endpoint a running voice session keeps while agent tool injection is off. */
  setVoiceMcpBaseUrl(url: string | null): void {
    this.voiceMcpBaseUrl = url;
  }

  private mcpBaseUrlFor(voiceActive: boolean): string | null {
    return this.mcpBaseUrl ?? (voiceActive ? this.voiceMcpBaseUrl : null);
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
        agent.pendingTurnClaim ||
        this.runs.getPendingRun(agent.id)
      )
        active++;
    }
    return active;
  }

  /**
   * Agents whose work a host restart would cut off: a turn starting or running, a permission
   * question waiting for an answer, or background work this host still waits on.
   */
  countAgentsWithWorkInFlight(): number {
    let busy = this.agentRegistrationTasks.size;
    for (const agent of this.agents.values()) {
      if (this.survivesUpdateRestart(agent)) continue;
      if (
        agent.lifecycle === "initializing" ||
        agent.pendingTurnClaim ||
        this.hasInFlightRun(agent.id) ||
        agent.pendingPermissions.size > 0 ||
        this.getAgentLocalWaitingOn(agent.id) > 0
      )
        busy++;
    }
    return busy;
  }

  private survivesUpdateRestart(agent: ManagedAgent): boolean {
    return survivesUpdateRestart(
      {
        turnRunning: agent.lifecycle === "running" && !agent.pendingTurnClaim,
        internal: agent.internal === true,
        hasStoredSession: Boolean(agent.persistence?.sessionId),
        requiresLiveSession: agent.restartRecovery?.requiresLiveSession === true,
        stopped: agent.restartRecovery?.stopped === true,
        hasHostPrompt: this.sitePrompts.has(agent.id),
        waitingOn: this.getAgentLocalWaitingOn(agent.id),
      },
      {
        supervisor: supervisorKeepsAgents(),
        process: () => this.agentProcesses?.canRelease(agent.id) === true,
      },
    );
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
    options: AgentPromptSubmissionOptions | undefined,
    operation: (options: AgentRunOptions | undefined) => Promise<{ result: T; turnId?: string }>,
  ): Promise<T> {
    if (!hasPromptImages(prompt)) return (await operation(toProviderRunOptions(options))).result;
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
        ...toProviderRunOptions(options),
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
    const source = this.agents.get(sourceAgentId);
    if (source && !this.mayUseConnectedAccounts(source.owner))
      return this.assertMaySpeakInto([source.owner], targetAgentId).then(() =>
        this.agentMessageAuthority?.(sourceAgentId, targetAgentId, actor),
      );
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
    if (!this.workspaceShare?.isShared(agentId)) return;
    this.retireMemory(agentId).catch((error) =>
      this.logger.warn({ err: error, agentId }, "Memory was not withdrawn from a shared chat"),
    );
    const agent = this.agents.get(agentId);
    if (!agent || agent.pendingPermissions.size === 0) return;
    for (const request of agent.pendingPermissions.values()) {
      request.metadata = { ...request.metadata, workspaceShare: true };
      annotateApprovalFacts(request, { home: resolveAmbleHome() });
    }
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

  /**
   * The single owner of chat close, archive, unarchive and delete events. Every path that
   * closes a chat tab, archives, restores or deletes a chat (live or stored, local or from
   * another device) reports here exactly once.
   */
  subscribeAgentLifecycle(listener: AgentLifecycleListener): () => void {
    this.lifecycleListeners.add(listener);
    return () => this.lifecycleListeners.delete(listener);
  }

  private async emitAgentLifecycle(event: AgentLifecycleEvent): Promise<void> {
    for (const listener of Array.from(this.lifecycleListeners)) {
      try {
        await listener(event);
      } catch (error) {
        this.logger.warn(
          { err: error, agentId: event.agentId, event: event.type },
          "Agent lifecycle listener failed",
        );
      }
    }
  }

  /** Host composition supplies durable reservation authority before native creation. */
  setBotNativeMcpAuthority(isManaged: (agentId: string) => Promise<boolean>): void {
    this.botNativeMcp = new BotsNativeMcpAuthority(isManaged, (id) =>
      this.botSlackToolProfileAuthority(id),
    );
  }

  setBotSlackToolProfileAuthority(isManaged: (agentId: string) => Promise<boolean>): void {
    this.botSlackToolProfileAuthority = isManaged;
  }

  async isBotSlackToolProfileVerified(agentId: string): Promise<boolean> {
    const authority = this.botNativeMcp;
    const session = this.agents.get(agentId)?.session;
    return (
      !!authority &&
      (await authority.isSlackVerified(agentId, session)) &&
      this.botNativeMcp === authority &&
      this.agents.get(agentId)?.session === session
    );
  }

  /** No old/replaced session can borrow proof; current authority/config are checked each time. */
  async isBotNativeMcpSuppressed(agentId: string): Promise<boolean> {
    const authority = this.botNativeMcp;
    const session = this.agents.get(agentId)?.session;
    if (!authority || !session) return false;
    // Amble permissions off: a Bot uses its connections without being cut off from other servers.
    if ((await ambleGatesOff(agentId)) && (await authority.isBot(agentId))) return true;
    const suppressed = await authority.isSuppressed(agentId, session);
    return (
      suppressed && this.botNativeMcp === authority && this.agents.get(agentId)?.session === session
    );
  }

  /** Prospective adapter policy only. This never substitutes for live session attestation. */
  isBotNativeMcpProviderQualified(provider: AgentProvider): boolean {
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

  isPaseoToolsEnabled(): boolean {
    return this.paseoToolsEnabled;
  }

  setPaseoToolCatalogFactory(factory: AmbleToolCatalogFactory | null): void {
    this.paseoToolCatalogFactory = factory;
  }

  /**
   * Reopens an idle agent whose plugin attachment changed in a way the running provider session cannot pick up:
   * env, instructions, MCP servers, or tool definitions. A plugin change that leaves the agent's launch as it was
   * keeps the session, with its background work and subagents. A changed launch waits until that work ends.
   */
  async reloadStalePluginSession(agentId: string): Promise<void> {
    if (!(await this.needsPluginSessionReload(agentId))) return;
    await this.trackAgentRegistrationOperation(
      this.runLifecycleMutation(agentId, async () => {
        if (!(await this.needsPluginSessionReload(agentId))) return;
        const session = this.getAgent(agentId)?.session;
        if (!session || !(await this.canStopPluginSession(agentId, session))) return;
        if (this.getAgent(agentId)?.session !== session || !this.isPluginSessionIdle(agentId)) {
          return;
        }
        await this.reloadSession(agentId);
      }),
    );
  }

  private async canStopPluginSession(agentId: string, session: AgentSession): Promise<boolean> {
    if (!session.canStopRuntime) return true;
    try {
      return await withTimeout(
        session.canStopRuntime(),
        10_000,
        `Runtime safety probe timed out for ${agentId}`,
      );
    } catch (error) {
      this.logger.debug(
        { agentId, err: error },
        "Could not confirm runtime safety for plugin reopen",
      );
      return false;
    }
  }

  private async needsPluginSessionReload(agentId: string): Promise<boolean> {
    const agent = this.getAgent(agentId);
    if (!agent || agent.lifecycle === "closed" || this.hasInFlightRun(agentId)) return false;
    return (await this.refreshPluginTools(agentId)).stale && this.isPluginSessionIdle(agentId);
  }

  private isPluginSessionIdle(agentId: string): boolean {
    const agent = this.getAgent(agentId);
    if (!agent || agent.lifecycle === "closed" || this.hasInFlightRun(agentId)) return false;
    const backgroundWorkItemCount = this.backgroundWork
      .list(agentId)
      .filter((item) => !isDaemonBackgroundWorkItem(item)).length;
    const runningSubagentCount = this.runningProviderSubagents.get(agentId)?.size ?? 0;
    if (backgroundWorkItemCount === 0 && runningSubagentCount === 0) return true;
    // Reopening closes the provider process, and its shells, monitors and subagents with it. The session stays stale,
    // so the first idle prompt after that work ends reopens it. Daemon-owned items (heartbeats) outlive the session.
    this.logger.info(
      { agentId, backgroundWorkItemCount, runningSubagentCount },
      "Deferring stale plugin session reopen while background work is active",
    );
    return false;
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
      !isAmbleToolPolicyEnabled(this.resolvePaseoToolPolicy(provider)) ||
      MANAGER_TOOL_NAMES.some((name) =>
        this.resolvePaseoToolPolicy(provider)?.disabledTools?.includes(name),
      ) ||
      (!(capabilities.supportsNativePaseoTools && this.paseoToolCatalogFactory) &&
        !(capabilities.supportsMcpServers && (this.mcpBaseUrl || this.mcpSocketPath)))
    )
      return "Enable Amble tools for this provider in Agent software on this computer, then retry Manager.";
    return undefined;
  }

  private syncAgentMcpTokenAfterLaunch(agentId: string, launchConfig: AgentSessionConfig): void {
    if (!hasInternalAmbleMcpServer(launchConfig)) {
      this.mcpTokenRegistry.revoke(agentId);
    }
  }

  /**
   * Returns the active per-agent MCP capability token if one is issued for the
   * agent, without minting a new token.
   */
  getAgentMcpToken(agentId: string): string | null {
    return this.mcpTokenRegistry.get(agentId);
  }

  /**
   * Returns whether `agentId` is currently launching or running as a live,
   * non-closed agent eligible to use a per-agent MCP capability token.
   */
  isAgentMcpCallerActive(agentId: string): boolean {
    return this.launchingAgents.has(agentId) || this.agents.has(agentId);
  }

  setDefaultSystemPromptEnabled(enabled: boolean): void {
    this.defaultSystemPromptEnabled = enabled;
  }

  setAppendSystemPrompt(prompt: string | null | undefined): void {
    this.appendSystemPrompt = prompt ?? "";
  }

  setRecap(agentId: string, recap: AgentRecap | undefined): void {
    const agent = this.agents.get(agentId);
    if (!agent || (!agent.recap && !recap)) return;
    agent.recap = recap;
    this.emitState(agent, { persist: false });
  }

  public getMetricsSnapshot(): AgentMetricsSnapshot {
    const byLifecycle: Record<string, number> = {};
    let withActiveForegroundTurn = 0;
    let totalItems = 0;
    let maxItemsPerAgent = 0;

    for (const agent of this.agents.values()) {
      byLifecycle[agent.lifecycle] = (byLifecycle[agent.lifecycle] ?? 0) + 1;

      if (agent.activeForegroundTurnId !== null) {
        withActiveForegroundTurn++;
      }

      const len = this.timeline.residentSize({ agentId: agent.id });
      if (len === null) {
        continue;
      }

      totalItems += len;
      if (len > maxItemsPerAgent) {
        maxItemsPerAgent = len;
      }
    }

    return {
      total: this.agents.size,
      subscriptionCount: this.subscribers.size,
      byLifecycle,
      withActiveForegroundTurn,
      timelineStats: {
        ...this.timelineGuarantees.metrics((id) => this.agents.has(id)),
        totalItems,
        maxItemsPerAgent,
        evictions: this.timelineEvictions,
        evictionSkips: { ...this.timelineEvictionSkips },
      },
    };
  }

  private touchUpdatedAt(agent: ManagedAgent): Date {
    agent.updatedAt = nextAgentUpdatedAt(agent.updatedAt.getTime());
    return agent.updatedAt;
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
   * True while any agent on this computer has a permission or host card waiting for the person.
   * `ignore` skips a kind the caller already tracks exactly.
   */
  hasPendingOwnerPrompts(ignore?: (request: AgentPermissionRequest) => boolean): boolean {
    const waiting = (request: AgentPermissionRequest) => !ignore?.(request);
    for (const agent of this.agents.values()) {
      for (const request of agent.pendingPermissions.values()) if (waiting(request)) return true;
    }
    for (const prompts of this.sitePrompts.values()) {
      for (const request of prompts.values()) if (waiting(request)) return true;
    }
    return false;
  }

  /**
   * The agent's session can take a prompt into a running turn. A session declares it by offering
   * steerActiveTurn. A provider can still refuse one steer; the prompt then replaces the turn.
   */
  canSteer(agentId: string): boolean {
    return Boolean(this.agents.get(agentId)?.session?.steerActiveTurn);
  }

  private reserveProviderSwitch(
    agentId: string,
    onRelease?: () => void,
  ): { token: string; release: () => void } {
    let resolveReservation!: () => void;
    const promise = new Promise<void>((res) => {
      resolveReservation = res;
    });
    const token = randomUUID();
    const reservation = { token, promise, resolve: resolveReservation, onRelease };
    this.providerSwitchReservations.set(agentId, reservation);
    return {
      token,
      release: () => this.releaseProviderSwitchReservation(agentId, token),
    };
  }

  private releaseProviderSwitchReservation(agentId: string, token: string): void {
    const current = this.providerSwitchReservations.get(agentId);
    if (!current || current.token !== token) return;
    this.providerSwitchReservations.delete(agentId);
    current.onRelease?.();
    current.resolve();
  }

  private hasActiveProviderSwitch(agentId: string): boolean {
    return (this.activeProviderSwitches.get(agentId)?.size ?? 0) > 0;
  }

  private findPendingProviderSwitchWait(agentId: string): Promise<void> | null {
    const entries = this.activeProviderSwitches.get(agentId);
    if (!entries) return null;
    for (const entry of entries) {
      if (!entry.handedOff) return entry.waitPromise;
    }
    return null;
  }

  private hasOtherProviderSwitchReservation(agentId: string, ignoreToken?: string): boolean {
    const current = this.providerSwitchReservations.get(agentId);
    return current !== undefined && current.token !== ignoreToken;
  }

  hasPendingTurnWork(agentId: string): boolean {
    const agent = this.agents.get(agentId);
    if (!agent || agent.lifecycle !== "running") {
      return false;
    }
    return !this.runs.isNotificationOnlyRun(agentId);
  }

  wasTurnNotificationOnly(agentId: string, turnId: string): boolean {
    return this.runs.wasTurnNotificationOnly(agentId, turnId);
  }

  isRunTriggeredOnlyByNotificationFrom(
    agentId: string,
    excludedSourceIds: ReadonlySet<string>,
  ): boolean {
    return this.runs.isRunTriggeredOnlyByNotificationFrom(agentId, excludedSourceIds);
  }

  wasTurnTriggeredOnlyByNotificationFrom(
    agentId: string,
    turnId: string,
    subscriberAgentId: string,
  ): boolean {
    return this.runs.wasTurnTriggeredOnlyByNotificationFrom(agentId, turnId, subscriberAgentId);
  }

  hasInFlightRun(agentId: string, options?: { ignoreSwitchReservationToken?: string }): boolean {
    if (this.hasOtherProviderSwitchReservation(agentId, options?.ignoreSwitchReservationToken)) {
      return true;
    }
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
      return (await this.cancelAgentRunNow({ agentId, cause: "stop" })).status;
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

  /** Whether the running turn answers a person's own message (see AgentRunOptions.personRequest). */
  isPersonRequestTurn(agentId: string): boolean {
    const pending = this.runs.getPendingRun(agentId);
    return pending?.personRequest === true && !pending.settled;
  }

  /** The running turn, if this computer's owner started it (AgentRunOptions.localOwnerRequest). */
  getLocalOwnerTurn(agentId: string): object | null {
    const pending = this.runs.getPendingRun(agentId);
    return pending?.localOwnerRequest === true && !pending.settled ? pending : null;
  }

  /** Opaque identity of the running turn; only for same-turn comparisons. */
  getTurnMarker(agentId: string): object | null {
    return this.runs.getPendingRun(agentId) ?? null;
  }

  /** Inert snapshot for trusted runtime cleanup; never resumes or fabricates a run. */
  getBotRunIdentity(agentId: string): { runToken: string; turnId: string | null } | null {
    const run = this.runs.getRun(agentId);
    if (!run || run.settled) return null;
    return { runToken: run.token, turnId: this.runs.getTurnId(agentId) };
  }

  /** Host composition owns Bot membership, durable pause and prompt preparation. */
  setBotTurnAdmission(admission: BotsTurnAdmission): void {
    this.botTurnAdmission = admission;
  }

  /** Rules learned from corrections: only the owner's own messages to a Bot are read. */
  setBotCorrections(host: BotCorrectionsTurnHost): void {
    this.botCorrections = host;
  }

  private observeBotCorrection(dotId: string, agentId: string, prompt: AgentPromptInput): void {
    void this.botCorrections?.observeOwnerMessage({
      agentId,
      dotId,
      text: submittedPromptText(prompt),
    });
  }

  private async withBotCorrections(
    params: Parameters<AgentManager["startPendingForegroundTurn"]>[0],
    prepared: AgentPromptInput,
  ): Promise<AgentPromptInput> {
    const dotId = await this.botCorrections?.botIdOf(params.agent);
    if (!dotId || !this.botCorrections) return prepared;
    if (params.options?.ownerMessage)
      this.observeBotCorrection(dotId, params.agent.id, params.prompt);
    const rules = await this.botCorrections.turnContext(dotId, () =>
      this.botCorrections?.missed?.(params.agent.id),
    );
    if (!rules) return prepared;
    return typeof prepared === "string"
      ? `${prepared}\n\n${rules}`
      : [...prepared, { type: "text", text: rules }];
  }

  /** Host composition owns the store; only a person's own message to a Bot reaches it. */
  setStandingIntents(host: Pick<StandingIntentHost, "beginAppTurn">): void {
    this.standingIntents = host;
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
    const native = this.getBotRunIdentity(scope.agentId);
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
    const native = this.getBotRunIdentity(scope.agentId);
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

  /**
   * Coordinates foreground turn end with the message delivery queue so a ready queued follow-up
   * claims the next turn seamlessly without flashing idle to clients.
   */
  setQueuedFollowUpHook(
    hook: {
      hasReadyFollowUp: (agentId: string) => boolean;
      onForegroundTurnFinalized: (agentId: string) => void;
    } | null,
  ): void {
    this.queuedFollowUpHook = hook;
  }

  /** Releases a queued follow-up turn claim when no ready follow-up remains and emits idle state. */
  releasePendingTurnClaim(agentId: string): void {
    const agent = this.agents.get(agentId);
    if (!agent || agent.pendingTurnClaim !== "queued_follow_up") return;
    if (this.hasInFlightRun(agentId)) return;
    if (this.queuedFollowUpHook?.hasReadyFollowUp(agentId)) return;
    agent.pendingTurnClaim = null;
    this.touchUpdatedAt(agent);
    this.emitState(agent);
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
    const query = normalizeImportSessionQuery(options?.query);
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
              .filter((session) => matchesImportableSessionQuery(session, query))
              .map((session) => Object.assign(session, { provider })),
            error: null,
          };
        } catch (error) {
          cancellation.abort(error);
          // Some providers read history without a CLI, so only skip when listing needs one.
          if (error instanceof DefaultProviderExecutableNotFoundError) {
            return { sessions: [], error: null };
          }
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

  async listProviderAvailability(options?: {
    forceRefresh?: boolean;
  }): Promise<ProviderAvailability[]> {
    return Promise.all(
      Array.from(this.clients.keys()).map((provider) =>
        this.getProviderAvailability(provider, options),
      ),
    );
  }

  async getProviderAvailability(
    provider: AgentProvider,
    options?: { forceRefresh?: boolean },
  ): Promise<ProviderAvailability> {
    const client = this.clients.get(provider);
    if (!client) {
      return {
        provider,
        available: false,
        error: `No client registered for provider '${provider}'`,
      };
    }

    const forceRefresh = options?.forceRefresh === true;
    if (!forceRefresh) {
      const cached = this.providerAvailabilityCache.get(provider);
      if (cached && Date.now() < cached.expiresAtMs) {
        return cached.result;
      }
      const inFlight = this.providerAvailabilityInFlight.get(provider);
      if (inFlight) {
        return inFlight.promise;
      }
    } else {
      this.invalidateProviderAvailability(provider);
    }

    const generation = this.providerAvailabilityGeneration.get(provider) ?? 0;
    const probe = (async (): Promise<ProviderAvailability> => {
      let result: ProviderAvailability;
      let ttlMs = PROVIDER_AVAILABILITY_TTL_MS;
      try {
        const available = await client.isAvailable();
        result = {
          provider,
          available,
          error: null,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn({ err: error, provider }, "Failed to check provider availability");
        result = {
          provider,
          available: false,
          error: message,
        };
        ttlMs = PROVIDER_AVAILABILITY_ERROR_TTL_MS;
      }
      if ((this.providerAvailabilityGeneration.get(provider) ?? 0) === generation) {
        this.providerAvailabilityCache.set(provider, {
          result,
          expiresAtMs: Date.now() + ttlMs,
        });
      }
      return result;
    })().finally(() => {
      const current = this.providerAvailabilityInFlight.get(provider);
      if (current && current.generation === generation && current.promise === probe) {
        this.providerAvailabilityInFlight.delete(provider);
      }
    });

    this.providerAvailabilityInFlight.set(provider, { generation, promise: probe });
    return probe;
  }

  private async requireProviderAvailableForSession(
    provider: AgentProvider,
    options?: { recheckIfUnavailable?: boolean },
  ): Promise<void> {
    let availability = await this.getProviderAvailability(provider);
    if (!availability.available && options?.recheckIfUnavailable) {
      availability = await this.getProviderAvailability(provider, { forceRefresh: true });
    }
    if (!availability.available) {
      throw new Error(
        `Provider '${provider}' is not available. Please ensure the CLI is installed.`,
      );
    }
  }

  private draftRequestKey(config: AgentSessionConfig): string {
    return JSON.stringify([
      config.provider,
      config.cwd,
      config.model ?? null,
      config.modeId ?? null,
      config.thinkingOptionId ?? null,
      config.providerOptions ?? null,
    ]);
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
    await this.requireProviderAvailableForSession(normalizedConfig.provider);

    const requestKey = this.draftRequestKey(normalizedConfig);
    const existing = this.draftCommandsInFlight.get(requestKey);
    if (existing) {
      return existing;
    }

    const pending = this.readDraftCommands(client, normalizedConfig).finally(() => {
      if (this.draftCommandsInFlight.get(requestKey) === pending) {
        this.draftCommandsInFlight.delete(requestKey);
      }
    });

    this.draftCommandsInFlight.set(requestKey, pending);
    return pending;
  }

  private async readDraftCommands(
    client: AgentClient,
    config: AgentSessionConfig,
  ): Promise<AgentSlashCommand[]> {
    if (client.listCommands) {
      const commands = await client.listCommands(config);
      return this.authorizeManagedGoal ? withGoalCommand(commands) : commands;
    }

    const session = await client.createSession(config);
    try {
      if (!session.listCommands) {
        throw new Error(`Provider '${config.provider}' does not support listing commands`);
      }
      const commands = await session.listCommands();
      return this.authorizeManagedGoal ? withGoalCommand(commands) : commands;
    } finally {
      try {
        await session.close();
      } catch (error) {
        this.logger.warn(
          { err: error, provider: config.provider },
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
    await this.requireProviderAvailableForSession(normalizedConfig.provider);

    const requestKey = this.draftRequestKey(normalizedConfig);
    const existing = this.draftControlsInFlight.get(requestKey);
    if (existing) {
      return existing;
    }

    const pending = (async (): Promise<AgentDraftControls> => {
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
    })().finally(() => {
      if (this.draftControlsInFlight.get(requestKey) === pending) {
        this.draftControlsInFlight.delete(requestKey);
      }
    });

    this.draftControlsInFlight.set(requestKey, pending);
    return pending;
  }

  usageSession(id: string) {
    const agent = this.agents.get(id);
    return agent?.session?.usageSession?.() ?? null;
  }

  /** Record a host-verified local creator while the newly created agent is live. */
  recordLocalWorkflowOrigin(agentId: string, principalId: string): void {
    const agent = this.agents.get(agentId);
    if (agent && !agent.internal && !agent.owner && !this.localWorkflowOrigins.has(agent)) {
      this.localWorkflowOrigins.set(agent, principalId);
    }
  }

  getLocalWorkflowOrigin(agentId: string): string | undefined {
    const agent = this.agents.get(agentId);
    return agent && this.localWorkflowOrigins.get(agent);
  }

  getAgent(id: string): ManagedAgent | null {
    const agent = this.agents.get(id) ?? this.accountSwitchSnapshots.get(id);
    return agent ? { ...agent } : null;
  }

  async waitForAgentClose(agentId: string): Promise<void> {
    // Loading during reload must wait for the replacement, not resume another writer.
    await this.lifecycleMutationTails.get(agentId)?.settled;
    await this.inFlightAgentCloses?.get(agentId)?.catch(() => undefined);
  }

  async getTimeline(id: string): Promise<AgentTimelineItem[]> {
    await this.requireHistory(id);
    const rows = await this.timeline.readRows({ agentId: id });
    return rows.map((row) => row.item);
  }

  /**
   * A live entry stays in the map while idle runtime cleanup closes it, but using it would
   * race the close. Callers must take the loader's close barrier instead of the live entry.
   */
  private hasUsableResidentRuntime(agentId: string): boolean {
    return this.agents.has(agentId) && !this.collectingRuntimes.has(agentId);
  }

  /** Quiesced snapshot of the canonical timeline; fails when a write may still be pending. */
  async readCommittedTimeline(
    id: string,
  ): Promise<{ epoch: string; sequence: number; rows: AgentTimelineRow[] }> {
    this.requireAgent(id);
    await this.drainSessionEvents(id);
    this.agentStreamCoalescer.flushFor(id);
    const before = await this.timeline.describe({ agentId: id });
    if (!before) throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    const rows = await this.getTimelineRows(id);
    const after = await this.timeline.describe({ agentId: id });
    // The head must not have moved across the read: the rows and the sequence belong together.
    if (!after || after.epoch !== before.epoch || after.seq !== before.seq)
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    return { epoch: after.epoch, sequence: after.seq, rows };
  }

  /** Saved history as stored, for search. Reading it loads no agent and starts no provider. */
  get savedHistory(): Pick<AgentTimeline, "describe" | "listChildren" | "readRows"> {
    return this.timeline;
  }

  async getTimelineRows(id: string): Promise<AgentTimelineRow[]> {
    await this.requireHistory(id);
    return await this.timeline.readRows({ agentId: id });
  }

  /** The agent's active prompt rows and timeline head, without its replies or tool output. */
  async getTimelinePrompts(id: string): Promise<TimelinePrompts> {
    await this.requireHistory(id);
    return await this.timeline.readPrompts({ agentId: id });
  }

  /**
   * Waits until every write called before it on this agent's timeline has settled. A fence that
   * must not let a publication overtake queued writes calls this first, then reads through
   * `describe`/`fetch`, which observe those writes (Amble's queued-read model).
   */
  awaitTimelineSettled(agentId: string): Promise<void> {
    return this.timeline.settled({ agentId });
  }

  /** The agent's timeline head, read through the queue so it reflects every earlier write. */
  async getTimelineHead(agentId: string): Promise<TimelineHead | null> {
    return await this.timeline.describe({ agentId });
  }

  /** The timeline head of a loaded agent, or null when this agent is not loaded. Never loads. */
  async getLoadedTimelineHead(id: string): Promise<TimelineHead | null> {
    if (!this.getAgent(id)) return null;
    return await this.timeline.describe({ agentId: id });
  }

  /**
   * The newest rows of one agent's stored timeline, or null when nothing is stored. It never loads
   * the agent and, unlike `fetchTimeline`, never reads the whole timeline of an unloaded one first.
   * Sent images are left as stored; it is for text readers such as a Bots room.
   */
  async fetchStoredTail(id: string, limit: number): Promise<AgentTimelineFetchResult | null> {
    const agentId = validateAgentId(id, "fetchStoredTail");
    if (!(await this.timeline.describe({ agentId }))) return null;
    return await this.timeline.fetch({ agentId }, { direction: "tail", limit });
  }

  async fetchTimeline(
    id: string,
    options?: AgentTimelineFetchOptions,
  ): Promise<AgentTimelineFetchResult> {
    await this.requireHistory(id);
    const page = await this.timeline.fetch({ agentId: id }, options);
    const rows: AgentTimelineFetchResult["rows"] = [];
    for (const row of page.rows) {
      const item = await this.withWholeSentImages(row.item);
      rows.push(item === row.item ? row : { ...row, item });
    }
    return { ...page, rows: limitTimelinePageImages(rows) };
  }

  /**
   * COMPAT(cutSentImages): hosts before 0.2.7 stored large sent images cut short. The uploaded file
   * is still whole, so it replaces the cut copy. Remove after 2027-06-19.
   */
  private async withWholeSentImages(item: AgentTimelineItem): Promise<AgentTimelineItem> {
    const read = this.readUploadedImage;
    if (!read || item.type !== "user_message" || !item.images?.some(isCutImage)) return item;
    const images: typeof item.images = [];
    for (const image of item.images) {
      const { id, fileName, mimeType, size, path } = image;
      if (!isCutImage(image) || !id || !fileName || size === undefined || !path) {
        images.push(image);
        continue;
      }
      const data = await read({ id, fileName, mimeType, size, path }).catch(() => image.data);
      images.push(Object.assign({}, image, { data }));
    }
    return { ...item, images };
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
          // The runtime is gone; a later turn starts a new projection rather than replaying these.
          this.currentTurnRows.delete(id);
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

  async listProviderSubagents(
    parentAgentId: string,
    options?: { includeArchived?: boolean },
  ): Promise<ProviderSubagentDescriptor[]> {
    this.requirePublicParent(parentAgentId);
    return await this.providerSubagents.list(parentAgentId, options);
  }

  async archiveProviderSubagents(
    parentAgentId: string,
    options?: {
      subagentIds?: readonly string[];
      parentSubagentId?: string | null;
      archivedAt?: string;
    },
  ): Promise<{
    archived: Array<{ subagentId: string; archivedAt: string }>;
    skippedIds: string[];
  }> {
    this.requirePublicParent(parentAgentId);
    const result = await this.providerSubagents.archiveFinished(parentAgentId, options);
    for (const event of result.events) {
      this.publishProviderSubagent(event);
    }
    return {
      archived: result.archived,
      skippedIds: result.skippedIds,
    };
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

  /**
   * Whatever the agent started and still waits to hear from: its counted background work plus the
   * agents it awaits a finish notification from. Clients read this one number.
   */
  getAgentWaitingOn(agentId: string): number {
    return (
      countedBackgroundWork(this.backgroundWork.summary(agentId)) +
      (this.awaitedAgents?.awaitedCount(agentId) ?? 0)
    );
  }

  /**
   * Subset of `getAgentWaitingOn` backed by work on this host (counted background work plus local
   * awaited agents, excluding remote-host subscriptions). Used by cross-host subscribers to prevent
   * mutual cross-host cycles from latching at `waitingOn > 0`.
   */
  getAgentLocalWaitingOn(agentId: string): number {
    return (
      countedBackgroundWork(this.backgroundWork.summary(agentId)) +
      (this.awaitedAgents?.localAwaitedCount?.(agentId) ??
        this.awaitedAgents?.awaitedCount(agentId) ??
        0)
    );
  }

  /** Counts the agents each agent awaits, and announces a change in that count. */
  setAwaitedAgents(awaited: AwaitedAgents): void {
    this.awaitedAgents = awaited;
    awaited.onAwaitedChange((agentId) => this.dispatch({ type: "waiting_on", agentId }));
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

  /** The children each loaded public agent's current runtime reports running. */
  async listProviderSubagentActivity(): Promise<ProviderSubagentDescriptor[]> {
    // A provider can already be persisting a start before it enters the live set.
    if (this.pendingProviderStarts.size) await Promise.allSettled(this.pendingProviderStarts);
    if (!this.runningProviderSubagents.size) return [];
    interface ParentActivity {
      ids: ReadonlySet<string>;
      children: ProviderSubagentDescriptor[];
    }
    const reads: ParentActivity[] = [];
    const batch: Promise<ParentActivity>[] = [];
    for (const parent of this.agents.values()) {
      if (parent.internal) continue;
      const ids = this.runningProviderSubagents.get(parent.id);
      if (!ids?.size) continue;
      batch.push(
        this.providerSubagents.list(parent.id, { ids }).then((children) => ({ ids, children })),
      );
      if (batch.length === 128) {
        reads.push(...(await Promise.all(batch)));
        batch.length = 0;
        await setImmediate();
      }
    }
    reads.push(...(await Promise.all(batch)));
    // Closing a runtime detaches its set, even if a replacement reports the same child IDs.
    return reads.flatMap(({ ids, children }) =>
      children.filter(
        (child) =>
          this.runningProviderSubagents.get(child.parentAgentId) === ids && ids.has(child.id),
      ),
    );
  }

  async getProviderSubagent(
    parentAgentId: string,
    subagentId: string,
  ): Promise<ProviderSubagentDescriptor | null> {
    this.requirePublicParent(parentAgentId);
    return await this.providerSubagents.get(parentAgentId, subagentId);
  }

  async fetchProviderSubagentTimeline(
    parentAgentId: string,
    subagentId: string,
    options?: AgentTimelineFetchOptions,
  ): Promise<AgentTimelineFetchResult> {
    this.requirePublicParent(parentAgentId);
    await this.requireHistory(parentAgentId);
    return this.providerSubagents.fetchTimeline(parentAgentId, subagentId, options);
  }

  async createAgent(
    config: AgentSessionConfig,
    agentId: string | undefined,
    options: CreateAgentOptions,
  ): Promise<ManagedAgent> {
    const resolvedAgentId = validateAgentId(agentId ?? this.idFactory(), "createAgent");
    if (isOutsideWork()) outsideSteeringFor(this)?.mark(resolvedAgentId);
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
    purpose?: AgentResumePurpose,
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
        return this.createAgentInternal(
          config,
          resolvedAgentId,
          {
            approveProjectResources: !record.archivedAt,
            labels: record.labels,
            metadata: record.metadata,
            workspaceId: record.workspaceId,
            owner: record.owner,
            background: record.background,
            env: record.launchEnv,
            ...(admission?.initializationAdmission
              ? { initializationAdmission: admission.initializationAdmission }
              : {}),
          },
          // The stored agent's history is still its own; registration keeps it.
          { history: "keep", publishWhenReady: purpose === "history" },
        );
      }),
    );
  }

  private createAgentInternal(
    config: AgentSessionConfig,
    resolvedAgentId: string,
    options: CreateAgentOptions,
    registration: CreateAgentRegistrationOptions = { history: "discard" },
  ): Promise<ManagedAgent> {
    return this.launchAgent(resolvedAgentId, () =>
      this.createAgentSession(config, resolvedAgentId, options, registration),
    );
  }

  private async createAgentSession(
    config: AgentSessionConfig,
    resolvedAgentId: string,
    options: CreateAgentOptions,
    { history, publishWhenReady }: CreateAgentRegistrationOptions,
  ): Promise<ManagedAgent> {
    this.cloudRuntimeAdmissionGuard?.();
    this.assertAcceptingAgentRegistrations();
    options = this.accountSwitch.withHostRoutingLabels(options);
    config = this.withConvertedOptions(config);
    // A caller may still name a label the earlier way. Launch decisions read the Amble spelling.
    if (options.labels) options = { ...options, labels: withBothLabelNames(options.labels) };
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
    config = await this.withInheritedToolPolicy(config, options.labels, options.owner);
    // This entry receives a current explicit creation request, not handle metadata.
    declareExternalMcpServers(config.mcpServers);
    await this.assertMcpCollisionBeforeReplace(config, resolvedAgentId);
    if (history === "keep") this.discardRuntimeState(resolvedAgentId);
    else await this.deleteAgentState(resolvedAgentId);
    const { storedConfig, launchConfig, paseoToolPolicy } = await this.prepareSessionConfig(
      config,
      resolvedAgentId,
      { env: options?.env, launching: { owner: options.owner, labels: options.labels } },
    );
    this.requireEnabledProvider(storedConfig.provider);
    const client = await this.requireAvailableClient({
      provider: storedConfig.provider,
    });
    this.paseoToolPolicies.set(resolvedAgentId, paseoToolPolicy);
    const { launchContext, paseoToolsDelivery } = await this.buildLaunchContext(
      resolvedAgentId,
      client,
      storedConfig,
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
        approveProjectResources: options.approveProjectResources === true,
        internal: storedConfig.internal === true,
        persistSession: options.persistSession,
      },
    );
    const providerLaunchConfig = this.resolveProviderLaunchConfig(
      launchConfig,
      launchContext,
      paseoToolsDelivery,
      options.owner,
    );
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
      publishWhenReady,
    });
    this.syncAgentMcpTokenAfterLaunch(resolvedAgentId, providerLaunchConfig);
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
    options?: ResumeAgentOptions,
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
    options?: ResumeAgentOptions,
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
    const requestedPurpose = resumeOptions?.purpose;
    const purpose = await resolveResumePurpose(record, requestedPurpose, mergedConfig.cwd);
    const currentResumeOptions = { purpose } satisfies AgentResumeSessionOptions;

    const launchEnv = record?.launchEnv;
    const workspaceId = resolveResumeWorkspaceId({ options, record });
    const { storedConfig, launchConfig, paseoToolPolicy } = await this.prepareSessionConfig(
      mergedConfig,
      resolvedAgentId,
      {
        purpose,
        env: launchEnv,
        launching: {
          owner: registerOptions.owner ?? record?.owner,
          labels: record?.labels ?? options?.labels,
        },
      },
    );
    // Resolve persistence before provider activation and before its first snapshot.
    // The original handle may still contain unknown superseded MCP objects.
    const persistence = withReviewedResumeMcp(handle, storedConfig);
    const client = this.requireClient(handle.provider);
    await this.requireProviderAvailableForSession(handle.provider, {
      recheckIfUnavailable: true,
    });
    this.paseoToolPolicies.set(resolvedAgentId, paseoToolPolicy);
    const { launchContext, paseoToolsDelivery } = await this.buildLaunchContext(
      resolvedAgentId,
      client,
      storedConfig,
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
        approveProjectResources: options?.approveProjectResources === true,
        internal: isInternalResume(storedConfig, record, options),
      },
    );
    const providerLaunchConfig = this.resolveProviderLaunchConfig(
      launchConfig,
      launchContext,
      paseoToolsDelivery,
      registerOptions.owner ?? record?.owner,
    );
    const launchedOptions = this.launchOptionsFor({ client, own: storedConfig.providerOptions });
    await this.admitInitialization(initializationAdmission, {
      agentId: resolvedAgentId,
      config: storedConfig,
      launchConfig: providerLaunchConfig,
      workspaceId,
      owner: options?.owner,
      labels: record?.labels ?? options?.labels,
    });
    const session = await this.openResumedSession({
      agentId: resolvedAgentId,
      client,
      handle: persistence,
      config: providerLaunchConfig,
      launchContext,
      options: currentResumeOptions,
    });
    if (purpose === "history") this.historySessions.add(session);
    await this.requireExternalMcpSupport(session, providerLaunchConfig, launchContext);
    const registered = await this.registerSession(session, storedConfig, resolvedAgentId, {
      launchedOptions,
      ...options,
      // The caller read its metadata and attention before this turn in the lane; a setMetadata
      // or attention clear queued ahead of it has saved a newer record, the one the open hooks saw.
      ...(record
        ? {
            metadata: record.metadata,
            attention: extractAttention(record),
            // Shown until the reopened session reports its own.
            sessionMetrics: record.sessionMetrics,
            // Restart recovery restores before it continues; the reopened agent's first
            // snapshot must keep the saved intent or recovery sees it as already handled.
            restartRecovery: storedRestartRecovery(record),
            storedRuntimeInfo: record.runtimeInfo,
          }
        : {}),
      workspaceId,
      launchEnv,
      persistence:
        purpose === "interactive" && session.persistenceUpdatedOnResume
          ? (session.describePersistence() ?? handle)
          : handle,
      restoring: true,
      importMissingHistory: true,
      // A history read can need an interactive runtime when the working directory still exists.
      // Its status must still reflect the read, which does not start a turn.
      publishWhenReady: requestedPurpose === "history",
    });
    this.syncAgentMcpTokenAfterLaunch(resolvedAgentId, providerLaunchConfig);
    return await this.settleStoredRewind(registered);
  }

  importProviderSession(input: ImportAgentSessionInput): Promise<ManagedAgent> {
    const resolvedAgentId = validateAgentId(this.idFactory(), "importProviderSession");
    return this.trackAgentRegistrationOperation(
      this.launchAgent(resolvedAgentId, () => this.importAgentSession(input, resolvedAgentId)),
    );
  }

  private async importAgentSession(
    input: ImportAgentSessionInput,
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
      { resolveDefaultModel: false, launching: { labels: input.labels } },
    );
    let handedToRegistration = false;
    let unregisteredSession: AgentSession | undefined;
    this.paseoToolPolicies.set(resolvedAgentId, paseoToolPolicy);
    try {
      const { launchContext, paseoToolsDelivery } = await this.buildLaunchContext(
        resolvedAgentId,
        client,
        storedConfig,
        paseoToolPolicy,
        undefined,
        {
          reason: "import",
          purpose: "interactive",
          workspaceId: input.workspaceId,
          labels: input.labels ?? {},
          approveProjectResources: true,
        },
      );
      const providerLaunchConfig = this.resolveProviderLaunchConfig(
        launchConfig,
        launchContext,
        paseoToolsDelivery,
        undefined,
      );
      const launchedOptions = this.launchOptionsFor({ client, own: storedConfig.providerOptions });
      const imported = await client.importSession(
        {
          providerHandleId: input.providerHandleId,
          cwd: input.cwd,
        },
        { config: providerLaunchConfig, storedConfig, launchContext },
      );
      await this.requireExternalMcpSupport(imported.session, providerLaunchConfig, launchContext);
      unregisteredSession = imported.session;
      const runtimeInfo = await imported.session.getRuntimeInfo();
      const importedConfig = await this.normalizeConfig(
        stripInternalAmbleMcpServer({
          ...imported.config,
          model: runtimeInfo.model ?? imported.config.model,
        }),
        { resolveDefaultModel: false },
      );
      const importedEntries = projectImportedTimelineEntries(input.provider, imported.timeline);
      const initialTitle = resolveImportedAgentTitle(importedConfig, importedEntries);

      handedToRegistration = true;
      const agent = await this.registerSession(imported.session, importedConfig, resolvedAgentId, {
        launchedOptions,
        labels: input.labels,
        workspaceId: input.workspaceId,
        providerImport: {
          history: importedEntries,
          assertWorkspaceActive: input.assertWorkspaceActive,
        },
        sessionMetrics: imported.sessionMetrics,
        persistence: imported.persistence,
        initialTitle,
        publishWhenReady: true,
      });
      this.syncAgentMcpTokenAfterLaunch(resolvedAgentId, providerLaunchConfig);
      for (const update of await this.providerSubagents.applyBatch(
        agent.id,
        imported.providerSubagentEvents ?? [],
      )) {
        this.publishProviderSubagent(update);
      }
      return agent;
    } finally {
      if (!handedToRegistration) {
        await this.discardUnregisteredImport(resolvedAgentId, { importedHistory: false });
        if (unregisteredSession) await this.closeUnregisteredSession(unregisteredSession);
      }
    }
  }

  private async discardUnregisteredImport(
    agentId: string,
    options: { importedHistory: boolean },
  ): Promise<void> {
    this.paseoToolPolicies.delete(agentId);
    if (options.importedHistory) {
      await this.timeline.delete({ agentId }).catch((err) => {
        this.logger.warn({ err, agentId }, "Failed to clean up aborted import history");
      });
    }
  }

  /**
   * Hot-reloads an active agent session, optionally with config overrides (voice-mode toggles and
   * similar config swaps). The timeline is kept as it is. Reload agent then brings in what the
   * provider's history adds with `reconcileProviderHistory`.
   */
  reloadAgentSession(
    agentId: string,
    overrides?: Partial<AgentSessionConfig>,
    options?: AgentReloadOptions & { requireVoiceSpeak?: boolean },
  ): Promise<ManagedAgent> {
    if (!options?.directKeyAdmission) this.accountSwitch.retireAccountContinuation(agentId);
    if (!options?.directKeyAdmission) this.accountSwitch.retireAccountContinuation(agentId);
    return this.trackAgentRegistrationOperation(
      this.runLifecycleMutation(agentId, async () => {
        await this.reconcilePendingProviderSwitchUnlocked(agentId);
        return (await this.reloadSession(agentId, overrides, options)).agent;
      }),
    );
  }

  private reloadAgentSessionInternal(
    agentId: string,
    overrides?: Partial<AgentSessionConfig>,
    options?: AgentReloadOptions,
  ): Promise<ManagedAgent> {
    return this.launchAgent(agentId, () =>
      this.reopenAgentSession(agentId, overrides, options),
    ).then((result) => ("agent" in result ? result.agent : result));
  }

  /**
   * Reconciles any open durable provider-switch intent left behind by a crash or partial failure.
   * Safe to call before loading a stored agent or inspecting its history.
   */
  /**
   * Reconciles any open durable provider-switch intent left behind by a crash or partial failure.
   * Safe to call before loading a stored agent or inspecting its history.
   */
  async reconcilePendingProviderSwitch(agentId: string): Promise<void> {
    const scope: TimelineScope = { agentId };
    const head = await this.timeline.describe(scope);
    if (!head?.providerSwitch) return;
    await this.runLifecycleMutation(agentId, () =>
      this.reconcilePendingProviderSwitchUnlocked(agentId),
    );
  }

  private async reconcilePendingProviderSwitchUnlocked(agentId: string): Promise<void> {
    const scope: TimelineScope = { agentId };
    const head = await this.timeline.describe(scope);
    const intent = head?.providerSwitch;
    if (!intent) return;
    if (intent.phase === "preparing") {
      await this.timeline.abandonProviderSwitch(scope, intent.id);
      return;
    }
    if (this.registry) {
      const record = await this.registry.get(agentId);
      if (record) {
        const previousSessions = appendUniquePreviousSession(
          record.previousSessions,
          intent.fromPersistence,
        );
        const repaired: StoredAgentRecord = {
          ...record,
          provider: intent.toProvider,
          config: intent.toConfig ?? null,
          lastModeId: intent.toConfig?.modeId ?? null,
          persistence: intent.targetPersistence ?? null,
          ...(previousSessions ? { previousSessions } : {}),
          controls: undefined,
          runtimeInfo: undefined,
          sessionMetrics: undefined,
          lastStatus: "closed",
          updatedAt: new Date().toISOString(),
        };
        await this.registry.upsert(repaired);
      }
    }
    await this.timeline.completeProviderSwitch(scope, intent.id);
  }

  /**
   * Switches an existing Amble agent to a fresh session on a different provider under the same
   * `agentId`, preserving visible history, recording a durable `provider_switch` marker, and
   * returning the handoff-enriched prompt for turn 1 on the new provider.
   */
  switchAgentProvider(
    agentId: string,
    input: SwitchAgentProviderInput,
  ): Promise<SwitchAgentProviderResult> {
    const resolvedAgentId = validateAgentId(agentId, "switchAgentProvider");
    let resolveWait!: () => void;
    const waitPromise = new Promise<void>((res) => {
      resolveWait = res;
    });
    const activeSwitch = { handedOff: false, waitPromise, resolveWait };
    const markHandedOff = () => {
      if (activeSwitch.handedOff) return;
      activeSwitch.handedOff = true;
      activeSwitch.resolveWait();
    };
    let entries = this.activeProviderSwitches.get(resolvedAgentId);
    if (!entries) {
      entries = new Set();
      this.activeProviderSwitches.set(resolvedAgentId, entries);
    }
    entries.add(activeSwitch);
    return this.trackAgentRegistrationOperation(
      this.runLifecycleMutation(resolvedAgentId, () =>
        this.launchAgent(resolvedAgentId, () =>
          this.switchAgentProviderUnlocked(resolvedAgentId, input, markHandedOff),
        ),
      ).finally(() => {
        markHandedOff();
        entries.delete(activeSwitch);
        if (entries.size === 0 && this.activeProviderSwitches.get(resolvedAgentId) === entries) {
          this.activeProviderSwitches.delete(resolvedAgentId);
        }
      }),
    );
  }

  private assertSourceAgentIdleForSwitch(
    agentId: string,
    existingLive: ActiveManagedAgent | null,
  ): void {
    if (!existingLive) return;
    if (this.hasInFlightRun(agentId) || existingLive.activeForegroundTurnId) {
      throw new AgentTurnBusyError(`Cannot switch provider while agent ${agentId} is running`);
    }
    if (existingLive.pendingPermissions.size > 0) {
      throw new Error(
        `Cannot switch provider while agent ${agentId} has pending permission requests`,
      );
    }
  }

  /** Cut a running turn for a switch, once the target is known to be usable. */
  private async interruptRunForSwitch(agentId: string, toProvider: AgentProvider): Promise<void> {
    if (!this.hasInFlightRun(agentId)) return;
    this.requireEnabledProvider(toProvider);
    await this.requireAvailableClient({ provider: toProvider });
    await this.cancelAgentRunBefore(agentId, "switch");
  }

  private async ensureSourceAgentReadyForSwitch(
    agentId: string,
    scope: TimelineScope,
    storedRecord: StoredAgentRecord | null,
  ): Promise<ActiveManagedAgent | null> {
    if (storedRecord?.archivedAt) {
      throw new Error(`Agent is archived: ${agentId}`);
    }
    const existingLive = this.agents.get(agentId) ?? null;
    if (existingLive) {
      this.assertSourceAgentIdleForSwitch(agentId, existingLive);
      await this.settleOpenRewind(existingLive, { judge: false });
      return existingLive;
    }
    if (!storedRecord) {
      throw new AgentNotFoundError(agentId);
    }
    return await this.prepareDormantAgentForSwitch(agentId, scope, storedRecord);
  }

  private async prepareDormantAgentForSwitch(
    agentId: string,
    scope: TimelineScope,
    storedRecord: StoredAgentRecord,
  ): Promise<ActiveManagedAgent | null> {
    const existingHead = await this.timeline.describe(scope);
    if (existingHead?.rewind) {
      if (!existingHead.rewind.cut) {
        throw new RewindOutcomeUnknownError();
      }
      const completion = await this.timeline.completeRewind(scope, existingHead.rewind.id, {
        publish: (commit) => this.publishRetirement(agentId, commit),
      });
      if (completion.kind === "unpublished") {
        this.logger.error(
          { err: completion.error, agentId },
          "Failed to publish committed rewind before provider switch",
        );
      }
      return null;
    }
    if (existingHead) {
      return null;
    }
    if (!storedRecord.persistence) {
      await this.timeline.open(scope);
      return null;
    }
    const handle = toPersistenceHandle(storedRecord.persistence);
    await this.resumeAgentFromPersistenceInternal(
      handle,
      toResumeConfigFromStored(storedRecord),
      agentId,
      toResumeOptionsFromStored(storedRecord),
    );
    return this.requireSessionAgent(agentId);
  }

  private async extractSwitchSourceContext(
    agentId: string,
    existingLive: ActiveManagedAgent | null,
    storedRecord: StoredAgentRecord | null,
  ) {
    const raw = existingLive
      ? extractSwitchSourceFromLive(existingLive, storedRecord)
      : extractSwitchSourceFromStored(storedRecord!);
    const persistedTitle = await this.resolveInitialPersistedTitle(
      agentId,
      {
        provider: raw.fromProvider,
        cwd: raw.cwd,
        title: raw.titleCandidate,
      },
      raw.storedTitle,
    );
    return {
      ...raw,
      persistedTitle,
    };
  }

  private async closeLiveSessionForSwitch(
    existingLive: ActiveManagedAgent | null,
    agentId: string,
  ): Promise<void> {
    if (!existingLive) return;
    await this.closeReloadedSession(existingLive.session, agentId);
    await this.drainSessionEvents(agentId);
    await this.cancelRunningProviderSubagents(agentId);
    this.clearProviderBackgroundWork(agentId);
    await this.prepareAgentForClosure(existingLive, "provider switched");
  }

  private async ensureSwitchedAgentLiveForRetry(
    agentId: string,
    existingLive: ActiveManagedAgent | null,
    storedRecord: StoredAgentRecord | null,
  ): Promise<ManagedAgent> {
    if (existingLive) {
      return { ...existingLive };
    }
    if (!storedRecord) {
      throw new AgentNotFoundError(agentId);
    }
    if (storedRecord.persistence) {
      return await this.resumeAgentFromPersistenceInternal(
        toPersistenceHandle(storedRecord.persistence),
        toResumeConfigFromStored(storedRecord),
        agentId,
        toResumeOptionsFromStored(storedRecord),
      );
    }
    return await this.createAgentInternal(
      toResumeConfigFromStored(storedRecord),
      agentId,
      {
        approveProjectResources: !storedRecord.archivedAt,
        labels: storedRecord.labels,
        metadata: storedRecord.metadata,
        workspaceId: storedRecord.workspaceId,
        owner: storedRecord.owner,
        background: storedRecord.background,
        env: storedRecord.launchEnv,
      },
      { history: "keep" },
    );
  }

  private async tryResumeCommittedEmptySegmentSwitch(
    agentId: string,
    scope: TimelineScope,
    input: SwitchAgentProviderInput,
    existingLive: ActiveManagedAgent | null,
    storedRecord: StoredAgentRecord | null,
    source: { fromProvider: AgentProvider; persistedTitle: string | null; cwd: string },
    markHandedOff: () => void,
  ): Promise<SwitchAgentProviderResult | null> {
    const activeHead = await this.timeline.describe(scope);
    if (!activeHead || activeHead.activeSegmentStartSeq <= 0) {
      return null;
    }
    const activeTail = await this.timeline.fetch(scope, {
      direction: "tail",
      limit: HANDOFF_TAIL_LIMIT,
      wholeTurns: true,
    });
    const hasPromptInSegment = activeTail.rows.some(
      (row) => row.seq > activeHead.activeSegmentStartSeq && row.item.type === "user_message",
    );
    if (hasPromptInSegment) {
      return null;
    }
    const agent = await this.ensureSwitchedAgentLiveForRetry(agentId, existingLive, storedRecord);
    const markerRow = activeTail.rows.find(
      (row) => row.seq === activeHead.activeSegmentStartSeq && row.item.type === "provider_switch",
    );
    const fromProvider =
      markerRow?.item.type === "provider_switch"
        ? markerRow.item.fromProvider
        : source.fromProvider;
    const history = await this.readSwitchHandoffRows(scope, {
      epoch: activeHead.epoch,
      seq: activeHead.activeSegmentStartSeq,
    });
    const handoff = buildProviderSwitchHandoff({
      rows: history.rows,
      hasOlder: history.hasOlder,
      fromProvider,
      toProvider: input.toProvider,
      agentTitle: source.persistedTitle,
      cwd: source.cwd,
    });
    const result: SwitchAgentProviderResult = {
      agent,
      handoffPrompt: prependHandoffAttachment(input.prompt, handoff.attachment),
      markerSeq: activeHead.activeSegmentStartSeq,
      context: handoff.summary,
    };
    if (input.admitFirstTurn) {
      await this.runWithSwitchAdmissionLock(
        agentId,
        (token) => input.admitFirstTurn!(result, token),
        markHandedOff,
      );
    }
    return result;
  }

  private async runWithSwitchAdmissionLock<T>(
    agentId: string,
    fn: (switchReservationToken: string) => Promise<T>,
    onRelease?: () => void,
  ): Promise<T> {
    const reservation = this.reserveProviderSwitch(agentId, onRelease);
    try {
      return await fn(reservation.token);
    } finally {
      reservation.release();
    }
  }

  private async commitProviderSwitchMarker(
    agentId: string,
    scope: TimelineScope,
    intentId: string,
    markerItem: ProviderSwitchTimelineItem,
    targetPersistence: AgentPersistenceHandle | null,
  ): Promise<number> {
    const commitResult = await this.timeline.commitProviderSwitch(scope, intentId, {
      markerEntry: { provider: markerItem.toProvider, item: markerItem },
      targetPersistence,
      publish: (commit) =>
        this.publishTimelineEvent(
          agentId,
          { type: "timeline", item: markerItem, provider: markerItem.toProvider },
          commit,
        ),
    });
    if (commitResult.kind === "absent") {
      throw new Error(`Provider switch intent '${intentId}' disappeared before commit`);
    }
    if (commitResult.kind === "unpublished") {
      this.logger.error(
        { err: commitResult.error, agentId },
        "Failed to publish committed provider switch marker",
      );
    }
    return commitResult.row.seq;
  }

  private readSwitchHandoffRows(scope: TimelineScope, before?: { epoch: string; seq: number }) {
    return readHandoffRows(
      (cursor) =>
        this.timeline.fetch(scope, {
          ...(cursor ? { direction: "before", cursor } : { direction: "tail" }),
          limit: HANDOFF_TAIL_LIMIT,
        }),
      before,
    );
  }

  private async buildActiveSwitchHandoff(
    scope: TimelineScope,
    existingLive: ActiveManagedAgent | null,
    source: { fromProvider: AgentProvider; persistedTitle: string | null; cwd: string },
    toProvider: AgentProvider,
  ) {
    if (existingLive) {
      await this.settleOpenRewind(existingLive, { judge: false });
    }
    const history = await this.readSwitchHandoffRows(scope);
    return buildProviderSwitchHandoff({
      rows: history.rows,
      hasOlder: history.hasOlder,
      fromProvider: source.fromProvider,
      toProvider,
      agentTitle: source.persistedTitle,
      cwd: source.cwd,
    });
  }

  private async switchAgentProviderUnlocked(
    agentId: string,
    input: SwitchAgentProviderInput,
    markHandedOff: () => void,
  ): Promise<SwitchAgentProviderResult> {
    this.assertAcceptingAgentRegistrations();
    await this.reconcilePendingProviderSwitchUnlocked(agentId);

    const scope: TimelineScope = { agentId };
    const storedRecord = this.registry ? await this.registry.get(agentId) : null;
    if (input.interruptRunning) await this.interruptRunForSwitch(agentId, input.toProvider);
    const existingLive = await this.ensureSourceAgentReadyForSwitch(agentId, scope, storedRecord);
    const source = await this.extractSwitchSourceContext(agentId, existingLive, storedRecord);
    if (input.toProvider === source.fromProvider) {
      const resumed = await this.tryResumeCommittedEmptySegmentSwitch(
        agentId,
        scope,
        input,
        existingLive,
        storedRecord,
        source,
        markHandedOff,
      );
      if (resumed) {
        return resumed;
      }
      throw new AgentAlreadyOnProviderError(agentId, input.toProvider);
    }

    this.requireEnabledProvider(input.toProvider);
    const targetClient = await this.requireAvailableClient({ provider: input.toProvider });

    const targetConfig = buildSwitchTargetSessionConfig(input, source);
    const hadPreviousPaseoToolPolicy = this.paseoToolPolicies.has(agentId);
    const previousPaseoToolPolicy = this.paseoToolPolicies.get(agentId);
    const { storedConfig, launchConfig, paseoToolPolicy } = await this.prepareSessionConfig(
      targetConfig,
      agentId,
      { env: source.launchEnv, launching: existingLive ?? storedRecord ?? {} },
    );

    let targetSession: AgentSession | undefined;
    let intent: TimelineProviderSwitchIntent | null = null;
    let closedExisting = false;
    let committed = false;
    let handedToRegistration = false;
    let switchReservation: { token: string; release: () => void } | null = null;

    try {
      this.paseoToolPolicies.set(agentId, paseoToolPolicy);
      const { launchContext, paseoToolsDelivery } = await this.buildLaunchContext(
        agentId,
        targetClient,
        storedConfig,
        paseoToolPolicy,
        source.launchEnv,
        {
          reason: "create",
          purpose: "interactive",
          workspaceId: source.workspaceId ?? null,
          title: source.persistedTitle,
          background: source.background,
          labels: source.labels,
          metadata: source.metadata,
          approveProjectResources: true,
          internal: source.internal === true,
        },
      );
      const providerLaunchConfig = this.resolveProviderLaunchConfig(
        launchConfig,
        launchContext,
        paseoToolsDelivery,
        source.owner,
      );
      const launchedOptions = this.launchOptionsFor({
        client: targetClient,
        own: storedConfig.providerOptions,
      });

      targetSession = await targetClient.createSession(providerLaunchConfig, launchContext);
      await this.requireExternalMcpSupport(targetSession, providerLaunchConfig, launchContext);
      const targetRuntimeInfo = await targetSession.getRuntimeInfo().catch(() => undefined);
      const targetPersistence = normalizePersistenceForConfig(
        targetSession.describePersistence(),
        storedConfig,
      );

      // Re-verify idle right before committing/closing the source session, then immediately
      // reserve exclusive switch admission without yielding so no turn or rewind can sneak in
      // and waitForAgentEvent follows this chat seamlessly through session replacement.
      this.assertSourceAgentIdleForSwitch(agentId, existingLive);
      switchReservation = this.reserveProviderSwitch(agentId, markHandedOff);

      // Read handoff AFTER reserving switch admission and settling any open rewind so
      // the marker context and first prompt reflect the exact active history.
      const handoff = await this.buildActiveSwitchHandoff(
        scope,
        existingLive,
        source,
        input.toProvider,
      );

      intent = await this.timeline.beginProviderSwitch(scope, {
        messageId: input.messageId,
        fromProvider: source.fromProvider,
        fromPersistence: source.fromPersistence,
        fromModel: source.fromModel,
        toProvider: input.toProvider,
        toConfig: toSerializableAgentConfig(storedConfig),
        targetPersistence,
        context: handoff.summary,
      });

      await this.closeLiveSessionForSwitch(existingLive, agentId);
      closedExisting = existingLive !== null;
      this.assertAcceptingAgentRegistrations();

      const markerItem: ProviderSwitchTimelineItem = {
        type: "provider_switch",
        fromProvider: source.fromProvider,
        toProvider: input.toProvider,
        fromModel: source.fromModel,
        toModel: targetRuntimeInfo?.model ?? storedConfig.model ?? null,
        fromSessionId: source.fromPersistence?.sessionId ?? null,
        toSessionId: targetPersistence?.sessionId ?? null,
        context: handoff.summary,
      };
      const markerSeq = await this.commitProviderSwitchMarker(
        agentId,
        scope,
        intent.id,
        markerItem,
        targetPersistence,
      );
      committed = true;

      const previousSessions = appendUniquePreviousSession(
        storedRecord?.previousSessions,
        source.fromPersistence,
      );
      handedToRegistration = true;
      const switchedAgent = await this.registerSession(targetSession, storedConfig, agentId, {
        launchedOptions,
        labels: source.labels,
        metadata: source.metadata,
        workspaceId: source.workspaceId,
        owner: source.owner,
        background: source.background,
        launchEnv: source.launchEnv,
        createdAt: source.createdAt,
        updatedAt: new Date(),
        lastUserMessageAt: source.lastUserMessageAt,
        initialTitle: source.persistedTitle,
        previousSessions,
        restoring: true,
      });
      this.syncAgentMcpTokenAfterLaunch(agentId, providerLaunchConfig);

      await this.timeline.completeProviderSwitch(scope, intent.id);

      const result: SwitchAgentProviderResult = {
        agent: switchedAgent,
        handoffPrompt: prependHandoffAttachment(input.prompt, handoff.attachment),
        markerSeq,
        context: handoff.summary,
      };
      if (input.admitFirstTurn) {
        await input.admitFirstTurn(result, switchReservation.token);
      }
      return result;
    } catch (error) {
      if (!committed && intent) {
        await this.timeline.abandonProviderSwitch(scope, intent.id).catch(() => undefined);
      }
      throw error;
    } finally {
      switchReservation?.release();
      if (!handedToRegistration) {
        await this.cleanupFailedProviderSwitch({
          agentId,
          closedExisting,
          hadPreviousPaseoToolPolicy,
          previousPaseoToolPolicy,
          targetSession,
        });
      }
    }
  }

  private async cleanupFailedProviderSwitch(params: {
    agentId: string;
    closedExisting: boolean;
    hadPreviousPaseoToolPolicy: boolean;
    previousPaseoToolPolicy: ProviderPaseoToolsPolicy | undefined;
    targetSession: AgentSession | undefined;
  }): Promise<void> {
    // The closed agent drops its plugin record; a launch that never closed it leaves the rollback to launchAgent.
    if (params.closedExisting) {
      this.detachPluginTools(params.agentId);
      this.mcpTokenRegistry.revoke(params.agentId);
    }
    this.restoreToolPolicyOnSwitchFailure(
      params.agentId,
      params.hadPreviousPaseoToolPolicy,
      params.previousPaseoToolPolicy,
    );
    if (params.targetSession) {
      await this.closeUnregisteredSession(params.targetSession);
    }
  }

  private restoreToolPolicyOnSwitchFailure(
    agentId: string,
    hadPrevious: boolean,
    previous: ProviderPaseoToolsPolicy | undefined,
  ): void {
    if (hadPrevious) {
      this.paseoToolPolicies.set(agentId, previous);
    } else {
      this.paseoToolPolicies.delete(agentId);
    }
  }

  private reloadSession(
    agentId: string,
    overrides?: Partial<AgentSessionConfig>,
    options?: AgentReloadOptions & { requireVoiceSpeak?: boolean },
  ): Promise<{ agent: ManagedAgent; rewind: RewindSettlement }> {
    return this.launchAgent(agentId, () => this.reopenAgentSession(agentId, overrides, options));
  }

  /**
   * Runs one provider launch: create, resume, import, or reopen. Its plugin open takes over the session once
   * `registerSession` admits the agent. A launch that fails before then discards that open, so a session still
   * running keeps its plugin tools.
   */
  private async launchAgent<T>(agentId: string, launch: () => Promise<T>): Promise<T> {
    this.launchingAgents.add(agentId);
    try {
      return await launch();
    } catch (error) {
      this.pluginSessions?.sessionLaunchFailed(agentId);
      if (!this.agents.has(agentId)) {
        this.mcpTokenRegistry.revoke(agentId);
      }
      throw error;
    } finally {
      this.launchingAgents.delete(agentId);
    }
  }

  private async reopenAgentSession(
    agentId: string,
    overrides?: Partial<AgentSessionConfig>,
    options?: AgentReloadOptions & { requireVoiceSpeak?: boolean },
  ): Promise<{ agent: ManagedAgent; rewind: RewindSettlement }> {
    this.assertAcceptingAgentRegistrations();
    this.accountSwitch.assertReloadAdmission(options);
    let existing = this.requireSessionAgent(agentId);
    // Only this exact Goal survives fresh-context replacement. All other callers, including idle
    // unloading and descendant checks, still count active Goals as work.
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
    // An open rewind is judged from the resumed session's history.
    const settleRewind = ((await this.timeline.describe({ agentId }))?.rewind ?? null) !== null;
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
      { env: existing.launchEnv, launching: existing },
    );
    const hadPreviousPaseoToolPolicy = this.paseoToolPolicies.has(agentId);
    const previousPaseoToolPolicy = this.paseoToolPolicies.get(agentId);
    const { launchContext, paseoToolsDelivery } = await this.buildLaunchContext(
      agentId,
      client,
      storedConfig,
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
        approveProjectResources: !existing.internal,
        internal: existing.internal === true,
      },
    );
    let providerLaunchConfig = this.resolveReloadLaunchConfig(
      existing,
      launchConfig,
      launchContext,
      paseoToolsDelivery,
      options,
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
      await this.cancelRunningProviderSubagents(agentId);
      this.clearProviderBackgroundWork(agentId);
      closedExisting = await this.prepareAgentForClosure(
        existing,
        "agent reloaded",
        Boolean(retainedGoal),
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
      this.assertVoiceSpeakSupportIfRequired(session, providerLaunchConfig, launchContext, options);
      this.assertAcceptingAgentRegistrations();
      this.accountSwitch.assertReloadAdmission(options, true);

      if (rehydrateFromDisk) {
        // Wipe the owned history so registration mints a new epoch and hydration re-streams the
        // freshly read provider history.
        await this.timeline.delete({ agentId });
        for (const event of await this.providerSubagents.deleteParent(agentId)) {
          this.publishProviderSubagent(event);
        }
      }

      this.carryGoalAcrossFork(existing, options);
      // Preserve existing labels and timeline during reload.
      handedToRegistration = true;
      const registered = this.registerSession(session, storedConfig, agentId, {
        // Rehydrating already wiped the owned rows; import the provider's replay as the new epoch.
        ...(rehydrateFromDisk ? { importMissingHistory: true } : {}),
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
        lastUsage: options?.accountFork || options?.freshContext ? undefined : preservedLastUsage,
        sessionMetrics: preservedSessionMetrics,
        lastError: preservedLastError,
        lastSettledTurnId: existing.lastSettledTurnId ?? null,
        attention: preservedAttention,
        restoring: true,
        crossHostLocalWorker: existing.crossHostLocalWorker,
        managerContext: options?.managerContextTransition?.context ?? existing.managerContext,
        retainedIdentity: options?.freshContext || options?.accountFork ? existing : undefined,
      });
      const synced = registered.then((snapshot) => {
        this.syncAgentMcpTokenAfterLaunch(agentId, providerLaunchConfig);
        return snapshot;
      });
      const settled = this.handGoalAfterFork(synced, agentId, options);
      return settleRewind
        ? settled.then((snapshot) => this.settleRewindAfterResume(snapshot))
        : settled.then((agent) => ({ agent, rewind: "none" as const }));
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
        existing.lastSettledTurnId = randomUUID();
        this.raiseErrorAttention(existing);
        this.emitState(existing);
      }
      throw error;
    } finally {
      if (options?.freshContext) this.contextRefreshes.delete(agentId);
      this.accountSwitch.finishReloadScopes(agentId, options);
      if (!handedToRegistration) {
        // The closed agent drops its plugin record; a launch that never closed it leaves the rollback to launchAgent.
        if (closedExisting) {
          this.detachPluginTools(agentId);
          this.mcpTokenRegistry.revoke(agentId);
        }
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

  /**
   * The goal belongs to the chat: a native goal on the provider being left is kept as the host's
   * goal, so the next provider carries on with it.
   */
  private carryGoalAcrossFork(existing: ActiveManagedAgent, options?: AgentReloadOptions): void {
    if (!options?.accountFork) return;
    const carried = carriedManagedGoal(existing);
    if (!carried || carried === existing.managedGoal) return;
    existing.managedGoal = carried;
    existing.managedGoalObserved = true;
  }

  private handGoalAfterFork<T>(
    registered: Promise<T>,
    agentId: string,
    options?: AgentReloadOptions,
  ): Promise<T> {
    if (!options?.accountFork) return registered;
    return registered.then(async (agent) => {
      await this.handGoalToNativeProvider(agentId);
      return agent;
    });
  }

  /**
   * A provider that keeps goals natively cannot run the host's goal, so the chat's goal is set
   * on it with the provider's own goal command and the host's copy is dropped. If that fails the
   * host keeps the goal, and it resumes on the next provider that does not keep one itself.
   */
  private async handGoalToNativeProvider(agentId: string): Promise<void> {
    const live = this.agents.get(agentId);
    const goal = live?.managedGoal;
    if (!live || !goal || !hasNativeGoalRuntime(live.runtimeInfo)) return;
    try {
      for (const command of nativeGoalCommands(goal)) {
        const handler = live.session.tryHandleOutOfBand?.(command);
        if (!handler) return;
        await handler.run({ emit: () => undefined });
      }
      if (this.agents.get(agentId) === live && live.managedGoal === goal) {
        live.managedGoal = undefined;
        live.managedGoalObserved = false;
      }
    } catch (error) {
      this.logger.warn({ agentId, err: error }, "agent.goal_native_handoff_failed");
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
          // Reading a stored chat shows it idle, never as one starting up.
          publishWhenReady: true,
          runtimePurpose: "history",
          restartRecovery: storedRestartRecovery(record),
          managerContext: record.managerContext,
        });
      }),
    );
  }

  /**
   * Brings in what the provider's own history adds to the agent's owned history, which is never
   * changed: rows the provider has after the owned conversation are appended as ordinary live rows.
   * A mismatch in the prompt sequence is reported as `diverged` and changes nothing.
   */
  reconcileProviderHistory(agentId: string): Promise<ProviderHistoryReconcile> {
    return this.runLifecycleMutation(agentId, async () => {
      const agent = this.requireSessionAgent(agentId);
      const session = agent.session;
      const history = await this.readProviderHistory(
        agentId,
        session.streamHistory(),
        agent.goalHistoryProofs,
      );
      const canRecoverReply = () =>
        agent.provider === "codex" &&
        agent.session === session &&
        !isStartingOrRunning(agent.lifecycle) &&
        !this.hasInFlightRun(agentId);
      const result = await this.timeline.reconcileProviderHistory({ agentId }, history.entries, {
        replies: canRecoverReply() ? history.replies : undefined,
        canRecoverReply,
        publish: (commits) => {
          for (const commit of commits) {
            this.publishTimelineEvent(agentId, historyEvent(agent.provider, commit), commit);
          }
        },
      });
      this.logger.info({ agentId, result: result.kind }, "agent.provider_history.reconciled");
      if (result.kind === "diverged" || result.kind === "rewind_open") {
        if (result.kind === "diverged") {
          this.logger.warn({ agentId, reason: result.reason }, "agent.provider_history.diverged");
        }
        return result;
      }
      if (result.kind === "unchanged") {
        if (history.sessionMetrics !== undefined) {
          agent.sessionMetrics = history.sessionMetrics;
          this.emitState(agent);
        }
        return result;
      }
      if (result.kind === "unpublished") {
        this.logger.error({ err: result.error, agentId }, "Failed to publish provider history");
      }
      await this.applyProviderSubagentHistory(agentId, history.subagents, { dispatch: true });
      if (history.sessionMetrics !== undefined) {
        agent.sessionMetrics = history.sessionMetrics;
      }
      this.touchUpdatedAt(agent);
      this.emitState(agent);
      return { kind: "appended" };
    });
  }

  /** Whether the timeline holds the agent's history, so reads need no provider session. */
  async hasStoredHistory(agentId: string): Promise<boolean> {
    return (await this.timeline.describe({ agentId })) !== null;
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

  isGuestTurn(agentId: string): boolean {
    return this.workspaceShare?.isGuestTurn(agentId) === true;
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
    admission?: PersonSwitchOptions,
  ): Promise<void> {
    return this.accountSwitch.switchAgentDirectKey(agentId, provider, modelId, admission);
  }

  async continueOnProvider(
    agentId: string,
    target: { provider: string; model?: string },
    admission?: PersonSwitchOptions,
  ): Promise<void> {
    return this.accountSwitch.continueOnProvider(agentId, target, admission);
  }

  async continueOnRouting(
    agentId: string,
    start: RoutingStart,
    admission?: PersonSwitchOptions & Pick<AgentReloadOptions, "routingEntryBlocked">,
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

  limitsHelperFreedom(): boolean {
    return this.agentProtections?.().limitHelperFreedom ?? true;
  }

  getRoutingModeCeiling(agentId: string): number | undefined {
    return this.accountSwitch.getRoutingModeCeiling(agentId);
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
  /** Set by the host when the agent limit can hold a new chat's first prompt. */
  holdInitialPrompt: InitialPromptHold | undefined;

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
      agent.labels["amble.keys.autoFailover"] === "true" &&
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
      get timeline() {
        return manager.timeline;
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
      mayApplyOwnedRoutingEntry: (agent) =>
        manager.isOwnerHeld(agent.owner) && !manager.workspaceShare?.isShared(agent.id),
      reloadAgentSession: (agentId, overrides, options) =>
        manager.reloadAgentSession(agentId, overrides, options),
      reopenAgent: async (agentId) => {
        await ensureAgentLoaded(agentId, {
          agentManager: manager,
          agentStorage: manager.requireRegistry(),
          logger: manager.logger,
        });
        return manager.requireSessionAgent(agentId);
      },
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
      continueAgent: async (agentId, prompt, options) => {
        await manager.runAgent(agentId, prompt, options);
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
    paseoToolsDelivery: AmbleToolsDelivery,
    options?: { requireVoiceSpeak?: boolean },
  ): AgentSessionConfig {
    const providerLaunchConfig = this.resolveProviderLaunchConfig(
      launchConfig,
      launchContext,
      paseoToolsDelivery,
      existing.owner,
    );
    const mcpServers = stripInternalAmbleMcpServer(providerLaunchConfig).mcpServers ?? {};
    if (
      Object.keys(mcpServers).length > 0 &&
      existing.session.capabilities.supportsMcpServers !== true &&
      // A history session reports read-only capabilities; the reopened session is checked below.
      !this.historySessions.has(existing.session)
    ) {
      throw this.unsupportedMcpError(providerLaunchConfig, launchContext);
    }
    // A voice-only reload must not land on a session that cannot speak.
    this.assertVoiceSpeakSupportIfRequired(
      existing.session,
      providerLaunchConfig,
      launchContext,
      options,
    );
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
      (agent.lifecycle === "idle" || agent.lifecycle === "error") &&
      !agent.internal &&
      agent.activeForegroundTurnId === null &&
      !this.runs.hasRun(agent.id) &&
      !this.providerSwitchReservations.has(agent.id) &&
      !agent.pendingTurnClaim &&
      agent.pendingPermissions.size === 0 &&
      agent.inFlightPermissionResponses.size === 0 &&
      (this.collectingRuntimes.has(agent.id) || !this.lifecycleMutationTails.has(agent.id)) &&
      !this.foregroundMutationTails.has(agent.id) &&
      !this.replacementMutationTails.has(agent.id) &&
      !this.sessionEventTails.has(agent.id) &&
      !this.runningProviderSubagents.has(agent.id)
    );
  }

  private abortImageValidations(agentId: string): void {
    for (const controller of this.imageValidations.get(agentId) ?? []) controller.abort();
    this.releaseImageInputs(agentId);
  }

  closeAgent(agentId: string, options?: { keepTerminals?: boolean }): Promise<void> {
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
      if (!options?.keepTerminals) await this.disposeClosedOrArchivedAgent(agentId);
      await this.evictClosedAgentTimeline(agentId);
      this.currentTurnRows.delete(agentId);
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

  /**
   * Called inside the lifecycle lane, only after a normal runtime closure. Rows live in SQLite and
   * the backend keeps no resident projection, so a closed agent holds nothing to release; the
   * counters stay in the metrics as diagnostics and report no evictions.
   */
  private evictClosedAgentTimeline(agentId: string): void {
    if (this.agents.has(agentId)) return;
    this.timelineGuarantees.markLoaded(agentId, false);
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
    await this.cancelRunningProviderSubagents(agentId);
    // close() drops the session's subscribers before the provider could report an empty list.
    this.clearProviderBackgroundWork(agentId);
    const closedAgent = await this.prepareAgentForClosure(agent, "agent closed");
    // An explicit close is a cancellation: nothing should resume it after a restart.
    if (this.acceptingAgentRegistrations) closedAgent.restartRecovery = undefined;

    let persistError: unknown;
    try {
      await this.persistSnapshot(closedAgent);
    } catch (error) {
      persistError = error;
    }
    this.detachPluginTools(agentId);
    this.mcpTokenRegistry.revoke(agentId);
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

  /**
   * Closing a runtime stops the children it reported running. A child it never reported keeps its
   * last reported status: nothing this daemon observed says how it ended.
   */
  private async cancelRunningProviderSubagents(parentAgentId: string): Promise<void> {
    const running = this.runningProviderSubagents.get(parentAgentId);
    this.runningProviderSubagents.delete(parentAgentId);
    if (!running?.size) return;
    for (const subagent of await this.providerSubagents.list(parentAgentId, {
      ids: running,
    })) {
      const event = await this.providerSubagents.apply(parentAgentId, subagent.provider, {
        type: "upsert",
        id: subagent.id,
        status: "canceled",
      });
      if (event) this.publishProviderSubagent(event);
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
      Boolean(candidate.pendingTurnClaim) ||
      candidate.pendingPermissions.size > 0 ||
      candidate.inFlightPermissionResponses.size > 0 ||
      this.systemNotifications.hasPending(candidate.id) ||
      this.imageValidations.has(candidate.id) ||
      this.foregroundMutationTails.has(candidate.id) ||
      (this.runningProviderSubagents.get(candidate.id)?.size ?? 0) > 0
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
      if (readBotAgentDescriptor(labels)) return true;
      current = getParentAgentIdFromLabels(labels);
    }
    return false;
  }

  beginAgentArchive(agentId: string): () => void {
    return this.awaitedAgents?.beginAgentArchive?.(agentId) ?? (() => undefined);
  }

  /** Captures whether an agent currently has active work before archive/delete tears it down. */
  capturePreClosureActiveState(agentId: string): {
    wasActive: boolean;
    hasQueuedMessageFrom: (subscriberAgentId: string) => boolean;
  } {
    const hasOwnNonQueueWork =
      this.hasInFlightRun(agentId) ||
      this.getAgentWaitingOn(agentId) > 0 ||
      this.hasPendingWakeup(agentId) ||
      this.hasPendingPermissions(agentId);
    const pendingSources = this.archivedQueueBoundary?.pendingSources?.(agentId) ?? [];
    const pendingIdCount = this.archivedQueueBoundary?.pendingIds(agentId).length ?? 0;
    const hasAnyQueue = pendingSources.length > 0 || pendingIdCount > 0;
    const queuedMessageSenders = new Set<string>();
    for (const source of pendingSources) {
      if (source?.kind === "agent-message") {
        queuedMessageSenders.add(source.agentId);
      }
    }
    return {
      wasActive: hasOwnNonQueueWork || hasAnyQueue,
      hasQueuedMessageFrom: (subscriberAgentId: string) =>
        queuedMessageSenders.has(subscriberAgentId),
    };
  }

  async archiveAgent(
    agentId: string,
    archivedAt?: string,
    options?: { actorAgentId?: string },
  ): Promise<{ archivedAt: string }> {
    this.accountSwitch.retireAccountContinuation(agentId);
    return this.runAgentArchive(agentId, archivedAt, () =>
      this.archiveAgentUnlocked(agentId, archivedAt, options),
    );
  }

  async archiveAgentForClient(
    agentId: string,
    options?: { actorAgentId?: string },
  ): Promise<{ archivedAt: string }> {
    return this.runAgentArchive(agentId, undefined, async () => {
      const preClosure = this.capturePreClosureActiveState(agentId);
      const releaseArchiveGuard = this.awaitedAgents?.beginAgentArchive?.(agentId);
      try {
        if (this.getAgent(agentId)) {
          if (this.hasInFlightRun(agentId)) await this.cancelAgentRun(agentId);
          await this.clearAgentAttentionUnlocked(agentId).catch(() => undefined);
        }
        return await this.archiveAgentUnlocked(agentId, undefined, {
          ...options,
          preClosure,
        });
      } finally {
        releaseArchiveGuard?.();
      }
    });
  }

  private async runAgentArchive(
    agentId: string,
    requestedArchivedAt: string | undefined,
    archive: () => Promise<{ archivedAt: string }>,
  ): Promise<{ archivedAt: string }> {
    const current = this.lifecycleMutationTails.get(agentId)?.archive;
    if (current && current.requestedArchivedAt === requestedArchivedAt) return current.result;

    // Only consecutive archives share a result. The timestamp is visible before
    // the child cascade finishes, so duplicates must also wait for that outcome.
    const { result, tail } = this.enqueueLifecycleMutation(agentId, archive);
    tail.archive = { requestedArchivedAt, result };
    return result;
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
        if (pruned > 0 && (await this.timeline.describe({ agentId: record.id }))) {
          this.agentStreamCoalescer.flushFor(record.id);
          const rows = await this.timeline.readRows({ agentId: record.id });
          const rewritten = rows.map((row) =>
            row.item.type === "user_message"
              ? { ...row, item: archive.enrich(record.id, row.item) }
              : row,
          );
          if (rewritten.some((row, index) => row.item !== rows[index].item)) {
            // Replacing the history under a new epoch retires every cursor that held the old one.
            const head = await this.timeline.create(
              { agentId: record.id },
              { rows: rewritten, epoch: randomUUID() },
            );
            this.timelineGuarantees.reset(
              record.id,
              rewritten.map((row) => row.item),
              head.seq,
            );
            this.dispatch({
              type: "timeline_replacement",
              agentId: record.id,
              epoch: head.epoch,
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
    options?: {
      actorAgentId?: string;
      preClosure?: {
        wasActive: boolean;
        hasQueuedMessageFrom: (subscriberAgentId: string) => boolean;
      };
    },
  ): Promise<{ archivedAt: string }> {
    const preClosure = options?.preClosure ?? this.capturePreClosureActiveState(agentId);
    const agent = this.agents.get(agentId);
    if (!agent) {
      // A concurrent archive or runtime close may have retired or unloaded the live entry
      // while this call waited behind it in the agent's lifecycle lane.
      const retiredInternal = this.getRetiredInternalAgent(agentId);
      if (retiredInternal) {
        return { archivedAt: retiredInternal.record.archivedAt };
      }
      if (this.registry) {
        const stored = await this.registry.get(agentId);
        if (stored) {
          if (stored.archivedAt) {
            return { archivedAt: stored.archivedAt };
          }
          const archived = await this.archiveSnapshotUnlocked(
            agentId,
            requestedArchivedAt ?? new Date().toISOString(),
            { actorAgentId: options?.actorAgentId, preClosure },
          );
          if (!archived.archivedAt) {
            throw new Error(`Agent missing archivedAt after archive: ${agentId}`);
          }
          return { archivedAt: archived.archivedAt };
        }
      }
      validateAgentId(agentId, "archiveAgent");
      throw new Error(`Unknown agent '${agentId}'`);
    }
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
      await this.disposeClosedOrArchivedAgent(agentId);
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

    const archivedRecord = await this.markRecordArchived(stored, requestedArchivedAt, {
      actorAgentId: options?.actorAgentId,
      preClosure,
    });
    const { archivedAt } = archivedRecord;
    agent.updatedAt = new Date(archivedRecord.updatedAt);
    await this.closeAgentRuntime(agentId);
    await this.syncNativeArchiveState(stored, "archive");
    // The history and provider children stay: an archived chat reads them without its provider.
    this.currentTurnRows.delete(agentId);
    this.paseoToolPolicies.delete(agentId);

    await this.cascadeArchiveChildren(archivedRecord);
    this.runs.discardAgentHistory(agentId);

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
    options?: {
      actorAgentId?: string;
      preClosure?: {
        wasActive: boolean;
        hasQueuedMessageFrom: (subscriberAgentId: string) => boolean;
      };
    },
  ): Promise<ArchivedStoredAgentRecord> {
    const preClosure = options?.preClosure ?? this.capturePreClosureActiveState(record.id);
    const archivedRecord = await this.persistArchivedRecord(record, {
      archivedAt: record.archivedAt ?? archivedAt,
      updatedAt: archivedAt,
    });

    if (this.agents.has(record.id)) {
      this.notifyAgentState(record.id);
    } else if (!archivedRecord.internal) {
      this.dispatchStoredAgentState(archivedRecord);
    }

    await this.fireAgentArchived(record.id, {
      actorAgentId: options?.actorAgentId,
      title: archivedRecord.title,
      wasActive: preClosure.wasActive,
      hasQueuedMessageFrom: preClosure.hasQueuedMessageFrom,
    });

    return archivedRecord;
  }

  private async persistArchivedRecord(
    record: StoredAgentRecord,
    options: { archivedAt: string; updatedAt: string },
  ): Promise<ArchivedStoredAgentRecord> {
    const pendingIds = this.archivedQueueBoundary?.pendingIds(record.id);
    const { restartRecovery: _restartRecovery, ...archivedRecord } = buildArchivedAgentRecord(
      record,
      { ...options, ...(pendingIds?.length ? { archivedQueueIds: pendingIds } : {}) },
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

  private async fireAgentArchived(agentId: string, context?: AgentArchivedContext): Promise<void> {
    const boundary = this.archivedQueueBoundary;
    if (boundary) {
      let cleared = false;
      let unclearedIds: readonly string[] = [];
      try {
        const result = await boundary.clearArchived(
          agentId,
          context?.actorAgentId || context?.title !== undefined
            ? {
                ...(context?.actorAgentId ? { actorAgentId: context.actorAgentId } : {}),
                ...(context?.title !== undefined ? { recipientTitle: context.title } : {}),
              }
            : undefined,
        );
        cleared = result.cleared;
        if (!result.cleared) unclearedIds = result.unclearedIds;
      } catch (error) {
        this.logger.warn({ err: error, agentId }, "Could not clear archived agent's queue");
      }
      if (this.registry) {
        try {
          if (cleared) {
            await this.registry.setArchivedQueueIds(agentId, undefined);
          } else if (unclearedIds.length) {
            await this.registry.setArchivedQueueIds(agentId, unclearedIds, { mode: "merge" });
          }
        } catch (error) {
          this.logger.warn({ err: error, agentId }, "Could not persist archived queue ids");
        }
      }
    }
    await this.emitAgentLifecycle({ type: "archived", agentId });
    await this.disposeClosedOrArchivedAgent(agentId);
    const callback = this.onAgentArchived;
    if (!callback) {
      return;
    }
    try {
      await callback(agentId, context);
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
        policyAnsweredPermissions: new Set(),
        pendingTurnClaim: null,
        activeForegroundTurnId: null,
        activeTurnId: null,
        activeTurnStartedAt: null,
        foregroundTurnWaiters: new Set(),
        finalizedForegroundTurnIds: new Set(),
        unsubscribeSession: null,
        persistence: record.persistence ?? null,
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

  /**
   * Rejects a legacy settings mutation (no `expectedProvider`) that arrives while a provider
   * switch is in flight so edits for the departing provider cannot land on the target session.
   */
  assertSettingsMutationAllowedDuringSwitch(
    agentId: string,
    options?: { expectedProvider?: AgentProvider },
  ): void {
    if (!options?.expectedProvider && this.hasActiveProviderSwitch(agentId)) {
      throw new Error(
        `Cannot update settings while agent ${agentId} is switching providers without specifying expectedProvider`,
      );
    }
  }

  async setAgentMode(
    agentId: string,
    modeId: string,
    actor: ModeChangeActor,
    options?: { expectedProvider?: AgentProvider },
  ): Promise<AgentProviderNotice | null> {
    this.assertSettingsMutationAllowedDuringSwitch(agentId, options);
    if (!modeId.trim()) throw new AgentModeUnavailableError("Mode ID cannot be empty");
    if (!(await ambleCeilingLifted(actor, agentId)))
      assertActorMayChangeMode(actor, this, agentId, modeId);
    await this.assertPreapprovedOnlyKept(agentId, { modeId });
    return this.runLifecycleMutation(agentId, () =>
      this.withLiveInteractiveSessionUnlocked(
        agentId,
        async (agent) => {
          let notice: AgentProviderNotice | null;
          try {
            notice = (await agent.session.setMode(modeId)) ?? null;
          } catch (error) {
            // The provider refused the mode. A loaded session that has no such mode never will.
            if (!isStaleProviderSessionError(error)) {
              assertModeListed({ agent, modeId, cause: error });
            }
            throw error;
          }
          await this.drainSessionEvents(agentId);
          const currentMode = (await agent.session.getCurrentMode()) ?? modeId;
          agent.config.modeId = currentMode ?? undefined;
          agent.currentModeId = currentMode;
          // Update runtimeInfo to reflect the new mode
          if (agent.runtimeInfo) {
            agent.runtimeInfo = { ...agent.runtimeInfo, modeId: currentMode };
          }
          this.refreshSessionPersistence(agent);
          this.touchUpdatedAt(agent);
          this.emitState(agent);
          return notice;
        },
        options,
      ),
    );
  }

  async setAgentModel(
    agentId: string,
    modelId: string | null,
    options?: { expectedProvider?: AgentProvider },
  ): Promise<void> {
    this.assertSettingsMutationAllowedDuringSwitch(agentId, options);
    return this.runLifecycleMutation(agentId, () =>
      this.withLiveInteractiveSessionUnlocked(
        agentId,
        async (agent) => {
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
        },
        options,
      ),
    );
  }

  /**
   * A person's own model choice for a chat. When the chat's last turn failed, the new model carries
   * the request on; a finished chat only changes model.
   */
  async chooseAgentModel(
    agentId: string,
    modelId: string | null,
    options?: { expectedProvider?: AgentProvider; resumeCutOffTurn?: AgentRunOptions },
  ): Promise<void> {
    const { resumeCutOffTurn, ...mutation } = options ?? {};
    const before = this.getAgent(agentId);
    const previous = before?.runtimeInfo?.model ?? before?.config.model ?? null;
    const changed = Boolean(modelId) && modelId !== previous;
    await this.accountSwitch.moveThenCarryOn(
      agentId,
      changed ? resumeCutOffTurn : undefined,
      async (cutOff) => {
        await this.setAgentModel(agentId, modelId, mutation);
        if (!cutOff) return false;
        await this.appendTimelineItem(agentId, {
          type: "notification",
          level: "info",
          message: "Model changed. Picking up the interrupted work.",
        });
        return true;
      },
    );
  }

  async setAgentThinkingOption(
    agentId: string,
    thinkingOptionId: string | null,
    options?: { expectedProvider?: AgentProvider },
  ): Promise<AgentProviderNotice | null> {
    this.assertSettingsMutationAllowedDuringSwitch(agentId, options);
    return this.runLifecycleMutation(agentId, () =>
      this.withLiveInteractiveSessionUnlocked(
        agentId,
        async (agent) => {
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
        },
        options,
      ),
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
    options?: { expectedProvider?: AgentProvider },
  ): Promise<void> {
    this.assertSettingsMutationAllowedDuringSwitch(agentId, options);
    for (const [key, value] of Object.entries(requested)) {
      if (!(await ambleCeilingLifted(actor, agentId)))
        assertActorMayChangeFeature(actor, this, agentId, key, value);
      await this.assertPreapprovedOnlyKept(agentId, { featureId: key, value });
    }
    return this.runLifecycleMutation(agentId, () =>
      this.withLiveInteractiveSessionUnlocked(
        agentId,
        async (agent) => {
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
                  message:
                    "cannot change on a running session; it applies when the agent is opened",
                })),
              );
            }
            const set = Object.fromEntries(
              Object.entries(patch).filter(([, value]) => value != null),
            );
            const resolved = this.effectiveOptionsFor(agent.provider, set);
            sent = Object.fromEntries(
              Object.keys(patch).map((key) => [key, resolved[key] ?? null]),
            );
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
        },
        options,
      ),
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
      labels["amble.keys.autoFailover"] === "false" ||
      Object.hasOwn(labels, "amble.keys.selection") ||
      Object.hasOwn(labels, "amble.keys.order")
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
        patch["amble.keys.selection"] = JSON.stringify(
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
        await this.applyStoredPatch(liveAgent, () => ({
          metadata: applyRecordPatch<JsonValue>(liveAgent.metadata, patch),
        }));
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
      await this.applyStoredPatch(liveAgent, () => ({
        labels: applyRecordPatch(liveAgent.labels, withBothLabelNames(patch)),
      }));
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
      ...(patch.labels
        ? { labels: applyRecordPatch(record.labels, withBothLabelNames(patch.labels)) }
        : {}),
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
      const hasParentServer = Boolean(liveAgent.labels[PARENT_SERVER_ID_LABEL]);
      if (!previousParentAgentId && !hasParentServer) {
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
      await this.fireAgentDetached(agentId);
      return { record, live: true, previousParentAgentId };
    }

    const record = await registry.get(agentId);
    if (!record) {
      throw new Error(`Agent not found: ${agentId}`);
    }
    const previousParentAgentId = getParentAgentIdFromLabels(record.labels);
    const hasParentServer = Boolean(record.labels?.[PARENT_SERVER_ID_LABEL]);
    if (!previousParentAgentId && !hasParentServer) {
      return { record, live: false, previousParentAgentId: null };
    }

    const result = await this.writeLabels(agentId, detachedAgentLabelPatch(record.labels));
    if (!result.record) {
      throw new Error(`Agent not found in storage after detach: ${agentId}`);
    }
    await this.fireAgentDetached(agentId);
    return { record: result.record, live: false, previousParentAgentId };
  }

  private async fireAgentDetached(agentId: string): Promise<void> {
    if (!this.onAgentDetached) return;
    try {
      await this.onAgentDetached(agentId);
    } catch (error) {
      this.logger.warn({ err: error, agentId }, "onAgentDetached callback failed");
    }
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
  async raiseBotResponsibilityAttention(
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
    if (this.agents.get(agentId) !== original) throw new Error("BOT_RESPONSIBILITY_STALE");
    const key =
      "lyre.bots.attention." + createHash("sha256").update(input.responsibilityId).digest("hex");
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
        throw new Error("BOT_RESPONSIBILITY_STALE");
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
    if (this.agents.get(agentId) !== original) throw new Error("BOT_RESPONSIBILITY_STALE");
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

  async archiveSnapshot(
    agentId: string,
    archivedAt: string,
    options?: { actorAgentId?: string },
  ): Promise<StoredAgentRecord> {
    return this.runLifecycleMutation(agentId, () =>
      this.archiveSnapshotUnlocked(agentId, archivedAt, options),
    );
  }

  private async archiveSnapshotUnlocked(
    agentId: string,
    archivedAt: string,
    options?: {
      actorAgentId?: string;
      preClosure?: {
        wasActive: boolean;
        hasQueuedMessageFrom: (subscriberAgentId: string) => boolean;
      };
    },
  ): Promise<StoredAgentRecord> {
    const registry = this.requireRegistry();
    // A stored-only archive can have waited behind a persisted resume. Reuse the
    // live archive transition so its newly acquired runtime is closed as well.
    if (this.agents.has(agentId)) {
      await this.archiveAgentUnlocked(agentId, archivedAt, options);
      const archivedRecord = await registry.get(agentId);
      if (!archivedRecord) throw new Error(`Agent not found: ${agentId}`);
      return archivedRecord;
    }

    const record = await registry.get(agentId);
    if (!record) {
      throw new Error(`Agent not found: ${agentId}`);
    }
    const preClosure = options?.preClosure ?? this.capturePreClosureActiveState(agentId);

    // Archiving is the agent's latest change, as markRecordArchived records it for a loaded agent.
    const nextRecord = await this.persistArchivedRecord(record, {
      archivedAt,
      updatedAt: archivedAt,
    });

    await this.syncNativeArchiveState(record, "archive");

    this.paseoToolPolicies.delete(agentId);
    this.detachPluginTools(agentId);
    this.mcpTokenRegistry.revoke(agentId);
    if (!nextRecord.internal) this.dispatchStoredAgentState(nextRecord);

    await this.fireAgentArchived(agentId, {
      actorAgentId: options?.actorAgentId,
      title: nextRecord.title,
      wasActive: preClosure.wasActive,
      hasQueuedMessageFrom: preClosure.hasQueuedMessageFrom,
    });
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
      await this.syncNativeArchiveState(record, "restore");

      nextRecord = {
        ...record,
        ...(updates?.workspaceId ? { workspaceId: updates.workspaceId } : {}),
        ...(updates?.labels
          ? { labels: applyRecordPatch(record.labels, withBothLabelNames(updates.labels)) }
          : {}),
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
    await this.emitAgentLifecycle({ type: "unarchived", agentId });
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

  /**
   * Replaces the prompt and tool policy kept for a closed agent, so its next open starts from them.
   * A reload that fails after closing the old session leaves the agent closed with the config it had
   * before the reload. A live agent is left alone: its config is the one its session runs with.
   */
  async rewriteClosedAgentConfig(options: {
    agentId: string;
    config: Pick<AgentSessionConfig, "systemPrompt" | "toolPolicy">;
  }): Promise<void> {
    const { agentId, config } = options;
    await this.runLifecycleMutation(agentId, async () => {
      if (this.agents.has(agentId)) return;
      const registry = this.requireRegistry();
      const record = await registry.get(agentId);
      if (!record) return;
      const { systemPrompt: _systemPrompt, toolPolicy: _toolPolicy, ...rest } = record.config ?? {};
      await registry.upsert({
        ...record,
        config: {
          ...rest,
          ...(config.systemPrompt ? { systemPrompt: config.systemPrompt } : {}),
          ...(config.toolPolicy ? { toolPolicy: structuredClone(config.toolPolicy) } : {}),
        },
      });
    });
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
    if (updates.labels) {
      for (const listener of this.labelWriteListeners) listener(agentId, updates.labels);
      if (closesChatLabels(updates.labels)) {
        await this.emitAgentLifecycle({ type: "closed", agentId });
      }
    }
  }

  private noteChatVisibilityDemand(agentId: string, labels?: Record<string, string>): void {
    if (
      labels &&
      Object.keys(labels).some(
        (key) => key === "amble.chat.visibility" || key.startsWith("amble.open-agent-tab."),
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

    const record = await this.writeStoredMetadata(agentId, updates);
    if (!record.internal) this.dispatchStoredAgentState(record);
  }

  private async runLifecycleMutation<T>(agentId: string, mutation: () => Promise<T>): Promise<T> {
    return this.enqueueLifecycleMutation(agentId, mutation).result;
  }

  private enqueueLifecycleMutation<T>(
    agentId: string,
    mutation: () => Promise<T>,
  ): { result: Promise<T>; tail: LifecycleMutationTail } {
    // Parent cascade classifies a child inside the same lane used by open-tab
    // label writes, so a received ownership update cannot be overtaken.
    const previous = this.lifecycleMutationTails.get(agentId)?.settled ?? Promise.resolve();
    const result = previous.then(mutation);
    const tail: LifecycleMutationTail = {
      settled: result.then(
        () => undefined,
        () => undefined,
      ),
    };
    this.lifecycleMutationTails.set(agentId, tail);
    void tail.settled.finally(() => {
      if (this.lifecycleMutationTails.get(agentId) === tail) {
        this.lifecycleMutationTails.delete(agentId);
      }
    });
    return { result, tail };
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
    let stoppedEarly: true | undefined;

    for await (const event of events) {
      if (event.type === "timeline") {
        timeline.push(event.item);
      } else if (event.type === "turn_completed") {
        usage = event.usage;
        stoppedEarly = event[turnStoppedEarly];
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
      ...(stoppedEarly ? { stoppedEarly } : {}),
    };
  }

  /**
   * Try to run a prompt out-of-band — i.e. without allocating a foreground turn
   * and without canceling any active turn. Returns true when the session
   * accepted the prompt as a side-effect command (e.g. /goal pause). Events
   * emitted by the handler flow through dispatchStream so they persist and
   * broadcast like normal timeline events.
   */
  async setAgentGoalObjective(
    agentId: string,
    input: AgentGoalEdit,
    assertCanChange: () => Promise<void>,
  ): Promise<void> {
    await assertCanChange();
    const agent = await this.ensureInteractiveSession(agentId);
    await assertCanChange();
    // Native goals belong to their provider's own thread; only the managed goal can be edited here.
    if (!agent.managedGoal || hasNativeGoalRuntime(agent.runtimeInfo) || agent.nativeGoalCommands)
      throw new Error("AGENT_GOAL_EDIT_UNSUPPORTED");
    await this.managedGoals.editObjective(agentId, input, assertCanChange);
  }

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
    onAccepted?: () => boolean | void | Promise<boolean | void>,
  ): Promise<boolean> {
    // Stopping commands must stay reachable while cloud or Bot admission is closed.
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
    onAccepted?: () => boolean | void | Promise<boolean | void>,
  ): Promise<boolean> {
    if (!stopping) await this.botTurnAdmission?.assertRunning(agentId);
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
    if (onAccepted) {
      const admitted = await onAccepted();
      if (admitted === false) {
        return false;
      }
    }
    this.touchUpdatedAt(agent);
    if (options?.clientMessageId) {
      await this.recordSubmittedPrompt(agent, prompt, options.clientMessageId, "accepted", {
        taskMode: options.taskMode,
        uploadedImages: options.uploadedImages,
        uploadedImagesByMessageId: options.uploadedImagesByMessageId,
        submittedAttachments: options.submittedAttachments,
      });
      this.emitState(agent);
    }
    const scope: TimelineScope = { agentId: agent.id };
    const dispatch = (event: AgentStreamEvent): void => {
      // Persist timeline items so they show up in fetchAgentTimeline; broadcast
      // for live subscribers. Other event types are broadcast only, after the
      // timeline items emitted before them.
      if (event.type === "timeline") {
        this.touchUpdatedAt(agent);
        const write = this.timeline
          .ingest(
            scope,
            { item: event.item, provider: event.provider },
            { publish: (commit) => this.publishTimelineEvent(agent.id, event, commit) },
          )
          .then((result) => this.reportUnpublished(agent.id, result));
        this.trackTimelineWrite(agent.id, write);
        return;
      }
      const timestamp = new Date().toISOString();
      const publish = (async () => {
        await this.timeline.settled(scope);
        this.dispatchStream(agent.id, event, { timestamp });
      })();
      this.trackTimelineWrite(agent.id, publish);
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
      if (agentMessage?.source && handler.settlesOnReturn) {
        await this.timeline.settled(scope);
        if (agent.lifecycle === "idle" && !agent.activeForegroundTurnId) {
          this.dispatch({ type: "out_of_band_completed", agentId, commandId: randomUUID() });
        }
      }
    });
    return true;
  }

  private async findOutOfBandRecipient(agentId: string): Promise<ActiveManagedAgent | null> {
    const live = this.agents.get(agentId);
    if (
      live?.session &&
      this.hasUsableResidentRuntime(agentId) &&
      !this.historySessions.has(live.session)
    ) {
      return live;
    }
    if (!this.hasUsableResidentRuntime(agentId)) {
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
  ): Promise<{ seq: number; epoch: string; retirementCount: number }> {
    const id = validateAgentId(agentId, "appendTimelineItem");
    return this.runLifecycleMutation(id, () => this.appendTimelineItemUnlocked(id, item));
  }

  /**
   * The record of an unloaded agent that may still receive `item`. Plugin items always can. A
   * notification (a skipped scheduled run) only joins a saved conversation: starting a timeline
   * here would stop the provider's history from being loaded on resume.
   */
  private async storedAgentAcceptingItem(agentId: string, item: AgentTimelineItem) {
    if (item.type !== "plugin" && item.type !== "notification") return null;
    if (item.type === "notification" && !(await this.timeline.describe({ agentId }))) return null;
    return this.registry?.get(agentId);
  }

  private async appendTimelineItemUnlocked(agentId: string, item: AgentTimelineItem) {
    const agent = this.agents.get(agentId);
    const stored = !agent ? await this.storedAgentAcceptingItem(agentId, item) : null;
    const provider = agent?.provider ?? stored?.provider;
    if (!provider || stored?.archivedAt || stored?.internal) {
      throw new Error(`Unknown agent '${agentId}'`);
    }
    item = limitAgentTimelineItemContent(item);
    if (agent) this.touchUpdatedAt(agent);
    const event: AgentStreamEvent = { type: "timeline", item, provider };
    const result = await this.timeline.ingest(
      { agentId },
      { item, provider },
      { publish: (commit) => this.publishTimelineEvent(agentId, event, commit) },
    );
    if (result.kind === "dropped") {
      throw new Error("Timeline item belongs to a rewound turn");
    }
    this.reportUnpublished(agentId, result);
    if (agent) this.rememberTurnRow(agentId, result.row);
    if (agent) {
      await this.persistSnapshot(agent);
    } else if (stored) {
      const updated = await this.writeStoredMetadata(agentId, {});
      this.dispatchStoredAgentState(updated);
    }
    return { seq: result.row.seq, epoch: result.epoch, retirementCount: result.retirementCount };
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

  private async maybeAttachEmptySegmentHandoff(
    agent: ActiveManagedAgent,
    prompt: AgentPromptInput,
  ): Promise<AgentPromptInput> {
    if (promptHasChatHistoryAttachment(prompt)) return prompt;
    const scope: TimelineScope = { agentId: agent.id };
    const head = await this.timeline.describe(scope);
    if (!head || head.activeSegmentStartSeq <= 0) return prompt;
    const { rows: promptRows } = await this.timeline.readPrompts(scope);
    const hasAcceptedSegmentPrompt = promptRows.some(
      (row) =>
        row.seqStart > head.activeSegmentStartSeq &&
        (!row.rejected || row.providerMessageId !== undefined),
    );
    if (hasAcceptedSegmentPrompt) return prompt;

    const history = await this.readSwitchHandoffRows(scope, {
      epoch: head.epoch,
      seq: head.activeSegmentStartSeq,
    });
    const markerPage = await this.timeline.fetch(scope, {
      direction: "before",
      cursor: { epoch: head.epoch, seq: head.activeSegmentStartSeq + 1 },
      limit: 1,
    });
    const markerRow = markerPage.rows.find((r) => r.seqStart === head.activeSegmentStartSeq);
    const fromProvider =
      markerRow?.item.type === "provider_switch" ? markerRow.item.fromProvider : agent.provider;
    const stored = this.registry ? await this.registry.get(agent.id) : null;
    const handoff = buildProviderSwitchHandoff({
      rows: history.rows,
      hasOlder: history.hasOlder,
      fromProvider,
      toProvider: agent.provider,
      agentTitle: stored?.title ?? agent.config.title ?? null,
      cwd: agent.cwd,
    });
    return prependHandoffAttachment(prompt, handoff.attachment);
  }

  private trackPendingSubmittedPrompt(
    options: AgentRunOptions | undefined,
    effectivePrompt: AgentPromptInput,
  ): void {
    if (!options?.clientMessageId) return;
    this.pendingSubmittedPrompts.set(options.clientMessageId, {
      displayText: submittedPromptText(effectivePrompt),
      providerPromptText: renderProviderPromptText(effectivePrompt),
    });
  }

  private clearPendingSubmittedPrompt(options: AgentRunOptions | undefined): void {
    if (options?.clientMessageId) {
      this.pendingSubmittedPrompts.delete(options.clientMessageId);
    }
  }

  private async startPendingForegroundTurn(params: {
    agent: ActiveManagedAgent;
    agentId: string;
    pendingRun: PendingForegroundRun;
    prompt: AgentPromptInput;
    options?: AgentPromptSubmissionOptions;
    accountContinuation?: AccountContinuation;
    promptStart?: ForegroundPromptStart;
  }): Promise<{ turnId: string; effectivePrompt: AgentPromptInput } | null> {
    this.cloudRuntimeAdmissionGuard?.();
    const { agent, agentId, pendingRun, prompt, options, promptStart } = params;
    if (promptStart?.admit?.() === false) {
      this.runs.settleForegroundRun(agentId, pendingRun.token);
      return null;
    }
    const attempt: { providerTurnAttempted: boolean; harness?: { finalize?(): unknown } } = {
      providerTurnAttempted: false,
    };
    let effectivePrompt = prompt;
    try {
      // A rewind still open from an earlier failure must settle before the conversation moves on.
      await this.settleOpenRewind(agent, { judge: false });
      // Every way of starting paid work reserves its turn here: chats, schedules, Bots, channels
      // and agent messages. Steering an already running turn starts none.
      const spendCheck = this.spendRefusal?.(agentId);
      const spendRefused = spendCheck ? await spendCheck : null;
      if (spendRefused) throw new Error(spendRefused);
      effectivePrompt = await this.maybeAttachEmptySegmentHandoff(agent, prompt);
      this.trackPendingSubmittedPrompt(options, effectivePrompt);
      const admitted = { ...params, prompt: effectivePrompt };
      const validated = hasPromptImages(effectivePrompt)
        ? await this.validateImagePrompt(effectivePrompt, options, agentId)
        : effectivePrompt;
      if (pendingRun.settled || this.agents.get(agentId) !== agent)
        throw new ImageInputError("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
      options?.assertCanRun?.();
      assertManagerTaskMode(options, agent.config.managerCoordinator);
      const admittedPrompt = { ...admitted, prompt: validated };
      const result = hasPromptImages(validated)
        ? await this.withImageInputLease(agent, validated, options, async (providerOptions) => {
            const started = await this.startAdmittedProviderTurn(
              admittedPrompt,
              attempt,
              providerOptions,
            );
            return { result: started, turnId: started.turnId };
          })
        : await this.startAdmittedProviderTurn(admittedPrompt, attempt);
      if (pendingRun.settled) {
        this.clearPendingSubmittedPrompt(options);
        throw new Error(`Agent ${agentId} run was canceled before its turn started`);
      }
      return { turnId: result.turnId, effectivePrompt };
    } catch (error) {
      await Promise.resolve()
        .then(() => attempt.harness?.finalize?.())
        .catch(() => {});
      finishMultitaskTeam(this, agentId, pendingRun.token);
      this.clearPendingSubmittedPrompt(options);
      if (error instanceof AgentTurnStartCanceledError) {
        if (!pendingRun.settled) {
          if (options?.clientMessageId) {
            await this.recordSubmittedPrompt(
              agent,
              effectivePrompt,
              options.clientMessageId,
              "rejected",
              {
                messageId: options.clientMessageId,
                taskMode: options.taskMode,
                uploadedImages: options.uploadedImages,
                uploadedImagesByMessageId: options.uploadedImagesByMessageId,
                submittedAttachments: options.submittedAttachments,
              },
            );
          }
          await this.handleStreamEvent(agent, {
            type: "turn_canceled",
            provider: agent.provider,
            reason: "interrupted",
          });
          const wakeFollowUp = this.finalizeForegroundTurn(agent, undefined, undefined, true, true);
          this.runs.settleForegroundRun(agentId, pendingRun.token);
          if (wakeFollowUp) this.queuedFollowUpHook?.onForegroundTurnFinalized(agent.id);
        }
        return null;
      }
      if (await this.refuseSettledGoalStart(params, attempt.providerTurnAttempted)) throw error;
      await this.rejectManagedGoalStart(params);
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
        agent.pendingTurnClaim = null;
        if (!agent.activeForegroundTurnId) agent.lifecycle = "idle";
        this.runs.settleForegroundRun(agentId, pendingRun.token);
        this.systemNotifications.wake(agentId);
        throw error;
      }
      agent.pendingTurnClaim = null;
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
          await this.recordSubmittedPrompt(
            agent,
            effectivePrompt,
            options.clientMessageId,
            "rejected",
            {
              messageId: options.clientMessageId,
              uploadedImages: options.uploadedImages,
              uploadedImagesByMessageId: options.uploadedImagesByMessageId,
              submittedAttachments: options.submittedAttachments,
            },
          );
        }
        await this.handleStreamEvent(agent, {
          type: "turn_failed",
          provider: agent.provider,
          error: errorMsg,
        });
        const wakeFollowUp = this.finalizeForegroundTurn(agent);
        if (wakeFollowUp) this.queuedFollowUpHook?.onForegroundTurnFinalized(agent.id);
      } finally {
        // A steer waiting on this start is released only once the run is cleared.
        this.runs.settleForegroundRun(agentId, pendingRun.token);
      }
      throw error;
    }
  }

  /**
   * The host admission fences around the provider's startTurn: Bot prompt preparation, the
   * authorization rechecks the host stamped on the run, and run-evidence capture.
   */
  private startAdmittedProviderTurn(
    params: Parameters<AgentManager["startPendingForegroundTurn"]>[0],
    attempt: { providerTurnAttempted: boolean; harness?: { finalize?(): unknown } },
    providerOptions: AgentRunOptions | undefined = toProviderRunOptions(params.options),
  ): Promise<{ turnId: string }> {
    const { agent, pendingRun, prompt, options } = params;
    const hostAdmitted =
      Boolean(options?.assertAdmissionCurrent) ||
      Boolean(options?.resolveHarnessExperiment) ||
      Boolean(this.runEvidenceAdmission) ||
      Boolean(this.authorizeManagedGoal) ||
      Boolean(this.botTurnAdmission);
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
      const goalPrompt = this.managedGoals.prepare(
        params.agentId,
        pendingRun.token,
        prompt,
        options,
      );
      const turnPrompt = await this.prepareBotForegroundPrompt(params, goalPrompt);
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
    agent.pendingTurnClaim = null;
    this.runs.settleForegroundStart(pendingRun, {
      status: "failed",
      error: "AGENT_GOAL_IDENTITY_CHANGED",
    });
    await this.handleStreamEvent(agent, {
      type: "turn_canceled",
      provider: agent.provider,
      reason: "Goal changed before continuation started",
    });
    this.finalizeForegroundTurn(agent, undefined, undefined, true, true);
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
    options: AgentPromptSubmissionOptions | undefined,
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

  private async prepareBotForegroundPrompt(
    params: Parameters<AgentManager["startPendingForegroundTurn"]>[0],
    prompt: AgentPromptInput,
  ): Promise<AgentPromptInput> {
    if (!this.botTurnAdmission) return prompt;
    const { agent, agentId, pendingRun, options } = params;
    const session = agent.session;
    const isCurrent = () =>
      !pendingRun.settled &&
      this.agents.get(agentId) === agent &&
      agent.session === session &&
      this.runs.getPendingRun(agentId) === pendingRun;
    const prepared = await this.botTurnAdmission.prepare(
      agentId,
      pendingRun.token,
      prompt,
      pendingRun.settledPromise,
      isCurrent,
    );
    if (!isCurrent()) throw new Error("BOT_RUNTIME_CANCELLED");
    this.assertAcceptingAgentRegistrations();
    options?.assertCanRun?.();
    return this.withBotCorrections(params, await this.withStandingIntents(params, prepared));
  }

  private async withStandingIntents(
    params: Parameters<AgentManager["startPendingForegroundTurn"]>[0],
    prepared: AgentPromptInput,
  ): Promise<AgentPromptInput> {
    const { agent, agentId, pendingRun, options } = params;
    if (!this.standingIntents || !(options?.personRequest || options?.personMessage))
      return prepared;
    const bot = readBotAgentDescriptor(agent.labels);
    if (!bot) return prepared;
    const context = await this.standingIntents.beginAppTurn({
      agentId,
      dotId: bot.dotId,
      text: submittedPromptText(params.prompt),
      settled: pendingRun.settledPromise,
    });
    if (!context) return prepared;
    return typeof prepared === "string"
      ? `${prepared}\n\n${context}`
      : [...prepared, { type: "text", text: context }];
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
    agent.pendingTurnClaim = null;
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
      for (const { event, delivery } of pendingRun.stagedEvents.splice(0))
        if (getAgentStreamEventTurnId(event) === error.turnId)
          this.enqueueSessionEvent(agentId, event, delivery);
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
    await this.trackAgentRegistrationOperation(this.reloadSession(agent.id));
    return this.requireSessionAgent(agent.id);
  }

  /** Inside the agent's lane: transparently reopens a retired plugin session before applying config. */
  private async withLiveInteractiveSessionUnlocked<T>(
    agentId: string,
    operation: (agent: ActiveManagedAgent) => Promise<T>,
    options?: { expectedProvider?: AgentProvider },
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
    if (options?.expectedProvider && agent.provider !== options.expectedProvider) {
      throw new Error(
        `Cannot update settings for provider '${options.expectedProvider}' because agent ${agentId} is now using '${agent.provider}'`,
      );
    }
    try {
      return await operation(agent);
    } catch (error) {
      if (!isStaleProviderSessionError(error)) throw error;
      await this.runs.getPendingRun(agentId)?.settledPromise.catch(() => undefined);
      if (this.hasInFlightRun(agentId)) throw error;
      await this.trackAgentRegistrationOperation(this.reloadSession(agentId));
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
    this.noteOutsideMessage(agentId, options?.clientMessageId);
    // A session opened with the switch off is closed up again before anybody it was not opened to
    // runs a turn in it: the switch is on now, or somebody else has written to the chat.
    if (this.isOutgrownOpenSession(agentId)) {
      return async function* (this: AgentManager) {
        await this.reloadAgentSession(agentId);
        yield* this.streamAgent(agentId, prompt, options, promptStart);
      }.call(this);
    }
    if (this.ambleRouting && this.accountSwitch.isRouted(agentId)) {
      return async function* (this: AgentManager) {
        await this.accountSwitch.prepareRoutingRequest(agentId, options);
        yield* this.accountSwitch.streamAccountAgent(agentId, prompt, options, promptStart);
      }.call(this);
    }
    return this.accountSwitch.streamAccountAgent(agentId, prompt, options, promptStart);
  }

  /** Chats whose current session was opened without Amble's checks because the switch was off. */
  private readonly openSessions = new Set<string>();

  private isOutgrownOpenSession(agentId: string): boolean {
    const agent = this.agents.get(agentId);
    return this.openSessions.has(agentId) && !(agent && ambleMayLaunchOpen(agentId, agent));
  }

  /** A chat app's or connected service's words keep Amble's checks on this chat. */
  private noteOutsideMessage(agentId: string, clientMessageId: string | undefined): void {
    if (isOutsideMessageId(clientMessageId)) outsideSteeringFor(this)?.mark(agentId);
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
    options: AgentPromptSubmissionOptions | undefined,
    accountContinuation: AccountContinuation,
    prompt: AgentPromptInput,
  ): PendingForegroundRun {
    const notificationOnlySources = getNotificationOnlySourceAgentIds(prompt);
    const pendingRun = this.runs.createPendingRun(agent.id, {
      notificationOnly: notificationOnlySources !== null,
      notificationOnlySources,
    });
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
    pendingRun.personRequest = options?.personRequest === true;
    pendingRun.localOwnerRequest = options?.localOwnerRequest === true;
    pendingRun.deferSystemNotifications = options?.deferSystemNotifications === true;
    return pendingRun;
  }

  private streamAgentTurn(
    agentId: string,
    prompt: AgentPromptInput,
    options: AgentPromptSubmissionOptions | undefined,
    accountContinuation: AccountContinuation,
    promptStart?: ForegroundPromptStart,
  ): AsyncGenerator<AgentStreamEvent> {
    if (this.contextRefreshes.has(agentId))
      throw new Error(
        "CONTEXT_HANDOFF_FAILED: This chat is refreshing its context. Try sending again in a moment.",
      );
    this.noteAgentActivity(agentId);
    if (!this.hasUsableResidentRuntime(agentId) && this.registry)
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
    const switchReservationToken = promptStart?.switchReservationToken;
    if (
      existingAgent.activeForegroundTurnId ||
      this.runs.hasRun(agentId) ||
      this.hasOtherProviderSwitchReservation(agentId, switchReservationToken)
    ) {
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
      throw new AgentTurnBusyError(
        `Agent ${agentId} already has an active run`,
        "no_active_turn_id",
      );
    }

    const agent = existingAgent;
    agent.lastError = undefined;
    agent.historySaveError = undefined;

    const pendingRun = this.createForegroundRun(agent, options, accountContinuation, prompt);
    promptStart?.bind(pendingRun);
    if (switchReservationToken) {
      this.releaseProviderSwitchReservation(agentId, switchReservationToken);
    }

    const streamForwarder = async function* streamForwarder(this: AgentManager) {
      let turnStream: ReturnType<AgentRunState["createTurnStream"]> | null = null;
      const startedTurn = await this.startPendingForegroundTurn({
        agent,
        agentId,
        pendingRun,
        prompt,
        options,
        accountContinuation,
        promptStart,
      });
      if (startedTurn === null) {
        const canceledEvent: AgentStreamEvent = {
          type: "turn_canceled",
          provider: agent.provider,
          reason: "interrupted",
        };
        yield canceledEvent;
        return;
      }
      const { turnId, effectivePrompt } = startedTurn;

      agent.pendingTurnClaim = null;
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
      agent.activeForegroundTurnId = turnId;
      this.openActiveTurn(agent, turnId, turnStartedAt);
      agent.attention = { requiresAttention: false };
      agent.lifecycle = "running";
      this.setRestartRecoveryIntent(agent, turnId, options);
      this.touchUpdatedAt(agent);
      const submittedPromptReady = this.publishAcceptedForegroundStart({
        agent,
        pendingRun,
        effectivePrompt,
        turnId,
        turnStartedAt,
        options,
        promptStart,
      });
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
        if (submittedPromptReady) {
          await submittedPromptReady;
        }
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

  private publishAcceptedForegroundStart(params: {
    agent: ActiveManagedAgent;
    pendingRun: PendingForegroundRun;
    effectivePrompt: AgentPromptInput;
    turnId: string;
    turnStartedAt: Date;
    options: AgentPromptSubmissionOptions | undefined;
    promptStart: ForegroundPromptStart | undefined;
  }): Promise<void> | undefined {
    const { agent, pendingRun, effectivePrompt, turnId, turnStartedAt, options, promptStart } =
      params;
    const stagedSubmittedPromptEcho = options?.clientMessageId
      ? pendingRun.stagedEvents
          .map(({ event }) => event)
          .find(
            (event): event is Extract<AgentStreamEvent, { type: "timeline" }> =>
              event.type === "timeline" &&
              event.item.type === "user_message" &&
              event.item.clientMessageId === options.clientMessageId,
          )
      : undefined;
    this.rememberSubmittedGoalEcho(agent, turnId, stagedSubmittedPromptEcho);
    let submittedPromptReady: Promise<void> | undefined;
    if (options?.clientMessageId) {
      // Every accepted prompt (direct or queued) publishes canonical user_message(s) before
      // turn_started and holds staged/live turn output and start settlement behind that boundary.
      submittedPromptReady = this.publishAcceptedPromptAndTurnStart({
        agent,
        effectivePrompt,
        clientMessageId: options.clientMessageId,
        turnId,
        turnStartedAt,
        options,
        stagedSubmittedPromptEcho,
      });
      promptStart?.holdStartUntil(submittedPromptReady);
    } else {
      this.dispatchStream(
        agent.id,
        { type: "turn_started", provider: agent.provider, turnId },
        { timestamp: turnStartedAt.toISOString() },
      );
    }
    this.runs.settleForegroundStart(pendingRun, { status: "started", turnId });
    for (const { event: stagedEvent, delivery } of pendingRun.stagedEvents.splice(0)) {
      const isAcceptedTurnStart =
        stagedEvent.type === "turn_started" && getAgentStreamEventTurnId(stagedEvent) === turnId;
      if (isAcceptedTurnStart || stagedEvent === stagedSubmittedPromptEcho) {
        continue;
      }
      this.enqueueSessionEvent(agent.id, stagedEvent, delivery);
    }
    if (!submittedPromptReady) {
      this.emitState(agent);
    }
    return submittedPromptReady;
  }

  private publishAcceptedPromptAndTurnStart(params: {
    agent: ActiveManagedAgent;
    effectivePrompt: AgentPromptInput;
    clientMessageId: string;
    turnId: string;
    turnStartedAt: Date;
    options: AgentPromptSubmissionOptions;
    stagedSubmittedPromptEcho: Extract<AgentStreamEvent, { type: "timeline" }> | undefined;
  }): Promise<void> {
    const {
      agent,
      effectivePrompt,
      clientMessageId,
      turnId,
      turnStartedAt,
      options,
      stagedSubmittedPromptEcho,
    } = params;
    const echoItem =
      stagedSubmittedPromptEcho?.item.type === "user_message"
        ? stagedSubmittedPromptEcho.item
        : undefined;
    const recordWrite = this.recordSubmittedPrompt(
      agent,
      effectivePrompt,
      clientMessageId,
      "accepted",
      {
        messageId: clientMessageId,
        turnId,
        taskMode: options.taskMode,
        submittedAttachments: options.submittedAttachments,
        uploadedImages: options.uploadedImages,
        uploadedImagesByMessageId: options.uploadedImagesByMessageId,
        providerMessageId: echoItem?.messageId,
        providerPromptText: echoItem ? echoItem.text : renderProviderPromptText(effectivePrompt),
      },
    );
    this.trackTimelineWrite(agent.id, recordWrite);
    const promptReady = recordWrite
      .catch(() => undefined)
      .then(() => {
        this.dispatchStream(
          agent.id,
          { type: "turn_started", provider: agent.provider, turnId },
          { timestamp: turnStartedAt.toISOString() },
        );
        this.emitState(agent);
        return undefined;
      })
      .finally(() => {
        this.pendingSubmittedPrompts.delete(clientMessageId);
      });
    this.trackBackgroundTask(promptReady);
    // Hold staged and live session events behind the canonical prompt + turn_started boundary.
    this.enqueueSessionQueueItem(agent.id, { kind: "barrier", wait: promptReady });
    return promptReady;
  }

  /** Returns true when a ready queued follow-up should be woken after `turn_completed` broadcasts. */
  private finalizeForegroundTurn(
    agent: ActiveManagedAgent,
    turnId?: string,
    notificationSources?: PromptNotificationSource[],
    suppressRoutineCompletion = false,
    turnCanceled = false,
  ): boolean {
    const mutableAgent = agent;
    if (turnId) {
      this.runs.rememberFinalizedTurn(mutableAgent, turnId);
    }
    mutableAgent.activeForegroundTurnId = null;
    this.applyActiveTurnTerminal(mutableAgent, turnId);
    const terminalError = mutableAgent.lastError;
    const hasReplacementClaim = mutableAgent.pendingTurnClaim === "replacement" && !terminalError;
    const hasQueuedFollowUpClaim =
      !hasReplacementClaim &&
      !terminalError &&
      Boolean(this.queuedFollowUpHook?.hasReadyFollowUp(agent.id));
    if (hasReplacementClaim) {
      mutableAgent.pendingTurnClaim = "replacement";
    } else if (hasQueuedFollowUpClaim) {
      mutableAgent.pendingTurnClaim = "queued_follow_up";
    } else {
      mutableAgent.pendingTurnClaim = null;
    }
    // Keep raw lifecycle truthful: only an active replacement holds lifecycle "running".
    // A queued follow-up claim leaves lifecycle "idle" so in-flight run / Stop / wait checks see
    // no phantom turn, while wire snapshots and turn_completed carry nextTurnPending continuity.
    let nextLifecycle: "running" | "error" | "idle";
    if (hasReplacementClaim) {
      nextLifecycle = "running";
    } else if (terminalError) {
      nextLifecycle = "error";
    } else {
      nextLifecycle = "idle";
    }
    mutableAgent.lifecycle = nextLifecycle;
    if (this.acceptingAgentRegistrations && !hasReplacementClaim)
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
        pendingTurnClaim: mutableAgent.pendingTurnClaim,
      },
      "agent.manager.finalize",
    );
    if (!mutableAgent.pendingTurnClaim) {
      this.touchUpdatedAt(mutableAgent);
      this.emitState(mutableAgent, {
        notificationSources,
        suppressRoutineCompletion,
        finishedTurnId: turnId,
        turnCanceled,
      });
      return false;
    }
    return hasQueuedFollowUpClaim;
  }

  private openActiveTurn(agent: ActiveManagedAgent, turnId: string, startedAt: Date): void {
    agent.activeTurnId = turnId;
    agent.activeTurnStartedAt = startedAt;
    this.timelineGuarantees.beginTurn(agent.id, turnId);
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
    this.noteOutsideMessage(agentId, options?.clientMessageId);
    const agent = this.requireSessionAgent(agentId);
    const expectedTurnId = agent.activeForegroundTurnId ?? agent.activeTurnId;
    // An open session takes nothing mid-turn from somebody it was not opened to.
    if (!expectedTurnId || !agent.session.steerActiveTurn || this.isOutgrownOpenSession(agentId)) {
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
        const running = this.runs.getPendingRun(agentId);
        if (running && options?.personRequest !== true) running.personRequest = false;
        if (running && options?.localOwnerRequest !== true) running.localOwnerRequest = false;
        // A correction often arrives while the Bot is still working.
        if (options?.ownerMessage)
          void this.botCorrections?.botIdOf(agent).then((dotId) => {
            if (dotId) this.observeBotCorrection(dotId, agent.id, prompt);
            return undefined;
          });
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
          : await deliver(toProviderRunOptions(options));
        if (admission.status === "accepted") {
          if (options?.notificationSource)
            this.runs.getPendingRun(agentId)?.notificationSources?.push(options.notificationSource);
          this.setRestartRecoveryIntent(agent, expectedTurnId, options);
          this.accountSwitch.markForegroundRunAmended(agentId);
          this.runs.noteSteeredNotificationSources(
            agent.id,
            getNotificationOnlySourceAgentIds(validated),
          );
          this.accountSwitch.rebaseAccountContinuation(agentId, tracker, prompt, options);
          await this.recordAcceptedSteer(
            agent,
            prompt,
            options?.clientMessageId,
            expectedTurnId,
            admission.providerMessageId,
            options?.taskMode,
            options?.uploadedImages,
            options?.submittedAttachments,
            options?.uploadedImagesByMessageId,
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
    const allowReplace = options?.allowReplace ?? true;
    // A turn that is still starting has no id to steer yet. Replacing it would drop its
    // prompt, so wait until it is accepted (or fails) and steer the turn it became.
    await this.runs.waitForForegroundStart(agentId);
    this.noteOutsideMessage(agentId, options?.clientMessageId);
    const agent = this.requireSessionAgent(agentId);
    const expectedTurnId = agent.activeForegroundTurnId ?? agent.activeTurnId;
    if (!expectedTurnId) {
      this.accountSwitch.retireAccountContinuation(agentId);
      return { status: "inactive" };
    }
    // A provider that steers in place keeps (and rebases) the continuation; one that falls
    // back to replacing the turn retires it (streamAgent also retires the previous owner).
    const tracker = this.accountSwitch.beginSteerContinuation(agentId);
    // An open session is replaced, not steered, so it is closed up before these words run.
    const steers = !!agent.session.steerActiveTurn && !this.isOutgrownOpenSession(agentId);
    if (!steers) this.accountSwitch.retireAccountContinuation(agentId);
    let refusal = steers ? undefined : "no_steer_support";

    const result = steers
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
            const running = this.runs.getPendingRun(agentId);
            if (running && options?.localOwnerRequest !== true) running.localOwnerRequest = false;
            const deliver = async (providerOptions: AgentRunOptions | undefined) => {
              await this.admitSteerDelivery(agent, expectedTurnId, options);
              tracker.delivering = true;
              return agent.session.steerActiveTurn!(validated, {
                ...providerOptions,
                expectedTurnId,
                onUnavailable: (reason) => {
                  refusal = `provider_unavailable:${reason}`;
                },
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
              : await deliver(toProviderRunOptions(options));
            if (admission.status === "accepted") {
              if (options?.notificationSource)
                this.runs
                  .getPendingRun(agentId)
                  ?.notificationSources?.push(options.notificationSource);
              this.setRestartRecoveryIntent(agent, expectedTurnId, options);
              this.accountSwitch.markForegroundRunAmended(agentId);
              this.runs.noteSteeredNotificationSources(
                agent.id,
                getNotificationOnlySourceAgentIds(validated),
              );
              this.accountSwitch.rebaseAccountContinuation(agentId, tracker, prompt, options);
              await this.recordAcceptedSteer(
                agent,
                prompt,
                options?.clientMessageId,
                expectedTurnId,
                admission.providerMessageId,
                options?.taskMode,
                options?.uploadedImages,
                options?.submittedAttachments,
                options?.uploadedImagesByMessageId,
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

    this.assertSteerAdmissionOwnsTurn(agent, expectedTurnId);
    if (!allowReplace) {
      return { status: "busy", ...(refusal ? { reason: refusal } : {}) };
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
    await this.botTurnAdmission?.assertRunning(agent.id);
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
          ({ event }) =>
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
      await this.timeline.settled({ agentId: agent.id });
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
        for (const { event, delivery } of barrier.events) {
          this.enqueueSessionEvent(agent.id, event, delivery);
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
        agent.pendingTurnClaim = "replacement";
        agent.lifecycle = "running";
        this.touchUpdatedAt(agent);
        this.emitState(agent);
        try {
          const result = await this.cancelAgentRunNow({ agentId: agent.id, cause: "replace" });
          if (result.status === "refused") {
            throw new AgentRunCancellationError(agent.id, "replace");
          }
          return {
            status: "reserved" as const,
            iterator: this.streamAgent(agent.id, prompt, options, promptStart),
          };
        } catch (error) {
          agent.pendingTurnClaim = null;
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
    uploadedImages?: readonly UploadedImage[],
    submittedAttachments?: readonly AgentAttachment[],
    uploadedImagesByMessageId?: ReadonlyMap<string, readonly UploadedImage[]>,
  ): Promise<void> {
    if (!clientMessageId) {
      return;
    }
    await this.recordSubmittedPrompt(agent, prompt, clientMessageId, "accepted", {
      messageId: clientMessageId,
      taskMode,
      turnId: expectedTurnId,
      uploadedImagesByMessageId,
      ...(providerMessageId ? { providerMessageId } : {}),
      ...(uploadedImages?.length ? { uploadedImages } : {}),
      ...(submittedAttachments?.length ? { submittedAttachments } : {}),
    });
    this.emitState(agent);
  }

  async waitForAgentRunStart(agentId: string, options?: WaitForAgentStartOptions): Promise<void> {
    const continuation = this.accountContinuations.get(agentId);
    const snapshot = this.getAgent(agentId);
    if (!snapshot && !continuation) {
      throw new Error(`Agent ${agentId} not found`);
    }

    // A failed start is final even while its failure is still being recorded and the
    // lifecycle still reads "running".
    const pendingRun = this.runs.getPendingRun(agentId);
    if (pendingRun?.start.status === "failed") {
      throw new Error(pendingRun.start.error);
    }
    if (
      (snapshot?.lifecycle === "running" || pendingRun?.start.status === "started") &&
      !snapshot?.pendingTurnClaim
    ) {
      return;
    }

    if (
      !snapshot?.activeForegroundTurnId &&
      !pendingRun &&
      !snapshot?.pendingTurnClaim &&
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
        if (currentPendingRun?.start.status === "failed") {
          finishErr(new Error(currentPendingRun.start.error));
          return true;
        }

        if (
          (current.lifecycle === "running" || currentPendingRun?.start.status === "started") &&
          !current.pendingTurnClaim
        ) {
          finishOk();
          return true;
        }

        if (current.lifecycle === "error" && !currentPendingRun) {
          finishErr(new Error(current.lastError ?? `Agent ${agentId} failed to start`));
          return true;
        }

        if (!currentPendingRun && !current.activeForegroundTurnId && !current.pendingTurnClaim) {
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

  private readonly answeredPermissions = new AnsweredRequests();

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
    // An answer is used once: a second one to the same request is refused, never forwarded.
    if (this.answeredPermissions.was(agentId, requestId)) {
      throw new Error(
        `${PERMISSION_ALREADY_ANSWERED}: This permission request was already answered. Ask the agent to make a new request.`,
      );
    }
    agent.inFlightPermissionResponses.add(requestId);

    try {
      const pendingRequest = agent.pendingPermissions.get(requestId);
      if (pendingRequest) {
        const changed = changedApprovedTarget(pendingRequest, response);
        if (changed) throw new Error(changed);
      }
      const floored = pendingRequest
        ? clampSharedChatResponse(
            pendingRequest,
            clampToolRuleResponse(pendingRequest, clampResponse(pendingRequest, response)),
          )
        : response;
      const result = await agent.session.respondToPermission(requestId, floored);
      this.answeredPermissions.mark(agentId, requestId);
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
        agent.pendingTurnClaim === "replacement" ||
        agent.activeForegroundTurnId !== pendingRun.start.turnId ||
        (turnId !== undefined && turnId !== pendingRun.start.turnId)
      ) {
        return { status: "not_current" as const };
      }
      // No awaited gap precedes interrupt dispatch. Never remove an account continuation
      // before this exact match.
      assertCurrent?.();
      this.accountSwitch.retireAccountContinuation(agentId);
      return this.cancelExpectedAgentRunNow(agentId, {
        agent,
        session: owner.session,
        run: pendingRun,
        turnId: pendingRun.start.turnId,
        assertCurrent,
      });
    });
  }

  /** Trusted Bot runtime cancellation is tied to the observed canonical run. */
  cancelBotRunIfCurrent(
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
        return this.cancelExpectedAgentRunNow(agentId, expected);
      }
      const session = active.session;
      const current = () =>
        this.agents.get(agentId) === active &&
        active.session === session &&
        this.runs.getRun(agentId) === run &&
        !run.settled;
      const acknowledged = await this.interruptSession({ session, agentId });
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
        const target = this.requireSessionAgent(agentId);
        if (target.pendingTurnClaim === "replacement") target.pendingTurnClaim = null;
        return this.cancelAgentRunNow({ agentId, cause: "stop" });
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
    const interruptAcknowledged = await this.interruptSession({
      session: expected.session,
      agentId,
    });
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
      if (agent.pendingTurnClaim !== "replacement") {
        agent.lifecycle = "idle";
        this.touchUpdatedAt(agent);
        this.emitState(agent, { turnCanceled: true });
      }
    }
  }

  private async cancelRun(
    agentId: string,
    cause: RunCancellationCause,
  ): Promise<AgentRunCancellationResult> {
    if (cause === "stop") {
      const existingStop = this.activeStopCancellations.get(agentId);
      if (existingStop?.canForce) {
        const elapsedMs = Date.now() - existingStop.startedAt;
        if (!existingStop.forceRequested && elapsedMs < FORCE_INTERRUPT_MIN_ELAPSED_MS) {
          return existingStop.resultPromise;
        }
        existingStop.forceRequested = true;
        const forcePromise = existingStop.startForce?.();
        const [result] = await Promise.all([
          existingStop.resultPromise,
          forcePromise?.catch(() => undefined),
        ]);
        return result;
      }
    }

    let notifyForceStarted!: () => void;
    const forceStarted = new Promise<void>((resolveForce) => {
      notifyForceStarted = resolveForce;
    });
    const canForce =
      cause === "stop" && typeof this.agents.get(agentId)?.session.forceInterrupt === "function";
    const stopEntry: ActiveStopCancellation | undefined =
      cause === "stop"
        ? {
            canForce,
            startedAt: Date.now(),
            forceRequested: false,
            forcePromise: null,
            forceStarted,
            notifyForceStarted,
            startForce: null,
            resultPromise: Promise.resolve({ status: "settled" }),
          }
        : undefined;

    const cancellation = this.runForegroundMutation(agentId, () => {
      const target = this.requireSessionAgent(agentId);
      if (target.pendingTurnClaim === "replacement") {
        target.pendingTurnClaim = null;
      }
      return this.cancelAgentRunNow({ agentId, cause, stopEntry });
    });
    if (stopEntry) {
      stopEntry.resultPromise = cancellation;
      this.activeStopCancellations.set(agentId, stopEntry);
    }
    this.pendingCancellations.set(agentId, cancellation);
    try {
      return await cancellation;
    } finally {
      if (stopEntry && this.activeStopCancellations.get(agentId) === stopEntry) {
        this.activeStopCancellations.delete(agentId);
      }
      if (this.pendingCancellations.get(agentId) === cancellation) {
        this.pendingCancellations.delete(agentId);
      }
    }
  }

  private cancelPendingFollowUpClaim(
    agent: ActiveManagedAgent,
    cause: RunCancellationCause,
  ): AgentRunCancellationResult {
    if (cause === "stop") {
      for (const listener of this.stopListeners) listener(agent.id);
    }
    agent.pendingTurnClaim = null;
    this.touchUpdatedAt(agent);
    this.emitState(agent);
    return cause === "stop" ? { status: "settled" } : { status: "not_running" };
  }

  private async cancelAgentRunNow({
    agentId,
    cause,
    stopEntry,
  }: {
    agentId: string;
    cause: RunCancellationCause;
    stopEntry?: ActiveStopCancellation;
  }): Promise<AgentRunCancellationResult> {
    const agent = this.requireSessionAgent(agentId);
    const run =
      this.runs.getRun(agentId) ??
      (agent.lifecycle === "running" ? this.runs.trackAutonomousRun(agentId, null) : null);
    if (!run) {
      if (agent.pendingTurnClaim === "queued_follow_up") {
        return this.cancelPendingFollowUpClaim(agent, cause);
      }
      return this.providerSwitchReservations.has(agentId)
        ? { status: "refused" }
        : { status: "not_running" };
    }
    if (cause === "stop") {
      for (const listener of this.stopListeners) listener(agentId);
      // Saved before the provider answers: a daemon that dies mid-Stop must not resume this turn.
      if (agent.restartRecovery) {
        agent.restartRecovery = { ...agent.restartRecovery, stopped: true };
        this.enqueueBackgroundPersist(agent);
      }
      if (stopEntry && typeof agent.session.forceInterrupt === "function") {
        stopEntry.canForce = true;
        if (this.timedOutStopRuns.has(run)) {
          stopEntry.forceRequested = true;
        }
      }
    }

    const interruptAcknowledged = await this.interruptSession({
      session: agent.session,
      agentId,
      stopEntry,
    });
    if (interruptAcknowledged) finishMultitaskTeam(this, agentId);
    const settlement = await this.waitWithTimeout({
      operation: run.settledPromise,
      timeoutMs: Math.min(INTERRUPT_SETTLEMENT_TIMEOUT_MS, this.rescueTimeouts.interruptSessionMs),
    });

    if (!interruptAcknowledged) {
      if (settlement === "timed_out" && cause === "stop") {
        this.timedOutStopRuns.add(run);
      }
      return { status: settlement === "completed" ? "settled" : "refused" };
    }

    if (settlement === "timed_out") {
      await this.forceSettleTimedOutRun(agent, run);
    }

    if (agent.pendingPermissions.size > 0) {
      this.resolvePendingPermissionsForAgent(agent, agent.provider, undefined, "Interrupted");
      this.touchUpdatedAt(agent);
      this.emitState(agent);
    }
    return { status: "settled" };
  }

  private async forceSettleTimedOutRun(
    agent: ActiveManagedAgent,
    run: NonNullable<ReturnType<AgentRunState["getRun"]>>,
  ): Promise<void> {
    const runTurnId = this.runs.getTurnId(agent.id);
    if (runTurnId) {
      this.logger.warn(
        { agentId: agent.id, turnId: runTurnId, kind: run.kind },
        "cancelAgentRun: acknowledged turn still active after timeout, force-canceling",
      );
      await this.dispatchSessionEvent(agent, {
        type: "turn_canceled",
        provider: agent.provider,
        reason: "interrupted",
        turnId: runTurnId,
      });
      await run.settledPromise;
      return;
    }
    if (run.kind === "foreground") {
      this.logger.warn(
        { agentId: agent.id, kind: run.kind },
        "cancelAgentRun: acknowledged pending turn still active after timeout, clearing it",
      );
      this.runs.settleForegroundRun(agent.id, run.token);
      if (agent.pendingTurnClaim !== "replacement") {
        agent.lifecycle = "idle";
        this.touchUpdatedAt(agent);
        this.emitState(agent, { turnCanceled: true });
      }
      return;
    }
    this.logger.warn(
      { agentId: agent.id, kind: run.kind },
      "cancelAgentRun: acknowledged turn still active after timeout, force-canceling",
    );
    await this.dispatchSessionEvent(agent, {
      type: "turn_canceled",
      provider: agent.provider,
      reason: "interrupted",
    });
  }

  private async cancelAgentRunBefore(
    agentId: string,
    action: "reload" | "rewind" | "switch",
  ): Promise<void> {
    const result = await this.cancelRun(agentId, action);
    if (result.status === "refused") {
      throw new AgentRunCancellationError(agentId, action);
    }
  }

  private async interruptSession({
    session,
    agentId,
    stopEntry,
  }: {
    session: AgentSession;
    agentId: string;
    stopEntry?: ActiveStopCancellation;
  }): Promise<boolean> {
    const startForce = () => {
      if (!stopEntry || typeof session.forceInterrupt !== "function") return null;
      stopEntry.forcePromise ??= this.forceInterruptSession(session, agentId);
      stopEntry.notifyForceStarted();
      return stopEntry.forcePromise;
    };
    if (stopEntry) {
      stopEntry.startForce = startForce;
      if (stopEntry.forceRequested) {
        const forcePromise = startForce();
        if (forcePromise) {
          try {
            await forcePromise;
            return true;
          } catch {
            return false;
          } finally {
            stopEntry.startForce = null;
          }
        }
      }
    }

    try {
      const interruptPromise = session.interrupt();
      const result = await this.waitWithTimeout({
        operation: stopEntry
          ? Promise.race([interruptPromise, stopEntry.forceStarted])
          : interruptPromise,
        timeoutMs: this.rescueTimeouts.interruptSessionMs,
        onLateError: (error) => {
          this.logger.warn(
            { err: error, agentId },
            "Session interrupt failed after timeout during cancel",
          );
        },
      });

      if (stopEntry?.forcePromise) {
        void interruptPromise.catch(() => undefined);
        try {
          await stopEntry.forcePromise;
          return true;
        } catch {
          return false;
        }
      }

      if (result === "timed_out") {
        this.logger.warn(
          { agentId, timeoutMs: this.rescueTimeouts.interruptSessionMs },
          "Timed out interrupting session during cancel",
        );
        return false;
      }
      return true;
    } catch (error) {
      if (stopEntry?.forcePromise) {
        try {
          await stopEntry.forcePromise;
          return true;
        } catch {
          return false;
        }
      }
      this.logger.error({ err: error, agentId }, "Failed to interrupt session");
      return false;
    } finally {
      if (stopEntry) {
        stopEntry.startForce = null;
      }
    }
  }

  private async forceInterruptSession(session: AgentSession, agentId: string): Promise<void> {
    if (!session.forceInterrupt) return;
    const timeoutMs = Math.max(
      this.rescueTimeouts.interruptSessionMs,
      FORCE_INTERRUPT_RESCUE_TIMEOUT_MS,
    );
    const result = await this.waitWithTimeout({
      operation: session.forceInterrupt(),
      timeoutMs,
      onLateError: (error) => {
        this.logger.warn(
          { err: error, agentId },
          "Session force-interrupt failed after timeout during cancel",
        );
      },
    });
    if (result === "timed_out") {
      this.logger.warn(
        { agentId, timeoutMs },
        "Timed out force-interrupting session during cancel",
      );
      throw new Error(`Timed out force-interrupting agent ${agentId}`);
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
    list(): Array<{ origin: string; username: string; savedAt: string; hasTotp?: boolean }>;
    forget(origin: string): void;
  } | null = null;

  setSiteLoginAdmin(admin: AgentManager["siteLoginAdmin"]): void {
    this.siteLoginAdmin = admin;
  }

  /** Saved site sign-ins for Settings. Never includes passwords. */
  listSiteLogins(): Array<{
    origin: string;
    username: string;
    savedAt: string;
    hasTotp?: boolean;
  }> {
    return this.siteLoginAdmin?.list() ?? [];
  }

  forgetSiteLogin(origin: string): void {
    this.siteLoginAdmin?.forget(origin);
  }

  private checkoutVaultAdmin: {
    listCards(): Promise<
      Array<{
        id: string;
        label: string;
        brand: string;
        holder: string;
        last4: string;
        expMonth: number;
        expYear: number;
        savedAt: string;
      }>
    >;
    listAddresses(): Promise<
      Array<{
        id: string;
        label: string;
        name: string;
        line1: string;
        line2?: string;
        city: string;
        region?: string;
        postalCode: string;
        country: string;
        savedAt: string;
      }>
    >;
    forgetCard(id: string): Promise<void>;
    forgetAddress(id: string): Promise<void>;
  } | null = null;

  setCheckoutVaultAdmin(admin: AgentManager["checkoutVaultAdmin"]): void {
    this.checkoutVaultAdmin = admin;
  }

  /** Saved cards (last 4 only) and delivery addresses for Settings. Never a full number or CVV. */
  async listCheckoutVault() {
    const admin = this.checkoutVaultAdmin;
    const [cards, addresses] = await Promise.all([
      admin?.listCards() ?? [],
      admin?.listAddresses() ?? [],
    ]);
    return { cards, addresses };
  }

  async forgetCheckoutVaultItem(kind: "card" | "address", id: string): Promise<void> {
    if (kind === "card") await this.checkoutVaultAdmin?.forgetCard(id);
    else await this.checkoutVaultAdmin?.forgetAddress(id);
  }

  private apiKeysAdmin: ApiKeys | null = null;

  setApiKeysAdmin(admin: ApiKeys): void {
    this.apiKeysAdmin = admin;
  }

  /** Owner-only API key setup for Settings. Never exposes the token or a key value. */
  getApiKeysAdmin(): ApiKeys | null {
    return this.apiKeysAdmin;
  }

  private passwordManagersAdmin: {
    list(): Promise<
      Array<{
        id: "1password" | "bitwarden";
        detected: boolean;
        enabled: boolean;
        unlocked: boolean;
        version?: string;
        signedOut?: boolean;
      }>
    >;
    unlock(id: "1password" | "bitwarden", masterPassword?: string): Promise<void>;
    lock(id?: "1password" | "bitwarden"): Promise<void>;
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

  /** A chat others can write into, where only the Owner's own client can allow anything. */
  isSharedChat(agentId: string): boolean {
    return this.workspaceShare?.isShared(agentId) === true;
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

  async rewind(
    agentId: string,
    messageId: string,
    mode: RewindMode,
    protectedRestore?: {
      actor: object;
      reviewToken?: string;
      authorize: (file: string) => Promise<boolean>;
      write: (file: AgentRewindPreview["files"][number], cwd: string) => Promise<void>;
      /**
       * Set only when the person chose the provider's own file rewind. Refuses by throwing; given
       * the files the provider would change, or null where it cannot say.
       */
      authorizeProviderRestore?: (files: string[] | null) => Promise<void>;
    },
  ): Promise<void> {
    if (mode !== "conversation" && !protectedRestore) throw new Error("REWIND_REVIEW_REQUIRED");
    // A prompt after runtime collection resumes the stored record on demand; rewind must too,
    // and a runtime collected mid-close must not serve the rewind. History reads keep taking
    // the stored path below without resuming the provider.
    const registry = this.registry;
    if (!this.hasUsableResidentRuntime(agentId) && registry) {
      const record = await registry.get(agentId);
      if (!record) throw new Error(`Unknown agent '${agentId}'`);
      if (record.archivedAt) throw new Error(`Agent is archived: ${agentId}`);
      await ensureAgentLoaded(agentId, {
        agentManager: this,
        agentStorage: registry,
        purpose: "interactive",
        logger: this.logger,
      });
    }
    let agent = this.requireSessionAgent(agentId);
    if (this.historySessions.has(agent.session)) {
      agent = await this.ensureInteractiveSession(agentId);
    }
    if (mode !== "files") this.invalidateTimelineSnapshot(agentId);
    // An interactive session acquires its rewind lock without yielding: without an active run,
    // the rewind holds the run from its call, so no prompt starts while it reads the history.
    const heldFromCall = this.hasInFlightRun(agentId)
      ? null
      : this.runs.createPendingRun(agentId, { holdsRewind: true });
    const scope: TimelineScope = { agentId };
    let providerMessageId: string;
    // Opening the rewind checks its target is active, before a running turn is canceled for it.
    let intent: TimelineRewindIntent | null = null;
    try {
      await this.reconcilePendingProviderSwitch(agentId);
      agent = this.requireSessionAgent(agentId);
      if (mode !== "files") await this.settleOpenRewind(agent, { judge: false });
      else await this.timeline.assertRewindTargetInActiveSegment(scope, messageId);
      providerMessageId = await this.resolveRewindTarget(agentId, messageId);
      if (mode !== "files") intent = await this.timeline.beginRewind(scope, messageId);
      if (!heldFromCall) await this.cancelAgentRunBefore(agentId, "rewind");
    } catch (error) {
      if (intent) await this.timeline.abandonRewind(scope, intent.id);
      if (heldFromCall) this.runs.settleForegroundRun(agentId, heldFromCall.token);
      throw error;
    }

    const lock = heldFromCall ?? this.runs.createPendingRun(agentId, { holdsRewind: true });
    try {
      this.logger.info(
        { agentId, provider: agent.provider, messageId, mode },
        "agent.rewind.start",
      );
      let outcome: "retired" | "unreported" = "retired";
      try {
        if (mode === "conversation") {
          outcome = await this.rewindConversation(agent, intent!, { providerMessageId, mode });
        } else if (protectedRestore!.authorizeProviderRestore) {
          outcome = await this.rewindWithProvider(
            agent,
            intent,
            { providerMessageId, mode },
            protectedRestore!.authorizeProviderRestore,
          );
          await this.persistRewoundSession(agent);
        } else {
          // File restoration is reviewed: the token authorized this exact scope, and the host's
          // writer applies it. The provider's own file rewind is not called here.
          const review = await this.rewindReviews.consume(
            protectedRestore!.reviewToken,
            {
              actor: protectedRestore!.actor,
              agentId,
              messageId,
              mode,
              workspaceId: agent.workspaceId,
              cwd: agent.config.cwd,
              session: agent.session,
            },
            protectedRestore!.authorize,
          );
          await this.applyReviewedRewindFiles(
            agent,
            protectedRestore!.write,
            review.files,
            providerMessageId,
          );
          if (mode === "both" && intent) {
            outcome = await this.rewindConversation(agent, intent, {
              providerMessageId,
              mode: "conversation",
            });
          }
          await this.persistRewoundSession(agent);
        }
      } finally {
        this.runs.settleForegroundRun(agentId, lock.token);
      }
      // Reloading takes the agent's lifecycle lane, so it runs after the rewind releases the run.
      if (outcome === "unreported") await this.settleUnreportedRewind(agent);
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
    }
  }

  /** The provider restores the files itself. Nothing here reviews or keeps what it overwrites. */
  private async rewindWithProvider(
    agent: ActiveManagedAgent,
    intent: TimelineRewindIntent | null,
    target: { providerMessageId: string; mode: RewindMode },
    authorize: (files: string[] | null) => Promise<void>,
  ): Promise<"retired" | "unreported"> {
    const { session } = agent;
    const input = { messageId: target.providerMessageId };
    // A provider whose `revertFiles` refuses offers its own rewind separately.
    const ownFiles = session.revertFilesWithProvider?.bind(session);
    try {
      const files = ownFiles ? await session.listProviderRewindFiles?.(input) : undefined;
      await authorize(files ?? null);
      session.invalidateRewindCoverage?.();
      await ownFiles?.(input);
    } catch (error) {
      // The conversation was not touched yet.
      if (intent) await this.timeline.abandonRewind({ agentId: agent.id }, intent.id);
      throw error;
    }
    if (intent) {
      return this.rewindConversation(agent, intent, {
        providerMessageId: target.providerMessageId,
        mode: ownFiles ? "conversation" : target.mode,
      });
    }
    if (!ownFiles) await invokeRewindCapability(session, { ...input, mode: target.mode });
    return "retired";
  }

  private async applyReviewedRewindFiles(
    agent: ActiveManagedAgent,
    write: (file: AgentRewindPreview["files"][number], cwd: string) => Promise<void>,
    files: AgentRewindPreview["files"],
    providerMessageId: string,
  ): Promise<void> {
    try {
      for (const file of files) await write(file, agent.config.cwd);
      if (agent.session.completeRewindFiles)
        await agent.session.completeRewindFiles({ messageId: providerMessageId, files });
      else agent.session.invalidateRewindCoverage?.();
    } catch (error) {
      agent.session.invalidateRewindCoverage?.();
      throw error;
    }
  }

  /**
   * Brings the owned timeline in line with the provider's history. An absent history is imported
   * whole; an existing one is reconciled, which appends what the provider added and never changes
   * what Amble already owns.
   */
  async hydrateTimelineFromProvider(
    agentId: string,
    options?: HydrateTimelineOptions,
  ): Promise<void> {
    const agent = this.requireSessionAgent(agentId);
    if (!options?.force && (await this.timeline.describe({ agentId }))) return;
    const history = await this.readProviderHistory(
      agentId,
      agent.session.streamHistory(),
      agent.goalHistoryProofs,
    );
    const imported = await this.timeline.importHistory({ agentId }, history.entries);
    if (imported.kind === "present") {
      await this.reconcileProviderHistory(agentId);
      return;
    }
    await this.applyProviderSubagentHistory(agentId, history.subagents, { dispatch: true });
    this.dispatch({ type: "timeline_replacement", agentId, epoch: imported.head.epoch });
    this.timelineGuarantees.seed(
      agentId,
      (await this.timeline.readRows({ agentId })).map((row) => row.item),
      true,
      imported.head.seq,
    );
  }

  private readonly rewindReviews = new RewindReviews();
  /** Raw provider text of a live prompt whose goal instructions were removed for display. */
  private readonly goalPromptProviderText = new WeakMap<AgentStreamEvent, string>();

  /** A reviewed file restore: shows what would change and returns the token that authorizes it. */
  async previewRewind(
    agentId: string,
    messageId: string,
    mode: "files" | "both",
    actor: object,
    authorize: (file: string) => Promise<boolean>,
  ): Promise<AgentRewindPreview> {
    // Do not hydrate, resume or launch retained sessions for inspection.
    const agent = this.agents.get(agentId);
    if (agent && !agent.session.previewRewindFiles) throw new Error("REWIND_NO_PREVIEW");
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

  /**
   * Provider outcome, then the persisted handle, then the retirement. A known failure abandons the
   * rewind; an unknown one leaves it open. An unreported one stays open for the resumed session's
   * history to settle. The provider call is never repeated for one rewind.
   */
  private async rewindConversation(
    agent: ActiveManagedAgent,
    intent: TimelineRewindIntent,
    target: { providerMessageId: string; mode: RewindMode },
  ): Promise<"retired" | "unreported"> {
    const scope: TimelineScope = { agentId: agent.id };
    let result: ConversationRewindResult;
    try {
      result = (await invokeRewindCapability(agent.session, {
        messageId: target.providerMessageId,
        mode: target.mode,
      })) ?? { kind: "at_target" };
    } catch (error) {
      if (error instanceof RewindNotAppliedError) {
        await this.timeline.abandonRewind(scope, intent.id);
        throw error;
      }
      if (error instanceof RewindAppliedError) {
        await this.timeline.recordRewindCut(scope, intent.id, error.cut);
        await this.completeRewind(agent, intent.id);
        throw error.cause ?? error;
      }
      throw new RewindOutcomeUnknownError({ cause: error });
    }
    if (result.kind === "unreported") {
      await this.persistRewoundSession(agent);
      return "unreported";
    }
    await this.timeline.recordRewindCut(scope, intent.id, result);
    await this.completeRewind(agent, intent.id);
    return "retired";
  }

  /**
   * The provider finished the rewind without saying what it removed. Reloading resumes its
   * persisted session, whose replayed prompts settle the open rewind. A session without a
   * persisted handle would resume as a new, empty conversation, which proves nothing.
   */
  private async settleUnreportedRewind(agent: ActiveManagedAgent): Promise<void> {
    if (!agent.persistence) throw new RewindOutcomeUnknownError();
    const { rewind } = await this.trackAgentRegistrationOperation(
      this.runLifecycleMutation(agent.id, () => this.reloadSession(agent.id)),
    );
    if (rewind === "retired") return;
    if (rewind === "abandoned") {
      throw new RewindNotAppliedError(
        "The provider finished the rewind, but its history still contains the message",
      );
    }
    throw new RewindOutcomeUnknownError();
  }

  /** Persists the session the provider now continues, then commits the retirement. */
  private async completeRewind(agent: ActiveManagedAgent, intentId: string): Promise<void> {
    await this.persistRewoundSession(agent);
    const completion = await this.timeline.completeRewind({ agentId: agent.id }, intentId, {
      publish: (commit) => this.publishRetirement(agent.id, commit),
    });
    if (completion.kind === "unpublished") {
      this.logger.error(
        { err: completion.error, agentId: agent.id },
        "Failed to publish committed rewind",
      );
    }
  }

  private async persistRewoundSession(agent: ActiveManagedAgent): Promise<void> {
    // Rewind stages provider events under the run lock; publish its final state directly.
    this.refreshSessionPersistence(agent);
    await this.refreshSessionState(agent, { emit: false });
    await this.persistSnapshot(agent);
    this.emitState(agent, { persist: false });
  }

  /**
   * Settles a rewind left open by an earlier failure. A recorded provider outcome is committed
   * without calling the provider again. An unknown one is judged from the prompts the provider's
   * history replays when `judge` is set (a freshly resumed session); otherwise it stays open.
   */
  private async settleOpenRewind(
    agent: ActiveManagedAgent,
    options: { judge: boolean },
  ): Promise<RewindSettlement> {
    const scope: TimelineScope = { agentId: agent.id };
    const intent = (await this.timeline.describe(scope))?.rewind;
    if (!intent) return "none";
    if (intent.cut) {
      await this.completeRewind(agent, intent.id);
      return "retired";
    }
    if (!options.judge) throw new RewindOutcomeUnknownError();
    const verdict = await this.timeline.judgeRewind(
      scope,
      intent.id,
      await this.readProviderPromptIds(agent.session),
    );
    this.logger.info({ agentId: agent.id, intentId: intent.id, verdict }, "agent.rewind.judged");
    if (verdict.kind === "unchanged") {
      await this.timeline.abandonRewind(scope, intent.id);
      return "abandoned";
    }
    if (verdict.kind === "applied") {
      await this.timeline.recordRewindCut(scope, intent.id, verdict.cut);
      await this.completeRewind(agent, intent.id);
      return "retired";
    }
    return "open";
  }

  /** Stored history can hold a rewind an earlier runtime, or an earlier daemon, left open. */
  private async settleStoredRewind(agent: ManagedAgent): Promise<ManagedAgent> {
    if (!(await this.timeline.describe({ agentId: agent.id }))?.rewind) return agent;
    return (await this.settleRewindAfterResume(agent)).agent;
  }

  /**
   * Judges an open rewind from the history of a session that just resumed. The resume itself
   * succeeded; a rewind that still cannot settle stays open and is reported.
   */
  private async settleRewindAfterResume(
    snapshot: ManagedAgent,
  ): Promise<{ agent: ManagedAgent; rewind: RewindSettlement }> {
    let rewind: RewindSettlement = "open";
    try {
      rewind = await this.settleOpenRewind(this.requireSessionAgent(snapshot.id), { judge: true });
    } catch (error) {
      this.logger.warn({ err: error, agentId: snapshot.id }, "agent.rewind.settle_failed");
    }
    return { agent: this.getAgent(snapshot.id) ?? snapshot, rewind };
  }

  /** The prompt ids of the provider's current history, in order. Reads; records nothing. */
  private async readProviderPromptIds(session: AgentSession): Promise<string[]> {
    const ids: string[] = [];
    for await (const event of session.streamHistory()) {
      if (event.type !== "timeline" || event.item.type !== "user_message") continue;
      if (event.item.messageId && ids.at(-1) !== event.item.messageId)
        ids.push(event.item.messageId);
    }
    return ids;
  }

  /** The provider's id for the rewound prompt. Amble-submitted prompts need its acknowledgement. */
  private async resolveRewindTarget(agentId: string, messageId: string): Promise<string> {
    const submittedRow = await this.timeline.findSubmittedPrompt({ agentId }, messageId);
    if (submittedRow?.item.type !== "user_message" || submittedRow.item.messageId !== messageId) {
      return messageId;
    }
    if (!submittedRow.providerMessageId) {
      throw new Error("Cannot rewind before the provider acknowledges the submitted prompt");
    }
    return submittedRow.providerMessageId;
  }

  /** Lets host records kept per chat be removed together with the chat's history. */
  setAgentStateDeletedListener(listener: (agentId: string) => Promise<void>): void {
    this.agentStateDeletedListener = listener;
  }

  async deleteAgentState(agentId: string): Promise<void> {
    this.ambleRouting?.chats.leave(agentId);
    finishMultitaskTeam(this, agentId);
    this.answeredPermissions.forget(agentId);
    this.invalidateTimelineSnapshot(agentId);
    this.preapprovedChatsState?.forget(agentId);
    await this.discardRetainedAgentState(agentId);
    await this.disposeClosedOrArchivedAgent(agentId);
    await this.agentStateDeletedListener?.(agentId);
    await this.emitAgentLifecycle({ type: "deleted", agentId });
    await this.sentAttachmentArchive?.deleteAgent(agentId).catch((err: unknown) => {
      this.logger.warn({ err, agentId }, "Could not delete the copies of sent attachments");
    });
    // A childless agent has no provider-subagent parent row to delete its root via.
    await this.timeline.delete({ agentId });
  }

  async notifyAgentRemoved(
    agent: Pick<StoredAgentRecord, "id" | "workspaceId" | "internal" | "title">,
    context?: {
      wasActive?: boolean;
      hasQueuedMessageFrom?: (subscriberAgentId: string) => boolean;
    },
  ): Promise<void> {
    this.runs.discardAgentHistory(agent.id);
    this.dispatch({
      type: "agent_removed",
      agentId: agent.id,
      workspaceId: agent.workspaceId,
      internal: agent.internal === true,
      ...(agent.title !== undefined ? { title: agent.title } : {}),
      ...(context?.wasActive !== undefined ? { wasActive: context.wasActive } : {}),
      ...(context?.hasQueuedMessageFrom
        ? { hasQueuedMessageFrom: context.hasQueuedMessageFrom }
        : {}),
    });
    const callback = this.onAgentRemoved;
    if (!callback) return;
    try {
      await callback(agent.id, {
        ...(agent.title !== undefined ? { title: agent.title } : {}),
        wasActive: context?.wasActive ?? false,
        ...(context?.hasQueuedMessageFrom
          ? { hasQueuedMessageFrom: context.hasQueuedMessageFrom }
          : {}),
      });
    } catch (error) {
      this.logger.warn({ err: error, agentId: agent.id }, "onAgentRemoved callback failed");
    }
  }

  /**
   * The reply written since the latest prompt, or null when there is none. Read through the
   * timeline queue, so rows still being written are included.
   */
  async getReplySinceLatestPrompt(agentId: string): Promise<string | null> {
    if (!(await this.timeline.describe({ agentId }))) return null;
    const { rows } = await this.timeline.fetch({ agentId }, { direction: "tail", limit: 200 });
    const prompt = rows.findLastIndex((row) => row.item.type === "user_message");
    return lastAssistantMessageText(rows.slice(prompt + 1));
  }

  async getLastAssistantMessage(
    agentId: string,
    cursor?: AgentCompletionCursor | string | null,
  ): Promise<string | null> {
    const scope: TimelineScope = { agentId };
    const head = await this.timeline.describe(scope);
    if (!head) {
      return null;
    }
    // A string selects one turn by id; a cursor selects the turn's exact rows.
    if (cursor === undefined || typeof cursor === "string")
      return await this.timeline.lastAssistantMessage(scope, cursor);
    if (
      !cursor ||
      cursor.agentId !== agentId ||
      !cursor.turnId ||
      !Number.isSafeInteger(cursor.afterSeq) ||
      !Number.isSafeInteger(cursor.seq) ||
      cursor.afterSeq < 0 ||
      cursor.afterSeq > cursor.seq ||
      head.epoch !== cursor.epoch
    )
      return null;
    const rows = await this.timeline.readRows(scope);
    return this.getLastAssistantMessageFromTimeline(
      rows
        .filter(
          (row) =>
            row.seq > cursor.afterSeq && row.seq <= cursor.seq && row.turnId === cursor.turnId,
        )
        .map((row) => row.item),
    );
  }

  /** The current turn's bounds, or null when it did not survive (reload, rewind, replacement). */
  async captureAgentTimelineCursor(agentId: string): Promise<AgentCompletionCursor | null> {
    return this.timelineGuarantees.captureCursor(
      agentId,
      await this.timeline.describe({ agentId }),
    );
  }

  private getLastAssistantMessageFromTimeline(
    timeline: readonly AgentTimelineItem[],
  ): string | null {
    return lastAssistantMessageText(timeline.map((item) => ({ item })));
  }

  /** Wait until any in-flight provider switch for `agentId` has handed off into turn 1 or failed. */
  async waitForProviderSwitchUnlessAborted(
    agentId: string,
    signal: AbortSignal | undefined,
  ): Promise<void> {
    const wait = async () => {
      while (true) {
        const reservation = this.providerSwitchReservations.get(agentId);
        if (reservation) {
          await reservation.promise;
          continue;
        }
        const pendingSwitchWait = this.findPendingProviderSwitchWait(agentId);
        if (pendingSwitchWait) {
          await pendingSwitchWait;
          continue;
        }
        return;
      }
    };
    if (!signal) return await wait();
    if (signal.aborted) throw createAbortError(signal, "wait_for_agent aborted");
    let onAbort: () => void = () => undefined;
    const aborted = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(createAbortError(signal, "wait_for_agent aborted"));
      signal.addEventListener("abort", onAbort, { once: true });
    });
    try {
      await Promise.race([wait(), aborted]);
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  }

  /** Wait for an in-flight provider switch startup/reservation and/or starting foreground run. */
  private async waitForForegroundStart(agentId: string): Promise<void> {
    while (true) {
      const reservation = this.providerSwitchReservations.get(agentId);
      if (reservation) {
        await reservation.promise;
        continue;
      }
      const pendingSwitchWait = this.findPendingProviderSwitchWait(agentId);
      if (pendingSwitchWait) {
        await pendingSwitchWait;
        continue;
      }
      await this.runs.waitForForegroundStart(agentId);
      if (
        !this.providerSwitchReservations.has(agentId) &&
        !this.findPendingProviderSwitchWait(agentId)
      ) {
        return;
      }
    }
  }

  /** A provider start has no deadline of its own, so the caller's abort ends the wait for it. */
  private async waitForForegroundStartUnlessAborted(
    agentId: string,
    signal: AbortSignal | undefined,
  ): Promise<void> {
    if (!signal) return await this.waitForForegroundStart(agentId);
    if (signal.aborted) throw createAbortError(signal, "wait_for_agent aborted");
    let onAbort: () => void = () => undefined;
    const aborted = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(createAbortError(signal, "wait_for_agent aborted"));
      signal.addEventListener("abort", onAbort, { once: true });
    });
    try {
      await Promise.race([this.waitForForegroundStart(agentId), aborted]);
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  }

  async waitForAgentEvent(
    agentId: string,
    options?: WaitForAgentOptions,
  ): Promise<WaitForAgentResult> {
    if (
      !this.getAgent(agentId) &&
      !this.providerSwitchReservations.has(agentId) &&
      !this.hasActiveProviderSwitch(agentId)
    ) {
      throw new Error(`Agent ${agentId} not found`);
    }
    // A provider switch or starting run publishes its running state only once the replacement
    // session is registered and its turn starts. Until then the replayed state below is either
    // absent or the idle state before the run, which would fail or end the wait early.
    await this.waitForForegroundStartUnlessAborted(agentId, options?.signal);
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
    const initialBusy = isStartingOrRunning(initialStatus) || hasForegroundTurn;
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
        isStartingOrRunning(initialStatus) ||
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
        // The status is the one that finished the wait, not whatever arrives while the
        // last message is read.
        const status = currentStatus;
        void this.getLastAssistantMessage(agentId)
          .then((lastMessage) => {
            resolvePromise({
              status,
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
            if (isStartingOrRunning(event.agent.lifecycle)) {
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
      // The replayed state can finish the wait before `subscribe` returns.
      if (finished) cleanup();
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
      providerImport?: ProviderImportRegistration;
      persistence?: AgentPersistenceHandle;
      /**
       * Without history in the timeline, import the provider's own history into it before the
       * agent is registered. A failed read leaves the agent unregistered and the timeline absent.
       */
      importMissingHistory?: boolean;
      lastUsage?: AgentUsage;
      storedRuntimeInfo?: AgentRuntimeInfo;
      sessionMetrics?: AgentMetric[];
      lastError?: string;
      lastSettledTurnId?: string | null;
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
      previousSessions?: AgentPersistenceHandle[];
      publishWhenReady?: boolean;
      workspaceId?: string;
      owner?: AgentOwner;
      background?: boolean;
      launchEnv?: Record<string, string>;
    },
  ): Promise<ManagedAgent> {
    let registered = false;
    let importedHistory = false;
    const resolvedAgentId = validateAgentId(agentId, "registerSession");
    try {
      this.assertAcceptingAgentRegistrations();
      const config = this.withOpenedOptions({ config: openedConfig, session });
      if (this.agents.has(resolvedAgentId)) {
        throw new Error(`Agent with id ${resolvedAgentId} already exists`);
      }
      const initialPersistedTitle = await this.resolveInitialPersistedTitle(
        resolvedAgentId,
        config,
        options?.initialTitle ?? null,
      );

      const now = new Date();
      // Read history before publishing the agent: a provider failure must leave the
      // session unregistered so the registration catch closes it.
      const timelineInit = await this.initializeAgentTimelineForRegister({
        agentId: resolvedAgentId,
        session,
        now,
        // Nothing about an internal agent is on disk, its history included.
        inMemory: config.internal === true,
        options,
      });

      importedHistory = timelineInit.kind === "imported";

      const replacement = this.buildManagedAgentForRegister({
        resolvedAgentId,
        session,
        config,
        effectiveOptions: this.openedEffectiveOptions({
          session,
          launchedOptions: options.launchedOptions,
        }),
        now,
        background: options?.background === true,
        options:
          timelineInit.kind === "imported" &&
          timelineInit.sessionMetrics !== undefined &&
          options.sessionMetrics === undefined
            ? { ...options, sessionMetrics: timelineInit.sessionMetrics }
            : options,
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

      // Archive enumerates live agents before marking the workspace archived.
      // Check after history replay, immediately before the agent becomes visible.
      if (options.providerImport) {
        await options.providerImport.assertWorkspaceActive();
      }
      this.assertAcceptingAgentRegistrations();
      this.runtimeCleanupIdentities.set(session, Object.freeze({ openedAt: Date.now() }));
      this.agents.set(resolvedAgentId, managed);
      await this.activateRegisteredSession(managed);
      this.adoptRegisteredSession(session, config, resolvedAgentId, managed, options);
      this.idleRuntimeActivity.touch(resolvedAgentId);
      // The agent now runs this launch, so its plugin open describes the running session.
      this.pluginSessions?.sessionLaunched(resolvedAgentId);
      // Initialize previousStatus to track transitions
      this.previousStatuses.set(resolvedAgentId, managed.lifecycle);
      await this.applyInitialRegisterTimeline(managed, session, timelineInit);
      await this.refreshRuntimeInfo(managed, { emit: false });
      this.assertAgentRegistrationActive(managed);
      await this.persistSnapshot(
        managed,
        buildInitialRegisterPersistOptions(initialPersistedTitle, options?.previousSessions),
      );
      this.assertAgentRegistrationActive(managed);
      if (!options?.publishWhenReady) {
        this.emitState(managed, { persist: false });
      }

      await this.refreshSessionState(managed, { emit: false });
      const heldRequests = this.holdToolPolicyRequests(managed);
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
      for (const request of heldRequests) {
        const { provider } = request;
        this.enqueueSessionEvent(managed.id, { type: "permission_requested", provider, request });
      }
      await this.drainSessionEvents(managed.id);
      this.assertAgentRegistrationActive(managed);
      registered = true;
      return { ...managed };
    } catch (error) {
      if (!registered) {
        const partial = this.agents.get(resolvedAgentId);
        if (partial?.session === session) {
          // Inserted before its first save failed: retire the partial registration so a
          // caller never observes an agent whose durable record does not exist.
          partial.unsubscribeSession?.();
          this.agents.delete(resolvedAgentId);
          this.runtimeCleanupIdentities.delete(session);
          this.previousStatuses.delete(resolvedAgentId);
          if (this.acceptingAgentRegistrations) {
            await this.timeline.delete({ agentId: resolvedAgentId }).catch(() => undefined);
          } else {
            // The shutdown barrier stopped this launch rather than the provider. The chat is
            // already stored, so record how it ended instead of leaving it resumable from a
            // session this daemon discards.
            const interrupted = await this.prepareAgentForClosure(partial, "agent closed");
            interrupted.restartRecovery = undefined;
            await this.persistSnapshot(interrupted).catch(() => undefined);
          }
        }
        if (options.providerImport) {
          await this.discardUnregisteredImport(resolvedAgentId, { importedHistory });
        }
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
    const resumed =
      options?.isRestartRecovery ||
      (agent.restartRecovery?.turnId === turnId && agent.restartRecovery?.resumed);
    const previousRoutingBlock =
      agent.restartRecovery?.turnId === turnId
        ? agent.restartRecovery?.routingEntryBlocked
        : undefined;
    const routingEntryBlocked =
      previousRoutingBlock === true ? true : (options?.routingEntryBlocked ?? previousRoutingBlock);
    agent.restartRecovery = {
      turnId,
      ...(resumed ? { resumed: true } : {}),
      ...(routingEntryBlocked !== undefined ? { routingEntryBlocked } : {}),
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

  private async applyInitialRegisterTimeline(
    managed: ActiveManagedAgent,
    session: AgentSession,
    timelineInit:
      | { kind: "created" }
      | { kind: "kept" }
      | {
          kind: "imported";
          subagents: ProviderSubagentStreamEvent[];
          sessionMetrics?: AgentMetric[];
        },
  ): Promise<void> {
    if (timelineInit.kind === "imported" && timelineInit.subagents.length > 0) {
      await this.applyProviderSubagentHistory(managed.id, timelineInit.subagents, {
        dispatch: false,
      });
    }
    if (session.initialTimeline?.length) {
      // Opening notices belong once on a newly created timeline; imported and kept histories
      // already carry them.
      if (timelineInit.kind === "created") {
        await this.timeline.append(
          { agentId: managed.id },
          projectImportedTimelineEntries(managed.provider, session.initialTimeline),
        );
      }
      this.refreshSessionPersistence(managed);
    }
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
      if (this.botNativeMcp && !(await this.botNativeMcp.register(session, launchConfig)))
        throw new Error("BOT_CONNECTIONS_PROVIDER_UNSUPPORTED");
    } catch (error) {
      await this.closeUnregisteredSession(session);
      throw error;
    }
    if (
      Object.keys(stripInternalAmbleMcpServer(launchConfig).mcpServers ?? {}).length === 0 ||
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

  private assertVoiceSpeakSupportIfRequired(
    session: AgentSession,
    launchConfig: AgentSessionConfig,
    launchContext: AgentLaunchContext,
    options?: { requireVoiceSpeak?: boolean },
  ): void {
    if (!options?.requireVoiceSpeak) {
      return;
    }
    const hasNativeSpeak = launchContext.paseoTools?.tools.has("speak") === true;
    const supportsHttpMcp = supportsHttpMcpServers(session.capabilities);
    const hasMcpSpeak =
      // Modified by Amble: Amble's internal MCP server is named `amble` (runtime-mcp-config.ts).
      Boolean(launchConfig.mcpServers?.[AMBLE_MCP_SERVER_NAME]) && supportsHttpMcp;
    if (hasNativeSpeak || hasMcpSpeak) {
      return;
    }
    throw new Error(
      `Voice mode is unavailable for provider '${launchConfig.provider}': the session does not expose Amble's 'speak' tool (requires native Amble tool support or HTTP MCP server support).`,
    );
  }

  /** Initializes or preserves the agent timeline before registration. */
  private async initializeAgentTimelineForRegister(params: {
    agentId: string;
    session: AgentSession;
    now: Date;
    inMemory: boolean;
    options:
      | {
          providerImport?: ProviderImportRegistration;
          persistence?: AgentPersistenceHandle;
          importMissingHistory?: boolean;
          createdAt?: Date;
          updatedAt?: Date;
        }
      | undefined;
  }): Promise<
    | { kind: "created" }
    | { kind: "kept" }
    | { kind: "imported"; subagents: ProviderSubagentStreamEvent[]; sessionMetrics?: AgentMetric[] }
  > {
    const { agentId, session, now, inMemory, options } = params;
    const scope: TimelineScope = { agentId };
    if (options?.providerImport) {
      const result = await this.timeline.importHistory(scope, options.providerImport.history, {
        timestamp: (options.updatedAt ?? options.createdAt ?? now).toISOString(),
        inMemory,
      });
      return result.kind === "imported" ? { kind: "imported", subagents: [] } : { kind: "kept" };
    }
    if (await this.timeline.describe(scope)) return { kind: "kept" };
    if (!options?.importMissingHistory) {
      await this.timeline.create(scope, { timestamp: now.toISOString() }, { inMemory });
      return { kind: "created" };
    }
    // Goal proofs are restored onto the agent after registration; read them from the record.
    const history = await this.readProviderHistory(
      agentId,
      session.streamHistory(),
      (await this.registry?.get(agentId))?.goalHistoryProofs,
    );
    const result = await this.timeline.importHistory(scope, history.entries, {
      timestamp: now.toISOString(),
      inMemory,
    });
    return result.kind === "imported"
      ? {
          kind: "imported",
          subagents: history.subagents,
          ...(history.sessionMetrics !== undefined
            ? { sessionMetrics: history.sessionMetrics }
            : {}),
        }
      : { kind: "kept" };
  }

  /**
   * Reads a provider history to its end before anything is written, so a stream that fails
   * halfway changes nothing.
   */
  private async readProviderHistory(
    agentId: string,
    stream: AsyncIterable<AgentStreamEvent>,
    goalHistoryProofs: readonly GoalHistoryProof[] = [],
  ): Promise<ProviderHistory> {
    const history: ProviderHistory = { entries: [], subagents: [], replies: [] };
    // Finds the footer row a replayed turn's stats belong on, by the same rule live turns use.
    const projection = new TimelineProjection();
    for await (const rawEvent of stream) {
      const event = limitAgentStreamEventContent(rawEvent);
      if (event.type === "provider_subagent") {
        history.subagents.push(event);
      } else if (event.type === "timeline") {
        if (
          event.historyReply &&
          event.item.type === "assistant_message" &&
          event.item.messageId === event.historyReply.messageId
        ) {
          history.replies.push(event.historyReply);
        }
        for (const item of projectAgentMessages(event.item)) {
          // Goal instructions and receipts never become visible history; a sanitized prompt keeps
          // the text the provider received so provider-history sync still matches it.
          const shown = sanitizeGoalHistoryItem(item, goalHistoryProofs, event.turnId);
          const sanitizedPrompt =
            shown.type === "user_message" &&
            item.type === "user_message" &&
            shown.text !== item.text;
          // A prompt that was only goal instructions has no visible row, as in the live timeline.
          if (sanitizedPrompt && !shown.text.trim()) continue;
          history.entries.push({
            ...toTimelineEntry({ ...event, item: this.withSentAttachments(agentId, shown) }),
            ...(sanitizedPrompt ? { providerPromptText: item.text } : {}),
          });
          projection.append({
            seq: history.entries.length,
            timestamp: event.timestamp ?? "",
            item: shown,
          });
        }
      } else if (event.type === "turn_completed") {
        const metrics = sanitizeAgentMetrics(event.metrics);
        if (metrics.length > 0) {
          const footer = projection.stampTurnMetrics(metrics);
          if (footer) {
            history.entries[footer.seqEnd - 1] = {
              ...history.entries[footer.seqEnd - 1],
              turnMetrics: metrics,
            };
          }
        }
      } else if (event.type === "session_metrics_updated") {
        history.sessionMetrics = sanitizeAgentMetrics(event.metrics);
      }
    }
    return history;
  }

  private async applyProviderSubagentHistory(
    agentId: string,
    events: readonly ProviderSubagentStreamEvent[],
    options: { dispatch: boolean },
  ): Promise<void> {
    for (const update of await this.providerSubagents.applyHistory(agentId, events)) {
      if (options.dispatch) this.dispatch({ type: "provider_subagent", event: update });
    }
  }

  private buildManagedAgentForRegister(params: {
    resolvedAgentId: string;
    session: AgentSession;
    config: AgentSessionConfig;
    effectiveOptions: ProviderOptions;
    now: Date;
    background: boolean;
    options:
      | {
          createdAt?: Date;
          updatedAt?: Date;
          lastUserMessageAt?: Date | null;
          labels?: Record<string, string>;
          metadata?: AgentMetadata;
          lastUsage?: AgentUsage;
          storedRuntimeInfo?: AgentRuntimeInfo;
          sessionMetrics?: AgentMetric[];
          lastError?: string;
          lastSettledTurnId?: string | null;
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
    const { resolvedAgentId, session, config, effectiveOptions, now, options = {} } = params;
    return {
      id: resolvedAgentId,
      provider: config.provider,
      cwd: config.cwd,
      workspaceId: options.workspaceId,
      owner: options.owner,
      launchEnv: options.launchEnv,
      session,
      capabilities: { ...session.capabilities },
      config,
      // What the session opened with. Provider defaults edited later reach it when it next opens.
      effectiveOptions,
      runtimeInfo: this.historySessions.has(session) ? options.storedRuntimeInfo : undefined,
      lifecycle: "initializing",
      createdAt: options.createdAt ?? now,
      updatedAt: options.updatedAt ?? now,
      availableModes: [],
      currentModeId: null,
      pendingPermissions: new Map<string, AgentPermissionRequest>(),
      bufferedPermissionResolutions: new Map(),
      inFlightPermissionResponses: new Set(),
      policyAnsweredPermissions: new Set(),
      pendingTurnClaim: null,
      activeForegroundTurnId: null,
      activeTurnId: null,
      activeTurnStartedAt: null,
      foregroundTurnWaiters: new Set<ForegroundTurnWaiter>(),
      finalizedForegroundTurnIds: new Set<string>(),
      unsubscribeSession: null,
      persistence: normalizePersistenceForConfig(
        options.persistence ?? session.describePersistence(),
        config,
      ),
      lastUserMessageAt: options.lastUserMessageAt ?? null,
      lastUsage: options.lastUsage,
      sessionMetrics: options.sessionMetrics,
      lastError: options.lastError,
      lastSettledTurnId: options.lastSettledTurnId ?? null,
      attention: resolveInitialAttention(options.attention),
      internal: config.internal ?? false,
      background: params.background,
      ...agentEntityData(options),
      restartRecovery: options?.restartRecovery,
      crossHostLocalWorker: options?.crossHostLocalWorker,
    } as ActiveManagedAgent;
  }

  private async prepareAgentForClosure(
    agent: LiveManagedAgent,
    cancelReason: string,
    retainGoal = false,
  ): Promise<ManagedAgentClosed> {
    this.agentStreamCoalescer.flushAndDiscard(agent.id);
    if (!retainGoal) this.managedGoals.forget(agent.id);
    this.unsavedPositions.delete(agent.id);
    // The flushed output belongs before the closed state.
    await this.timeline.settled({ agentId: agent.id });
    this.agents.delete(agent.id);
    this.idleRuntimeActivity.forget(agent.id);
    this.timeline.forgetResidentSizes(agent.id);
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
      // Closing drops the pending requests; the next start must still know it was waiting.
      ...(agent.restartRecovery && agent.pendingPermissions.size
        ? { restartRecovery: { ...agent.restartRecovery, awaitingPermission: true } }
        : {}),
      lifecycle: "closed",
      session: null,
      activeForegroundTurnId: null,
      activeTurnId: null,
      activeTurnStartedAt: null,
      pendingPermissions: new Map(),
      bufferedPermissionResolutions: new Map(),
      inFlightPermissionResponses: new Set(),
      policyAnsweredPermissions: new Set(),
      pendingTurnClaim: null,
      foregroundTurnWaiters: new Set(),
      finalizedForegroundTurnIds: new Set(),
      unsubscribeSession: null,
    };
  }

  private async disposeClosedOrArchivedAgent(agentId: string): Promise<void> {
    // Shutdown closes every agent; that is not the person closing the chat.
    if (!this.onAgentClosedOrArchived || !this.acceptingAgentRegistrations) return;
    try {
      await this.onAgentClosedOrArchived(agentId);
    } catch (error) {
      this.logger.warn(
        { err: error, agentId },
        "Failed to clean up closed or archived agent resources",
      );
    }
  }

  private async discardRetainedAgentState(agentId: string): Promise<void> {
    const removed = await this.providerSubagents.deleteParent(agentId);
    this.discardRuntimeState(agentId);
    for (const event of removed) this.publishProviderSubagent(event);
  }

  /** What a previous session of the agent left in this process; its saved history stays. */
  private discardRuntimeState(agentId: string): void {
    this.paseoToolPolicies.delete(agentId);
    this.detachPluginTools(agentId);
    this.mcpTokenRegistry.revoke(agentId);
    this.clearProviderBackgroundWork(agentId);
    this.runs.discardAgentHistory(agentId);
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
    const unsubscribe = agent.session.subscribe(
      (event, delivery) => {
        if (this.agents.get(agentId) === agent) this.noteAgentActivity(agentId);
        this.enqueueSessionEvent(agentId, event, delivery);
      },
      { timelineOwner: true },
    );
    agent.unsubscribeSession = unsubscribe;
  }

  private enqueueSessionEvent(
    agentId: string,
    event: AgentStreamEvent,
    delivery?: TimelineDelivery,
  ): void {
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
      steerBarrier.events.push({ event, delivery });
      return;
    }
    const pendingRun = this.runs.getPendingRun(agentId);
    if (pendingRun?.start.status === "pending") {
      // Rewinds never start a turn. Permission requests can block the rewind, and
      // subagent updates belong to children of turns that already started.
      if (
        pendingRun.holdsRewind &&
        (event.type === "permission_requested" || event.type === "provider_subagent")
      ) {
        this.enqueueSessionQueueItem(agentId, { kind: "event", event, delivery });
        return;
      }
      pendingRun.stagedEvents.push({ event, delivery });
      return;
    }
    this.enqueueSessionQueueItem(agentId, { kind: "event", event, delivery });
  }

  private enqueueSessionQueueItem(agentId: string, item: SessionEventQueueItem): void {
    let queue = this.sessionEventQueues.get(agentId);
    if (!queue) {
      queue = [];
      this.sessionEventQueues.set(agentId, queue);
    }
    queue.push(item);
    if (this.sessionEventTails.has(agentId)) {
      return;
    }
    const pump = Promise.resolve().then(() => this.pumpSessionEventQueue(agentId));
    this.sessionEventTails.set(agentId, pump);
    this.trackBackgroundTask(pump);
  }

  private takeProviderSubagentTimelineBatch(
    queue: SessionEventQueueItem[],
    provider: AgentProvider,
    subagentId: string,
    first: { item: AgentTimelineItem; timestamp?: string },
  ): Array<{ item: AgentTimelineItem; timestamp?: string }> {
    const batch = [first];
    while (batch.length < MAX_PROVIDER_SUBAGENT_TIMELINE_BATCH && queue.length > 0) {
      const next = queue[0];
      if (
        next.kind !== "event" ||
        next.event.type !== "provider_subagent" ||
        next.event.provider !== provider ||
        next.event.event.type !== "timeline" ||
        next.event.event.id !== subagentId
      ) {
        break;
      }
      queue.shift();
      batch.push({ item: next.event.event.item, timestamp: next.event.event.timestamp });
    }
    return batch;
  }

  private async dispatchQueuedEvent(
    agentId: string,
    current: ActiveManagedAgent,
    { event, delivery }: SessionEvent,
    queue: SessionEventQueueItem[],
  ): Promise<void> {
    if (event.type === "provider_subagent" && event.event.type === "timeline") {
      const batch = this.takeProviderSubagentTimelineBatch(queue, event.provider, event.event.id, {
        item: event.event.item,
        timestamp: event.event.timestamp,
      });
      const updates = await this.providerSubagents.applyTimelineBatch(
        current.id,
        event.provider,
        event.event.id,
        batch,
      );
      for (const update of updates) {
        this.publishProviderSubagent(update);
      }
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
    if (event.type === "process_output_handled") {
      await this.saveHandledOutput(current.id, event.save);
      return;
    }
    await this.dispatchSessionEvent(current, event, delivery);
  }

  private async pumpSessionEventQueue(agentId: string): Promise<void> {
    try {
      while (true) {
        const queue = this.sessionEventQueues.get(agentId);
        if (!queue || queue.length === 0) {
          this.sessionEventQueues.delete(agentId);
          return;
        }
        const head = queue.shift()!;
        if (head.kind === "barrier") {
          await head.wait.catch(() => undefined);
          continue;
        }
        const current = this.agents.get(agentId);
        if (!current || current.session == null) {
          continue;
        }
        try {
          await this.dispatchQueuedEvent(agentId, current, head, queue);
        } catch (err) {
          this.logger.error(
            { err, agentId, eventType: head.event.type },
            "Failed to process session event",
          );
        }
      }
    } finally {
      const remaining = this.sessionEventQueues.get(agentId);
      if (!remaining || remaining.length === 0) {
        this.sessionEventQueues.delete(agentId);
        this.sessionEventTails.delete(agentId);
      } else {
        const nextPump = Promise.resolve().then(() => this.pumpSessionEventQueue(agentId));
        this.sessionEventTails.set(agentId, nextPump);
        this.trackBackgroundTask(nextPump);
      }
    }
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

  /**
   * A daemon that takes the process over later starts after the saved position, so the position
   * is saved only once the timeline holds everything the output before it said.
   */
  private async saveHandledOutput(agentId: string, save: () => void): Promise<void> {
    if (this.agentStreamCoalescer.hasBuffered(agentId)) {
      this.unsavedPositions.set(agentId, save);
      return;
    }
    this.unsavedPositions.delete(agentId);
    await this.timeline.settled({ agentId });
    save();
  }

  private saveFlushedPosition(agentId: string): void {
    const save = this.unsavedPositions.get(agentId);
    if (!save) return;
    this.unsavedPositions.delete(agentId);
    this.trackBackgroundTask(this.timeline.settled({ agentId }).then(save, () => undefined));
  }

  private async dispatchSessionEvent(
    agent: ActiveManagedAgent,
    event: AgentStreamEvent,
    delivery?: TimelineDelivery,
  ): Promise<void> {
    const terminalTurnId = getAgentStreamEventTurnId(event) ?? agent.activeForegroundTurnId;
    if (isTurnTerminalEvent(event) && terminalTurnId === agent.activeForegroundTurnId) {
      finishMultitaskTeam(this, agent.id);
    }
    if (event.type === "provider_subagent") {
      const write = this.providerSubagents.apply(agent.id, event.provider, event.event);
      const starting = event.event.type === "upsert" && event.event.status === "running";
      if (starting) this.pendingProviderStarts.add(write);
      let update;
      try {
        update = await write;
        if (update && starting) this.markProviderSubagentRunning(agent.id, event.event.id);
      } finally {
        if (starting) this.pendingProviderStarts.delete(write);
      }
      if (!update) return;
      this.publishProviderSubagent(update);
      return;
    }
    if (event.type === "usage_observed") {
      this.usageResets.observe(agent.provider, event.windows);
      for (const listener of this.usageListeners) listener(agent.id, event);
      return;
    }
    if (event.type === "command_finished") {
      this.refreshWorkspaceAfterCommand(agent.id, event.command);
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

    const shouldNotifyWaiters = await this.handleStreamEvent(agent, event, { delivery });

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
    options?: {
      title?: string | null;
      internal?: boolean;
      previousSessions?: AgentPersistenceHandle[];
      pendingFields?: () => Pick<ManagedAgent, "metadata"> | Pick<ManagedAgent, "labels">;
    },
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

  /** A metadata or label patch that cannot be stored leaves the live agent as it was. */
  private async applyStoredPatch(
    agent: ManagedAgent,
    fields: () => Pick<ManagedAgent, "metadata"> | Pick<ManagedAgent, "labels">,
  ): Promise<void> {
    if (!this.registry || agent.internal) {
      Object.assign(agent, fields());
      this.touchUpdatedAt(agent);
    } else {
      await this.persistSnapshot(agent, { pendingFields: fields });
    }
    this.emitState(agent, { persist: false });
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
      agent.availableModesLoaded = true;
    } catch {
      agent.availableModes = [];
      agent.availableModesLoaded = false;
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
    // A history reader has no new runtime settings to replace the saved snapshot.
    if (this.historySessions.has(agent.session) && agent.runtimeInfo) return;
    try {
      const newInfo = await agent.session.getRuntimeInfo();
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
    if (event.item.type === "user_message") {
      const providerText = event.item.text;
      event = {
        ...event,
        item: sanitizeGoalHistoryItem(event.item, agent.goalHistoryProofs ?? [], event.turnId),
      };
      // The row shows the sanitized prompt but keeps what the provider received, so a later
      // provider-history sync matches this prompt instead of reporting a divergence.
      if (event.item.type === "user_message" && event.item.text !== providerText)
        this.goalPromptProviderText.set(event, providerText);
    }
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

    if (!options?.fromHistory) {
      if (streamEventRecordsActivity({ event, lifecycle: agent.lifecycle })) {
        this.touchUpdatedAt(agent);
      }
      if (this.agentStreamCoalescer.handle(agent.id, event)) {
        this.traceCoalescerBuffered(agent, event, eventTurnId);
        return false;
      }
      this.agentStreamCoalescer.flushFor(agent.id);
      // A flushed chunk is committed and published before this event, e.g. a terminal status.
      await this.timeline.settled({ agentId: agent.id });
    }

    let terminalDisposition: ActiveTurnTerminalDisposition = "untracked";
    if (isTurnTerminalEvent(event)) {
      terminalDisposition = this.applyActiveTurnTerminal(
        agent,
        eventTurnId,
        options?.fromHistory === true,
      );
    }

    const flags: StreamEventFlags = { shouldDispatchEvent: true, shouldNotifyWaiters: true };

    event = await this.recordStreamEvent({
      agent,
      event,
      options,
      isForegroundEvent,
      eventTurnId,
      terminalDisposition,
      flags,
    });

    let wakeQueuedFollowUp = false;
    if (isTurnTerminalEvent(event)) {
      wakeQueuedFollowUp = this.finalizeStreamTurn({
        agent,
        event,
        options,
        isForegroundEvent,
        eventTurnId,
        terminalDisposition,
      });
    }
    if (!options?.fromHistory && flags.shouldDispatchEvent) {
      this.dispatchStream(agent.id, this.withNextTurnPending(agent, event), {
        timestamp: new Date().toISOString(),
      });
    }
    if (wakeQueuedFollowUp) {
      this.queuedFollowUpHook?.onForegroundTurnFinalized(agent.id);
    }

    this.traceHandleStreamEventEnd(agent, event, eventTurnId, flags);

    return flags.shouldNotifyWaiters;
  }

  private withNextTurnPending(
    agent: ActiveManagedAgent,
    event: AgentStreamEvent,
  ): AgentStreamEvent {
    if (
      agent.pendingTurnClaim !== null &&
      (event.type === "turn_completed" || event.type === "turn_canceled")
    ) {
      return { ...event, nextTurnPending: true };
    }
    return event;
  }

  private finalizeStreamTurn(params: Omit<StreamEventDispatch, "flags">): boolean {
    const { agent, event, options, isForegroundEvent, eventTurnId, terminalDisposition } = params;
    // Keep the idle transition next to its state emission. A runtime refresh during the
    // timeline write must not publish the finish before we can supply its turn ID.
    if (
      (event.type === "turn_completed" || event.type === "turn_canceled") &&
      terminalDisposition !== "stale" &&
      !isForegroundEvent &&
      !agent.activeForegroundTurnId &&
      agent.lifecycle !== "idle" &&
      agent.pendingTurnClaim !== "replacement"
    ) {
      (agent as ActiveManagedAgent).lifecycle = agent.historySaveError ? "error" : "idle";
    }

    if (options?.fromHistory) return false;
    const settledTurnId =
      terminalDisposition !== "stale" ? (eventTurnId ?? randomUUID()) : undefined;
    if (settledTurnId) {
      agent.lastSettledTurnId = settledTurnId;
    }
    const pendingRun = this.runs.getPendingRun(agent.id);
    const notificationSources = pendingRun?.notificationSources;
    const suppressRoutineCompletion = pendingRun?.suppressRoutineCompletion === true;
    const goalRunToken = pendingRun?.token;
    this.runs.settleTerminalRun(agent.id, eventTurnId, settledTurnId);
    let wakeQueuedFollowUp = false;
    if (isForegroundEvent) {
      wakeQueuedFollowUp = this.finalizeForegroundTurn(
        agent,
        eventTurnId,
        notificationSources,
        suppressRoutineCompletion,
        event.type === "turn_canceled",
      );
    } else if (terminalDisposition !== "stale" && !agent.activeForegroundTurnId) {
      // Publish autonomous readiness only after the tracked run has settled.
      this.emitState(agent, {
        finishedTurnId: eventTurnId,
        turnCanceled: event.type === "turn_canceled",
      });
    }
    this.settleManagedGoalEvent(agent, event, goalRunToken, terminalDisposition);
    return wakeQueuedFollowUp;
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
    const modelChanged = Object.prototype.hasOwnProperty.call(patch, "model");
    this.storeOptionsPatch({ agent, patch });
    this.updateEffectiveOptions({ agent, sent: {}, reported: patch });
    if (modelChanged) agent.lastUsage = markPromptCacheCold(agent.lastUsage);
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

  /**
   * Applies the event by type, then stamps a completed turn's metrics, returning the event as
   * stamped. A live terminal event still ends the turn when its record fails to write.
   * In that case, the failure is logged.
   */
  private async recordStreamEvent(params: StreamEventDispatch): Promise<AgentStreamEvent> {
    const { agent, options, eventTurnId, terminalDisposition } = params;
    const event = withTurnMetrics(params);
    try {
      await this.dispatchStreamEventByType({ ...params, event });
      if (event.type === "turn_completed" && event.metrics && terminalDisposition !== "stale") {
        await this.timeline.stampTurnMetrics({ agentId: agent.id }, event.metrics, {
          turnId: event.turnId,
        });
      }
    } catch (error) {
      if (options?.fromHistory || !isTurnTerminalEvent(event)) throw error;
      this.logger.error(
        { err: error, agentId: agent.id, turnId: eventTurnId, eventType: event.type },
        "Failed to record how the turn ended",
      );
    }
    return event;
  }

  private dispatchStreamEventByType(params: StreamEventDispatch): Promise<void> | undefined {
    const { agent, event, options, isForegroundEvent, eventTurnId, terminalDisposition, flags } =
      params;
    this.applyTaskBudgetAccounting(agent, event, options, flags);
    switch (event.type) {
      case "thread_started":
        this.onStreamThreadStarted(agent);
        return undefined;
      case "usage_updated": {
        const warmUntil = resolvePromptCacheWarmUntil({
          provider: agent.provider,
          usage: event.usage,
          previous: agent.lastUsage?.promptCacheWarmUntil,
        });
        agent.lastUsage =
          warmUntil === undefined
            ? event.usage
            : { ...event.usage, promptCacheWarmUntil: warmUntil };
        this.emitState(agent);
        return undefined;
      }
      case "session_metrics_updated":
        // Clients read these from the agent snapshot; the event itself is not on the wire.
        agent.sessionMetrics = sanitizeAgentMetrics(event.metrics);
        flags.shouldDispatchEvent = false;
        this.emitState(agent);
        return undefined;
      case "mode_changed":
        this.applyObservedMode(agent, event.currentModeId);
        agent.availableModes = event.availableModes;
        agent.availableModesLoaded = true;
        if (agent.runtimeInfo) {
          agent.runtimeInfo = { ...agent.runtimeInfo, modeId: event.currentModeId };
        }
        this.refreshSessionPersistence(agent);
        flags.shouldDispatchEvent = false;
        this.emitState(agent);
        return undefined;
      case "model_changed":
        agent.runtimeInfo = event.runtimeInfo;
        agent.config.model = event.runtimeInfo.model ?? agent.config.model;
        if (!agent.persistence && event.runtimeInfo.sessionId) {
          agent.persistence = normalizePersistenceForConfig(
            { provider: agent.provider, sessionId: event.runtimeInfo.sessionId },
            agent.config,
          );
        }
        this.applyObservedMode(agent, event.runtimeInfo.modeId ?? agent.currentModeId);
        agent.lastUsage = markPromptCacheCold(agent.lastUsage);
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
    options: HandleStreamEventOptions | undefined;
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
        const replayed = this.withSentAttachments(agent.id, item);
        await this.timeline.append({ agentId: agent.id }, [
          toTimelineEntry({ ...event, item: replayed }),
        ]);
        continue;
      }

      const providerPromptText =
        item.type === "user_message" ? this.goalPromptProviderText.get(event) : undefined;
      // A prompt that was only goal instructions has no visible row; provider history skips it too.
      if (providerPromptText !== undefined && item.type === "user_message" && !item.text.trim())
        continue;
      await this.recordAndDispatchTimelineItem(agent.id, item, event.provider, event.turnId, {
        ...(providerPromptText !== undefined ? { providerPromptText } : {}),
        delivery: options?.delivery,
        onRecorded: () => {
          flags.shouldNotifyWaiters = true;
        },
      });
    }
  }

  /**
   * Decides what a completed turn shows and records it on the turn's footer row, so
   * the live event and a later timeline fetch agree.
   */
  private onStreamTurnCompleted(params: {
    agent: ActiveManagedAgent;
    event: Extract<AgentStreamEvent, { type: "turn_completed" }>;
    eventTurnId: string | undefined;
    terminalDisposition: ActiveTurnTerminalDisposition;
  }): void {
    const { agent, event, eventTurnId, terminalDisposition } = params;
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
      const warmUntil = resolvePromptCacheWarmUntil({
        provider: agent.provider,
        usage: event.usage,
        previous: agent.lastUsage?.promptCacheWarmUntil,
      });
      agent.lastUsage = {
        ...agent.lastUsage,
        ...event.usage,
        ...(warmUntil === undefined ? {} : { promptCacheWarmUntil: warmUntil }),
      };
    }
    // If no usage on turn_completed, keep lastUsage as-is so context window
    // data accumulated during streaming isn't lost when the provider omits
    // it from the completion event.
    agent.lastError = agent.historySaveError;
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
    this.resolvePendingPermissionsForAgent(agent, event.provider, options, "Turn failed");
    await this.appendSystemErrorTimelineMessage(
      agent,
      event.provider,
      this.formatTurnFailedMessage(event),
      { ...options, limit: event.limit },
    );
    if (!options?.fromHistory && !isForegroundEvent && !agent.activeForegroundTurnId)
      this.accountSwitch.onAutonomousTurnFailed(agent, event);
  }

  private onStreamTurnCanceled(params: {
    agent: ActiveManagedAgent;
    event: Extract<AgentStreamEvent, { type: "turn_canceled" }>;
    eventTurnId: string | undefined;
    terminalDisposition: ActiveTurnTerminalDisposition;
    options:
      | {
          fromHistory?: boolean;
        }
      | undefined;
  }): void {
    const { agent, event, eventTurnId, terminalDisposition, options } = params;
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
    agent.lastError = agent.historySaveError;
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

  private async onStreamPermissionRequested(params: {
    agent: ActiveManagedAgent;
    event: Extract<AgentStreamEvent, { type: "permission_requested" }>;
    options: HandleStreamEventOptions | undefined;
    flags: StreamEventFlags;
  }): Promise<void> {
    const { agent, event, options, flags } = params;
    // Amble floor (ADR-0230): annotate in place so every subscriber sees the same request.
    // With Amble permissions off, none of Amble's own checks below answer or annotate a request.
    const off = await ambleGatesOff(agent.id);
    if (!off) applyDangerousCommandFloor(event.request);
    // A chat started before the plan changed still holds its connector servers.
    if (
      !options?.fromHistory &&
      !this.connectionsIncluded() &&
      isConnectorToolName(event.request.name, this.hostMcpServers)
    ) {
      try {
        await this.respondToPermission(agent.id, event.request.id, {
          behavior: "deny",
          message: CONNECTIONS_PLAN_REQUIRED,
        });
        flags.shouldDispatchEvent = false;
        flags.shouldNotifyWaiters = false;
        return;
      } catch (error) {
        this.logger.warn({ err: error, agentId: agent.id }, "Failed to deny a connector tool");
        if (this.agents.get(agent.id) !== agent) return;
      }
    }

    // Per-agent availability: a switched-off connector cannot run even if the chat launched earlier.
    if (!options?.fromHistory && !off && event.request.kind === "tool") {
      const targetConnectorId = connectorIdForToolCall(event.request, this.hostMcpServers);
      if (
        targetConnectorId !== null &&
        isConnectorDisabledForAgent(resolveAmbleHome(), agent.id, targetConnectorId)
      ) {
        try {
          await this.respondToPermission(agent.id, event.request.id, {
            behavior: "deny",
            message: `BLOCKED: '${targetConnectorId}' is turned off for this agent. Its account stays connected for other agents.`,
          });
          flags.shouldDispatchEvent = false;
          flags.shouldNotifyWaiters = false;
          return;
        } catch (error) {
          this.logger.warn(
            { err: error, agentId: agent.id, connectorId: targetConnectorId },
            "Failed to deny a disabled connector tool",
          );
          if (this.agents.get(agent.id) !== agent) return;
        }
      }
    }

    // The owner's rules come first: they are approvals given in advance. Whatever they do not
    // answer is still refused in a pre-approved-only chat.
    if (
      !options?.fromHistory &&
      (await this.answerFromToolApprovalRules(agent, event.request, off))
    ) {
      flags.shouldDispatchEvent = false;
      flags.shouldNotifyWaiters = false;
      return;
    }

    if (
      !options?.fromHistory &&
      !off &&
      (await this.refuseInPreapprovedOnlyChat(agent, event.request))
    ) {
      flags.shouldDispatchEvent = false;
      flags.shouldNotifyWaiters = false;
      return;
    }

    if (!options?.fromHistory && (await this.answerWithToolPolicy(agent, event.request))) {
      flags.shouldDispatchEvent = false;
      flags.shouldNotifyWaiters = false;
      return;
    }

    if (!options?.fromHistory && !off && this.cloudBotPermissionPolicy) {
      void this.answerCloudBotPermission(agent, event.request);
      return;
    }
    this.showPendingPermission(agent, event.request);
  }

  private preapprovedChatsState: PreapprovedChats | undefined;

  /** Chats that run only pre-approved actions (ADR-0452), kept in the host's Amble home. */
  get preapprovedChats(): PreapprovedChats {
    this.preapprovedChatsState ??= createPreapprovedChats({
      home: resolveAmbleHome(),
      onWriteError: (error) =>
        this.logger.warn({ err: error }, "Could not save the pre-approved-only chats"),
    });
    return this.preapprovedChatsState;
  }

  /** The chat's pre-approved-only state and what it skipped, or null for an unknown chat. */
  preapprovedReport(agentId: string): PreapprovedReport | null {
    if (!this.agents.has(agentId)) return null;
    return this.preapprovedChats.report(agentId);
  }

  /**
   * Turns pre-approved-only on or off for one chat. On needs a permission mode that asks first: a
   * mode that never asks has nothing to refuse, so the chat would only look protected. Off
   * returns what it skipped and says so in the chat.
   */
  async setPreapprovedOnly(
    agentId: string,
    enabled: boolean,
  ): Promise<{ report: PreapprovedReport; refused?: "mode_too_open" | "unknown_chat" }> {
    const agent = this.agents.get(agentId);
    if (!agent) {
      return { report: this.preapprovedChats.report(agentId), refused: "unknown_chat" };
    }
    if (!enabled) {
      if (!this.preapprovedChats.isActive(agentId)) {
        return { report: this.preapprovedChats.report(agentId) };
      }
      const report = this.preapprovedChats.disable(agentId);
      await this.appendTimelineItem(agentId, {
        type: "notification",
        level: "info",
        message:
          report.total === 0
            ? "Pre-approved-only mode is off. Nothing was skipped."
            : `Pre-approved-only mode is off. ${report.total} action(s) were skipped while it was on.`,
      }).catch(() => undefined);
      return { report };
    }
    if (callerCeiling(modeStateOfAgent(agent)) <= 1) {
      return { report: this.preapprovedChats.report(agentId), refused: "mode_too_open" };
    }
    if (this.preapprovedChats.enable(agentId)) {
      await this.appendTimelineItem(agentId, {
        type: "notification",
        level: "info",
        message:
          "This chat now runs only pre-approved actions. Anything that would need an answer is skipped and listed here.",
      }).catch(() => undefined);
    }
    return { report: this.preapprovedChats.report(agentId) };
  }

  /** A looser mode, or auto-accept, cannot be switched back on while the chat is pre-approved only. */
  private async assertPreapprovedOnlyKept(
    agentId: string,
    change: { modeId?: string; featureId?: string; value?: unknown },
  ): Promise<void> {
    if (!this.preapprovedChats.isActive(agentId) || (await ambleGatesOff(agentId))) return;
    const agent = this.agents.get(agentId);
    const loosens =
      change.modeId !== undefined
        ? requestedTier(change.modeId, agent?.availableModes) <= 1
        : change.featureId === "auto_accept" &&
          featureGrantsPermissions(change.featureId, change.value, agent?.provider);
    if (loosens) {
      throw new Error(
        "PREAPPROVED_ONLY: This chat runs only pre-approved actions, so it cannot be switched to a mode that never asks. Turn pre-approved-only off first.",
      );
    }
  }

  /** In a pre-approved-only chat a request that needs an answer is refused, listed and reported. */
  private async refuseInPreapprovedOnlyChat(
    agent: ActiveManagedAgent,
    request: AgentPermissionRequest,
  ): Promise<boolean> {
    const decision = refuseWhilePreapprovedOnly(this.preapprovedChats, agent.id, request);
    if (decision.kind !== "refuse") return false;
    try {
      await this.respondToPermission(agent.id, request.id, decision.response);
    } catch (error) {
      this.logger.warn(
        { err: error, agentId: agent.id, requestId: request.id },
        "Failed to refuse a request in a pre-approved-only chat",
      );
      // The request is shown instead: nothing here turns a refusal that failed into an approval.
      return this.agents.get(agent.id) !== agent;
    }
    // Not awaited: the append waits for the lifecycle lane, and a close holding that lane waits
    // for this handler.
    void this.appendTimelineItem(agent.id, {
      type: "notification",
      level: "warning",
      message: decision.notice,
    }).catch(() => undefined);
    return true;
  }

  /**
   * The owner's per-tool rules (ADR-0452). A deny rule or an unreadable rules file answers deny, an
   * allow rule answers allow (never in a shared chat or a Cloud Bot run, and never for a command
   * the dangerous-command floor flagged), and an ask rule annotates the request in place so the
   * person sees it and cannot remember the answer. Returns true when the request was answered.
   */
  private async answerFromToolApprovalRules(
    agent: ActiveManagedAgent,
    request: AgentPermissionRequest,
    ambleOff: boolean,
  ): Promise<boolean> {
    const decision = applyToolApprovalRules(request, {
      home: resolveAmbleHome(),
      mayAutoAllow: !this.workspaceShare?.isShared(agent.id) && !this.cloudBotPermissionPolicy,
    });
    if (decision.kind !== "respond") return false;
    // Off leaves the owner's allow rules in force and sets their refusals aside.
    if (ambleOff && decision.response.behavior !== "allow") return false;
    try {
      await this.respondToPermission(agent.id, request.id, decision.response);
      this.logger.info(
        { agentId: agent.id, requestId: request.id, name: request.name, verdict: decision.verdict },
        "Answered a permission request from the owner's approval rules",
      );
      return true;
    } catch (error) {
      this.logger.warn(
        { err: error, agentId: agent.id, requestId: request.id, verdict: decision.verdict },
        "Failed to answer a permission request from the owner's approval rules",
      );
      // The request is shown instead: the person can still answer it, and a deny that could not be
      // delivered is not turned into an allow by anything here.
      return this.agents.get(agent.id) !== agent;
    }
  }

  private showPendingPermission(agent: ActiveManagedAgent, request: AgentPermissionRequest): void {
    const hadPendingPermissions = agent.pendingPermissions.size > 0;
    // Tells the Owner's apps not to let an agent on another computer answer this one.
    if (this.workspaceShare?.isShared(agent.id))
      request.metadata = { ...request.metadata, workspaceShare: true };
    // What the card says: where it runs, who it sends to, who can answer (ADR-0452).
    annotateApprovalFacts(request, { home: resolveAmbleHome() });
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
    recordExpiredPrompt(agent.id, request);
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
  /**
   * Answers a request the agent's tool policy covers, before it becomes pending. Returns false when
   * a person has to decide, including when the provider rejects the policy's answer.
   */
  private async answerWithToolPolicy(
    agent: ActiveManagedAgent,
    request: AgentPermissionRequest,
  ): Promise<boolean> {
    let response = answerFromToolPolicy(agent.config.toolPolicy, request);
    if (!response) return false;
    // Amble floor (ADR-0230): a policy never approves a floored command; a person decides it, and
    // an agent nobody answers for is refused.
    if (
      response.behavior === "allow" &&
      dangerousCommandOf(request)?.floor &&
      !(await ambleGatesOff(agent.id))
    ) {
      if (agent.config.toolPolicy?.unmatched !== "deny") return false;
      response = answerFromToolPolicy({ preapproved: [], unmatched: "deny" }, request)!;
    }
    const details = {
      agentId: agent.id,
      provider: agent.provider,
      requestId: request.id,
      kind: request.kind,
      name: request.name,
      mcp: request.mcp,
      behavior: response.behavior,
    };
    agent.policyAnsweredPermissions.add(request.id);
    try {
      // Not `respondToPermission`: it republishes the provider's pending requests, which would show
      // clients the other requests still queued behind this one.
      const result = await agent.session.respondToPermission(request.id, response);
      this.logger.info(details, "Answered permission request from tool policy");
      if (request.kind === "plan" || request.kind === "mode") {
        this.applyObservedMode(agent, await agent.session.getCurrentMode());
        this.emitState(agent);
      }
      if (result?.followUpPrompt) {
        void startAgentRun(this, agent.id, result.followUpPrompt, this.logger, {
          replaceRunning: true,
        }).catch((error) => this.logger.warn({ ...details, err: error }, "Follow-up failed"));
      }
      return true;
    } catch (error) {
      agent.policyAnsweredPermissions.delete(request.id);
      this.logger.warn(
        { ...details, err: error },
        "Failed to answer permission request from tool policy",
      );
      // A closed agent has nobody left to ask.
      return this.agents.get(agent.id) !== agent;
    }
  }

  /**
   * A request raised while the session opened never arrives as an event. Takes the ones the tool
   * policy covers off the pending list, to be delivered once the manager is listening: answering
   * earlier would let the turn ask again with nobody there to hear it.
   */
  private holdToolPolicyRequests(agent: ActiveManagedAgent): AgentPermissionRequest[] {
    if (this.historySessions.has(agent.session)) return [];
    const held = Array.from(agent.pendingPermissions.values()).filter(
      (request) => answerFromToolPolicy(agent.config.toolPolicy, request) !== null,
    );
    for (const request of held) agent.pendingPermissions.delete(request.id);
    return held;
  }

  private async withInheritedToolPolicy(
    config: AgentSessionConfig,
    labels: Record<string, string> | undefined,
    owner: AgentOwner | undefined,
  ): Promise<AgentSessionConfig> {
    // Nobody answers for a daemon-owned execution, so what it was not granted is refused.
    if (owner?.kind === "daemon" && !config.toolPolicy?.unmatched) {
      config = {
        ...config,
        toolPolicy: { preapproved: [], ...config.toolPolicy, unmatched: "deny" },
      };
    }
    const parentId = getParentAgentIdFromLabels(labels);
    if (!parentId) return config;
    const parent = this.agents.get(parentId) ?? (await this.registry?.get(parentId));
    const toolPolicy = inheritToolPolicy(
      config.toolPolicy,
      parent?.config?.toolPolicy ?? undefined,
    );
    return toolPolicy ? { ...config, toolPolicy } : config;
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
    if (agent.policyAnsweredPermissions.delete(event.requestId)) {
      flags.shouldDispatchEvent = false;
      flags.shouldNotifyWaiters = false;
      return;
    }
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
    for (const [requestId, request] of agent.pendingPermissions) {
      agent.pendingPermissions.delete(requestId);
      if (!options?.fromHistory) {
        // The prompt ended unanswered; its card may stay on screen long enough to save a rule.
        recordExpiredPrompt(agent.id, request);
        this.dispatchStream(agent.id, {
          type: "permission_resolved",
          provider,
          requestId,
          resolution: { behavior: "deny", message },
        });
      }
    }
  }

  private async recordAndDispatchTimelineItem(
    agentId: string,
    item: AgentTimelineItem,
    provider: AgentProvider,
    turnId?: string,
    options?: {
      providerMessageId?: string;
      providerPromptText?: string;
      rejected?: boolean;
      notifyWaiters?: boolean;
      onRecorded?: () => void;
      delivery?: TimelineDelivery;
    },
  ): Promise<void> {
    const event: AgentStreamEvent = {
      type: "timeline",
      item,
      provider,
      ...(turnId !== undefined ? { turnId } : {}),
    };
    const result = await this.timeline.ingest(
      { agentId },
      {
        item,
        provider,
        ...(turnId !== undefined ? { turnId } : {}),
        ...(options?.providerMessageId ? { providerMessageId: options.providerMessageId } : {}),
        ...(options?.providerPromptText !== undefined
          ? { providerPromptText: options.providerPromptText }
          : {}),
        ...(options?.rejected ? { rejected: true } : {}),
      },
      {
        delivery: options?.delivery,
        publish: (commit) => {
          options?.onRecorded?.();
          this.publishTimelineEvent(agentId, event, commit);
          if (options?.notifyWaiters) this.notifyForegroundTurnWaiters(agentId, event);
          if (item.type === "user_message") {
            const agent = this.agents.get(agentId);
            if (agent) {
              agent.lastUserMessageAt = new Date();
              this.emitState(agent);
            }
          }
          if (
            item.type === "tool_call" &&
            item.status === "completed" &&
            item.detail?.type === "shell"
          ) {
            this.refreshWorkspaceAfterCommand(agentId, item.detail.command);
          }
        },
      },
    );
    this.reportUnpublished(agentId, result);
    if (result.kind === "recorded" || result.kind === "unpublished") {
      this.timelineGuarantees.noteAppend(agentId, item, result.row.seq);
      this.rememberTurnRow(agentId, result.row);
      void this.publishTimelineSnapshot(agentId);
    }
  }

  private refreshWorkspaceAfterCommand(agentId: string, command: string): void {
    if (!commandMayHaveChangedExternalState(command)) return;
    const agent = this.agents.get(agentId);
    if (agent) this.onWorkspaceStateMayHaveChanged?.({ cwd: agent.cwd });
  }

  private publishTimelineEvent(agentId: string, event: AgentStreamEvent, commit: TimelineCommit) {
    this.dispatchStream(agentId, event, {
      seq: commit.row.seq,
      seqStart: commit.seqStart,
      epoch: commit.epoch,
      retirementCount: commit.retirementCount,
      timestamp: commit.row.timestamp,
    });
  }

  /**
   * Appends one owned row without publishing it. Streaming is the caller's job, and the row is
   * returned so a caller can dispatch it under the same seq and epoch.
   */
  private async recordTimeline(
    agentId: string,
    item: AgentTimelineItem,
    options?: { timestamp?: string; providerMessageId?: string; turnId?: string },
  ): Promise<{ row: AgentTimelineRow; epoch: string }> {
    const agent = this.agents.get(agentId);
    const enriched = this.withSentAttachments(agentId, item);
    const result = await this.timeline.append({ agentId }, [
      {
        item: enriched,
        ...(agent ? { provider: agent.provider } : {}),
        ...(options?.timestamp ? { timestamp: options.timestamp } : {}),
        ...(options?.providerMessageId ? { providerMessageId: options.providerMessageId } : {}),
        ...(options?.turnId ? { turnId: options.turnId } : {}),
      },
    ]);
    if (result.kind === "unpublished") throw result.error;
    const commit = result.commits[0];
    if (!commit) throw new Error(`Timeline append for agent ${agentId} produced no row`);
    this.timelineGuarantees.noteAppend(agentId, commit.row.item, commit.row.seq);
    this.rememberTurnRow(agentId, commit.row);
    void this.publishTimelineSnapshot(agentId);
    return { row: commit.row, epoch: commit.epoch };
  }

  /** Publishes the tail page a connected surface holds, from the one store that owns it. */
  private async publishTimelineSnapshot(agentId: string): Promise<void> {
    const agent = this.agents.get(agentId);
    if (!this.onTimelineSnapshot || !agent || agent.internal) return;
    try {
      this.onTimelineSnapshot(
        { ...agent },
        await this.timeline.fetch({ agentId }, { direction: "tail", limit: 200 }),
      );
    } catch (err) {
      this.logger.warn({ err, agentId }, "agent.manager.timeline_snapshot.failed");
    }
  }

  private rememberTurnRow(agentId: string, row: AgentTimelineRow): void {
    const rows = this.currentTurnRows.get(agentId) ?? [];
    rows.push(row);
    if (rows.length > TURN_ENDED_TIMELINE_LIMIT)
      rows.splice(0, rows.length - TURN_ENDED_TIMELINE_LIMIT);
    this.currentTurnRows.set(agentId, rows);
  }

  /**
   * COMPAT(turn-ended-timeline): the ended turn a plugin hook receives, projected the way a
   * timeline page is (assistant chunks merged), from the latest user message on. With no user
   * message in the bounded window the whole window is the turn.
   */
  private endedTurnTimeline(agentId: string): AgentTimelineItem[] {
    const rows = this.currentTurnRows.get(agentId) ?? [];
    const lastPrompt = rows.findLastIndex((row) => row.item.type === "user_message");
    const selected = lastPrompt >= 0 ? rows.slice(lastPrompt) : rows;
    return projectTimelineRows({ rows: selected, mode: "projected" }).map((entry) => entry.item);
  }

  private invalidateTimelineSnapshot(agentId: string): void {
    try {
      this.onTimelineInvalidated?.(agentId);
    } catch (err) {
      this.logger.warn({ err, agentId }, "agent.manager.timeline_snapshot.invalidate_failed");
    }
  }

  /** Only the live session marks a child running; any report that ends or removes it unmarks it. */
  private publishProviderSubagent(event: ProviderSubagentStoreEvent): void {
    if (event.type === "remove") {
      this.unmarkProviderSubagentRunning(event.parentAgentId, event.subagentId);
    } else if (event.type === "upsert" && event.subagent.status !== "running") {
      this.unmarkProviderSubagentRunning(event.subagent.parentAgentId, event.subagent.id);
    }
    this.dispatch({ type: "provider_subagent", event });
  }

  private markProviderSubagentRunning(parentAgentId: string, subagentId: string): void {
    const running = this.runningProviderSubagents.get(parentAgentId) ?? new Set<string>();
    this.runningProviderSubagents.set(parentAgentId, running.add(subagentId));
  }

  private unmarkProviderSubagentRunning(parentAgentId: string, subagentId: string): void {
    const running = this.runningProviderSubagents.get(parentAgentId);
    if (!running?.delete(subagentId) || running.size > 0) return;
    this.runningProviderSubagents.delete(parentAgentId);
  }

  /** Children spawned by retired tool calls leave with them, before clients learn of the retirement. */
  private publishRetirement(agentId: string, commit: TimelineRetirementCommit): void {
    for (const subagentId of commit.retiredChildIds) {
      this.publishProviderSubagent({ type: "remove", parentAgentId: agentId, subagentId });
    }
    this.dispatch({
      type: "timeline_retirement",
      agentId,
      epoch: commit.epoch,
      seq: commit.retirement.seq,
      retireFromSeq: commit.retirement.retireFromSeq,
      retirementCount: commit.retirementCount,
    });
  }

  /** A commit whose publication threw stays committed; the failure is logged, not retried. */
  private reportUnpublished(
    agentId: string,
    result: TimelineIngestResult | TimelineAppendResult,
  ): void {
    if (result.kind === "unpublished") {
      this.logger.error(
        { err: result.error, agentId },
        "Failed to publish committed timeline item",
      );
    }
  }

  /** For writes that must not be awaited at the call site; `flush()` still drains them. */
  private trackTimelineWrite(agentId: string, write: Promise<unknown>): void {
    this.trackBackgroundTask(
      write.then(
        () => undefined,
        (err: unknown) => {
          this.logger.error({ err, agentId }, "Failed to record timeline item");
          this.reportHistorySaveFailure(agentId, err);
        },
      ),
    );
  }

  /**
   * Surfaces an unsaved history item as an agent error. A running turn ends in the error
   * lifecycle (see `historySaveError`); an idle agent enters it now.
   */
  private reportHistorySaveFailure(agentId: string, err: unknown): void {
    const agent = this.agents.get(agentId);
    if (!agent) return;
    const reason = err instanceof Error ? err.message : String(err);
    agent.historySaveError = `${HISTORY_SAVE_ERROR_PREFIX}: ${reason}`;
    agent.lastError = agent.historySaveError;
    if (agent.lifecycle === "idle") {
      (agent as ActiveManagedAgent).lifecycle = "error";
      agent.lastSettledTurnId = randomUUID();
    }
    this.emitState(agent);
  }

  private async recordSubmittedPrompt(
    agent: ActiveManagedAgent,
    prompt: AgentPromptInput,
    clientMessageId: string,
    outcome: "accepted" | "rejected",
    options?: {
      messageId?: string;
      providerMessageId?: string;
      providerPromptText?: string;
      turnId?: string;
      taskMode?: PromptTaskMode;
      uploadedImages?: readonly UploadedImage[];
      submittedAttachments?: readonly AgentAttachment[];
      uploadedImagesByMessageId?: ReadonlyMap<string, readonly UploadedImage[]>;
    },
  ): Promise<void> {
    const perMessageImages = options?.uploadedImagesByMessageId;
    // The row shows the prompt's own inline images, with the uploaded file's identity when known.
    const inlineImages = submittedPromptImages(prompt);
    const inlinedImages = inlineImages?.map((image, index) => {
      const uploaded = options?.uploadedImages?.[index];
      return uploaded
        ? Object.assign({}, image, {
            id: uploaded.id,
            fileName: uploaded.fileName,
            size: uploaded.size,
            path: uploaded.path,
          })
        : image;
    });
    const images = inlinedImages ?? [];
    // Prompt blocks carry exactly the attachment shapes a user row records.
    const promptAttachments = (
      typeof prompt === "string"
        ? []
        : prompt.filter(
            (block) =>
              block.type !== "image" && "mimeType" in block && !isProviderSwitchHandoff(block),
          )
    ) as Extract<AgentTimelineItem, { type: "user_message" }>["attachments"];
    const submitted = options?.submittedAttachments ?? [];
    const attachments =
      submitted.length > 0
        ? [
            ...new Map(
              [...(promptAttachments ?? []), ...submitted].map((attachment) => [
                JSON.stringify(attachment),
                attachment,
              ]),
            ).values(),
          ]
        : promptAttachments;
    const items = projectAgentMessages({
      type: "user_message",
      text: submittedPromptText(prompt),
      clientMessageId,
      ...(options?.messageId ? { messageId: options.messageId } : {}),
      ...(images.length > 0 && !perMessageImages ? { images } : {}),
      ...(attachments?.length ? { attachments } : {}),
      ...(options?.taskMode ? { taskMode: options.taskMode } : {}),
    });
    const providerPromptText = options?.providerPromptText ?? renderProviderPromptText(prompt);
    const writes: Promise<void>[] = [];
    for (const item of items) {
      // Human attempts stay in history on rejection; delivery notifications require acceptance.
      if (outcome === "rejected" && item.type !== "user_message") continue;
      const submittedItem = formatSubmittedTimelineItem({
        item,
        clientMessageId,
        messageId: options?.messageId,
        perMessageImages,
        inlinedImages: images,
      });
      writes.push(
        this.recordSubmittedPromptItem(agent, submittedItem, {
          ...options,
          ...(submittedItem.type === "user_message" ? { providerPromptText } : {}),
          ...(outcome === "rejected" ? { rejected: true } : {}),
        }),
      );
    }
    await Promise.all(writes);
  }

  /** A prompt already recorded under its `clientMessageId` is not recorded again. */
  private recordSubmittedPromptItem(
    agent: ActiveManagedAgent,
    item: AgentTimelineItem,
    options?: {
      providerMessageId?: string;
      providerPromptText?: string;
      rejected?: boolean;
      turnId?: string;
    },
  ): Promise<void> {
    if (item.type === "user_message") {
      this.keepSentAttachments(agent.id, (archive) =>
        archive.capture(agent.id, item, options?.providerMessageId),
      );
    }
    return this.recordAndDispatchTimelineItem(agent.id, item, agent.provider, options?.turnId, {
      ...(options?.providerMessageId ? { providerMessageId: options.providerMessageId } : {}),
      ...(options?.providerPromptText !== undefined
        ? { providerPromptText: options.providerPromptText }
        : {}),
      ...(options?.rejected ? { rejected: true } : {}),
      onRecorded: () => {
        this.touchUpdatedAt(agent);
      },
    });
  }

  /** Provider history does not replay what was attached, so the host's copy fills it back in. */
  private withSentAttachments(agentId: string, item: AgentTimelineItem): AgentTimelineItem {
    if (item.type !== "user_message") return item;
    return this.sentAttachmentArchive?.enrich(agentId, item) ?? item;
  }

  /** A copy that cannot be kept must not fail the message it was copied from. */
  private keepSentAttachments(
    agentId: string,
    write: (archive: SentAttachmentArchive) => void,
  ): void {
    if (!this.sentAttachmentArchive) return;
    try {
      write(this.sentAttachmentArchive);
    } catch (error) {
      this.logger.warn({ err: error, agentId }, "Could not keep a copy of sent attachments");
    }
  }

  /** Returns whether the echo belongs to a prompt Amble submitted, which it records only once. */
  private async reconcileSubmittedPromptEcho(
    agent: ActiveManagedAgent,
    item: Extract<AgentTimelineItem, { type: "user_message" }>,
    turnId?: string,
    providerMessageId = item.messageId,
  ): Promise<boolean> {
    const { clientMessageId } = item;
    if (!clientMessageId) return false;
    const scope: TimelineScope = { agentId: agent.id };
    const existing = await this.timeline.findSubmittedPrompt(scope, clientMessageId);
    if (!existing) {
      // A provider-authored image never reaches the timeline before host validation.
      if (item.images?.length) {
        await this.validateImagePrompt(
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
      }
      const pending = this.pendingSubmittedPrompts.get(clientMessageId);
      await this.recordSubmittedPromptItem(
        agent,
        {
          ...item,
          text: pending ? pending.displayText : item.text,
          messageId: clientMessageId,
        },
        {
          ...(providerMessageId ? { providerMessageId } : {}),
          providerPromptText: item.text,
          ...(turnId ? { turnId } : {}),
        },
      );
      return true;
    }
    if (existing.item.type !== "user_message") return false;
    if (providerMessageId) {
      this.keepSentAttachments(agent.id, (archive) =>
        archive.associateProviderId(agent.id, clientMessageId, providerMessageId),
      );
      await this.timeline.attachProviderMessageId(scope, clientMessageId, providerMessageId, {
        providerPromptText: item.text,
      });
    }
    return true;
  }

  private async appendSystemErrorTimelineMessage(
    agent: ActiveManagedAgent,
    provider: AgentProvider,
    message: string,
    options?: { fromHistory?: boolean; limit?: ProviderLimitSignal },
  ): Promise<void> {
    if (options?.fromHistory) {
      return;
    }

    const normalized = message.trim();
    if (!normalized) {
      return;
    }

    const text = `${SYSTEM_ERROR_PREFIX} ${normalized}`;
    const lastItem = await this.timeline.lastItem({ agentId: agent.id });
    if (lastItem?.type === "assistant_message" && lastItem.text === text) {
      return;
    }

    const messageId = turnFailureMessageId({ provider, text: normalized, limit: options?.limit });
    const item: AgentTimelineItem = { type: "assistant_message", text, messageId };
    await this.recordAndDispatchTimelineItem(agent.id, item, provider);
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

  private emitState(
    agent: ManagedAgent,
    options?: {
      persist?: boolean;
      notificationSources?: PromptNotificationSource[];
      suppressRoutineCompletion?: boolean;
      finishedTurnId?: string;
      turnCanceled?: boolean;
    },
  ): void {
    // Keep attention as an edge-triggered unread signal, not a level signal.
    this.checkAndSetAttention(
      agent,
      options?.notificationSources,
      options?.suppressRoutineCompletion,
      options?.finishedTurnId,
      options?.turnCanceled,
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
    finishedTurnId?: string,
    turnCanceled = false,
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

    // A canceled turn is the person's own stop; it never reads as finished work.
    const finished = previousStatus === "running" && currentStatus === "idle" && !turnCanceled;
    if (agent.attention.requiresAttention) {
      // The unread finish stays the same; the notifier knows whether the user was told about it.
      if (finished && agent.attention.attentionReason === "finished") {
        this.broadcastAgentAttention(
          agent,
          "finished",
          notificationSources,
          undefined,
          finishedTurnId,
        );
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
      this.broadcastAgentAttention(
        agent,
        "finished",
        notificationSources,
        undefined,
        finishedTurnId,
      );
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
    finishedTurnId?: string,
  ): void {
    // A Bot owns its own conversation and Activity. Even when it carries a creator's parent
    // label for lineage, its completion must reach the Bot's workspace, not the creator's.
    if (isDelegatedAgent(agent) && !readBotAgentDescriptor(agent.labels)) {
      return;
    }

    // A handoff and the final reply can share one unread timestamp. Save the
    // notification for the reply, without changing unread state or worker delivery.
    // Independent background tasks and PR watches stay outside #13128 suppression.
    if (reason === "finished" && (this.awaitedAgents?.awaitedCount(agent.id) ?? 0) > 0) {
      return;
    }

    this.onAgentAttention?.({
      agentId: agent.id,
      provider: agent.provider,
      reason,
      sources: [...sources],
      ...(finishedTurnId === undefined ? {} : { finishedTurnId }),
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
      seqStart?: number;
      epoch?: string;
      retirementCount?: number;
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
        () => this.endedTurnTimeline(agentId),
      );
    }
  }

  private dispatch(event: AgentManagerEvent): void {
    for (const subscriber of this.subscribers) {
      if (
        subscriber.agentId &&
        (event.type === "agent_stream" ||
          event.type === "agent_removed" ||
          event.type === "out_of_band_completed") &&
        subscriber.agentId !== event.agentId
      ) {
        continue;
      }
      if (
        subscriber.agentId &&
        (event.type === "background_work" || event.type === "waiting_on") &&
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
    if (event.type === "agent_stream" || event.type === "out_of_band_completed")
      return this.agents.get(event.agentId)?.internal === true;
    if (event.type === "background_work" || event.type === "waiting_on")
      return this.agents.get(event.agentId)?.internal === true;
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
    // Voice mode appends its own speak approvals, and delivers that tool even while agent tool
    // injection is off, so only what the request itself approves needs a server in it.
    this.validateToolPolicyServers({
      ...config,
      toolPolicy: stripVoiceModeToolPolicy(config.toolPolicy),
    });
    return config;
  }

  private validateToolPolicyServers(config: AgentSessionConfig): void {
    if (!config.toolPolicy) return;
    const serverNames = new Set(Object.keys(config.mcpServers ?? {}));
    // The daemon adds its own server at launch, so a request never carries it. `paseo` and `lyre`
    // grants alias to `amble`. Never infer ownership from a custom endpoint.
    // COMPAT(amble-mcp-prefix): retain the aliases through 2027-04-26 and explicit migration.
    const daemonServerNames = ["amble", "paseo", "lyre"];
    const daemonServerAvailable =
      !daemonServerNames.some((name) => serverNames.has(name) || this.hostMcpServers[name]) &&
      !config.remoteInference &&
      !config.internal &&
      !!(this.mcpBaseUrl || this.mcpSocketPath) &&
      this.shouldInjectRuntimeMcp(
        this.isRemoteModelProvider(config.provider),
        this.resolvePaseoToolPolicy(config.provider),
      );
    for (const grant of preapprovedMcpTools(config.toolPolicy)) {
      if (daemonServerAvailable && daemonServerNames.includes(grant.server)) continue;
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
    return !remoteModel && this.paseoToolsEnabled && isAmbleToolPolicyEnabled(policy);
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
    options: NormalizeConfigOptions & { launching?: LaunchingAgent } = {},
  ): Promise<PreparedSessionConfig> {
    const launchOpen = decideAmbleLaunch(agentId, options.launching ?? {});
    const reviewedConfig = stripInternalAmbleMcpServer(config);
    const normalizedConfig = await this.normalizeConfig(reviewedConfig, {
      env: options.env,
      purpose: options.purpose,
      resolveDefaultModel: options.resolveDefaultModel,
    });
    // Provider configuration is a host-owned typed transform of reviewed input.
    declareExternalMcpServers(normalizedConfig.mcpServers);
    const storedConfig = withoutGenerativeUiInstructions(
      stripInternalAmbleMcpServer(normalizedConfig),
    );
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
    // A Bot-managed agent gets only the Amble gateway: saved, host and plugin servers are dropped.
    const botsLaunch = this.botNativeMcp
      ? await this.botNativeMcp.prepare(agentId, managerConfig, launchOpen)
      : { managed: false, slackProfile: false, open: false, config: managerConfig };
    // These providers read the answer too: their MCP servers start without Amble's limits.
    const opened =
      launchOpen &&
      (botsLaunch.open || ["omp", "opencode"].includes(this.adapterOf(storedConfig.provider)));
    if (opened) this.openSessions.add(agentId);
    else this.openSessions.delete(agentId);
    // The daemon's own tool server is added per launch, with a token of its own.
    const launchConfig = this.applyDaemonAppendSystemPrompt(botsLaunch.config);
    this.botNativeMcp?.remember(agentId, launchConfig, botsLaunch.managed, botsLaunch.slackProfile);
    if (botsLaunch.managed) assertBotsNativeMcpClient(this.requireClient(storedConfig.provider));
    return { storedConfig, launchConfig, paseoToolPolicy };
  }

  /** Reject new provenance/collision failures before replacing stored state. */
  private async assertMcpCollisionBeforeReplace(
    config: AgentSessionConfig,
    agentId: string,
  ): Promise<void> {
    const current = stripInternalAmbleMcpServer(config);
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
    if (!(mergedExternal.amble || mergedExternal.lyre) || !this.botNativeMcp) return;
    if ((await this.botNativeMcp.prepare(agentId, merged)).managed)
      throw new Error("BOT_CONNECTIONS_GATEWAY_UNAVAILABLE");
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

  private isGeneralPaseoToolsEnabled(
    paseoToolPolicy: ProviderPaseoToolsPolicy | undefined,
  ): boolean {
    return this.paseoToolsEnabled && isAmbleToolPolicyEnabled(paseoToolPolicy);
  }

  private resolveSessionToolSupport(options: {
    clientCapabilities: AgentCapabilityFlags;
    paseoToolPolicy: ProviderPaseoToolsPolicy | undefined;
    voiceActive: boolean;
    purpose: PluginSessionOpenRequest["purpose"];
    internal?: boolean;
    hasCustomPaseoMcpServer?: boolean;
  }): {
    isInteractive: boolean;
    generalEnabled: boolean;
    voiceActive: boolean;
    delivery: AmbleToolsDelivery;
    capabilities: PluginSessionOpenCapabilities;
  } {
    const {
      clientCapabilities,
      paseoToolPolicy,
      voiceActive,
      purpose,
      internal,
      hasCustomPaseoMcpServer,
    } = options;
    const isInteractive = purpose === "interactive";
    const isInternal = internal === true;
    const generalEnabled = this.isGeneralPaseoToolsEnabled(paseoToolPolicy);
    const supportsNativeTools = clientCapabilities.supportsNativePaseoTools === true;
    const deliversViaNative = supportsNativeTools && this.paseoToolCatalogFactory !== null;
    const mcpBaseUrl = this.mcpBaseUrlFor(voiceActive);
    const deliversViaHttpMcp = supportsHttpMcpServers(clientCapabilities) && mcpBaseUrl !== null;
    const wantsAmbleTools =
      !isInternal && hasCustomPaseoMcpServer !== true && (generalEnabled || voiceActive);
    let delivery: AmbleToolsDelivery = "none";
    if (wantsAmbleTools) {
      if (deliversViaNative) {
        delivery = "native";
      } else if (mcpBaseUrl !== null || this.mcpSocketPath !== null) {
        delivery = "http";
      }
    }
    return {
      isInteractive,
      generalEnabled,
      voiceActive,
      delivery,
      capabilities: {
        tools:
          isInteractive &&
          !isInternal &&
          generalEnabled &&
          (deliversViaNative || deliversViaHttpMcp),
        disabledTools: Object.freeze([...(paseoToolPolicy?.disabledTools ?? [])]),
        appendSystemPrompt:
          isInteractive && clientCapabilities.supportsAppendSystemPrompt !== false,
        mcpServers: isInteractive && clientCapabilities.supportsMcpServers === true,
      },
    };
  }

  /** Only an interactive agent a person works with gets one. */
  private defaultSystemPromptFor(
    toolSupport: ReturnType<AgentManager["resolveSessionToolSupport"]>,
    config: AgentSessionConfig,
    internal: boolean | undefined,
  ): string | undefined {
    if (!this.defaultSystemPromptEnabled || !toolSupport.isInteractive) return undefined;
    if (internal === true || config.remoteInference) return undefined;
    const { tools, disabledTools } = toolSupport.capabilities;
    return buildDefaultSystemPrompt({
      orchestration: tools && !disabledTools?.includes("create_agent"),
      browser: tools && this.browserToolsOffered() && !disabledTools?.includes("browser_new_tab"),
    });
  }

  private applyDaemonAppendSystemPrompt(config: AgentSessionConfig): AgentSessionConfig {
    const next = { ...config };
    delete next.daemonAppendSystemPrompt;
    if (config.remoteInference) return next;
    const daemonAppendSystemPrompt = [
      this.appendSystemPrompt.trim(),
      AMBLE_PRODUCT_LANGUAGE_INSTRUCTIONS,
      AMBLE_CAPABILITY_INSTRUCTIONS,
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
    storedConfig: AgentSessionConfig,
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
      approveProjectResources?: boolean;
      internal?: boolean;
      persistSession?: boolean;
    },
  ): Promise<{ launchContext: AgentLaunchContext; paseoToolsDelivery: AmbleToolsDelivery }> {
    const { cwd } = storedConfig;
    let appendSystemPrompt: string[] | undefined;
    let mcpServers: AgentSessionConfig["mcpServers"];
    let mcpServerOwners: Record<string, string> | undefined;
    let wrap: AgentLaunchContext["wrap"];
    const purpose = opening?.purpose ?? "interactive";
    const effectiveOptions = this.launchOptionsFor({
      client,
      own: storedConfig.providerOptions,
    });
    const clientCapabilities =
      client.resolveCapabilities?.(effectiveOptions) ?? client.capabilities;
    const toolSupport = this.resolveSessionToolSupport({
      clientCapabilities,
      paseoToolPolicy,
      voiceActive: this.hasActiveVoiceTools(agentId),
      purpose,
      internal: opening?.internal,
      hasCustomPaseoMcpServer: Boolean(storedConfig.mcpServers?.[AMBLE_MCP_SERVER_NAME]),
    });
    if (this.pluginSessions) {
      const request: SessionOpenWireRequest = {
        agentId,
        provider: client.provider,
        cwd,
        workspaceId: opening?.workspaceId ?? null,
        reason: opening?.reason ?? "resume",
        purpose,
        env: { ...env },
        title: opening?.title ?? null,
        background: opening?.background === true,
        ...agentEntityData(opening),
        capabilities: toolSupport.capabilities,
        tools: [],
        mcpServers: {},
      };
      const transformed = await this.pluginSessions.openSession(request);
      env = transformed.env;
      wrap = transformed.wrap;
      if (toolSupport.isInteractive) {
        appendSystemPrompt = transformed.appendSystemPrompt;
        mcpServers = transformed.mcpServers;
        mcpServerOwners = transformed.mcpServerOwners;
      }
      // launchAgent discards this open when the wrap is refused, so a running session keeps its tools.
      if (wrap) await requireLaunchWrap(client);
    }
    if (opening && (opening.purpose ?? "interactive") === "interactive") {
      const memory = await this.hostMemoryPrompt(agentId, opening);
      // An AG-UI Bot runs at somebody else's address, which must not receive the owner's facts.
      const shared = client.provider.startsWith("ag-ui-")
        ? ""
        : await this.sharedBotPrompt(agentId, opening);
      const prompts = [memory, shared].filter(Boolean);
      if (prompts.length) appendSystemPrompt = [...(appendSystemPrompt ?? []), ...prompts];
    }
    const defaultPrompt = this.defaultSystemPromptFor(toolSupport, storedConfig, opening?.internal);
    if (defaultPrompt) appendSystemPrompt = [defaultPrompt, ...(appendSystemPrompt ?? [])];
    const launchContext: AgentLaunchContext = {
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
        ...autoCompactEnv(this.autoCompactAtPercent()),
        ...env,
        ...agentIdentityEnv({ agentId, cwd, opening }),
      },
      guardWorkspaceWrite: this.createWorkspaceWriteGuard(agentId, cwd),
      ...(this.paseoToolsEnabled && isAmbleToolPolicyEnabled(paseoToolPolicy)
        ? { openToolDiscovery: () => this.openingAgentDiscovery.open(agentId) }
        : {}),
    };
    if (opening) this.openingMemoryFacts.set(agentId, opening);
    try {
      await this.attachLaunchPaseoTools({
        context: launchContext,
        agentId,
        paseoToolPolicy,
        toolSupport,
      });
    } finally {
      this.openingMemoryFacts.delete(agentId);
    }
    await this.attachProjectResourceApproval(launchContext, cwd, opening);
    if (toolSupport.isInteractive) this.attachProcessHost(launchContext, client, opening);
    return { launchContext, paseoToolsDelivery: toolSupport.delivery };
  }

  private async attachProjectResourceApproval(
    context: AgentLaunchContext,
    cwd: string,
    opening?: {
      purpose: PluginSessionOpenRequest["purpose"];
      workspaceId?: string | null;
      approveProjectResources?: boolean;
      internal?: boolean;
    },
  ): Promise<void> {
    if (
      opening?.purpose === "interactive" &&
      opening.approveProjectResources === true &&
      opening.internal !== true &&
      opening.workspaceId &&
      (await this.resolveWorkspaceProjectResourceApproval?.(opening.workspaceId, cwd))
    ) {
      context.approveProjectResources = true;
    }
  }

  private async attachLaunchPaseoTools(options: {
    context: AgentLaunchContext;
    agentId: string;
    paseoToolPolicy: ProviderPaseoToolsPolicy | undefined;
    toolSupport: ReturnType<AgentManager["resolveSessionToolSupport"]>;
  }): Promise<void> {
    const { context, agentId, paseoToolPolicy, toolSupport } = options;
    const { voiceActive, generalEnabled, delivery } = toolSupport;
    const useNativeTools = delivery === "native";
    if (voiceActive) {
      context.voiceToolsEnabled = true;
    }
    if (
      this.paseoToolCatalogFactory &&
      (useNativeTools || this.getPluginTools(agentId).length > 0)
    ) {
      // Building the catalog checks the plugin tools against Amble's own names.
      const catalog = await this.paseoToolCatalogFactory({
        callerAgentId: agentId,
        paseoToolPolicy,
        ...(useNativeTools && voiceActive && !generalEnabled ? { voiceOnly: true } : {}),
      });
      if (useNativeTools) context.paseoTools = catalog;
    }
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

  /** An agent that must leave nothing behind keeps a process that ends with the daemon. */
  private attachProcessHost(
    launchContext: AgentLaunchContext,
    client: AgentClient,
    opening?: { purpose?: string; internal?: boolean; persistSession?: boolean },
  ): void {
    const { agentId } = launchContext;
    if (!this.agentProcesses || !agentId) return;
    // A history load sends nothing, so it must not take a working process from the resume.
    if (opening?.purpose === "history") return;
    if (opening?.internal || opening?.persistSession === false) return;
    const token = this.agentProcesses.interruptedMcpToken(agentId);
    if (token) this.mcpTokenRegistry.restore(agentId, token);
    launchContext.processHost = this.agentProcesses.host({
      agentId,
      provider: client.provider,
      mcpToken: () => this.mcpTokenRegistry.get(agentId),
    });
  }

  /**
   * Opens the stored session, on the process an earlier daemon left running when there is one.
   * A process that cannot be taken over is ended and the session starts a new one.
   */
  private async openResumedSession(input: {
    agentId: string;
    client: AgentClient;
    handle: AgentPersistenceHandle;
    config: AgentSessionConfig;
    launchContext: AgentLaunchContext;
    options: AgentResumeSessionOptions;
  }): Promise<AgentSession> {
    const { agentId, client, handle, config, launchContext, options } = input;
    const host = launchContext.processHost;
    const resume = () => client.resumeSession(handle, config, launchContext, options);
    if (!host?.interrupted) return resume();
    try {
      const session = await resume();
      if (host.interrupted) await host.discardInterrupted();
      else this.agentProcesses?.confirmTakeover(agentId);
      return session;
    } catch (error) {
      this.logger.warn(
        { err: error, agentId, provider: client.provider },
        "Could not take over the running agent process; starting a new one",
      );
      await host.discardInterrupted();
      return resume();
    }
  }

  private resolveProviderLaunchConfig(
    launchConfig: AgentSessionConfig,
    launchContext: AgentLaunchContext,
    paseoToolsDelivery: AmbleToolsDelivery,
    owner: AgentOwner | undefined,
  ): AgentSessionConfig {
    const resolved = this.resolveUngatedProviderLaunchConfig(
      launchConfig,
      launchContext,
      paseoToolsDelivery,
    );
    if (
      resolved.managerCoordinator &&
      !launchContext.paseoTools &&
      !projectMcpServers(resolved.mcpServers).runtimeServers[AMBLE_MCP_SERVER_NAME]
    )
      throw new ManagerError("MANAGER_UNAVAILABLE");
    if (!this.mayUseConnectedAccounts(owner))
      return withoutHostAccountServers(resolved, this.hostMcpServers);
    if (!this.connectionsIncluded())
      return withoutHostAccountServers(resolved, connectorServers(this.hostMcpServers));
    const availability = readConnectorAvailability(resolveAmbleHome());
    if (availability.fileState === "unreadable")
      return withoutHostAccountServers(resolved, connectorServers(this.hostMcpServers));
    const disabledIds = launchContext.agentId
      ? availability.disabledByAgent[launchContext.agentId]
      : undefined;
    if (disabledIds && disabledIds.length > 0) {
      return withoutHostAccountServers(
        resolved,
        connectorServersForIds(this.hostMcpServers, new Set(disabledIds)),
      );
    }
    return resolved;
  }

  private resolveUngatedProviderLaunchConfig(
    launchConfig: AgentSessionConfig,
    launchContext: AgentLaunchContext,
    paseoToolsDelivery: AmbleToolsDelivery,
  ): AgentSessionConfig {
    this.botNativeMcp?.configureContext(launchConfig, launchContext);
    // A Bot-managed launch is the exact filtered gateway config: no host or plugin servers.
    if (launchContext.mcpIsolation === "amble-only") {
      const isolated = this.withDaemonMcpServer(
        launchConfig,
        launchContext.agentId,
        paseoToolsDelivery,
      );
      if (!projectMcpServers(isolated.mcpServers).runtimeServers[AMBLE_MCP_SERVER_NAME])
        throw new Error("BOT_CONNECTIONS_GATEWAY_UNAVAILABLE");
      // The isolation record follows the exact object the provider receives.
      this.botNativeMcp?.remember(
        launchContext.agentId!,
        isolated,
        true,
        launchContext.botSlackTools === true,
      );
      return isolated;
    }
    const savedServerNames = new Set(
      Object.keys(stripInternalAmbleMcpServer(launchConfig).mcpServers ?? {}),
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
    // Servers a plugin's open hook adds are launch-only external connections: the host reviews
    // the merged launch below, and it cannot tell them from opaque saved data unless they are declared.
    declareExternalMcpServers(launchContext.mcpServers);
    const merged =
      Object.keys(launchContext.mcpServers ?? {}).length > 0
        ? {
            ...launchConfig,
            mcpServers: { ...launchConfig.mcpServers, ...launchContext.mcpServers },
          }
        : launchConfig;
    const withTools = launchContext.paseoTools
      ? stripInternalAmbleMcpServer(merged)
      : this.withDaemonMcpServer(merged, launchContext.agentId, paseoToolsDelivery);
    return this.isRemoteModelProvider(withTools.provider) ||
      withTools.remoteInference ||
      withTools.managerCoordinator
      ? withTools
      : withHostMcpServers({ config: withTools, servers: this.hostMcpServers });
  }

  /** Adds the daemon's own tool server, with a token that names the calling agent. */
  private withDaemonMcpServer(
    config: AgentSessionConfig,
    agentId: string | undefined,
    delivery: AmbleToolsDelivery,
  ): AgentSessionConfig {
    if (delivery === "none" || !agentId) return stripInternalAmbleMcpServer(config);
    const socketAllowed = this.shouldInjectRuntimeMcp(
      this.isRemoteModelProvider(config.provider),
      this.resolvePaseoToolPolicy(config.provider),
    );
    return withRuntimePaseoMcpServer({
      config,
      ipcAgentId: agentId,
      mcpBaseUrl: this.mcpBaseUrlFor(this.hasActiveVoiceTools(agentId)),
      mcpSocketPath: socketAllowed ? this.mcpSocketPath : null,
      mcpAuthToken: this.mcpTokenRegistry.issue(agentId),
    });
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

    let availability = await this.getProviderAvailability(options.provider);
    if (!availability.available) {
      availability = await this.getProviderAvailability(options.provider, { forceRefresh: true });
    }
    if (availability.available) {
      return client;
    }
    const unavailableReason = availability.error;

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

  /** Archives or restores every native session the chat used, including those from before provider switches. */
  private async syncNativeArchiveState(
    record: Pick<StoredAgentRecord, "provider" | "persistence" | "previousSessions">,
    state: "archive" | "restore",
  ): Promise<void> {
    await this.syncNativeSessionArchiveState(record.provider, record.persistence, state);
    for (const previous of record.previousSessions ?? []) {
      // The current session decides whether the chat restores. An old session whose
      // native files are gone must not keep the whole chat archived.
      try {
        await this.syncNativeSessionArchiveState(previous.provider, previous, state);
      } catch (error) {
        this.logger.warn(
          { error, provider: previous.provider, sessionId: previous.sessionId },
          `Failed to ${state} previous native session (best-effort)`,
        );
      }
    }
  }

  private async syncNativeSessionArchiveState(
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
      // Both archive paths have already marked this owner archived. Older imports
      // may still reference the same native thread through another profile.
      const providers = this.getSessionStoreProviders(provider);
      if (providers.length > 1 && this.registry) {
        const owners = await this.registry.listByProviderSession(
          providers,
          persistence.nativeHandle ?? persistence.sessionId,
        );
        if (owners.some((owner) => !owner.archivedAt)) return;
      }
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

  /** A loaded agent, or one whose history the timeline holds without a runtime. */
  /** Seeds the byte accounting from the rows the store holds, once per agent. */
  private async seedTimelineAccounting(agentId: string): Promise<void> {
    if (this.timelineGuarantees.isTracked(agentId)) return;
    const rows = await this.timeline.readRows({ agentId });
    this.timelineGuarantees.seed(
      agentId,
      rows.map((row) => row.item),
      this.agents.has(agentId),
      rows.at(-1)?.seq ?? 0,
    );
  }

  private async requireHistory(id: string): Promise<void> {
    const normalizedId = validateAgentId(id, "requireHistory");
    if (this.agents.has(normalizedId)) return;
    if (!(await this.timeline.describe({ agentId: normalizedId }))) {
      throw new Error(`Unknown agent '${normalizedId}'`);
    }
    await this.seedTimelineAccounting(normalizedId);
  }

  private requireSessionAgent(id: string): ActiveManagedAgent {
    const agent = this.requireAgent(id);
    if (agent.session === null) {
      throw new Error(`Agent '${agent.id}' has no managed session`);
    }
    return agent;
  }

  /**
   * Provider children are read with their parent's history, so a parent that is not loaded is
   * read from what is stored. A loaded parent must be public.
   */
  private requirePublicParent(id: string): void {
    if (this.agents.has(id)) this.requirePublicAgent(id);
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
  query: string | undefined,
): boolean {
  if (!query || matchesSessionQuery(session, query)) return true;
  return [session.firstPromptPreview, session.lastPromptPreview].some((value) =>
    value?.toLowerCase().includes(query),
  );
}

export function commandMayHaveChangedExternalState(command: string): boolean {
  const normalized = command.toLowerCase();
  // Commands that operate on remote state and do NOT trigger local file
  // watchers. Local git mutations (commit, checkout, merge, rebase, reset,
  // pull) are already caught by watchers on .git/HEAD and refs/heads/.
  return (
    // Forge PR/MR operations across supported CLIs (GitHub `gh pr`, GitLab `glab mr`, Gitea `tea pr`, Forgejo `fj pr`)
    /\b(?:gh\s+pr\s+(?:merge|close|create|edit|comment|review)|glab\s+mr\s+(?:merge|close|create|update|note|approve)|(?:tea|fj)\s+pr\s+(?:merge|close|create|edit|comment|review))\b/.test(
      normalized,
    ) ||
    // Pushes to remote — local refs unchanged, but remote state (PR checks,
    // mergeable status) may shift immediately after.
    /\bgit\s+push\b/.test(normalized) ||
    // Fetches update refs/remotes/ which our watchers do not watch, so
    // ahead/behind counts can drift stale until the next refresh.
    /\bgit\s+fetch\b/.test(normalized)
  );
}

type AmbleToolsDelivery = "native" | "http" | "none";

function supportsHttpMcpServers(capabilities: AgentCapabilityFlags): boolean {
  return capabilities.supportsMcpServers === true && capabilities.supportsHttpMcpServers !== false;
}

function isInternalResume(
  storedConfig: AgentSessionConfig,
  record: { internal?: boolean } | null,
  options: { internal?: boolean } | undefined,
): boolean {
  return storedConfig.internal === true || record?.internal === true || options?.internal === true;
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

/**
 * A completed turn with its metrics sanitized and the model added; a replayed turn may have run
 * on another model than the agent has now, so it gets none.
 */
function withTurnMetrics(params: {
  agent: ActiveManagedAgent;
  event: AgentStreamEvent;
  options: HandleStreamEventOptions | undefined;
}): AgentStreamEvent {
  if (params.event.type !== "turn_completed") return params.event;
  const { agent } = params;
  const { metrics: reported, ...event } = params.event;
  const model = params.options?.fromHistory
    ? null
    : (agent.runtimeInfo?.model ?? agent.config.model);
  const metrics = withModelMetric(sanitizeAgentMetrics(reported), model);
  return metrics.length === 0 ? event : { ...event, metrics };
}
