// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentOwner } from "../agent-owner.js";
import { pairedDeviceOwner } from "../agent-owner.js";
import { guardConnectedAccountTools } from "../../../features/connections/device-access/index.js";
import { guardConnectionsPlanTools } from "../../../features/connections/plan/index.js";
import {
  hiddenMemoryToolNames,
  registerHostMemoryTool,
  registerSessionSearchTool,
  type HostMemory,
} from "../../../features/agent-tools/host-memory/index.js";
import type { AgentTerminalTracker } from "../../../features/agent-tools/agent-terminal-cleanup.js";
import {
  registerSecureKeyToolInScope,
  type SecureKeyEntry,
} from "../../../features/safety/secure-key-entry/index.js";
import { RESPONSIBILITY_ID_PREFIX } from "@getpaseo/protocol/bots-compat-aliases";
import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import { reportFailedAgentMessage } from "../../../features/agent-session/agent-message-failure/index.js";
import {
  registerSkillAuthoringToolsInScope,
  type SkillAuthoringToolPort,
} from "../../../features/agent-learning/skill-authoring/index.js";
import { assertAgentArchiveTarget } from "./archive-target.js";
import { resolveAmbleNodeEnv } from "../../paseo-env.js";
import {
  createComputerUseToolBindings,
  type ComputerUseService,
} from "../../../features/safety/computer-use/index.js";
import {
  createChatArtifactsToolBinding,
  type ChatArtifactsService,
} from "../../../features/agent-session/chat-artifacts/index.js";
import {
  createMessageReactionToolBinding,
  type MessageReactionsService,
} from "../../../features/agent-session/message-reactions/index.js";
import { createAgentRemoteDesktopToolBindings } from "../../../features/remote-desktop/agent-remote-desktop/index.js";
import {
  registerIntegrationContextTools,
  type IntegrationContextService,
} from "../../../features/connections/integration-context/index.js";
import {
  assertAmbleToolOutputCurrent,
  retainAmbleToolOutputGuard,
} from "./paseo-tool-serialization.js";
import {
  registerServiceConnectionToolsInScope,
  type ServiceConnectionToolPort,
} from "../../../features/connections/service-connections/index.js";
import { prepareAssistRpc } from "../../../features/queueing/side-questions/index.js";
import { withLegacyBotToolNames } from "./legacy-bot-tool-names.js";
import {
  createManagerToolCatalog,
  ManagerError,
  type ManagerToolPorts,
} from "../../../features/manager-suite/manager/index.js";
import {
  registerAddPetToolInScope,
  type BotsPetsService,
} from "../../../features/agent-session/bots/pet-library/index.js";
import {
  describeSetupFailure,
  registerBotsAgentToolsInScope,
  listBotsElsewhere,
  botsAssistantSystemPrompt,
  type BotsAgentSetupService,
  type BotsAgentToolsPort,
  type BotAssignmentStore,
} from "../../../features/agent-session/bots/agent-tools/index.js";
import {
  createTabUrlReader,
  registerSiteLoginTool,
  type SiteLogins,
} from "../../../features/browser-access/site-logins/index.js";
import {
  registerProactiveNudgeTool,
  type ProactiveNudges,
} from "../../../features/work-tracking/proactive-nudges/index.js";
import {
  registerProactivityTool,
  type ProactivitySettingsStore,
} from "../../../features/agent-session/bots/proactivity/index.js";
import {
  registerCheckoutVaultTool,
  type CheckoutVault,
} from "../../../features/browser-access/checkout-vault/index.js";
import { registerApiKeyTools, type ApiKeys } from "../../../features/connections/api-keys/index.js";
import {
  registerArtifactsTools,
  type ArtifactsToolPort,
} from "../../../features/agent-session/artifacts/index.js";
import { registerAgentAccountSwitchTools } from "../../../features/agent-session/agent-account-switch/index.js";
import { registerAgentWorkflowDiscoveryTools } from "../../../features/agent-session/agent-workflow-discovery/index.js";
import {
  registerAgentExtensionToolsInScope,
  type AgentExtensionToolPort,
} from "../../../features/agent-tools/agent-extension-tools/index.js";
import {
  registerAgentPublishToolsInScope,
  type AgentPublishToolPort,
} from "../../../features/store-publishing/agent-publish/index.js";
import {
  registerPublishSetupToolsInScope,
  type PublishSetupToolPort,
} from "../../../features/store-publishing/publish-setup/index.js";
import {
  registerNativeBuildStatusTool,
  type NativeBuildStatusToolPort,
} from "../../../features/native-builds/native-build-tools/index.js";
import {
  registerAgentEngineeringToolsInScope,
  type AgentEngineeringToolService,
} from "../../../features/agent-learning/agent-engineering-tools/index.js";
import {
  registerUnloadAgentTool,
  type UnloadAgentToolPort,
} from "../../../features/conversations/chat-unloading/index.js";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import {
  assertIndividualCreationAllowed,
  MULTITASK_MODEL_SELECTION_GUIDANCE,
  ModelChoiceSchema,
  type ModelChoice,
  claimMultitaskBatch,
  deriveModelSelectionHints,
  modelSelectionEnabled,
  launchMultitaskTeam,
  multitaskWorkerRecorder,
  multitaskRequestId,
  teamAssignmentDigest,
  type TeamLaunchJournal,
  TeamWorkerStartError,
  registerTaskQueueTools,
  queueInitialAssignments,
  type TaskQueueService,
} from "../multitask-team/index.js";
import {
  configuredWorkerLimit,
  reserveDispatch,
  selectDispatchModel,
} from "../multitask-dispatch/index.js";
import { resolveOrchestrationSelection } from "../../orchestration-config.js";
import {
  PeerClaimConflictSchema,
  PeerClaimSchema,
  PeerRepoKeySchema,
} from "@getpaseo/protocol/peer-coordination";
import { acquireClaim, listClaims, releaseClaim, renewClaim } from "../../peer/claims-handshake.js";
import { listAudit } from "../../peer/consent-handshake.js";
import type { PeerRuntime } from "../../peer/runtime.js";
import { isPeerCoordinationEnabled } from "../../peer/feature-gate.js";
import {
  actorForToolCaller,
  assertActorMayChangeMode,
  assertActorMayCreateWith,
  ceilingForNewSchedule,
  modeStateOfAgent,
} from "../../../features/agent-session/agent-mode-guard/index.js";
import { modeRestrictiveness } from "../../../features/routing/amble-routing/index.js";
import type { ChangeRequestWatches } from "../change-request-watches/index.js";
import { changeRequestStatusSchema } from "../../../services/change-request-source.js";
import { registerPluginTools } from "./plugin-tools.js";
import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import {
  defaultAgentReplyBehavior,
  honoredAgentReplyBehavior,
  projectAgentMessageReceipt,
  type AgentMessageDelivery,
} from "../agent-messages/index.js";
import type { AgentSubscriptions } from "../agent-subscriptions/index.js";
import type { AgentMessageReceipt } from "../agent-messages/delivery.js";
import {
  describeSubscribedUpdates,
  TOP_LEVEL_QUEUED_PROMPT_GUIDANCE,
} from "../agent-messages/guidance.js";
import {
  createHostResolver,
  type HostOperation,
  type HostOperations,
  type ToolHosts,
} from "../host-operations/index.js";
import { AgentDirectory } from "../directory.js";
import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import { registerCrossHostAgentToolsInScope } from "../../../features/cross-host/cross-host-tools/index.js";
import type { CrossHostAgentBridge } from "../../../features/cross-host/cross-host-agent-bridge/index.js";
import { z } from "zod";
import { assertBotsManagedToolDispatch } from "../../../features/agent-session/bots/native-mcp/index.js";
import {
  registerBotsResponsibilityToolsInScope,
  type BotsResponsibilityToolPort,
} from "../../../features/agent-session/bots/responsibilities/index.js";
import {
  registerBotsLearningToolsInScope,
  type BotsLearningToolPort,
} from "../../../features/agent-session/bots/learning/index.js";
import {
  registerBotsComputerToolsInScope,
  callableToolNames,
  type BotsComputerToolPort,
} from "../../../features/agent-session/bots/computer-actions/index.js";
import type { BotsRuntimeService } from "../../../features/agent-session/bots/runtime/index.js";
import {
  registerBotsKnowledgeToolsInScope,
  type BotsKnowledgeToolPort,
} from "../../../features/agent-session/bots/knowledge/index.js";
import {
  registerStandingIntentTools,
  type StandingIntentHost,
} from "../../../features/chat-agents/standing-intents/index.js";
import {
  registerBotsResearchToolsInScope,
  type BotsResearchToolPort,
} from "../../../features/agent-session/bots/research/index.js";
import {
  registerBotsConnectionToolsInScope,
  type BotsConnectionToolPort,
} from "../../../features/agent-session/bots/connections/index.js";
import {
  registerBotsPageToolsInScope,
  type BotsPageToolPort,
} from "../../../features/agent-session/bots/pages/index.js";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { HostDirectorySchema } from "@getpaseo/protocol/hosts";
import { resolveWorkspaceIsolation } from "@getpaseo/protocol/workspace-isolation";
import { ensureValidJson } from "../../json-utils.js";
import { CompactUsageReportSchema, projectCompactUsageReport } from "./usage-projection.js";
import type { TargetUsageReport } from "../../plugins/usage-sources/index.js";
import { applyRecordPatch } from "../../record-patch.js";
import type { Logger } from "pino";

import type {
  AgentMode,
  AgentProvider,
  AgentSessionConfig,
  ProviderSnapshotEntry,
} from "../agent-sdk-types.js";
import type { AgentManager, ManagedAgent } from "../agent-manager.js";
import {
  AgentActiveTurnBehaviorSchema,
  AgentMessageDispositionSchema,
  AgentProfileSchema,
  OrchestrationModelRefSchema,
  type DaemonPermission,
} from "@getpaseo/protocol/messages";
import type { DaemonConfigStore } from "../../daemon-config-store.js";
import { normalizeDaemonToolGroups, type ResolvedDaemonToolsConfig } from "../../tools-config.js";
import { isBuiltInToolGroup, isToolAllowedInScope } from "./tool-metadata.js";
import { resolveToolMetadata } from "../../../features/agent-tools/amble-tool-metadata/index.js";
import { featuresFromControls } from "@getpaseo/protocol/option-controls";
import {
  AgentFeatureSchema,
  AgentPermissionRequestPayloadSchema,
  AgentPermissionResponseSchema,
  AgentSnapshotPayloadSchema,
  WorkspaceScriptPayloadSchema,
} from "../../messages.js";
import { buildStoredAgentPayload, toAgentPayload } from "../agent-projections.js";
import {
  AgentDiscoveryItemSchema,
  toAgentMcpListItem,
  toWorkspaceMcpInspectPayload,
  toWorkspaceMcpListItem,
  WorkspaceDiscoveryItemSchema,
  WorkspaceInspectPayloadSchema,
} from "../discovery-projections.js";
import { summarizeAgentActivity } from "../activity-curator.js";
import type { AgentStorage, StoredAgentRecord } from "../agent-storage.js";
import {
  AgentNotFoundError,
  ensureAgentLoaded,
  ensureUnarchivedAgentLoaded,
  loadAgentHistory,
} from "../agent-loading.js";
import { isStoredAgentProviderAvailable } from "../../persistence-hooks.js";
import {
  killTerminalsForWorkspace,
  requireActiveWorkspaceForArchive,
  type ArchiveDependencies,
} from "../../workspace-archive-service.js";
import { createWorkspaceArchive, type WorkspaceArchive } from "../../workspace-archive/index.js";
import { createAgentCommand, type CreateAgentFromMcpInput } from "../create-agent/create.js";
import { stageQueuedAgentCommand } from "../create-agent/queued.js";
import { inheritWorkspaceBackground } from "../create-agent/intent.js";
import type { VoiceCallerContext, VoiceSpeakHandler } from "../../voice-types.js";
import type { FirstAgentContext } from "../../messages.js";
import { everyMsToFiveFieldCron } from "@getpaseo/protocol/schedule/cadence";
import { expandUserPath, isSameOrDescendantPath, resolvePathFromBase } from "../../path-utils.js";
import type { TerminalManager } from "../../../terminal/terminal-manager.js";
import {
  TERMINAL_READ_ONLY_MODE,
  TERMINAL_VIEWER_READ_ONLY,
  TERMINAL_WORKSPACE_DENIED,
  assertTerminalNotWaitingForHumanApproval,
  assertTerminalWithinAgentWorkspace,
  type TerminalAuthorityTarget,
} from "../../../terminal/terminal-authority.js";
import { encodeTerminalKeyInput } from "@getpaseo/protocol/terminal-key-input";
import { TerminalInputModeTracker } from "@getpaseo/protocol/terminal-input-mode";
import type { CreateAmbleWorktreeWorkflowFn } from "../../worktree-session.js";
import { computeNextRunAt, validateScheduleCadence } from "../../schedule/cron.js";
import {
  InvalidScheduleIdError,
  applyNewAgentConfig,
  ScheduleNotFoundError,
  ScheduleStateConflictError,
  type ScheduleService,
} from "../../schedule/service.js";
import {
  ScheduleRunSchema,
  ScheduleSummarySchema,
  StoredScheduleSchema,
  type ScheduleCadence,
  type UpdateScheduleInput,
} from "@getpaseo/protocol/schedule/types";
import type { UsageWindow } from "@getpaseo/plugin/server/usage";
import { LIMIT_POLICY_LABEL } from "@getpaseo/protocol/limit-policy";
import { LYRE_ROUTING_BACKUPS_LABEL } from "@getpaseo/protocol/amble-routing";
import type { ProviderSnapshotManager } from "../provider-snapshot-manager.js";
import {
  AgentModelSchema,
  AgentProviderEnum,
  AgentStatusEnum,
  CreateAgentSettingsInputSchema,
  normalizeSystemPrompt,
  ProviderModeSchema,
  ProviderSummarySchema,
  parseDurationString,
  resolveRequiredProviderModel,
  sanitizePermissionRequest,
  serializeSnapshotWithMetadata,
  toScheduleSummary,
} from "../mcp-shared.js";
import {
  resolveLocalSenderTitle,
  sendPromptToAgent,
  waitForAgentRunStartWithTimeout,
} from "../agent-prompt.js";
import { respondToAgentPermission } from "../permission-response.js";
import {
  OWNER_ONLY_ANSWER,
  type HostPromptAnswers,
} from "../../../features/browser-access/press-guard/index.js";
import { routeMcpCreation } from "../../../features/routing/amble-routing/index.js";
import { createAgentProtectionGate } from "../../../features/safety/agent-protections/index.js";
import type { AgentProtections } from "@getpaseo/protocol/agent-protections";
import {
  archiveAgentCommand,
  cancelAgentRunCommand,
  closeAgentCommand,
  setAgentModeCommand,
  updateAgentCommand,
} from "../lifecycle-command.js";
import type { ForgeService } from "../../../services/forge-service.js";
import type { WorkspaceGitService } from "../../workspace-git-service.js";
import {
  type PersistedWorkspaceRecord,
  type ProjectRegistry,
  resolveProjectDisplayName,
  resolveWorkspaceDisplayName,
  type WorkspaceRegistry,
} from "../../workspace-registry.js";
import { checkoutFromPersistedWorkspacePlacement } from "../../workspace-registry-model.js";
import {
  projectWorkspaceDescriptorRecord,
  resolveWorkspaceDescriptorName,
  WorkspaceDirectory,
} from "../../workspace-directory.js";
import type { WorkspaceRuntimeStore } from "../../workspace-runtime-store/index.js";
import { resolveWorktreeSourceCwd } from "../../workspace-source.js";
import type { WorkspaceScriptsService } from "../../session/workspace-scripts/workspace-scripts-service.js";
import {
  type ArchiveCommandDependencies,
  type CreateAmbleWorktreeCommandInput,
  createAmbleWorktreeCommand,
} from "../../worktree/commands.js";
import { registerBrowserTools } from "../../browser-tools/tools.js";
import {
  isOwnersOwnAgent,
  registerWorkOnThisComputerTools,
} from "../../../features/cross-host/work-on-this-computer/index.js";
import {
  ambleCeilingLifted,
  ambleGatesOff,
  isAmbleOwnAgent,
  outsideSteeringFor,
  asOutsideWork,
} from "../../../features/safety/amble-permissions/index.js";
import { registerAppBuildToolsInScope } from "../../../features/app-development/app-build/index.js";
import {
  registerAgentPreviewTools,
  type AgentPreviewService,
} from "../../../features/app-development/agent-preview-tools/index.js";
import {
  registerCodeIntelligenceToolsInScope,
  type CodeIntelligenceService,
  type CodeIntelligenceAccess,
} from "../../../features/agent-tools/code-intelligence/index.js";
import {
  registerSemanticSearchToolsInScope,
  type SemanticSearchToolPort,
} from "../../../features/retrieval/semantic-search/index.js";
import type { BrowserToolsBroker } from "../../browser-tools/broker.js";
import {
  PaseoToolInputError,
  type AmbleToolCatalog,
  type AmbleToolConfig,
  type PaseoToolDefinition,
  type AmbleToolExecutionContext,
  type AmbleToolResult,
} from "./types.js";
import type { ProviderPaseoToolsPolicy } from "@getpaseo/protocol/provider-config";
import { isAmbleToolEnabled } from "../paseo-tool-policy.js";

export interface AmbleToolHostDependencies {
  routingEntryOwner?: true | undefined;
  /**
   * What a duplicate built-in tool name does. "throw" fails the catalog build (tests, development);
   * "log" logs once per name and keeps the first registration. Default: "throw" only when
   * LYRE_NODE_ENV/PASEO_NODE_ENV/NODE_ENV is explicitly "test" or "development", otherwise "log".
   */
  duplicateRegistration?: "throw" | "log";
  /** Host-owned desktop control. Tools are registered only when the switch is on and supported. */
  computerUse?: ComputerUseService;
  /** ADR-0361: lets an agent react to the person's latest message in its own conversation. */
  messageReactions?: MessageReactionsService;
  /** The per-chat artifact record; without it `list_chat_artifacts` is not offered. */
  chatArtifacts?: ChatArtifactsService;
  /** ADR-0158 view tools: present only when the host built the agent viewing service. */
  agentRemoteDesktop?: Pick<
    Parameters<typeof createAgentRemoteDesktopToolBindings>[0],
    "service" | "resolveCaller"
  >;
  botAgentSetups?: {
    service: BotsAgentSetupService;
    /** Bot setup authority; the schedule tools use it to manage a Bot agent's own schedule. */
    authorize(callerAgentId: string, targetAgentId?: string): Promise<boolean>;
    /** Owner runtime state, checked before any setup claim, workspace or agent exists. */
    assertRuntimeReady(): Promise<void>;
    enroll(
      callerAgentId: string,
      target: { agentId: string; workspaceId: string },
      dotId: string,
    ): Promise<void>;
    /** Hidden per-bot background workspace; the bot never inherits a user project. */
    provisionWorkspace?(dotId: string, title: string): Promise<{ workspaceId: string }>;
    /**
     * Reviewed Memory for the bot's workspace as bounded reference text, or "". Read once
     * before the conversation exists; a failure or Memory Off yields "".
     */
    memorySnapshot?(workspaceId: string, authorize: () => Promise<boolean>): Promise<string>;
    /** Host-owned Chords project and Space assignments for existing bots. */
    assignments?: BotAssignmentStore;
    /** Real removal only: delete the removed Bot's schedules before dropping its row. */
    removeBotSchedules?: BotsAgentToolsPort["removeBotSchedules"];
    spaceCreators?: BotsAgentToolsPort["spaceCreators"];
    syncPages?: BotsAgentToolsPort["syncPages"];
    /** Owner's library of imported Bot pet sprite sheets; `add_pet` writes to it. */
    pets?: BotsPetsService;
    /** Chords bot safe exit and handoff; registered with the bot tools so exclusions apply. */
    /** Project Coordinators: Bot-caller identity, the roster tool and the schedule scope. */
    coordinator?: BotsAgentToolsPort["coordinator"];
    /** Bot chats the host records that carry no descriptor label (app-made Bots). */
    recordedBots?: BotsAgentToolsPort["recordedBots"];
    escalation?: BotsAgentToolsPort["escalation"];
    callRequest?: BotsAgentToolsPort["callRequest"];
    handoff?: BotsAgentToolsPort["handoff"];
    liveBrowser?: BotsAgentToolsPort["liveBrowser"];
    recall?: BotsAgentToolsPort["recall"];
    /** ADR-0349: the Bot's one read-only app source, read by `read_app_memory`. */
    memorySource?: BotsAgentToolsPort["memorySource"];
    /** ADR-0108 owner-agent Chords control; widening changes wait for an owner decision. */
    control?: BotsAgentToolsPort["control"];
    /** COMPAT(botChordsMemory): Chords bot Memory tools; absent when the mount is off. */
    memory?: BotsAgentToolsPort["memory"];
  };
  chatUnloading?: UnloadAgentToolPort;
  /** This computer's memory, offered to the owner's own chats. */
  hostMemory?: HostMemory;
  /** Set only by the authenticated top-level MCP request composition, never a native manifest. */
  unloadOwnerEndpoint?: boolean;
  manager?: ManagerToolPorts;
  agentEngineering?: AgentEngineeringToolService;
  multitaskTaskQueue?: TaskQueueService;
  /** Private sign-in prompt for browser tasks; needs the same browser tools. */
  siteLogins?: Pick<SiteLogins, "request" | "requestCode"> | null;
  /** Private checkout cards and delivery addresses for browser checkout forms. */
  checkoutVault?: Pick<CheckoutVault, "request"> | null;
  /** Prepared nudges shown only after the host's change, quiet-hours and dedupe checks. */
  proactiveNudges?: Pick<ProactiveNudges, "consider"> | null;
  /** What the person wants from proactive Bot work; read by Bots when a run starts. */
  proactivitySettings?: Pick<ProactivitySettingsStore, "get" | "update"> | null;
  /** Keys a person types into a private card, written to a dotenv file the agent names. */
  secureKeys?: Pick<SecureKeyEntry, "request" | "startedByLimitedDevice" | "noteSender"> | null;
  /** API keys the agent may use without seeing; every call is approved by the owner. */
  keyBroker?: Pick<ApiKeys, "available" | "call"> | null;
  agentPublish?: AgentPublishToolPort;
  publishSetup?: PublishSetupToolPort;
  /** Proposal-only skill tools (ADR-0198); the owner reviews every proposal. */
  skillAuthoring?: SkillAuthoringToolPort;
  nativeBuildStatus?: NativeBuildStatusToolPort;
  /** App preview tools; offered only while the browser tools are. */
  agentPreview?: AgentPreviewService;
  agentExtensions?: AgentExtensionToolPort;
  /**
   * The `amble-routing` entry the snapshot appends; it is not registered with the manager. It
   * follows the websocket rule: null for a caller owned by an app-only principal.
   */
  ambleRoutingProvider?: (callerAgentId?: string) => ProviderSnapshotEntry | null;
  /** Recorded usage for a saved connection, for account switch targets. Read-only. */
  routingUsageForProvider?: (providerId: string) => {
    usedPct: number | null;
    backAt: string | null;
  };
  /** Daemon-scoped peer coordination runtime; absent for read-only or early catalogs. */
  getPeerRuntime?: () => PeerRuntime | undefined;
  /** Describes the agent-scoped catalog (native manifests) without binding a caller. */
  schemaScope?: "agent";
  connectedCliAgents?: Pick<
    import("../../../features/providers/connected-cli-agents/index.js").ConnectedCliAgentService,
    "list"
  >;
  crossHostAgentBridge?: Pick<CrossHostAgentBridge, "requestAgent">;
  codeIntelligence?: {
    service: CodeIntelligenceService;
    resolveAccess(callerAgentId: string | undefined): Promise<CodeIntelligenceAccess | null>;
  };
  semanticSearch?: SemanticSearchToolPort;
  botPages?: BotsPageToolPort;
  botKnowledge?: BotsKnowledgeToolPort;
  /** Standing intents (create, list, cancel) for the chat person a turn belongs to. */
  standingIntents?: StandingIntentHost;
  botResearch?: BotsResearchToolPort;
  botConnections?: BotsConnectionToolPort;
  botResponsibilities?: BotsResponsibilityToolPort;
  assertBotResponsibilityToolDispatch?(
    agentId: string,
    name: string,
    input: unknown,
  ): Promise<void>;
  botLearning?: BotsLearningToolPort;
  botComputer?: BotsComputerToolPort;
  botRuntime?: Pick<BotsRuntimeService, "assertAgentAllowed" | "beginAgentOperation">;
  /** Private channel profile fence, independent of native model permission decisions. */
  assertBotSlackToolDispatch?: (agentId: string, name: string, input: unknown) => Promise<void>;
  resolveTargetUsageReports?: (
    targets: { provider: string; model?: string }[],
  ) => Promise<TargetUsageReport[][]>;
  agentMessages?: () => AgentMessageDelivery;
  /** The Owner's agent protection switches; every one is on when the host supplies none. */
  agentProtections?: () => AgentProtections;
  /** Answers the cards Amble puts in a chat, where the owner lets an agent. */
  hostPrompts?: HostPromptAnswers;
  changeRequestWatches?: ChangeRequestWatches;
  agentSubscriptions?: () => AgentSubscriptions;
  serverId?: string;
  hosts?: () => ToolHosts;
  agentManager: AgentManager;
  agentStorage: AgentStorage;
  terminalManager?: TerminalManager | null;
  agentTerminals?: AgentTerminalTracker;
  /** Live principal permissions for an agent-scoped caller's stored device owner. */
  callerPrincipalPermissions?: (principalId: string) => readonly string[];
  getDaemonTcpPort?: () => number | null;
  scheduleService?: ScheduleService | null;
  /**
   * The usage windows last reported for the caller's account, read-only. `get_usage_status`
   * answers from this without contacting a provider.
   */
  usageStatus?: (agentId: string) => Promise<readonly UsageWindow[]>;
  providerSnapshotManager: ProviderSnapshotManager;
  daemonConfigStore?: Pick<DaemonConfigStore, "get">;
  github?: ForgeService;
  workspaceGitService?: Pick<
    WorkspaceGitService,
    "listWorktrees" | "resolveRepoRoot" | "invalidateWorktrees" | "scheduleRefreshForCwd"
  >;
  projectConfigStore: ArchiveDependencies["projectConfigStore"];
  findWorkspaceIdForCwd?: ArchiveDependencies["findWorkspaceIdForCwd"];
  worktreeManagers?: ArchiveDependencies["worktreeManagers"];
  workspaceArchiveOperations?: ArchiveDependencies["workspaceArchiveOperations"];
  /** Centralized daemon WorkspaceArchive factory; when provided, skips re-assembling archive deps. */
  createWorkspaceArchive?: (overrides?: Partial<ArchiveDependencies>) => WorkspaceArchive;
  assertWorkspaceAutomationAllowed?: ArchiveDependencies["assertWorkspaceAutomationAllowed"];
  isCheckoutUntrusted?: ArchiveDependencies["isCheckoutUntrusted"];
  listActiveWorkspaces?: ArchiveDependencies["listActiveWorkspaces"];
  archiveWorkspaceRecord?: ArchiveDependencies["archiveWorkspaceRecord"];
  emitWorkspaceUpdatesForWorkspaceIds?: ArchiveDependencies["emitWorkspaceUpdatesForWorkspaceIds"];
  workspaceRegistry?: Pick<
    WorkspaceRegistry,
    "get" | "listActive" | "listAll" | "hasSkippedRecords" | "upsert" | "update"
  >;
  projectRegistry?: Pick<ProjectRegistry, "get" | "list">;
  workspaceRuntimeStore?: WorkspaceRuntimeStore;
  getArchivingAt?: (workspaceId: string) => string | null;
  createDirectoryWorkspace?: (
    cwd: string,
    title?: string | null,
    projectId?: string,
    context?: {
      background?: boolean;
      callerWorkspaceId?: string;
      metadata?: Record<string, JsonValue>;
    },
  ) => Promise<PersistedWorkspaceRecord>;
  createManagedDirectoryWorkspace?: (input: {
    workspaceId?: string;
    title?: string | null;
    metadata?: Record<string, JsonValue>;
    background?: boolean;
    callerWorkspaceId?: string;
  }) => Promise<PersistedWorkspaceRecord>;
  workspaceScripts?: Pick<WorkspaceScriptsService, "list" | "launch" | "stop">;
  markWorkspaceArchiving?: ArchiveDependencies["markWorkspaceArchiving"];
  clearWorkspaceArchiving?: ArchiveDependencies["clearWorkspaceArchiving"];
  lifecycle?: ArchiveDependencies["lifecycle"];
  createPaseoWorktree?: CreateAmbleWorktreeWorkflowFn;
  // Mints a fresh directory workspace for a cwd and returns its id.
  ensureWorkspaceForCreate?: (
    cwd: string,
    firstAgentContext?: FirstAgentContext,
    context?: { background?: boolean; callerWorkspaceId?: string },
  ) => Promise<string>;
  toolsConfig?: ResolvedDaemonToolsConfig;
  allowedPermissions?: ReadonlySet<DaemonPermission>;
  // COMPAT(legacyBrowserToolsOption): added in v0.18.2, prefer toolsConfig.groups.browser.
  browserToolsEnabled?: boolean;
  browserToolsBroker?: BrowserToolsBroker | null;
  workOnThisComputerBroker?:
    | import("../../../features/cross-host/work-on-this-computer/index.js").CrossHostComputerBroker
    | null;
  paseoToolPolicy?: ProviderPaseoToolsPolicy;
  paseoHome?: string;
  worktreesRoot?: string;
  /**
   * ID of the agent that is using this tool catalog.
   * Used for cwd/mode inheritance when agents spawn child agents.
   */
  callerAgentId?: string;
  /**
   * Optional resolver for session-bound speak handlers.
   * Used by hidden voice agents to narrate through daemon-managed TTS.
   */
  resolveSpeakHandler?: (callerAgentId: string) => VoiceSpeakHandler | null;
  resolveCallerContext?: (callerAgentId: string) => VoiceCallerContext | null;
  enableVoiceTools?: boolean;
  voiceOnly?: boolean;
  /** Reads shared Slack, Teams and tracker links when the host has credentials. */
  integrationContext?: IntegrationContextService | null;
  serviceConnections?: ServiceConnectionToolPort;
  /** Optional host artifacts service; without it `publish_artifact` is not offered. */
  artifacts?: ArtifactsToolPort;
  logger: Logger;
}

interface ProviderSummary {
  id: AgentProvider;
  label: string;
  description: string;
  enabled: boolean;
  modes: AgentMode[];
  status: string;
  error?: string;
}

// MCP clients time out a silent tool call after 60 s, so progress goes out well inside that.
const SPEAK_PROGRESS_INTERVAL_MS = 10_000;

const FULL_AGENT_UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const AGENT_ID_INPUT_SCHEMA = z
  .string()
  .describe("Full agent UUID or a unique ID prefix (for example, from list_agents or amble ls).");

function formatAmbiguousAgentMatches(ids: readonly string[]): string {
  const preview = ids.slice(0, 5).join(", ");
  return ids.length > 5 ? `${preview}, …` : preview;
}

const WorkspaceAutomationSummarySchema = z.object({
  parentWorkspaceId: z.string().optional(),
  workspaceId: z.string(),
  projectId: z.string().nullable(),
  cwd: z.string(),
  isolation: z.enum(["local", "worktree", "managed"]),
  kind: z.enum(["directory", "local_checkout", "worktree"]),
  title: z.string().nullable(),
  background: z.boolean().optional(),
  metadata: z.record(z.string(), z.unknown()),
});

function toWorkspaceAutomationSummary(workspace: PersistedWorkspaceRecord) {
  return {
    workspaceId: workspace.workspaceId,
    projectId: workspace.projectId,
    cwd: workspace.cwd,
    isolation: resolveWorkspaceIsolation({
      workspaceKind: workspace.kind,
      projectId: workspace.projectId,
      isPaseoOwnedDirectory: workspace.isPaseoOwnedDirectory,
    }),
    kind: workspace.kind,
    title: workspace.title,
    background: workspace.background,
    parentWorkspaceId: workspace.parentWorkspaceId,
    metadata: workspace.metadata ?? {},
  };
}

function validateWorkspaceMetadataPatch(
  metadata: Record<string, unknown>,
): Record<string, JsonValue> {
  try {
    const serialized = JSON.stringify(metadata, (_key, value) => {
      if (typeof value === "number" && !Number.isFinite(value)) {
        throw new PaseoToolInputError("Invalid metadata value: numbers must be finite");
      }
      if (
        value === undefined ||
        typeof value === "function" ||
        typeof value === "symbol" ||
        typeof value === "bigint"
      ) {
        throw new PaseoToolInputError("Invalid metadata value: values must be JSON-serializable");
      }
      return value;
    });
    return JSON.parse(serialized) as Record<string, JsonValue>;
  } catch (error) {
    if (error instanceof PaseoToolInputError) throw error;
    throw new PaseoToolInputError(
      `Invalid metadata value: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

type WorkspaceWorktreeMode = "branch-off" | "checkout-branch" | "checkout-pr";

interface WorkspaceWorktreeOptions {
  mode?: WorkspaceWorktreeMode;
  worktreeSlug?: string;
  branchName?: string;
  baseBranch?: string;
  branch?: string;
  prNumber?: number;
  forge?: string;
}

type WorkspaceWorktreeTarget = Pick<
  CreateAmbleWorktreeCommandInput,
  "action" | "branchName" | "refName" | "checkoutSource"
>;

function assertOptionsAbsent(
  options: Array<[name: string, value: unknown]>,
  message: string,
): void {
  if (options.some(([, value]) => value !== undefined)) {
    throw new PaseoToolInputError(message);
  }
}

async function isExistingDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    if (isMissingPathError(error)) return false;
    throw error;
  }
}

function isMissingPathError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) return false;
  return error.code === "ENOENT" || error.code === "ENOTDIR";
}

function resolveWorkspaceWorktreeTarget(input: WorkspaceWorktreeOptions): WorkspaceWorktreeTarget {
  switch (input.mode ?? "branch-off") {
    case "branch-off":
      assertOptionsAbsent(
        [
          ["branch", input.branch],
          ["prNumber", input.prNumber],
          ["forge", input.forge],
        ],
        "branch, prNumber, and forge require a checkout mode",
      );
      return {
        action: "branch-off",
        ...(input.branchName ? { branchName: input.branchName } : {}),
        ...(input.baseBranch ? { refName: input.baseBranch } : {}),
      };
    case "checkout-branch":
      if (!input.branch) {
        throw new PaseoToolInputError("branch is required for checkout-branch mode");
      }
      assertOptionsAbsent(
        [
          ["branchName", input.branchName],
          ["baseBranch", input.baseBranch],
          ["prNumber", input.prNumber],
          ["forge", input.forge],
        ],
        "branchName, baseBranch, prNumber, and forge are not valid for checkout-branch mode",
      );
      return { action: "checkout", refName: input.branch };
    case "checkout-pr":
      if (input.prNumber === undefined) {
        throw new PaseoToolInputError("prNumber is required for checkout-pr mode");
      }
      assertOptionsAbsent(
        [
          ["branchName", input.branchName],
          ["baseBranch", input.baseBranch],
          ["branch", input.branch],
        ],
        "branchName, baseBranch, and branch are not valid for checkout-pr mode",
      );
      return {
        action: "checkout",
        checkoutSource: {
          kind: "change_request",
          ...(input.forge ? { forge: input.forge } : {}),
          number: input.prNumber,
        },
      };
  }
}

function toProviderSummary(entry: {
  provider: AgentProvider;
  label?: string;
  description?: string;
  enabled: boolean;
  modes?: AgentMode[];
  status: string;
  error?: string;
}): ProviderSummary {
  return {
    id: entry.provider,
    label: entry.label ?? entry.provider,
    description: entry.description ?? "",
    enabled: entry.enabled,
    modes: entry.modes ?? [],
    status: entry.status === "ready" ? "available" : entry.status,
    ...(entry.error ? { error: entry.error } : {}),
  };
}

function resolveScheduleProviderAndModel(params: {
  provider?: string;
  defaultProvider: AgentProvider;
}): { provider: AgentProvider; model?: string } {
  const providerInput = params.provider?.trim() || params.defaultProvider;
  const slashIndex = providerInput.indexOf("/");
  if (slashIndex === -1) {
    return { provider: providerInput };
  }

  const provider = providerInput.slice(0, slashIndex).trim();
  const model = providerInput.slice(slashIndex + 1).trim();
  if (!provider || !model) {
    throw new PaseoToolInputError("provider must be <provider> or <provider>/<model>");
  }

  return {
    provider: provider,
    model,
  };
}

function resolveScheduleUpdateProviderAndModel(params: {
  provider?: string;
  model?: string | null;
}): { provider?: string; model?: string | null } {
  const providerInput = params.provider?.trim();
  const modelInput = typeof params.model === "string" ? params.model.trim() : params.model;

  if (params.model !== undefined && modelInput === "") {
    throw new PaseoToolInputError("model cannot be empty");
  }

  if (!providerInput) {
    return params.model !== undefined ? { model: modelInput } : {};
  }

  const slashIndex = providerInput.indexOf("/");
  if (slashIndex === -1) {
    return {
      provider: providerInput,
      ...(params.model !== undefined ? { model: modelInput } : {}),
    };
  }

  const provider = providerInput.slice(0, slashIndex).trim();
  const modelFromProvider = providerInput.slice(slashIndex + 1).trim();
  if (!provider || !modelFromProvider) {
    throw new PaseoToolInputError("provider must be <provider> or <provider>/<model>");
  }
  if (params.model === null) {
    throw new PaseoToolInputError("provider specifies a model but model is null");
  }
  if (typeof modelInput === "string" && modelInput !== modelFromProvider) {
    throw new PaseoToolInputError("Conflicting model values provided");
  }

  return {
    provider,
    model: modelInput ?? modelFromProvider,
  };
}

interface ScheduleUpdateToolInput {
  id: string;
  every?: string;
  cron?: string;
  timezone?: string;
  name?: string | null;
  prompt?: string;
  maxRuns?: number | null;
  provider?: string;
  model?: string | null;
  mode?: string | null;
  cwd?: string;
  archiveOnFinish?: boolean;
  expiresIn?: string;
  clearExpires?: boolean;
}

function normalizeScheduleCadenceArg(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  return trimmed;
}

function normalizeScheduleTimeZoneArg(value: string | undefined): string | undefined {
  return normalizeScheduleCadenceArg(value);
}

function addScheduleCadenceIssue(
  input: { cron?: string; timezone?: string },
  context: z.RefinementCtx,
): void {
  const expression = input.cron?.trim();
  if (!expression) {
    return;
  }
  const cadence: ScheduleCadence = {
    type: "cron",
    expression,
    ...(input.timezone !== undefined ? { timezone: input.timezone.trim() } : {}),
  };
  try {
    validateScheduleCadence(cadence);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    context.addIssue({
      code: "custom",
      path: [message.startsWith("Invalid cron time zone:") ? "timezone" : "cron"],
      message,
    });
    return;
  }
  try {
    computeNextRunAt(cadence, new Date());
  } catch (error) {
    context.addIssue({
      code: "custom",
      path: ["cron"],
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

function parseToolArguments<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new PaseoToolInputError(result.error.message, result.error.issues);
  }
  return result.data;
}

function addScheduleDurationIssue(value: string, context: z.RefinementCtx): void {
  try {
    parseDurationString(value);
  } catch (error) {
    context.addIssue({
      code: "custom",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

const scheduleDurationInputSchema = z.string().superRefine(addScheduleDurationIssue);

/** `schedule_message` names its records so the caller can tell them from heartbeats. */
const SCHEDULED_MESSAGE_NAME = "Scheduled message";
/** A message is bounded like any other prompt; the tool refuses larger text outright. */
const SCHEDULE_MESSAGE_MAX_CHARS = 100_000;
/** Prompt-injected self-wakes are capped; a person's own schedules count toward it. */
const SCHEDULE_MESSAGE_MAX_PENDING = 20;

function resolveScheduleUpdateCadence(input: ScheduleUpdateToolInput): ScheduleCadence | undefined {
  const every = normalizeScheduleCadenceArg(input.every);
  const cron = normalizeScheduleCadenceArg(input.cron);
  const timeZone = normalizeScheduleTimeZoneArg(input.timezone);

  if (every !== undefined && cron !== undefined) {
    throw new PaseoToolInputError("Specify at most one of every or cron");
  }
  if (timeZone !== undefined && cron === undefined) {
    throw new PaseoToolInputError("timezone can only be used with cron");
  }
  if (every !== undefined) {
    // COMPAT(scheduleEveryInput): accept the old hidden field and canonicalize it before write.
    // Added in v0.2.0; remove after 2027-01-17.
    const everyMs = parseDurationString(parseToolArguments(scheduleDurationInputSchema, every));
    const expression = everyMsToFiveFieldCron(everyMs);
    if (expression) {
      return { type: "cron", expression };
    }
    throw new PaseoToolInputError(`${every} cannot be represented faithfully by five-field cron`);
  }
  if (cron !== undefined) {
    return {
      type: "cron",
      expression: cron,
      ...(timeZone !== undefined ? { timezone: timeZone } : {}),
    };
  }
  return undefined;
}

function resolveScheduleUpdateExpiresAt(input: ScheduleUpdateToolInput): string | null | undefined {
  if (input.expiresIn !== undefined && input.clearExpires) {
    throw new PaseoToolInputError("Specify at most one of expiresIn or clearExpires");
  }
  if (input.expiresIn !== undefined) {
    return new Date(Date.now() + parseDurationString(input.expiresIn)).toISOString();
  }
  if (input.clearExpires) {
    return null;
  }
  return undefined;
}

function resolveScheduleCwd(baseCwd: string, cwd: string): string {
  return resolvePathFromBase(baseCwd, cwd.trim());
}

function buildScheduleUpdateInput(
  input: ScheduleUpdateToolInput,
  getBaseCwd: () => string,
): UpdateScheduleInput {
  const cadence = resolveScheduleUpdateCadence(input);
  const expiresAt = resolveScheduleUpdateExpiresAt(input);
  const providerModelPatch = resolveScheduleUpdateProviderAndModel({
    provider: input.provider,
    model: input.model,
  });
  const newAgentConfig = {
    ...(providerModelPatch.provider !== undefined ? { provider: providerModelPatch.provider } : {}),
    ...(providerModelPatch.model !== undefined ? { model: providerModelPatch.model } : {}),
    ...(input.mode !== undefined ? { modeId: input.mode } : {}),
    ...(input.cwd !== undefined ? { cwd: resolveScheduleCwd(getBaseCwd(), input.cwd) } : {}),
    ...(input.archiveOnFinish !== undefined ? { archiveOnFinish: input.archiveOnFinish } : {}),
  };

  return {
    id: input.id,
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.prompt !== undefined ? { prompt: input.prompt } : {}),
    ...(cadence !== undefined ? { cadence } : {}),
    ...(input.maxRuns !== undefined ? { maxRuns: input.maxRuns } : {}),
    ...(expiresAt !== undefined ? { expiresAt } : {}),
    ...(Object.keys(newAgentConfig).length > 0 ? { newAgentConfig } : {}),
  };
}

function resolveChildAgentCwd(params: {
  parentCwd: string;
  requestedCwd?: string;
  lockedCwd?: string;
  allowCustomCwd: boolean;
}): string {
  const lockedCwd = params.lockedCwd?.trim();
  if (lockedCwd) {
    return expandUserPath(lockedCwd);
  }

  const requestedCwd = params.requestedCwd?.trim();
  if (!requestedCwd || !params.allowCustomCwd) {
    return params.parentCwd;
  }

  return resolvePathFromBase(params.parentCwd, requestedCwd);
}

const TerminalSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  cwd: z.string(),
});

interface TerminalKeyTokenInput {
  key: string;
  literal: boolean;
  preamble: string;
}

function resolveTerminalKeyToken({ key, literal, preamble }: TerminalKeyTokenInput): string {
  if (literal) {
    return key;
  }

  const match = /^((?:[CMS]-)*)(.+)$/.exec(key);
  if (!match) {
    return key;
  }
  const [, modifiers, token] = match;
  const aliases: Record<string, string> = {
    Up: "ArrowUp",
    Down: "ArrowDown",
    Left: "ArrowLeft",
    Right: "ArrowRight",
    BSpace: "Backspace",
    Space: " ",
  };
  const inputMode = new TerminalInputModeTracker();
  inputMode.feed(preamble);
  const encodedKey = Object.hasOwn(aliases, token) ? aliases[token] : token;
  return (
    encodeTerminalKeyInput(
      {
        key: encodedKey,
        ctrl: modifiers.includes("C-"),
        alt: modifiers.includes("M-"),
        shift: modifiers.includes("S-"),
      },
      { inputMode: inputMode.getState() },
    ) || key
  );
}

export function shouldThrowOnDuplicateRegistration(env: NodeJS.ProcessEnv): boolean {
  const mode = resolveAmbleNodeEnv(env) ?? env.NODE_ENV;
  return mode === "test" || mode === "development";
}

/** COMPAT(botToolNames): former Bot/Chords tool names still resolve; see legacy-bot-tool-names.ts. */
export function createAmbleToolCatalog(options: AmbleToolHostDependencies): AmbleToolCatalog {
  const catalog = withLegacyBotToolNames(createCurrentAmbleToolCatalog(options));
  const { callerAgentId, agentManager } = options;
  return callerAgentId
    ? refuseDuringGuestTurn(catalog, () => agentManager.isGuestTurn?.(callerAgentId) === true)
    : catalog;
}

/**
 * While a shared-chat guest's message runs, the chat gets no Amble tools: they reach the owner's
 * connected accounts, other chats, terminals and other computers, none of which the link gave.
 * The tool objects are made fresh for each catalog, so wrapping them here touches no other chat.
 */
function refuseDuringGuestTurn(
  catalog: AmbleToolCatalog,
  guestTurn: () => boolean,
): AmbleToolCatalog {
  for (const tool of catalog.tools.values()) {
    const run = tool.handler;
    tool.handler = async (...args: Parameters<typeof run>) => {
      if (guestTurn())
        throw new Error(
          "Amble tools are unavailable while a shared-chat guest's message is being answered.",
        );
      return run(...args);
    };
  }
  return catalog;
}

function createCurrentAmbleToolCatalog(options: AmbleToolHostDependencies): AmbleToolCatalog {
  if (options.callerAgentId && options.agentManager.isManagerCoordinator?.(options.callerAgentId))
    return createManagerToolCatalog(options.manager, options.callerAgentId);
  const catalog = createToolCatalog(
    options,
    options.callerAgentId || options.schemaScope === "agent" ? "agent" : "top-level",
  );
  // Process-wide native manifests describe both roles. Execution still resolves
  // the current session's restricted catalog; these unbound handlers grant nothing.
  if (options.schemaScope === "agent" && !options.callerAgentId) {
    const manager = createManagerToolCatalog(undefined, undefined);
    const tools = new Map([...catalog.tools, ...manager.tools]);
    return {
      tools,
      getTool: (name) => tools.get(name),
      executeTool: (name, input, context) =>
        manager.getTool(name)
          ? manager.executeTool(name, input, context)
          : catalog.executeTool(name, input, context),
    };
  }
  return catalog;
}

export function createAmbleAgentToolManifest(
  options: AmbleToolHostDependencies,
): Pick<AmbleToolCatalog, "tools"> {
  // Plugins register before a caller exists, but every execution uses an agent-bound catalog.
  return { tools: createAmbleToolCatalog({ ...options, schemaScope: "agent" }).tools };
}

function createToolCatalog(
  options: AmbleToolHostDependencies,
  scope: "agent" | "top-level",
): AmbleToolCatalog {
  const {
    agentManager,
    agentStorage,
    terminalManager,
    agentTerminals,
    workspaceScripts,
    scheduleService,
    providerSnapshotManager,
    daemonConfigStore,
    callerAgentId,
    resolveSpeakHandler,
    resolveCallerContext,
    logger,
  } = options;
  const childLogger = logger.child({ module: "agent", component: "paseo-tool-catalog" });
  const callerContext = callerAgentId ? (resolveCallerContext?.(callerAgentId) ?? null) : null;
  // An agent caller is held to its own permission tier; top-level callers act as the owner.
  const modeActor = actorForToolCaller(callerAgentId);
  // Switchable protections layered over the guard above; they never replace it.
  const protect = createAgentProtectionGate({
    callerAgentId,
    serverId: options.serverId,
    protections: options.agentProtections,
    agentManager,
    agentStorage,
    providerSnapshotManager,
    lookupRemoteLabels: async ({ serverId, agentId }) =>
      options.hosts?.().use(serverId, async (client) => {
        return (await client.fetchAgent(agentId))?.agent.labels;
      }),
  });

  const parseToolInput = async (tool: PaseoToolDefinition, input: unknown): Promise<unknown> => {
    const inputSchema = tool.inputSchema;
    if (!inputSchema) {
      return input;
    }
    const schema =
      typeof inputSchema === "object" &&
      inputSchema !== null &&
      typeof (inputSchema as { safeParseAsync?: unknown }).safeParseAsync === "function"
        ? (inputSchema as z.ZodType)
        : z.object(inputSchema as z.ZodRawShape).passthrough();
    const result = await schema.safeParseAsync(input);
    if (!result.success) {
      throw new PaseoToolInputError(result.error.message, result.error.issues);
    }
    return result.data;
  };

  function agentMessages(): AgentMessageDelivery {
    if (!options.agentMessages) throw new Error("Agent message delivery is not configured");
    return options.agentMessages();
  }
  function agentSubscriptions(): AgentSubscriptions {
    if (!options.agentSubscriptions) throw new Error("Agent subscriptions are not configured");
    return options.agentSubscriptions();
  }
  /** Settings apply to a running session, so a stored agent is resumed first, as the app does. */
  async function loadAgentForSettings(agentId: string): Promise<void> {
    // Reject first, like the app's settings path: a call that waits out a provider switch would
    // otherwise land on the replacement provider's session.
    agentManager.assertSettingsMutationAllowedDuringSwitch(agentId);
    await ensureUnarchivedAgentLoaded(agentId, {
      agentManager,
      agentStorage,
      logger: childLogger,
    });
  }
  async function resolveToolAgentId(requestedId: string): Promise<string> {
    const trimmed = requestedId.trim();
    if (!trimmed) {
      throw new PaseoToolInputError("Agent ID cannot be empty");
    }

    const liveAgents = agentManager.listAgents();
    const liveExact = liveAgents.find((agent) => !agent.internal && agent.id === trimmed);
    if (liveExact) {
      return liveExact.id;
    }

    const storedRecords = await agentStorage.listActive({ includeArchived: true });
    const knownIds = new Set<string>();
    for (const agent of liveAgents) {
      if (!agent.internal) {
        knownIds.add(agent.id);
      }
    }
    for (const record of storedRecords) {
      if (!record.internal) {
        knownIds.add(record.id);
      }
    }

    if (knownIds.has(trimmed)) {
      return trimmed;
    }

    const normalized = trimmed.toLowerCase();
    if (FULL_AGENT_UUID_PATTERN.test(trimmed)) {
      for (const id of knownIds) {
        if (id.toLowerCase() === normalized) {
          return id;
        }
      }
      return trimmed;
    }

    // A restricted coordinator must not learn of other chats from a short prefix.
    const prefixMatches: string[] = [];
    for (const id of knownIds) {
      if (id.toLowerCase().startsWith(normalized) && (await coordinatorMayRead(id))) {
        prefixMatches.push(id);
      }
    }
    if (prefixMatches.length === 1 && prefixMatches[0]) {
      return prefixMatches[0];
    }
    if (prefixMatches.length > 1) {
      throw new PaseoToolInputError(
        `Agent ID prefix "${trimmed}" is ambiguous (${formatAmbiguousAgentMatches(prefixMatches)}). Pass a longer prefix or the full agent UUID.`,
      );
    }

    return trimmed;
  }

  const subscribedCreateGuidance = (callerCanSteer: boolean) =>
    `You have a durable subscription to this agent and will be notified when it settles (idle with no active work or PR watches), errors, needs input, or closes while active. ${describeSubscribedUpdates(callerCanSteer)} Call unsubscribe_agent to stop receiving updates.`;
  const UNSUBSCRIBED_CREATE_GUIDANCE =
    "Creation acknowledged. You are not subscribed to this agent; call subscribe_agent if you want lifecycle updates, or check with get_agent_status/get_agent_activity.";
  const TOP_LEVEL_CREATE_GUIDANCE =
    "Creation acknowledged. Observe completion using get_agent_status/get_agent_activity or SDK/RPC subscriptions and wait APIs.";

  function createAgentGuidance(subscribed: boolean): string {
    if (!callerAgentId) return TOP_LEVEL_CREATE_GUIDANCE;
    return subscribed
      ? subscribedCreateGuidance(agentManager.canSteer(callerAgentId))
      : UNSUBSCRIBED_CREATE_GUIDANCE;
  }

  async function registerRemoteCreation(
    name: string,
    destination: string | undefined,
    input: Record<string, unknown>,
    response: AmbleToolResult,
  ): Promise<{ detached: boolean; subscribed: boolean; guidance: string } | undefined> {
    if (name !== "create_agent" || destination === options.serverId || response.isError) {
      return undefined;
    }
    const detached = input.detached === true;
    const shouldSubscribe = Boolean(
      callerAgentId && (input.subscribe === undefined ? !detached : input.subscribe === true),
    );
    if (shouldSubscribe && callerAgentId) {
      const targetAgentId = (response.structuredContent as { agentId: string }).agentId;
      const hasInitialPrompt =
        typeof input.initialPrompt === "string" && input.initialPrompt.trim().length > 0;
      await agentSubscriptions().subscribe({
        subscriberAgentId: callerAgentId,
        targetAgentId,
        targetServerId: destination,
        boundToParent: !detached,
        initiallyActive: hasInitialPrompt,
        awaitingInitialRun: hasInitialPrompt,
      });
    }
    return {
      detached,
      subscribed: shouldSubscribe,
      guidance: createAgentGuidance(shouldSubscribe),
    };
  }
  const localHostOperations = new Map<string, HostOperation>();
  const tools = new Map<string, PaseoToolDefinition>();
  const builtinNames = new Set<string>();
  const loggedDuplicates = new Set<string>();
  const throwOnDuplicate =
    options.duplicateRegistration !== undefined
      ? options.duplicateRegistration === "throw"
      : shouldThrowOnDuplicateRegistration(process.env);
  const assertResponsibilityDispatch = async (name: string, input: unknown) => {
    if (callerAgentId)
      await options.assertBotResponsibilityToolDispatch?.(callerAgentId, name, input);
  };
  const hostTools = new Map([
    ["create_agent", "createAgent"],
    ["create_workspace", "createWorkspace"],
    ["list_workspaces", "listWorkspaces"],
    ["inspect_workspace", "inspectWorkspace"],
    ["update_workspace", "updateWorkspace"],
    ["send_agent_prompt", "sendPrompt"],
    ["get_agent_status", "getStatus"],
    ["get_agent_activity", "getActivity"],
    ["list_agents", "listAgents"],
  ] as const satisfies ReadonlyArray<readonly [string, keyof HostOperations]>);
  /** The host tools that start or steer work on the computer they are sent to. */
  const STARTS_WORK = new Set([
    "create_agent",
    "create_workspace",
    "update_workspace",
    "send_agent_prompt",
  ]);
  /**
   * Another computer judges what arrives by itself and cannot see that somebody else wrote into the
   * calling chat, so such a chat reaches none, whatever Amble permissions says.
   */
  const mayReachOtherComputers = async () =>
    !callerAgentId || (await isAmbleOwnAgent(callerAgentId));
  async function assertOwnersChatReachesOut(): Promise<void> {
    if (!(await mayReachOtherComputers()))
      throw new Error(
        "CROSS_HOST_OWNER_CHAT_REQUIRED: someone else has written into this chat, so it cannot start work on another computer",
      );
  }
  const hostResolver = createHostResolver({
    serverId: options.serverId ?? "self",
    callerAgentId,
    callerPolicy: protect.callerPolicy,
    caller: () => resolveCallerAgent(),
    lockedCwd: callerContext?.lockedCwd,
    hosts: () => {
      if (!options.hosts) throw new Error("Connected hosts are not configured");
      return options.hosts();
    },
    local: {
      createAgent: (args, context) => localHostOperations.get("create_agent")!(args, context),
      createWorkspace: (args, context) =>
        localHostOperations.get("create_workspace")!(args, context),
      listWorkspaces: (args, context) => localHostOperations.get("list_workspaces")!(args, context),
      inspectWorkspace: (args, context) =>
        localHostOperations.get("inspect_workspace")!(args, context),
      updateWorkspace: (args, context) =>
        localHostOperations.get("update_workspace")!(args, context),
      sendPrompt: (args, context) => localHostOperations.get("send_agent_prompt")!(args, context),
      getStatus: (args, context) => localHostOperations.get("get_agent_status")!(args, context),
      getActivity: (args, context) => localHostOperations.get("get_agent_activity")!(args, context),
      listAgents: (args, context) => localHostOperations.get("list_agents")!(args, context),
    },
  });
  const toolsConfig: ResolvedDaemonToolsConfig = options.toolsConfig ?? {
    enabled: true,
    groups: normalizeDaemonToolGroups(undefined, options.browserToolsEnabled),
  };
  const registerTool = (
    name: string,
    config: AmbleToolConfig,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Tool handlers are schema-validated at registration boundaries.
    handler: (input: any, context: AmbleToolExecutionContext) => Promise<AmbleToolResult>,
  ) => {
    // Check attempts before provider filtering; a disabled tool must not mask a namespace collision.
    if (builtinNames.has(name)) {
      const code = "PASEO_TOOL_DUPLICATE_REGISTRATION";
      const message = `${code}: ${name}`;
      if (throwOnDuplicate) throw new Error(message);
      // The first registration stays; one bad name must not take down the whole catalog.
      if (!loggedDuplicates.has(name)) {
        loggedDuplicates.add(name);
        childLogger.error({ code, name }, message);
      }
      return;
    }
    builtinNames.add(name);
    const metadata = resolveToolMetadata(name);
    if (!isToolAllowedInScope(metadata.scope, scope)) {
      return;
    }
    // Voice mode delivers `speak` on its own, whether or not agent tools are enabled.
    if (scope === "agent" && !toolsConfig.enabled && metadata.group !== "voice") {
      return;
    }
    if (isBuiltInToolGroup(metadata.group) && !toolsConfig.groups[metadata.group]) {
      return;
    }
    if (options.allowedPermissions && !options.allowedPermissions.has(metadata.permission)) {
      return;
    }
    if (!isAmbleToolEnabled(options.paseoToolPolicy, name)) {
      return;
    }
    const operation = hostTools.get(name as Parameters<typeof hostTools.get>[0]);
    if (operation) {
      localHostOperations.set(name, handler);
      const original = config.inputSchema;
      const selector = {
        serverId: z
          .string()
          .min(1)
          .optional()
          .describe("Destination server ID from list_hosts; omit for this host."),
      };
      const outputServerId = { serverId: z.string().optional() };
      const originalOutput = config.outputSchema;
      let outputSchema = originalOutput;
      if (originalOutput instanceof z.ZodObject) {
        outputSchema = originalOutput.extend(outputServerId);
      } else if (originalOutput instanceof z.ZodType) {
        throw new Error(
          `Host tool "${name}" outputSchema must be a ZodRawShape or ZodObject to inject serverId`,
        );
      } else if (originalOutput !== undefined) {
        outputSchema = { ...originalOutput, ...outputServerId };
      }
      config = {
        ...config,
        inputSchema:
          original instanceof z.ZodObject
            ? original.extend(selector)
            : { ...(original as z.ZodRawShape), ...selector },
        outputSchema,
      };
      handler = async ({ serverId, ...input }, context) => {
        const destination = serverId ?? options.serverId;
        const operationContext =
          name === "send_agent_prompt" && destination !== options.serverId && callerAgentId
            ? {
                ...context,
                remoteCaller: {
                  canSteer: agentManager.canSteer(callerAgentId),
                  isSubscribed: (resolvedAgentId: string) =>
                    options.agentSubscriptions?.().isSubscribed({
                      subscriberAgentId: callerAgentId,
                      targetAgentId: resolvedAgentId,
                      targetServerId: destination,
                    }) ?? false,
                },
              }
            : context;
        try {
          if (destination !== options.serverId && STARTS_WORK.has(name))
            await assertOwnersChatReachesOut();
          const response = await hostResolver.use(serverId, (host) =>
            host[operation](input, operationContext),
          );
          const remoteCreateMeta = await registerRemoteCreation(name, destination, input, response);
          return {
            ...response,
            structuredContent: {
              ...(response.structuredContent as object),
              ...remoteCreateMeta,
              ...(destination ? { serverId: destination } : {}),
            },
          };
        } catch (error) {
          if (!options.serverId) throw error;
          const failure = {
            serverId: destination,
            error: error instanceof Error ? error.message : String(error),
            ...(error instanceof Error && "code" in error ? { code: error.code } : {}),
            ...(error instanceof Error && "outcome" in error ? { outcome: error.outcome } : {}),
          };
          return {
            isError: true,
            content: [{ type: "text", text: JSON.stringify(failure) }],
            structuredContent: failure,
          };
        }
      };
    }
    tools.set(name, {
      name,
      title: config.title,
      description: config.description ?? name,
      group: metadata.group,
      scope: metadata.scope,
      permission: metadata.permission,
      inputSchema: config.inputSchema,
      outputSchema: config.outputSchema,
      handler: (async (input, context) => {
        const lease = callerAgentId
          ? await options.botRuntime?.beginAgentOperation(callerAgentId, "tool", context.signal)
          : undefined;
        try {
          await assertResponsibilityDispatch(name, input);
          if (callerAgentId) await options.assertBotSlackToolDispatch?.(callerAgentId, name, input);
          // Amble permissions off: a Bot may start work like any other agent.
          if (!(await ambleGatesOff(callerAgentId)))
            await assertBotsManagedToolDispatch(
              name,
              input,
              callerAgentId,
              options.botConnections
                ? (id) => options.botConnections!.service.isManaged("owner", id)
                : undefined,
            );
          if (callerAgentId && agentManager.isManagerCoordinator?.(callerAgentId))
            throw new ManagerError("MANAGER_ACCESS_DENIED");
          await lease?.assertCurrent();
          await assertResponsibilityDispatch(name, input);
          if (callerAgentId) await options.assertBotSlackToolDispatch?.(callerAgentId, name, input);
          const result = await runAsCaller(name, input, () =>
            handler(input, {
              ...context,
              signal: lease?.signal ?? context.signal,
              retainOutputGuard: retainAmbleToolOutputGuard,
            }),
          );
          await lease?.assertCurrent();
          if (callerAgentId) await options.assertBotSlackToolDispatch?.(callerAgentId, name, input);
          assertAmbleToolOutputCurrent(result);
          return result;
        } finally {
          lease?.release();
        }
      }) as PaseoToolDefinition["handler"],
    });
  };
  /** The chats a tool call puts words into without creating them. */
  function markSteeredBy(name: string, input: unknown): void {
    const args = (input ?? {}) as { agentId?: unknown; tasks?: Array<{ agentId?: unknown }> };
    let targets: unknown[] = [];
    if (name === "respond_to_permission" || name === "update_agent") targets = [args.agentId];
    // Queued work reaches its workers later, outside this call.
    else if (name === "queue_agent_tasks") targets = (args.tasks ?? []).map((t) => t.agentId);
    for (const target of targets)
      if (typeof target === "string") outsideSteeringFor(agentManager)?.mark(target);
  }

  /**
   * Agents and schedules made by a chat that is not the owner's alone carry that on, and so does a
   * chat such a caller answers or changes.
   */
  async function runAsCaller<T>(name: string, input: unknown, work: () => T): Promise<Awaited<T>> {
    if (!callerAgentId || (await isAmbleOwnAgent(callerAgentId))) return await work();
    markSteeredBy(name, input);
    return await asOutsideWork(work);
  }

  const toCatalog = (): AmbleToolCatalog => ({
    tools,
    getTool(name: string): PaseoToolDefinition | undefined {
      return tools.get(name);
    },
    async executeTool(
      name: string,
      input: unknown,
      context: AmbleToolExecutionContext = {},
    ): Promise<AmbleToolResult> {
      if (callerAgentId && agentManager.isManagerCoordinator?.(callerAgentId))
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      if (callerAgentId) await options.botRuntime?.assertAgentAllowed(callerAgentId);
      const tool = tools.get(name);
      if (!tool) {
        throw new PaseoToolInputError(`Amble tool not found: ${name}`);
      }
      const result = await tool.handler(await parseToolInput(tool, input), context);
      assertAmbleToolOutputCurrent(result);
      return result;
    },
  });

  const buildCronScheduleCadence = (input: {
    cron: string | undefined;
    timezone?: string;
  }): ScheduleCadence => {
    const expression = input.cron?.trim() ?? "";
    if (!expression) {
      throw new PaseoToolInputError("cron is required");
    }
    const timezone = normalizeScheduleTimeZoneArg(input.timezone);
    return {
      type: "cron",
      expression,
      ...(timezone !== undefined ? { timezone } : {}),
    };
  };

  const buildScheduleExpiry = (expiresIn: string | undefined): string | undefined => {
    return expiresIn === undefined
      ? undefined
      : new Date(Date.now() + parseDurationString(expiresIn)).toISOString();
  };

  const resolveCallerAgent = () => {
    if (!callerAgentId) {
      return null;
    }
    const parentAgent = agentManager.getAgent(callerAgentId);
    if (!parentAgent) {
      throw new PaseoToolInputError(`Parent agent ${callerAgentId} not found`);
    }
    return parentAgent;
  };

  /** Self-scoped tools refuse a session with no caller rather than acting as the owner. */
  const requireCallerAgent = (toolName: string) => {
    if (!callerAgentId) {
      throw new PaseoToolInputError(`${toolName} requires an agent-scoped session`);
    }
    const caller = resolveCallerAgent();
    if (!caller) {
      throw new PaseoToolInputError(`${toolName} requires an agent-scoped session`);
    }
    return { caller, agentId: callerAgentId };
  };

  /** An agent names the caller or nothing; it never reaches another agent's schedules or usage. */
  const assertSelfAgentId = (toolName: string, requestedAgentId: string | undefined) => {
    if (requestedAgentId !== undefined && requestedAgentId !== callerAgentId) {
      throw new PaseoToolInputError(`${toolName} can only act for the calling agent`);
    }
  };

  const callerSelfSchedules = async () => {
    if (!scheduleService) throw new Error("Schedule service is not configured");
    return (await scheduleService.list()).filter(
      (schedule) => schedule.target.type === "agent" && schedule.target.agentId === callerAgentId,
    );
  };

  const workspaceBackgroundIntent = (background: boolean | undefined) => {
    const caller = resolveCallerAgent();
    return {
      background: inheritWorkspaceBackground(background, caller),
      callerWorkspaceId: caller?.workspaceId,
    };
  };

  const resolveCreateAgentConfig = (
    selectedProvider: string,
    rawSystemPrompt?: string,
  ): Partial<AgentSessionConfig> | undefined => {
    const inheritedConfig = resolveInheritedProviderConfig(selectedProvider);
    const systemPrompt = normalizeSystemPrompt(rawSystemPrompt);
    if (!inheritedConfig && !systemPrompt) {
      return undefined;
    }
    return {
      ...inheritedConfig,
      ...(systemPrompt ? { systemPrompt } : {}),
    };
  };

  const resolveInheritedProviderConfig = (
    selectedProvider: string,
  ): Pick<AgentSessionConfig, "providerOptions"> | undefined => {
    const callerAgent = resolveCallerAgent();
    if (callerAgent?.provider !== selectedProvider || !callerAgent.config?.providerOptions) {
      return undefined;
    }
    return { providerOptions: callerAgent.config.providerOptions };
  };

  const resolveScopedCwd = (requestedCwd?: string, opts?: { required?: boolean }): string => {
    const callerAgent = resolveCallerAgent();
    if (callerAgent) {
      return resolveChildAgentCwd({
        parentCwd: callerAgent.cwd,
        requestedCwd,
        lockedCwd: callerContext?.lockedCwd,
        allowCustomCwd: callerContext?.allowCustomCwd ?? true,
      });
    }

    const trimmedCwd = requestedCwd?.trim();
    if (!trimmedCwd) {
      if (opts?.required) {
        throw new PaseoToolInputError("cwd is required");
      }
      throw new PaseoToolInputError("cwd is required outside an agent-scoped session");
    }

    return expandUserPath(trimmedCwd);
  };

  async function resolveTerminalWorkspaceId(resolvedCwd: string): Promise<string> {
    // An agent-spawned terminal belongs to the caller agent's workspace. Only if
    // the caller has no workspace do we mint one for the cwd.
    const callerAgent = callerAgentId ? agentManager.getAgent(callerAgentId) : null;
    if (callerAgent?.workspaceId) {
      return callerAgent.workspaceId;
    }

    if (!options.ensureWorkspaceForCreate) {
      if (callerAgentId) {
        throw new Error(
          `Caller agent ${callerAgentId} has no workspace and workspace minting is not configured`,
        );
      }
      throw new PaseoToolInputError("workspaceId is required outside an agent-scoped session");
    }

    return options.ensureWorkspaceForCreate(resolvedCwd);
  }

  function assertCallerTerminalPermission(
    caller: NonNullable<ReturnType<typeof resolveCallerAgent>>,
    permission: "workspace.read" | "workspace.write",
  ): void {
    const owner = caller.owner;
    if (owner?.kind !== "device" || !owner.principalId || !options.callerPrincipalPermissions) {
      return;
    }
    let permissions: readonly string[];
    try {
      permissions = options.callerPrincipalPermissions(owner.principalId);
    } catch {
      throw new PaseoToolInputError(
        `${TERMINAL_WORKSPACE_DENIED}: This agent's owner credential is no longer live.`,
      );
    }
    if (!permissions.includes("workspace.read")) {
      throw new PaseoToolInputError(
        `${TERMINAL_WORKSPACE_DENIED}: This agent's owner has no terminal workspace authority.`,
      );
    }
    if (permission === "workspace.write" && !permissions.includes("workspace.write")) {
      throw new PaseoToolInputError(
        `${TERMINAL_VIEWER_READ_ONLY}: A Viewer may read terminals but cannot type into or manage them.`,
      );
    }
  }

  function assertCallerTerminalWriteMode(
    caller: NonNullable<ReturnType<typeof resolveCallerAgent>>,
  ): void {
    const state = modeStateOfAgent(caller);
    const modeId = state.currentModeId;
    if (!modeId) return;
    const mode = state.modes?.find((entry) => entry.id === modeId);
    const planning =
      mode?.permissionTier === "planning" ||
      modeRestrictiveness({ id: modeId, colorTier: mode?.colorTier }) === 4 ||
      ["readonly", "planning"].includes(modeId.toLowerCase());
    if (planning) {
      throw new PaseoToolInputError(
        `${TERMINAL_READ_ONLY_MODE}: The caller's permission mode (${modeId}) is read-only; terminal input is not allowed.`,
      );
    }
  }

  async function resolveCallerWorkspaceCwd(caller: {
    workspaceId?: string | null;
  }): Promise<string | null> {
    if (!caller.workspaceId || !options.workspaceRegistry) return null;
    const workspace = await options.workspaceRegistry.get(caller.workspaceId);
    return workspace?.cwd ?? null;
  }

  async function assertTerminalAccessForCaller(
    terminal: TerminalAuthorityTarget,
    action: "read" | "write",
  ): Promise<void> {
    if (!callerAgentId) return;
    const caller = resolveCallerAgent();
    if (!caller) throw new PaseoToolInputError(`Parent agent ${callerAgentId} not found`);
    assertCallerTerminalPermission(
      caller,
      action === "read" ? "workspace.read" : "workspace.write",
    );
    if (action === "write") assertCallerTerminalWriteMode(caller);
    assertTerminalWithinAgentWorkspace({
      terminal,
      agent: caller,
      workspaceCwd: await resolveCallerWorkspaceCwd(caller),
    });
  }

  function resolveWorkspaceIdForRename(requestedWorkspaceId?: string): string {
    const explicitWorkspaceId = requestedWorkspaceId?.trim();
    if (explicitWorkspaceId) {
      return explicitWorkspaceId;
    }

    if (callerAgentId) {
      const callerAgent = resolveCallerAgent();
      if (!callerAgent?.workspaceId) {
        throw new PaseoToolInputError(`Caller agent ${callerAgentId} has no current workspace`);
      }
      return callerAgent.workspaceId;
    }
    throw new PaseoToolInputError("workspaceId is required outside an agent-scoped session");
  }

  const buildCallerAgentScheduleConfigExtras = (
    callerAgent: NonNullable<ReturnType<typeof resolveCallerAgent>>,
    resolvedProvider: string,
  ): Record<string, unknown> => {
    return {
      ...(callerAgent.config.thinkingOptionId
        ? { thinkingOptionId: callerAgent.config.thinkingOptionId }
        : {}),
      ...(callerAgent.provider === resolvedProvider && callerAgent.config.providerOptions
        ? { providerOptions: callerAgent.config.providerOptions }
        : {}),
      ...(callerAgent.config.systemPrompt ? { systemPrompt: callerAgent.config.systemPrompt } : {}),
      ...(callerAgent.config.mcpServers ? { mcpServers: callerAgent.config.mcpServers } : {}),
    };
  };

  const buildCallerAgentScheduleConfig = (
    callerAgent: NonNullable<ReturnType<typeof resolveCallerAgent>>,
    params?: { provider?: string; cwd?: string },
  ) => {
    const hasProviderOverride = params?.provider !== undefined;
    const resolvedProviderModel = hasProviderOverride
      ? resolveScheduleProviderAndModel({
          provider: params?.provider,
          defaultProvider: callerAgent.provider,
        })
      : null;
    const resolvedProvider = resolvedProviderModel?.provider ?? callerAgent.provider;
    let resolvedModel: string | undefined;
    if (resolvedProviderModel?.model) {
      resolvedModel = resolvedProviderModel.model;
    } else if (!hasProviderOverride && callerAgent.config.model) {
      resolvedModel = callerAgent.config.model;
    }
    return {
      provider: resolvedProvider,
      cwd: params?.cwd?.trim() ? resolveScheduleCwd(callerAgent.cwd, params.cwd) : callerAgent.cwd,
      ...(callerAgent.currentModeId && callerAgent.provider === resolvedProvider
        ? {
            modeId: callerAgent.currentModeId,
          }
        : {}),
      ...(resolvedModel ? { model: resolvedModel } : {}),
      ...buildCallerAgentScheduleConfigExtras(callerAgent, resolvedProvider),
    };
  };

  const resolveNewAgentScheduleTarget = (params?: {
    provider?: string;
    cwd?: string;
    isolation?: "local" | "worktree";
    archiveOnFinish?: boolean;
  }) => {
    const archiveOnFinish =
      params?.archiveOnFinish === undefined ? {} : { archiveOnFinish: params.archiveOnFinish };
    const callerAgent = resolveCallerAgent();
    if (callerAgent) {
      return {
        type: "new-agent" as const,
        config: {
          ...buildCallerAgentScheduleConfig(callerAgent, params),
          ...(params?.isolation ? { isolation: params.isolation } : {}),
          ...archiveOnFinish,
        },
      };
    }

    if (!params?.provider?.trim()) {
      throw new PaseoToolInputError("provider is required when target is new-agent");
    }

    const resolvedProviderModel = resolveScheduleProviderAndModel({
      provider: params?.provider,
      defaultProvider: params.provider,
    });
    return {
      type: "new-agent" as const,
      config: {
        provider: resolvedProviderModel.provider,
        cwd: params?.cwd?.trim() ? expandUserPath(params.cwd) : process.cwd(),
        ...(resolvedProviderModel.model ? { model: resolvedProviderModel.model } : {}),
        ...(params?.isolation ? { isolation: params.isolation } : {}),
        ...archiveOnFinish,
      },
    };
  };

  async function requireScheduleTarget(id: string, type: "agent" | "new-agent") {
    if (!scheduleService) {
      throw new Error("Schedule service is not configured");
    }
    let schedule: Awaited<ReturnType<ScheduleService["inspect"]>>;
    try {
      schedule = await scheduleService.inspect(id);
    } catch (error) {
      if (error instanceof ScheduleNotFoundError || error instanceof InvalidScheduleIdError) {
        throw new PaseoToolInputError(error.message);
      }
      throw error;
    }
    if (schedule.target.type !== type) {
      throw new PaseoToolInputError(
        type === "agent" ? `Heartbeat not found: ${id}` : `Schedule not found: ${id}`,
      );
    }
    return schedule;
  }

  /**
   * COMPAT(bot-agent-schedule-tooling): create_bot stores its same-agent schedule as an
   * agent-target (heartbeat-shaped) record. The generic schedule tools historically saw only
   * new-agent targets, so those schedules were unmanageable. Accept them here only for a Bot
   * agent the caller is fully authorized for; every other agent-target heartbeat stays hidden.
   */
  async function isManageableBotsAgentSchedule(
    schedule: Awaited<ReturnType<ScheduleService["inspect"]>>,
  ): Promise<boolean> {
    if (schedule.target.type !== "agent") return false;
    const port = options.botAgentSetups;
    if (!callerAgentId || !port) return false;
    // Responsibility wakes keep their dedicated control owner; never expose them here.
    if (schedule.id.startsWith(RESPONSIBILITY_ID_PREFIX)) return false;
    const targetAgentId = schedule.target.agentId;
    const target = agentManager.getAgent(targetAgentId) ?? (await agentStorage.get(targetAgentId));
    if (!readBotAgentDescriptor(target?.labels)) return false;
    // A project Coordinator manages only its own project's bots.
    const coordinatorScope = await port.coordinator?.scope(callerAgentId);
    if (coordinatorScope && !coordinatorScope.has(targetAgentId)) return false;
    // Bots are not scoped to a workspace: list_bots returns every Bot the caller may access, and
    // each Bot runs in its own hidden Bots workspace, so a caller's workspace can never match.
    // The label is discovery metadata; the full-owner authorize() below is the grant, and it is
    // the same gate that already allows update_agent and send_agent_prompt on that Bot.
    return port.authorize(callerAgentId, targetAgentId);
  }

  /** A project Coordinator never manages standalone schedules; its reach is its own bots. */
  async function isCoordinatorCaller(): Promise<boolean> {
    const port = options.botAgentSetups;
    return Boolean(
      callerAgentId && port?.coordinator && (await port.coordinator.scope(callerAgentId)),
    );
  }

  /** A project Coordinator reads only its own project's bots; an outside agent looks absent. */
  async function coordinatorMayRead(agentId: string): Promise<boolean> {
    const coordinator = options.botAgentSetups?.coordinator;
    return !callerAgentId || !coordinator || coordinator.mayRead(callerAgentId, agentId);
  }

  async function requireManagedSchedule(id: string) {
    if (!scheduleService) {
      throw new Error("Schedule service is not configured");
    }
    let schedule: Awaited<ReturnType<ScheduleService["inspect"]>>;
    try {
      schedule = await scheduleService.inspect(id);
    } catch (error) {
      if (error instanceof ScheduleNotFoundError) {
        throw new PaseoToolInputError(error.message);
      }
      throw error;
    }
    if (
      (schedule.target.type === "new-agent" && !(await isCoordinatorCaller())) ||
      (await isManageableBotsAgentSchedule(schedule))
    ) {
      return schedule;
    }
    throw new PaseoToolInputError(`Schedule not found: ${id}`);
  }

  async function runScheduleAction<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (error instanceof ScheduleStateConflictError || error instanceof InvalidScheduleIdError) {
        throw new PaseoToolInputError(error.message);
      }
      throw error;
    }
  }

  async function requireCallerHeartbeat(id: string) {
    if (!callerAgentId) {
      throw new PaseoToolInputError("Heartbeat operations require an agent-scoped session");
    }
    const schedule = await requireScheduleTarget(id, "agent");
    if (schedule.target.type !== "agent" || schedule.target.agentId !== callerAgentId) {
      throw new PaseoToolInputError(`Heartbeat ${id} does not belong to caller ${callerAgentId}`);
    }
    return schedule;
  }
  const ProviderModelInputSchema = AgentProviderEnum.trim()
    .refine((value) => value.includes("/"), {
      message: "provider must be provider/model, for example codex/gpt-5.4",
    })
    .refine(
      (value) => {
        if (!value.includes("/")) {
          return true;
        }
        try {
          resolveRequiredProviderModel(value);
          return true;
        } catch {
          return false;
        }
      },
      { message: "provider must be provider/model, for example codex/gpt-5.4" },
    );
  const ProviderOrProviderModelInputSchema = AgentProviderEnum.trim()
    .min(1, "provider is required")
    .refine(
      (value) => {
        if (!value.includes("/")) {
          return true;
        }
        try {
          resolveRequiredProviderModel(value);
          return true;
        } catch {
          return false;
        }
      },
      { message: "provider must be provider or provider/model, for example codex/gpt-5.4" },
    );
  const UpdateAgentSettingsInputSchema = z
    .object({
      modeId: z.string().optional().describe("Session mode ID."),
      model: z.string().nullable().optional().describe("Model ID. Pass null to clear."),
      thinkingOptionId: z
        .string()
        .nullable()
        .optional()
        .describe("Thinking option ID. Pass null to clear."),
      features: z
        .record(z.string(), z.unknown())
        .optional()
        .describe("Provider-specific feature values, for example { fast_mode: true } for Codex."),
    })
    .strict();
  const InspectProviderSettingsInputSchema = z
    .object({
      modeId: z.string().optional().describe("Draft session mode ID."),
      model: z.string().optional().describe("Draft model ID."),
      thinkingOptionId: z.string().optional().describe("Draft thinking option ID."),
      features: z
        .record(z.string(), z.unknown())
        .optional()
        .describe("Draft provider feature values."),
    })
    .strict();
  const AgentRelationshipInputSchema = z.discriminatedUnion("kind", [
    z
      .object({ kind: z.literal("subagent") })
      .strict()
      .describe("Create a child agent under this agent's subagent track."),
    z
      .object({ kind: z.literal("detached") })
      .strict()
      .describe("Create a root agent that does not appear in this agent's subagent track."),
  ]);
  const AgentWorkspaceInputSchema = z.discriminatedUnion("kind", [
    z
      .object({
        kind: z.literal("current"),
        cwd: z.string().optional().describe("Optional runtime cwd. Defaults to the caller's cwd."),
      })
      .strict()
      .describe("Use the caller's current workspace."),
    z
      .object({
        kind: z.literal("existing"),
        workspaceId: z.string().min(1).describe("Existing workspace id to attach the agent to."),
        cwd: z
          .string()
          .optional()
          .describe("Optional runtime cwd. Defaults to the existing workspace cwd."),
      })
      .strict()
      .describe("Attach the agent to an existing workspace."),
    z
      .object({
        kind: z.literal("create"),
        source: z.discriminatedUnion("kind", [
          z
            .object({
              kind: z.literal("directory"),
              path: z
                .string()
                .optional()
                .describe("Optional directory path. Defaults to the caller's cwd."),
            })
            .strict(),
        ]),
      })
      .strict()
      .describe("Create a new workspace for the agent."),
  ]);
  const commonCreateAgentFields = {
    title: z
      .string()
      .trim()
      .min(1, "Title is required")
      .max(60, "Title must be 60 characters or fewer")
      .describe("Short descriptive title (<= 60 chars) summarizing the agent's focus."),
    provider: ProviderModelInputSchema.describe(
      "Required provider/model pair, for example codex/gpt-5.4.",
    ),
    labels: z.record(z.string(), z.string()).optional().describe("Labels to set on the agent"),
    automaticSwitching: z
      .boolean()
      .optional()
      .describe(
        "Start the agent with Automatic switching on: when its key or account hits a limit it continues on another saved key or account for the same model service. Not available together with provider amble-routing, which replaces it.",
      ),
    settings: CreateAgentSettingsInputSchema.optional().describe(
      "Initial runtime settings for the new agent.",
    ),
    initialPrompt: z
      .string()
      .trim()
      .min(1, "initialPrompt is required")
      .describe("Required first task to run immediately after creation."),
    background: z
      .boolean()
      .optional()
      .describe(
        "Hide the agent from the UI. Inherits your visibility when omitted. Omit unless the user asks for a specific value.",
      ),
  };
  const legacyCreateAgentPlacementFields = {
    relationship: AgentRelationshipInputSchema.describe(
      "Whether the created agent is a subagent under you or a detached root agent.",
    ),
    workspace: AgentWorkspaceInputSchema.describe(
      "Workspace ownership/location for the created agent.",
    ),
  };
  const canonicalCreateAgentFields = {
    ...commonCreateAgentFields,
    workspaceId: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Existing workspace id. Agent-scoped calls default to the caller workspace; top-level calls create a new local workspace when omitted.",
      ),
  };
  const agentToAgentInputSchema = {
    ...canonicalCreateAgentFields,
    // An omitted or provider-only request is resolved by selectDispatchModel.
    provider: ProviderOrProviderModelInputSchema.optional().describe(
      "provider/model, for example codex/gpt-5.4. Omit to use a saved helper or inherit your own model; a provider alone picks its least busy saved helper.",
    ),
    detached: z
      .boolean()
      .optional()
      .default(false)
      .describe(
        "Create an independent agent with no parent link, UI nesting, or archive cascade. Defaults to false (attached subagent). Setting true flips the default for subscribe to false.",
      ),
    subscribe: z
      .boolean()
      .optional()
      .describe(
        "Create a durable subscription to receive updates when this agent settles (idle with no active work or PR watches), errors, needs input, or closes while active. Defaults to true for attached subagents and false when detached.",
      ),
  };
  const canonicalTopLevelInputSchema = {
    ...canonicalCreateAgentFields,
    detached: z
      .boolean()
      .optional()
      .describe("Agent-scoped only: create an independent agent with no parent link."),
    subscribe: z
      .boolean()
      .optional()
      .default(false)
      .describe(
        "Agent-scoped only: create a durable subscription for lifecycle updates from the created agent.",
      ),
  };
  const legacyAgentToAgentInputSchema = {
    ...commonCreateAgentFields,
    ...legacyCreateAgentPlacementFields,
    detached: agentToAgentInputSchema.detached.optional(),
    subscribe: agentToAgentInputSchema.subscribe,
  };
  const legacyTopLevelCreateAgentInputSchema = {
    ...commonCreateAgentFields,
    relationship: legacyCreateAgentPlacementFields.relationship.optional(),
    workspace: legacyCreateAgentPlacementFields.workspace.optional(),
    detached: canonicalTopLevelInputSchema.detached,
    subscribe: canonicalTopLevelInputSchema.subscribe,
    cwd: z
      .string()
      .optional()
      .describe("Legacy top-level working directory. Prefer workspace.source.path."),
    mode: z.string().optional().describe("Legacy session mode ID. Prefer settings.modeId."),
    thinking: z
      .string()
      .optional()
      .describe("Legacy thinking option ID. Prefer settings.thinkingOptionId."),
    features: z
      .record(z.string(), z.unknown())
      .optional()
      .describe("Legacy feature values. Prefer settings.features."),
  };
  const createAgentInputSchema = z
    .object(scope === "agent" ? agentToAgentInputSchema : canonicalTopLevelInputSchema)
    .passthrough();
  const agentToAgentCreateAgentArgsSchema = z.object(agentToAgentInputSchema).strict();
  const legacyAgentToAgentCreateAgentArgsSchema = z.object(legacyAgentToAgentInputSchema).strict();
  const canonicalTopLevelCreateAgentArgsSchema = z.object(canonicalTopLevelInputSchema).strict();
  const legacyTopLevelCreateAgentArgsSchema = z
    .object(legacyTopLevelCreateAgentInputSchema)
    .strict();
  const commonSendAgentPromptInputSchema = {
    agentId: AGENT_ID_INPUT_SCHEMA,
    prompt: z.string(),
    sessionMode: z.string().optional().describe("Optional mode to set before running the prompt."),
  };
  const agentToAgentSendAgentPromptInputSchema = {
    ...commonSendAgentPromptInputSchema,
    activeTurnBehavior: AgentActiveTurnBehaviorSchema.optional().describe(
      'Default: this computer\'s "Subagent replies" setting, "always-steer" unless the owner changed it, which steers here. "steer": the message joins the running turn, or waits until the turn ends if the provider cannot steer. "queue": the message waits until the running turn ends; a subagent\'s "queue" to its parent steers instead while the setting is "steer" or "always-steer". "interrupt": the running turn stops and a new turn starts with the message. A steer or interrupt carries earlier agent-queued messages ahead of it (never human-queued items), in order.',
    ),
  };
  const topLevelSendAgentPromptInputSchema = {
    ...commonSendAgentPromptInputSchema,
    activeTurnBehavior: AgentActiveTurnBehaviorSchema.optional().describe(
      'Default "interrupt": the running turn stops and a new turn starts with the prompt. "steer": the prompt joins the running turn; a provider that cannot steer interrupts the turn instead. "queue": ordinary prompts wait for the running turn to end. Some provider commands can run alongside an active turn.',
    ),
  };
  const sendAgentPromptInputSchema =
    scope === "agent" ? agentToAgentSendAgentPromptInputSchema : topLevelSendAgentPromptInputSchema;
  const inspectProviderInputSchema = {
    provider: ProviderOrProviderModelInputSchema.describe(
      "Provider ID, optionally with a model ID (for example codex or codex/gpt-5.4).",
    ),
    cwd: z
      .string()
      .optional()
      .describe("Working directory used to resolve provider feature availability."),
    settings: InspectProviderSettingsInputSchema.optional().describe(
      "Draft provider settings used to compute available features.",
    ),
  };
  type AgentToAgentCreateAgentArgs = z.infer<typeof agentToAgentCreateAgentArgsSchema>;
  type LegacyAgentToAgentCreateAgentArgs = z.infer<typeof legacyAgentToAgentCreateAgentArgsSchema>;
  type TopLevelCreateAgentArgs = z.infer<typeof canonicalTopLevelCreateAgentArgsSchema>;
  type LegacyTopLevelCreateAgentArgs = z.infer<typeof legacyTopLevelCreateAgentArgsSchema>;

  if (options.voiceOnly || options.enableVoiceTools || callerContext?.enableVoiceTools) {
    registerTool(
      "speak",
      {
        title: "Speak",
        description:
          "Speak text to the user via daemon-managed voice output. Blocks until playback completes.",
        inputSchema: {
          text: z
            .string()
            .trim()
            .min(1, "text is required")
            .max(4000, "text must be 4000 characters or fewer"),
        },
        outputSchema: {
          ok: z.boolean(),
        },
      },
      async (args, context) => {
        if (!callerAgentId) {
          throw new PaseoToolInputError("speak is only available to agent-scoped tool sessions");
        }
        const handler = resolveSpeakHandler?.(callerAgentId) ?? null;
        if (!handler) {
          throw new PaseoToolInputError(
            `No speak handler registered for your session '${callerAgentId}'`,
          );
        }
        // The call blocks until the audio finishes. MCP clients give up on a silent call
        // after their tool timeout (60 s for Claude Code and Pi), so report progress meanwhile.
        const progressTimer = context.notifyProgress
          ? setInterval(context.notifyProgress, SPEAK_PROGRESS_INTERVAL_MS)
          : undefined;
        try {
          await handler({
            text: args.text,
            callerAgentId,
            signal: context?.signal,
          });
        } finally {
          clearInterval(progressTimer);
        }
        return {
          content: [],
          structuredContent: ensureValidJson({ ok: true }),
        };
      },
    );
  }

  if (options.voiceOnly) {
    return toCatalog();
  }

  registerAgentWorkflowDiscoveryTools({
    registerTool,
    broker: options.browserToolsEnabled ? (options.browserToolsBroker ?? undefined) : undefined,
    callerAgentId,
    resolveCallerAgent,
    getSessionToolNames: async () => {
      const names = await callableToolNames([...tools.keys()], options.botComputer, callerAgentId);
      // Match the session catalog: hide memory/search tools when turned off for this caller.
      if (
        !callerAgentId ||
        !options.hostMemory ||
        typeof agentManager.memoryForAgent !== "function"
      ) {
        return names;
      }
      const hidden = await hiddenMemoryToolNames(() => agentManager.memoryForAgent(callerAgentId));
      return hidden.size === 0 ? names : names.filter((name) => !hidden.has(name));
    },
  });
  registerAgentPublishToolsInScope(
    {
      callerAgentId,
      agentSchemas: Boolean(callerAgentId) || scope === "agent",
      voiceOnly: options.voiceOnly,
    },
    options.agentPublish,
    registerTool,
  );
  registerPublishSetupToolsInScope(
    {
      callerAgentId,
      agentSchemas: Boolean(callerAgentId) || scope === "agent",
      voiceOnly: options.voiceOnly,
    },
    options.publishSetup,
    registerTool,
  );
  registerSkillAuthoringToolsInScope(
    {
      callerAgentId,
      agentSchemas: Boolean(callerAgentId) || scope === "agent",
      voiceOnly: options.voiceOnly,
    },
    options.skillAuthoring,
    registerTool,
  );
  if (options.workOnThisComputerBroker) {
    registerWorkOnThisComputerTools(registerTool, {
      broker: options.workOnThisComputerBroker,
      ...(callerAgentId ? { callerAgentId } : {}),
      // A session with no calling chat is the owner's own tool connection.
      // Somebody else's words in the chat make that computer ask, like a guest's turn.
      ownerAgent: async () =>
        !callerAgentId ||
        (isOwnersOwnAgent(ownerAgentFacts, callerAgentId) && (await mayReachOtherComputers())),
    });
  }
  if (options.browserToolsEnabled && options.browserToolsBroker) {
    registerBrowserTools({
      registerTool,
      broker: options.browserToolsBroker,
      callerAgentId,
      resolveCallerAgent,
    });
    if (options.siteLogins) {
      registerSiteLoginTool({
        registerTool,
        service: options.siteLogins,
        resolveCallerAgent,
        readTabUrl: createTabUrlReader(options.browserToolsBroker),
      });
    }
    if (options.checkoutVault) {
      registerCheckoutVaultTool({
        registerTool,
        service: options.checkoutVault,
        resolveCallerAgent,
        readTabUrl: createTabUrlReader(options.browserToolsBroker),
      });
    }
    registerAgentPreviewTools(
      {
        callerAgentId,
        agentSchemas: Boolean(callerAgentId) || scope === "agent",
        voiceOnly: options.voiceOnly,
      },
      options.agentPreview,
      registerTool,
      resolveCallerAgent,
    );
  }

  registerSecureKeyToolInScope(options, { registerTool, agents: agentManager, resolveCallerAgent });
  if (options.proactiveNudges && !options.voiceOnly) {
    registerProactiveNudgeTool({
      registerTool,
      service: options.proactiveNudges,
      resolveCallerAgent,
    });
  }

  if (options.proactivitySettings && !options.voiceOnly) {
    registerProactivityTool({ registerTool, store: options.proactivitySettings });
  }

  if (options.keyBroker && !options.voiceOnly) {
    registerApiKeyTools({
      registerTool: guardConnectedAccountTools(registerTool, callerAgentId, agentManager),
      service: options.keyBroker,
      resolveCallerAgent,
    });
  }

  registerTool(
    "list_hosts",
    {
      title: "List hosts",
      description:
        "Discover this host and registered destination hosts for fleet tools. Computers paired only in the Amble app are not listed; use cross_host_agent discover for those.",
      inputSchema: {},
      outputSchema: HostDirectorySchema.shape,
    },
    async () => ({
      content: [],
      structuredContent: ensureValidJson(await hostResolver.directory()),
    }),
  );

  // The Manager coordinator never gets connector tools; its own catalog is separate.
  const managerCoordinator = Boolean(
    callerAgentId && agentManager.isManagerCoordinator?.(callerAgentId),
  );
  if (options.integrationContext && !options.voiceOnly && !managerCoordinator) {
    registerIntegrationContextTools({
      registerTool: guardConnectionsPlanTools(
        guardConnectedAccountTools(registerTool, callerAgentId, agentManager),
        () => agentManager.connectionsIncluded?.() !== false,
      ),
      service: options.integrationContext,
    });
  }
  if (!options.voiceOnly && !managerCoordinator)
    registerArtifactsTools({ registerTool, port: options.artifacts, callerAgentId });
  registerServiceConnectionToolsInScope(
    {
      callerAgentId,
      agentSchemas: scope === "agent",
      voiceOnly: options.voiceOnly || managerCoordinator,
    },
    options.serviceConnections,
    registerTool,
  );

  registerTool(
    "create_workspace",
    {
      title: "Create workspace",
      description:
        "Create a workspace using an existing local checkout, a new Amble-managed worktree, or a standalone Amble-managed directory without a project.",
      inputSchema: {
        isolation: z.enum(["local", "worktree", "managed"]),
        path: z
          .string()
          .optional()
          .describe(
            "Local directory or source checkout. Defaults to your current workspace. Local isolation adopts an existing directory and never creates one. Forbidden for managed isolation.",
          ),
        projectId: z
          .string()
          .optional()
          .describe("Existing project id to own the workspace. Forbidden for managed isolation."),
        title: z.string().trim().min(1).optional(),
        background: z
          .boolean()
          .optional()
          .describe(
            "Hide the workspace from the UI. Inherits your visibility when omitted. Omit unless the user asks for a specific value.",
          ),
        mode: z
          .enum(["branch-off", "checkout-branch", "checkout-pr"])
          .optional()
          .describe("Worktree creation mode. Defaults to branch-off."),
        worktreeSlug: z.string().trim().min(1).optional(),
        branchName: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("New branch name for branch-off mode."),
        baseBranch: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe(
            "Base ref for branch-off mode. Defaults to the repository default branch. A bare branch name resolves remote-first (origin/<name>); pass refs/heads/<name> to branch from local commits.",
          ),
        branch: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Existing branch for checkout-branch mode."),
        prNumber: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("Pull request or change request number for checkout-pr mode."),
        forge: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Forge for checkout-pr mode. Defaults to the source checkout."),
        metadata: z
          .record(z.string(), z.unknown())
          .optional()
          .describe(
            "Optional structured metadata to attach to the workspace (top-level JSON keys; null values are omitted). Common keys include issues (array of issue URLs or refs) and body/summary/notes; any JSON-serializable custom keys are allowed.",
          ),
      },
      outputSchema: WorkspaceAutomationSummarySchema.shape,
    },
    async ({
      isolation,
      path,
      projectId,
      title,
      background,
      mode,
      worktreeSlug,
      branchName,
      baseBranch,
      branch,
      prNumber,
      forge,
      metadata,
    }) => {
      const initialMetadata =
        metadata !== undefined
          ? applyRecordPatch<JsonValue>({}, validateWorkspaceMetadataPatch(metadata))
          : undefined;
      let workspace: PersistedWorkspaceRecord;
      const worktreeOnlyOptions: Array<[string, unknown]> = [
        ["mode", mode],
        ["worktreeSlug", worktreeSlug],
        ["branchName", branchName],
        ["baseBranch", baseBranch],
        ["branch", branch],
        ["prNumber", prNumber],
        ["forge", forge],
      ];
      if (isolation === "managed") {
        assertOptionsAbsent([["path", path]], "path cannot be set when isolation is managed");
        assertOptionsAbsent(
          [["projectId", projectId]],
          "projectId cannot be set when isolation is managed",
        );
        assertOptionsAbsent(worktreeOnlyOptions, "Worktree options require isolation worktree");
        if (!options.createManagedDirectoryWorkspace) {
          throw new Error("Workspace provisioning is not configured");
        }
        workspace = await options.createManagedDirectoryWorkspace({
          ...(title ? { title } : {}),
          ...workspaceBackgroundIntent(background),
          ...(initialMetadata !== undefined ? { metadata: initialMetadata } : {}),
        });
      } else if (isolation === "local") {
        const cwd = resolveScopedCwd(path, { required: true });
        if (!(await isExistingDirectory(cwd))) {
          throw new PaseoToolInputError(`Directory not found: ${cwd}`);
        }
        assertOptionsAbsent(worktreeOnlyOptions, "Worktree options require isolation worktree");
        if (!options.createDirectoryWorkspace) {
          throw new Error("Workspace provisioning is not configured");
        }
        workspace = await options.createDirectoryWorkspace(cwd, title, projectId, {
          ...workspaceBackgroundIntent(background),
          ...(initialMetadata !== undefined ? { metadata: initialMetadata } : {}),
        });
      } else {
        let cwd =
          path !== undefined || !projectId ? resolveScopedCwd(path, { required: true }) : null;
        if (!cwd) {
          if (!options.projectRegistry) {
            throw new Error("Project registry is not configured");
          }
          cwd = await resolveWorktreeSourceCwd({ projectId }, options.projectRegistry);
        }
        const worktreeTarget = resolveWorkspaceWorktreeTarget({
          mode,
          worktreeSlug,
          branchName,
          baseBranch,
          branch,
          prNumber,
          forge,
        });
        const result = await createAmbleWorktreeCommand(
          {
            paseoHome: options.paseoHome,
            worktreesRoot: options.worktreesRoot,
            createPaseoWorktreeWorkflow: options.createPaseoWorktree,
          },
          {
            cwd,
            ...(projectId ? { projectId } : {}),
            ...(worktreeSlug ? { worktreeSlug } : {}),
            ...worktreeTarget,
            ...(title ? { title } : {}),
            ...(initialMetadata !== undefined ? { metadata: initialMetadata } : {}),
            ...workspaceBackgroundIntent(background),
          },
        );
        if (!result.ok) {
          throw result.cause;
        }
        workspace = result.createdWorktree.workspace;
      }

      return {
        content: [],
        structuredContent: ensureValidJson(toWorkspaceAutomationSummary(workspace)),
      };
    },
  );

  let cachedAgentDirectory: AgentDirectory | undefined;

  function getAgentDirectory(): AgentDirectory {
    if (!cachedAgentDirectory) {
      if (!options.workspaceRegistry) {
        throw new Error("Workspace registry is not configured");
      }
      const workspaceRegistry = options.workspaceRegistry;
      cachedAgentDirectory = new AgentDirectory({
        manager: agentManager,
        storage: agentStorage,
        workspaces: workspaceRegistry,
        resolveProjectPlacement: async (workspaceId) => {
          const workspace = await workspaceRegistry.get(workspaceId);
          if (!workspace) return null;
          if (!workspace.projectId) return null;
          const project = await options.projectRegistry?.get(workspace.projectId);
          if (!project) return null;
          const snapshot = options.workspaceRuntimeStore?.get(workspace.cwd);
          return {
            projectKey: project.projectId,
            projectName: resolveProjectDisplayName(project),
            workspaceName: resolveWorkspaceDisplayName(workspace),
            checkout: checkoutFromPersistedWorkspacePlacement({
              workspace,
              fallbackBranch: snapshot?.git.currentBranch ?? null,
              fallbackWorktreeRoot: snapshot?.git.repoRoot,
            }),
          };
        },
        projectLive: (agent) =>
          projectLiveAgentSnapshot({ agentManager, agentStorage, logger: childLogger }, agent),
        projectStored: (record) =>
          projectStoredAgentSnapshot({ agentManager, providerSnapshotManager }, record),
        isProviderVisible: () => true,
        isStoredProviderAvailable: (record) =>
          isStoredAgentProviderAvailable(
            record,
            new Set(providerSnapshotManager.listRegisteredProviderIds()),
          ),
      });
    }
    return cachedAgentDirectory;
  }

  function getWorkspaceDirectory(): WorkspaceDirectory {
    if (!options.workspaceRegistry) {
      throw new Error("Workspace registry is not configured");
    }
    const workspaceRegistry = options.workspaceRegistry;
    const agentDirectory = getAgentDirectory();
    return new WorkspaceDirectory({
      logger: childLogger,
      projectRegistry: options.projectRegistry ?? { list: async () => [], get: async () => null },
      workspaceRegistry,
      getArchivingAt: options.getArchivingAt ?? (() => null),
      listAgentPayloads: (workspaceIds) =>
        agentDirectory.list({
          workspaceIds,
          includeBackground: true,
          includeAncestors: true,
        }),
      archivedAgentUpdates: (ids) => agentStorage.archivedAgentUpdates(ids),
      workspaceLastUserMessageTimes: (workspaceIds) =>
        agentDirectory.workspaceLastUserMessageTimes(workspaceIds),
      listProviderSubagentActivity: async () =>
        typeof agentManager.listProviderSubagentActivity === "function"
          ? agentManager.listProviderSubagentActivity()
          : [],
      listTerminalActivityContributions: async () => {
        if (!terminalManager || typeof terminalManager.listDirectories !== "function") {
          return [];
        }
        const directories = terminalManager.listDirectories();
        const terminalsByDirectory = await Promise.all(
          directories.map((cwd) => terminalManager.getTerminals(cwd)),
        );
        return terminalsByDirectory.flat().map((session) => {
          const item: {
            cwd: string;
            workspaceId?: string;
            activity: ReturnType<typeof session.getActivity>;
          } = {
            cwd: session.cwd,
            activity: session.getActivity(),
          };
          if (session.workspaceId) {
            item.workspaceId = session.workspaceId;
          }
          return item;
        });
      },
      isProviderVisibleToClient: () => true,
      resolveWorkspaceName: (workspace, nameOptions) =>
        resolveWorkspaceDescriptorName({
          workspace,
          includeGitData: nameOptions.includeGitData,
          snapshot: options.workspaceRuntimeStore?.get(workspace.cwd),
        }),
      resolveWorkspaceBranch: (workspace) =>
        options.workspaceRuntimeStore?.get(workspace.cwd)?.git.currentBranch ??
        workspace.branch ??
        null,
      buildWorkspaceDescriptor: async ({ workspace, projectRecord, includeGitData }) => {
        const resolvedProjectRecord =
          projectRecord ??
          (workspace.projectId ? await options.projectRegistry?.get(workspace.projectId) : null) ??
          null;
        return projectWorkspaceDescriptorRecord({
          workspace,
          resolvedProjectRecord,
          snapshot: options.workspaceRuntimeStore?.get(workspace.cwd),
          includeGitData,
        });
      },
    });
  }

  registerTool(
    "list_workspaces",
    {
      title: "List workspaces",
      description:
        "List active workspaces as compact summaries. Supports search query, projectId, and cwd filtering, bounded by limit (default 20, max 100).",
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe(
            "Search query ranked across workspace name, title, branch, project, directory path, workspaceId, labels, and metadata.",
          ),
        projectId: z.string().min(1).optional().describe("Filter to an exact project ID."),
        cwd: z
          .string()
          .min(1)
          .optional()
          .describe("Filter to exact or descendant directory path (expands leading ~)."),
        includeBackground: z
          .boolean()
          .optional()
          .default(false)
          .describe("Include background workspaces (defaults to false)."),
        limit: z
          .number()
          .int()
          .positive()
          .max(100)
          .optional()
          .default(20)
          .describe("Maximum number of workspaces to return (default 20, max 100)."),
      },
      outputSchema: {
        workspaces: z.array(WorkspaceDiscoveryItemSchema),
        totalCount: z.number().int().nonnegative(),
        hasMore: z.boolean(),
      },
    },
    async ({ query, projectId, cwd, includeBackground = false, limit = 20 }) => {
      const result = await getWorkspaceDirectory().queryWorkspaces({
        query: query?.trim() || undefined,
        projectId: projectId?.trim() || undefined,
        cwd: cwd?.trim() || undefined,
        includeBackground,
        limit,
      });
      return {
        content: [],
        structuredContent: ensureValidJson({
          workspaces: result.workspaces.map(toWorkspaceMcpListItem),
          totalCount: result.totalCount,
          hasMore: result.hasMore,
        }),
      };
    },
  );

  registerTool(
    "inspect_workspace",
    {
      title: "Inspect workspace",
      description:
        "Inspect a single active workspace in full detail, including metadata, branches, labels, status, and timestamps. Omit workspaceId on the local host to inspect your current workspace.",
      inputSchema: {
        workspaceId: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe(
            "Workspace ID to inspect. Omit on the local host to inspect your current workspace.",
          ),
      },
      outputSchema: WorkspaceInspectPayloadSchema.shape,
    },
    async ({ workspaceId: requestedWorkspaceId }) => {
      const workspaceId = resolveWorkspaceIdForRename(requestedWorkspaceId);
      const workspace = await getWorkspaceDirectory().getWorkspace(workspaceId);
      if (!workspace) {
        throw new PaseoToolInputError(`Workspace ${workspaceId} not found`);
      }
      return {
        content: [],
        structuredContent: ensureValidJson(toWorkspaceMcpInspectPayload(workspace)),
      };
    },
  );

  registerTool(
    "archive_workspace",
    {
      title: "Archive workspace",
      description:
        "Archive a workspace. If archiving would delete or interrupt something, the call fails and lists the warnings without changing anything. Report them to the user. Pass force: true only when the user agreed or the work is known to be disposable.",
      inputSchema: { workspaceId: z.string().min(1), force: z.boolean().optional() },
      outputSchema: {
        workspaceId: z.string(),
        archivedAgentIds: z.array(z.string()),
        removedDirectory: z.boolean(),
        directoryLeftBehind: z.object({ path: z.string(), reason: z.string() }).optional(),
      },
    },
    async ({ workspaceId, force }) => {
      if (!options.listActiveWorkspaces) {
        throw new Error("Active workspace lister is required to archive workspaces");
      }
      const workspace = await requireActiveWorkspaceForArchive(
        { listActiveWorkspaces: options.listActiveWorkspaces },
        workspaceId,
      );
      const workspaceArchive = options.createWorkspaceArchive
        ? options.createWorkspaceArchive({ sessionLogger: childLogger })
        : createWorkspaceArchive(
            archiveWorktreeDependencies(options, {
              agentManager,
              agentStorage,
              terminalManager: terminalManager ?? null,
              logger: childLogger,
            }),
          );
      const result = await workspaceArchive.archive({
        requestId: "mcp:archive_workspace",
        force,
        ...(callerAgentId ? { actorAgentId: callerAgentId } : {}),
        scope: { kind: "workspace", workspaceId: workspace.workspaceId },
      });
      if (result.status === "blocked") {
        const message = [
          "Archive blocked:",
          ...result.warnings.map((warning) => `- ${warning.message}`),
          "Nothing was changed.",
        ].join("\n");
        return {
          isError: true,
          content: [{ type: "text", text: message }],
          structuredContent: ensureValidJson({
            workspaceId,
            blocked: true,
            warnings: result.warnings,
            error: message,
          }),
        };
      }
      return {
        content: [],
        structuredContent: ensureValidJson({
          workspaceId,
          archivedAgentIds: result.archivedAgentIds,
          removedDirectory: result.removedDirectory,
          ...(result.directoryLeftBehind
            ? { directoryLeftBehind: result.directoryLeftBehind }
            : {}),
        }),
      };
    },
  );

  function prepareCreateAgentDispatch(
    resolvedArgs: ResolvedCreateAgentToolArgs,
    deferInitialPrompt = false,
  ) {
    const { parsedArgs } = resolvedArgs;
    const parent = callerAgentId ? resolveCallerAgent() : null;
    const providerModel = parent
      ? selectDispatchModel(
          parsedArgs.provider,
          resolveOrchestrationSelection(daemonConfigStore?.get()).subAgents,
          agentManager.listAgents(),
          agentManager,
          parent,
        )
      : (parsedArgs.provider ?? "");
    const selectedProvider = resolveRequiredProviderModel(providerModel).provider;
    const releaseDispatch =
      parent && !deferInitialPrompt
        ? reserveDispatch({
            owner: agentManager,
            parent,
            workers: agentManager.listAgents(),
            labels: parsedArgs.labels ?? {},
            cwd: resolvedArgs.cwd ?? parent.cwd,
            workspaceId: resolvedArgs.workspaceId,
            maxWorkers: configuredWorkerLimit(daemonConfigStore?.get().orchestration),
            providerModel,
          })
        : () => {};
    return { providerModel, selectedProvider, releaseDispatch };
  }

  registerTool(
    "create_agent",
    {
      title: "Create agent",
      description:
        "Create an agent. Agent-scoped creation defaults to your workspace and attaches it as your subagent asynchronously (omit background), and creates a durable subscription so you hear when it settles (idle with no active work or PR watches), errors, needs input, or closes while active. Pass detached=true to create an independent agent with no parent link or archive cascade (defaults subscribe to false). Top-level creation without workspaceId creates a new local workspace and requires explicit provider/model (for example codex/gpt-5.4) and an initial prompt. If the owner set an orchestration permission level, the host selects a compatible mode within your ceiling. Otherwise, for a different provider, set settings.modeId from inspect_provider, no freer than your own mode; while this computer's agent protections are on, omitting it or choosing a provider without modes requires an unattended caller. Agent-scoped provider-only calls select that provider's least busy saved helper; omitted provider selects among enabled saved helpers. With no enabled helpers, omitted or same-provider requests inherit your current provider/model. An unknown current model fails rather than guessing. Creating on another host (serverId) requires explicit provider/model. There is no default worker cap. An explicitly saved orchestration.maxConcurrentWorkers (or legacy maxWorkers) bounds active children; parent label lyre.dispatch.max-workers may lower that cap. Honor the user's requested worker count; do not substitute a smaller count. labels[lyre.dispatch.ownership] is a JSON array of {kind: file|worktree|process|port, value: string} checked for active dispatch conflicts. Claims are scheduling metadata, not filesystem permissions. Amble Routing: set provider to amble-routing/<mode> (for example amble-routing/priority) to start the agent on the saved Amble Routing list, which switches connections when one is limited. Automatic switching: set automaticSwitching true to start on a key or account that fails over to another saved one for the same model service; the two cannot be combined. Do not guess; call list_providers and list_models first if uncertain.",
      inputSchema: createAgentInputSchema,
      outputSchema: {
        agentId: z.string(),
        type: AgentProviderEnum,
        status: AgentStatusEnum,
        cwd: z.string(),
        workspaceId: z.string().optional(),
        currentModeId: z.string().nullable(),
        availableModes: z.array(ProviderModeSchema),
        detached: z.boolean().optional(),
        subscribed: z.boolean().optional(),
        guidance: z.string().optional(),
      },
    },
    async (args: unknown) => {
      if (callerAgentId) assertIndividualCreationAllowed(agentManager, callerAgentId);
      return executeCreateAgent(await resolveCreateAgentToolArgs(args));
    },
  );

  function createCommandInput(
    resolvedArgs: ResolvedCreateAgentToolArgs,
    input: Pick<
      CreateAgentFromMcpInput,
      "provider" | "config" | "subscribe" | "onCreated" | "assertCanRun" | "assertAdmissionCurrent"
    >,
  ): CreateAgentFromMcpInput {
    const { parsedArgs } = resolvedArgs;
    if (
      parsedArgs.automaticSwitching === true &&
      /^amble-routing(\/|$)/.test(input.provider.trim())
    )
      throw new PaseoToolInputError(
        "automaticSwitching cannot be combined with provider amble-routing: a chat uses Amble Routing or Automatic switching, never both.",
      );
    // A child starts with the caller's limit policy, Automatic switching and backup list unless
    // it sets its own. These labels only narrow or configure limits; they grant no connection.
    const caller = callerAgentId ? resolveCallerAgent() : null;
    const inheritedLabels: Record<string, string> = {};
    const callerPolicy = caller?.labels?.[LIMIT_POLICY_LABEL];
    if (callerPolicy) inheritedLabels[LIMIT_POLICY_LABEL] = callerPolicy;
    if (caller?.labels?.["amble.keys.autoFailover"] === "true")
      inheritedLabels["amble.keys.autoFailover"] = "true";
    const callerBackups = caller?.labels?.[LYRE_ROUTING_BACKUPS_LABEL];
    if (callerBackups) inheritedLabels[LYRE_ROUTING_BACKUPS_LABEL] = callerBackups;
    return {
      kind: "mcp",
      ...input,
      title: parsedArgs.title,
      initialPrompt: parsedArgs.initialPrompt,
      cwd: resolvedArgs.cwd,
      workspaceId: resolvedArgs.workspaceId,
      thinking: parsedArgs.settings?.thinkingOptionId,
      providerOptions: parsedArgs.settings?.features,
      labels: {
        ...inheritedLabels,
        ...parsedArgs.labels,
        ...(parsedArgs.automaticSwitching === true ? { "amble.keys.autoFailover": "true" } : {}),
        ...(callerAgentId && !resolvedArgs.detached && options.serverId
          ? { "amble.parent-server-id": options.serverId }
          : {}),
      },
      mode: parsedArgs.settings?.modeId,
      background: parsedArgs.background,
      detached: resolvedArgs.detached,
      callerAgentId,
      modeActor,
      ...(scope === "top-level" && options.routingEntryOwner
        ? { routingEntryOwner: true as const }
        : {}),
      ...(scope === "top-level" ? { routingEntryBlocked: !options.routingEntryOwner } : {}),
      callerContext,
    };
  }

  async function executeCreateAgent(
    resolvedArgs: ResolvedCreateAgentToolArgs,
    preparedDispatch?: ReturnType<typeof prepareCreateAgentDispatch>,
    onCreated?: CreateAgentFromMcpInput["onCreated"],
    assertCanRun?: () => void,
    deferInitialPrompt = false,
    botInstructions?: string,
    assertAdmissionCurrent?: CreateAgentFromMcpInput["assertAdmissionCurrent"],
  ) {
    const { parsedArgs } = resolvedArgs;
    const detached = resolvedArgs.detached;
    const subscribe =
      resolvedArgs.kind === "agent-scoped"
        ? (resolvedArgs.parsedArgs.subscribe ?? !detached)
        : false;
    const { providerModel, selectedProvider, releaseDispatch } =
      preparedDispatch ?? prepareCreateAgentDispatch(resolvedArgs);
    try {
      const createConfig = resolveCreateAgentConfig(
        selectedProvider,
        parsedArgs.settings?.systemPrompt,
      );
      const commandInput = createCommandInput(resolvedArgs, {
        assertCanRun,
        ...(assertAdmissionCurrent ? { assertAdmissionCurrent } : {}),
        provider: providerModel,
        config: botInstructions
          ? { ...createConfig, systemPrompt: botsAssistantSystemPrompt(botInstructions) }
          : createConfig,
        subscribe,
        onCreated,
      });
      // A routed request is judged on the connection it will really start on.
      const workerPermissionLevel =
        callerAgentId || options.routingEntryOwner
          ? daemonConfigStore?.get().orchestration?.workerPermissionLevel
          : undefined;
      if (!workerPermissionLevel)
        await protect.assertHelperFreedom({
          provider: resolveRequiredProviderModel(
            routeMcpCreation({ provider: providerModel }, (strategy) =>
              agentManager.resolveRoutingStart(strategy),
            ).input.provider,
          ).provider,
          cwd: resolvedArgs.cwd,
          modeId: parsedArgs.settings?.modeId,
          inheritedProviderOptions: createConfig?.providerOptions,
          providerOptions: parsedArgs.settings?.features,
          inheritFromSameProvider: true,
        });
      const turn =
        workerPermissionLevel && callerAgentId && !callerContext
          ? agentManager.getLocalOwnerTurn(callerAgentId)
          : null;
      const ownerWorkerTurn =
        turn &&
        callerAgentId &&
        !resolveCallerAgent()?.owner &&
        !(await agentManager.isHostMetadataProtectedAgent(callerAgentId))
          ? turn
          : undefined;
      const commandDependencies = {
        ...(workerPermissionLevel
          ? {
              workerPermissionLevel,
              assertWorkerFreedom: protect.assertHelperFreedom,
              ownerWorkerTurn,
            }
          : {}),
        agentManager,
        agentStorage,
        agentSubscriptions: options.agentSubscriptions?.(),
        logger: childLogger,
        providerSnapshotManager,
        paseoHome: options.paseoHome,
        worktreesRoot: options.worktreesRoot,
        terminalManager,
        createPaseoWorktree: options.createPaseoWorktree,
        ...(options.ensureWorkspaceForCreate
          ? { ensureWorkspaceForCreate: options.ensureWorkspaceForCreate }
          : {}),
      };
      if (deferInitialPrompt) {
        const record = await stageQueuedAgentCommand(commandDependencies, { ...commandInput });
        return {
          content: [],
          structuredContent: ensureValidJson({
            agentId: record.id,
            workspaceId: record.workspaceId,
            queued: true,
          }),
        };
      }
      const { snapshot } = await createAgentCommand(commandDependencies, {
        ...commandInput,
        promptFailure: "throw",
      });

      // Return immediately for async creation.
      const currentSnapshot = agentManager.getAgent(snapshot.id) ?? snapshot;
      const subscribed = Boolean(callerAgentId && subscribe);
      const guidance = createAgentGuidance(subscribed);
      const response = {
        content: [],
        structuredContent: ensureValidJson({
          agentId: currentSnapshot.id,
          type: snapshot.provider,
          status: currentSnapshot.lifecycle,
          cwd: currentSnapshot.cwd,
          ...(currentSnapshot.workspaceId ? { workspaceId: currentSnapshot.workspaceId } : {}),
          currentModeId: currentSnapshot.currentModeId,
          availableModes: currentSnapshot.availableModes,
          detached,
          subscribed,
          ...(guidance ? { guidance } : {}),
        }),
      };
      return response;
    } finally {
      releaseDispatch();
    }
  }

  /**
   * A setup that failed before any agent existed must not leave its hidden workspace in the
   * workspace list. A workspace that holds any agent (even archived) is never touched.
   */
  async function archiveUnusedBotWorkspace(workspaceId: string): Promise<void> {
    try {
      if (!options.archiveWorkspaceRecord) return;
      const agents = await agentStorage.listAll();
      if (agents.some((agent) => agent.workspaceId === workspaceId)) return;
      await options.archiveWorkspaceRecord(workspaceId, new Date().toISOString());
      await options.emitWorkspaceUpdatesForWorkspaceIds?.([workspaceId]);
    } catch (error) {
      childLogger.warn({ workspaceId, err: error }, "Could not archive unused Bots workspace");
    }
  }

  registerAddPetToolInScope(
    { callerAgentId, scope },
    options.botAgentSetups?.pets
      ? {
          pets: options.botAgentSetups.pets,
          authorize: (agentId) => options.botAgentSetups!.authorize(agentId),
          resolveCaller: resolveCallerAgent,
        }
      : undefined,
    registerTool,
  );

  /** Other computers' Bots, asked for as the calling agent through the cross-computer bridge. */
  function botsElsewherePort() {
    const bridge = options.crossHostAgentBridge;
    const ownServerId = options.serverId;
    // Where the cross-computer tool is turned off, the listing stays on this computer.
    if (!bridge || !ownServerId) return {};
    if (!isAmbleToolEnabled(options.paseoToolPolicy, "cross_host_agent")) return {};
    return {
      botsElsewhere: async (agentId: string) => {
        const caller = resolveCallerAgent();
        if (caller?.id !== agentId || !caller.workspaceId)
          return { computers: [], unavailable: "CROSS_HOST_CALLER_WORKSPACE_REQUIRED" };
        const source = { agentId, workspaceId: caller.workspaceId };
        return listBotsElsewhere({
          ownServerId,
          discover: (request) => bridge.requestAgent(request, source),
        });
      },
    };
  }

  registerBotsAgentTools();
  function registerBotsAgentTools() {
    const port = options.botAgentSetups;
    registerBotsAgentToolsInScope(
      {
        callerAgentId,
        agentSchemas: Boolean(callerAgentId) || scope === "agent",
        voiceOnly: options.voiceOnly,
      },
      port
        ? {
            ...port,
            launch: async (input, descriptor, onCreated, signal) => {
              let provisionedWorkspaceId: string | undefined;
              let agentCreated = false;
              try {
                if (!callerAgentId) throw new Error("BOT_AGENT_SETUP_DENIED");
                assertIndividualCreationAllowed(agentManager, callerAgentId);
                // Provider selection is the most common launch failure; check it before a
                // hidden workspace exists so a bad provider cannot leave an orphan.
                const parent = resolveCallerAgent();
                if (parent) {
                  selectDispatchModel(
                    input.provider,
                    resolveOrchestrationSelection(daemonConfigStore?.get()).subAgents,
                    agentManager.listAgents(),
                    agentManager,
                    parent,
                  );
                }
                const backgroundWorkspace = await port.provisionWorkspace?.(
                  descriptor.dotId,
                  input.title,
                );
                provisionedWorkspaceId = backgroundWorkspace?.workspaceId;
                const memoryText = backgroundWorkspace
                  ? await port
                      .memorySnapshot?.(backgroundWorkspace.workspaceId, () =>
                        port.authorize(callerAgentId),
                      )
                      .catch(() => "")
                  : "";
                const resolved = await resolveCreateAgentToolArgs({
                  title: input.title,
                  initialPrompt: input.initialPrompt,
                  ...(input.provider ? { provider: input.provider } : {}),
                  ...(backgroundWorkspace ? { workspaceId: backgroundWorkspace.workspaceId } : {}),
                  subscribe: input.notifyOnFinish,
                  settings: input.settings,
                  labels: input.labels,
                });
                await executeCreateAgent(
                  resolved,
                  undefined,
                  async ({ agentId }) => {
                    agentCreated = true;
                    const agent = agentManager.getAgent(agentId);
                    if (!agent?.workspaceId) throw new Error("BOT_AGENT_SETUP_UNAVAILABLE");
                    await onCreated({ agentId, workspaceId: agent.workspaceId });
                  },
                  () => {
                    if (signal?.aborted) throw new Error("BOT_AGENT_SETUP_CANCELLED");
                  },
                  false,
                  memoryText
                    ? `${descriptor.instructions}\n\n${memoryText}`
                    : descriptor.instructions,
                  async () => {
                    if (signal?.aborted) throw new Error("BOT_AGENT_SETUP_CANCELLED");
                    if (!(await port.authorize(callerAgentId)))
                      throw new Error("BOT_AGENT_SETUP_DENIED");
                    if (signal?.aborted) throw new Error("BOT_AGENT_SETUP_CANCELLED");
                  },
                );
              } catch (error) {
                // The setup service reports only BOT_AGENT_SETUP_INCOMPLETE; keep the cause.
                childLogger.warn(
                  { dotId: descriptor.dotId, failure: describeSetupFailure(error) },
                  "Bots agent setup launch failed",
                );
                if (!agentCreated && provisionedWorkspaceId) {
                  await archiveUnusedBotWorkspace(provisionedWorkspaceId);
                }
                throw error;
              }
            },
            publish: (agentId, descriptor) =>
              agentManager.updateAgentMetadata(agentId, {
                labels: { [BOT_AGENT_DESCRIPTOR_LABEL]: JSON.stringify(descriptor) },
              }),
            ...(scheduleService
              ? {
                  schedule: async (agentId, input, name) => {
                    const schedule = await scheduleService.createOrReplace({
                      name,
                      prompt: input.prompt,
                      cadence: {
                        type: "cron",
                        expression: input.cron,
                        ...(input.timezone ? { timezone: input.timezone } : {}),
                      },
                      target: { type: "agent", agentId },
                      runOnCreate: false,
                      ...(input.maxRuns ? { maxRuns: input.maxRuns } : {}),
                      ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
                    });
                    return schedule.id;
                  },
                }
              : {}),
            ...botsElsewherePort(),
            candidates: async () => ({
              workspaceId: resolveCallerAgent()?.workspaceId,
              agents: (await agentStorage.listAll()).map((agent) => {
                const live = agentManager.getAgent(agent.id);
                return {
                  agentId: agent.id,
                  workspaceId: agent.workspaceId,
                  labels: agent.labels,
                  archived: !!agent.archivedAt,
                  title: live?.config.title ?? agent.title,
                  status: live?.lifecycle ?? agent.lastStatus,
                  provider: agent.provider,
                  model: live?.config.model ?? agent.config?.model,
                };
              }),
            }),
          }
        : undefined,
      registerTool,
    );
  }

  registerParallelCreationTool();
  registerDurableTaskQueueTools();
  function registerDurableTaskQueueTools() {
    if (
      (Boolean(callerAgentId) || scope === "agent") &&
      options.multitaskTaskQueue &&
      tools.has("create_agent") &&
      isAmbleToolEnabled(options.paseoToolPolicy, "send_agent_prompt")
    ) {
      registerTaskQueueTools({
        service: options.multitaskTaskQueue,
        register: registerTool,
        caller: (context) => {
          const parent = resolveCallerAgent();
          if (!parent)
            throw new Error(
              "AGENT_MULTITASK_DISPATCH_INVALID: An agent-scoped session is required.",
            );
          return { parentId: parent.id, assertActive: captureTeamAccess(parent, context) };
        },
      });
    }
  }

  function captureTeamAccess(
    parent: NonNullable<ReturnType<typeof resolveCallerAgent>>,
    context: AmbleToolExecutionContext,
  ): () => void {
    const turnId = parent.activeForegroundTurnId;
    const session = parent.session;
    const assertActive = () => {
      context.signal?.throwIfAborted();
      const current = agentManager.getAgent(parent.id);
      if (
        !current ||
        current.lifecycle === "closed" ||
        current.session !== session ||
        current.activeForegroundTurnId !== turnId
      )
        throw new Error(
          "AGENT_MULTITASK_DISPATCH_INVALID: The coordinator request is no longer active.",
        );
    };
    assertActive();
    return assertActive;
  }

  function registerParallelCreationTool() {
    if (!(Boolean(callerAgentId) || scope === "agent") || !tools.has("create_agent")) return;
    registerTool(
      "create_agents",
      {
        title: "Launch parallel agents",
        description:
          "Admit the COMPLETE Multitask team in one call. Always attempt to split Multitask work into useful assignments and create subagents, including on later requests. Use the exact user-requested count; otherwise start with at least 2 subagents. Reuse existing assignment owners for follow-ups. Task size or sequential work alone does not justify skipping delegation. Report actual permission or capacity blockers and worker counts. Default concurrency is unlimited and sessions start together. An explicitly configured limit admits every saved worker ID and queues initial execution; queued and queueRequestId distinguish this from started work. Provider initialization and prompts both respect that limit. Select saved helper models with get_orchestration first; with no enabled helpers, omit worker provider to inherit your current provider/model. Use distinct file ownership or registered isolated workspaceIds. Keep completion notifications enabled. Replays return the existing team/queue and never create replacements. If queueing is unavailable or denied, admission reports the configured limit.",
        inputSchema: {
          requestId: z
            .string()
            .trim()
            .min(1)
            .max(128)
            .optional()
            .describe(
              "Stable ID for this assignment batch. Reuse it after a disconnect/restart to inspect its existing result without duplicate creation. Use a new ID for new work.",
            ),
          requestedCount: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
          workers: z
            .array(
              agentToAgentCreateAgentArgsSchema.extend({
                modelChoice: ModelChoiceSchema.optional(),
              }),
            )
            .min(1),
        },
      },
      async (
        {
          requestedCount,
          workers: workerInputs,
          requestId,
        }: {
          requestedCount: number;
          workers: Array<AgentToAgentCreateAgentArgs & { modelChoice?: ModelChoice }>;
          requestId?: string;
        },
        context,
      ) => {
        // Off by default: a supplied choice is ignored, so saved records and digests are unchanged.
        const modelChoices = workerInputs.map((worker) =>
          modelSelectionEnabled(daemonConfigStore?.get().orchestration)
            ? worker.modelChoice
            : undefined,
        );
        const workers: AgentToAgentCreateAgentArgs[] = workerInputs.map(
          ({ modelChoice: _modelChoice, ...worker }) => worker,
        );
        const parent = resolveCallerAgent();
        if (!parent)
          throw new Error(
            "AGENT_MULTITASK_DISPATCH_INVALID: create_agents requires an agent-scoped session.",
          );
        const parentId = parent.id;
        const assertActive = captureTeamAccess(parent, context);
        const prepared = new Map<
          AgentToAgentCreateAgentArgs,
          {
            args: ResolvedCreateAgentToolArgs;
            dispatch: ReturnType<typeof prepareCreateAgentDispatch>;
          }
        >();
        const recordWorker = multitaskWorkerRecorder(agentManager, parent.id);
        const durableRequestId =
          requestId ?? multitaskRequestId(agentManager, parent.id) ?? randomUUID();
        const digest = teamAssignmentDigest({
          requestedCount,
          workers,
          ...(modelChoices.some(Boolean) ? { modelChoices } : {}),
        });
        const releaseFailedClaim = claimMultitaskBatch(
          agentManager,
          parent.id,
          durableRequestId,
          digest,
        );
        const result = await agentStorage.multitaskAssignments
          .run({
            parentId: parent.id,
            requestId: durableRequestId,
            digest,
            initialDispatch:
              options.multitaskTaskQueue &&
              isAmbleToolEnabled(options.paseoToolPolicy, "queue_agent_tasks") &&
              isAmbleToolEnabled(options.paseoToolPolicy, "send_agent_prompt") &&
              (configuredWorkerLimit(daemonConfigStore?.get().orchestration) !== null ||
                parent.labels["amble.dispatch.max-workers"] !== undefined)
                ? "queued"
                : "immediate",
            assignments: workers.map((worker, index) => ({
              title: worker.title,
              objective: worker.initialPrompt,
              provider: worker.provider ?? parent.provider,
              workspaceId: worker.workspaceId ?? parent.workspaceId,
              ...(modelChoices[index] ? { modelChoice: modelChoices[index] } : {}),
            })),
            launch: (journal) => launchTeam(journal),
          })
          .catch((error) => {
            releaseFailedClaim();
            throw error;
          });
        assertActive();
        if (result.replayed && result.success)
          for (const worker of result.workers) if (worker.agentId) recordWorker(worker.agentId);
        return {
          content: [],
          structuredContent: ensureValidJson(result),
          isError: !result.success,
        };

        function launchTeam(journal: TeamLaunchJournal) {
          const deferInitialPrompt = journal.initialDispatch === "queued";
          if (
            deferInitialPrompt &&
            (!options.multitaskTaskQueue ||
              !isAmbleToolEnabled(options.paseoToolPolicy, "queue_agent_tasks") ||
              !isAmbleToolEnabled(options.paseoToolPolicy, "send_agent_prompt"))
          )
            throw new Error(
              "AGENT_MULTITASK_DISPATCH_INVALID: Initial assignment queueing is unavailable under current tool policy.",
            );
          return launchMultitaskTeam({
            owner: agentManager,
            parentId,
            requested: requestedCount,
            workers,
            admitted: () =>
              journal.admitted(
                workers.map((worker) => prepared.get(worker)!.dispatch.providerModel),
              ),
            assertActive,
            ...(deferInitialPrompt
              ? {
                  queueCreated: (created: Array<{ index: number; agentId: string }>) =>
                    queueInitialAssignments({
                      service: options.multitaskTaskQueue,
                      parentId,
                      teamId: journal.teamId,
                      workers: created,
                      assignments: workers,
                      assertActive,
                    }),
                }
              : {}),
            prepare: async (worker) => {
              const args = await resolveCreateAgentToolArgs(worker);
              const dispatch = prepareCreateAgentDispatch(args, deferInitialPrompt);
              prepared.set(worker, { args, dispatch });
              return dispatch.releaseDispatch;
            },
            start: async (worker, index, assertCreationActive) => {
              const entry = prepared.get(worker)!;
              entry.args.parsedArgs.labels = {
                ...entry.args.parsedArgs.labels,
                "amble.multitask-team-id": journal.teamId,
                "amble.multitask-assignment-index": String(index),
              };
              let createdAgentId: string | undefined;
              try {
                const response = await executeCreateAgent(
                  entry.args,
                  entry.dispatch,
                  async ({ agentId }) => {
                    createdAgentId = agentId;
                    await journal.created(index, agentId);
                    assertCreationActive();
                  },
                  assertCreationActive,
                  deferInitialPrompt,
                );
                const data = response.structuredContent as { agentId: string };
                return data.agentId;
              } catch {
                throw new TeamWorkerStartError(createdAgentId);
              }
            },
          });
        }
      },
    );
    registerTool(
      "get_multitask_teams",
      {
        title: "Inspect saved teams",
        description:
          "Inspect your durable team assignments and associated worker conversations after a disconnect, failed launch or restart. This never replays initial prompts or creates replacement workers. Use send_agent_prompt to continue an existing worker after reviewing its history.",
        inputSchema: { requestId: z.string().optional() },
      },
      async ({ requestId }: { requestId?: string }, context) => {
        const parent = resolveCallerAgent();
        if (!parent)
          throw new Error("AGENT_MULTITASK_DISPATCH_INVALID: An agent-scoped session is required.");
        const assertActive = captureTeamAccess(parent, context);
        const saved = requestId
          ? [await agentStorage.multitaskAssignments.get(parent.id, requestId)].filter(
              (record) => record !== null,
            )
          : await agentStorage.multitaskAssignments.list(parent.id);
        assertActive();
        const children = (await agentStorage.listAll()).filter(
          (agent) => agent.labels["amble.parent-agent-id"] === parent.id,
        );
        assertActive();
        const teams = saved.map((record) =>
          Object.assign(record, {
            associatedAgents: children
              .filter((agent) => agent.labels["amble.multitask-team-id"] === record.teamId)
              .map((agent) => ({
                agentId: agent.id,
                assignmentIndex: agent.labels["amble.multitask-assignment-index"],
                status: agentManager.getAgent(agent.id)?.lifecycle ?? agent.lastStatus,
              })),
          }),
        );
        return { content: [], structuredContent: ensureValidJson({ teams }) };
      },
    );
  }

  type ResolvedCreateAgentToolArgs =
    | {
        kind: "agent-scoped";
        parsedArgs: AgentToAgentCreateAgentArgs | LegacyAgentToAgentCreateAgentArgs;
        detached: boolean;
        cwd: string | undefined;
        workspaceId: string | undefined;
      }
    | {
        kind: "top-level";
        parsedArgs: TopLevelCreateAgentArgs | LegacyTopLevelCreateAgentArgs;
        detached: boolean;
        cwd: string | undefined;
        workspaceId: string | undefined;
      };

  async function resolveCreateAgentToolArgs(args: unknown): Promise<ResolvedCreateAgentToolArgs> {
    // Only what the caller supplied; labels Amble adds later are not the caller's.
    protect.assertLabels((args as { labels?: Record<string, string> } | undefined)?.labels);
    const placement = args as {
      worktreeName?: unknown;
      branchName?: unknown;
      baseBranch?: unknown;
      refName?: unknown;
      githubPrNumber?: unknown;
      workspace?: { source?: { kind?: unknown } };
    };
    if (
      placement &&
      (placement.workspace?.source?.kind === "worktree" ||
        [
          placement.worktreeName,
          placement.branchName,
          placement.baseBranch,
          placement.refName,
          placement.githubPrNumber,
        ].some((value) => value !== undefined))
    ) {
      throw new PaseoToolInputError(
        "Agent worktree placement was removed. Use create_workspace first, then create_agent with workspaceId.",
      );
    }
    if (callerAgentId) {
      if (hasLegacyCreateAgentPlacement(args)) {
        // COMPAT(nestedCreateAgentPlacement): accept the old relationship/workspace shape without
        // advertising it to models. Added in v0.2.0; remove after 2027-01-17.
        const parsed = parseToolArguments(legacyAgentToAgentCreateAgentArgsSchema, args);
        const { cwd, workspaceId } = await resolveCreateAgentWorkspace(parsed.workspace, {
          prompt: parsed.initialPrompt,
        });
        return {
          kind: "agent-scoped",
          parsedArgs: parsed,
          detached: parsed.relationship.kind === "detached",
          cwd,
          workspaceId,
        };
      }
      const parsed = parseToolArguments(agentToAgentCreateAgentArgsSchema, args);
      const { cwd, workspaceId } = await resolveCanonicalCreateAgentWorkspace(parsed.workspaceId, {
        prompt: parsed.initialPrompt,
      });
      return {
        kind: "agent-scoped",
        parsedArgs: parsed,
        detached: parsed.detached,
        cwd,
        workspaceId,
      };
    }
    if (hasLegacyCreateAgentPlacement(args)) {
      // COMPAT(nestedCreateAgentPlacement): see the agent-scoped branch above.
      const parsedArgs = normalizeTopLevelCreateAgentArgs(
        parseToolArguments(legacyTopLevelCreateAgentArgsSchema, args),
      );
      if (parsedArgs.relationship?.kind === "subagent") {
        throw new PaseoToolInputError(
          "relationship subagent requires an agent-scoped tool session",
        );
      }
      if (!parsedArgs.workspace) {
        throw new PaseoToolInputError("Legacy create_agent placement could not be resolved");
      }
      const { cwd, workspaceId } = await resolveCreateAgentWorkspace(parsedArgs.workspace, {
        prompt: parsedArgs.initialPrompt,
      });
      return {
        kind: "top-level",
        parsedArgs,
        detached: true,
        cwd,
        workspaceId,
      };
    }
    const parsedArgs = parseToolArguments(canonicalTopLevelCreateAgentArgsSchema, args);
    const { cwd, workspaceId } = await resolveCanonicalCreateAgentWorkspace(
      parsedArgs.workspaceId,
      { prompt: parsedArgs.initialPrompt },
    );
    return {
      kind: "top-level",
      parsedArgs,
      detached: parsedArgs.detached ?? false,
      cwd,
      workspaceId,
    };
  }

  function hasLegacyCreateAgentPlacement(args: unknown): boolean {
    if (!args || typeof args !== "object") {
      return false;
    }
    const input = args as Record<string, unknown>;
    return [
      "relationship",
      "workspace",
      "cwd",
      "worktreeName",
      "branchName",
      "baseBranch",
      "refName",
      "githubPrNumber",
    ].some((key) => input[key] !== undefined);
  }

  async function resolveCanonicalCreateAgentWorkspace(
    workspaceId?: string,
    firstAgentContext?: FirstAgentContext,
  ): Promise<{
    cwd: string | undefined;
    workspaceId: string;
  }> {
    if (workspaceId) {
      const resolved = await resolveCreateAgentWorkspace(
        { kind: "existing", workspaceId },
        undefined,
      );
      return { cwd: resolved.cwd, workspaceId };
    }
    if (!callerAgentId) {
      if (!options.ensureWorkspaceForCreate) {
        throw new Error("Workspace creation is not configured");
      }
      const cwd = process.cwd();
      return {
        cwd,
        workspaceId: await options.ensureWorkspaceForCreate(
          cwd,
          firstAgentContext,
          workspaceBackgroundIntent(undefined),
        ),
      };
    }
    const caller = resolveCallerAgent();
    if (!caller?.workspaceId) {
      throw new PaseoToolInputError(`Caller agent ${callerAgentId} has no current workspace`);
    }
    return { cwd: undefined, workspaceId: caller.workspaceId };
  }

  function normalizeTopLevelCreateAgentArgs(
    args: LegacyTopLevelCreateAgentArgs,
  ): LegacyTopLevelCreateAgentArgs {
    const { cwd, mode, thinking, features, ...canonicalCandidate } = args;
    const settings = {
      ...canonicalCandidate.settings,
      ...(mode ? { modeId: mode } : {}),
      ...(thinking ? { thinkingOptionId: thinking } : {}),
      ...(features ? { features } : {}),
    };

    if (canonicalCandidate.relationship && canonicalCandidate.workspace) {
      return parseToolArguments(legacyTopLevelCreateAgentArgsSchema, {
        ...canonicalCandidate,
        ...(Object.keys(settings).length > 0 ? { settings } : {}),
      });
    }

    if (canonicalCandidate.relationship || canonicalCandidate.workspace) {
      throw new PaseoToolInputError("relationship and workspace must be provided together");
    }

    if (!cwd?.trim()) {
      throw new PaseoToolInputError("cwd is required for legacy top-level create_agent calls");
    }

    const workspace = {
      kind: "create" as const,
      source: { kind: "directory" as const, path: cwd },
    };

    return parseToolArguments(legacyTopLevelCreateAgentArgsSchema, {
      ...canonicalCandidate,
      relationship: { kind: "detached" },
      workspace,
      ...(Object.keys(settings).length > 0 ? { settings } : {}),
    });
  }

  async function resolveCreateAgentWorkspace(
    workspace:
      | LegacyAgentToAgentCreateAgentArgs["workspace"]
      | NonNullable<LegacyTopLevelCreateAgentArgs["workspace"]>,
    firstAgentContext: FirstAgentContext | undefined,
  ): Promise<{
    cwd: string | undefined;
    workspaceId: string | undefined;
  }> {
    if (workspace.kind === "current") {
      if (!callerAgentId) {
        throw new PaseoToolInputError("workspace current requires an agent-scoped tool session");
      }
      const callerAgent = resolveCallerAgent();
      if (!callerAgent?.workspaceId) {
        throw new PaseoToolInputError(`Caller agent ${callerAgentId} has no current workspace`);
      }
      return {
        cwd: resolveScopedCwd(workspace.cwd),
        workspaceId: callerAgent.workspaceId,
      };
    }

    if (workspace.kind === "existing") {
      if (!options.listActiveWorkspaces) {
        throw new Error("Workspace lookup is not configured");
      }
      const existingWorkspace = (await options.listActiveWorkspaces()).find(
        (candidate) => candidate.workspaceId === workspace.workspaceId,
      );
      if (!existingWorkspace) {
        throw new PaseoToolInputError(`Workspace ${workspace.workspaceId} not found`);
      }
      const cwd = workspace.cwd
        ? resolveScopedCwd(workspace.cwd, { required: true })
        : existingWorkspace.cwd;
      const lockedCwd = callerContext?.lockedCwd?.trim();
      if (lockedCwd && !isSameOrDescendantPath(expandUserPath(lockedCwd), cwd)) {
        throw new PaseoToolInputError(
          `Workspace ${workspace.workspaceId} is outside the allowed cwd`,
        );
      }
      return {
        cwd,
        workspaceId: workspace.workspaceId,
      };
    }

    if (workspace.source.kind === "directory") {
      const cwd = resolveScopedCwd(workspace.source.path, { required: true });
      if (!options.ensureWorkspaceForCreate) {
        throw new Error("Workspace creation is not configured");
      }
      return {
        cwd,
        workspaceId: await options.ensureWorkspaceForCreate(
          cwd,
          firstAgentContext,
          workspaceBackgroundIntent(undefined),
        ),
      };
    }

    throw new PaseoToolInputError(
      "Use create_workspace first, then create_agent with workspaceId.",
    );
  }

  const subscribedPromptGuidance = (callerCanSteer: boolean) =>
    `You are subscribed to this agent and will be notified when it settles, errors, needs input, or closes while active. ${describeSubscribedUpdates(callerCanSteer)}`;
  const promptSubscriptionGuidance = (subscribed: boolean, subscriberAgentId: string) =>
    subscribed
      ? subscribedPromptGuidance(agentManager.canSteer(subscriberAgentId))
      : UNSUBSCRIBED_PROMPT_GUIDANCE;
  const UNSUBSCRIBED_PROMPT_GUIDANCE =
    "You are not subscribed to this agent and will not be notified automatically. Call subscribe_agent if you want lifecycle updates.";

  async function assertQueueRecipientExists(agentId: string): Promise<void> {
    if (!agentManager.getAgent(agentId) && !(await agentStorage.get(agentId))) {
      throw new PaseoToolInputError(`Agent ${agentId} not found`);
    }
  }

  const ownerAgentFacts = {
    getAgent: (id: string) => agentManager.getAgent(id),
    isGuestTurn: (id: string) => agentManager.isGuestTurn?.(id) === true,
    isOwnerHeld: (owner: AgentOwner | undefined) => agentManager.isOwnerHeld?.(owner) === true,
    startedByLimitedDevice: (id: string) => options.secureKeys?.startedByLimitedDevice(id) === true,
  };

  registerTool(
    "send_agent_prompt",
    {
      title: "Send agent prompt",
      description:
        scope === "agent"
          ? 'Send a message to another agent. The response waits briefly for initial dispatch (not for turn completion) without changing your subscriptions and reports `subscribed: true | false`. Its guidance says whether the message steers the running turn, waits for it to end, or interrupts it, and whether you will be notified automatically (call subscribe_agent if you are not subscribed and want lifecycle updates). Without activeTurnBehavior the computer\'s "Subagent replies" setting applies: it steers unless the owner changed it (a provider that cannot steer queues), or queue while the recipient waits on a permission request and the setting is interrupt. Pass queue to wait for turn end; from a subagent to its parent it applies only when the setting is Queue or Interrupt. The recipient reads your messages in the order you sent them. A steer the recipient has not read is lost if its turn stops or is interrupted, along with the agent-queued messages it carried. Amble supplies caller identity.'
          : "Send a prompt to an agent. With activeTurnBehavior queue, ordinary prompts wait for a running turn to end. Some provider commands can run alongside an active turn. The default is interrupt.",
      inputSchema: sendAgentPromptInputSchema,
      outputSchema: {
        success: z.boolean(),
        disposition: AgentMessageDispositionSchema.optional(),
        answer: z.string().optional(),
        deliveryStatus: z.literal("queued").optional(),
        messageId: z.string().optional(),
        activeTurnBehavior: AgentActiveTurnBehaviorSchema.optional(),
        status: AgentStatusEnum,
        subscribed: z.boolean().optional(),
        guidance: z.string().optional(),
      },
    },
    async (
      { agentId: requestedAgentId, prompt, sessionMode, activeTurnBehavior: requestedBehavior },
      context,
    ) => {
      const agentId = await resolveToolAgentId(requestedAgentId);
      // Someone else's agent must not borrow the owner's permissions by messaging the owner's chat.
      if (callerAgentId && !isOwnersOwnAgent(ownerAgentFacts, callerAgentId))
        options.secureKeys?.noteSender(agentId, false);
      // Bots and shared chats between guest turns are not the owner's own either.
      if (callerAgentId && !(await isAmbleOwnAgent(callerAgentId)))
        outsideSteeringFor(agentManager)?.mark(agentId);
      const useQueue = Boolean(callerAgentId) || requestedBehavior === "queue";
      if (useQueue) await assertQueueRecipientExists(agentId);
      // A mode change riding on a prompt is a permission change like any other.
      if (sessionMode) {
        await protect.assertMayManage(agentId, "change the mode of");
        await protect.assertHelperFreedom({ agentId, modeId: sessionMode });
        if (!(await ambleCeilingLifted(modeActor, agentId)))
          assertActorMayChangeMode(modeActor, agentManager, agentId, sessionMode);
      }
      // `/btw` and `/busy` answer in this response and never create a turn.
      const assist = await prepareAssistRpc({
        params: {
          agentMessages: agentMessages(),
          agentManager,
          agentStorage,
          agentId,
          prompt,
          signal: context?.signal,
          logger: childLogger,
        },
        callerAgentId,
        activeTurnBehavior: requestedBehavior,
        send: sendPromptToAgent,
        retain: (result, assertCurrent) => context?.retainOutputGuard?.(result, assertCurrent),
      });
      if (assist.response) return assist.response;
      // An agent sender that names no behavior gets the host's setting; a person's prompt
      // interrupts by default.
      const activeTurnBehavior = assist.activeTurnBehavior ?? requestedBehavior;
      const messageId = callerAgentId ? randomUUID() : undefined;
      const subscribed = callerAgentId
        ? (options.agentSubscriptions?.().isSubscribed({
            subscriberAgentId: callerAgentId,
            targetAgentId: agentId,
          }) ?? false)
        : false;
      function formatReceiptResponse(receipt: AgentMessageReceipt) {
        const projected = projectAgentMessageReceipt(receipt);
        const baseGuidance = callerAgentId ? projected.guidance : TOP_LEVEL_QUEUED_PROMPT_GUIDANCE;
        const guidance = callerAgentId
          ? `${baseGuidance} ${promptSubscriptionGuidance(subscribed, callerAgentId)}`
          : baseGuidance;
        return {
          content: [],
          structuredContent: {
            success: true,
            ...projected,
            status: agentManager.getAgent(agentId)?.lifecycle ?? "idle",
            subscribed,
            guidance,
          },
        };
      }

      if (useQueue) {
        const senderTitle = callerAgentId
          ? await resolveLocalSenderTitle(callerAgentId, agentManager, agentStorage)
          : undefined;
        // The queue delivers without a sender check, so the sender is admitted here.
        const receipt = await Promise.resolve(
          callerAgentId ? agentManager.authorizeAgentMessage?.(callerAgentId, agentId) : undefined,
        ).then(() =>
          agentMessages().enqueue({
            recipientId: agentId,
            messageId,
            text: prompt,
            source: callerAgentId
              ? {
                  kind: "agent-message",
                  agentId: callerAgentId,
                  title: senderTitle,
                }
              : undefined,
            sessionMode,
            modeActor,
            activeTurnBehavior:
              honoredAgentReplyBehavior({
                requested: activeTurnBehavior,
                setting: daemonConfigStore?.get().agentReplyDelivery,
                replyToParent: getParentAgentIdFromLabels(resolveCallerAgent()?.labels) === agentId,
              }) ??
              defaultAgentReplyBehavior(
                daemonConfigStore?.get().agentReplyDelivery,
                Boolean(agentManager.getAgent(agentId)?.pendingPermissions?.size),
              ),
          }),
        );
        if (callerAgentId) {
          reportFailedAgentMessage({
            dispatched: receipt.dispatched,
            messages: agentMessages,
            senderId: callerAgentId,
            recipientId: agentId,
            recipientTitle: agentManager.getAgent(agentId)?.config.title ?? undefined,
            messageId: receipt.messageId,
            logger: childLogger,
          });
        } else {
          // Nobody to tell; the queue keeps the failure on the message.
          void receipt.dispatched.catch(() => {});
        }
        return formatReceiptResponse(receipt);
      }

      const dispatch = await sendPromptToAgent({
        agentMessages: agentMessages(),
        agentManager,
        agentStorage,
        agentId,
        prompt,
        source: undefined,
        runOptions: { routingEntryBlocked: !options.routingEntryOwner },
        sessionMode,
        modeActor,
        activeTurnBehavior,
        logger: childLogger,
      }).catch((error) => {
        if (error instanceof AgentNotFoundError) {
          throw new PaseoToolInputError(error.message);
        }
        throw error;
      });

      // Return once the provider has accepted the turn, so the status reports it running.
      if (dispatch.disposition === "queued" || dispatch.disposition === "dispatched") {
        return formatReceiptResponse(dispatch.receipt);
      }
      const { disposition } = dispatch;
      if (dispatch.disposition === "turn_started") {
        await waitForAgentRunStartWithTimeout(
          agentManager,
          agentId,
          dispatch.started ?? Promise.resolve(),
        );
      }
      const currentSnapshot = agentManager.getAgent(agentId);

      const responseData = {
        success: true,
        disposition,
        status: currentSnapshot?.lifecycle ?? "idle",
        subscribed,
        guidance: callerAgentId
          ? `Dispatch acknowledged. ${promptSubscriptionGuidance(subscribed, callerAgentId)}`
          : "Dispatch acknowledged. Observe completion using get_agent_status/get_agent_activity or SDK/RPC subscriptions and wait APIs.",
      };
      const validJson = ensureValidJson(responseData);

      const response = {
        content: [],
        structuredContent: validJson,
      };
      return response;
    },
  );

  function isLocalSubscribeTargetActive(
    agentId: string,
    targetStatus: z.infer<typeof AgentStatusEnum>,
    targetWaitingOn: number,
  ): boolean {
    return (
      agentManager.hasInFlightRun(agentId) ||
      targetStatus === "running" ||
      targetStatus === "initializing" ||
      targetWaitingOn > 0 ||
      agentManager.hasPendingWakeup(agentId) ||
      agentManager.hasPendingPermissions(agentId) ||
      (options.agentMessages?.().hasPending(agentId) ?? false)
    );
  }

  async function resolveLocalSubscribeTarget(
    requestedAgentId: string,
    subscriberId: string,
  ): Promise<{
    resolvedAgentId: string;
    targetStatus: z.infer<typeof AgentStatusEnum>;
    targetWaitingOn: number;
    initiallyActive: boolean;
    initialSettledTurnId: string | null | undefined;
  }> {
    const resolvedAgentId = await resolveToolAgentId(requestedAgentId);
    if (resolvedAgentId === subscriberId) {
      throw new PaseoToolInputError("An agent cannot subscribe to itself");
    }
    const live = agentManager.getAgent(resolvedAgentId);
    const stored = await agentStorage.get(resolvedAgentId);
    if (!live && !stored) {
      throw new PaseoToolInputError(`Agent ${requestedAgentId} not found`);
    }
    if (stored?.archivedAt) {
      throw new PaseoToolInputError(`Agent ${resolvedAgentId} is archived`);
    }
    const targetStatus = live ? live.lifecycle : (stored!.lastStatus ?? "closed");
    const targetWaitingOn = agentManager.getAgentWaitingOn(resolvedAgentId);
    const initiallyActive = isLocalSubscribeTargetActive(
      resolvedAgentId,
      targetStatus,
      targetWaitingOn,
    );
    const settledTurnId = live?.lastSettledTurnId ?? stored?.lastSettledTurnId ?? null;
    const initialSettledTurnId = initiallyActive ? undefined : (settledTurnId ?? "settled:initial");
    return {
      resolvedAgentId,
      targetStatus,
      targetWaitingOn,
      initiallyActive,
      initialSettledTurnId,
    };
  }

  async function resolveRemoteSubscribeTarget(
    requestedAgentId: string,
    targetServerId: string,
  ): Promise<{
    resolvedAgentId: string;
    targetStatus: z.infer<typeof AgentStatusEnum>;
    targetWaitingOn: number;
    initiallyActive: boolean;
    initialSettledTurnId: string | null | undefined;
  }> {
    if (callerContext?.lockedCwd) {
      throw new PaseoToolInputError("This caller is restricted to its local working directory");
    }
    if (!options.hosts) {
      throw new Error("Connected hosts are not configured");
    }
    const remote = await options.hosts().use(targetServerId, async (client) => {
      const entry = await client.fetchAgent(requestedAgentId);
      return entry?.agent ?? null;
    });
    if (!remote) {
      throw new PaseoToolInputError(`Agent ${requestedAgentId} not found`);
    }
    if (remote.archivedAt) {
      throw new PaseoToolInputError(`Agent ${remote.id} is archived`);
    }
    const targetWaitingOn = remote.waitingOn ?? 0;
    // COMPAT(localWaitingOn): added in v0.22.0, remove after 2027-06-14 once connected-host floor >= v0.22.0.
    const remoteLocalWaitingOn = remote.localWaitingOn ?? targetWaitingOn;
    const initiallyActive =
      remote.status === "running" ||
      remote.status === "initializing" ||
      remoteLocalWaitingOn > 0 ||
      remote.pendingPermissions.length > 0;
    let initialSettledTurnId: string | undefined;
    if (!initiallyActive) {
      initialSettledTurnId = remote.updatedAt ? `remote:${remote.updatedAt}` : "settled:initial";
    }
    return {
      resolvedAgentId: remote.id,
      targetStatus: remote.status,
      targetWaitingOn,
      initiallyActive,
      initialSettledTurnId,
    };
  }

  registerTool(
    "subscribe_agent",
    {
      title: "Subscribe to agent",
      description:
        "Create or keep a durable subscription to another agent so you are notified whenever it settles (idle with no active work or PR watches), errors, needs input, or closes while active. Idempotent. Supports local and remote hosts via serverId.",
      inputSchema: {
        agentId: AGENT_ID_INPUT_SCHEMA,
        serverId: z
          .string()
          .min(1)
          .optional()
          .describe("Destination server ID from list_hosts; omit for this host."),
      },
      outputSchema: {
        subscription: z.object({
          agentId: z.string(),
          serverId: z.string().optional(),
          boundToParent: z.boolean(),
          createdAt: z.string(),
        }),
        targetStatus: AgentStatusEnum,
        targetWaitingOn: z.number().int().nonnegative(),
        guidance: z.string(),
      },
    },
    async ({ agentId: requestedAgentId, serverId }) => {
      if (!callerAgentId) {
        throw new PaseoToolInputError("subscribe_agent requires an agent-scoped session");
      }
      const isRemote = Boolean(serverId && serverId !== options.serverId);
      const target = isRemote
        ? await resolveRemoteSubscribeTarget(requestedAgentId, serverId!)
        : await resolveLocalSubscribeTarget(requestedAgentId, callerAgentId);

      const record = await agentSubscriptions().subscribe({
        subscriberAgentId: callerAgentId,
        targetAgentId: target.resolvedAgentId,
        targetServerId: isRemote ? serverId! : null,
        initiallyActive: target.initiallyActive,
        awaitingInitialRun: false,
        ...(target.initialSettledTurnId !== undefined
          ? { initialSettledTurnId: target.initialSettledTurnId }
          : {}),
      });

      const guidance = target.initiallyActive
        ? "Subscribed. This agent is currently active; you will be notified when it settles, errors, needs input, or closes. Call unsubscribe_agent to stop receiving updates."
        : "Subscribed. This agent is currently idle; you will be notified on future turns when it settles, errors, needs input, or closes while active. Call unsubscribe_agent to stop receiving updates.";

      return {
        content: [],
        structuredContent: ensureValidJson({
          subscription: {
            agentId: record.targetAgentId,
            ...(record.targetServerId ? { serverId: record.targetServerId } : {}),
            boundToParent: record.boundToParent,
            createdAt: record.createdAt,
          },
          targetStatus: target.targetStatus,
          targetWaitingOn: target.targetWaitingOn,
          guidance,
        }),
      };
    },
  );

  registerTool(
    "unsubscribe_agent",
    {
      title: "Unsubscribe from agent",
      description:
        "Remove your durable subscription to another agent. Idempotent; succeeds even if already unsubscribed or if the target host is offline.",
      inputSchema: {
        agentId: AGENT_ID_INPUT_SCHEMA,
        serverId: z
          .string()
          .min(1)
          .optional()
          .describe("Destination server ID from list_hosts; omit for this host."),
      },
      outputSchema: {
        unsubscribed: z.boolean(),
        agentId: z.string(),
        serverId: z.string().optional(),
      },
    },
    async ({ agentId: requestedAgentId, serverId }) => {
      if (!callerAgentId) {
        throw new PaseoToolInputError("unsubscribe_agent requires an agent-scoped session");
      }
      const trimmed = requestedAgentId.trim();
      if (!trimmed) {
        throw new PaseoToolInputError("Agent ID cannot be empty");
      }
      const isRemote = Boolean(serverId && serverId !== options.serverId);
      const targetServerId = isRemote ? serverId! : null;
      let resolvedAgentId = trimmed;
      const existing = await agentSubscriptions().listBySubscriber(callerAgentId);
      const scoped = existing.filter((entry) => (entry.serverId ?? null) === targetServerId);
      const exactSub = scoped.find((entry) => entry.agentId === trimmed);
      if (exactSub) {
        resolvedAgentId = exactSub.agentId;
      } else {
        const lower = trimmed.toLowerCase();
        const prefixSubs = scoped.filter((entry) => entry.agentId.toLowerCase().startsWith(lower));
        if (prefixSubs.length === 1 && prefixSubs[0]) {
          resolvedAgentId = prefixSubs[0].agentId;
        } else if (prefixSubs.length > 1) {
          throw new PaseoToolInputError(
            `Agent ID prefix "${trimmed}" is ambiguous (${formatAmbiguousAgentMatches(prefixSubs.map((s) => s.agentId))}). Pass a longer prefix or the full agent UUID.`,
          );
        } else if (!isRemote) {
          resolvedAgentId = await resolveToolAgentId(trimmed);
        }
      }

      const unsubscribed = await agentSubscriptions().unsubscribe({
        subscriberAgentId: callerAgentId,
        targetAgentId: resolvedAgentId,
        targetServerId,
      });

      return {
        content: [],
        structuredContent: ensureValidJson({
          unsubscribed,
          agentId: resolvedAgentId,
          ...(targetServerId ? { serverId: targetServerId } : {}),
        }),
      };
    },
  );

  registerTool(
    "list_agent_subscriptions",
    {
      title: "List agent subscriptions",
      description:
        "List all active durable agent subscriptions owned by this agent across all hosts.",
      inputSchema: {},
      outputSchema: {
        subscriptions: z.array(
          z.object({
            agentId: z.string(),
            serverId: z.string().optional(),
            title: z.string().optional(),
            targetStatus: AgentStatusEnum.optional(),
            targetWaitingOn: z.number().int().nonnegative().optional(),
            boundToParent: z.boolean(),
            createdAt: z.string(),
          }),
        ),
      },
    },
    async () => {
      if (!callerAgentId) {
        throw new PaseoToolInputError("list_agent_subscriptions requires an agent-scoped session");
      }
      const subscriptions = await agentSubscriptions().listBySubscriber(callerAgentId);
      return {
        content: [],
        structuredContent: ensureValidJson({ subscriptions }),
      };
    },
  );

  // Match the WebSocket snapshot: idle agents can still own background work.
  function projectLiveAgent(agent: ManagedAgent) {
    return projectLiveAgentSnapshot({ agentManager, agentStorage, logger: childLogger }, agent);
  }

  function projectStoredAgent(record: StoredAgentRecord) {
    return projectStoredAgentSnapshot({ agentManager, providerSnapshotManager }, record);
  }

  registerTool(
    "get_agent_status",
    {
      title: "Get agent status",
      description:
        "Return the latest snapshot for an agent, including lifecycle state, capabilities, and pending permissions.",
      inputSchema: {
        agentId: AGENT_ID_INPUT_SCHEMA,
      },
      outputSchema: {
        status: AgentStatusEnum,
        snapshot: AgentSnapshotPayloadSchema,
      },
    },
    async ({ agentId: requestedAgentId }) => {
      const agentId = await resolveToolAgentId(requestedAgentId);
      if (!(await coordinatorMayRead(agentId)))
        throw new PaseoToolInputError(`Agent ${agentId} not found`);
      const snapshot = agentManager.getAgent(agentId);
      if (snapshot) {
        const structuredSnapshot = await projectLiveAgent(snapshot);
        return {
          content: [],
          structuredContent: ensureValidJson({
            status: snapshot.lifecycle,
            snapshot: structuredSnapshot,
          }),
        };
      }

      const record = await agentStorage.get(agentId);
      if (!record || record.internal) {
        throw new PaseoToolInputError(`Agent ${agentId} not found`);
      }

      const structuredSnapshot = projectStoredAgent(record);
      return {
        content: [],
        structuredContent: ensureValidJson({
          status: structuredSnapshot.status,
          snapshot: structuredSnapshot,
        }),
      };
    },
  );

  registerCrossHostAgentToolsInScope(
    { callerAgentId, scope },
    options.crossHostAgentBridge
      ? {
          bridge: options.crossHostAgentBridge,
          ...(options.connectedCliAgents ? { connectedCliAgents: options.connectedCliAgents } : {}),
          resolveCaller: resolveCallerAgent,
          assertMayCreate: async ({ provider, modeId }) => {
            if (await ambleCeilingLifted(modeActor)) return;
            assertActorMayCreateWith({ actor: modeActor, lookup: agentManager, provider, modeId });
          },
          checkRequest: protect.checkCrossHostRequest,
        }
      : undefined,
    registerTool,
  );

  registerTool(
    "list_agents",
    {
      title: "List agents",
      description:
        "List recent agents as compact summaries across the host. Supports search query, workspaceId, cwd, statuses, and labels filtering, bounded by limit (default 20, max 100).",
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe(
            "Search query ranked across title, ID, directory path, workspace name, branch, project name, and provider/model.",
          ),
        workspaceId: z.string().min(1).optional().describe("Filter to an exact workspace ID."),
        cwd: z
          .string()
          .min(1)
          .optional()
          .describe("Filter to exact or descendant directory path (expands leading ~)."),
        statuses: z.array(AgentStatusEnum).optional().describe("Filter by agent lifecycle status."),
        labels: z
          .record(z.string(), z.string())
          .optional()
          .describe("Filter by exact label key=value pairs."),
        includeArchived: z
          .boolean()
          .optional()
          .default(false)
          .describe("Include archived agents (defaults to false)."),
        includeBackground: z
          .boolean()
          .optional()
          .default(false)
          .describe(
            "Include background agents and agents in background workspaces (defaults to false).",
          ),
        limit: z
          .number()
          .int()
          .positive()
          .max(100)
          .optional()
          .default(20)
          .describe("Maximum number of agents to return (default 20, max 100)."),
      },
      outputSchema: {
        agents: z.array(AgentDiscoveryItemSchema),
        totalCount: z.number().int().nonnegative(),
        hasMore: z.boolean(),
      },
    },
    async ({
      query,
      workspaceId,
      cwd,
      statuses,
      labels,
      includeArchived = false,
      includeBackground = false,
      limit = 20,
    }) => {
      const result = await getAgentDirectory().queryAgents({
        query: query?.trim() || undefined,
        order: "attention",
        workspaceId: workspaceId?.trim() || undefined,
        cwd: cwd?.trim() || undefined,
        statuses,
        labels,
        includeArchived,
        includeBackground,
        limit,
      });

      return {
        content: [],
        structuredContent: ensureValidJson({
          agents: result.entries.map((entry) => toAgentMcpListItem(entry.agent)),
          totalCount: result.totalCount,
          hasMore: result.hasMore,
        }),
      };
    },
  );

  registerTool(
    "cancel_agent",
    {
      title: "Cancel agent run",
      description: "Abort the agent's current run but keep the agent alive for future tasks.",
      inputSchema: {
        agentId: AGENT_ID_INPUT_SCHEMA,
      },
      outputSchema: {
        success: z.boolean(),
      },
    },
    async ({ agentId: requestedAgentId }) => {
      const agentId = await resolveToolAgentId(requestedAgentId);
      const { cancelled } = await cancelAgentRunCommand(
        { agentManager, agentStorage, logger: childLogger },
        agentId,
      );
      return {
        content: [],
        structuredContent: ensureValidJson({ success: cancelled }),
      };
    },
  );

  registerTool(
    "archive_agent",
    {
      title: "Archive agent",
      description:
        "Archive an agent (soft-delete). The agent is interrupted if running and removed from the active list. Subagents cannot archive a parent or ancestor; use your own agent ID to archive yourself.",
      inputSchema: {
        agentId: AGENT_ID_INPUT_SCHEMA,
      },
      outputSchema: {
        success: z.boolean(),
      },
    },
    async ({ agentId: requestedAgentId }) => {
      const agentId = await resolveToolAgentId(requestedAgentId);
      await assertAgentArchiveTarget(callerAgentId, agentId, {
        getLiveAgent: (id) => agentManager.getAgent(id),
        getStoredAgent: (id) => agentStorage.get(id),
      });
      await archiveAgentCommand(
        {
          agentManager,
          agentStorage,
          logger: childLogger,
        },
        agentId,
        callerAgentId ? { actorAgentId: callerAgentId } : undefined,
      );
      return {
        content: [],
        structuredContent: ensureValidJson({ success: true }),
      };
    },
  );

  registerUnloadAgentTool({
    registerTool,
    port: options.chatUnloading,
    callerId: callerAgentId,
    ownerEndpoint: options.unloadOwnerEndpoint,
    schemaOnly: scope === "agent" && !callerAgentId,
  });

  registerTool(
    "kill_agent",
    {
      title: "Kill agent",
      description: "Terminate an agent session permanently.",
      inputSchema: {
        agentId: AGENT_ID_INPUT_SCHEMA,
      },
      outputSchema: {
        success: z.boolean(),
      },
    },
    async ({ agentId: requestedAgentId }) => {
      const agentId = await resolveToolAgentId(requestedAgentId);
      await closeAgentCommand({ agentManager }, agentId);
      return {
        content: [],
        structuredContent: ensureValidJson({ success: true }),
      };
    },
  );

  registerTool(
    "update_agent",
    {
      title: "Update agent",
      description:
        "Update an agent name, labels, and/or runtime settings. settings.model changes the model on the agent's current provider only. To move an agent (or yourself) to a different connected key, account or provider, use switch_agent_account; it carries the chat over by the same-chat account Fork, and list_agent_switch_targets shows which targets are eligible.",
      inputSchema: {
        agentId: AGENT_ID_INPUT_SCHEMA,
        name: z.string().optional(),
        labels: z.record(z.string(), z.string()).optional().describe("Labels to set on the agent"),
        settings: UpdateAgentSettingsInputSchema.optional().describe(
          "Runtime settings to apply to the agent.",
        ),
      },
      outputSchema: {
        success: z.boolean(),
      },
    },
    async ({ agentId: requestedAgentId, name, labels, settings }) => {
      const agentId = await resolveToolAgentId(requestedAgentId);
      protect.assertLabels(labels);
      await protect.assertMayManage(agentId, "update");
      await protect.assertHelperFreedom({
        agentId,
        modeId: settings?.modeId,
        featurePatch: settings?.features,
      });
      const hasRuntimeSettings =
        settings?.modeId !== undefined ||
        settings?.model !== undefined ||
        settings?.thinkingOptionId !== undefined ||
        Boolean(settings?.features);
      if (hasRuntimeSettings) {
        await loadAgentForSettings(agentId);
      }
      if (settings?.modeId !== undefined) {
        await agentManager.setAgentMode(agentId, settings.modeId, modeActor);
      }
      if (settings?.model !== undefined) {
        await agentManager.setAgentModel(agentId, settings.model);
      }
      if (settings?.thinkingOptionId !== undefined) {
        await agentManager.setAgentThinkingOption(agentId, settings.thinkingOptionId);
      }
      if (settings?.features) {
        await agentManager.setAgentOptions(agentId, settings.features, modeActor);
      }

      await updateAgentCommand({ agentManager }, { agentId, name, labels });

      return {
        content: [],
        structuredContent: ensureValidJson({ success: true }),
      };
    },
  );

  registerAgentAccountSwitchTools({
    registerTool,
    manager: agentManager,
    callerAgentId,
    logger: childLogger,
    assertMayManage: (id) => protect.assertMayManage(id, "move"),
    ensureLoaded: (id) =>
      ensureAgentLoaded(id, { agentManager, agentStorage, logger: childLogger }),
    listProviders: async () =>
      (await providerSnapshotManager.listProviders({ wait: true })).map((entry) => {
        const summary = toProviderSummary(entry);
        return {
          provider: summary.id,
          label: summary.label,
          description: summary.description,
          enabled: summary.enabled,
          status: summary.status,
        };
      }),
    usageForProvider: (providerId) => options.routingUsageForProvider?.(providerId),
  });

  const hostMemory = options.hostMemory;
  if (
    hostMemory &&
    !options.voiceOnly &&
    !managerCoordinator &&
    (callerAgentId || scope === "agent")
  ) {
    registerHostMemoryTool(registerTool, async () =>
      callerAgentId ? agentManager.memoryForAgent(callerAgentId) : null,
    );
    registerSessionSearchTool(registerTool, callerAgentId, {
      memoryFor: (id, facts) => agentManager.memoryForAgent(id, facts),
      chats: () => agentManager.listPastChats(),
      messages: (id) => agentManager.readPastChat(id),
    });
  }

  registerTool(
    "rename_workspace",
    {
      title: "Rename workspace",
      description:
        "Rename a workspace by setting its user-visible title. Omit workspaceId to rename your current workspace.",
      inputSchema: {
        workspaceId: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Workspace id to rename. Omit to rename your current workspace."),
        title: z
          .string()
          .trim()
          .min(1, "title is required")
          .describe("New user-visible workspace title."),
      },
      outputSchema: {
        success: z.boolean(),
        workspaceId: z.string(),
        title: z.string(),
      },
    },
    async ({ workspaceId: requestedWorkspaceId, title }) => {
      if (!options.workspaceRegistry) {
        throw new Error("Workspace registry is required to rename workspaces");
      }
      if (!options.emitWorkspaceUpdatesForWorkspaceIds) {
        throw new Error("Workspace update emitter is required to rename workspaces");
      }

      const workspaceId = resolveWorkspaceIdForRename(requestedWorkspaceId);
      const existing = await options.workspaceRegistry.get(workspaceId);
      if (!existing) {
        throw new PaseoToolInputError(`Workspace ${workspaceId} not found`);
      }
      if (existing.archivedAt) {
        throw new PaseoToolInputError(`Workspace ${workspaceId} is archived`);
      }

      await options.workspaceRegistry.upsert({
        ...existing,
        title,
        updatedAt: new Date().toISOString(),
      });
      await options.emitWorkspaceUpdatesForWorkspaceIds([workspaceId]);

      return {
        content: [],
        structuredContent: ensureValidJson({
          success: true,
          workspaceId,
          title,
        }),
      };
    },
  );

  registerTool(
    "update_workspace",
    {
      title: "Update workspace",
      description:
        "Update a workspace's title and/or structured metadata. Omit workspaceId to update your current workspace. Metadata is a top-level patch where keys replace their values and null removes a key. Common keys include issues (array of issue URLs or refs) and body/summary/notes; any JSON-serializable custom keys are allowed.",
      inputSchema: {
        workspaceId: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Workspace id to update. Omit to update your current workspace."),
        title: z
          .string()
          .trim()
          .min(1, "title cannot be empty")
          .nullable()
          .optional()
          .describe(
            "New user-visible workspace title. Pass null to clear and revert to the derived name.",
          ),
        metadata: z
          .record(z.string(), z.unknown())
          .optional()
          .describe(
            "Structured metadata patch (top-level keys replace; null removes a key). Common keys include issues (array of issue URLs or refs) and body/summary/notes; any JSON-serializable custom keys are allowed.",
          ),
      },
      outputSchema: WorkspaceAutomationSummarySchema.shape,
    },
    async ({ workspaceId: requestedWorkspaceId, title, metadata }) => {
      if (title === undefined && metadata === undefined) {
        throw new PaseoToolInputError("Specify at least one field to update: title or metadata");
      }
      if (!options.workspaceRegistry) {
        throw new Error("Workspace registry is required to update workspaces");
      }
      if (!options.emitWorkspaceUpdatesForWorkspaceIds) {
        throw new Error("Workspace update emitter is required to update workspaces");
      }

      const validatedPatch =
        metadata !== undefined ? validateWorkspaceMetadataPatch(metadata) : undefined;
      const workspaceId = resolveWorkspaceIdForRename(requestedWorkspaceId);
      const updated = await options.workspaceRegistry.update(workspaceId, (existing) => {
        if (existing.archivedAt) {
          throw new PaseoToolInputError(`Workspace ${workspaceId} is archived`);
        }
        return {
          ...existing,
          ...(title !== undefined ? { title } : {}),
          ...(validatedPatch !== undefined
            ? { metadata: applyRecordPatch<JsonValue>(existing.metadata, validatedPatch) }
            : {}),
          updatedAt: new Date().toISOString(),
        };
      });
      if (!updated) {
        throw new PaseoToolInputError(`Workspace ${workspaceId} not found`);
      }
      await options.emitWorkspaceUpdatesForWorkspaceIds([workspaceId]);

      return {
        content: [],
        structuredContent: ensureValidJson(toWorkspaceAutomationSummary(updated)),
      };
    },
  );

  registerTool(
    "list_workspace_scripts",
    {
      title: "List workspace scripts",
      description:
        "List configured workspace scripts and their lifecycle, service port, active tunnel, health, and terminal ID.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID whose configured scripts to list."),
      },
      outputSchema: {
        scripts: z.array(WorkspaceScriptPayloadSchema),
      },
    },
    async ({ workspaceId }) => {
      if (!workspaceScripts) {
        throw new Error("Workspace script management is not configured");
      }
      return {
        content: [],
        structuredContent: ensureValidJson({ scripts: await workspaceScripts.list(workspaceId) }),
      };
    },
  );

  registerTool(
    "start_workspace_script",
    {
      title: "Start workspace script",
      description:
        "Start one configured workspace script through Amble's managed workspace-script launcher.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID containing the configured script."),
        scriptName: z.string().min(1).describe("Configured paseo.json script name to start."),
      },
      outputSchema: {
        script: WorkspaceScriptPayloadSchema,
      },
    },
    async ({ workspaceId, scriptName }) => {
      if (!workspaceScripts) {
        throw new Error("Workspace script management is not configured");
      }
      return {
        content: [],
        structuredContent: ensureValidJson({
          script: await workspaceScripts.launch({
            workspaceId,
            scriptName,
          }),
        }),
      };
    },
  );

  registerTool(
    "stop_workspace_script",
    {
      title: "Stop workspace script",
      description: "Stop a running workspace script through its supervised terminal lifecycle.",
      inputSchema: {
        workspaceId: z.string().describe("Workspace ID containing the running script."),
        scriptName: z.string().min(1).describe("Configured paseo.json script name to stop."),
      },
      outputSchema: {
        script: WorkspaceScriptPayloadSchema,
      },
    },
    async ({ workspaceId, scriptName }) => {
      if (!workspaceScripts) {
        throw new Error("Workspace script management is not configured");
      }
      return {
        content: [],
        structuredContent: ensureValidJson({
          script: await workspaceScripts.stop({ workspaceId, scriptName }),
        }),
      };
    },
  );

  registerTool(
    "list_terminals",
    {
      title: "List terminals",
      description: "List terminals for a working directory or across all working directories.",
      inputSchema: {
        cwd: z
          .string()
          .optional()
          .describe("Optional working directory. Defaults to your current working directory."),
        all: z.boolean().optional().describe("List terminals across all working directories."),
      },
      outputSchema: {
        terminals: z.array(TerminalSummarySchema),
      },
    },
    async ({ cwd, all }) => {
      if (!terminalManager) {
        throw new Error("Terminal manager is not configured");
      }

      if (callerAgentId) {
        const caller = resolveCallerAgent();
        if (!caller) throw new PaseoToolInputError(`Parent agent ${callerAgentId} not found`);
        assertCallerTerminalPermission(caller, "workspace.read");
        if (all) {
          throw new PaseoToolInputError(
            "all is only available to the owner session; agent-scoped calls list their workspace terminals",
          );
        }
        const resolvedCwd = resolveScopedCwd(cwd, { required: true });
        const workspaceCwd = await resolveCallerWorkspaceCwd(caller);
        const sessions = await terminalManager.getTerminals(
          resolvedCwd,
          caller.workspaceId ? { workspaceId: caller.workspaceId } : undefined,
        );
        const terminals = sessions
          .filter((terminal) => {
            try {
              assertTerminalWithinAgentWorkspace({ terminal, agent: caller, workspaceCwd });
              return true;
            } catch {
              return false;
            }
          })
          .map((terminal) => ({
            id: terminal.id,
            name: terminal.name,
            cwd: terminal.cwd,
          }));
        return {
          content: [],
          structuredContent: ensureValidJson({ terminals }),
        };
      }

      const terminals = all
        ? (
            await Promise.all(
              terminalManager.listDirectories().map(async (directory) =>
                (await terminalManager.getTerminals(directory)).map((terminal) => ({
                  id: terminal.id,
                  name: terminal.name,
                  cwd: terminal.cwd,
                })),
              ),
            )
          ).flat()
        : (await terminalManager.getTerminals(resolveScopedCwd(cwd, { required: true }))).map(
            (terminal) => ({
              id: terminal.id,
              name: terminal.name,
              cwd: terminal.cwd,
            }),
          );

      return {
        content: [],
        structuredContent: ensureValidJson({ terminals }),
      };
    },
  );

  registerTool(
    "create_terminal",
    {
      title: "Create terminal",
      description: "Create a terminal session for a working directory.",
      inputSchema: {
        cwd: z
          .string()
          .optional()
          .describe("Optional working directory. Defaults to your current working directory."),
        name: z.string().optional().describe("Optional terminal name."),
      },
      outputSchema: TerminalSummarySchema.shape,
    },
    async ({ cwd, name }) => {
      if (!terminalManager) {
        throw new Error("Terminal manager is not configured");
      }

      if (callerAgentId) {
        const caller = resolveCallerAgent();
        if (!caller) throw new PaseoToolInputError(`Parent agent ${callerAgentId} not found`);
        assertCallerTerminalPermission(caller, "workspace.write");
        assertCallerTerminalWriteMode(caller);
      }
      const resolvedCwd = resolveScopedCwd(cwd, { required: true });
      const workspaceId = await resolveTerminalWorkspaceId(resolvedCwd);

      const terminal = await terminalManager.createTerminal({
        origin: { source: "agent" },
        cwd: resolvedCwd,
        workspaceId,
        ...(name?.trim() ? { name: name.trim() } : {}),
      });
      if (callerAgentId) {
        agentTerminals?.track(callerAgentId, terminal);
      }

      return {
        content: [],
        structuredContent: ensureValidJson({
          id: terminal.id,
          name: terminal.name,
          cwd: terminal.cwd,
        }),
      };
    },
  );

  registerTool(
    "kill_terminal",
    {
      title: "Kill terminal",
      description: "Kill an existing terminal session.",
      inputSchema: {
        terminalId: z.string(),
      },
      outputSchema: {
        success: z.boolean(),
      },
    },
    async ({ terminalId }) => {
      if (!terminalManager) {
        throw new Error("Terminal manager is not configured");
      }

      const terminal = terminalManager.getTerminal(terminalId);
      if (!terminal) {
        throw new PaseoToolInputError(`Terminal ${terminalId} not found`);
      }
      await assertTerminalAccessForCaller(terminal, "write");

      agentTerminals?.untrack(terminalId);
      if (typeof terminalManager.killTerminalAndWait === "function") {
        await terminalManager.killTerminalAndWait(terminalId);
      } else {
        terminal.kill();
      }

      return {
        content: [],
        structuredContent: ensureValidJson({ success: true }),
      };
    },
  );

  registerTool(
    "capture_terminal",
    {
      title: "Capture terminal",
      description: "Capture plain-text terminal output lines from a terminal session.",
      inputSchema: {
        terminalId: z.string(),
        start: z.number().optional(),
        end: z.number().optional(),
        scrollback: z.boolean().optional(),
        stripAnsi: z.boolean().optional().default(true),
      },
      outputSchema: {
        terminalId: z.string(),
        lines: z.array(z.string()),
        totalLines: z.number().int().nonnegative(),
      },
    },
    async ({ terminalId, start, end, scrollback, stripAnsi = true }) => {
      if (!terminalManager) {
        throw new Error("Terminal manager is not configured");
      }

      const terminal = terminalManager.getTerminal(terminalId);
      if (!terminal) {
        throw new PaseoToolInputError(`Terminal ${terminalId} not found`);
      }
      await assertTerminalAccessForCaller(terminal, "read");

      const capture = await terminalManager.captureTerminal(terminalId, {
        start: scrollback ? 0 : start,
        end,
        stripAnsi,
      });

      return {
        content: [],
        structuredContent: ensureValidJson({
          terminalId,
          lines: capture.lines,
          totalLines: capture.totalLines,
        }),
      };
    },
  );

  registerTool(
    "send_terminal_keys",
    {
      title: "Send terminal keys",
      description:
        "Send text or a key token: Enter, Tab, Escape, Space, BSpace, Up, Down, Left, Right, Home, End, Insert, Delete, PageUp, PageDown, or F1-F12. Combine C- (Ctrl), M- (Alt), and S- (Shift) prefixes, e.g. C-r, S-Tab, or C-M-Left. Set literal=true to send the text unchanged.",
      inputSchema: {
        terminalId: z.string(),
        keys: z.string(),
        literal: z.boolean().optional(),
      },
      outputSchema: {
        success: z.boolean(),
      },
    },
    async ({ terminalId, keys, literal = false }) => {
      if (!terminalManager) {
        throw new Error("Terminal manager is not configured");
      }

      const terminal = terminalManager.getTerminal(terminalId);
      if (!terminal) {
        throw new PaseoToolInputError(`Terminal ${terminalId} not found`);
      }
      await assertTerminalAccessForCaller(terminal, "write");
      const live =
        (await terminalManager.explainTerminalActivity?.(terminalId)) ??
        terminal.explainActivity?.();
      assertTerminalNotWaitingForHumanApproval(terminal, live);

      terminal.send({
        type: "input",
        data: resolveTerminalKeyToken({
          key: keys,
          literal,
          preamble: terminal.getReplayPreamble(),
        }),
      });

      return {
        content: [],
        structuredContent: ensureValidJson({ success: true }),
      };
    },
  );

  registerTool(
    "explain_terminal_activity",
    {
      title: "Explain terminal activity",
      description:
        "Explain how a workspace terminal's activity status was detected: current activity and source, detected agent CLI, foreground process, matched screen-manifest rule, manifest version, evaluated rules and screen region evidence. Use when a terminal shows an unexpected working, blocked or idle status.",
      inputSchema: {
        terminalId: z.string(),
      },
      outputSchema: {
        terminalId: z.string(),
        name: z.string(),
        cwd: z.string(),
        workspaceId: z.string(),
        activity: z.unknown(),
        activitySource: z.enum(["hook", "screen", "manual", "none"]),
        hookActivityAuthority: z.boolean(),
        screenActivitySource: z.boolean(),
        detectedAgent: z.string().nullable(),
        foregroundProcess: z
          .object({
            pid: z.number(),
            name: z.string(),
            commandLine: z.string().nullable(),
          })
          .nullable(),
        detection: z.unknown(),
      },
    },
    async ({ terminalId }) => {
      if (!terminalManager) {
        throw new Error("Terminal manager is not configured");
      }
      const terminal = terminalManager.getTerminal(terminalId);
      if (!terminal) {
        throw new PaseoToolInputError(`Terminal ${terminalId} not found`);
      }
      await assertTerminalAccessForCaller(terminal, "read");
      const explain =
        (await terminalManager.explainTerminalActivity?.(terminalId)) ??
        terminal.explainActivity?.() ??
        null;
      if (!explain) {
        throw new PaseoToolInputError(
          `Terminal ${terminalId} activity explanation is unavailable from this terminal host`,
        );
      }
      return {
        content: [],
        structuredContent: ensureValidJson(explain),
      };
    },
  );

  registerTool(
    "create_schedule",
    {
      title: "Create schedule",
      description: "Create a recurring schedule that starts a new agent on a cron cadence.",
      inputSchema: z
        .object({
          prompt: z.string().trim().min(1, "prompt is required"),
          cron: z.string().trim().min(1, "cron is required"),
          timezone: z
            .string()
            .trim()
            .min(1)
            .optional()
            .describe("IANA time zone for the cron cadence. For example: America/New_York."),
          name: z.string().optional(),
          provider: (scope === "agent" ? AgentProviderEnum.optional() : AgentProviderEnum).describe(
            "Provider, or provider/model (for example: codex or codex/gpt-5.4). Defaults to the caller's provider in an agent-scoped session.",
          ),
          cwd: z.string().optional(),
          isolation: z.enum(["local", "worktree"]).optional(),
          archiveOnFinish: z
            .boolean()
            .optional()
            .describe(
              "Archive each run's workspace and agent when the run ends. Defaults to true; pass false to keep them active.",
            ),
          maxRuns: z.number().int().positive().optional(),
          expiresIn: scheduleDurationInputSchema.optional(),
        })
        .superRefine(addScheduleCadenceIssue),
      outputSchema: ScheduleSummarySchema.shape,
    },
    async ({
      prompt,
      cron,
      timezone,
      name,
      provider,
      cwd,
      isolation,
      archiveOnFinish,
      maxRuns,
      expiresIn,
    }) => {
      if (!scheduleService) {
        throw new Error("Schedule service is not configured");
      }

      const expiresAt = buildScheduleExpiry(expiresIn);
      const baseTarget = resolveNewAgentScheduleTarget({
        provider,
        cwd,
        isolation,
        archiveOnFinish,
      });
      // Runs of an agent-created schedule never exceed the creating agent's tier.
      const modeCeiling = (await ambleCeilingLifted(modeActor))
        ? undefined
        : ceilingForNewSchedule(modeActor, agentManager);
      const target =
        modeCeiling !== undefined
          ? { ...baseTarget, config: { ...baseTarget.config, modeCeiling } }
          : baseTarget;
      await protect.assertHelperFreedom({
        provider: baseTarget.config.provider,
        cwd: baseTarget.config.cwd,
        modeId: "modeId" in baseTarget.config ? baseTarget.config.modeId : undefined,
        providerOptions:
          "providerOptions" in baseTarget.config
            ? (baseTarget.config.providerOptions as Record<string, unknown> | undefined)
            : undefined,
        resolveUnattended: true,
      });
      const schedule = await scheduleService.createOrReplace({
        ...(scope === "top-level" ? { routingEntryBlocked: !options.routingEntryOwner } : {}),
        deviceOwner: pairedDeviceOwner(resolveCallerAgent()?.owner)?.principalId,
        prompt: prompt.trim(),
        cadence: buildCronScheduleCadence({
          cron,
          ...(timezone !== undefined ? { timezone } : {}),
        }),
        target,
        ...(name?.trim() ? { name: name.trim() } : {}),
        ...(maxRuns === undefined ? {} : { maxRuns }),
        ...(expiresAt === undefined ? {} : { expiresAt }),
      });

      return {
        content: [],
        structuredContent: ensureValidJson(toScheduleSummary(schedule)),
      };
    },
  );

  if (options.changeRequestWatches) {
    const watches = options.changeRequestWatches;
    const inputSchema = {
      url: z
        .string()
        .trim()
        .min(1)
        .describe("URL of a pull request or merge request on a supported forge."),
    };
    registerTool(
      "subscribe_change_request",
      {
        title: "Watch change request",
        description:
          "Watch a pull request or merge request for check failures, passing checks, new comments, reviews, approvals, merge queue removals, and closure. Returns the current state and sends future updates after your current turn. While active, this watch keeps your status as waiting so subscribers are not notified until your watch ends; if you need to contact your parent or another agent before the watch finishes, call send_agent_prompt explicitly or call unsubscribe_change_request.",
        inputSchema,
        outputSchema: {
          url: z.string(),
          ...changeRequestStatusSchema.shape,
          subscribed: z.boolean(),
          stale: z
            .boolean()
            .describe("The last stored status is shown because a fresh read is pending or failed."),
        },
      },
      async ({ url }) => {
        if (!callerAgentId) {
          throw new PaseoToolInputError(
            "subscribe_change_request requires an agent-scoped session",
          );
        }
        resolveCallerAgent();
        return {
          content: [],
          structuredContent: ensureValidJson(await watches.subscribe(callerAgentId, url)),
        };
      },
    );
    registerTool(
      "unsubscribe_change_request",
      {
        title: "Stop watching change request",
        description: "Stop your watch and discard its unsent updates.",
        inputSchema,
        outputSchema: { url: z.string(), removed: z.boolean() },
      },
      async ({ url }) => {
        if (!callerAgentId) {
          throw new PaseoToolInputError(
            "unsubscribe_change_request requires an agent-scoped session",
          );
        }
        resolveCallerAgent();
        return {
          content: [],
          structuredContent: ensureValidJson(await watches.unsubscribe(callerAgentId, url)),
        };
      },
    );
  }

  registerTool(
    "create_heartbeat",
    {
      title: "Create heartbeat",
      description: "Create a recurring heartbeat that sends you a prompt on a cron cadence.",
      inputSchema: z
        .object({
          prompt: z.string().trim().min(1, "prompt is required"),
          cron: z.string().trim().min(1, "cron is required"),
          timezone: z
            .string()
            .trim()
            .min(1)
            .optional()
            .describe("IANA time zone for the cron cadence. For example: America/New_York."),
          name: z.string().optional(),
          maxRuns: z.number().int().positive().optional(),
          expiresIn: scheduleDurationInputSchema.optional(),
        })
        .superRefine(addScheduleCadenceIssue),
      outputSchema: ScheduleSummarySchema.shape,
    },
    async ({ prompt, cron, timezone, name, maxRuns, expiresIn }) => {
      if (!scheduleService) {
        throw new Error("Schedule service is not configured");
      }
      if (!callerAgentId) {
        throw new PaseoToolInputError("create_heartbeat requires an agent-scoped session");
      }
      resolveCallerAgent();

      const expiresAt = buildScheduleExpiry(expiresIn);
      const schedule = await scheduleService.createOrReplace({
        ...(scope === "top-level" ? { routingEntryBlocked: !options.routingEntryOwner } : {}),
        prompt: prompt.trim(),
        cadence: buildCronScheduleCadence({
          cron,
          ...(timezone !== undefined ? { timezone } : {}),
        }),
        target: { type: "agent", agentId: callerAgentId },
        ...(name?.trim() ? { name: name.trim() } : {}),
        ...(maxRuns === undefined ? {} : { maxRuns }),
        ...(expiresAt === undefined ? {} : { expiresAt }),
      });

      return {
        content: [],
        structuredContent: ensureValidJson(toScheduleSummary(schedule)),
      };
    },
  );

  registerTool(
    "schedule_message",
    {
      title: "Schedule a message",
      description:
        "Send yourself a message later: at a time, after a delay, or when this chat's usage window resets. The message runs as your next turn, once.",
      inputSchema: z
        .object({
          message: z
            .string()
            .trim()
            .min(1, "message is required")
            .max(
              SCHEDULE_MESSAGE_MAX_CHARS,
              `message must be at most ${SCHEDULE_MESSAGE_MAX_CHARS} characters`,
            ),
          at: z.iso
            .datetime({ offset: true })
            .optional()
            .describe("ISO 8601 time to send it, for example 2026-12-05T09:30:00Z."),
          delay: scheduleDurationInputSchema
            .optional()
            .describe("Wait this long first, for example 2h, 45m or 2h30m."),
          reset: z
            .boolean()
            .optional()
            .describe("Send when this chat's connection has usage again."),
          agentId: z
            .string()
            .optional()
            .describe("Your own agent id; naming another agent is refused."),
        })
        .superRefine((value, context) => {
          const chosen = [value.at !== undefined, value.delay !== undefined, value.reset === true];
          if (chosen.filter(Boolean).length !== 1) {
            context.addIssue({
              code: "custom",
              message: "Choose exactly one of at, delay or reset",
              path: ["at"],
            });
          }
        }),
      outputSchema: ScheduleSummarySchema.shape,
    },
    async ({ message, at, delay, reset, agentId }) => {
      const { caller, agentId: callerId } = requireCallerAgent("schedule_message");
      assertSelfAgentId("schedule_message", agentId);
      if (!scheduleService) throw new Error("Schedule service is not configured");
      const pending = (await callerSelfSchedules()).filter(
        (schedule) => schedule.status === "active",
      );
      if (pending.length >= SCHEDULE_MESSAGE_MAX_PENDING) {
        throw new PaseoToolInputError(
          `You already have ${pending.length} pending schedules; wait for one to run or delete one with delete_heartbeat.`,
        );
      }

      const now = Date.now();
      let cadence: ScheduleCadence;
      if (reset === true) {
        // The host reconciles this anchor with the live window on every tick; a reading it
        // cannot resolve holds the schedule rather than firing at a guessed time.
        cadence = {
          type: "atReset",
          connectionId: caller.provider,
          anchorResetsAt: new Date(now).toISOString(),
        };
      } else if (delay !== undefined) {
        cadence = {
          type: "at",
          at: new Date(now + parseDurationString(delay)).toISOString(),
        };
      } else if (at !== undefined) {
        cadence = { type: "at", at: new Date(Date.parse(at)).toISOString() };
      } else {
        throw new PaseoToolInputError("Choose exactly one of at, delay or reset");
      }

      const schedule = await scheduleService.create({
        ...(scope === "top-level" ? { routingEntryBlocked: !options.routingEntryOwner } : {}),
        prompt: message,
        cadence,
        target: { type: "agent", agentId: callerId },
        name: SCHEDULED_MESSAGE_NAME,
        maxRuns: 1,
      });
      return {
        content: [],
        structuredContent: ensureValidJson(toScheduleSummary(schedule)),
      };
    },
  );

  registerTool(
    "delete_heartbeat",
    {
      title: "Delete heartbeat",
      description: "Delete one of your heartbeats.",
      inputSchema: { id: z.string().min(1) },
      outputSchema: { success: z.boolean() },
    },
    async ({ id }) => {
      if (!scheduleService) {
        throw new Error("Schedule service is not configured");
      }
      await requireCallerHeartbeat(id);
      await scheduleService.delete(id);
      return {
        content: [],
        structuredContent: ensureValidJson({ success: true }),
      };
    },
  );

  registerTool(
    "list_schedules",
    {
      title: "List schedules",
      description: "List all schedules managed by the daemon.",
      inputSchema: {},
      outputSchema: {
        schedules: z.array(ScheduleSummarySchema),
      },
    },
    async () => {
      if (!scheduleService) {
        throw new Error("Schedule service is not configured");
      }

      const coordinatorCaller = await isCoordinatorCaller();
      const schedules = [];
      for (const schedule of await scheduleService.list()) {
        if (
          (schedule.target.type === "new-agent" && !coordinatorCaller) ||
          (await isManageableBotsAgentSchedule(schedule))
        ) {
          schedules.push(toScheduleSummary(schedule));
        }
      }
      return {
        content: [],
        structuredContent: ensureValidJson({ schedules }),
      };
    },
  );

  registerTool(
    "list_scheduled_messages",
    {
      title: "List scheduled messages",
      description:
        "List the schedules that will wake you: messages, heartbeats and usage-reset waits aimed at this chat.",
      inputSchema: z.object({
        agentId: z
          .string()
          .optional()
          .describe("Your own agent id; naming another agent is refused."),
      }),
      outputSchema: { messages: z.array(ScheduleSummarySchema) },
    },
    async ({ agentId }) => {
      requireCallerAgent("list_scheduled_messages");
      assertSelfAgentId("list_scheduled_messages", agentId);
      const messages = (await callerSelfSchedules())
        .filter((schedule) => schedule.status === "active")
        .sort(
          (left, right) =>
            (left.nextRunAt ?? "").localeCompare(right.nextRunAt ?? "") ||
            left.id.localeCompare(right.id),
        )
        .map(toScheduleSummary);
      return {
        content: [],
        structuredContent: ensureValidJson({ messages }),
      };
    },
  );

  registerTool(
    "get_usage_status",
    {
      title: "Get usage status",
      description:
        "Read the usage windows and next reset for this chat's current connection and model. Read-only: it never contacts the provider.",
      inputSchema: z.object({
        agentId: z
          .string()
          .optional()
          .describe("Your own agent id; naming another agent is refused."),
      }),
      outputSchema: {
        connectionId: z.string(),
        model: z.string().nullable(),
        windows: z.array(
          z.object({
            id: z.string(),
            label: z.string(),
            shortLabel: z.string().optional(),
            usedPct: z.number().nullable().optional(),
            remainingPct: z.number().nullable().optional(),
            resetsAt: z.string().nullable().optional(),
            durationSeconds: z.number().optional(),
            runsOutAt: z.string().nullable().optional(),
            tone: z.enum(["default", "ok", "warning", "danger"]).optional(),
          }),
        ),
        resetsAt: z.string().nullable(),
      },
    },
    async ({ agentId }) => {
      const { caller, agentId: callerId } = requireCallerAgent("get_usage_status");
      assertSelfAgentId("get_usage_status", agentId);
      if (!options.usageStatus) {
        throw new PaseoToolInputError("Usage status is unavailable on this host.");
      }
      const reported = await options.usageStatus(callerId);
      const now = Date.now();
      const resets = reported
        .map((window) => Date.parse(window.resetsAt ?? ""))
        .filter((at) => Number.isFinite(at) && at > now);
      return {
        content: [],
        structuredContent: ensureValidJson({
          connectionId: caller.provider,
          model: caller.config?.model ?? null,
          windows: reported,
          resetsAt: resets.length > 0 ? new Date(Math.min(...resets)).toISOString() : null,
        }),
      };
    },
  );

  registerTool(
    "inspect_schedule",
    {
      title: "Inspect schedule",
      description: "Inspect a schedule and its run history.",
      inputSchema: {
        id: z.string(),
      },
      outputSchema: StoredScheduleSchema.shape,
    },
    async ({ id }) => {
      if (!scheduleService) {
        throw new Error("Schedule service is not configured");
      }

      const schedule = await requireManagedSchedule(id);
      return {
        content: [],
        structuredContent: ensureValidJson(schedule),
      };
    },
  );

  registerTool(
    "pause_schedule",
    {
      title: "Pause schedule",
      description: "Pause an active schedule.",
      inputSchema: {
        id: z.string(),
      },
      outputSchema: {
        success: z.boolean(),
      },
    },
    async ({ id }) => {
      if (!scheduleService) {
        throw new Error("Schedule service is not configured");
      }

      await requireManagedSchedule(id);
      await runScheduleAction(() => scheduleService.pause(id));
      return {
        content: [],
        structuredContent: ensureValidJson({ success: true }),
      };
    },
  );

  registerTool(
    "resume_schedule",
    {
      title: "Resume schedule",
      description: "Resume a paused schedule.",
      inputSchema: {
        id: z.string(),
      },
      outputSchema: {
        success: z.boolean(),
      },
    },
    async ({ id }) => {
      if (!scheduleService) {
        throw new Error("Schedule service is not configured");
      }

      await protect.assertMayRunSchedule((await requireManagedSchedule(id)).target);
      await runScheduleAction(() => scheduleService.resume(id));
      return {
        content: [],
        structuredContent: ensureValidJson({ success: true }),
      };
    },
  );

  registerTool(
    "delete_schedule",
    {
      title: "Delete schedule",
      description: "Delete a schedule permanently.",
      inputSchema: {
        id: z.string(),
      },
      outputSchema: {
        success: z.boolean(),
      },
    },
    async ({ id }) => {
      if (!scheduleService) {
        throw new Error("Schedule service is not configured");
      }

      await requireManagedSchedule(id);
      await scheduleService.delete(id);
      return {
        content: [],
        structuredContent: ensureValidJson({ success: true }),
      };
    },
  );

  registerTool(
    "update_schedule",
    {
      title: "Update schedule",
      description:
        "Update an existing schedule. Only provided fields are changed; omitted fields remain unchanged.",
      inputSchema: z
        .object({
          id: z.string(),
          cron: z.string().optional().describe("New cron expression."),
          timezone: z
            .string()
            .trim()
            .min(1)
            .optional()
            .describe(
              "IANA time zone for cron cadence; requires cron. For example: America/New_York.",
            ),
          name: z.string().nullable().optional().describe("New name (null to clear)."),
          prompt: z.string().trim().min(1).optional().describe("New prompt text."),
          maxRuns: z
            .number()
            .int()
            .positive()
            .nullable()
            .optional()
            .describe("New max runs limit (null to clear)."),
          provider: z
            .string()
            .trim()
            .min(1)
            .optional()
            .describe("New provider for new-agent target."),
          model: z
            .string()
            .trim()
            .min(1)
            .nullable()
            .optional()
            .describe("New model for new-agent target (null to clear)."),
          mode: z
            .string()
            .trim()
            .min(1)
            .nullable()
            .optional()
            .describe("New mode for new-agent target (null to clear)."),
          cwd: z.string().trim().min(1).optional().describe("New cwd for new-agent target."),
          archiveOnFinish: z
            .boolean()
            .optional()
            .describe("Archive the workspace and agent of later runs when each run ends."),
          expiresIn: scheduleDurationInputSchema
            .optional()
            .describe("New relative expiry duration (for example: 1h, 2d)."),
          clearExpires: z.boolean().optional().describe("Clear any schedule expiry."),
        })
        .passthrough()
        .superRefine(addScheduleCadenceIssue),
      outputSchema: StoredScheduleSchema.shape,
    },
    async (input) => {
      if (!scheduleService) {
        throw new Error("Schedule service is not configured");
      }

      const existing = await requireManagedSchedule(input.id);
      const updateInput = buildScheduleUpdateInput(
        input,
        () => resolveCallerAgent()?.cwd ?? process.cwd(),
      );
      if (existing.target.type !== "new-agent" && updateInput.newAgentConfig) {
        throw new PaseoToolInputError(
          "provider, model, mode and cwd are not valid for a Bot schedule; use update_agent for the agent.",
        );
      }
      await protect.assertMayRunSchedule(
        existing.target.type === "new-agent" && updateInput.newAgentConfig
          ? applyNewAgentConfig(existing.target, updateInput.newAgentConfig)
          : existing.target,
      );
      const schedule = await scheduleService.update(
        {
          ...updateInput,
          deviceOwner: pairedDeviceOwner(resolveCallerAgent()?.owner)?.principalId,
        },
        scope === "top-level" && !options.routingEntryOwner,
      );

      return {
        content: [],
        structuredContent: ensureValidJson(schedule),
      };
    },
  );

  registerTool(
    "schedule_logs",
    {
      title: "Schedule logs",
      description: "Get the run history (logs) for a schedule.",
      inputSchema: {
        id: z.string(),
      },
      outputSchema: {
        runs: z.array(ScheduleRunSchema),
      },
    },
    async ({ id }) => {
      if (!scheduleService) {
        throw new Error("Schedule service is not configured");
      }

      await requireManagedSchedule(id);
      const runs = await scheduleService.logs(id);
      return {
        content: [],
        structuredContent: ensureValidJson({ runs }),
      };
    },
  );

  registerTool(
    "run_schedule_once",
    {
      title: "Run schedule once",
      description: "Run a schedule immediately without changing its cron cadence.",
      inputSchema: { id: z.string().min(1) },
      outputSchema: StoredScheduleSchema.shape,
    },
    async ({ id }) => {
      if (!scheduleService) {
        throw new Error("Schedule service is not configured");
      }
      await protect.assertMayRunSchedule((await requireManagedSchedule(id)).target);
      const schedule = await runScheduleAction(() =>
        scheduleService.runOnce(id, undefined, "agent"),
      );
      return {
        content: [],
        structuredContent: ensureValidJson(schedule),
      };
    },
  );

  registerTool(
    "list_providers",
    {
      title: "List providers",
      description:
        "List configured agent providers (saved keys, native accounts and model services), availability, and their modes. Each provider id is also a valid switch_agent_account target; list_agent_switch_targets shows which are eligible for a given agent.",
      inputSchema: {},
      outputSchema: {
        providers: z.array(ProviderSummarySchema),
      },
    },
    async () => {
      const providers = (await providerSnapshotManager.listProviders({ wait: true })).map(
        toProviderSummary,
      );
      const routed = options.ambleRoutingProvider?.(callerAgentId);
      if (routed && !providers.some((provider) => provider.id === routed.provider))
        providers.push(toProviderSummary(routed));
      return {
        content: [],
        structuredContent: ensureValidJson({ providers }),
      };
    },
  );

  registerTool(
    "list_models",
    {
      title: "List models",
      description:
        "List models for an agent provider. A model id here can be passed to update_agent settings.model on that provider, or to switch_agent_account together with that provider to move an agent to it.",
      inputSchema: {
        provider: AgentProviderEnum,
      },
      outputSchema: {
        provider: z.string(),
        models: z.array(AgentModelSchema),
      },
    },
    async ({ provider }) => {
      const routed = options.ambleRoutingProvider?.(callerAgentId);
      const models =
        routed && routed.provider === provider
          ? (routed.models ?? [])
          : await providerSnapshotManager.listModels({
              provider,
              cwd: resolveCallerAgent()?.cwd,
              wait: true,
            });
      return {
        content: [],
        structuredContent: ensureValidJson({
          provider,
          models: modelSelectionEnabled(daemonConfigStore?.get().orchestration)
            ? deriveModelSelectionHints(models)
            : models,
        }),
      };
    },
  );

  registerTool(
    "list_profiles",
    {
      title: "List agent profiles",
      description:
        "List agent profiles: named provider/model/mode bundles a human configured for specific " +
        "kinds of work. Read each profile's `notes` to pick the one that fits the task you're " +
        "delegating, then map it into create_agent (there is no `profile` parameter): " +
        "`provider` and `model` combined as `provider/model` go to `provider`, `modeId` to " +
        "`settings.modeId`, `thinkingOptionId` to `settings.thinkingOptionId`, `systemPrompt` " +
        "to `settings.systemPrompt`, and `options` to `settings.features`. " +
        "Returns an empty list if none are configured. When host usage reporting is enabled, " +
        "usage is keyed by report ID and matching profiles reference it in usageReportIds. " +
        "Factor usage, exhaustion, reset times and staleness into profile choice alongside notes.",
      inputSchema: {},
      outputSchema: {
        usage: z.record(z.string(), CompactUsageReportSchema).optional(),
        profiles: z.array(
          AgentProfileSchema.extend({ usageReportIds: z.array(z.string()).optional() }),
        ),
      },
    },
    async () => {
      const profiles = daemonConfigStore?.get().agentProfiles ?? [];
      let output: {
        usage?: Record<string, z.infer<typeof CompactUsageReportSchema>>;
        profiles: typeof profiles;
      } = { profiles };
      if (options.resolveTargetUsageReports && profiles.length) {
        try {
          const reports = await options.resolveTargetUsageReports(
            profiles.map(({ provider, model }) => ({ provider, model })),
          );
          const usage: Record<string, z.infer<typeof CompactUsageReportSchema>> = {};
          const matched = profiles.map((profile, index) => {
            const entries = reports[index] ?? [];
            for (const entry of entries) usage[entry.id] = projectCompactUsageReport(entry);
            return entries.length
              ? Object.assign({}, profile, { usageReportIds: entries.map((entry) => entry.id) })
              : profile;
          });
          if (Object.keys(usage).length) output = { usage, profiles: matched };
        } catch (error) {
          childLogger.warn({ err: error }, "Failed to resolve profile usage");
        }
      }
      return {
        content: [],
        structuredContent: ensureValidJson(JSON.parse(JSON.stringify(output))),
      };
    },
  );

  registerTool(
    "get_orchestration",
    {
      title: "Get model orchestration",
      description:
        "Get the human-configured multi-model orchestration: which models act as sub-agents. " +
        "You are the orchestrator; `orchestrator` is always null. Copy a selected entry's `createAgentProvider` exactly " +
        "into create_agent's `provider` argument. It preserves the full model ID, including slashes " +
        "(there are no separate `model` or `orchestrator` parameters). These preferences " +
        "apply to agents on this host and do not switch the current agent's model. Returns " +
        "an empty selection when orchestration is disabled or not configured. With no enabled helper models, " +
        "agent-scoped create_agent/create_agents can omit provider to inherit the caller's actual current provider/model; " +
        "the host refuses inheritance if the current model is unknown. " +
        "maxConcurrentWorkers is the effective limit: null means unlimited and overrides legacy maxWorkers.",
      inputSchema: {},
      outputSchema: {
        enabled: z.boolean(),
        maxWorkers: z.number().int().min(1).max(10).optional(),
        maxConcurrentWorkers: z.number().int().min(1).nullable(),
        orchestrator: OrchestrationModelRefSchema.extend({
          createAgentProvider: z.string(),
        }).nullable(),
        subAgents: z.array(OrchestrationModelRefSchema.extend({ createAgentProvider: z.string() })),
        modelSelection: z.object({ guidance: z.string() }).optional(),
      },
    },
    async () => {
      const config = daemonConfigStore?.get();
      const selection = resolveOrchestrationSelection(config);
      const maxWorkers = config?.orchestration?.maxWorkers as number | undefined;
      const withCreateAgentProvider = (ref: z.infer<typeof OrchestrationModelRefSchema>) => ({
        ...ref,
        createAgentProvider: `${ref.provider}/${ref.model}`,
      });
      return {
        content: [],
        structuredContent: ensureValidJson({
          ...selection,
          ...(maxWorkers !== undefined ? { maxWorkers } : {}),
          maxConcurrentWorkers: configuredWorkerLimit(config?.orchestration),
          ...(modelSelectionEnabled(config?.orchestration)
            ? { modelSelection: { guidance: MULTITASK_MODEL_SELECTION_GUIDANCE } }
            : {}),
          orchestrator: null,
          subAgents: selection.subAgents.map(withCreateAgentProvider),
        }),
      };
    },
  );

  registerTool(
    "inspect_provider",
    {
      title: "Inspect provider",
      description:
        "Inspect compact provider capabilities for orchestration, including modes and draft feature settings. Use list_models for the full model list.",
      inputSchema: inspectProviderInputSchema,
      outputSchema: {
        provider: AgentProviderEnum,
        label: z.string().nullable().optional(),
        description: z.string().nullable().optional(),
        enabled: z.boolean(),
        status: z.string(),
        modes: z.array(ProviderModeSchema).nullish(),
        selectedModel: z.string().nullable(),
        features: z.array(AgentFeatureSchema),
      },
    },
    async ({ provider, cwd, settings }) => {
      const resolvedProviderModel = resolveScheduleProviderAndModel({
        provider,
        defaultProvider: provider,
      });
      const providerId = resolvedProviderModel.provider;
      const resolvedCwd = resolveScopedCwd(cwd, { required: true });
      const entry = await providerSnapshotManager.getProvider({
        cwd: resolvedCwd,
        provider: providerId,
        wait: true,
      });
      const summary = toProviderSummary(entry);
      if (!entry.enabled) {
        throw new PaseoToolInputError(`Provider '${providerId}' is disabled`);
      }
      if (entry.status !== "ready") {
        throw new PaseoToolInputError(entry.error ?? `Provider '${providerId}' is unavailable`);
      }
      const selectedModel = settings?.model ?? resolvedProviderModel.model;
      const { controls, options: effectiveOptions } = await agentManager.listDraftControls({
        provider: providerId,
        cwd: resolvedCwd,
        ...(settings?.modeId ? { modeId: settings.modeId } : {}),
        ...(selectedModel ? { model: selectedModel } : {}),
        ...(settings?.thinkingOptionId ? { thinkingOptionId: settings.thinkingOptionId } : {}),
        ...(settings?.features ? { providerOptions: settings.features } : {}),
      });
      return {
        content: [],
        structuredContent: ensureValidJson({
          provider: providerId,
          label: summary.label,
          description: summary.description,
          enabled: summary.enabled,
          status: summary.status,
          modes: summary.modes,
          selectedModel: selectedModel ?? null,
          features: featuresFromControls({ controls, options: effectiveOptions }),
        }),
      };
    },
  );

  registerTool(
    "get_agent_activity",
    {
      title: "Get agent activity",
      description: "Return recent agent timeline entries as a curated summary.",
      inputSchema: {
        agentId: AGENT_ID_INPUT_SCHEMA,
        limit: z
          .number()
          .optional()
          .describe("Optional limit for number of activities to include (most recent first)."),
      },
      outputSchema: {
        agentId: z.string(),
        updateCount: z.number(),
        currentModeId: z.string().nullable(),
        content: z.string(),
      },
    },
    async ({ agentId: requestedAgentId, limit }) => {
      const agentId = await resolveToolAgentId(requestedAgentId);
      if (!(await coordinatorMayRead(agentId))) throw new AgentNotFoundError(agentId);
      const source = await loadAgentHistory(agentId, {
        agentManager,
        agentStorage,
        logger: childLogger,
      }).catch((error) => {
        if (error instanceof AgentNotFoundError) {
          throw new PaseoToolInputError(error.message);
        }
        throw error;
      });
      const timeline = await agentManager.getTimeline(agentId);
      const currentModeId =
        source.kind === "live"
          ? (agentManager.getAgent(agentId) ?? source.agent).currentModeId
          : (source.record.lastModeId ?? null);

      return {
        content: [],
        structuredContent: ensureValidJson({
          agentId,
          ...summarizeAgentActivity(timeline, limit),
          currentModeId: currentModeId ?? null,
        }),
      };
    },
  );

  registerTool(
    "set_agent_mode",
    {
      title: "Set agent session mode",
      description:
        "Switch the agent's session mode (plan, bypassPermissions, read-only, auto, etc.).",
      inputSchema: {
        agentId: AGENT_ID_INPUT_SCHEMA,
        modeId: z.string(),
      },
      outputSchema: {
        success: z.boolean(),
        newMode: z.string(),
      },
    },
    async ({ agentId: requestedAgentId, modeId }) => {
      const agentId = await resolveToolAgentId(requestedAgentId);
      // Checked here as well as in AgentManager.setAgentMode so a refusal never loads the target.
      await protect.assertMayManage(agentId, "change the mode of");
      await protect.assertHelperFreedom({ agentId, modeId });
      assertActorMayChangeMode(modeActor, agentManager, agentId, modeId);
      await loadAgentForSettings(agentId);
      const result = await setAgentModeCommand(
        { agentManager },
        { agentId, modeId, actor: modeActor },
      );
      return {
        content: [],
        structuredContent: ensureValidJson({ success: true, newMode: result.modeId }),
      };
    },
  );

  registerTool(
    "list_pending_permissions",
    {
      title: "List pending permissions",
      description:
        "Return all pending permission requests across all agents with the normalized payloads.",
      inputSchema: {},
      outputSchema: {
        permissions: z.array(
          z.object({
            agentId: z.string(),
            status: AgentStatusEnum,
            request: AgentPermissionRequestPayloadSchema,
          }),
        ),
      },
    },
    async () => {
      const visible: ReturnType<typeof agentManager.listAgents> = [];
      for (const agent of agentManager.listAgents()) {
        if (await protect.canSeeRequestsOf(agent)) visible.push(agent);
      }
      const permissions = visible.flatMap((agent) => {
        const payload = toAgentPayload(agent);
        return payload.pendingPermissions.map((request) => ({
          agentId: agent.id,
          status: payload.status,
          request: sanitizePermissionRequest(request),
        }));
      });

      return {
        content: [],
        structuredContent: ensureValidJson({ permissions }),
      };
    },
  );

  registerTool(
    "respond_to_permission",
    {
      title: "Respond to permission",
      description:
        "Approve or deny a pending permission request with an AgentManager-compatible response payload.",
      inputSchema: {
        agentId: AGENT_ID_INPUT_SCHEMA,
        requestId: z.string(),
        response: AgentPermissionResponseSchema,
      },
      outputSchema: {
        success: z.boolean(),
      },
    },
    async ({ agentId: requestedAgentId, requestId, response }) => {
      const agentId = await resolveToolAgentId(requestedAgentId);
      // Cards Amble puts in a chat are not the provider's, and have their own rules.
      const hostPrompt = agentManager.hasSitePrompt?.(agentId, requestId) === true;
      if (!hostPrompt) await protect.assertMayRespond(agentId, requestId, response);
      if (callerAgentId && response.behavior !== "deny")
        await agentManager.assertMaySpeakInto?.([resolveCallerAgent()?.owner], agentId);
      if (hostPrompt) {
        if (!options.hostPrompts) throw new PaseoToolInputError(OWNER_ONLY_ANSWER);
        await options.hostPrompts.answer({ callerAgentId, agentId, requestId, response });
      } else {
        await respondToAgentPermission({
          agentManager,
          agentId,
          requestId,
          response,
          logger: childLogger,
        });
      }
      return {
        content: [],
        structuredContent: ensureValidJson({ success: true }),
      };
    },
  );

  const botsAgentSchemas = Boolean(callerAgentId) || scope === "agent";
  registerAppBuildToolsInScope(
    { agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    {
      registerTool,
      resolveCaller: resolveCallerAgent,
      updateLabels: (agentId, update) => agentManager.updateLabels(agentId, update),
    },
  );
  registerNativeBuildStatusTool(
    { callerAgentId, agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    options.nativeBuildStatus,
    registerTool,
  );
  registerAgentExtensionToolsInScope(
    { callerAgentId, agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    options.agentExtensions,
    registerTool,
  );
  registerCodeIntelligenceToolsInScope(
    { callerAgentId, agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    options.codeIntelligence,
    registerTool,
  );
  registerSemanticSearchToolsInScope(
    { callerAgentId, agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    options.semanticSearch,
    registerTool,
  );
  registerAgentEngineeringToolsInScope(
    { callerAgentId, agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    options.agentEngineering,
    registerTool,
  );
  registerBotsPageToolsInScope(
    { callerAgentId, agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    options.botPages,
    registerTool,
  );
  registerBotsKnowledgeToolsInScope(
    { callerAgentId, agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    options.botKnowledge,
    registerTool,
  );
  registerStandingIntentTools(
    { callerAgentId, agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    options.standingIntents,
    registerTool,
  );
  registerBotsResearchToolsInScope(
    { callerAgentId, agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    options.botResearch,
    registerTool,
  );
  registerBotsConnectionToolsInScope(
    { callerAgentId, agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    options.botConnections,
    registerTool,
  );
  registerBotsResponsibilityToolsInScope(
    { callerAgentId, agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    options.botResponsibilities,
    registerTool,
  );
  registerBotsLearningToolsInScope(
    { callerAgentId, agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    options.botLearning,
    registerTool,
  );
  registerBotsComputerToolsInScope(
    { callerAgentId, agentSchemas: botsAgentSchemas, voiceOnly: options.voiceOnly },
    options.botComputer,
    registerTool,
  );

  // Peer coordination tools (plan Â§1.5). Request-only: they mutate the local
  // PeerRuntime and never relay to another host (no cross-host transport exists
  // yet). Default OFF and connection-gated; the write-path block lives in the
  // session agent-creation path, not here.
  const resolvePeerRuntime = (): PeerRuntime => {
    const runtime = options.getPeerRuntime?.();
    if (
      !isPeerCoordinationEnabled({
        configEnabled: daemonConfigStore?.get().features?.peerCoordination === true,
      })
    ) {
      runtime?.audit.record({
        event: "denied",
        peerServerId: "unknown",
        reason: "feature-disabled",
      });
      throw new Error("Peer coordination denied: feature-disabled");
    }
    if (!runtime) {
      throw new Error("Peer coordination runtime is unavailable on this host");
    }
    return runtime;
  };

  registerTool(
    "peer_audit_list",
    {
      title: "List peer audit events",
      description:
        "Read the local append-only peer audit trail, optionally filtered by peer and capped. " +
        "Includes denials; there is no silent path.",
      inputSchema: {
        peerServerId: z.string().optional(),
        limit: z.number().int().positive().optional(),
      },
      outputSchema: {
        events: z.array(
          z.object({
            ts: z.number(),
            event: z.string(),
            peerServerId: z.string(),
            repoKey: PeerRepoKeySchema.optional(),
            reason: z.string().optional(),
          }),
        ),
      },
    },
    async ({ peerServerId, limit }) => {
      const events = listAudit(resolvePeerRuntime(), {
        ...(peerServerId ? { peerServerId } : {}),
        ...(limit !== undefined ? { limit } : {}),
      });
      return { content: [], structuredContent: ensureValidJson({ events }) };
    },
  );

  registerTool(
    "peer_claim_acquire",
    {
      title: "Acquire a peer coordination claim",
      description:
        "Lease advisory repo/branch path prefixes for a peer that holds a connected " +
        "`coordinate.claim` record. Returns the stored claim, the conflicting live claim, or a " +
        "denial. Claims block new agents on the same worktree/branch.",
      inputSchema: {
        peerServerId: z.string(),
        repoKey: PeerRepoKeySchema,
        branch: z.string(),
        paths: z.array(z.string()).max(20),
        ttlMs: z.number(),
      },
      outputSchema: {
        status: z.string(),
        claim: PeerClaimSchema.optional(),
        conflict: PeerClaimConflictSchema.optional(),
        reason: z.string().optional(),
      },
    },
    async ({ peerServerId, repoKey, branch, paths, ttlMs }) => {
      const result = acquireClaim(resolvePeerRuntime(), {
        peerServerId,
        repoKey,
        branch,
        paths,
        ttlMs,
      });
      if (result.status === "denied") {
        throw new Error(`Peer claim denied: ${result.reason}`);
      }
      return { content: [], structuredContent: ensureValidJson(result) };
    },
  );

  registerTool(
    "peer_claim_renew",
    {
      title: "Renew a peer coordination claim",
      description:
        "Extend a live claim's lease. Returns null when the claim is gone or its peer's " +
        "connection was removed. Stale claims never block.",
      inputSchema: { claimId: z.string(), ttlMs: z.number() },
      outputSchema: { claim: PeerClaimSchema.nullable() },
    },
    async ({ claimId, ttlMs }) => {
      const claim = renewClaim(resolvePeerRuntime(), { claimId, ttlMs });
      return { content: [], structuredContent: ensureValidJson({ claim }) };
    },
  );

  registerTool(
    "peer_claim_release",
    {
      title: "Release a peer coordination claim",
      description: "Release a claim explicitly. Releasing is always safe and needs no consent.",
      inputSchema: { claimId: z.string() },
      outputSchema: { released: z.boolean() },
    },
    async ({ claimId }) => {
      const released = releaseClaim(resolvePeerRuntime(), { claimId });
      return { content: [], structuredContent: ensureValidJson({ released }) };
    },
  );

  registerTool(
    "peer_claim_list",
    {
      title: "List peer coordination claims",
      description:
        "List live claims from the local table, optionally filtered to one peer. A peer filter " +
        "requires that peer's connected `coordinate.claim` record.",
      inputSchema: { peerServerId: z.string().optional() },
      outputSchema: { claims: z.array(PeerClaimSchema) },
    },
    async ({ peerServerId }) => {
      const claims = listClaims(resolvePeerRuntime(), peerServerId ? { peerServerId } : {});
      return { content: [], structuredContent: ensureValidJson({ claims }) };
    },
  );

  if (
    options.computerUse &&
    options.computerUse.state().enabled &&
    options.computerUse.status().supported
  ) {
    for (const binding of createComputerUseToolBindings({
      service: options.computerUse,
      callerAgentId,
    })) {
      registerTool(binding.name, binding.config, binding.handler);
    }
  }

  if (options.chatArtifacts && callerAgentId) {
    const binding = createChatArtifactsToolBinding({
      service: options.chatArtifacts,
      callerAgentId,
    });
    registerTool(binding.name, binding.config, binding.handler);
  }

  if (options.messageReactions && callerAgentId) {
    const binding = createMessageReactionToolBinding({
      service: options.messageReactions,
      callerAgentId,
    });
    registerTool(binding.name, binding.config, binding.handler);
  }

  if (options.agentRemoteDesktop) {
    const hosts = options.hosts;
    for (const binding of createAgentRemoteDesktopToolBindings({
      ...options.agentRemoteDesktop,
      callerAgentId,
      ...(hosts && options.serverId
        ? {
            peers: {
              ownServerId: options.serverId,
              allowed: mayReachOtherComputers,
              use: (serverId, action, signal) => hosts().use(serverId, action, signal),
            },
          }
        : {}),
    })) {
      registerTool(binding.name, binding.config, binding.handler);
    }
  }

  registerPluginTools({
    agentManager,
    callerAgentId,
    scope,
    toolsEnabled: toolsConfig.enabled,
    allowedPermissions: options.allowedPermissions,
    tools,
    builtinNames,
    policy: options.paseoToolPolicy,
    logger: childLogger,
  });
  return toCatalog();
}

interface ArchiveWorktreeCommandContext {
  agentManager: AgentManager;
  agentStorage: AgentStorage;
  terminalManager: TerminalManager | null;
  logger: Logger;
}

function archiveWorktreeDependencies(
  options: AmbleToolHostDependencies,
  context: ArchiveWorktreeCommandContext,
): ArchiveCommandDependencies {
  if (!options.github) {
    throw new Error("GitHub service is required to archive worktrees");
  }
  if (!options.workspaceGitService) {
    throw new Error("WorkspaceGitService is required to archive worktrees");
  }
  if (!options.archiveWorkspaceRecord) {
    throw new Error("Workspace registry archiver is required to archive worktrees");
  }
  if (!options.findWorkspaceIdForCwd) {
    throw new Error("Workspace resolver is required to archive worktrees");
  }
  if (!options.listActiveWorkspaces) {
    throw new Error("Active workspace lister is required to archive worktrees");
  }
  if (!options.emitWorkspaceUpdatesForWorkspaceIds) {
    throw new Error("Workspace update emitter is required to archive worktrees");
  }
  if (!options.markWorkspaceArchiving) {
    throw new Error("Workspace archiving marker is required to archive worktrees");
  }
  if (!options.clearWorkspaceArchiving) {
    throw new Error("Workspace archiving clearer is required to archive worktrees");
  }
  if (!options.assertWorkspaceAutomationAllowed) {
    throw new Error("Workspace automation gate is required to archive worktrees");
  }
  if (!options.isCheckoutUntrusted) {
    throw new Error("Checkout trust lookup is required to archive worktrees");
  }
  return {
    lifecycle: options.lifecycle ?? null,
    paseoHome: options.paseoHome,
    paseoWorktreesBaseRoot: options.worktreesRoot,
    worktreeManagers: options.worktreeManagers,
    workspaceArchiveOperations: options.workspaceArchiveOperations,
    assertWorkspaceAutomationAllowed: options.assertWorkspaceAutomationAllowed,
    isCheckoutUntrusted: options.isCheckoutUntrusted,
    github: options.github,
    workspaceGitService: options.workspaceGitService,
    projectConfigStore: options.projectConfigStore,
    agentManager: context.agentManager,
    agentStorage: context.agentStorage,
    findWorkspaceIdForCwd: options.findWorkspaceIdForCwd,
    ...(options.workspaceRegistry
      ? { getWorkspace: (workspaceId: string) => options.workspaceRegistry!.get(workspaceId) }
      : {}),
    listActiveWorkspaces: options.listActiveWorkspaces,
    hasSkippedWorkspaceRecords: async () =>
      (await options.workspaceRegistry?.hasSkippedRecords?.()) ?? false,
    archiveWorkspaceRecord: options.archiveWorkspaceRecord,
    emitWorkspaceUpdatesForWorkspaceIds: options.emitWorkspaceUpdatesForWorkspaceIds,
    markWorkspaceArchiving: options.markWorkspaceArchiving,
    clearWorkspaceArchiving: options.clearWorkspaceArchiving,
    killTerminalsForWorkspace: (workspaceId: string) =>
      killTerminalsForWorkspace(
        {
          terminalManager: context.terminalManager,
          sessionLogger: context.logger,
        },
        workspaceId,
      ),
    sessionLogger: context.logger,
  };
}

async function projectLiveAgentSnapshot(
  deps: { agentManager: AgentManager; agentStorage: AgentStorage; logger: Logger },
  agent: ManagedAgent,
) {
  const snapshot = await serializeSnapshotWithMetadata(deps.agentStorage, agent, deps.logger);
  const backgroundWork = deps.agentManager.getAgentBackgroundWorkSummary(agent.id);
  return {
    ...snapshot,
    ...(backgroundWork ? { backgroundWork } : {}),
    waitingOn: deps.agentManager.getAgentWaitingOn(agent.id),
    localWaitingOn:
      typeof deps.agentManager.getAgentLocalWaitingOn === "function"
        ? deps.agentManager.getAgentLocalWaitingOn(agent.id)
        : deps.agentManager.getAgentWaitingOn(agent.id),
  };
}

function projectStoredAgentSnapshot(
  deps: { agentManager: AgentManager; providerSnapshotManager: ProviderSnapshotManager },
  record: StoredAgentRecord,
) {
  return buildStoredAgentPayload(
    record,
    new Set(deps.providerSnapshotManager.listRegisteredProviderIds()),
    (provider, own) => deps.agentManager.effectiveOptionsFor(provider, own),
    deps.agentManager.getAgentBackgroundWorkSummary(record.id),
    deps.agentManager.getAgentWaitingOn(record.id),
    typeof deps.agentManager.getAgentLocalWaitingOn === "function"
      ? deps.agentManager.getAgentLocalWaitingOn(record.id)
      : deps.agentManager.getAgentWaitingOn(record.id),
  );
}
