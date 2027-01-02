// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { withBothLabelNamesDeep } from "@getpaseo/protocol/amble-labels";
import { toAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import { NATIVE_REVIEW_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import {
  dispatchLanguageServiceMessage,
  type LanguageServices,
} from "../features/app-development/language-services/index.js";
import { handleSidebarAndHistoryRequest } from "./session/sidebar-and-history.js";
import { HostMemorySession } from "../features/agent-tools/host-memory/index.js";
import {
  parseSideQuestion,
  savedDefaultForTyped,
} from "../features/queueing/side-questions/index.js";
import { isSuggestedRepliesRequest } from "../features/queueing/suggested-replies/index.js";
import { parseDraftGuessesRequest } from "../features/queueing/draft-guesses/index.js";
import { isPromptSuggestionsRequest } from "../features/queueing/prompt-suggestions/index.js";
import { ChatShellSession } from "../features/agent-session/chat-shell/index.js";
import type { QueuedMessageDetailsStore } from "../features/queueing/host-queue/details.js";
import {
  prepareKeepingMessage,
  type PreLoadSaves,
} from "../features/queueing/pre-load-save/index.js";
import type { QueuedTurnOptions } from "../features/queueing/host-queue/turn-options.js";
import { readQueuedImage } from "../features/queueing/host-queue/image.js";
import {
  allowsFileTransfer as fileTransferAllowed,
  resolveFileTransferDenial,
  uploadTransferPolicy as resolveUploadTransferPolicy,
  type FileTransferDenial,
} from "../features/file-previews/file-transfer/index.js";
import { withoutDesktopControl } from "@getpaseo/protocol/desktop-control-compat";
import { withoutPermissionsManage } from "@getpaseo/protocol/permissions-manage-compat";
import { parseAmbleRoutingStrategy } from "@getpaseo/protocol/amble-routing";
import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import {
  AmbleRoutingCreationError,
  createAmbleRoutingSession,
  isRoutingProvider,
  type AmbleRoutingSession,
} from "../features/routing/amble-routing/index.js";
import { DiffSession } from "./diff/index.js";
import {
  ResponsibilityConfigurationObserver,
  createEventResponsibilitySessionHandler,
  createResponsibilityPersistence,
  isEventResponsibilityRequest,
  type ResponsibilityScope,
} from "../features/events-and-schedules/event-responsibilities/index.js";
import {
  createGitSettingsLifecycle,
  createGitToolsSessionHandler,
  createProjectGitPolicyStore,
  createRemoteProtectionStore,
  createRemoteTagProtectionStore,
  createSubmoduleLifecycle,
  createWorktreeLifecycle,
  freezeGitToolsQualification,
  runGitRepositoryMutation,
  type GitToolsPorts,
} from "../features/workspaces/git-tools/index.js";
import {
  OWNER_CONNECTION_ACTOR,
  agentFollowupModeRefusal,
} from "../features/agent-session/agent-mode-guard/index.js";
import type { ManagedVoiceRuntime } from "../features/voice/managed-voice/index.js";
import {
  dispatchHostManagerMessage,
  prepareInitialManagerCreate,
  prepareSessionManagerTurn,
} from "../features/manager-suite/manager-host/index.js";
import { createEventWorkflowPorts } from "../features/events-and-schedules/event-workflows/index.js";
import { HostSettingsSession } from "./session/host-settings-session.js";
import { handlePreapprovedChatRequest } from "../features/safety/preapproved-chats/index.js";
import { SharedQueueSession, sharedQueuePromptTarget } from "./session/shared-queue-session.js";
import { ScreenAskSession } from "../features/screen-ask/index.js";
import { createConfiguredSourceWorker } from "../features/models/remote-models/index.js";
import { PeerSession } from "./session/peer-session.js";
import { BackgroundProcessSession } from "./session/background-process-session.js";
import { ConnectedCliSession } from "./session/connected-cli-session.js";
import { createMcpAppsSessionHandler } from "../features/mcp/mcp-apps/index.js";
import {
  canManageServiceConnections,
  createServiceConnectionsService,
  dispatchServiceConnectionMessage,
  type OAuthClients as ServiceConnectionOAuthClients,
  type ServiceConnectionsService,
} from "../features/connections/service-connections/index.js";
import { createPeerRuntime, type PeerRuntime } from "./peer/runtime.js";
import { promptNotificationSource } from "../features/navigation/notifications/index.js";
import type { SharedPendingQueue } from "../features/queueing/shared-queue/index.js";
import { type WorkspaceRuntimeStore } from "./workspace-runtime-store/index.js";
import {
  defaultAgentReplyBehavior,
  honoredAgentReplyBehavior,
  type AgentMessageBehavior,
  projectAgentMessageReceipt,
  type AgentMessageDelivery,
  type AgentMessageReceipt,
} from "./agent/agent-messages/index.js";
import pLimit from "p-limit";
import { findCheckoutMatchingWorkspace } from "./session/workspace-checkout/index.js";
import {
  AgentDirectory,
  agentQueryMatchClass,
  createFetchAgentsPager,
  matchesAgentSnapshotFilters,
  type BackgroundVisibility,
} from "./agent/directory.js";
import { ConnectedHostSession } from "./connected-hosts/index.js";
import {
  closeWorkspaceServiceTunnels,
  TunnelSession,
  type TunnelManager,
} from "./tunnels/index.js";
import type { ConnectedHosts } from "./connected-hosts/index.js";
import type { PaseoMcpServer } from "./mcp-server/index.js";
import { McpServerSession } from "./mcp-server/session.js";
import { createHash } from "node:crypto";
import {
  createWorkspaceBaseBranchService,
  type WorkspaceBaseBranchService,
} from "./session/workspace-base-branch/service.js";
import type { WorkspaceBaseBranchSetRequest } from "@getpaseo/protocol/messages";

import { searchTimeline } from "./agent/chat-search/index.js";
import type { BrowserToolsBroker } from "./browser-tools/broker.js";
import { BrowserAutomationHostCapabilitySchema } from "@getpaseo/protocol/browser-automation/capabilities";
import type {
  SessionEventSubscription,
  UsageReportEntry,
  ProviderUsage,
} from "@getpaseo/protocol/messages";
import { CreationService, type CreatedAgent } from "./creation/index.js";
import type {
  AgentActiveTurnBehavior,
  CreationSnapshot,
  AgentCreateRequest,
} from "@getpaseo/protocol/messages";
import { fingerprintRequest, type MessageReceipts } from "./message-receipts/index.js";
import { startProviderSwitchTurn } from "./agent/provider-switch-turn.js";
import {
  isDaemonBackgroundWorkItem,
  type AgentBackgroundWorkItem,
} from "./agent/background-work/index.js";
import equal from "fast-deep-equal";
import { WorkspaceSetupObservation } from "./workspace-setup-observation.js";
import { ensureDirectory } from "./ensure-directory.js";
import { SessionDelivery, type OwnedSubscription } from "./session/owned-subscriptions/index.js";
import { observeRequestPhase, type RequestTimings } from "./request-timings/index.js";
import {
  createConversationSearch,
  type ConversationContentMatch,
} from "../features/conversations/conversation-search/index.js";
import { projectAgentHistoryEntries } from "../features/agent-tools/agent-history/index.js";
import {
  knownStoredCommands,
  knownStoredProviderSubagents,
  readDraftCommands,
  rememberAgentCommands,
  rememberProviderSubagents,
} from "./session/agent-read-cache.js";
import {
  createAgentQueueBackend,
  toQueuedAgentMessagePayload,
  type AgentQueueBackend,
} from "./session/agent-queue-source.js";
import { handleSyncRequest } from "./sync/index.js";
import { legacyWireEpoch, readLegacyWireCursor } from "./session/legacy-rewind-epoch/index.js";
import { v4 as uuidv4 } from "uuid";
import { lstat, mkdtemp, realpath, rename, rm, stat } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve, sep } from "path";
import type { HarnessExperimentBinding } from "../features/providers/harness-experiments/runtime/index.js";
import { homedir } from "node:os";
import {
  createBotsSessionHandler,
  type BotsSessionServices,
  type BotsSessionFeature,
} from "../features/agent-session/bots/session/index.js";
import { createBotsCreationStep } from "../features/agent-session/bots/creation/index.js";
import { CLIENT_CAPS, type ClientCapability } from "@getpaseo/protocol/client-capabilities";
import { botsWireToLegacy, currentCapabilityId } from "@getpaseo/protocol/bots-compat-aliases";
import { formatPluginSourceReference } from "@getpaseo/protocol/plugin-source-reference";
import { compatiblePluginCatalog } from "@getpaseo/protocol/plugin-requirements";
import {
  AgentQueueCollection,
  ArchivedAgentHead,
  ArchivedWorkspaceHead,
  serializeAgentStreamEvent,
  type AgentSnapshotPayload,
  type AgentAttachment,
  type FirstAgentContext,
  type QueuedProviderSwitch,
  type SessionInboundMessage,
  type MutableDaemonConfig,
  type MutableDaemonConfigPatch,
  type SessionOutboundMessage,
  type ScriptStatusUpdateMessage,
  type StartWorkspaceScriptRequest,
  type WorkspaceScriptListRequest,
  type WorkspaceScriptExecutionListRequest,
  type WorkspaceScriptExecutionGetRequest,
  type WorkspaceScriptStartRequest,
  type WorkspaceScriptStopRequest,
  type WorkspaceScriptTunnelCloseRequest,
  type WorkspaceScriptTunnelOpenRequest,
  type CloseItemsRequest,
  type DirectorySuggestionsRequest,
  type ProjectPlacementPayload,
  type WorkspaceSetupSnapshot,
  type WorkspaceDescriptorPayload,
} from "./messages.js";
import type {
  TerminalManager,
  TerminalWorkspaceContributionChangedEvent,
} from "../terminal/terminal-manager.js";
import type { TerminalSession } from "../terminal/terminal.js";
import { TerminalSessionController } from "../terminal/terminal-session-controller.js";
import type { TerminalActivity } from "@getpaseo/protocol/terminal-activity";
import {
  decodeBinaryFrame,
  type BinaryFrame,
  encodePluginEventFrame,
  encodePluginOutputFrame,
} from "@getpaseo/protocol/binary-frames/index";
import { CursorError } from "./pagination/cursor.js";
import { type SortSpec } from "./pagination/sortable-pager.js";
import { prepareAgentHistoryQuery } from "./agent-history-search.js";
import {
  openTranscriptIndex,
  searchTranscripts,
  type SearchableChat,
} from "../features/conversations/transcript-search/index.js";
import { readCachedAgentHistoryPage } from "../features/agent-tools/agent-history-cache/index.js";
import type { SpeechToTextProvider, TextToSpeechProvider } from "./speech/speech-provider.js";
import type { TurnDetectionProvider } from "./speech/turn-detection-provider.js";
import {
  buildConfigOverrides,
  isStoredAgentProviderAvailable,
  resolveStoredAgentUpdatedAt,
  toAgentPersistenceHandle,
  withStoredClaudePromptSnapshot,
} from "./persistence-hooks.js";
import {
  ensureAgentLoaded,
  ensureUnarchivedAgentLoaded,
  loadAgentHistory,
  type AgentHistorySource,
} from "./agent/agent-loading.js";
import {
  resolveLocalSenderTitle,
  sendPromptToAgent,
  waitForAgentRunStartWithTimeout,
  unarchiveAgentState,
} from "./agent/agent-prompt.js";
import {
  resolveCreateAgentTitles,
  resolveFirstAgentPromptTitle,
} from "./agent/create-agent-title.js";
import { respondToAgentPermission } from "./agent/permission-response.js";
import type { VoiceCallerContext, VoiceSpeakHandler } from "./voice-types.js";
import type { ScriptHealthState } from "./script-health-monitor.js";
import { spawnWorkspaceScript } from "./worktree-bootstrap.js";
import type { ServiceProxySubsystem } from "./service-proxy.js";
import type { WorkspaceScriptRuntimeStore } from "./workspace-script-runtime-store.js";
import {
  createWorkspaceScriptsService,
  type WorkspaceScriptsService,
} from "./session/workspace-scripts/workspace-scripts-service.js";
import { monthlySpendRefusal } from "../features/work-tracking/reply-costs/index.js";
import { toWireDaemonConfig, type DaemonConfigStore } from "./daemon-config-store.js";
import { SharedConfigurationService } from "../features/knowledge-and-memory/shared-configuration/index.js";
import { releaseWorkspaceServicePortPlan } from "./workspace-service-port-registry.js";
import { getErrorMessage, getErrorMessageOr } from "@getpaseo/protocol/error-utils";
import {
  getParentAgentIdFromLabels,
  PARENT_SERVER_ID_LABEL,
} from "@getpaseo/protocol/agent-labels";
import { workspaceStatusForClient } from "./workspace-waiting-status-compat.js";
import { workspaceProjectlessForClient } from "./workspace-projectless-compat.js";
import {
  resolveManagedWorkspaceScope,
  resolveManagedWorkspaceScopeAsync,
} from "../utils/managed-workspace.js";
import { applyRecordPatch } from "./record-patch.js";
import type {
  WorkspaceGitRuntimeSnapshot,
  WorkspaceGitService,
  WorkspaceGitSnapshotOptions,
} from "./workspace-git-service.js";
import type { ProjectUpdate } from "./workspace-reconciliation-service.js";
import {
  CLIENT_SHUTDOWN_RPC_REASON,
  normalizeClientRestartRpcReason,
} from "./lifecycle-reasons.js";
import { DirectorySyncService } from "./directory-sync/index.js";
import {
  assertWorkspaceAutomationAllowedForWorkspace,
  clearWorkspaceAutomationBlock,
  formatWorkspaceAutomationBlockedMessage,
  isCheckoutUntrusted,
} from "./workspace-automation-gate.js";
import {
  WorkspaceLabelError,
  WorkspaceLabelStorageUncertainError,
  type WorkspaceLabelService,
} from "./workspace-labels/index.js";

import {
  AgentManager,
  AgentProviderSwitchStartError,
  AgentRunCancellationError,
} from "./agent/agent-manager.js";
import { buildTimelinePromptIndex } from "./agent/timeline-prompt-index.js";
import { collectPersonPromptsFromRows } from "../features/conversations/prompt-search/history.js";
import { ProviderSnapshotManager } from "./agent/provider-snapshot-manager.js";
import type {
  AgentInitializationAdmission,
  AgentManagerEvent,
  AgentTimelineCursor,
  AgentTimelineFetchDirection,
  AgentTimelineFetchResult,
  ManagedAgent,
} from "./agent/agent-manager.js";
import {
  assertRemoteTurnAuthority,
  providerAccountSharingPolicy,
} from "../features/models/model-lending/index.js";
import { createAgentCommand } from "./agent/create-agent/create.js";
import {
  inheritAgentBackground,
  inheritWorkspaceBackground,
  resolveCreateAgentIntent,
  type CreateAgentIntent,
  type CreateAgentCaller,
} from "./agent/create-agent/intent.js";
import {
  archiveAgentCommand,
  cancelAgentRunCommand,
  closeAgentCommand,
  detachAgentCommand,
  setAgentModeCommand,
  updateAgentCommand,
} from "./agent/lifecycle-command.js";
import { buildStoredAgentPayload, toAgentPayload } from "./agent/agent-projections.js";
import {
  assertPluginTimelineDataSize,
  assertPluginTimelineKind,
} from "./agent/agent-timeline-content.js";
import { parsePluginClientId } from "./plugins/plugin-session-identity.js";
import { buildAgentForkContextAttachment } from "./agent/activity-curator.js";
import {
  buildAgentPrompt,
  resolveAgentPrompt,
  type ResolvedAgentPrompt,
  type WorkspaceNamingContext,
} from "./agent/prompt-attachments.js";
import type { PromptTaskMode } from "@getpaseo/protocol/messages";
import type { StructuredGenerationDaemonConfig } from "./agent/structured-generation-providers.js";
import {
  getAgentStreamEventTurnId,
  type AgentPersistenceHandle,
  type AgentRunOptions,
  type ProviderSnapshotEntry,
  type AgentSessionConfig,
} from "./agent/agent-sdk-types.js";
import type { StoredAgentRecord } from "./agent/agent-storage.js";
import type { AgentStorage } from "./agent/agent-storage.js";
import {
  ImportSessionsRequestError,
  importProviderSession,
  listImportableProviderSessions,
  normalizeImportAgentRequest,
} from "./agent/import-sessions.js";
import { resolveAmbleWorktreesBaseRoot } from "../utils/worktree.js";
import { listProjectSuggestions, ProjectSuggestionsRequestError } from "./project-suggestions.js";
import { DaemonStateGuard } from "./daemon-state-guard.js";
import { checkoutFromPersistedWorkspacePlacement } from "./workspace-registry-model.js";
import { resolveWorkspaceIdForPath } from "./resolve-workspace-id-for-path.js";
import {
  resolveProjectDisplayName,
  resolveWorkspaceDisplayName,
  resolveWorkspaceName,
  type PersistedProjectRecord,
  type PersistedWorkspaceRecord,
  type ProjectMutation,
  type ProjectRegistry,
  type WorkspaceMutation,
  type WorkspaceRegistry,
} from "./workspace-registry.js";
import { wrapSpokenInput } from "./voice-config.js";
import { ProjectIconReader, ProjectIconStore } from "../utils/project-custom-icon.js";
import { VoiceSessions } from "./session/voice/index.js";
import { CheckoutSession } from "./session/checkout/checkout-session.js";
import { createWorkspaceGitObserverService } from "./session/workspace-git-observer/workspace-git-observer-service.js";
import {
  createWorkspaceObservationCoordinator,
  type WorkspaceObservationCoordinator,
} from "./session/workspace-git-observer/workspace-observation-coordinator.js";
import {
  createAgentStructuredTextGeneration,
  createGitMetadataGenerator,
} from "./session/checkout/git-metadata-generator.js";
import {
  ScheduleSession,
  captureScheduleCancellationAuthority,
  type CapturedScheduleCancellationAuthority,
  type ScheduleCancellationTarget,
} from "./session/schedule/schedule-session.js";
import { ProviderCatalogSession } from "./session/provider/provider-catalog-session.js";
import { UsageSession } from "./session/usage/usage-session.js";
import { workspaceScriptExecutionErrorCode } from "../features/diagnostics/workspace-script-diagnostics/index.js";
import {
  AccountTransferError,
  type OwnerAccountTransferHost,
  type OwnerAccountTransferSession,
} from "../features/remote-routes/owner-account-transfer/index.js";
import {
  ContainerCliRuntime,
  TemporaryContainersService,
  TemporaryContainersSession,
} from "../features/cloud/temporary-containers/index.js";
import { readHostAppsCatalog } from "../features/remote-desktop/host-apps/index.js";
import { supportsProjectToolRegistration } from "../features/app-development/project-tools/index.js";
import {
  handleSidebarSyncExchange,
  type SidebarSyncHost,
} from "../features/navigation/sidebar-sync/index.js";
import { installAddonDownload } from "../features/plugin-inventory/addon-download/index.js";
import type { AddonDownloadRequest } from "../features/plugin-inventory/addon-download/index.js";
import { getCuratedRelease } from "../features/plugin-inventory/curated-plugins/index.js";
import { resolveCuratedRelease } from "../features/plugin-inventory/curated-plugins/index.js";
import type { PluginListingDetail } from "@getpaseo/protocol/plugin-registry";
import {
  createProviderInstallSession,
  type HostProviderInstallation,
  type ProviderInstallSession,
} from "../features/providers/provider-install/index.js";
import { createAgentAssistanceSession } from "../features/agent-session/agent-assistance-session/index.js";
import type { SemanticSearchToolPort } from "../features/retrieval/semantic-search/index.js";
import {
  createWorkspaceEnvironmentsSessionHandler,
  type WorkspaceEnvironmentsSessionHandler,
} from "../features/workspaces/workspace-environments/index.js";
import {
  handleSetupImport,
  setupImportProjectAuthorizer,
} from "../features/knowledge-and-memory/setup-import-session/index.js";
import { handleAgentSetupScan } from "../features/knowledge-and-memory/agent-setup-import/session.js";
import {
  createSetupImportService,
  listCatalogProjects,
  resolveCatalogProject,
} from "./orchestration-skills/index.js";
import { HarnessExperimentSession } from "./session/harness-experiment-session.js";
import {
  assertNotBotsHomeProject,
  createWorkspaceCleanupSessionFeature,
  createWorkspaceManagementAuthority,
  createWorkspaceManagementSession,
  isBotsHomeProject,
} from "../features/workspaces/workspace-management/index.js";
import { RemoteModelsSession } from "../features/models/remote-models/index.js";
import {
  WorkOnThisComputerSession,
  type CrossHostComputerBroker,
} from "../features/cross-host/work-on-this-computer/index.js";
import { EngineeringWorkbench } from "./session/engineering-workbench.js";
import {
  crossHostToolsAccessResponse,
  resolveCrossHostToolAccess,
  type CrossHostToolAccess,
} from "../features/cross-host/cross-host-tools/index.js";
import { readIntegrationContext } from "../features/connections/integration-context/index.js";
import {
  CONNECTIONS_PLAN_REQUIRED,
  planAllowedServer,
} from "../features/connections/plan/index.js";
import { createConfigurationPreflightSession } from "../features/safety/configuration-preflight-session/index.js";
import { createConfigurationPreflightSources } from "../features/safety/configuration-preflight-sources/index.js";
import {
  createProjectReviewSession,
  type ProjectReviewScriptPorts,
} from "../features/review/project-review-session/index.js";
import {
  getScriptConfigs,
  isPaseoOwnedWorktreeCwd,
  listPaseoWorktrees,
  isServiceScript,
  readPaseoConfig,
} from "../utils/worktree.js";
import {
  createConnectedBuildSession,
  type ConnectedBuildService,
} from "../features/native-builds/connected-build/index.js";
import type { ConnectedBuildAuthority } from "../features/native-builds/connected-build/index.js";
import type {
  NativeDevelopmentHost,
  NativeDevelopmentSession,
} from "../features/native-builds/native-development-workflows/index.js";
import type { MediaRelayService } from "../features/remote-desktop/remote-media/index.js";
import { PairedDeviceSession } from "./session/paired-device-session.js";
import type { PairedDeviceManagement } from "../features/pairing/paired-device-management/index.js";
import {
  publicHostWakeConfig,
  publicSpeechConfig,
  type HostWake,
} from "../features/host-presence/host-wake/index.js";
import { readLinuxScreenLocked } from "../features/host-presence/locked-host/index.js";
import type { LockedHostService } from "../features/host-presence/locked-host/index.js";
import { allowsHostCapability } from "../features/remote-routes/remote-access/index.js";
import {
  handleCloudCheckpointRequest,
  type CloudCheckpointHostPort,
  type CloudCheckpointSessionContext,
} from "../features/cloud/cloud-workspace-checkpoints/index.js";
import { cloudPrincipalCurrent } from "../features/cloud/cloud-workspace-checkpoints/index.js";
import {
  handlePasswordManagersRequest,
  type PasswordManagersSessionContext,
} from "../features/browser-access/password-managers/index.js";
import {
  handleApiKeysRequest,
  type ApiKeysSessionContext,
} from "../features/connections/api-keys/index.js";
import {
  handleTaskBudgetRequest,
  type TaskBudgetSessionContext,
} from "../features/agent-session/task-budgets/index.js";
import {
  handleSiteLoginsRequest,
  type SiteLoginsSessionContext,
} from "../features/browser-access/site-logins/index.js";
import {
  handleCheckoutVaultRequest,
  type CheckoutVaultSessionContext,
} from "../features/browser-access/checkout-vault/index.js";
import {
  createSlackAgentSessionHandler,
  type SlackAgentSessionService,
} from "./session/slack-agent/index.js";
import {
  createChannelAgentSessionHandler,
  type ChannelAgentSessionService,
} from "./session/channel-agent/index.js";
import { createA2ASessionHandler } from "./session/a2a-channel/index.js";
import type { A2AService } from "../features/chat-agents/a2a-channel/index.js";
import { createExternalBotsSessionHandler } from "./session/external-bots/index.js";
import type { ExternalConnectorService } from "../features/agent-session/bots/external-connector/service.js";
import {
  createWorkspaceShareSessionHandler,
  type WorkspaceShareRequest,
  type WorkspaceShareService,
  ownerDecisionFor,
} from "../features/conversations/workspace-share/index.js";
import {
  createTeamMemberSessionHandler,
  type TeamMemberOwner,
} from "../features/pairing/team-member-access/index.js";
import { isPluginClientId as isPluginConnection } from "./plugins/plugin-session-identity.js";
import {
  createSkillProposalsSessionHandler,
  type SkillProposalsSessionService,
} from "./session/skill-proposals/index.js";
import {
  ProviderConnections,
  listSavedConnectionUsage,
  patchDaemonConfigFromSettings,
  publicDaemonConfig,
} from "../features/providers/provider-keys/index.js";
import { removeProvidersSafely } from "../features/providers/provider-copies/removal.js";
import { CredentialPoolSessionPort } from "../features/providers/credential-pool/index.js";
import { LocalModelSession } from "./local-model/session.js";
import { AiGatewaySession } from "./ai-gateway/session.js";
import { ModelDiscoverySession } from "../features/models/model-discovery/index.js";
import {
  createRecipientConsentRuntime,
  resolveHostDistribution,
} from "../features/host-presence/host-distribution/index.js";
import type { ExistingOllamaModels } from "../features/models/local-model/index.js";
import {
  SpeechModelsSession,
  type SpeechModelsSessionOptions,
} from "./session/speech/speech-models-session.js";
import type { FileObserver } from "./file-explorer/observer.js";
import type { ProjectConfigStore } from "../utils/paseo-config-file.js";
import { WorkspaceFilesSession } from "./session/files/workspace-files-session.js";
import { AgentConfigSession } from "./session/agent-config/agent-config-session.js";
import { ProjectConfigSession } from "./session/project-config/project-config-session.js";
import { DaemonSession, type DaemonRuntimeConfig } from "./session/daemon/daemon-session.js";
import type { DaemonWebSocketRuntimeDiagnosticSnapshot } from "./session/daemon/diagnostics.js";
import type { HubRelationshipManagement } from "./hub/relationship-controller.js";
import { HubExecutionController } from "./hub/execution-controller.js";
import type { HubExecutionAgents } from "./hub/daemon-executions.js";
import { DownloadTokenStore } from "./file-download/token-store.js";
import type { PushNotifications } from "./push/index.js";
import type { VoipRingService } from "./push/voip-ring.js";
import {
  archivePersistedWorkspaceRecord,
  archiveByScope,
  archiveWorkspaceContents,
  DirtyWorktreeArchiveError,
  unarchiveWorkspaceAgents,
  type ArchiveDependencies,
} from "./workspace-archive-service.js";
import {
  createWorkspaceArchive,
  formatArchiveWarningsSummary,
  type WorkspaceArchive,
  type WorkspaceArchiveFactory,
} from "./workspace-archive/index.js";
import { createArchiveHeads, listArchivedWorkspaces, type ArchiveHeads } from "./archive/index.js";
import { renameCurrentBranch as renameCurrentBranchDefault } from "../utils/checkout-git.js";
import { isValidCheckoutDirectoryName } from "../utils/checkout-directory-name.js";
import {
  createGitMutationService,
  type GitMutationService,
} from "./session/git-mutation/git-mutation-service.js";
import {
  createWorkspaceProvisioningService,
  type WorkspaceProvisioningService,
} from "./session/workspace-provisioning/workspace-provisioning-service.js";
import {
  createWorkspaceRecoveryService,
  type WorkspaceRecoveryService,
} from "./session/workspace-recovery/workspace-recovery-service.js";
import {
  createAgentUpdatesService,
  matchesAgentUpdatesFilter,
  type AgentUpdatesService,
} from "./session/agent-updates/agent-updates-service.js";
import {
  areEquivalentPaths,
  createRealpathAwarePathMatcher,
  expandTilde,
  isPathInsideRoot,
} from "../utils/path.js";
import {
  DesktopSessionController,
  type WholeDesktopService,
} from "../features/remote-desktop/whole-desktop/index.js";
import type { AttestedViewingRoute } from "../features/remote-routes/remote-access-time/index.js";
import type { NativeMediaEngineBridge } from "../features/app-development/native-app-preview/index.js";
import {
  NativePreviewControlSession,
  type NativePreviewControlFactory,
} from "../features/app-development/native-app-preview/index.js";
import type { StreamControlPlane } from "../features/remote-desktop/stream-relay/control-plane.js";
import { PreviewRtcSession } from "./session/preview-rtc-session.js";
import { StreamSession } from "./session/stream-session.js";
import type { StreamEngineRegistry } from "../features/remote-desktop/stream-relay/remote-engine.js";
import type {
  ClientPreviewDiagnosticRecord,
  PreviewAccessManagement,
  PreviewRtcSessions,
  ViewerAppControl,
} from "../features/mobile-viewer/client-preview/index.js";
import { mayManageViewerApps } from "../features/mobile-viewer/client-preview/index.js";
import type { RenderedPreviewEngineBridge } from "../features/mobile-viewer/client-preview/rendered-engine.js";
import type { AppIdleRegistry } from "../features/preview-lifecycle/app-idle/index.js";
import type { LocalPublishManager } from "../features/store-publishing/local-publish/index.js";
import {
  allowsPublishCwd,
  createOwnerPublishScripts,
  createProjectCodeConsent,
  runPublishRequest,
  type PublishSessionContext,
} from "../features/store-publishing/store-submission/index.js";
import {
  StoreSubmissionSession,
  createStoreReleaseEnvironment,
  createWebSetupOptions,
} from "./store-submission/session.js";
import { LocalPublishSession } from "./session/local-publish-session.js";
import { ViewerAppSession } from "./session/viewer-app-session.js";
import { PreviewAccessSession } from "./session/preview-access-session.js";
import { appActionCapability } from "./authorization/index.js";
import { ownerConnectionActor } from "../features/pairing/owner-connection-authority/index.js";
import { isLocalOwnerPrincipalId, localOwnerPrincipal } from "./authorization/local-owner.js";
import {
  createAgentWorkflowAccess,
  type AgentWorkflowAccess,
} from "../features/agent-session/agent-workflow-discovery/index.js";
import {
  searchDirectoryEntries,
  WORKSPACE_SEARCH_HIDDEN_DIRECTORIES,
} from "../utils/directory-suggestions.js";
import type { CheckoutDiffManager } from "./checkout-diff-manager.js";
import type { Resolvable } from "./speech/provider-resolver.js";
import type { SpeechReadinessSnapshot } from "./speech/speech-runtime.js";
import type pino from "pino";
import { ScheduleService } from "./schedule/service.js";
import {
  createGitHubService,
  GitHubAuthenticationError,
  GitHubCliMissingError,
  GitHubCommandError,
  type GitHubService,
} from "../services/github-service.js";
import type { ForgeService } from "../services/forge-service.js";
import {
  projectWorkspaceDescriptorRecord,
  resolveWorkspaceDescriptorName,
  resolveWorkspaceRootAgent,
  summarizeFetchWorkspacesEntries,
  workspaceIdsOnCheckout,
  WorkspaceDirectory,
  type WorkspaceUpdatesFilter,
} from "./workspace-directory.js";
import {
  shouldEmitPendingBootstrapUpdate,
  type BootstrapUpdateSnapshot,
} from "./workspace-bootstrap-dedupe.js";
import {
  createPaseoWorktree,
  type CreatePaseoWorktreeInput,
  type CreateAmbleWorktreeResult,
  type FirstAgentSelection,
} from "./paseo-worktree-service.js";
import { WorkspaceAutoName } from "./workspace-auto-name.js";
import {
  createPaseoWorktreeWorkflow as createWorktreeWorkflow,
  type CreateAmbleWorktreeWorkflowResult,
  handleCreatePaseoWorktreeRequest as handleCreateWorktreeRequest,
  handlePaseoWorktreeArchiveRequest as handleWorktreeArchiveRequest,
  handlePaseoWorktreeListRequest as handleWorktreeListRequest,
  handleListManagedWorktreesRequest as handleListManagedWorktreesRequestMessage,
  handleWorkspaceSetupStatusRequest as handleWorkspaceSetupStatusRequestMessage,
  handleWorkspaceSetupRunRequest as handleWorkspaceSetupRunRequestMessage,
} from "./worktree-session.js";
import {
  createAmbleOwnershipCheck,
  createArchiveWorktreeRemover,
  createWorktreeRetentionTrigger,
  getWorktreeRetentionTrigger,
  resolveWorktreeRetentionSettings,
  runWorktreeCleanup,
  setWorktreeRetentionTrigger,
} from "./worktree-retention/index.js";
import { listManagedWorktrees as listManagedWorktreesForSettings } from "./worktree-retention/list-managed.js";
import {
  resolveWorkspaceBackingPath,
  type ActiveWorkspaceRef,
} from "./workspace-archive-service.js";
import {
  WorkspaceArchiveOperations,
  type WorkspaceArchiveUndoInput,
} from "./workspace-archive-operations.js";
import { WorkspaceSetupRuntime } from "./workspace-setup-runtime.js";
import { isSameOrDescendantPath } from "./path-utils.js";
import {
  OWNER_PERMISSIONS,
  SessionAuthorization,
  withLegacyPublishAuthority,
  type DaemonPermission,
  type DeviceToggle,
} from "./authorization/index.js";
import { folderRequestAllowed, togglesAllowOutbound } from "./authorization/device-toggles.js";
import { mayEnterKeys, noteMessageSender } from "../features/safety/secure-key-entry/index.js";
import {
  ambleGatesOff,
  ambleKnownOutside,
  isAmbleOwnAgent,
  outsideSteeringFor,
  asOutsideWork,
} from "../features/safety/amble-permissions/index.js";

function resolveWorkspaceSetupRuntime(
  runtime: WorkspaceSetupRuntime | undefined,
): WorkspaceSetupRuntime {
  return runtime ?? new WorkspaceSetupRuntime();
}

function resolveWorkspaceArchiveOperations(
  operations: WorkspaceArchiveOperations | undefined,
): WorkspaceArchiveOperations {
  return operations ?? new WorkspaceArchiveOperations();
}

function resolveWorkspaceArchiveFactory(
  factory: WorkspaceArchiveFactory | undefined,
): WorkspaceArchiveFactory {
  return factory ?? createWorkspaceArchive;
}
import { WorktreeRequestError } from "./worktree-errors.js";
import { toWireError } from "./wire-error.js";
import { parseGitRemoteLocation } from "@getpaseo/protocol/git-remote";
import {
  createProjectDirectory,
  ProjectDirectoryRequestError,
} from "./project-directory-service.js";
import { runGitCommand } from "../utils/run-git-command.js";
import { renameEarlierProjectNames } from "../features/knowledge-and-memory/project-config-files/rename-earlier-names.js";
import { resolveRepositoryDefaultBranch } from "../utils/worktree-base-ref.js";
import { CreateAgentLifecycleDispatch } from "./agent/create-agent-lifecycle-dispatch.js";
import { resolveWorktreeSourceCwd } from "./workspace-source.js";
import {
  reviewedRewindWriteAuthorization,
  providerRewindPaths,
  rewindPreviewRefusal,
  reviewedRewindFailure,
  isCleanRewindRefusal,
  type RewindApplyProgress,
} from "../features/agent-session/safe-rewind/index.js";
import { AgentPreviewActivitySession } from "../features/app-development/agent-preview-tools/index.js";
import {
  ComputerControlSession,
  type DesktopPreviewSource,
  AMBLE_UI_LOCKED,
  ambleUiLockWindow,
} from "../features/safety/computer-use/index.js";
import { MessageReactionsSession } from "../features/agent-session/message-reactions/index.js";
import {
  FormDraftsSession,
  formDraftStoreFor,
} from "../features/agent-session/form-drafts/index.js";
import {
  WatchCallsSession,
  watchGrantRegistryFor,
} from "../features/mobile-viewer/watch-calls/index.js";
import { ChatArtifactsSession } from "../features/agent-session/chat-artifacts/index.js";
import { FileCheckpoints } from "./file-explorer/checkpoints.js";
import { resolveCreatedAgentDirectory } from "./session/workspace-provisioning/agent-directory.js";
import { disabledFeatureForRequest } from "../features/operator-policy/index.js";

type ProviderSubagentManagerEvent = Extract<
  AgentManagerEvent,
  { type: "provider_subagent" }
>["event"];

// TODO: Remove once all app store clients are on >=0.1.45 and understand arbitrary provider strings.
// Clients before 0.1.45 validate providers with z.enum(["claude", "codex", "opencode"]) and reject
// the entire session message if they encounter an unknown provider.
const LEGACY_PROVIDER_IDS = new Set(["claude", "codex", "opencode"]);
const FULL_AGENT_ID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MIN_VERSION_ALL_PROVIDERS = "0.1.45";
const MIN_VERSION_EXPLICIT_WORKSPACE_RECOVERY = "0.1.105";
function errorToFriendlyMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Unknown error";
}

function isAppVersionAtLeast(appVersion: string | null, minVersion: string): boolean {
  if (!appVersion) return false;
  // Strip prerelease suffix: "0.1.45-beta.4" -> "0.1.45"
  const base = appVersion.replace(/-.*$/, "");
  const parts = base.split(".").map(Number);
  const minParts = minVersion.split(".").map(Number);
  for (let i = 0; i < minParts.length; i++) {
    const a = parts[i] ?? 0;
    const b = minParts[i] ?? 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return true;
}

function clientSupportsAllProviders(appVersion: string | null): boolean {
  return isAppVersionAtLeast(appVersion, MIN_VERSION_ALL_PROVIDERS);
}

function clientUsesLegacyWorkspaceRestore(appVersion: string | null): boolean {
  return (
    appVersion !== null && !isAppVersionAtLeast(appVersion, MIN_VERSION_EXPLICIT_WORKSPACE_RECOVERY)
  );
}

type DeleteFencedAgentStorage = AgentStorage & {
  beginDelete(agentId: string): void;
  abandonDelete(agentId: string): void;
};

/** COMPAT(agentReplyAlwaysSteer): older clients reject the new value and are shown "steer". */
function publicReplyDelivery(
  config: MutableDaemonConfig,
  clientKnowsAlwaysSteer: boolean,
): MutableDaemonConfig {
  if (clientKnowsAlwaysSteer || config.agentReplyDelivery !== "always-steer") return config;
  return { ...config, agentReplyDelivery: "steer" };
}

function beginAgentDeleteIfSupported(agentStorage: AgentStorage, agentId: string): void {
  if ("beginDelete" in agentStorage && typeof agentStorage.beginDelete === "function") {
    (agentStorage as DeleteFencedAgentStorage).beginDelete(agentId);
  }
}

function abandonAgentDeleteIfSupported(agentStorage: AgentStorage, agentId: string): void {
  if ("abandonDelete" in agentStorage && typeof agentStorage.abandonDelete === "function") {
    (agentStorage as DeleteFencedAgentStorage).abandonDelete(agentId);
  }
}

export function resolveWaitForFinishError(options: {
  status: "permission" | "error" | "idle";
  final: AgentSnapshotPayload | null;
}): string | null {
  if (options.status !== "error") {
    return null;
  }
  const message = options.final?.lastError;
  return typeof message === "string" && message.trim().length > 0 ? message : "Agent failed";
}

export interface SessionRuntimeMetrics {
  terminalDirectorySubscriptionCount: number;
  terminalSubscriptionCount: number;
  workspaceGitWatchedDirectoryCount: number;
  workspaceGitWorkspaceRecordCount: number;
  workspaceGitSubscriptionCount: number;
  inflightRequests: number;
  peakInflightRequests: number;
}

type FetchAgentsRequestMessage = Extract<SessionInboundMessage, { type: "fetch_agents_request" }>;
type FetchAgentHistoryRequestMessage = Extract<
  SessionInboundMessage,
  { type: "fetch_agent_history_request" }
>;
type AgentDirectoryRequestMessage = FetchAgentsRequestMessage | FetchAgentHistoryRequestMessage;

/**
 * Only history carries a query. The active-agents directory filters on
 * structure and never ranks, so it always reads as no query at all.
 */
function agentDirectorySearchQuery(request: AgentDirectoryRequestMessage): string {
  if (request.type !== "fetch_agent_history_request") return "";
  return request.search?.trim() ?? "";
}
type FetchAgentsRequestFilter = NonNullable<FetchAgentsRequestMessage["filter"]>;
type FetchAgentsRequestSort = NonNullable<FetchAgentsRequestMessage["sort"]>[number];
type FetchAgentsResponsePayload = Extract<
  SessionOutboundMessage,
  { type: "fetch_agents_response" }
>["payload"];
type FetchAgentsResponseEntry = FetchAgentsResponsePayload["entries"][number] & {
  contentMatch?: ConversationContentMatch;
};
type FetchAgentsResponsePageInfo = FetchAgentsResponsePayload["pageInfo"];
type AgentUpdatesFilter = FetchAgentsRequestFilter;
type CreateAgentRequestMessage = Extract<SessionInboundMessage, { type: "create_agent_request" }>;

interface ResolvedSessionCreateAgentIntent {
  config: AgentSessionConfig;
  intent: CreateAgentIntent;
  background: boolean;
  createdDirectoryWorkspace: boolean;
}

type FetchWorkspacesRequestMessage = Extract<
  SessionInboundMessage,
  { type: "fetch_workspaces_request" }
>;
type FetchWorkspacesRequestFilter = NonNullable<FetchWorkspacesRequestMessage["filter"]>;
type FetchWorkspacesResponsePayload = Extract<
  SessionOutboundMessage,
  { type: "fetch_workspaces_response" }
>["payload"];
type FetchWorkspacesResponseEntry = FetchWorkspacesResponsePayload["entries"][number];
type FetchWorkspacesResponsePageInfo = FetchWorkspacesResponsePayload["pageInfo"];
type WorkspaceProjectDescriptorPayload = FetchWorkspacesResponsePayload["emptyProjects"][number];
type WorkspaceGithubSearchRepositoriesResponsePayload = Extract<
  SessionOutboundMessage,
  { type: "workspace.github.search_repositories.response" }
>["payload"];
type WorkspaceUpdatePayload = Extract<
  SessionOutboundMessage,
  { type: "workspace_update" }
>["payload"];
interface PendingWorkspaceFlush {
  optionsByWorkspaceId: Map<string, WorkspaceUpdateOptions | undefined>;
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: unknown) => void;
}
interface WorkspaceUpdatesSubscriptionState {
  subscriptionId: string;
  owner: OwnedSubscription;
  syncEnabled?: boolean;
  filter?: WorkspaceUpdatesFilter;
  isBootstrapping: boolean;
  pendingUpdatesByWorkspaceId: Map<string, WorkspaceUpdatePayload>;
  lastEmittedByWorkspaceId: Map<string, WorkspaceUpdatePayload>;
  visibleEmptyProjectIds?: Set<string>;
  activeFlush: Promise<void> | null;
  queuedFlush: PendingWorkspaceFlush | null;
  outboundPacedByWorkspaceId: Map<string, WorkspaceUpdatePayload>;
  outboundPump: Promise<void> | null;
}

class SessionRequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SessionRequestError";
  }
}

export interface SessionFileSystem {
  isDirectory(path: string): Promise<boolean>;
  ensureDirectory(path: string): Promise<void>;
}

const nodeSessionFileSystem: SessionFileSystem = {
  async isDirectory(path) {
    const stats = await stat(path).catch(() => null);
    return stats?.isDirectory() ?? false;
  },
  ensureDirectory,
};

// Stub types for features under development (modules not yet available)
type AgentMcpTransportFactory = () => Promise<unknown>;

export interface SessionOptions {
  connectedHosts?: ConnectedHosts;
  tunnelManager?: TunnelManager;
  mcpServer?: PaseoMcpServer;
  sourceId?: string;
  routed?: boolean;
  /** True only for sessions of plugin code running inside this daemon. */
  computerCode?: boolean;
  browserToolsBroker?: BrowserToolsBroker | null;
  workOnThisComputerBroker?: CrossHostComputerBroker | null;
  /** Remote-desktop control plane; absent on daemons without a stream engine. */
  streamControlPlane?: StreamControlPlane | null;
  /** Engine slot a local owner session registers into (bridge option (a)). */
  streamEngineRegistry?: StreamEngineRegistry | null;
  previewRtc?: {
    sessions: PreviewRtcSessions;
    relayAllowed?(): boolean;
    relayConfigured?(): boolean;
    getTurnServers?(): Promise<unknown>;
    rendered?: RenderedPreviewEngineBridge;
    authenticationAvailable?(): boolean;
    nativeMedia?: NativeMediaEngineBridge;
    available(): boolean;
    isConfiguredService(target: { workspaceId: string; scriptName: string }): Promise<boolean>;
  } | null;
  wholeDesktop?: WholeDesktopService | null;
  remoteAccessTime?: Pick<
    import("../features/remote-routes/remote-access-time/index.js").RemoteAccessTime,
    "open"
  >;
  /** Checks the current verified lease and the transport of a physical desktop socket. */
  desktopRelayAllowed?: (source: object) => boolean;
  desktopIsRemote?: (source: object) => boolean;
  /** True when the source's time counts against the plan's monthly viewing hours (relay only). */
  desktopTimeMetered?: (source: object) => boolean;
  /** Host-private provenance of the physical request source, never a wire field. */
  remoteViewingRoute?: (source: object) => AttestedViewingRoute;
  nativePreview?: NativePreviewControlFactory;
  localPublish?: Pick<LocalPublishManager, "manage">;
  viewerApps?: ViewerAppControl;
  previewAccessManagement?: PreviewAccessManagement;
  appIdle?: AppIdleRegistry;
  previewInactivityRoute?: (source: object) => "local" | "relay" | "unknown";
  /** App-Only (viewer) session: desktop viewing is limited to the viewer grant. */
  viewerDesktop?: true;
  /** Limited device (ADR-0426): what the owner currently lets it do. */
  deviceToggles?: () => ReadonlySet<DeviceToggle> | null;
  getClientPreviewDiagnostics?: () => ClientPreviewDiagnosticRecord[];
  clientId: string;
  botTakeoverClient?(source: object | undefined): { remote: boolean; app: boolean };
  permissions: readonly DaemonPermission[];
  appVersion?: string | null;
  clientCapabilities?: Record<string, unknown> | null;
  onMessage: (msg: SessionOutboundMessage) => void;
  onMessageToSource?: (source: object, msg: SessionOutboundMessage) => void | Promise<void>;
  onBinaryMessage?: (frame: Uint8Array) => void;
  onBinaryMessageToSource?: (source: object, frame: Uint8Array) => Promise<void>;
  getTransportBufferedAmount?: (source?: object) => number | null;
  onLifecycleIntent?: (intent: SessionLifecycleIntent) => void;
  publishWorkspaceArchiveUpdates?: (workspaceIds: Iterable<string>) => Promise<void>;
  onWorkspaceRecovered?: (workspace: PersistedWorkspaceRecord) => Promise<void>;
  publishScriptStatusUpdate?: (message: ScriptStatusUpdateMessage) => void;
  logger: pino.Logger;
  downloadTokenStore: DownloadTokenStore;
  createNetworkTunnelTicket?: (permissions: readonly DaemonPermission[]) => {
    ticket: string;
    expiresAtMs: number;
  };
  pushNotifications: PushNotifications;
  /** PushKit tokens for a Bot's incoming call; absent: no incoming call push. */
  voipRing?: VoipRingService;
  paseoHome: string;
  worktreesRoot?: string;
  agentManager: AgentManager;
  agentStorage: AgentStorage;
  messageReceipts: Pick<MessageReceipts, "send" | "accept">;
  agentMessages: AgentMessageDelivery;
  queuedDetails?: QueuedMessageDetailsStore;
  queuedTurns?: QueuedTurnOptions;
  preLoadSaves?: PreLoadSaves;
  agentQueue?: AgentQueueBackend;
  /** The daemon's archive heads, shared by every session. A session without them builds its own. */
  archiveHeads?: ArchiveHeads;
  /** The daemon's file observer, owned by bootstrap and shared by every session. */
  workspaceFileObserver: FileObserver;
  languageServices?: LanguageServices;
  /** The daemon's project config store, owned by bootstrap and shared by every session. */
  projectConfigStore: ProjectConfigStore;
  creationService: Pick<CreationService, "create" | "subscribe">;
  projectRegistry: ProjectRegistry;
  /** Daemon-scoped project icon store shared by every session. */
  projectIconStore: ProjectIconStore;
  workspaceRegistry: WorkspaceRegistry;
  workspaceBaseBranch?: WorkspaceBaseBranchService;
  directorySync?: DirectorySyncService;
  workspaceLabelService?: WorkspaceLabelService;
  filesystem?: SessionFileSystem;
  scheduleService: ScheduleService;
  checkoutDiffManager: CheckoutDiffManager;
  github?: ForgeService;
  createAgentMcpTransport?: AgentMcpTransportFactory;
  // Injected so tests can substitute the git branch rename without module mocks;
  // defaults to the real checkout-git implementation.
  renameCurrentBranch?: typeof renameCurrentBranchDefault;
  workspaceGitService: WorkspaceGitService;
  workspaceRuntimeStore: WorkspaceRuntimeStore;
  workspaceAutoName: WorkspaceAutoName;
  daemonConfigStore: DaemonConfigStore;
  pluginRuntime?: {
    wait: import("./plugins/lifecycle/index.js").PluginLifecycle["wait"];
    before: import("./plugins/lifecycle/index.js").PluginLifecycle["before"];
    emit: import("./plugins/lifecycle/index.js").PluginLifecycle["emit"];
    hasWorktreeManager: import("./plugins/runtime.js").PluginWorktreeManagerRuntime["hasWorktreeManager"];
    createWorktree: import("./plugins/runtime.js").PluginWorktreeManagerRuntime["createWorktree"];
    removeWorktree: import("./plugins/runtime.js").PluginWorktreeManagerRuntime["removeWorktree"];
    restoreWorktree: import("./plugins/runtime.js").PluginWorktreeManagerRuntime["restoreWorktree"];
    listPlugins(): Promise<import("@getpaseo/protocol/messages").PluginListItem[]>;
    /** Formerly shipped add-ons to offer a one-click reinstall for (2026-12-02). */
    listReinstallOffers?(): Promise<string[]>;
    getLogs(pluginId: string): import("@getpaseo/protocol/messages").PluginLogEntry[];
    installDirectory(input: {
      path: string;
      id?: string;
    }): Promise<import("@getpaseo/protocol/messages").PluginListItem>;
    inspectDirectory(path: string): Promise<{ id: string }>;
    /** Lets an official add-on download update its own earlier release install. */
    addonSource?(id: string): Promise<{ path: string; bundledVersion?: string } | null>;
    replaceAddonDirectory?(input: {
      id: string;
      path: string;
    }): Promise<import("@getpaseo/protocol/messages").PluginListItem>;
    installSource(input: {
      enabled?: boolean;
      source: string;
      id?: string;
      ref?: string;
    }): Promise<import("@getpaseo/protocol/messages").PluginListItem>;
    statusSources(
      pluginId?: string,
    ): Promise<import("@getpaseo/protocol/messages").PluginSourceStatusItem[]>;
    listRegistry(): Promise<import("@getpaseo/protocol/plugin-registry").PluginListingIndex>;
    getRegistryPlugin(
      id: string,
    ): Promise<import("@getpaseo/protocol/plugin-registry").PluginListingDetail>;
    previewUpdates(input: {
      pluginId?: string;
      target?: import("@getpaseo/protocol/messages").PluginUpdateSelection;
    }): Promise<import("@getpaseo/protocol/messages").PluginUpdatePreview[]>;
    previewInstall(input: {
      source: string;
      ref?: string;
    }): Promise<import("@getpaseo/protocol/messages").PluginInstallPreview>;
    applyUpdates(
      proposals: import("@getpaseo/protocol/messages").PluginUpdateProposal[],
    ): Promise<import("@getpaseo/protocol/messages").PluginUpdateResult[]>;
    updateSources(
      pluginId?: string,
    ): Promise<import("@getpaseo/protocol/messages").PluginSourceUpdateItem[]>;
    reloadPlugin(pluginId: string): Promise<import("@getpaseo/protocol/messages").PluginListItem>;
    enablePlugin(pluginId: string): Promise<import("@getpaseo/protocol/messages").PluginListItem>;
    disablePlugin(pluginId: string): Promise<import("@getpaseo/protocol/messages").PluginListItem>;
    setPluginTrusted(
      pluginId: string,
      trusted: boolean,
    ): Promise<import("@getpaseo/protocol/messages").PluginListItem>;
    setPluginRequired?(
      pluginId: string,
      required: boolean,
    ): Promise<import("@getpaseo/protocol/messages").PluginListItem>;
    removePlugin(pluginId: string): Promise<void>;
    setConnectedAccounts: import("./plugins/index.js").PluginService["setConnectedAccounts"];
    subscribe(listener: (pluginId: string) => void): () => void;
    inspectInstalledConfiguration?: import("./plugins/index.js").PluginService["inspectInstalledConfiguration"];
    subscribeSettings?(listener: (pluginId: string, settingsId: string) => void): () => void;
    subscribeUsageReports?(
      listener: (report: import("@getpaseo/protocol/messages").UsageReportEntry) => void,
    ): () => void;
    catalog(): Array<{ id: string; clientBundle: string; clientBundleHash?: string }>;
    invokePluginRpc(pluginId: string, method: string, input: unknown): Promise<unknown>;
    subscribePluginRpc(
      pluginId: string,
      method: string,
      input: unknown,
    ): import("./plugins/runtime-subscription.js").PluginRuntimeSubscription;
    listUsageReports(options?: {
      forceRefresh?: boolean;
      reportIds?: string[];
    }): Promise<UsageReportEntry[]>;
    listLegacyUsage(): Promise<{ fetchedAt: string; providers: ProviderUsage[] }>;
    /** Matches a saved key or sign-in to its usage report; absent on runtimes without it. */
    resolveUsageReference?(
      reference: import("./agent/agent-sdk-types.js").UsageReference,
    ): Promise<string | null>;
  };
  orchestrationSkills?: import("./orchestration-skills/index.js").OrchestrationSkills;
  mcpBaseUrl?: string | null;
  stt: Resolvable<SpeechToTextProvider | null>;
  sttLanguage?: string;
  tts: Resolvable<TextToSpeechProvider | null>;
  speechModels?: SpeechModelsSessionOptions["runtime"];
  terminalManager: TerminalManager | null;
  providerSnapshotManager: ProviderSnapshotManager;
  hubExecutionAgents?: HubExecutionAgents;
  hubRelationships?: HubRelationshipManagement;
  serviceProxy?: ServiceProxySubsystem;
  /** Called when the replay runtime readiness changes so server_info can be re-broadcast. */
  onGitToolsReadinessChanged?(): void;
  gitToolsQualification?: import("../features/workspaces/git-tools/index.js").GitToolsQualification;
  trustedGitReplayRuntime?: import("../features/workspaces/git-replay-runtime/index.js").GitReplayRuntimeDependency["trustedRuntime"];
  scriptRuntimeStore?: WorkspaceScriptRuntimeStore;
  workspaceSetupObservation?: WorkspaceSetupObservation;
  workspaceSetupRuntime?: WorkspaceSetupRuntime;
  /** Shared by every session so an undo from any connection reaches the archive it cancels. */
  workspaceArchiveOperations?: WorkspaceArchiveOperations;
  /** Centralized daemon WorkspaceArchive factory so plugin archive checks plug in at one place. */
  createWorkspaceArchive?: WorkspaceArchiveFactory;
  onBranchChanged?: (
    workspaceId: string,
    oldBranch: string | null,
    newBranch: string | null,
  ) => void;
  getDaemonTcpPort?: () => number | null;
  getDaemonTcpHost?: () => string | null;
  serviceProxyPublicBaseUrl?: string | null;
  resolveScriptHealth?: (workspaceId: string, scriptName: string) => ScriptHealthState | null;
  managedLocalModels?: ExistingOllamaModels;
  sidebarSync?: SidebarSyncHost;
  ownerAccountTransfer?: OwnerAccountTransferHost;
  providerInstallation?: HostProviderInstallation;
  workspaceShare?: WorkspaceShareService;
  teamMemberOwner?: TeamMemberOwner;
  slackAgent?: SlackAgentSessionService;
  skillProposals?: SkillProposalsSessionService;
  channelAgent?: ChannelAgentSessionService;
  a2a?: A2AService;
  externalBots?: ExternalConnectorService;
  cloudCheckpoints?: CloudCheckpointHostPort;
  /** Set only on an Amble Cloud computer; refuses new work while the runtime drains for a stop. */
  cloudRuntimeAdmission?: Pick<
    import("../features/cloud/cloud-runtime/index.js").CloudRuntimeAdmission,
    "enter"
  >;
  semanticSearch?: SemanticSearchToolPort;
  engineeringSourceObservation?: Pick<import("./file-observer/index.js").FileObserver, "subscribe">;
  integrationContext?: import("../features/connections/integration-context/index.js").IntegrationContextService;
  crossHostToolAccess?: CrossHostToolAccess;
  mediaRelay?: Pick<MediaRelayService, "getConfig" | "openSession" | "trickle" | "close"> | null;
  connectedBuild?: ConnectedBuildService;
  nativeDevelopment?: NativeDevelopmentHost;
  /** Paired principal behind this session; set only for admitted remote devices. */
  principalId?: string;
  /** True for paired/external sockets. Local IPC and loopback owner traffic stay false. */
  isRemote?: boolean;
  /** Live lookup of the paired principal; a revoked or unknown principal throws or returns undefined. */
  /** Whether a paired device was admitted as the account this host is signed in to. */
  isHostAccountPrincipal?: (principalId: string) => boolean;
  revalidatePrincipal?: (
    principalId: string,
  ) => { permissions: readonly DaemonPermission[] } | undefined;
  pairedDeviceManagement?: PairedDeviceManagement;
  hostWake?: HostWake;
  lockedHost?: LockedHostService;
  accountTransferTransport?: (source: object) => "local" | "relay" | null;
  /** ADR-0361: chat reactions, for `agent.reactions.*`. */
  messageReactions?: import("../features/agent-session/message-reactions/index.js").MessageReactionsService;
  hostMemory?: import("../features/agent-tools/host-memory/index.js").HostMemory;
  /** The per-chat artifact record, for `agent.artifacts.*`. */
  chatArtifacts?: import("../features/agent-session/chat-artifacts/index.js").ChatArtifactsService;
  /** The preview an agent is driving, for `agent.preview_activity.*`. */
  agentPreviewActivity?: import("../features/app-development/agent-preview-tools/index.js").AgentPreviewActivitySources;
  /** Host-owned desktop control, for `computer.control.*`. */
  computerUse?: import("../features/safety/computer-use/index.js").ComputerUseService;
  // COMPAT(amble-routing): added in v0.1.10, remove after 2027-05-01.
  ambleRouting?: import("../features/routing/amble-routing/index.js").AmbleRoutingService;
  credentialPool?: import("../features/providers/credential-pool/index.js").CredentialPoolService;
  speechSettings?: import("./speech/speech-settings-service.js").SpeechSettingsService;
  mcpOauth?: import("../features/mcp/mcp-oauth/index.js").McpOauthService;
  connectors?: import("../features/connections/connectors/index.js").ConnectorsService;
  managerHost?: import("../features/manager-suite/manager-host/index.js").ManagerHostControl;
  managerPeerHost?: import("../features/manager-suite/manager-peer-host/index.js").ManagerPeerManagementHost;
  agentHistoryCache?: import("../features/agent-tools/agent-history-cache/index.js").AgentHistoryCache;
  managedVoice?: Pick<
    ManagedVoiceRuntime,
    "allowed" | "status" | "onRetire" | "prepare" | "trackDemand"
  >;
  sharedQueue?: SharedPendingQueue;
  videoThumbnails?: import("../features/remote-desktop/video-thumbnails/index.js").VideoThumbnailCache;
  peerRuntime?: PeerRuntime;
  harnessExperiments?: import("../features/providers/harness-experiments/index.js").HarnessExperimentService;
  botPages?: {
    service: import("../features/agent-session/bots/pages/index.js").BotsPagesService;
    authorizeAgent(agentId: string): Promise<boolean>;
  };
  botCapabilities?: BotsSessionServices;
  workspaceManagement?: import("../features/workspaces/workspace-management/index.js").WorkspaceManagementHost;
  connectedCliAgents?: import("../features/providers/connected-cli-agents/index.js").ConnectedCliAgentService;
  /** OAuth client credentials for Connections; loaded from the home directory when omitted. */
  serviceConnectionOAuthClients?: ServiceConnectionOAuthClients;
  workspaceEnvironments?: import("../features/workspaces/workspace-environments/index.js").WorkspaceEnvironmentsHost;
  voice?: {
    turnDetection?: Resolvable<TurnDetectionProvider | null>;
  };
  voiceBridge?: {
    registerVoiceSpeakHandler?: (agentId: string, handler: VoiceSpeakHandler) => void;
    unregisterVoiceSpeakHandler?: (agentId: string) => void;
    registerVoiceCallerContext?: (agentId: string, context: VoiceCallerContext) => void;
    unregisterVoiceCallerContext?: (agentId: string) => void;
  };
  dictation?: {
    finalTimeoutMs?: number;
    stt?: Resolvable<SpeechToTextProvider | null>;
    sttLanguage?: string;
    getSpeechReadiness?: () => SpeechReadinessSnapshot;
  };
  serverId?: string;
  daemonVersion?: string;
  daemonRuntimeConfig?: DaemonRuntimeConfig;
  getSourceLocalEndpoint?: (source: object) => string | undefined;
  isSourceOnRelay?: (source: object | undefined) => boolean;
  getWebSocketRuntimeMetrics?: () => DaemonWebSocketRuntimeDiagnosticSnapshot | null;
  listConnectedClients?: (options?: {
    includeInternal?: boolean;
  }) => import("@getpaseo/protocol/messages").DaemonClientsSnapshot;
  observeConnectedClients?: (listener: () => void) => () => void;
  getPasswordStatus?: () => { configured: boolean; managedByEnv: boolean };
  setDaemonPassword?: (input: {
    password: string | null;
    currentPassword?: string;
  }) => Promise<{ passwordConfigured: boolean; disconnectedSessionCount: number }>;
}

export type SessionLifecycleIntent =
  | {
      type: "shutdown";
      clientId: string;
      requestId: string;
      reason: string;
      keepTerminals: boolean;
    }
  | {
      type: "restart";
      clientId: string;
      requestId: string;
      reason: string;
      keepTerminals: boolean;
    };

function parseClientCapabilities(
  capabilities: Record<string, unknown> | null | undefined,
): ReadonlySet<ClientCapability> {
  if (!capabilities) {
    return new Set();
  }
  const known = new Set<ClientCapability>(Object.values(CLIENT_CAPS));
  const result: ClientCapability[] = [];
  for (const [id, value] of Object.entries(capabilities)) {
    // COMPAT(botsWireNames): a 0.2.3 client advertises the former capability ids.
    const key = currentCapabilityId(id);
    if (value === true && known.has(key as ClientCapability)) {
      result.push(key as ClientCapability);
    }
  }
  return new Set(result);
}

/**
 * A safe cross-host follow-up steers the live worker turn and keeps any pending permission;
 * an ordinary send keeps its interrupt-and-answer behavior.
 */
function resolveCrossHostFollowup(
  message: Extract<SessionInboundMessage, { type: "send_agent_message_request" }>,
) {
  return {
    activeTurnBehavior: message.safeFollowup
      ? ("steer" as const)
      : // The queued paths read the raw value themselves; only a direct send reads this one.
        message.activeTurnBehavior === "queue"
        ? ("interrupt" as const)
        : (message.activeTurnBehavior ?? ("interrupt" as const)),
    taskMode: message.safeFollowup ? ("multitask" as const) : message.taskMode,
    clearPendingPermissions: !message.safeFollowup,
    runOptions: message.safeFollowup ? { multitaskWorkerFollowup: true } : {},
  };
}

function sessionRequestId(message: SessionInboundMessage): string | null {
  if ("requestId" in message && typeof message.requestId === "string") {
    return message.requestId;
  }
  if (
    "payload" in message &&
    typeof message.payload === "object" &&
    message.payload !== null &&
    "requestId" in message.payload &&
    typeof message.payload.requestId === "string"
  ) {
    return message.payload.requestId;
  }
  return null;
}

type RegistryTransition = "created" | "unarchived" | "existing";

interface ArchivedRecordSnapshot {
  archivedAt?: string | null;
}

interface WorkspaceUpdateOptions {
  removedProjectId?: string;
  optimisticStatus?: WorkspaceDescriptorPayload["status"];
}

function resolveDirectorySync(service: DirectorySyncService | undefined): DirectorySyncService {
  return service ?? new DirectorySyncService();
}

function describeRegistryTransition(record: ArchivedRecordSnapshot | null): RegistryTransition {
  if (!record) {
    return "created";
  }
  return record.archivedAt ? "unarchived" : "existing";
}

/**
 * Session represents a single connected client session.
 * It owns all state management, orchestration logic, and message processing.
 * Session has no knowledge of WebSockets - it only emits and receives messages.
 */
function resolveWorkspaceLabelService(
  service: WorkspaceLabelService | undefined,
): WorkspaceLabelService | null {
  return service ?? null;
}

function withInlineImageCount(
  context: FirstAgentContext,
  images: AgentCreateRequest["images"],
): WorkspaceNamingContext {
  return images?.length ? { ...context, imageCount: images.length } : context;
}

function hasInitialCreationPrompt(
  request?: Pick<AgentCreateRequest, "initialPrompt" | "images" | "attachments">,
): boolean {
  return Boolean(
    request &&
    buildAgentPrompt(request.initialPrompt?.trim() ?? "", request.images, request.attachments)
      .length > 0,
  );
}

function workspaceLabelErrorCode(error: unknown): string {
  if (
    error instanceof WorkspaceLabelError ||
    error instanceof WorkspaceLabelStorageUncertainError ||
    error instanceof SessionRequestError
  ) {
    return error.code;
  }
  return "workspace_label_failed";
}

interface ClientActivity {
  deviceType: "web" | "mobile";
  focusedAgentId: string | null;
  focusedTerminalId: string | null;
  lastActivityAt: Date;
  appVisible: boolean;
  appVisibilityChangedAt: Date;
}

/** Requests that finish or cancel work already admitted keep running while a cloud stop drains. */
const CLOUD_COMPLETING_TYPES = new Set([
  "abort_request",
  "cancel_agent_request",
  "kill_terminal_request",
  "agent_permission_response",
  "preview.access.revoke.request",
  "subscription.release.request",
  "fs.file.unsubscribe.request",
  "checkout.file_status.unsubscribe.request",
  "workspace.script.stop.request",
  "hub.management.daemon.permissions.update.request",
  "preview.rtc.engine.ended",
  "preview.rtc.engine.signal",
  "preview.render.engine.result",
  "dictation_stream_cancel",
  "composer.refine.cancel",
  "audio_played",
  "shared_queue_cancel_request",
]);
function CLOUD_COMPLETES_EXISTING_WORK(msg: SessionInboundMessage): boolean {
  return (
    msg.type.endsWith(".response") ||
    msg.type.endsWith(".reply") ||
    msg.type.startsWith("unsubscribe_") ||
    CLOUD_COMPLETING_TYPES.has(msg.type) ||
    (msg.type === "paired.devices.request" &&
      ["revoke", "team-kick", "team-ban"].includes(
        (msg as { operation?: { action?: string } }).operation?.action ?? "",
      ))
  );
}

function resolveAgentSubscriptionSnapshotIds(
  synced: { snapshotAgentIds: Iterable<string> } | null,
  payload: { entries: ReadonlyArray<{ agent: { id: string } }>; pageInfo: { hasMore: boolean } },
  request: { page?: { cursor?: string } },
): Iterable<string> | null {
  if (synced) return synced.snapshotAgentIds;
  if (payload.pageInfo.hasMore || Boolean(request.page?.cursor)) return null;
  return payload.entries.map((entry) => entry.agent.id);
}

// Connections on one daemon share refreshes; independent managers own independent agents.
const pendingAgentRefreshes = new WeakMap<
  AgentManager,
  Map<
    string,
    Promise<{
      snapshot: ManagedAgent;
      reconciled: Awaited<ReturnType<AgentManager["reconcileProviderHistory"]>> | null;
    }>
  >
>();

/** Requests only a person makes; the Chief of Staff's away break counts from the last one. */
const PERSON_ACTIONS = new Set<SessionInboundMessage["type"]>([
  "create_agent_request",
  "send_agent_message_request",
  "agent_permission_response",
  "schedule/create",
  "schedule/update",
  "schedule/resume",
  "schedule/run-once",
]);

interface TimelineSubscription {
  owner: OwnedSubscription;
  agentIds: ReadonlySet<string>;
  /** Chats a message has been sent about on this subscription. */
  sentAgentIds: Set<string>;
}

export class Session {
  private readonly connectedHostSession: ConnectedHostSession | null;
  private readonly tunnelSession: TunnelSession | null;
  private readonly mcpServerSession: McpServerSession | null;
  private routed = false;
  isRouted(): boolean {
    return this.routed;
  }
  getHostSourceId(): string {
    return this.hostSourceId;
  }
  private hostSourceId: string;
  setHostSource(sourceId: string): void {
    this.hostSourceId = sourceId;
    this.connectedHostSession?.setSource(sourceId);
  }
  setRouted(routed: boolean): void {
    this.routed = routed;
  }
  private readonly imageValidation = new AbortController();
  readonly delivery = new SessionDelivery(
    (source, message) => {
      if (message.type === "sidebar.sync.exchange.response" && !this.allowsSidebarSync()) return;
      if (!this.authorization.allowsOutbound(message)) return;
      const action = appActionCapability(message.type);
      if (action !== null && !this.allowsAppAction(action)) return;
      if (this.onMessageToSource) return this.onMessageToSource(source, message);
      this.onMessage(message);
    },
    (source, frame) => {
      if (this.onBinaryMessageToSource) {
        return this.onBinaryMessageToSource(source, frame);
      } else this.emitBinary(frame);
    },
    (source, message) => this.adaptMessageForClient(message, source),
    (request, message) =>
      this.sessionLogger.warn(
        {
          requestType: request.type,
          messageType: message.type,
          status: message.type === "status" ? message.payload.status : undefined,
        },
        "Unrecognized reply contract; application delivery denied",
      ),
  );
  private readonly browserToolsBroker: SessionOptions["browserToolsBroker"];
  private readonly createNetworkTunnelTicket: SessionOptions["createNetworkTunnelTicket"];
  private readonly clientId: string;
  private readonly authorization: SessionAuthorization;
  private appVersion: string | null;
  private clientCapabilities: ReadonlySet<ClientCapability>;
  private readonly sessionId: string;
  private readonly onMessage: (msg: SessionOutboundMessage) => void;
  private readonly onMessageToSource:
    | ((source: object, msg: SessionOutboundMessage) => void | Promise<void>)
    | null;
  private readonly onBinaryMessage: ((frame: Uint8Array) => void) | null;
  private readonly onBinaryMessageToSource:
    | ((source: object, frame: Uint8Array) => Promise<void>)
    | null;
  private readonly getTransportBufferedAmount: (source?: object) => number | null;
  private readonly onLifecycleIntent: ((intent: SessionLifecycleIntent) => void) | null;
  private readonly onWorkspaceArchiveUpdate: SessionOptions["publishWorkspaceArchiveUpdates"];
  private readonly onWorkspaceRecovered:
    | ((workspace: PersistedWorkspaceRecord) => Promise<void>)
    | null;
  private readonly sessionLogger: pino.Logger;
  private readonly paseoHome: string;
  private readonly projectIconStore: ProjectIconStore;
  private readonly projectIcons: ProjectIconReader;
  private readonly worktreesRoot: string | undefined;
  private readonly daemonState: DaemonStateGuard;
  private readonly rewindInitiators = new Map<string, object | undefined>();

  private agentManager: AgentManager;
  private readonly agentStorage: AgentStorage;
  private readonly projectRegistry: ProjectRegistry;
  private readonly workspaceRegistry: WorkspaceRegistry;
  private readonly languageServices: LanguageServices | undefined;
  private readonly languageClientKey = uuidv4();
  private readonly agentDirectory: AgentDirectory;
  private readonly directorySync: DirectorySyncService;
  private readonly filesystem: SessionFileSystem;
  private readonly github: ForgeService;
  private readonly renameCurrentBranch: typeof renameCurrentBranchDefault;
  private readonly workspaceGitService: WorkspaceGitService;
  private readonly workspaceRuntimeStore: WorkspaceRuntimeStore;
  private readonly workspaceAutoName: WorkspaceAutoName;
  private readonly gitMutation: GitMutationService;
  private readonly workspaceProvisioning: WorkspaceProvisioningService;
  private readonly workspaceRecovery: WorkspaceRecoveryService;
  private workspaceBaseBranch: WorkspaceBaseBranchService | undefined;
  private readonly daemonConfigStore: DaemonConfigStore;
  private readonly sharedConfiguration: SharedConfigurationService;
  private readonly pushNotifications: PushNotifications;
  private readonly voipRing: VoipRingService | undefined;
  private readonly pluginRuntime: SessionOptions["pluginRuntime"];
  // What worktree setup and teardown commands run through: the plugins' hooks, or none.
  private get commandLifecycle(): NonNullable<SessionOptions["pluginRuntime"]> | null {
    return this.pluginRuntime ?? null;
  }
  private readonly orchestrationSkills: SessionOptions["orchestrationSkills"];
  private readonly engineeringSourceObservation: SessionOptions["engineeringSourceObservation"];
  private readonly integrationContext: SessionOptions["integrationContext"];
  private readonly crossHostToolAccess: CrossHostToolAccess;
  private readonly engineeringServerId: string | undefined;
  private readonly semanticSearchPort: SemanticSearchToolPort | undefined;
  private engineeringWorkbenchInstance?: EngineeringWorkbench;
  private unsubscribeAgentEvents: (() => void) | null = null;
  private unsubscribeProjectMutations: (() => void) | null = null;
  private unsubscribePluginChanges: (() => void) | null = null;
  private unsubscribeUsageReports: (() => void) | null = null;
  private unsubscribeWorkspaceMutations: (() => void) | null = null;
  private unsubscribeBeforeWorkspacePublish: (() => void) | null = null;
  private registryMutationQueue: Promise<void> = Promise.resolve();
  private projectUpdateQueue: Promise<void> = Promise.resolve();
  private isCleanedUp = false;
  private managedWorktreeListing: ReturnType<typeof listManagedWorktreesForSettings> | null = null;
  private worktreeRetentionTrigger: ReturnType<typeof createWorktreeRetentionTrigger> | null = null;
  private gitToolsGeneration = 0;

  /**
   * Legacy checkout mutations (commit, merge, pull, push, stash, branch changes) wait for the
   * same per-repository lease the native git tools hold. User actions need workspace.write; an
   * internal or Hub creation (`creation`) may also run with workspace.manage or hub.execute.
   * Authority is checked again once the lease is granted, so a permission revoked while the
   * action was queued denies it before any write.
   */
  private withAuthorizedGitMutation<T>(
    cwd: string,
    action: () => Promise<T>,
    creation = false,
  ): Promise<T> {
    const generation = this.gitToolsGeneration;
    let requestSignal: AbortSignal | undefined;
    try {
      requestSignal = this.delivery.requestSignal;
    } catch {
      /* Trusted internal creation has no source. */
    }
    const allowed = () =>
      generation === this.gitToolsGeneration &&
      !this.isCleanedUp &&
      !requestSignal?.aborted &&
      (this.authorization.allowsPermission("workspace.write") ||
        (creation &&
          (this.authorization.allowsPermission("workspace.manage") ||
            this.authorization.allowsPermission("hub.execute"))));
    if (!allowed()) return Promise.reject(new Error("GIT_TOOLS_DENIED"));
    return runGitRepositoryMutation(cwd, async () => {
      if (!allowed()) throw new Error("GIT_TOOLS_DENIED");
      return action();
    });
  }
  /**
   * A remote session may use a provider only when its account-sharing policy allows it:
   * a local-only provider (a personal code-plan account) is never offered, and an account
   * provider needs the host's setup authority. Local sessions are unaffected.
   */
  private allowsRemoteProvider(provider: string, initializing = false): boolean {
    if (!this.isRemote) return true;
    try {
      const definition =
        this.providerSnapshotManager.getAgentManagerProviderState().providerDefinitions[provider];
      // A provider not listed yet is held to the owner-only rule, as the turn check does. An
      // initialization still refuses it: a removed profile must not start from a retained client.
      if (!definition) return !initializing && this.authorizeProviderSetup();
      // A Hub execution owns the host run it was granted; the same exception the turn check makes.
      if (
        this.hubExecutionController !== null &&
        this.authorization.allowsPermission("hub.execute")
      )
        return true;
      const policy = providerAccountSharingPolicy(provider, definition);
      if (policy === "local-only") return false;
      return policy === "lendable" || this.authorizeProviderSetup();
    } catch {
      return false;
    }
  }

  private assertRemoteProviderAllowed(provider: string, initializing = false): void {
    if (!this.allowsRemoteProvider(provider, initializing)) throw new Error("REMOTE_MODEL_DENIED");
  }

  private remoteProviderCatalogAuthorization(): ((provider: string) => boolean) | undefined {
    return this.isRemote ? (provider) => this.allowsRemoteProvider(provider) : undefined;
  }

  /** Re-checked by the manager at each native initialization, after every await. */
  private remoteProviderInitializationAdmission(): AgentInitializationAdmission | undefined {
    if (!this.isRemote) return undefined;
    return {
      assertCurrent: ({ config, launchConfig }) => {
        if (this.isCleanedUp) throw new Error("REMOTE_MODEL_DENIED");
        this.assertRemoteProviderAllowed(config.provider, true);
        this.assertRemoteProviderAllowed(launchConfig.provider, true);
      },
    };
  }

  /** A remote turn needs its sender's current access to the chat's provider. Local is unaffected. */
  private assertRemoteTurnAllowed(provider: string | undefined): void {
    if (!this.isRemote) return;
    assertRemoteTurnAuthority({
      provider,
      definition: (id) =>
        this.providerSnapshotManager.getAgentManagerProviderState().providerDefinitions[id],
      principalId: this.principalId,
      revalidate: (principalId) => this.savedGrant(principalId),
      admittedToManage: !this.viewerDesktop && this.authorization.allowsPermission("daemon.manage"),
      hubExecution:
        this.hubExecutionController !== null && this.authorization.allowsPermission("hub.execute"),
      onDenied: (reason) =>
        this.sessionLogger.warn({ ...reason, principalId: this.principalId }, "Remote turn denied"),
    });
  }

  /** Checked when a remote message arrives, before it can load, queue for or reach a chat. */
  private async assertRemoteMessageAllowed(agentId: string): Promise<void> {
    if (!this.isRemote) return;
    const live = this.agentManager.getAgent(agentId);
    this.assertRemoteTurnAllowed(
      live ? live.config.provider : (await this.agentStorage.get(agentId))?.provider,
    );
  }

  /** A paired device without the connected accounts stays out of chats that have them. */
  private async assertDeviceMaySpeakInto(agentId: string): Promise<void> {
    const sender = this.pairedDeviceStamp();
    if (sender) await this.agentManager.assertMaySpeakInto?.([sender], agentId);
  }

  /** What `assertRemoteMessageAllowed` checks, for requests that put words into the chat. */
  private async assertRemotePromptAllowed(agentId: string): Promise<void> {
    await this.assertRemoteMessageAllowed(agentId);
    await this.assertDeviceMaySpeakInto(agentId);
  }

  /** Checked again at each turn start, so a retry or switch cannot outlive the sender's access. */
  private remoteTurnRunOptions(agentId: string, routingEntryBlocked: boolean): AgentRunOptions {
    if (!this.isRemote) return { routingEntryBlocked };
    return {
      routingEntryBlocked,
      assertCanRun: () => {
        this.assertRemoteTurnAllowed(this.agentManager.getAgent(agentId)?.config.provider);
        const sender = this.pairedDeviceStamp();
        if (sender) this.agentManager.assertMaySpeakIntoLoaded?.([sender], agentId);
      },
      // Restart recovery rechecks a paired sender; the host's own credential is not a pairing.
      ...(isLocalOwnerPrincipalId(this.principalId)
        ? { durableLocalOwner: true as const }
        : { restartPrincipalId: this.principalId }),
    };
  }

  /** Marks a turn a person at this computer started, for tools that only the owner may use. */
  private localOwnerRequest(person: boolean): { localOwnerRequest?: true } {
    return person &&
      !this.isRemote &&
      this.principalId === "owner" &&
      !this.viewerDesktop &&
      this.authorization.allowsPermission("daemon.manage")
      ? { localOwnerRequest: true }
      : {};
  }

  /** Marks words written with owner authority: the only ones learned from. */
  private ownerMessage(person: boolean): { ownerMessage?: true } {
    return person &&
      this.allowsAppAction("publish") &&
      this.authorization.allowsPermission("daemon.manage")
      ? { ownerMessage: true }
      : {};
  }

  /** A request carried on after a switch is held to what a message from this person would be. */
  private cutOffTurnRunOptions(agentId: string): AgentRunOptions {
    return {
      ...this.remoteTurnRunOptions(agentId, !this.isRoutingEntryOwner()),
      initializationAdmission: this.remoteProviderInitializationAdmission(),
    };
  }

  /** Owner-only: this computer's own authority, plus the remote-access Models switch. */
  private createRemoteModelsSession(
    daemonConfigStore: SessionOptions["daemonConfigStore"],
    options: SessionOptions,
    providerSnapshotManager: SessionOptions["providerSnapshotManager"],
  ): RemoteModelsSession {
    const authorizedRemoteModelSource = () => {
      try {
        return (
          this.authorizeProviderSetup() &&
          (!this.isRemote ||
            allowsHostCapability(
              this.daemonConfigStore.get().features?.remoteAccess,
              "models",
              "owner",
            ))
        );
      } catch {
        return false;
      }
    };
    return new RemoteModelsSession({
      delivery: this.delivery,
      providers: providerSnapshotManager,
      store: daemonConfigStore,
      authorizedSource: authorizedRemoteModelSource,
      authorizedBorrowing: () => this.crossHostToolAccess.allows(),
      authorizedExecution: authorizedRemoteModelSource,
      ownerPrincipalId: this.isRemote ? options.principalId : undefined,
      supportsLimitReached: (source) =>
        source
          ? this.supportsForSource(CLIENT_CAPS.remoteModelLimitReached, source)
          : this.supports(CLIENT_CAPS.remoteModelLimitReached),
      emit: (message) => this.emit(message),
      reportSourceFailure: ({ code, stage, reason }) =>
        this.sessionLogger.warn(
          { code, stage, ...(reason ? { reason } : {}) },
          "remote_model_source_failed",
        ),
    });
  }

  private createSessionAgentAuthority(provider: string) {
    return {
      initializationAdmission: this.remoteProviderInitializationAdmission(),
      owner: this.pairedDeviceStamp(),
      assertCanRun: () => this.assertRemoteProviderAllowed(provider),
    };
  }

  /**
   * Chats created by a paired device record it. This computer's own chats record no owner, so
   * nothing has to look the local owner up among pairings.
   */
  private pairedDeviceStamp(): { kind: "device"; principalId: string } | undefined {
    const principalId = this.principalId;
    if (!this.isRemote || this.viewerDesktop || !principalId) return undefined;
    if (isLocalOwnerPrincipalId(principalId)) return undefined;
    try {
      return this.revalidatePrincipal?.(principalId) ? { kind: "device", principalId } : undefined;
    } catch {
      return undefined; // Not a pairing on this computer.
    }
  }

  private async assertRemoteCreateAdmission(provider: string, _workspaceId: string): Promise<void> {
    this.assertRemoteProviderAllowed(provider);
  }

  /** Guard for changes that act on a chat's current provider without a new initialization. */
  private assertAgentProviderAllowed(agentId: string): void {
    if (!this.isRemote) return;
    const provider = this.agentManager.getAgent(agentId)?.config.provider;
    if (provider) this.assertRemoteProviderAllowed(provider);
  }

  private async renameGitProtectedCurrentBranch(cwd: string, branch: string) {
    const context = (await resolveManagedWorkspaceScopeAsync(cwd, this.paseoHome))
      ? { paseoHome: this.paseoHome, worktreesRoot: this.worktreesRoot }
      : undefined;
    const admission: Parameters<typeof renameCurrentBranchDefault>[2] =
      this.gitToolsQualification?.projectGitPolicy === true
        ? async (previousBranch: string, repositoryCwd: string) => {
            const workspaceId = await this.findWorkspaceIdForCwd(cwd);
            if (!workspaceId) throw new Error("GIT_TOOLS_WORKSPACE_UNAVAILABLE");
            return this.gitToolsSession.prepareLocalBranchRename(
              workspaceId,
              previousBranch,
              branch,
              repositoryCwd,
            );
          }
        : undefined;
    if (!context) return this.renameCurrentBranch(cwd, branch, admission);
    return admission
      ? this.renameCurrentBranch(cwd, branch, admission, context)
      : this.renameCurrentBranch(cwd, branch, context);
  }

  private scheduleGitWorktreeAutoName(
    input: Parameters<WorkspaceAutoName["scheduleForWorktree"]>[0] & {
      firstAgentSelection?: FirstAgentSelection;
    },
  ) {
    this.workspaceAutoName.scheduleForWorktree(input, {
      currentSelection: this.getFocusedOrFallbackAgentSelectionForCwd(
        input.workspace.cwd,
        input.firstAgentSelection,
      ),
      renameCurrentBranch:
        this.gitToolsQualification?.projectGitPolicy === true
          ? (_cwd, branch) =>
              this.withAuthorizedGitMutation(input.workspace.cwd, () =>
                this.renameGitProtectedCurrentBranch(input.workspace.cwd, branch),
              )
          : undefined,
    });
  }

  /**
   * Fingerprint of everything the Git tools' authority depends on. A change retires the handler
   * built under the previous value (see `refreshGitToolsAuthority`).
   */
  private gitAuthorityFingerprint(): string {
    let principal: unknown;
    try {
      principal =
        this.isRemote && this.principalId
          ? this.revalidatePrincipal?.(this.principalId)
          : undefined;
    } catch {
      principal = null;
    }
    return JSON.stringify({
      permissions: this.authorization
        .listPermissions()
        .filter((p) =>
          ["workspace.write", "workspace.manage", "hub.execute", "daemon.manage"].includes(p),
        )
        .sort(),
      principal,
      owner: this.allowsOwnerAccountTransfer(),
    });
  }

  private createGitToolsHandler(): ReturnType<typeof createGitToolsSessionHandler> {
    const generation = ++this.gitToolsGeneration;
    this.gitToolsAuthority = this.gitAuthorityFingerprint();
    return createGitToolsSessionHandler({
      qualification: this.gitToolsQualification,
      worktreeLifecycle: createWorktreeLifecycle({
        projects: this.projectRegistry,
        workspaces: this.workspaceRegistry,
        active: () => this.gitReplayAuthorityCurrent(generation),
      }),
      submoduleLifecycle: createSubmoduleLifecycle({
        projects: this.projectRegistry,
        workspaces: this.workspaceRegistry,
        active: () => this.gitReplayAuthorityCurrent(generation),
      }),
      remoteProtectionStore: this.createGitRemoteProtectionStore(generation),
      remoteTagProtectionStore: this.createGitRemoteTagProtectionStore(generation),
      settingsLifecycle:
        this.gitToolsQualification?.repositorySettings === true
          ? createGitSettingsLifecycle({
              projects: this.projectRegistry,
              workspaces: this.workspaceRegistry,
              active: () => this.gitReplayAuthorityCurrent(generation),
            })
          : undefined,
      projectPolicyStore:
        this.gitToolsQualification?.projectGitPolicy === true
          ? createProjectGitPolicyStore({
              projects: this.projectRegistry,
              workspaces: this.workspaceRegistry,
              active: () => this.gitReplayAuthorityCurrent(generation),
              owner: () => this.allowsOwnerAccountTransfer(),
            })
          : undefined,
      replayHome: this.paseoHome,
      trustedReplayRuntime: this.trustedGitReplayRuntime,
      authorizeRuntime: async () => this.gitReplayAuthorityCurrent(generation),
      runtimeReadinessChanged: () => {
        if (generation === this.gitToolsGeneration && !this.isCleanedUp) {
          this.gitToolsReadinessGeneration = generation;
          this.onGitToolsReadinessChanged?.();
        }
      },
      canManageNetwork: async () => this.allowsOwnerAccountTransfer(),
      emit: (message) => {
        if (generation !== this.gitToolsGeneration && message.type !== "rpc_error") {
          this.emit({
            type: "rpc_error",
            payload: {
              requestId: message.payload.requestId,
              code: "GIT_TOOLS_DENIED",
              error: "GIT_TOOLS_DENIED",
            },
          });
          return;
        }
        this.emit(message);
      },
      authorize: async (workspaceId) => {
        if (this.isCleanedUp || !this.authorization.allowsPermission("workspace.write"))
          return false;
        return this.authorizedNativePreviewWorkspace(workspaceId);
      },
      resolveWorkspace: async (workspaceId) => {
        const workspace = await this.workspaceRegistry.get(workspaceId);
        const project =
          workspace?.projectId && (await this.projectRegistry.get(workspace.projectId));
        return workspace && project
          ? {
              cwd: workspace.cwd,
              repositoryRoot: project.rootPath,
              worktreeRoot: workspace.worktreeRoot,
            }
          : null;
      },
      registeredWorktrees: (workspaceId) => this.registeredGitWorktrees(workspaceId, generation),
      invalidate: async (cwd) => {
        if (generation !== this.gitToolsGeneration || this.isCleanedUp) return;
        this.workspaceGitService.invalidateForge(cwd);
        await this.workspaceGitService.getSnapshot(cwd, {
          force: true,
          includeForge: true,
          reason: "git-tools",
        });
        if (generation !== this.gitToolsGeneration || this.isCleanedUp) return;
        this.gitToolsDiffRefresh(cwd);
        await this.emitWorkspaceUpdateForCwd(cwd);
      },
    });
  }

  private async registeredGitWorktrees(
    workspaceId: string,
    generation: number,
  ): Promise<Awaited<ReturnType<NonNullable<GitToolsPorts["registeredWorktrees"]>>>> {
    if (!this.gitReplayAuthorityCurrent(generation)) throw new Error("GIT_TOOLS_DENIED");
    const source = await this.workspaceRegistry.get(workspaceId);
    if (!source || source.archivedAt) throw new Error("GIT_TOOLS_WORKSPACE_UNAVAILABLE");
    const rows = [];
    for (const workspace of await this.workspaceRegistry.listAll()) {
      if (workspace.projectId !== source.projectId || workspace.archivedAt) continue;
      if (!this.gitReplayAuthorityCurrent(generation)) throw new Error("GIT_TOOLS_DENIED");
      if (rows.length >= 1000) throw new Error("GIT_TOOLS_OUTPUT_LIMIT");
      const ownership = await isPaseoOwnedWorktreeCwd(workspace.cwd, {
        paseoHome: this.paseoHome,
        worktreesRoot: this.worktreesRoot,
        knownGitCommonDir: null,
      });
      if (!this.gitReplayAuthorityCurrent(generation)) throw new Error("GIT_TOOLS_DENIED");
      rows.push({
        workspaceId: workspace.workspaceId,
        cwd: workspace.cwd,
        name: resolveWorkspaceDisplayName(workspace),
        managed: ownership.allowed,
      });
    }
    if (!this.gitReplayAuthorityCurrent(generation)) throw new Error("GIT_TOOLS_DENIED");
    return rows;
  }

  /** A paired session whose principal can no longer be revalidated has no Git authority. */
  private gitPrincipalCurrent(): boolean {
    if (!this.isRemote || !this.principalId) return true;
    try {
      return !!this.revalidatePrincipal?.(this.principalId);
    } catch {
      return false;
    }
  }

  private gitReplayAuthorityCurrent(generation: number): boolean {
    return (
      generation === this.gitToolsGeneration &&
      this.gitPrincipalCurrent() &&
      !this.isCleanedUp &&
      !this.viewerDesktop &&
      this.authorization.allowsPermission("workspace.write") &&
      this.gitToolsAuthority === this.gitAuthorityFingerprint()
    );
  }

  public gitToolsReplayRuntimeAvailable(): boolean {
    return (
      this.gitToolsReadinessGeneration === this.gitToolsGeneration &&
      this.gitReplayAuthorityCurrent(this.gitToolsGeneration) &&
      this.gitToolsSession.replayRuntimeAvailable()
    );
  }

  private gitToolsRemotePolicyStoreAvailable(): boolean {
    return (
      this.gitReplayAuthorityCurrent(this.gitToolsGeneration) &&
      this.allowsOwnerAccountTransfer() &&
      !!this.projectRegistry.readRemoteProtection &&
      !!this.projectRegistry.compareAndSetRemoteProtection &&
      !!this.projectRegistry.subscribeToMutations &&
      !!this.workspaceRegistry.subscribeToMutations
    );
  }

  public gitToolsRemoteBranchCleanupAvailable(): boolean {
    return (
      this.gitToolsQualification?.remoteBranchCleanup === true &&
      this.gitToolsRemotePolicyStoreAvailable()
    );
  }

  public gitToolsWorktreeArchiveManagementAvailable(): boolean {
    return (
      this.gitToolsQualification?.worktreeArchiveManagement === true &&
      this.gitReplayAuthorityCurrent(this.gitToolsGeneration) &&
      !!this.gitToolsSession.captureWorktreeSource &&
      this.allowsOwnerAccountTransfer()
    );
  }

  public gitToolsRemoteBranchDeletionAvailable(): boolean {
    return (
      this.gitToolsQualification?.remoteBranchDeletion === true &&
      this.gitToolsRemotePolicyStoreAvailable()
    );
  }

  public gitToolsRepositorySettingsAvailable(): boolean {
    return (
      this.gitToolsQualification?.repositorySettings === true &&
      this.gitReplayAuthorityCurrent(this.gitToolsGeneration) &&
      !!this.projectRegistry.subscribeToMutations &&
      !!this.workspaceRegistry.subscribeToMutations
    );
  }

  public gitToolsProjectGitPolicyAvailable(): boolean {
    return (
      this.gitToolsQualification?.projectGitPolicy === true &&
      this.gitReplayAuthorityCurrent(this.gitToolsGeneration) &&
      this.allowsOwnerAccountTransfer() &&
      !!this.projectRegistry.readGitPolicy &&
      !!this.projectRegistry.compareAndSetGitPolicy &&
      !!this.projectRegistry.subscribeToMutations &&
      !!this.workspaceRegistry.subscribeToMutations
    );
  }

  public gitToolsRemoteProtectionAvailable(): boolean {
    return (
      this.gitToolsQualification?.remoteProtection === true &&
      this.gitToolsRemotePolicyStoreAvailable()
    );
  }

  private createGitRemoteProtectionStore(generation: number) {
    if (
      (this.gitToolsQualification?.remoteProtection !== true &&
        this.gitToolsQualification?.remoteBranchDeletion !== true &&
        this.gitToolsQualification?.remoteBranchCleanup !== true) ||
      !this.allowsOwnerAccountTransfer()
    )
      return undefined;
    return createRemoteProtectionStore({
      projects: this.projectRegistry,
      workspaces: this.workspaceRegistry,
      active: () => this.gitReplayAuthorityCurrent(generation),
      owner: () => this.allowsOwnerAccountTransfer(),
    });
  }

  private createGitRemoteTagProtectionStore(generation: number) {
    if (
      (this.gitToolsQualification?.remoteTagProtection !== true &&
        this.gitToolsQualification?.remoteTagDeletion !== true) ||
      !this.allowsOwnerAccountTransfer()
    )
      return undefined;
    return createRemoteTagProtectionStore({
      projects: this.projectRegistry,
      workspaces: this.workspaceRegistry,
      active: () => this.gitReplayAuthorityCurrent(generation),
      owner: () => this.allowsOwnerAccountTransfer(),
    });
  }

  public gitToolsRemoteTagProtectionAvailable(): boolean {
    return (
      this.gitToolsQualification?.remoteTagProtection === true &&
      this.gitToolsRemoteTagPolicyStoreAvailable()
    );
  }

  public gitToolsRemoteTagDeletionAvailable(): boolean {
    return (
      this.gitToolsQualification?.remoteTagDeletion === true &&
      this.gitToolsRemoteTagPolicyStoreAvailable()
    );
  }

  private gitToolsRemoteTagPolicyStoreAvailable(): boolean {
    return (
      this.gitReplayAuthorityCurrent(this.gitToolsGeneration) &&
      this.allowsOwnerAccountTransfer() &&
      !!this.projectRegistry.readRemoteTagProtection &&
      !!this.projectRegistry.compareAndSetRemoteTagProtection &&
      !!this.projectRegistry.subscribeToMutations &&
      !!this.workspaceRegistry.subscribeToMutations
    );
  }

  private refreshGitToolsAuthority(): void {
    if (this.gitToolsAuthority === this.gitAuthorityFingerprint()) return;
    const retired = this.gitToolsSession;
    void retired
      .dispose()
      .catch(() =>
        this.sessionLogger.warn(
          { code: "GIT_TOOLS_CLEANUP_UNCONFIRMED" },
          "Git feature cleanup could not be confirmed",
        ),
      );
    this.gitToolsSession = this.createGitToolsHandler();
    void this.gitToolsSession.refreshReplayReadiness();
  }

  private applyGitToolsPermissions(): void {
    this.refreshGitToolsAuthority();
    if (!this.allowsOwnerAccountTransfer()) this.gitToolsSession.revokeNetwork();
    if (!this.authorization.allowsPermission("workspace.write"))
      void this.gitToolsSession
        .dispose()
        .catch(() =>
          this.sessionLogger.warn(
            { code: "GIT_TOOLS_CLEANUP_UNCONFIRMED" },
            "Git feature cleanup could not be confirmed",
          ),
        );
  }

  private gitToolsSession: ReturnType<typeof createGitToolsSessionHandler>;
  private gitToolsAuthority = "";
  private gitToolsReadinessGeneration = 0;
  private readonly onGitToolsReadinessChanged?: SessionOptions["onGitToolsReadinessChanged"];
  private readonly trustedGitReplayRuntime?: SessionOptions["trustedGitReplayRuntime"];
  private readonly gitToolsQualification: SessionOptions["gitToolsQualification"];
  private readonly gitToolsDiffRefresh: (cwd: string) => void;
  private readonly timelineSubscriptions = new Map<string, TimelineSubscription>();
  private readonly clientSources = new Map<
    object,
    {
      capabilities: ReadonlySet<ClientCapability>;
      appVersion: string | null;
      activity: ClientActivity | null;
      pushToken: string | null;
      /** PushKit token for incoming calls, when the phone sent one. */
      voipToken?: string | null;
      workspaceNotificationMutes?: import("@getpaseo/protocol/workspace-notifications").WorkspaceNotificationMutes;
      agentNotificationMutes?: import("@getpaseo/protocol/agent-notifications").AgentNotificationMutes;
      // Amble notification modes (Mine / All / Off), sent with registration and heartbeats.
      notificationMode?: import("@getpaseo/protocol/agent-attention-notification").NotificationMode;
      appBadge?: import("@getpaseo/protocol/app-badge").PushAppBadge;
      notificationSound?: import("@getpaseo/protocol/notification-sound").NotificationSoundId;
    }
  >();
  private unsubscribeTerminalWorkspaceContributionEvents: (() => void) | null = null;
  private unsubscribeProjectConfigChanges: (() => void) | null = null;
  private readonly agentUpdates: AgentUpdatesService;
  // Per-workspace hold counts for close_items_request: enqueueWorkspaceUpdates drains
  // immediately on the first agent completion, so holding only the target workspaces stops
  // mid-batch flushes while letting unrelated workspaces and in-batch archive hooks proceed.
  private readonly heldWorkspaceUpdateCounts = new Map<string, number>();
  private readonly heldWorkspaceUpdatesPending = new Set<string>();
  private readonly workspaceUpdatesSubscriptions = new Map<
    string,
    WorkspaceUpdatesSubscriptionState
  >();
  private readonly workspaceLabelService: WorkspaceLabelService | null;
  private readonly workspaceEnvironmentsSession: WorkspaceEnvironmentsSessionHandler;
  private readonly ambleRoutingSession: AmbleRoutingSession;
  private readonly credentialPoolPort: CredentialPoolSessionPort;
  private readonly hostSettings: HostSettingsSession;
  private readonly serviceConnections: ServiceConnectionsService;
  private readonly sharedQueueSession: SharedQueueSession;
  private screenAskSession?: ScreenAskSession;
  private readonly peerSession: PeerSession;
  private readonly connectedCliSession: ConnectedCliSession;
  private readonly backgroundProcessSession: BackgroundProcessSession;
  private readonly computerUse: SessionOptions["computerUse"];
  private readonly computerControlSession: ComputerControlSession;
  private readonly agentPreviewActivitySession: AgentPreviewActivitySession;
  private readonly messageReactionsSession: MessageReactionsSession;
  private readonly formDraftsSession: FormDraftsSession;
  private readonly watchCallsSession: WatchCallsSession;
  private readonly chatShellSession: ChatShellSession;
  private readonly hostMemorySession: HostMemorySession;
  private readonly chatArtifactsSession: ChatArtifactsSession;
  private readonly sidebarSync: SessionOptions["sidebarSync"];
  private readonly ownerAccountTransferHost?: OwnerAccountTransferHost;
  private readonly providerInstallation?: HostProviderInstallation;
  private readonly providerInstallOwner = uuidv4();
  private readonly providerInstallSession: ProviderInstallSession;
  private readonly mediaRelay: SessionOptions["mediaRelay"];
  private readonly streamControlPlane: SessionOptions["streamControlPlane"];
  private readonly streamEngineRegistry: SessionOptions["streamEngineRegistry"];
  private readonly previewRtcSession: PreviewRtcSession;
  private readonly streamSession: StreamSession;
  private readonly wholeDesktop: DesktopSessionController;
  private readonly desktopRelayAllowed: SessionOptions["desktopRelayAllowed"];
  private readonly desktopIsRemote: SessionOptions["desktopIsRemote"];
  private readonly desktopTimeMetered: SessionOptions["desktopTimeMetered"];
  private readonly remoteViewingRoute: SessionOptions["remoteViewingRoute"];
  private readonly remoteAccessTime: SessionOptions["remoteAccessTime"];
  /** Viewer signal sinks bound per stream session this client opened. */
  private readonly viewerDesktop: boolean;
  /** Retired Developer access policy; never set in this build, so it never grants authority. */
  private readonly developerPolicy: unknown = undefined;
  private readonly storeSubmissionSession: StoreSubmissionSession;
  private readonly localPublishSession: LocalPublishSession;
  private readonly viewerAppSession: ViewerAppSession;
  private readonly previewAccessSession: PreviewAccessSession;
  private readonly nativePreviewSession: NativePreviewControlSession;
  private readonly appIdle?: AppIdleRegistry;
  private readonly principalId: string | undefined;
  private readonly isRemote: boolean;
  private readonly revalidatePrincipal: SessionOptions["revalidatePrincipal"];
  private readonly isHostAccountPrincipal: SessionOptions["isHostAccountPrincipal"];
  private readonly hostWake: HostWake | undefined;
  private readonly lockedHost: LockedHostService | undefined;
  private readonly pairedDeviceSession: PairedDeviceSession;
  private readonly workspaceShareSession: ReturnType<typeof createWorkspaceShareSessionHandler>;
  private readonly teamMemberSession: ReturnType<typeof createTeamMemberSessionHandler>;
  private readonly slackAgentSession: ReturnType<typeof createSlackAgentSessionHandler>;
  private readonly skillProposalsSession: ReturnType<typeof createSkillProposalsSessionHandler>;
  private readonly channelAgentSession: ReturnType<typeof createChannelAgentSessionHandler>;
  private readonly a2aSession: ReturnType<typeof createA2ASessionHandler>;
  private readonly externalBotsSession: ReturnType<typeof createExternalBotsSessionHandler>;
  private readonly agentAssistance: ReturnType<typeof createAgentAssistanceSession>;
  private readonly accountTransferTransport?: SessionOptions["accountTransferTransport"];
  private readonly ownerAccountTransferSessions = new Map<object, OwnerAccountTransferSession>();
  private readonly temporaryContainersSession: TemporaryContainersSession;
  private readonly localModelSession: LocalModelSession;
  private readonly remoteModelsSession: RemoteModelsSession;
  private readonly workOnThisComputerSession: WorkOnThisComputerSession | null;
  private readonly workspaceManagementHost?: SessionOptions["workspaceManagement"];
  private workspaceManagementSession?: ReturnType<typeof createWorkspaceManagementSession>;
  private readonly botPages: SessionOptions["botPages"];
  private readonly scheduleService: SessionOptions["scheduleService"];
  private readonly botCapabilities: SessionOptions["botCapabilities"];
  private readonly botsCreation: ReturnType<typeof createBotsCreationStep>;
  private readonly botSession: ReturnType<typeof createBotsSessionHandler>;
  private readonly harnessExperimentSession: HarnessExperimentSession;
  private readonly harnessExperiments?: SessionOptions["harnessExperiments"];
  /** Aborted whenever authority changes, so a held experiment binding stops being current. */
  private harnessLifetime = new AbortController();
  private readonly aiGatewaySession: AiGatewaySession;
  private readonly modelDiscoverySession: ModelDiscoverySession;
  private readonly eventSubscriptions = new Map<
    string,
    { owner: OwnedSubscription; events: Set<SessionEventSubscription>; notifications: boolean }
  >();
  private readonly terminalManager: TerminalManager | null;
  private readonly providerSnapshotManager: ProviderSnapshotManager;
  private readonly tunnelManager: TunnelManager | null;
  private readonly serviceProxy: ServiceProxySubsystem | null;
  private readonly serviceProxyPublicBaseUrl: string | null;
  private readonly scriptRuntimeStore: WorkspaceScriptRuntimeStore | null;
  private readonly getDaemonTcpPort: (() => number | null) | null;
  private readonly getDaemonTcpHost: (() => string | null) | null;
  private readonly resolveScriptHealth:
    | ((workspaceId: string, scriptName: string) => ScriptHealthState | null)
    | null;
  private readonly terminalController: TerminalSessionController;
  private inflightRequests = 0;
  private peakInflightRequests = 0;
  private readonly workspaceSetupObservation: WorkspaceSetupObservation;
  private readonly unsubscribeSetupObservation: () => void;
  private readonly workspaceSetupRuntime: WorkspaceSetupRuntime;
  private readonly workspaceArchiveOperations: WorkspaceArchiveOperations;
  private readonly workspaceArchiveFactory: WorkspaceArchiveFactory;
  private readonly workspaceObservation: WorkspaceObservationCoordinator;
  private readonly workspaceDirectory: WorkspaceDirectory;
  private readonly managerHost: SessionOptions["managerHost"];
  private readonly managerPeerHost: SessionOptions["managerPeerHost"];
  private readonly agentHistoryCache: SessionOptions["agentHistoryCache"];
  private readonly voiceSessions: VoiceSessions;
  private readonly checkoutSession: CheckoutSession;
  private readonly diffSession: DiffSession;
  private readonly scheduleSession: ScheduleSession;
  private readonly providerCatalogSession: ProviderCatalogSession;
  private readonly usageSession: UsageSession;
  private readonly speechModelsSession: SpeechModelsSession;
  private readonly workspaceFilesSession: WorkspaceFilesSession;
  private readonly agentConfigSession: AgentConfigSession;
  private readonly projectConfigSession: ProjectConfigSession;
  private readonly daemonSession: DaemonSession;
  private readonly getSourceLocalEndpoint?: (source: object) => string | undefined;
  private readonly isSourceOnRelay?: (source: object | undefined) => boolean;
  private readonly hubExecutionController: HubExecutionController | null;
  private readonly workspaceScripts: WorkspaceScriptsService;
  private readonly messageReceipts: Pick<MessageReceipts, "send" | "accept">;
  private readonly agentMessages: AgentMessageDelivery;
  private readonly queuedDetails: QueuedMessageDetailsStore | undefined;
  private readonly preLoadSaves: PreLoadSaves | undefined;
  private readonly queuedTurns: QueuedTurnOptions | undefined;
  private readonly agentQueue: AgentQueueBackend;
  private readonly ownsAgentQueue: boolean;
  private readonly archiveHeads: ArchiveHeads;
  private readonly ownsArchiveHeads: boolean;
  private readonly workspaceFileObserver: FileObserver;
  private readonly projectConfigStore: ProjectConfigStore;
  private readonly createAgentLifecycleDispatch: CreateAgentLifecycleDispatch;
  private readonly creationService: Pick<CreationService, "create" | "subscribe">;

  constructor(options: SessionOptions) {
    const {
      clientId,
      permissions,
      appVersion,
      clientCapabilities,
      onMessage,
      onMessageToSource,
      onBinaryMessage,
      onBinaryMessageToSource,
      getTransportBufferedAmount,
      onLifecycleIntent,
      onWorkspaceRecovered,
      publishScriptStatusUpdate,
      logger,
      downloadTokenStore,
      createNetworkTunnelTicket,
      pushNotifications,
      paseoHome,
      worktreesRoot,
      agentManager,
      agentStorage,
      projectRegistry,
      workspaceRegistry,
      directorySync,
      workspaceLabelService,
      filesystem,
      scheduleService,
      checkoutDiffManager,
      github,
      renameCurrentBranch,
      workspaceGitService,
      workspaceRuntimeStore,
      workspaceAutoName,
      daemonConfigStore,
      pluginRuntime,
      orchestrationSkills,
      stt,
      sttLanguage,
      tts,
      speechModels,
      terminalManager,
      providerSnapshotManager,
      tunnelManager,
      serviceProxy,
      serviceProxyPublicBaseUrl,
      scriptRuntimeStore,
      workspaceSetupObservation,
      workspaceSetupRuntime,
      workspaceArchiveOperations,
      createWorkspaceArchive: workspaceArchiveFactory,
      onBranchChanged,
      getDaemonTcpPort,
      getDaemonTcpHost,
      resolveScriptHealth,
      voice,
      voiceBridge,
      dictation,
      serverId,
      daemonVersion,
      daemonRuntimeConfig,
      getWebSocketRuntimeMetrics,
    } = options;
    this.browserToolsBroker = options.browserToolsBroker;
    this.createNetworkTunnelTicket = createNetworkTunnelTicket;
    this.clientId = clientId;
    this.authorization = new SessionAuthorization(
      withLegacyPublishAuthority(permissions),
      false,
      undefined,
      options.deviceToggles,
    );

    this.appVersion = appVersion ?? null;
    this.clientCapabilities = parseClientCapabilities(clientCapabilities);
    this.sessionId = uuidv4();
    this.hostSourceId = hostSource(options);
    this.connectedHostSession = createHostSession(options, this);
    this.tunnelSession = createTunnelSession(options, this);
    this.mcpServerSession = createMcpServerSession(options, this);
    // These four are the only ways out of a session, so a limited device is filtered here too:
    // some senders reach a socket without passing `emit`.
    this.onMessage = (message) => {
      if (this.maySee(message.type)) onMessage(this.messageForClient(message));
    };
    this.onMessageToSource = onMessageToSource
      ? (source, message) => {
          if (!this.maySee(message.type)) return;
          return this.observeSourceSend(() =>
            onMessageToSource(source, this.messageForClient(message, source)),
          );
        }
      : null;
    this.onBinaryMessage = onBinaryMessage
      ? (frame) => {
          if (this.maySeeBinary(frame)) onBinaryMessage(frame);
        }
      : null;
    this.onBinaryMessageToSource = onBinaryMessageToSource
      ? async (source, frame) => {
          if (!this.maySeeBinary(frame)) return;
          await this.observeSourceSend(() => onBinaryMessageToSource(source, frame));
        }
      : null;
    this.getTransportBufferedAmount = getTransportBufferedAmount ?? (() => 0);
    this.onLifecycleIntent = onLifecycleIntent ?? null;
    this.onWorkspaceArchiveUpdate = options.publishWorkspaceArchiveUpdates;
    this.onWorkspaceRecovered = onWorkspaceRecovered ?? null;
    this.pushNotifications = pushNotifications;
    this.voipRing = options.voipRing;
    this.paseoHome = paseoHome;
    this.messageReceipts = options.messageReceipts;
    this.agentMessages = options.agentMessages;
    this.queuedDetails = options.queuedDetails;
    this.preLoadSaves = options.preLoadSaves;
    this.queuedTurns = options.queuedTurns;
    this.ownsAgentQueue = !options.agentQueue;
    this.agentQueue = this.resolveAgentQueue(options);
    this.ownsArchiveHeads = !options.archiveHeads;
    this.archiveHeads =
      options.archiveHeads ??
      createArchiveHeads({
        workspaceRegistry: options.workspaceRegistry,
        projectRegistry: options.projectRegistry,
        agentStorage: options.agentStorage,
        onError: (error, resource) =>
          this.sessionLogger.error({ err: error, resource }, "Failed to emit archive head update"),
      });
    this.creationService = options.creationService;
    this.worktreesRoot = worktreesRoot;
    const canAccessDaemonState = () =>
      this.authorization.allowsPermission("daemon.manage") &&
      this.authorization.allowsPermission("access.manage");
    this.daemonState = new DaemonStateGuard({
      paseoHome,
      worktreesRoot,
      canAccessDaemonState,
    });
    this.projectIconStore = options.projectIconStore;
    this.projectIcons = new ProjectIconReader(this.projectIconStore, {
      canAccessDaemonState,
    });
    this.pluginRuntime = pluginRuntime;
    this.orchestrationSkills = orchestrationSkills;
    this.engineeringSourceObservation = options.engineeringSourceObservation;
    this.integrationContext = options.integrationContext;
    this.semanticSearchPort = options.semanticSearch;
    this.engineeringServerId = options.serverId;
    this.crossHostToolAccess = resolveCrossHostToolAccess(options.crossHostToolAccess);
    this.sessionLogger = logger.child({
      module: "session",
      clientId: this.clientId,
      sessionId: this.sessionId,
    });
    this.workspaceFileObserver = options.workspaceFileObserver;
    this.languageServices = options.languageServices;
    this.projectConfigStore = options.projectConfigStore;
    this.installWorktreeRetention();
    this.workspaceFilesSession = new WorkspaceFilesSession({
      host: {
        emit: (msg, source) => this.emitForSource(msg, source),
        emitBinary: (frame, source) => this.emitBinaryReply(frame, source),
        hasBinaryChannel: () => this.onBinaryMessage !== null,
        authorizeFileRead: async (request) =>
          !this.isCleanedUp && this.authorization.allowsInbound(request),
        authorizeFileMutation: async (request) => {
          if (this.isCleanedUp || !this.authorization.allowsInbound(request)) return false;
          await this.peerSession.assertNoClaimOnFileMutation(request);
          return true;
        },
        authorizeFileTransfer: () => this.allowsFileTransfer(),
        retainWorkspaceDemand: (key, cwd) => this.workspaceObservation.retainCwdDemand(key, cwd),
      },
      videoThumbnails: options.videoThumbnails,
      // Download capabilities carry this principal so a paired device's revocation withdraws them.
      issuerPrincipalId: options.principalId,
      // Only the local desktop channel may import; a paired device never reaches this.
      localFileImport: (source) =>
        !!source && options.accountTransferTransport?.(source) === "local",
      downloadTokenStore,
      paseoHome,
      daemonState: this.daemonState,
      fileObserver: this.workspaceFileObserver,
      logger: this.sessionLogger,
    });
    this.agentManager = agentManager;
    this.agentStorage = agentStorage;
    this.projectRegistry = projectRegistry;
    this.workspaceRegistry = workspaceRegistry;
    this.managerHost = options.managerHost;
    this.managerPeerHost = options.managerPeerHost;
    this.agentHistoryCache = options.agentHistoryCache;
    this.directorySync = resolveDirectorySync(directorySync);
    this.workspaceLabelService = resolveWorkspaceLabelService(workspaceLabelService);
    this.workspaceEnvironmentsSession = createWorkspaceEnvironmentsSessionHandler({
      host: options.workspaceEnvironments,
      sessionId: this.sessionId,
      authorized: () => this.allowsWorkspaceEnvironments(),
      authorizeScope: async (scope) => {
        const workspace = await this.workspaceRegistry.get(scope.workspaceId);
        return !!workspace && !workspace.archivedAt && workspace.projectId === scope.projectId;
      },
      emit: (response) => this.emit(response),
    });
    this.ambleRoutingSession = createAmbleRoutingSession({
      service: options.ambleRouting,
      authorized: () => !this.isCleanedUp && this.authorization.allowsPermission("daemon.manage"),
      canCreate: () => this.authorization.allowsPermission("workspace.write"),
      emit: (message) => this.emit(message),
      refreshProviderCatalog: () => this.providerCatalogSession.refreshRoutingProvider(),
    });
    this.credentialPoolPort = new CredentialPoolSessionPort({
      service: options.credentialPool,
      emit: (message) => this.emit(message),
      allowed: () => !this.isCleanedUp && this.authorization.allowsPermission("daemon.manage"),
      clientShowsDeletion: () => this.supports(CLIENT_CAPS.providerCopyRemoval),
    });
    this.sharedQueueSession = new SharedQueueSession({
      queue: options.sharedQueue,
      sessionId: this.sessionId,
      delivery: this.delivery,
      notificationSource: promptNotificationSource({
        clientId: options.clientId,
        principalId: options.principalId,
      }),
      agentManager,
      emit: (message) => this.emit(message),
      isCleanedUp: () => this.isCleanedUp,
      issueQueuedUploadToken: (attachment) =>
        this.workspaceFilesSession.issueQueuedUploadToken(
          attachment as Parameters<WorkspaceFilesSession["issueQueuedUploadToken"]>[0],
        ),
      sendEntry: (input) => this.sendSharedQueueEntry(input),
    });
    this.peerSession = new PeerSession({
      runtime: options.peerRuntime ?? createPeerRuntime({ paseoHome }),
      clientId: options.clientId,
      configEnabled: () =>
        (this.daemonConfigStore.get().features as { peerCoordination?: boolean } | undefined)
          ?.peerCoordination === true,
      emit: (message) => this.emit(message),
      listWorkspaceCwds: async () => (await this.workspaceRegistry.listActive()).map((w) => w.cwd),
      resolveRemoteUrl: (cwd) => this.workspaceGitService.resolveRepoRemoteUrl(cwd),
      resolveRepoIdentity: async (cwd) => {
        const snapshot = await this.workspaceGitService.getSnapshot(cwd);
        return { remoteUrl: snapshot.git.remoteUrl, branch: snapshot.git.currentBranch };
      },
      ...(options.serverId ? { serverId: options.serverId } : {}),
    });
    this.unsubscribeMcpRegistryChange = daemonConfigStore.onChange(() =>
      this.invalidateMcpAppsSession({ onlyIfScopeChanged: true }),
    );
    this.backgroundProcessSession = new BackgroundProcessSession({
      agentManager,
      workspaceRegistry,
      projectRegistry,
      canWrite: () => !this.isCleanedUp && this.authorization.allowsPermission("workspace.write"),
      emitForSource: (message, source) => this.emitForSource(message, source),
    });
    this.agentPreviewActivitySession = new AgentPreviewActivitySession({
      sources: options.agentPreviewActivity,
      allowed: () => !this.isCleanedUp && this.authorization.allowsPermission("daemon.manage"),
      emitForSource: (message, source) => this.emitForSource(message, source),
    });
    this.computerUse = options.computerUse;
    this.computerControlSession = new ComputerControlSession({
      service: options.computerUse,
      canRead: () => !this.isCleanedUp && this.authorization.allowsPermission("workspace.read"),
      canWrite: () => !this.isCleanedUp && this.authorization.allowsPermission("workspace.write"),
      agentExists: (agentId) => !!agentManager.getAgent(agentId),
      preview: this.createDesktopPreviewSource(options.streamEngineRegistry),
      emitForSource: (message, source) => this.emitForSource(message, source),
    });
    this.hostMemorySession = new HostMemorySession({
      memory: options.hostMemory,
      allowed: () => !this.isCleanedUp && this.authorization.allowsPermission("daemon.manage"),
      emit: (message, source) => this.emitForSource(message, source),
    });
    this.messageReactionsSession = new MessageReactionsSession({
      service: options.messageReactions,
      canRead: () => !this.isCleanedUp && this.authorization.allowsPermission("workspace.read"),
      canWrite: () => !this.isCleanedUp && this.authorization.allowsPermission("workspace.write"),
      agentExists: async (agentId) =>
        !!agentManager.getAgent(agentId) || !!(await agentStorage.get(agentId)),
      emitForSource: (message, source) => this.emitForSource(message, source),
    });
    this.formDraftsSession = new FormDraftsSession({
      store: formDraftStoreFor(agentManager),
      canRead: () => !this.isCleanedUp && this.authorization.allowsPermission("workspace.read"),
      canWrite: () => !this.isCleanedUp && this.authorization.allowsPermission("workspace.write"),
      agentExists: async (agentId) =>
        !!agentManager.getAgent(agentId) || !!(await agentStorage.get(agentId)),
      emitForSource: (message, source) => this.emitForSource(message, source),
    });
    this.watchCallsSession = new WatchCallsSession({
      registry: watchGrantRegistryFor(agentManager),
      principal: () => this.principalId ?? "local",
      allowed: () =>
        !this.isCleanedUp && this.authorization.allowsInbound({ type: "watch.call.request" }),
      emitForSource: (message, source) => this.emitForSource(message, source),
    });
    this.chatShellSession = new ChatShellSession({
      // `!command` is a terminal by another door, so it asks what opening a terminal asks.
      allowed: () =>
        !this.isCleanedUp && this.authorization.allowsInbound({ type: "create_terminal_request" }),
      resolveFolder: async (agentId) =>
        agentManager.getAgent(agentId)?.cwd ?? (await agentStorage.get(agentId))?.cwd ?? null,
      emitForSource: (message, source) => this.emitForSource(message, source),
    });
    this.chatArtifactsSession = new ChatArtifactsSession({
      service: options.chatArtifacts,
      canRead: () => !this.isCleanedUp && this.authorization.allowsPermission("workspace.read"),
      canWrite: () => !this.isCleanedUp && this.authorization.allowsPermission("workspace.write"),
      emitForSource: (message, source) => this.emitForSource(message, source),
    });
    this.connectedCliSession = new ConnectedCliSession({
      service: options.connectedCliAgents,
      logger: this.sessionLogger,
      emit: (message) => this.emit(message),
    });
    this.hostSettings = new HostSettingsSession({
      paseoHome,
      connectionsIncluded: () => this.agentManager.connectionsIncluded?.() !== false,
      daemonConfigStore,
      speechSettings: options.speechSettings,
      mcpOauth: options.mcpOauth,
      connectors: options.connectors,
      emit: (message) => this.emit(message),
      canManage: () => !this.isCleanedUp && this.authorization.allowsPermission("daemon.manage"),
    });
    this.serviceConnections = createServiceConnectionsService({
      planAllows: () => this.agentManager.connectionsIncluded?.() !== false,
      paseoHome,
      clients: options.serviceConnectionOAuthClients,
      isAuthorized: () =>
        canManageServiceConnections({
          active: !this.isCleanedUp,
          hostManagement: this.authorization.allowsPermission("daemon.manage"),
          developer: false,
          viewer: false,
          remote: this.isRemote,
          principalId: this.principalId,
          revalidatePrincipal: this.revalidatePrincipal,
        }),
    });
    this.sidebarSync = options.sidebarSync;
    this.ownerAccountTransferHost = options.ownerAccountTransfer;
    this.providerInstallation = options.providerInstallation;
    this.providerInstallSession = createProviderInstallSession({
      installation: options.providerInstallation,
      allows: () => this.allowsProviderInstallation(),
      owner: this.providerInstallOwner,
      emit: (message) => this.emit(message),
      warn: (context, message) => this.sessionLogger.warn(context, message),
    });
    this.mediaRelay = options.mediaRelay;
    this.streamControlPlane = options.streamControlPlane;
    this.streamEngineRegistry = options.streamEngineRegistry;
    this.desktopRelayAllowed = options.desktopRelayAllowed;
    this.desktopIsRemote = options.desktopIsRemote;
    this.desktopTimeMetered = options.desktopTimeMetered ?? options.desktopIsRemote;
    this.remoteViewingRoute = options.remoteViewingRoute;
    this.remoteAccessTime = options.remoteAccessTime;
    this.viewerDesktop = options.viewerDesktop === true;
    this.wholeDesktop = this.createWholeDesktopSession(options.wholeDesktop);
    this.appIdle = options.appIdle;
    this.principalId = options.principalId;
    this.isRemote = options.isRemote === true;
    this.revalidatePrincipal = options.revalidatePrincipal;
    this.isHostAccountPrincipal = options.isHostAccountPrincipal;
    this.hostWake = options.hostWake;
    this.lockedHost = options.lockedHost;
    this.pairedDeviceSession = new PairedDeviceSession({
      service: options.pairedDeviceManagement,
      canManage: () => this.allowsPairedDeviceManagement(),
      principalId: options.principalId,
      emit: (msg) => this.emit(msg),
    });
    this.cloudCheckpoints = options.cloudCheckpoints;
    this.cloudRuntimeAdmission = options.cloudRuntimeAdmission;
    this.agentAssistance = this.createAgentAssistance(options.semanticSearch);
    this.setConnectedBuild(options.connectedBuild);
    this.setNativeDevelopment(options.nativeDevelopment);
    this.slackAgentSession = createSlackAgentSessionHandler({
      service: options.slackAgent,
      emit: (message) => this.emit(message),
      active: () => !this.isCleanedUp,
    });
    this.skillProposalsSession = createSkillProposalsSessionHandler({
      service: options.skillProposals,
      allowed: () => this.allowsOwnerAccountTransfer(),
      ownerId: () => `owner:${this.principalId ?? this.clientId}`,
      emit: (message) => this.emit(message),
      active: () => !this.isCleanedUp,
    });
    this.channelAgentSession = createChannelAgentSessionHandler({
      service: options.channelAgent,
      emit: (message) => this.emit(message),
      active: () => !this.isCleanedUp,
      captureManagement: () => this.captureChannelManagement(),
      supportsImessage: () => this.clientCapabilities.has(CLIENT_CAPS.channelAgentImessage),
      supportsWebhookChannels: () =>
        this.clientCapabilities.has(CLIENT_CAPS.channelAgentWebhookChannels),
      supportsBotTarget: () => this.clientCapabilities.has(CLIENT_CAPS.chatBotTarget),
    });
    this.a2aSession = createA2ASessionHandler({
      service: options.a2a,
      emit: (message) => this.emit(message),
      active: () => !this.isCleanedUp,
      captureManagement: () => this.captureChannelManagement(),
    });
    this.externalBotsSession = createExternalBotsSessionHandler({
      service: options.externalBots,
      emit: (message) => this.emit(message),
      active: () => !this.isCleanedUp,
      captureManagement: () => this.captureChannelManagement(),
      canManageTunnels: () => this.allowsPermission("tunnel.manage"),
      isLocalConnection: () => !this.isRemote,
    });
    this.workspaceShareSession = createWorkspaceShareSessionHandler({
      service: options.workspaceShare,
      isOwner: () => this.isOwnerClient(),
      emit: (message) => this.emit(message),
    });
    this.teamMemberSession = createTeamMemberSessionHandler({
      owner: options.teamMemberOwner,
      isOwner: () => this.isOwnerClient(),
      emit: (message) => this.emit(message),
    });
    this.accountTransferTransport = options.accountTransferTransport;
    this.filesystem = filesystem ?? nodeSessionFileSystem;
    this.github = github ?? createGitHubService();
    this.renameCurrentBranch = renameCurrentBranch ?? renameCurrentBranchDefault;
    this.workspaceGitService = workspaceGitService;
    this.gitToolsDiffRefresh = (cwd) => checkoutDiffManager.scheduleRefreshForCwd(cwd);
    this.onGitToolsReadinessChanged = options.onGitToolsReadinessChanged;
    this.trustedGitReplayRuntime = options.trustedGitReplayRuntime;
    this.gitToolsQualification = freezeGitToolsQualification(options.gitToolsQualification);
    this.gitToolsSession = this.createGitToolsHandler();
    void this.gitToolsSession.refreshReplayReadiness();
    this.workspaceRuntimeStore = workspaceRuntimeStore;
    this.workspaceBaseBranch =
      options.workspaceBaseBranch ??
      createWorkspaceBaseBranchService({
        paseoHome: this.paseoHome,
        worktreesRoot: this.worktreesRoot,
        workspaceRegistry: this.workspaceRegistry,
        workspaceGitService: this.workspaceGitService,
      });

    this.gitMutation = createGitMutationService({
      withGitMutation: (cwd, action) => this.withAuthorizedGitMutation(cwd, action, true),
      workspaceGitService: this.workspaceGitService,
      logger: this.sessionLogger,
      paseoHome: this.paseoHome,
      onGitMutation: (cwd) => {
        void this.workspaceObservation.noteCwdDemand(cwd);
      },
    });
    this.workspaceAutoName = workspaceAutoName;
    this.workspaceProvisioning = createWorkspaceProvisioningService({
      getArchivingAt: (id) => this.workspaceArchiveOperations.getArchivingAt(id),
      paseoHome: this.paseoHome,
      unarchiveWorkspaceAgents: (request) =>
        unarchiveWorkspaceAgents({
          ...request,
          agentStorage: this.agentStorage,
          unarchiveAgent: (id) => unarchiveAgentState(this.agentStorage, this.agentManager, id),
          sessionLogger: this.sessionLogger,
        }),
      withCheckoutLock: this.workspaceBaseBranch.withCheckoutLock,
      lifecycle: this.pluginRuntime,
      serverId,
      workspaceRegistry: this.workspaceRegistry,
      projectRegistry: this.projectRegistry,
      workspaceGitService: this.workspaceGitService,
      isDirectory: (path) => this.filesystem.isDirectory(path),
      logger: this.sessionLogger,
    });
    this.workspaceRecovery = createWorkspaceRecoveryService({
      paseoHome: this.paseoHome,
      worktreesRoot: this.worktreesRoot,
      lifecycle: this.pluginRuntime,
      worktreeManagers: this.pluginRuntime,
      getWorkspace: (workspaceId) => this.workspaceRegistry.get(workspaceId),
      getProject: (projectId) => this.projectRegistry.get(projectId),
      isDirectory: (path) => this.filesystem.isDirectory(path),
      unarchiveWorkspace: async (workspace) => {
        await this.workspaceProvisioning.ensureWorkspaceRecordUnarchived(workspace);
      },
      waitForDeferredPublication: (workspaceId) =>
        this.workspaceRegistry.waitForDeferredPublication?.(workspaceId) ?? Promise.resolve(false),
      isCheckoutUntrusted: (checkoutPath) =>
        isCheckoutUntrusted(this.workspaceRegistry, checkoutPath),
      syncCheckoutWorktreeManager: async ({
        worktreeRoot,
        worktreeManagerPluginId,
        excludeWorkspaceId,
      }) => {
        const matchesCheckout = createRealpathAwarePathMatcher(worktreeRoot);
        const workspaces = await this.workspaceRegistry.listAll();
        const timestamp = new Date().toISOString();
        for (const candidate of workspaces) {
          if (candidate.workspaceId === excludeWorkspaceId) continue;
          if (!matchesCheckout(candidate.worktreeRoot ?? candidate.cwd)) continue;
          if ((candidate.worktreeManagerPluginId ?? null) === worktreeManagerPluginId) continue;
          const { worktreeManagerPluginId: _previous, ...withoutManager } = candidate;
          const updated: PersistedWorkspaceRecord = worktreeManagerPluginId
            ? { ...withoutManager, worktreeManagerPluginId, updatedAt: timestamp }
            : { ...withoutManager, updatedAt: timestamp };
          await this.workspaceRegistry.upsert(updated);
        }
      },
    });
    this.diffSession = new DiffSession(checkoutDiffManager.streams, this.sessionLogger, {
      retainWorkspaceDemand: (key, cwd) => this.workspaceObservation.retainCwdDemand(key, cwd),
    });
    this.checkoutSession = new CheckoutSession({
      host: {
        canReadFileGitStatus: async () =>
          !this.isCleanedUp && this.authorization.allowsPermission("workspace.read"),
        emit: (msg) => this.emit(msg),
        emitWorkspaceUpdateForCwd: (cwd) => this.emitWorkspaceUpdateForCwd(cwd),
        handleWorkspaceGitBranchSnapshot: (cwd, branchName) =>
          this.workspaceObservation.handleBranchSnapshot(cwd, branchName),
        isWorkspaceObserved: (cwd) => this.workspaceObservation.isObservingCwd(cwd),
        noteWorkspaceDemand: (cwd, demandOptions) =>
          this.workspaceObservation.noteCwdDemand(cwd, demandOptions),
        retainWorkspaceDemand: (key, cwd) => this.workspaceObservation.retainCwdDemand(key, cwd),
        renameCurrentBranch: (cwd, branch) => this.renameGitProtectedCurrentBranch(cwd, branch),
        withGitMutation: (cwd, action) => this.withAuthorizedGitMutation(cwd, action),
      },
      gitMutation: this.gitMutation,
      workspaceGitService: this.workspaceGitService,
      github: this.github,
      checkoutDiffManager,
      gitMetadataGenerator: createGitMetadataGenerator({
        workspaceGitService: this.workspaceGitService,
        projectConfigStore: this.projectConfigStore,
        readHostInstructions: () =>
          this.readStructuredGenerationDaemonConfig().metadataGeneration?.instructions,
        generation: createAgentStructuredTextGeneration({
          agentManager: this.agentManager,
          providerSnapshotManager,
          readDaemonConfig: () => this.readStructuredGenerationDaemonConfig(),
          getFocusedSelection: (cwd) => this.getFocusedAgentSelectionForCwd(cwd),
          logger: this.sessionLogger,
        }),
        logger: this.sessionLogger,
      }),
      paseoHome: this.paseoHome,
      worktreesRoot: this.worktreesRoot,
      logger: this.sessionLogger,
    });
    const workspaceGitObserver = createWorkspaceGitObserverService({
      workspaceGitService: this.workspaceGitService,
      projectConfigStore: this.projectConfigStore,
      emitWorkspaceUpdateForCwd: (cwd) => this.emitWorkspaceUpdateForCwd(cwd),
      emitStatusUpdate: (cwd, snapshot) => this.checkoutSession.emitStatusUpdate(cwd, snapshot),
      onSnapshot: (cwd, snapshot) => this.workspaceObservation.onLiveSnapshot(cwd, snapshot),
      onBranchChanged,
      logger: this.sessionLogger,
    });
    const publishEnvironment = createStoreReleaseEnvironment();
    this.storeSubmissionSession = new StoreSubmissionSession({
      host: { emit: (msg) => this.emit(msg) },
      logger: this.sessionLogger,
      allowed: () => this.allowsAppAction("publish"),
      environment: publishEnvironment,
      phoneAppHome: join(paseoHome, "phone-apps"),
      daemonHome: paseoHome,
      ownerScripts: createOwnerPublishScripts({
        home: paseoHome,
        projects: () => this.projectRegistry.list(),
        workspaces: () => this.workspaceRegistry.listAll(),
        isOwner: () => this.allowsPublishScriptOwnership(),
      }),
      projectCodeConsent: createProjectCodeConsent({
        home: paseoHome,
        environment: publishEnvironment,
        projects: () => this.projectRegistry.list(),
        workspaces: () => this.workspaceRegistry.listAll(),
        isOwner: () => this.allowsPublishScriptOwnership(),
      }),
      webSetup: createWebSetupOptions(terminalManager, {
        workspaceForCwd: (cwd) => this.findWorkspaceIdForCwd(cwd),
        allowed: () =>
          !this.isCleanedUp &&
          this.allowsAppAction("publish") &&
          this.authorization.allowsPermission("workspace.read") &&
          this.authorization.allowsPermission("workspace.write"),
      }),
    });
    this.localPublishSession = new LocalPublishSession({
      service: options.localPublish,
      canManage: () => !this.isCleanedUp && this.allowsAppAction("publish"),
      emit: (msg) => this.emit(msg),
    });
    this.viewerAppSession = new ViewerAppSession({
      service: options.viewerApps,
      canUse: async (workspaceId) =>
        !this.isCleanedUp &&
        mayManageViewerApps(options.viewerDesktop, this.authorization) &&
        (await this.authorizedNativePreviewWorkspace(workspaceId)),
      emit: (msg) => this.emit(msg),
    });
    this.previewRtcSession = new PreviewRtcSession({
      rtc: options.previewRtc,
      delivery: this.delivery,
      owner: this,
      isRemote: this.isRemote,
      viewerDesktop: this.viewerDesktop,
      principalId: this.principalId,
      remoteViewingRoute: this.remoteViewingRoute,
      isCleanedUp: () => this.isCleanedUp,
      allowsPermission: (permission) => this.authorization.allowsPermission(permission),
      workspaceRegistry: this.workspaceRegistry,
      projectRegistry: this.projectRegistry,
      emit: (msg) => this.emit(msg),
    });
    this.streamSession = new StreamSession({
      controlPlane: this.streamControlPlane,
      engineRegistry: this.streamEngineRegistry,
      delivery: this.delivery,
      isRemote: this.isRemote,
      principalId: this.principalId,
      remoteAccessTime: this.remoteAccessTime,
      desktopRelayAllowed: this.desktopRelayAllowed,
      desktopIsRemote: this.desktopIsRemote,
      desktopTimeMetered: this.desktopTimeMetered,
      projectRegistry: this.projectRegistry,
      daemonConfigStore,
      isCleanedUp: () => this.isCleanedUp,
      projectToolRegistrationAllowed: () => this.projectToolRegistrationAllowed(),
      engineLost: () => this.wholeDesktop.engineLost(),
      emit: (msg) => this.emit(msg),
    });
    this.previewAccessSession = new PreviewAccessSession({
      service: options.previewAccessManagement,
      canShare: () => this.allowsAppAction("shareApp"),
      canManage: () =>
        !this.isCleanedUp &&
        !this.viewerDesktop &&
        this.authorization.allowsPermission("access.manage"),
      emit: (msg) => this.emit(msg),
    });
    this.nativePreviewSession = new NativePreviewControlSession({
      delivery: this.delivery,
      factory: options.nativePreview,
      logger: this.sessionLogger,
      inactivityRoute: (source) => options.previewInactivityRoute?.(source) ?? "unknown",
      authorizedSetup: () => this.authorization.allowsPermission("daemon.manage"),
      authorized: (workspaceId) => this.authorizedNativePreviewWorkspace(workspaceId),
      emit: (message) => this.emit(message),
    });
    this.workspaceObservation = createWorkspaceObservationCoordinator({
      observer: workspaceGitObserver,
      logger: this.sessionLogger,
      hasWorkspaceSubscriptions: () => this.workspaceUpdatesSubscriptions.size > 0,
      wantsCheckoutStatusUpdates: () => this.wantsEvent("checkout_status_update"),
      listSubscriptionDescriptors: () =>
        Array.from(this.workspaceUpdatesSubscriptions.values()).flatMap((subscription) =>
          Array.from(subscription.lastEmittedByWorkspaceId.values()).flatMap((update) =>
            update.kind === "upsert" ? [update.workspace] : [],
          ),
        ),
      listObservationTargets: () => this.workspaceDirectory.listObservationTargets(),
      listObservationStatusByWorkspaceId: (workspaceIds) =>
        this.workspaceDirectory.listObservationStatusByWorkspaceId(workspaceIds),
      listFocusedAgentIds: () => {
        const ids: string[] = [];
        for (const metadata of this.clientSources.values()) {
          if (metadata.activity?.focusedAgentId) {
            ids.push(metadata.activity.focusedAgentId);
          }
        }
        return ids;
      },
      listFocusedTerminals: () => {
        const terminals: Array<{ workspaceId?: string; cwd?: string }> = [];
        for (const metadata of this.clientSources.values()) {
          const terminalId = metadata.activity?.focusedTerminalId;
          if (!terminalId) {
            continue;
          }
          const terminal = this.terminalManager?.getTerminal?.(terminalId);
          if (terminal) {
            terminals.push({ workspaceId: terminal.workspaceId, cwd: terminal.cwd });
          }
        }
        return terminals;
      },
      listSubscribedTimelineAgentIds: () =>
        Array.from(this.timelineSubscriptions.values()).flatMap((subscription) =>
          Array.from(subscription.agentIds),
        ),
      resolveLiveAgentTarget: (agentId) => {
        const liveAgent = this.agentManager.getAgent(agentId);
        return liveAgent ? { workspaceId: liveAgent.workspaceId, cwd: liveAgent.cwd } : null;
      },
      resolveStoredAgentTarget: async (agentId) => {
        const stored = await this.agentStorage.get(agentId);
        if (!stored || stored.archivedAt) {
          return null;
        }
        return { workspaceId: stored.workspaceId, cwd: stored.cwd };
      },
      getRuntimeSnapshot: (cwd) => this.workspaceRuntimeStore.get(cwd),
      isRuntimeSnapshotStale: (cwd) => this.workspaceRuntimeStore.isStale(cwd),
      refreshWorkspaceSnapshot: (cwd, refreshOptions) => {
        const snapshotOptions: WorkspaceGitSnapshotOptions = refreshOptions?.force
          ? {
              includeForge: true,
              force: true,
              afterInFlight: true,
              priority: "background",
              reason: "live-watch-exit-hydration",
            }
          : {
              includeForge: true,
              priority: "background",
              reason: "ambient-hydration",
            };
        return this.workspaceGitService.getSnapshot(cwd, snapshotOptions);
      },
      onOneShotSnapshot: async (cwd) => {
        await this.emitWorkspaceUpdateForCwd(cwd);
      },
    });
    this.scheduleSession = new ScheduleSession({
      routingEntryBlocked: () => !this.isRoutingEntryOwner(),
      deviceOwner: () => this.pairedDeviceStamp()?.principalId,
      supportsAt: () => this.supports(CLIENT_CAPS.scheduleAt),
      supportsAtReset: () => this.supports(CLIENT_CAPS.scheduleAtReset),
      captureRunCancellation: () => this.captureScheduleRunCancellation(),
      promptAuthority: () =>
        this.isRemote
          ? {
              agent: (agentId) => this.assertRemotePromptAllowed(agentId),
              provider: (provider) => this.assertRemoteTurnAllowed(provider),
            }
          : null,
      host: { emit: (msg) => this.emit(msg) },
      scheduleService,
      logger: this.sessionLogger,
    });
    this.providerCatalogSession = new ProviderCatalogSession({
      onNativeLoginAuthenticated: (id) =>
        new ProviderConnections(this.providerConfigStore(), this.paseoHome).recordNativeLogin(id),
      host: {
        emit: (msg) => this.emit(msg),
        isProviderVisibleToClient: (provider) => this.isProviderVisibleToClient(provider),
        authorizeProviderCatalog: this.remoteProviderCatalogAuthorization(),
        supportsCustomModeIcons: () => this.supports(CLIENT_CAPS.customModeIcons),
        supportsCompactProviderSnapshots: () => this.supports(CLIENT_CAPS.compactProviderSnapshots),
        publishSnapshot: (project) => {
          const delivered = new Set<object>();
          for (const subscription of this.eventSubscriptions.values()) {
            if (!subscription.events.has("providers_snapshot_update")) continue;
            const message = this.delivery.forSource(subscription.owner.source, project);
            if (message) subscription.owner.emit(message);
            delivered.add(subscription.owner.source);
          }
          // COMPAT(ownedSubscriptions): added in v0.8.0, remove implicit provider delivery after 2027-03-09.
          for (const source of this.clientSources.keys()) {
            if (
              delivered.has(source) ||
              this.delivery.isModern(source) ||
              !this.wantsEvent("providers_snapshot_update", source)
            )
              continue;
            const message = this.delivery.forSource(source, project);
            if (message) this.onMessageToSource?.(source, message);
          }
        },
        supportsProviderSnapshotReferences: () =>
          this.supports(CLIENT_CAPS.providerSnapshotReferences),
        listProviderAvailability: () => this.agentManager.listProviderAvailability(),
        getProviderAvailability: (provider) => this.agentManager.getProviderAvailability(provider),
        ambleRoutingProvider: () => this.ambleRoutingProviderEntry(),
        authorizeProviderSetup: (source) => this.authorizeProviderSetup(source),
        invalidateProviderAvailability: (provider) =>
          this.agentManager.invalidateProviderAvailability(provider),
        listDraftControls: (config) => this.agentManager.listDraftControls(config),
      },
      providerSnapshotManager,
      logger: this.sessionLogger,
    });
    // A saved key or sign-in account is matched to its usage report by the usage source that owns it
    // (OpenCode Go identifies the account behind a key, Codex and Claude read the account's own
    // sign-in). The plugin runtime resolves the reference; with no match the connection is listed as
    // unavailable rather than guessed.
    const usageRuntime = pluginRuntime && {
      listUsageReports: (reportOptions: Parameters<typeof pluginRuntime.listUsageReports>[0]) =>
        pluginRuntime.listUsageReports(reportOptions),
      listLegacyUsage: () => pluginRuntime.listLegacyUsage(),
      resolveUsageReference: async (
        reference: import("./agent/agent-sdk-types.js").UsageReference,
      ) => (await pluginRuntime.resolveUsageReference?.(reference)) ?? null,
    };
    this.usageSession = new UsageSession({
      markPhase: (phase) => observeRequestPhase(this.delivery.requestTimings, phase),
      isEnabled: () => daemonConfigStore.get().usage?.enabled !== false,
      supportsNotFetched: () => this.supports(CLIENT_CAPS.usageNotFetched),
      canManage: () => !this.isCleanedUp && this.authorization.allowsPermission("daemon.manage"),
      listSavedUsage: usageRuntime
        ? (usageOptions) =>
            listSavedConnectionUsage({
              config: daemonConfigStore.get(),
              paseoHome,
              runtime: usageRuntime,
              ...usageOptions,
            })
        : undefined,
      // A new object per change; an unreadable config never matches, so nothing is cached.
      readToken: () => {
        try {
          return daemonConfigStore.get();
        } catch {
          return {};
        }
      },
      listAgents: () => agentManager.listAgents(),
      getAgent: (agentId) => agentManager.getAgent(agentId),
      emit: (msg) => this.emit(msg),
      runtime: usageRuntime,
      logger: this.sessionLogger,
    });
    this.temporaryContainersSession = new TemporaryContainersSession({
      host: { emit: (msg) => this.emit(msg) },
      logger: this.sessionLogger,
      authorized: () => this.authorization.allowsPermission("daemon.manage"),
      service: new TemporaryContainersService({ runtime: new ContainerCliRuntime() }),
    });
    this.localModelSession = new LocalModelSession({
      storeInProcessRuntime:
        resolveHostDistribution().edition === "mac-app-store-host"
          ? createRecipientConsentRuntime(this.paseoHome)
          : undefined,
      host: { emit: (msg) => this.emit(msg) },
      logger: this.sessionLogger,
      configStore: daemonConfigStore,
      managed: options.managedLocalModels,
      owner: this.sessionId,
    });
    this.botPages = options.botPages;
    this.scheduleService = options.scheduleService;
    this.botCapabilities = options.botCapabilities;
    this.botsCreation = createBotsCreationStep({
      services: () => this.botCapabilities?.creation,
      allowed: () => this.allowsBotCapability("creation") && this.allowsBotPages(),
      access: () => this.botSession.access(),
      callerId: () => this.principalId ?? "local-owner",
      signal: () => this.delivery.requestSignal,
      workspaceReady: async (id) => (await this.workspaceRegistry.get(id)) !== null,
      discard: async (id) => void (await this.archiveAgentForClose(id)),
      planned: (agentId, dotId) => this.agentManager.noteBotChat(agentId, dotId),
      logger: this.sessionLogger,
    });
    this.botSession = createBotsSessionHandler({
      services: this.botCapabilities,
      supports: (feature) => this.supports(CLIENT_CAPS[feature]),
      ownerAllowed: () =>
        (!this.isRemote || !!this.principalId) && this.allowsOwnerAccountTransfer(),
      callerId: () => this.principalId ?? "local-owner",
      remoteDevice: () =>
        options.botTakeoverClient?.(this.delivery.currentSource)?.remote ?? this.isRemote,
      manageBotTakeoverAccess: () =>
        options.botTakeoverClient?.(this.delivery.currentSource)?.app === true &&
        !this.principalId?.startsWith("hub:") &&
        this.isOwnerClient(),
      // Developer-scoped specialists need the Developer policy, which this host does not
      // carry yet; only the owner session gets a specialist scope.
      specialistAccess: () => {
        const current = () =>
          !this.isCleanedUp &&
          !this.viewerDesktop &&
          this.allowsOwnerAccountTransfer() &&
          (!this.isRemote || !!this.principalId);
        if (!current()) return null;
        return {
          role: "owner" as const,
          current,
          allowsProject: async (projectId: string) => {
            if (!current()) return false;
            const project = await this.projectRegistry.get(projectId);
            return current() && !!project && !project.archivedAt;
          },
        };
      },
      authorizeAgent: async (id) => !!this.botPages && this.botPages.authorizeAgent(id),
      signal: () => this.delivery.requestSignal,
      emit: (message) => this.emit(message),
    });
    this.workspaceManagementHost = options.workspaceManagement;
    this.harnessExperiments = options.harnessExperiments;
    this.harnessExperimentSession = new HarnessExperimentSession({
      service: options.harnessExperiments,
      ownerAllowed: () => this.harnessExperimentOwnerAllowed(),
      principalId: () => (this.isRemote ? this.principalId! : "owner"),
      emit: (message) => this.emit(message),
    });
    this.remoteModelsSession = this.createRemoteModelsSession(
      daemonConfigStore,
      options,
      providerSnapshotManager,
    );
    this.workOnThisComputerSession = options.workOnThisComputerBroker
      ? new WorkOnThisComputerSession({
          broker: options.workOnThisComputerBroker,
          delivery: this.delivery,
          emit: (message) => this.emit(message),
        })
      : null;
    this.aiGatewaySession = new AiGatewaySession({
      host: { emit: (msg) => this.emit(msg) },
      logger: this.sessionLogger,
    });
    this.modelDiscoverySession = new ModelDiscoverySession({
      host: { emit: (msg) => this.emit(msg) },
      logger: this.sessionLogger,
    });
    this.speechModelsSession = new SpeechModelsSession({
      emit: (msg) => this.emit(msg),
      runtime: speechModels,
    });
    this.agentConfigSession = new AgentConfigSession({
      host: {
        emit: (msg) => this.emit(msg),
        runAfterAgentUpdates: (agentId, action) =>
          this.agentUpdates.runAfterUpdates(agentId, () => {
            if (this.isCleanedUp) return;
            action();
          }),
      },
      operations: {
        ensureLoaded: async (agentId, mutationOptions) => {
          agentManager.assertSettingsMutationAllowedDuringSwitch(agentId, mutationOptions);
          await ensureUnarchivedAgentLoaded(agentId, {
            agentManager,
            agentStorage,
            initializationAdmission: this.remoteProviderInitializationAdmission(),
            logger: this.sessionLogger,
          });
        },
        setMode: async (agentId, modeId, mutationOptions) => {
          this.assertAgentProviderAllowed(agentId);
          return (
            await setAgentModeCommand(
              { agentManager },
              {
                agentId,
                modeId,
                actor: OWNER_CONNECTION_ACTOR,
                expectedProvider: mutationOptions?.expectedProvider,
              },
            )
          ).notice;
        },
        setModel: (agentId, modelId, mutationOptions) => {
          this.assertAgentProviderAllowed(agentId);
          return agentManager.setAgentModel(agentId, modelId, mutationOptions);
        },
        chooseModel: (agentId, modelId, mutationOptions) => {
          this.assertAgentProviderAllowed(agentId);
          return agentManager.chooseAgentModel(agentId, modelId, {
            ...mutationOptions,
            resumeCutOffTurn: this.cutOffTurnRunOptions(agentId),
          });
        },
        switchDirectKey: (agentId, provider, modelId) => {
          this.assertRemoteProviderAllowed(provider);
          return agentManager.switchAgentDirectKey(agentId, provider, modelId, {
            resumeCutOffTurn: this.cutOffTurnRunOptions(agentId),
            directKeyAdmission: () => this.assertRemoteProviderAllowed(provider),
            initializationAdmission: this.remoteProviderInitializationAdmission(),
          });
        },
        continueOnProvider: (agentId, provider, modelId) => {
          if (isRoutingProvider(provider)) {
            // Amble Routing is a list, not a connection: its first entry is the real provider.
            const start = agentManager.resolveRoutingStart(parseAmbleRoutingStrategy(modelId));
            if (!start) throw new AmbleRoutingCreationError();
            this.assertRemoteProviderAllowed(start.providerId);
            return agentManager.continueOnRouting(agentId, start, {
              resumeCutOffTurn: this.cutOffTurnRunOptions(agentId),
              routingEntryBlocked: !this.isRoutingEntryOwner(),
              directKeyAdmission: () => this.assertRemoteProviderAllowed(start.providerId),
              initializationAdmission: this.remoteProviderInitializationAdmission(),
            });
          }
          this.assertRemoteProviderAllowed(provider);
          return agentManager.continueOnProvider(
            agentId,
            { provider, model: modelId },
            {
              resumeCutOffTurn: this.cutOffTurnRunOptions(agentId),
              directKeyAdmission: () => this.assertRemoteProviderAllowed(provider),
              initializationAdmission: this.remoteProviderInitializationAdmission(),
            },
          );
        },
        setAutoKeyFailover: (agentId, enabled) => agentManager.setAutoKeyFailover(agentId, enabled),
        setOptions: (agentId, patch, mutationOptions) => {
          this.assertAgentProviderAllowed(agentId);
          return agentManager.setAgentOptions(
            agentId,
            patch,
            OWNER_CONNECTION_ACTOR,
            mutationOptions,
          );
        },
        setThinking: (agentId, thinkingOptionId, mutationOptions) => {
          this.assertAgentProviderAllowed(agentId);
          return agentManager.setAgentThinkingOption(agentId, thinkingOptionId, mutationOptions);
        },
      },
      logger: this.sessionLogger,
    });
    this.projectConfigSession = new ProjectConfigSession({
      host: {
        emit: (msg) => this.emit(msg),
      },
      projectRegistry: this.projectRegistry,
      projectConfigStore: this.projectConfigStore,
      logger: this.sessionLogger,
    });
    this.getSourceLocalEndpoint = options.getSourceLocalEndpoint;
    this.isSourceOnRelay = options.isSourceOnRelay;
    this.daemonSession = new DaemonSession({
      host: {
        emit: (msg) => this.emit(msg),
        emitLifecycleIntent: (intent) => this.emitLifecycleIntent(intent),
      },
      clientId: this.clientId,
      paseoHome: this.paseoHome,
      serverId,
      daemonVersion,
      daemonRuntimeConfig,
      getWebSocketRuntimeMetrics,
      getClientPreviewDiagnostics: options.getClientPreviewDiagnostics,
      listConnectedClients: options.listConnectedClients,
      observeConnectedClients: options.observeConnectedClients,
      getPasswordStatus: options.getPasswordStatus,
      setDaemonPassword: options.setDaemonPassword,
      getObservationMetrics: () => ({
        Registrations: this.delivery.registrationCount,
        "Source registrations": this.delivery.sourceRegistrationCount(),
        "Producer listeners": [
          this.unsubscribeAgentEvents,
          this.unsubscribeProjectMutations,
          this.unsubscribeWorkspaceMutations,
          this.unsubscribePluginChanges,
          this.unsubscribeUsageReports,
          this.unsubscribeTerminalWorkspaceContributionEvents,
          this.unsubscribeProjectConfigChanges,
          this.providerCatalogSession.isObserving,
          this.hubExecutionController?.isObserving,
        ].filter(Boolean).length,
        "Git observations": this.workspaceObservation.getMetrics().subscriptionCount,
        "Forge observations": this.workspaceObservation.getMetrics().forgeObservationCount,
        "Terminal directories": this.terminalController.getMetrics().directorySubscriptionCount,
        "Terminal output": this.terminalController.getMetrics().streamSubscriptionCount,
      }),
      listProviderAvailability: (availabilityOptions) =>
        this.agentManager.listProviderAvailability(availabilityOptions),
      getTerminalsUnavailable: () => terminalManager?.getUnavailableError?.()?.message ?? null,
      listAgents: () => this.agentManager.listAgents(),
      updateWhenIdle: {
        enabled: () => daemonConfigStore.get().updateWhenIdle === true,
        busyAgentCount: () => this.agentManager.countAgentsWithWorkInFlight(),
      },
      listProjects: () => this.projectRegistry.list(),
      // Diagnostics report both the active count and total archived history.
      listWorkspaces: () => this.workspaceRegistry.listAll(),
      logger: this.sessionLogger,
      getPermissions: () => this.getPermissions(),
      hubRelationships: options.hubRelationships,
      reloadConfig: () => daemonConfigStore.reload(() => this.canSetWorkerPermissionLevel()),
    });
    this.hubExecutionController = options.hubExecutionAgents
      ? new HubExecutionController({
          agents: options.hubExecutionAgents,
          validateAgentConfiguration: (input) =>
            providerSnapshotManager.validateAgentConfiguration(input),
          send: (message) => this.emit(message),
        })
      : null;
    this.daemonConfigStore = daemonConfigStore;
    this.sharedConfiguration = new SharedConfigurationService(daemonConfigStore);
    this.terminalManager = terminalManager;
    this.terminalController = new TerminalSessionController({
      terminalManager,
      emit: (msg) => this.emit(msg),
      hasBinaryChannel: () => this.onBinaryMessage !== null,
      supportsChunkedReplay: (source) =>
        this.supportsForSource(CLIENT_CAPS.terminalChunkedReplay, source),
      isPathWithinRoot: (rootPath, candidatePath) => this.isPathWithinRoot(rootPath, candidatePath),
      sessionLogger: this.sessionLogger,
      listTerminalWorkspaceRefs: () => this.listActiveWorkspaceRefs(),
      isScriptTerminal: (terminal) =>
        this.scriptRuntimeStore
          ?.listForWorkspace(terminal.workspaceId)
          .some((script) => script.terminalId === terminal.id) ?? false,
      subscribeTerminalMetadata: (listener) =>
        this.scriptRuntimeStore?.subscribe(listener) ?? (() => {}),
      getClientBufferedAmount: (source) => this.getTransportBufferedAmount(source),
    });
    this.agentDirectory = new AgentDirectory({
      manager: this.agentManager,
      storage: this.agentStorage,
      workspaces: this.workspaceRegistry,
      listWorkspaceProjectKeys: (workspaceIds) => this.listWorkspaceProjectKeys(workspaceIds),
      resolveProjectPlacement: (workspaceId) =>
        this.buildProjectPlacementForWorkspaceId(workspaceId),
      projectLive: (agent) => this.buildAgentPayload(agent),
      projectStored: (record) => this.buildStoredAgentPayload(record),
      isProviderVisible: (provider) => this.isProviderVisibleToClient(provider),
      isStoredProviderAvailable: (record) =>
        isStoredAgentProviderAvailable(
          record,
          new Set(this.providerSnapshotManager.listRegisteredProviderIds()),
        ),
    });
    this.agentUpdates = createAgentUpdatesService({
      includesWorkspace: (agent, backgroundVisibility) =>
        this.agentDirectory.includes(agent, backgroundVisibility),
      emit: (message) => this.emit(message),
      enrichAgentPayload: (payload) => this.enrichAgentPayload(payload),
      resolveLatestAgentPayload: async (agentId) => {
        const stored = await this.agentStorage.get(agentId);
        if (!stored) {
          return null;
        }
        if (!stored.archivedAt) {
          const live = this.agentManager.getAgent(agentId);
          if (live?.config) {
            return this.buildAgentPayload(live);
          }
        }
        return this.buildStoredAgentPayload(stored);
      },
      isProviderVisibleToClient: (provider) => this.isProviderVisibleToClient(provider),
      buildProjectPlacementForWorkspaceId: (workspaceId) =>
        this.buildProjectPlacementForWorkspaceId(workspaceId),
      resolveWorkspacePlacement: (workspaceId) => this.resolveWorkspacePlacementEntry(workspaceId),
      emitWorkspaceUpdateForWorkspaceId: (workspaceId) =>
        this.emitWorkspaceUpdateForWorkspaceId(workspaceId),
      sequenceAgentUpdate: (payload, agent, project, agentId, includeSequence, includeBackground) =>
        this.directorySync.sequenceAgentUpdate(
          payload,
          agent ? { agent, project } : null,
          agentId,
          includeSequence,
          includeBackground,
        ),
      logger: this.sessionLogger,
    });
    this.workspaceArchiveOperations = resolveWorkspaceArchiveOperations(workspaceArchiveOperations);
    this.workspaceArchiveFactory = resolveWorkspaceArchiveFactory(workspaceArchiveFactory);
    this.createAgentLifecycleDispatch = new CreateAgentLifecycleDispatch({
      paseoHome: this.paseoHome,
      worktreesRoot: this.worktreesRoot,
      agentManager: this.agentManager,
      workspaceArchive: this.createWorkspaceArchive(),
      createPaseoWorktreeWorkflow: (input) => this.createPaseoWorktreeWorkflow(input),
      archiveAgentForClose: (agentId) => this.archiveAgentForClose(agentId),
      emit: (message) => this.emit(message),
      emitAgentRemove: (agentId) => this.agentUpdates.removeAgent(agentId),
      logger: this.sessionLogger,
    });
    this.providerSnapshotManager = providerSnapshotManager;
    this.tunnelManager = tunnelManager ?? null;
    this.scriptRuntimeStore = scriptRuntimeStore ?? null;
    this.workspaceSetupObservation = workspaceSetupObservation ?? new WorkspaceSetupObservation();
    this.unsubscribeSetupObservation = this.workspaceSetupObservation.subscribe(
      (workspaceId, snapshot, statusChanged) => {
        if (statusChanged)
          void this.emitWorkspaceUpdateForWorkspaceId(workspaceId).catch((error) =>
            this.sessionLogger.warn({ err: error, workspaceId }, "Failed to publish setup status"),
          );
        this.emitSubscribedEvent({
          type: "workspace_setup_progress",
          payload: { workspaceId, ...snapshot },
        });
      },
    );
    this.workspaceSetupRuntime = resolveWorkspaceSetupRuntime(workspaceSetupRuntime);
    this.serviceProxy = serviceProxy ?? null;
    this.serviceProxyPublicBaseUrl = serviceProxyPublicBaseUrl ?? null;
    this.getDaemonTcpPort = getDaemonTcpPort ?? null;
    this.getDaemonTcpHost = getDaemonTcpHost ?? null;
    this.resolveScriptHealth = resolveScriptHealth ?? null;
    this.workspaceScripts = createWorkspaceScriptsService({
      scriptRuntimeStore: this.scriptRuntimeStore,
      terminalManager: this.terminalManager,
      tunnelManager: this.tunnelManager,
      serviceProxy: this.serviceProxy,
      projectRegistry: this.projectRegistry,
      getDaemonTcpPort: this.getDaemonTcpPort,
      serviceProxyPublicBaseUrl: this.serviceProxyPublicBaseUrl,
      projectConfigStore: this.projectConfigStore,
      workspaceRegistry: this.workspaceRegistry,
      workspaceRuntimeStore: this.workspaceRuntimeStore,
      getDaemonTcpHost: this.getDaemonTcpHost,
      resolveScriptHealth: this.resolveScriptHealth,
      logger: this.sessionLogger,
      lifecycle: this.commandLifecycle,
      emit: (message) => this.emit(message),
      publishStatusUpdate: (message) => {
        if (publishScriptStatusUpdate) publishScriptStatusUpdate(message);
        else this.emit(message);
      },
      spawnWorkspaceScript,
      assertAutomationAllowed: (workspaceId) =>
        assertWorkspaceAutomationAllowedForWorkspace(this.workspaceRegistry, workspaceId),
      getGlobalServicePorts: () => this.daemonConfigStore.readServicePorts(),
      appIdle: options.appIdle,
      captureInactivityRoute: () => {
        const source = this.delivery.currentSource;
        return ({ projectId }) => ({
          owner: source ?? this,
          route: () =>
            source && this.canOwnAppIdleActor(source, projectId)
              ? (options.previewInactivityRoute?.(source) ?? "unknown")
              : "unknown",
        });
      },
    });
    this.workspaceDirectory = new WorkspaceDirectory({
      getArchivingAt: (workspaceId) => this.workspaceArchiveOperations.getArchivingAt(workspaceId),
      logger: this.sessionLogger,
      projectRegistry: this.projectRegistry,
      workspaceRegistry: this.workspaceRegistry,
      listAgentPayloads: (workspaceIds) =>
        this.listAgentPayloads({ workspaceIds, includeBackground: true, includeAncestors: true }),
      archivedAgentUpdates: (ids) => this.agentStorage.archivedAgentUpdates(ids),
      workspaceLastUserMessageTimes: (workspaceIds) =>
        this.agentDirectory.workspaceLastUserMessageTimes(workspaceIds),
      listProviderSubagentActivity: async () => this.agentManager.listProviderSubagentActivity(),
      listTerminalActivityContributions: () => this.listTerminalActivityContributions(),
      isProviderVisibleToClient: (provider) => this.isProviderVisibleToClient(provider),
      isInternalProject: (project) => isBotsHomeProject(this.paseoHome, project),
      resolveWorkspaceName: (workspace, nameOptions) =>
        this.resolveWorkspaceDescriptorName(workspace, nameOptions),
      resolveWorkspaceBranch: (workspace) =>
        this.workspaceRuntimeStore.get(workspace.cwd)?.git.currentBranch ??
        workspace.branch ??
        null,
      buildWorkspaceDescriptor: (input) => this.buildWorkspaceDescriptor(input),
    });

    this.voiceSessions = new VoiceSessions(
      {
        managedVoice: options.managedVoice,
        host: {
          emit: (msg) => this.emit(msg),
          loadAgent: (agentId) =>
            ensureAgentLoaded(agentId, {
              agentManager: this.agentManager,
              agentStorage: this.agentStorage,
              initializationAdmission: this.remoteProviderInitializationAdmission(),
              logger: this.sessionLogger,
            }),
          reloadAgentSession: (agentId, overrides, reloadOptions) =>
            this.agentManager.reloadAgentSession(agentId, overrides, {
              ...reloadOptions,
              initializationAdmission: this.remoteProviderInitializationAdmission(),
            }),
          rewriteClosedAgentConfig: (rewrite) =>
            this.agentManager.rewriteClosedAgentConfig(rewrite),
          sendSpokenInput: async (agentId, text) => {
            await this.handleSendAgentMessage(
              agentId,
              text,
              undefined,
              undefined,
              undefined,
              undefined,
              { spokenInput: true },
            );
          },
          interruptAgentIfRunning: (agentId) => this.interruptAgentIfRunning(agentId),
          hasActiveAgentRun: (agentId) => this.hasActiveAgentRun(agentId),
          approvals: {
            // Site sign-in prompts carry credentials and are answered on screen only.
            pending: (agentId) =>
              [...(this.agentManager.getAgent(agentId)?.pendingPermissions.values() ?? [])].filter(
                (request) => !this.agentManager.hasSitePrompt(agentId, request.id),
              ),
            subscribe: (agentId, onChange) =>
              this.agentManager.subscribe(() => onChange(), { agentId }),
            respond: (agentId, requestId, response) =>
              this.answerPermissionByVoice({
                type: "agent_permission_response",
                agentId,
                requestId,
                response,
              }),
          },
        },
        logger: this.sessionLogger,
        sessionId: this.sessionId,
        sttLanguage,
        tts,
        stt,
        voice,
        voiceBridge,
        dictation,
      },
      this.delivery,
      () => this.refreshObservationProducers(),
    );

    this.sessionLogger.trace({}, "agent.session.lifecycle.created");
  }

  updateAppVersion(appVersion: string | null): void {
    if (appVersion && appVersion !== this.appVersion) {
      this.appVersion = appVersion;
    }
  }

  updateClientCapabilities(
    capabilities: Record<string, unknown> | null,
    source?: object,
    appVersion = this.appVersion,
  ): void {
    this.clientCapabilities = parseClientCapabilities(capabilities);
    if (source) {
      this.delivery.attach(source, capabilities?.[CLIENT_CAPS.ownedSubscriptions] === true);
      this.clientSources.set(source, {
        capabilities: this.clientCapabilities,
        appVersion,
        activity: this.clientSources.get(source)?.activity ?? null,
        pushToken: this.clientSources.get(source)?.pushToken ?? null,
        voipToken: this.clientSources.get(source)?.voipToken ?? null,
        appBadge: this.clientSources.get(source)?.appBadge,
        notificationSound: this.clientSources.get(source)?.notificationSound,
      });
      this.refreshObservationProducers();
      // COMPAT(ownedSubscriptions): added in v0.8.0, remove capability-driven legacy host registration after 2027-03-09.
      if (
        !this.delivery.isModern(source) &&
        this.authorization.allowsPermission("workspace.write")
      ) {
        const host = BrowserAutomationHostCapabilitySchema.safeParse(capabilities?.browser_host);
        if (host.success && this.browserToolsBroker) {
          const request = {
            type: "browser.host.register.request" as const,
            requestId: uuidv4(),
            hostKind: host.data.hostKind,
            label: host.data.label,
            instanceId: host.data.instanceId,
            supportedCommands: host.data.supportedCommands,
          };
          void this.delivery
            .request(source, request, () => this.registerBrowserHost(request, false))
            .catch((error) =>
              this.sessionLogger.warn({ err: error }, "Failed to register legacy browser host"),
            );
        }
      }
    }
  }

  clearAgentTimelineSubscription(source: object): void {
    this.providerCatalogSession.revokeSetup(source);
    this.invalidateMcpAppsSession();
    void this.delivery
      .detach(source)
      .catch((err) => this.sessionLogger.error({ err }, "Failed to release source subscriptions"));
    this.clientSources.delete(source);
    if (this.clientSources.size === 0) void this.retireWorkspaceManagement();
    this.appIdle?.reconcileActor(source);
    this.refreshObservationProducers();
    this.workspaceObservation.scheduleReconcile();
  }

  private async compareTimelineCursors(
    agentIds: string[],
    cursors: Record<string, AgentTimelineCursor>,
    source?: object,
  ): Promise<Record<string, "current" | "behind">> {
    const timelines: Record<string, "current" | "behind"> = {};
    for (const agentId of agentIds) {
      const cursor = cursors[agentId];
      if (!cursor) continue;
      const head = await this.agentManager.getLoadedTimelineHead(agentId);
      // The client holds the epoch it was sent, which for a client that cannot apply rewinds
      // changes with every retirement.
      const epoch = head ? this.wireEpoch(head.epoch, head.retirementCount, source) : null;
      timelines[agentId] =
        head && epoch === cursor.epoch && head.seq === cursor.seq ? "current" : "behind";
    }
    return timelines;
  }

  private async answerTimelineFreshness(
    agentIds: string[],
    cursors: Record<string, AgentTimelineCursor>,
    source?: object,
  ): Promise<{
    timelines: Record<string, "current" | "behind">;
    agents: Record<string, AgentSnapshotPayload>;
  }> {
    const snapshots = await Promise.all(
      agentIds.flatMap((agentId) => {
        const agent = cursors[agentId] ? this.agentManager.getAgent(agentId) : null;
        return agent ? [this.buildAgentPayload(agent)] : [];
      }),
    );
    // Compared after the await, so a row appended while reading the snapshots answers behind.
    const timelines = await this.compareTimelineCursors(agentIds, cursors, source);
    const agents: Record<string, AgentSnapshotPayload> = {};
    for (const snapshot of snapshots) {
      if (timelines[snapshot.id] === "current") agents[snapshot.id] = snapshot;
    }
    return { timelines, agents };
  }

  private async handleAgentTimelineSubscription(
    msg: Extract<SessionInboundMessage, { type: "agent.timeline.set_subscription.request" }>,
    source?: object,
  ): Promise<void> {
    const agentIds = [...new Set(msg.agentIds)].sort();
    // Attach before comparing: a row appended after the comparison reaches this owner live.
    const { owner, sentAgentIds } = this.subscribeAgentTimelines(agentIds);
    const freshness = msg.cursors
      ? await this.answerTimelineFreshness(agentIds, msg.cursors, source)
      : null;
    // The client drops messages for a subscription until the response names it, so a chat that was
    // sent anything already is behind. Nothing may await between this and the response.
    for (const agentId of sentAgentIds) {
      if (freshness?.timelines[agentId] !== "current") continue;
      freshness.timelines[agentId] = "behind";
      delete freshness.agents[agentId];
    }
    this.emitForSource(
      {
        type: "agent.timeline.set_subscription.response",
        payload: {
          agentIds,
          requestId: msg.requestId,
          subscriptionId: owner.responseId,
          ...freshness,
        },
      },
      source,
    );
  }

  private subscribeAgentTimelines(agentIds: string[]): TimelineSubscription {
    const owner = this.delivery.begin("timelines", undefined, (id) => {
      this.timelineSubscriptions.delete(id);
      this.refreshObservationProducers();
      this.workspaceObservation.scheduleReconcile();
    });
    const subscription: TimelineSubscription = {
      owner,
      agentIds: new Set(agentIds),
      sentAgentIds: new Set(),
    };
    this.timelineSubscriptions.set(owner.id, subscription);
    this.refreshObservationProducers();
    this.workspaceObservation.scheduleReconcile({ immediate: true });
    return subscription;
  }

  private sendToTimelineSubscription(
    subscription: TimelineSubscription,
    agentId: string,
    message: SessionOutboundMessage,
  ): void {
    subscription.sentAgentIds.add(agentId);
    subscription.owner.emit(message);
  }

  // COMPAT(timelineItemCapabilities): plugin items added in v0.8.0, notifications in v0.7.2,
  // provider switches in v0.18.0. Remove each gate after its client floor advances.
  private supportsTimelineItem(item: { type: string }, source?: object): boolean {
    let capability: ClientCapability;
    if (item.type === "notification") capability = CLIENT_CAPS.timelineNotifications;
    else if (item.type === "plugin") capability = CLIENT_CAPS.pluginTimelineItems;
    else if (item.type === "provider_switch") capability = CLIENT_CAPS.timelineProviderSwitches;
    else return true;
    return source ? this.supportsForSource(capability, source) : this.supports(capability);
  }

  private forwardAgentStream(
    event: Extract<AgentManagerEvent, { type: "agent_stream" }>,
    serializedEvent: Extract<SessionOutboundMessage, { type: "agent_stream" }>["payload"]["event"],
  ): void {
    const attention = serializedEvent.type === "attention_required";
    if (attention) {
      this.emit({
        type: "agent_attention_required",
        payload: {
          agentId: event.agentId,
          reason: serializedEvent.reason,
          timestamp: serializedEvent.timestamp,
          shouldNotify: serializedEvent.shouldNotify,
          ...(serializedEvent.notification ? { notification: serializedEvent.notification } : {}),
        },
      });
    }
    const payload = this.buildAgentStreamPayload(event, serializedEvent);
    const messageFor = (source?: object): SessionOutboundMessage => ({
      type: "agent_stream",
      payload:
        payload.epoch === undefined
          ? payload
          : {
              ...payload,
              epoch: this.wireEpoch(payload.epoch, event.retirementCount ?? 0, source),
            },
    });
    for (const subscription of this.timelineSubscriptions.values()) {
      const source = subscription.owner.source;
      if (!subscription.agentIds.has(event.agentId)) continue;
      if (
        attention &&
        (this.delivery.isModern(source) ||
          this.supportsForSource(CLIENT_CAPS.selectiveAgentTimeline, source))
      )
        continue;
      if (
        serializedEvent.type === "timeline" &&
        !this.supportsTimelineItem(serializedEvent.item, source)
      )
        continue;
      this.sendToTimelineSubscription(subscription, event.agentId, messageFor(source));
    }
    // COMPAT(ownedSubscriptions): added in v0.8.0, remove implicit timeline delivery after 2027-03-09.
    for (const [source, { capabilities }] of this.clientSources) {
      if (this.delivery.isModern(source) || capabilities.has(CLIENT_CAPS.selectiveAgentTimeline))
        continue;
      if (
        serializedEvent.type === "timeline" &&
        !this.supportsTimelineItem(serializedEvent.item, source)
      )
        continue;
      const alreadyDelivered = [...this.timelineSubscriptions.values()].some(
        (subscription) =>
          subscription.owner.source === source && subscription.agentIds.has(event.agentId),
      );
      if (!alreadyDelivered) this.onMessageToSource?.(source, messageFor(source));
    }
    if (
      this.clientSources.size === 0 &&
      !this.supports(CLIENT_CAPS.selectiveAgentTimeline) &&
      this.timelineSubscriptions.size === 0
    )
      this.emit(messageFor());
  }

  // COMPAT(timelineRewindOperations): added in v0.18.0, remove after 2027-05-25 with
  // ./session/legacy-rewind-epoch. A client that cannot apply rewinds sees each one as a new epoch.
  private appliesRewinds(source?: object): boolean {
    return source
      ? this.supportsForSource(CLIENT_CAPS.timelineRewindOperations, source)
      : this.supports(CLIENT_CAPS.timelineRewindOperations);
  }

  private wireEpoch(epoch: string, retirementCount: number, source?: object): string {
    return this.appliesRewinds(source) ? epoch : legacyWireEpoch(epoch, retirementCount);
  }

  private readWireCursor(
    cursor: { epoch: string; seq: number },
    source?: object,
  ): AgentTimelineCursor {
    return this.appliesRewinds(source) ? cursor : readLegacyWireCursor(cursor);
  }

  supports(capability: ClientCapability): boolean {
    const source = this.delivery.currentSource;
    return source
      ? this.supportsForSource(capability, source)
      : this.clientCapabilities.has(capability);
  }

  supportsForSource(capability: ClientCapability, source: object): boolean {
    return (
      this.clientSources.get(source)?.capabilities.has(capability) ??
      this.clientCapabilities.has(capability)
    );
  }

  emitProjectUpdate(update: ProjectUpdate): Promise<void> {
    if (!this.wantsEvent("project.update")) return Promise.resolve();
    const queued = this.projectUpdateQueue
      .catch(() => undefined)
      .then(() => this.publishProjectUpdate(update));
    this.projectUpdateQueue = queued;
    return queued;
  }

  private async publishProjectUpdate(update: ProjectUpdate): Promise<void> {
    if (!this.wantsEvent("project.update")) return;
    if (update.kind === "upsert" && isBotsHomeProject(this.paseoHome, update.project)) return;
    const projectedPayload =
      update.kind === "upsert"
        ? { kind: "upsert" as const, project: await this.buildProjectDescriptor(update.project) }
        : update;
    if (!this.wantsEvent("project.update")) return;
    const message: SessionOutboundMessage = {
      type: "project.update",
      payload: this.directorySync.sequenceProjectUpdate(projectedPayload, true),
    };
    this.emit(message);
  }

  async emitWorkspaceUpdateForWorkspaceId(workspaceId: string): Promise<void> {
    await this.emitWorkspaceUpdatesForWorkspaceIds([workspaceId]);
  }

  private async emitCreatedWorkspaceUpdate(
    workspace: WorkspaceDescriptorPayload,
    optimisticStatus?: WorkspaceDescriptorPayload["status"],
  ): Promise<void> {
    if (this.workspaceUpdatesSubscriptions.size > 0) {
      await this.emitWorkspaceUpdatesForWorkspaceIds(
        [workspace.id],
        optimisticStatus ? { optimisticStatus } : undefined,
      );
      return;
    }
    // COMPAT(workspaceCreateCausalUpdate): added in v0.1.106, remove after 2027-01-12.
    // Older clients create before subscribing and require the causal update beside the response.
    if (workspace.background) return;
    this.emit({
      type: "workspace_update",
      payload: {
        kind: "upsert",
        workspace: optimisticStatus ? { ...workspace, status: optimisticStatus } : workspace,
      },
    });
  }

  private readonly publishWorkspaceArchiveUpdates = (
    workspaceIds: Iterable<string>,
  ): Promise<void> =>
    this.onWorkspaceArchiveUpdate?.(workspaceIds) ??
    this.emitWorkspaceUpdatesForWorkspaceIds(workspaceIds);

  async emitWorkspaceUpdatesForExternalWorkspaceIds(workspaceIds: Iterable<string>): Promise<void> {
    await this.emitWorkspaceUpdatesForWorkspaceIds(workspaceIds);
  }

  async syncWorkspaceGitObserversForExternalWorkspaceIds(
    workspaceIds: Iterable<string>,
  ): Promise<void> {
    if (!this.delivery.hasDemand("workspaces") && !this.wantsEvent("checkout_status_update"))
      return;
    await this.workspaceObservation.reconcileNow();
    await Promise.all(
      Array.from(new Set(workspaceIds)).map(async (workspaceId) => {
        const workspace = await this.workspaceRegistry.get(workspaceId);
        if (
          workspace &&
          !workspace.archivedAt &&
          this.workspaceObservation.isObservingGitCwd(workspace.cwd)
        ) {
          // Reconciliation read Git before this session started observing, so the observer has
          // no change to report. A directory that just became Git still needs its status.
          await this.publishCurrentCheckoutStatus(workspace, { force: false });
        }
      }),
    );
  }

  private async publishCurrentCheckoutStatus(
    workspace: PersistedWorkspaceRecord,
    options: { force: boolean },
  ): Promise<void> {
    if (workspace.kind === "directory" || !this.wantsEvent("checkout_status_update")) return;
    const snapshot = await this.workspaceGitService.getSnapshot(workspace.cwd, {
      includeForge: false,
    });
    this.checkoutSession.emitStatusUpdate(workspace.cwd, snapshot, options);
  }

  async warmWorkspaceGitDataForWorkspace(workspace: PersistedWorkspaceRecord): Promise<void> {
    if (!workspace.background) {
      this.workspaceObservation.touchWorkspace(workspace.workspaceId);
    }
    await this.emitWorkspaceUpdateForWorkspaceId(workspace.workspaceId);
    await this.workspaceObservation.reconcileNow();
  }

  async refreshRecoveredWorkspaceForExternalMutation(
    workspace: PersistedWorkspaceRecord,
  ): Promise<void> {
    try {
      await this.agentUpdates.flushPendingUpdates();
      if (!workspace.background) {
        this.workspaceObservation.touchWorkspace(workspace.workspaceId);
      }
      await this.emitWorkspaceUpdateForWorkspaceId(workspace.workspaceId);
      await this.workspaceObservation.reconcileNow();
      // Recovery can refresh Git before this session starts observing again.
      // Publish the current status to replace any read made while archived.
      if (this.workspaceObservation.isObservingGitCwd(workspace.cwd)) {
        await this.publishCurrentCheckoutStatus(workspace, { force: true });
      }
    } catch (error) {
      this.sessionLogger.warn(
        { err: error, workspaceId: workspace.workspaceId },
        "Failed to warm git observer after workspace recovery",
      );
      try {
        await this.emitWorkspaceUpdateForWorkspaceId(workspace.workspaceId);
      } catch (emitError) {
        this.sessionLogger.warn(
          { err: emitError, workspaceId: workspace.workspaceId },
          "Failed to emit workspace update after recovery",
        );
      }
    }
  }

  /**
   * Get the client's current activity state
   */
  private currentClientMetadata() {
    const source = this.delivery.currentSource;
    if (!source) throw new Error("Client control has no source");
    let metadata = this.clientSources.get(source);
    if (!metadata) {
      // COMPAT(ownedSubscriptions): added in v0.8.0, remove socketless legacy session adapter after 2027-03-09.
      metadata = {
        capabilities: this.clientCapabilities,
        appVersion: this.appVersion,
        activity: null,
        pushToken: null,
        voipToken: null,
      };
      this.clientSources.set(source, metadata);
    }
    return metadata;
  }

  public getClientActivity(source = this.delivery.currentSource): ClientActivity | null {
    return source ? (this.clientSources.get(source)?.activity ?? null) : null;
  }

  /** Most recent heartbeat activity across this connection's sources. */
  public getMostRecentClientActivityAt(): Date | null {
    let latestMs: number | null = null;
    for (const { activity } of this.clientSources.values()) {
      if (!activity) continue;
      const at = activity.lastActivityAt.getTime();
      if (Number.isFinite(at) && (latestMs === null || at > latestMs)) latestMs = at;
    }
    return latestMs === null ? null : new Date(latestMs);
  }

  private getFocusedAgentSelectionForCwd(cwd: string):
    | {
        provider?: string | null;
        model?: string | null;
        thinkingOptionId?: string | null;
      }
    | undefined {
    const focusedAgentId = this.getClientActivity()?.focusedAgentId;
    if (!focusedAgentId) {
      return undefined;
    }

    const agent = this.agentManager.getAgent(focusedAgentId);
    if (!agent || agent.cwd !== cwd) {
      return undefined;
    }

    return {
      provider: agent.provider,
      model: agent.runtimeInfo?.model ?? agent.config.model ?? null,
      thinkingOptionId:
        agent.runtimeInfo?.thinkingOptionId ?? agent.config.thinkingOptionId ?? null,
    };
  }

  private getFocusedOrFallbackAgentSelectionForCwd(
    cwd: string,
    fallback?: {
      provider?: string | null;
      model?: string | null;
      thinkingOptionId?: string | null;
    },
  ):
    | {
        provider?: string | null;
        model?: string | null;
        thinkingOptionId?: string | null;
      }
    | undefined {
    const focused = this.getFocusedAgentSelectionForCwd(cwd);
    if (focused) {
      return focused;
    }
    if (!fallback?.provider) {
      return undefined;
    }
    return {
      provider: fallback.provider,
      model: fallback.model ?? null,
      thinkingOptionId: fallback.thinkingOptionId ?? null,
    };
  }

  private getAgentSelectionFromSnapshot(
    config: {
      provider: string;
      model?: string | null;
      thinkingOptionId?: string | null;
    },
    runtimeInfo?: {
      model?: string | null;
      thinkingOptionId?: string | null;
    },
  ) {
    return {
      provider: config.provider,
      model: runtimeInfo?.model ?? config.model ?? null,
      thinkingOptionId: runtimeInfo?.thinkingOptionId ?? config.thinkingOptionId ?? null,
    };
  }

  private readStructuredGenerationDaemonConfig(): StructuredGenerationDaemonConfig {
    return {
      metadataGeneration: this.daemonConfigStore.get().metadataGeneration,
    };
  }

  public getRuntimeMetrics(): SessionRuntimeMetrics {
    const terminalMetrics = this.terminalController.getMetrics();
    const workspaceGitMetrics = this.workspaceObservation.getMetrics();
    return {
      terminalDirectorySubscriptionCount: terminalMetrics.directorySubscriptionCount,
      terminalSubscriptionCount: terminalMetrics.streamSubscriptionCount,
      workspaceGitWatchedDirectoryCount: workspaceGitMetrics.watchedDirectoryCount,
      workspaceGitWorkspaceRecordCount: workspaceGitMetrics.workspaceRecordCount,
      workspaceGitSubscriptionCount: workspaceGitMetrics.subscriptionCount,
      inflightRequests: this.inflightRequests,
      peakInflightRequests: this.peakInflightRequests,
    };
  }

  public emitServerMessage(message: SessionOutboundMessage): void {
    this.emit(message);
  }

  /**
   * Send initial state to client after connection
   */
  public async sendInitialState(): Promise<void> {
    // No unsolicited agent list hydration. Callers must use fetch_agents_request.
  }

  /**
   * Interrupt the agent's active run so the next prompt starts a fresh turn.
   * Returns once the manager confirms the stream has been cancelled.
   */
  private async interruptAgentIfRunning(agentId: string): Promise<void> {
    const snapshot = this.agentManager.getAgent(agentId);
    if (!snapshot) {
      this.sessionLogger.trace({ agentId }, "agent.session.interrupt.not_found");
      throw new Error(`Agent ${agentId} not found`);
    }

    const hasInFlightRun = this.agentManager.hasInFlightRun(agentId);
    if (!hasInFlightRun) {
      this.sessionLogger.trace(
        {
          agentId,
          provider: snapshot.provider,
          lifecycle: snapshot.lifecycle,
          hasInFlightRun,
        },
        "agent.session.interrupt.skip_not_running",
      );
      return;
    }

    this.sessionLogger.debug(
      { agentId, lifecycle: snapshot.lifecycle, hasInFlightRun },
      "interruptAgentIfRunning: interrupting",
    );

    const t0 = Date.now();
    const cancellation = await this.agentManager.cancelAgentRun(agentId);
    this.sessionLogger.debug(
      { agentId, cancellation: cancellation.status, durationMs: Date.now() - t0 },
      "interruptAgentIfRunning: cancelAgentRun completed",
    );
    if (cancellation.status === "refused") {
      this.sessionLogger.warn(
        { agentId },
        "interruptAgentIfRunning: reported running but no active run was cancelled",
      );
      throw new AgentRunCancellationError(agentId, "stop");
    }
  }

  private hasActiveAgentRun(agentId: string | null): boolean {
    if (!agentId) {
      return false;
    }
    return this.agentManager.hasInFlightRun(agentId);
  }

  private handleAgentRunError(agentId: string, error: unknown, context: string): void {
    const message = errorToFriendlyMessage(error);
    this.sessionLogger.error({ err: error, agentId, context }, `${context} for agent ${agentId}`);
    this.emit({
      type: "activity_log",
      payload: {
        id: uuidv4(),
        timestamp: new Date(),
        type: "error",
        content: `${context}: ${message}`,
      },
    });
  }

  /**
   * Subscribe to AgentManager events and forward them to the client
   */
  private refreshObservationProducers(): void {
    const legacy = this.delivery.hasLegacySources();
    const workspaces =
      legacy || this.delivery.hasDemand("workspaces") || this.wantsEvent("checkout_status_update");
    const agents =
      workspaces ||
      this.delivery.hasDemand("agents") ||
      this.delivery.hasDemand("timelines") ||
      this.voiceSessions.hasDemand ||
      this.wantsEvent("agent_attention_required") ||
      this.wantsEvent("agent_permission_request") ||
      this.wantsEvent("agent_permission_resolved") ||
      this.wantsEvent("agent.provider_subagents.update") ||
      this.wantsEvent("agent.background_work.update");
    if (agents && !this.unsubscribeAgentEvents) this.subscribeToAgentEvents();
    if (!agents) {
      this.unsubscribeAgentEvents?.();
      this.unsubscribeAgentEvents = null;
    }
    this.refreshWorkspaceProducers(workspaces);
    this.refreshCatalogProducers(legacy);
  }

  private refreshWorkspaceProducers(observing: boolean): void {
    if (observing) {
      this.subscribeWorkspaceProducers();
    } else {
      this.unsubscribeWorkspaceProducers();
    }
  }

  private subscribeWorkspaceProducers(): void {
    this.unsubscribeProjectMutations ??=
      this.projectRegistry.subscribeToMutations?.((mutation) =>
        this.enqueueRegistryMutation(() => this.handleProjectMutation(mutation)),
      ) ?? null;
    this.unsubscribeWorkspaceMutations ??=
      this.workspaceRegistry.subscribeToMutations?.((mutation) =>
        this.enqueueRegistryMutation(() => this.handleWorkspaceMutation(mutation)),
      ) ?? null;
    this.unsubscribeBeforeWorkspacePublish ??=
      this.workspaceRegistry.subscribeBeforePublish?.(() =>
        this.agentUpdates.flushPendingUpdates(),
      ) ?? null;
    this.unsubscribeTerminalWorkspaceContributionEvents ??=
      this.terminalManager?.subscribeTerminalWorkspaceContributionChanged((event) => {
        this.workspaceObservation.scheduleReconcile();
        void this.emitWorkspaceUpdateForTerminalContribution(event).catch((error) =>
          this.sessionLogger.warn(
            { err: error, terminalId: event.terminalId },
            "Failed to emit workspace terminal contribution",
          ),
        );
      }) ?? null;
    this.unsubscribeProjectConfigChanges ??= this.projectConfigStore.onChanged((repoRoot) => {
      if (this.workspaceObservation.isObservingCwd(repoRoot)) {
        return;
      }
      void this.emitWorkspaceUpdateForCwd(repoRoot).catch((error) =>
        this.sessionLogger.warn(
          { err: error, cwd: repoRoot },
          "Failed to emit workspace update after shared paseo.json change",
        ),
      );
    });
  }

  private unsubscribeWorkspaceProducers(): void {
    this.unsubscribeProjectMutations?.();
    this.unsubscribeProjectMutations = null;
    this.unsubscribeWorkspaceMutations?.();
    this.unsubscribeWorkspaceMutations = null;
    this.unsubscribeBeforeWorkspacePublish?.();
    this.unsubscribeBeforeWorkspacePublish = null;
    this.unsubscribeTerminalWorkspaceContributionEvents?.();
    this.unsubscribeTerminalWorkspaceContributionEvents = null;
    this.unsubscribeProjectConfigChanges?.();
    this.unsubscribeProjectConfigChanges = null;
  }

  private refreshCatalogProducers(legacy: boolean): void {
    this.hubExecutionController?.setObserving(
      legacy ||
        this.wantsEvent("hub.execution.agent.update") ||
        this.wantsEvent("hub.execution.agent.stream"),
    );
    if (this.wantsEvent("providers_snapshot_update")) this.providerCatalogSession.start();
    else this.providerCatalogSession.stopObserving();
    if (
      legacy ||
      this.wantsEvent("status.plugin_catalog_changed") ||
      this.wantsEvent("status.plugin_settings_changed")
    )
      this.unsubscribePluginChanges ??= this.subscribeToPluginChanges(this.pluginRuntime);
    else {
      this.unsubscribePluginChanges?.();
      this.unsubscribePluginChanges = null;
    }
    if (this.wantsEvent("status.usage_report_changed"))
      this.unsubscribeUsageReports ??=
        this.pluginRuntime?.subscribeUsageReports?.((report) => {
          this.emit({ type: "status", payload: { status: "usage_report_changed", report } });
        }) ?? null;
    else {
      this.unsubscribeUsageReports?.();
      this.unsubscribeUsageReports = null;
    }
  }

  private enqueueRegistryMutation(handleMutation: () => Promise<void>): Promise<void> {
    const next = this.registryMutationQueue.then(handleMutation);
    this.registryMutationQueue = next.catch(() => {});
    return next;
  }

  private async handleWorkspaceMutation(mutation: WorkspaceMutation): Promise<void> {
    try {
      if (this.isCleanedUp) {
        return;
      }
      const removedOrArchived =
        mutation.kind === "archive" ||
        mutation.kind === "remove" ||
        Boolean(mutation.workspace?.archivedAt);
      if (removedOrArchived) {
        this.workspaceObservation.forgetWorkspace(mutation.workspaceId);
      }
      if (this.isCleanedUp) {
        return;
      }
      await this.agentUpdates.flushPendingUpdates();
      await this.emitWorkspaceUpdatesForWorkspaceIds(
        [mutation.workspaceId],
        mutation.expectsInitialAgent ? { optimisticStatus: "running" } : undefined,
      );
      if (this.isCleanedUp) {
        return;
      }
      // Not awaited: the registry write resolves only after every session's listener, and clients
      // already have the update. An observation pass can take as long as its slowest read.
      this.workspaceObservation.scheduleReconcile({ immediate: true });
    } catch (error) {
      this.sessionLogger.warn(
        { err: error, workspaceId: mutation.workspaceId, mutationKind: mutation.kind },
        "Failed to apply workspace mutation to session",
      );
    }
  }

  private async handleProjectMutation(mutation: ProjectMutation): Promise<void> {
    for (const subscription of this.workspaceUpdatesSubscriptions.values()) {
      await this.handleProjectMutationForSubscription(mutation, subscription);
    }
  }

  private async handleProjectMutationForSubscription(
    mutation: ProjectMutation,
    subscription: WorkspaceUpdatesSubscriptionState,
  ): Promise<void> {
    try {
      if (this.isCleanedUp) {
        return;
      }
      const projectWorkspaceIds = (await this.workspaceRegistry.listActive())
        .filter(
          (workspace) =>
            workspace.projectId === mutation.projectId &&
            !this.workspaceRegistry.isBroadcastDeferred?.(workspace.workspaceId),
        )
        .map((workspace) => workspace.workspaceId);

      if (mutation.kind === "remove") {
        // Archived workspaces can still represent an empty project in this subscription.
        for (const [workspaceId, update] of subscription.lastEmittedByWorkspaceId) {
          const projectId =
            update.kind === "upsert" ? update.workspace.projectId : update.emptyProject?.projectId;
          if (projectId === mutation.projectId && !projectWorkspaceIds.includes(workspaceId)) {
            projectWorkspaceIds.push(workspaceId);
          }
        }
        const visibleWorkspaceIds = projectWorkspaceIds.filter((workspaceId) => {
          const lastEmitted = subscription.lastEmittedByWorkspaceId.get(workspaceId);
          return (
            lastEmitted?.kind === "upsert" ||
            (lastEmitted?.kind === "remove" &&
              lastEmitted.emptyProject?.projectId === mutation.projectId)
          );
        });
        let updateIds = visibleWorkspaceIds;
        if (
          updateIds.length === 0 &&
          subscription.visibleEmptyProjectIds?.has(mutation.projectId)
        ) {
          updateIds = [mutation.projectId];
        }
        if (updateIds.length === 0) {
          return;
        }
        for (const workspaceId of projectWorkspaceIds) {
          this.workspaceObservation.forgetWorkspace(workspaceId);
        }
        await this.enqueueWorkspaceUpdates(new Set(updateIds), subscription, {
          removedProjectId: mutation.projectId,
        });
        return;
      }

      if (mutation.kind === "archive" || mutation.project?.archivedAt) {
        for (const workspaceId of projectWorkspaceIds) {
          this.workspaceObservation.forgetWorkspace(workspaceId);
        }
      }
      await this.enqueueWorkspaceUpdates(new Set(projectWorkspaceIds), subscription, undefined);
    } catch (error) {
      this.sessionLogger.warn(
        { err: error, projectId: mutation.projectId, mutationKind: mutation.kind },
        "Failed to apply project mutation to session",
      );
    }
  }

  private supportsSubagentTimelineItem(
    item: AgentTimelineFetchResult["rows"][number]["item"],
    source?: object,
  ): boolean {
    // COMPAT(projectedSubagentTimeline): added after v0.8.0, remove gate after 2027-03-14.
    const supportsProjection = source
      ? this.supportsForSource(CLIENT_CAPS.projectedSubagentTimeline, source)
      : this.supports(CLIENT_CAPS.projectedSubagentTimeline);
    return supportsProjection && this.supportsTimelineItem(item, source);
  }

  private forwardProviderSubagentUpdate(
    update: Extract<AgentManagerEvent, { type: "provider_subagent" }>["event"],
  ): void {
    let message: SessionOutboundMessage;
    if (update.type === "upsert") {
      message = {
        type: "agent.provider_subagents.update",
        payload: { kind: "upsert", subagent: update.subagent },
      };
    } else if (update.type === "timeline") {
      message = {
        type: "agent.provider_subagents.update",
        payload: {
          kind: "timeline",
          parentAgentId: update.parentAgentId,
          subagentId: update.subagentId,
          provider: update.provider,
          item: update.row.item,
          timestamp: update.row.timestamp,
          seq: update.row.seq,
          epoch: update.epoch,
        },
      };
    } else {
      message = {
        type: "agent.provider_subagents.update",
        payload: {
          kind: "remove",
          parentAgentId: update.parentAgentId,
          subagentId: update.subagentId,
        },
      };
    }

    const parentAgentId =
      update.type === "upsert" ? update.subagent.parentAgentId : update.parentAgentId;
    const projectlessState = this.resolveAgentWorkspaceProjectlessState(parentAgentId);
    if (projectlessState === "unknown" && this.hasAnyLegacyProjectlessSource()) {
      void this.emitProviderSubagentAfterLookup(parentAgentId, update, message);
      return;
    }
    this.deliverProviderSubagentUpdate(update, message, projectlessState === true);
  }

  private async emitProviderSubagentAfterLookup(
    parentAgentId: string,
    update: ProviderSubagentManagerEvent,
    message: SessionOutboundMessage,
  ): Promise<void> {
    const projectless = await this.resolveAgentWorkspaceProjectless(parentAgentId);
    if (!this.isCleanedUp) {
      this.deliverProviderSubagentUpdate(update, message, projectless);
    }
  }

  private shouldDeliverProviderSubagentToSource(
    update: ProviderSubagentManagerEvent,
    isProjectlessAgent: boolean,
    source?: object,
  ): boolean {
    const allowsProjectless = source
      ? this.supportsForSource(CLIENT_CAPS.projectlessWorkspaces, source)
      : this.supports(CLIENT_CAPS.projectlessWorkspaces);
    if (isProjectlessAgent && !allowsProjectless) return false;
    return update.type !== "timeline" || this.supportsSubagentTimelineItem(update.row.item, source);
  }

  private projectProviderSubagentMessageForSource(
    update: ProviderSubagentManagerEvent,
    message: SessionOutboundMessage,
    source?: object,
  ): SessionOutboundMessage {
    if (update.type !== "upsert" || update.subagent.archivedAt == null) {
      return message;
    }
    const supportsArchive = source
      ? this.supportsForSource(CLIENT_CAPS.providerSubagentArchive, source)
      : this.supports(CLIENT_CAPS.providerSubagentArchive);
    if (supportsArchive) {
      return message;
    }
    return {
      type: "agent.provider_subagents.update",
      payload: {
        kind: "remove",
        parentAgentId: update.subagent.parentAgentId,
        subagentId: update.subagent.id,
      },
    };
  }

  private deliverProviderSubagentUpdate(
    update: ProviderSubagentManagerEvent,
    message: SessionOutboundMessage,
    isProjectlessAgent: boolean,
  ): void {
    const delivered = new Set<object>();
    for (const subscription of this.eventSubscriptions.values()) {
      if (!subscription.events.has("agent.provider_subagents.update")) continue;
      if (
        !this.shouldDeliverProviderSubagentToSource(
          update,
          isProjectlessAgent,
          subscription.owner.source,
        )
      )
        continue;
      subscription.owner.emit(
        this.projectProviderSubagentMessageForSource(update, message, subscription.owner.source),
      );
      delivered.add(subscription.owner.source);
    }
    if (this.clientSources.size === 0 || !this.onMessageToSource) {
      if (
        this.supports(CLIENT_CAPS.providerSubagents) &&
        this.shouldDeliverProviderSubagentToSource(update, isProjectlessAgent)
      ) {
        this.emit(this.projectProviderSubagentMessageForSource(update, message));
      }
      return;
    }
    for (const [source, { capabilities }] of this.clientSources) {
      if (
        delivered.has(source) ||
        this.delivery.isModern(source) ||
        !capabilities.has(CLIENT_CAPS.providerSubagents) ||
        !this.shouldDeliverProviderSubagentToSource(update, isProjectlessAgent, source)
      )
        continue;
      this.onMessageToSource(
        source,
        this.projectProviderSubagentMessageForSource(update, message, source),
      );
    }
  }

  private subscribeToAgentEvents(): void {
    if (this.unsubscribeAgentEvents) {
      this.unsubscribeAgentEvents();
    }

    this.unsubscribeAgentEvents = this.agentManager.subscribe(
      (event) => {
        if (event.type === "timeline_retirement") {
          this.deliverTimelineRetirement(event, this.rewindInitiators.get(event.agentId)).catch(
            (error) => {
              this.sessionLogger.error(
                { err: error, agentId: event.agentId },
                "Failed to deliver timeline retirement",
              );
            },
          );
          return;
        }

        if (event.type === "agent_removed") {
          if (event.internal) return;
          this.workspaceObservation.onAgentRemoved(event.agentId);
          void this.agentUpdates
            .removeAgent(event.agentId)
            .then(() => {
              if (event.workspaceId)
                return this.emitWorkspaceUpdateForWorkspaceId(event.workspaceId);
              return undefined;
            })
            .catch((error) => {
              this.sessionLogger.error(
                { err: error, agentId: event.agentId },
                "Failed to emit agent removal",
              );
            });
          return;
        }

        if (event.type === "agent_state") {
          this.sessionLogger.trace(
            {
              agentId: event.agent.id,
              provider: event.agent.provider,
              providerSessionId: event.agent.persistence?.sessionId ?? undefined,
              turnId: event.agent.activeForegroundTurnId ?? undefined,
              lifecycle: event.agent.lifecycle,
            },
            "agent.session.forward_update",
          );
          this.workspaceObservation.onAgentState({
            id: event.agent.id,
            workspaceId: event.agent.workspaceId,
            cwd: event.agent.cwd,
            internal: event.agent.internal,
            background: event.agent.background,
            lifecycle: event.agent.lifecycle,
            pendingPermissionCount: event.agent.pendingPermissions?.size ?? 0,
            requiresAttention: event.agent.attention?.requiresAttention === true,
            attentionReason: event.agent.attention?.requiresAttention
              ? event.agent.attention.attentionReason
              : null,
          });
          void this.agentUpdates.forwardLiveAgent(event.agent);
          return;
        }

        if (event.type === "provider_subagent") {
          this.workspaceObservation.scheduleReconcile();
          this.forwardProviderSubagent(event.event);
          return;
        }

        if (event.type === "timeline_replacement") {
          // The history was rewritten under a new epoch; clients drop what they held.
          this.emit({
            type: "agent.timeline.replacement",
            payload: { agentId: event.agentId, epoch: event.epoch },
          });
          return;
        }

        if (event.type === "background_work") {
          this.workspaceObservation.scheduleReconcile();
          void this.forwardBackgroundWork(event.agentId).catch((error) =>
            this.sessionLogger.error(
              { err: error, agentId: event.agentId },
              "Failed to emit background work update",
            ),
          );
          return;
        }

        if (event.type === "waiting_on") {
          this.workspaceObservation.scheduleReconcile();
          void this.forwardAgentUpdate(event.agentId).catch((error) =>
            this.sessionLogger.error(
              { err: error, agentId: event.agentId },
              "Failed to emit waiting-on update",
            ),
          );
          return;
        }

        if (event.type === "out_of_band_completed") return;

        const serializedEvent = serializeAgentStreamEvent(event.event);
        if (!serializedEvent) {
          return;
        }
        this.sessionLogger.trace(
          {
            agentId: event.agentId,
            provider: event.event.provider,
            turnId: getAgentStreamEventTurnId(event.event),
            seq: event.seq,
            epoch: event.epoch,
            event: event.event,
          },
          "agent.session.forward_stream",
        );

        // An internal agent streams only to clients subscribed to it by id;
        // session-wide prompts would surface it everywhere.
        const internal = this.agentManager.getAgent(event.agentId)?.internal === true;
        const streamEventWithTimestamp =
          event.timestamp !== undefined ? event : { ...event, timestamp: new Date().toISOString() };
        this.agentUpdates.runAfterUpdates(event.agentId, () => {
          if (this.isCleanedUp) return;
          this.forwardAgentStream(streamEventWithTimestamp, serializedEvent);

          if (event.event.type === "permission_requested" && !internal) {
            this.emit({
              type: "agent_permission_request",
              payload: {
                agentId: event.agentId,
                request: event.event.request,
              },
            });
          } else if (event.event.type === "permission_resolved") {
            // A provider event is not the outcome of whichever request is currently running.
            this.emitSubscribedEvent({
              type: "agent_permission_resolved",
              payload: {
                agentId: event.agentId,
                requestId: event.event.requestId,
                resolution: event.event.resolution,
              },
            });
          }
        });

        // Title updates may be applied asynchronously after agent creation.
      },
      // Internal agents flow through so exact-id subscribers and opted-in
      // listings see them; everything else above filters them out.
      { replayState: false, includeInternal: true },
    );
  }

  private forwardProviderSubagent(event: ProviderSubagentManagerEvent): void {
    const parentAgentId =
      event.type === "upsert" ? event.subagent.parentAgentId : event.parentAgentId;
    if (this.agentManager.getAgent(parentAgentId)?.internal) return;
    this.emitProviderSubagentWorkspaceUpdate(event);
    this.forwardProviderSubagentUpdate(event);
  }

  private async forwardAgentUpdate(agentId: string): Promise<void> {
    const target = await this.resolveVisibleAgent(agentId);
    if ("error" in target) return;
    const { agent, record } = target;
    if (agent) await this.agentUpdates.forwardLiveAgent(agent);
    else if (record) await this.agentUpdates.forwardStoredAgent(record);
  }

  private async forwardBackgroundWork(agentId: string): Promise<void> {
    const target = await this.resolveVisibleAgent(agentId);
    if ("error" in target) return;
    const { agent, record } = target;
    // The inventory may have changed while resolving a dormant agent.
    const items = this.agentManager.getAgentBackgroundWorkSummary(agentId)
      ? this.agentManager.listAgentBackgroundWork(agentId)
      : [];
    this.emit({
      type: "agent.background_work.update",
      payload: { agentId, items: this.projectBackgroundWorkItems(items) },
    });
    if (agent) await this.agentUpdates.forwardLiveAgent(agent);
    else if (record) await this.agentUpdates.forwardStoredAgent(record);
  }

  private projectBackgroundWorkItems(items: AgentBackgroundWorkItem[]): AgentBackgroundWorkItem[] {
    if (
      this.authorization.allowsPermission("automation.manage") &&
      this.authorization.allowsInbound({ type: "agent.background_work.stop.request" })
    ) {
      return items;
    }
    return items.map((item) => {
      if (!isDaemonBackgroundWorkItem(item)) return item;
      const { canStop: _canStop, stopToken: _stopToken, ...visible } = item;
      return visible;
    });
  }

  private emitProviderSubagentWorkspaceUpdate(event: ProviderSubagentManagerEvent): void {
    if (event.type === "timeline") {
      return;
    }
    const parentAgentId =
      event.type === "upsert" ? event.subagent.parentAgentId : event.parentAgentId;
    const parent = this.agentManager.getAgent(parentAgentId);
    if (!parent?.workspaceId) {
      return;
    }
    void this.emitWorkspaceUpdateForWorkspaceId(parent.workspaceId).catch((error) => {
      this.sessionLogger.error(
        { err: error, parentAgentId, workspaceId: parent.workspaceId },
        "Failed to emit provider subagent workspace update",
      );
    });
  }

  private buildAgentStreamPayload(
    event: Extract<AgentManagerEvent, { type: "agent_stream" }>,
    serializedEvent: Extract<SessionOutboundMessage, { type: "agent_stream" }>["payload"]["event"],
  ): Extract<SessionOutboundMessage, { type: "agent_stream" }>["payload"] {
    return {
      agentId: event.agentId,
      event: serializedEvent,
      timestamp: event.timestamp ?? new Date().toISOString(),
      ...(typeof event.seq === "number" ? { seq: event.seq } : {}),
      ...(typeof event.seqStart === "number" ? { seqStart: event.seqStart } : {}),
      ...(typeof event.epoch === "string" ? { epoch: event.epoch } : {}),
    };
  }

  private async enrichAgentPayload(payload: AgentSnapshotPayload): Promise<AgentSnapshotPayload> {
    return this.withAgentRecord({
      payload,
      storedRecord: await this.agentStorage.get(payload.id),
    });
  }

  private withAgentRecord(input: {
    payload: AgentSnapshotPayload;
    storedRecord: StoredAgentRecord | null;
  }): AgentSnapshotPayload {
    const { payload, storedRecord } = input;
    payload.title = storedRecord?.title ?? null;
    payload.archivedAt = storedRecord?.archivedAt ?? null;
    if (!payload.internal && !storedRecord?.internal && !payload.archivedAt) {
      payload.backgroundWork = this.agentManager.getAgentBackgroundWorkSummary(payload.id);
      payload.waitingOn = this.agentManager.getAgentWaitingOn(payload.id);
      payload.localWaitingOn =
        typeof this.agentManager.getAgentLocalWaitingOn === "function"
          ? this.agentManager.getAgentLocalWaitingOn(payload.id)
          : payload.waitingOn;
    }
    return payload;
  }

  private buildAgentPayload(agent: ManagedAgent): Promise<AgentSnapshotPayload> {
    return this.enrichAgentPayload(toAgentPayload(agent));
  }

  /** The agent whose history a read serves, without opening its provider when it is stored. */
  private resolveAgentHistorySource(agentId: string): Promise<AgentHistorySource> {
    return loadAgentHistory(agentId, {
      agentManager: this.agentManager,
      agentStorage: this.agentStorage,
      logger: this.sessionLogger,
      purpose: "history",
    });
  }

  private async loadAgentHistoryPayload(agentId: string): Promise<AgentSnapshotPayload> {
    const source = await this.resolveAgentHistorySource(agentId);
    return source.kind === "live"
      ? await this.buildAgentPayload(source.agent)
      : this.buildStoredAgentPayload(source.record);
  }

  private projectTimelineAgent(input: {
    agentId: string;
    source: AgentHistorySource;
    record: StoredAgentRecord | null;
  }): AgentSnapshotPayload {
    const { agentId, source, record } = input;
    // Sample the live agent after the timeline and metadata reads. Usage can change
    // without advancing updatedAt, so a snapshot taken earlier can undo a live update.
    const live = this.agentManager.getAgent(agentId);
    if (live) return this.withAgentRecord({ payload: toAgentPayload(live), storedRecord: record });
    if (source.kind === "stored") return this.buildStoredAgentPayload(source.record);
    if (record) return this.buildStoredAgentPayload(record);
    return this.withAgentRecord({ payload: toAgentPayload(source.agent), storedRecord: null });
  }

  private buildStoredAgentPayload(
    record: StoredAgentRecord,
    registeredProviderIds = new Set(this.providerSnapshotManager.listRegisteredProviderIds()),
  ): AgentSnapshotPayload {
    return buildStoredAgentPayload(
      record,
      registeredProviderIds,
      (provider, own) => this.agentManager.effectiveOptionsFor(provider, own),
      this.agentManager.getAgentBackgroundWorkSummary(record.id),
      this.agentManager.getAgentWaitingOn(record.id),
      typeof this.agentManager.getAgentLocalWaitingOn === "function"
        ? this.agentManager.getAgentLocalWaitingOn(record.id)
        : this.agentManager.getAgentWaitingOn(record.id),
    );
  }

  private isProviderVisibleToClient(provider: string): boolean {
    if (
      this.supports(CLIENT_CAPS.allProviders) ||
      clientSupportsAllProviders(
        this.delivery.currentSource
          ? (this.clientSources.get(this.delivery.currentSource)?.appVersion ?? null)
          : this.appVersion,
      )
    ) {
      return true;
    }
    return LEGACY_PROVIDER_IDS.has(provider);
  }

  private async buildProjectPlacementForWorkspace(
    workspace: PersistedWorkspaceRecord,
    projectRecord?: PersistedProjectRecord | null,
  ): Promise<ProjectPlacementPayload> {
    const project =
      projectRecord ??
      (workspace.projectId ? await this.projectRegistry.get(workspace.projectId) : null);
    if (!project) {
      throw new Error(`Project not found for workspace ${workspace.workspaceId}`);
    }
    const snapshot = this.workspaceRuntimeStore.get(workspace.cwd);
    const checkout = checkoutFromPersistedWorkspacePlacement({
      workspace,
      // COMPAT(workspacePlacementBackfill): added in v0.1.107, remove after 2027-01-15.
      // Legacy records can lack branch and worktreeRoot because persisted registries
      // are not migrated in place.
      fallbackBranch: snapshot?.git.currentBranch ?? null,
      fallbackWorktreeRoot: snapshot?.git.repoRoot,
    });
    return {
      projectKey: project.projectId,
      projectName: resolveProjectDisplayName(project),
      workspaceName: resolveWorkspaceDisplayName(workspace),
      checkout,
    };
  }

  private async resolveWorkspacePlacementEntry(workspaceId: string): Promise<{
    project: ProjectPlacementPayload | null;
    workspace: PersistedWorkspaceRecord;
  } | null> {
    const workspace = await this.workspaceRegistry.get(workspaceId);
    if (!workspace) return null;
    if (workspace.projectId === null) {
      return { project: null, workspace };
    }
    const project = await this.projectRegistry.get(workspace.projectId);
    if (!project) return null;
    return {
      project: await this.buildProjectPlacementForWorkspace(workspace, project),
      workspace,
    };
  }

  private async buildProjectPlacementForWorkspaceId(
    workspaceId: string,
  ): Promise<ProjectPlacementPayload | null> {
    return (await this.resolveWorkspacePlacementEntry(workspaceId))?.project ?? null;
  }

  private async listWorkspaceProjectKeys(
    workspaceIds: readonly string[],
  ): Promise<Map<string, string | null>> {
    const uniqueWorkspaceIds = [...new Set(workspaceIds)];
    const workspaces = await Promise.all(
      uniqueWorkspaceIds.map((workspaceId) => this.workspaceRegistry.get(workspaceId)),
    );
    const validWorkspaces = workspaces.filter(
      (workspace): workspace is PersistedWorkspaceRecord => workspace !== null,
    );
    const uniqueProjectIds = [
      ...new Set(
        validWorkspaces
          .map((workspace) => workspace.projectId)
          .filter((projectId): projectId is string => projectId !== null),
      ),
    ];
    const projects = await Promise.all(
      uniqueProjectIds.map((projectId) => this.projectRegistry.get(projectId)),
    );
    const validProjectIds = new Set(
      uniqueProjectIds.filter((_, index) => projects[index] !== null),
    );
    const keysByWorkspaceId = new Map<string, string | null>();
    for (const workspace of validWorkspaces) {
      if (workspace.projectId === null) {
        keysByWorkspaceId.set(workspace.workspaceId, null);
      } else if (validProjectIds.has(workspace.projectId)) {
        keysByWorkspaceId.set(workspace.workspaceId, workspace.projectId);
      }
    }
    return keysByWorkspaceId;
  }

  /**
   * Main entry point for processing session messages
   */
  public async handleMessage(
    msg: SessionInboundMessage,
    source?: object,
    timings?: RequestTimings,
  ): Promise<void> {
    return this.delivery.request(
      source,
      msg,
      // What a limited device starts or schedules is marked as its own, not the owner's.
      () =>
        this.isLimitedSender()
          ? asOutsideWork(() => this.handleAdmittedRequest(msg, source))
          : this.handleAdmittedRequest(msg, source),
      timings,
    );
  }

  /**
   * While an agent is sending input to this computer, its click cannot be told from the person's,
   * so requests that answer an approval or widen permissions are refused for a short time.
   */
  private refuseWhileAmbleControlled(msg: SessionInboundMessage, source?: object): boolean {
    const windowMs = ambleUiLockWindow(msg);
    if (windowMs === 0 || !this.computerUse?.isAmbleUnderControl(windowMs)) return false;
    const requestId = sessionRequestId(msg);
    if (requestId)
      this.emitForSource(
        {
          type: "rpc_error",
          payload: {
            requestId,
            requestType: msg.type,
            code: AMBLE_UI_LOCKED,
            error: AMBLE_UI_LOCKED,
          },
        },
        source,
      );
    return true;
  }

  /**
   * On an Amble Cloud computer, new work holds a quiesce-drain slot while it runs and is refused
   * once a stop is draining. The refusal is sent from inside the delivery context, otherwise the
   * delivery layer drops it and the client waits forever.
   */
  private async handleAdmittedRequest(msg: SessionInboundMessage, source?: object): Promise<void> {
    if (this.refuseWhileAmbleControlled(msg, source)) return;
    if (PERSON_ACTIONS.has(msg.type)) this.scheduleService?.notePersonAction?.();
    if (disabledFeatureForRequest(msg.type)) {
      const requestId = sessionRequestId(msg);
      if (requestId)
        this.emitForSource(
          {
            type: "rpc_error",
            payload: {
              requestId,
              requestType: msg.type,
              code: "FEATURE_DISABLED",
              error: "FEATURE_DISABLED",
            },
          },
          source,
        );
      return;
    }
    let release: (() => void) | undefined;
    if (this.cloudRuntimeAdmission && !CLOUD_COMPLETES_EXISTING_WORK(msg)) {
      try {
        release = this.cloudRuntimeAdmission.enter();
      } catch {
        const requestId = sessionRequestId(msg);
        if (requestId)
          this.emitForSource(
            {
              type: "rpc_error",
              payload: {
                requestId,
                requestType: msg.type,
                code: "CLOUD_RUNTIME_QUIESCING",
                error: "CLOUD_RUNTIME_QUIESCING",
              },
            },
            source,
          );
        return;
      }
    }
    try {
      await this.handleRequest(msg, source);
    } finally {
      release?.();
    }
  }

  private async handleRequest(msg: SessionInboundMessage, source?: object): Promise<void> {
    this.inflightRequests++;
    if (this.inflightRequests > this.peakInflightRequests) {
      this.peakInflightRequests = this.inflightRequests;
    }
    try {
      // Stringifying a binary plugin input costs its size; test logger stubs lack isLevelEnabled.
      if (this.sessionLogger.isLevelEnabled?.("trace"))
        this.sessionLogger.trace(
          {
            messageType: msg.type,
            payloadBytes: JSON.stringify(msg).length,
          },
          "agent.session.inbound",
        );
      // Remote orchestration is gated by the host's remote-access policy for its role.
      const orchestrationDenied =
        msg.type === "agent.orchestrate.request" &&
        this.isRemote &&
        !allowsHostCapability(
          this.daemonConfigStore.get().features?.remoteAccess,
          "orchestration",
          "owner",
        );
      if (
        orchestrationDenied ||
        !this.authorization.allowsInbound(msg) ||
        // No await for anyone else: it would change the order their requests run in.
        (this.isLimitedDevice() && !(await this.deviceMayName(msg)))
      ) {
        const requestId = sessionRequestId(msg);
        if (requestId) {
          this.emit({
            type: "rpc_error",
            payload: {
              requestId,
              requestType: msg.type,
              error: `Session is not authorized for ${msg.type}`,
              code: msg.type.startsWith("hosts.") ? "permission_denied" : "access_denied",
            },
          });
        }
        return;
      }
      observeRequestPhase(this.delivery.requestTimings, "auth");
      try {
        await this.dispatchInboundMessage(msg, source);
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error));
        this.sessionLogger.error({ err }, "Error handling message");

        const requestId =
          "requestId" in msg && typeof msg.requestId === "string" ? msg.requestId : undefined;
        if (typeof requestId === "string") {
          try {
            this.emit({
              type: "rpc_error",
              payload: {
                requestId,
                requestType: msg.type,
                error: `Request failed: ${err.message}`,
                code: "handler_error",
              },
            });
          } catch (emitError) {
            this.sessionLogger.error({ err: emitError }, "Failed to emit rpc_error");
          }
        }

        this.emit({
          type: "activity_log",
          payload: {
            id: uuidv4(),
            timestamp: new Date(),
            type: "error",
            content: `Error: ${err.message}`,
          },
        });
      }
    } finally {
      this.inflightRequests--;
    }
  }

  /** False when this is a limited device whose toggles do not name this message. */
  public maySee(type: SessionOutboundMessage["type"]): boolean {
    const toggles = this.authorization.deviceToggles();
    return !toggles || togglesAllowOutbound(toggles, type);
  }

  public isLimitedDevice(): boolean {
    return this.authorization.deviceToggles() !== null;
  }

  /**
   * A limited device gets terminal output and the files it opens, by their own toggles. For any
   * other device they need workspace.read now: a subscription made before that was taken away
   * stays open, and binary frames pass no other permission check.
   */
  private maySeeBinary(frame: Uint8Array): boolean {
    const toggles = this.authorization.deviceToggles();
    const kind = decodeBinaryFrame(frame)?.kind;
    if (!toggles) {
      if (kind !== "terminal" && kind !== "file_transfer") return true;
      return this.authorization.allowsPermission("workspace.read");
    }
    if (kind === "terminal") return toggles.has("terminal");
    return kind === "file_transfer" && toggles.has("files.read");
  }

  /**
   * The saved record's permissions, re-read now. A limited device is saved as a Viewer, so for
   * the chat checks it answers from its toggles; it never answers with management rights.
   */
  private savedGrant(principalId: string): { permissions: readonly string[] } | undefined {
    const toggles = this.authorization.deviceToggles();
    if (!toggles) return this.revalidatePrincipal?.(principalId);
    const permissions: DaemonPermission[] = [];
    if (toggles.has("chats.read")) permissions.push("workspace.read");
    if (toggles.has("chats.send")) permissions.push("workspace.write");
    return { permissions };
  }

  private async deviceMayName(message: SessionInboundMessage): Promise<boolean> {
    return folderRequestAllowed(message, async () =>
      (await this.workspaceRegistry.listActive()).map((workspace) => workspace.cwd),
    );
  }

  public setPermissions(permissions: readonly DaemonPermission[]): void {
    void this.retireWorkspaceManagement();
    this.harnessLifetime.abort();
    this.harnessLifetime = new AbortController();
    this.invalidateMcpAppsSession();
    this.authorization.replacePermissions(withLegacyPublishAuthority(permissions));
    this.projectIcons.clear();
    this.reconcileAppIdleActors();
    this.applyGitToolsPermissions();
    if (
      !this.authorization.allowsPermission("publish.manage") ||
      !this.authorization.allowsPermission("workspace.read") ||
      !this.authorization.allowsPermission("workspace.write")
    )
      this.storeSubmissionSession.revokeWebSetup();
    if (
      !this.authorization.allowsPermission("workspace.write") &&
      !this.authorization.allowsPermission("desktop.use")
    )
      this.wholeDesktop.revoke();
    // A changed grant reaches an open screen at once: losing control ends a control session
    // and keeps a view session, and losing viewing ends both.
    this.wholeDesktop.policyChanged();
    this.connectedHostSession?.revoke();
    if (!this.allowsConnectedBuild()) this.connectedBuildSession?.revoke();
    if (!this.authorization.allowsPermission("daemon.manage")) {
      this.serviceConnections.revoke();
      this.remoteModelsSession.revokeRoutes();
      this.remoteModelsSession.revoke();
      this.workOnThisComputerSession?.revoke();
      this.nativePreviewSession.revoke();
      this.providerInstallation?.revoke(this.providerInstallOwner);
      this.providerCatalogSession.revokeSetup();
    }
    if (!this.authorization.allowsPermission("workspace.write")) {
      this.nativePreviewSession.revoke();
      void this.delivery
        .releaseFamily("browser-host")
        .catch((error) =>
          this.sessionLogger.error({ err: error }, "Failed to release revoked browser hosting"),
        );
    }
    // Binary plugin events skip the outbound permission check, so revocation ends the streams.
    if (!this.authorization.allowsPermission("daemon.manage")) {
      void this.delivery
        .releaseFamily("plugin-rpc")
        .catch((error) =>
          this.sessionLogger.error(
            { err: error },
            "Failed to release revoked plugin subscriptions",
          ),
        );
    }
    // Provider visibility itself follows daemon.manage; push the newly visible or hidden
    // account providers to a connected remote device without waiting for a reconnect.
    if (this.providerCatalogSession) this.providerCatalogSession.refreshVisibility();
  }

  public getPermissions(): DaemonPermission[] {
    return this.authorization.listPermissions();
  }

  public allowsInbound(message: SessionInboundMessage): boolean {
    return this.authorization.allowsInbound(message);
  }

  public allowsPermission(permission: DaemonPermission): boolean {
    return this.authorization.allowsPermission(permission);
  }

  public async supportsAgentWorkspaceForSource(
    workspaceId: string | undefined,
    source: object,
  ): Promise<boolean> {
    if (!workspaceId || this.supportsForSource(CLIENT_CAPS.projectlessWorkspaces, source)) {
      return true;
    }
    const workspace =
      this.workspaceRegistry.peekSync?.(workspaceId) ??
      (await this.workspaceRegistry.get(workspaceId));
    return workspace?.projectId !== null;
  }

  public subscribesToAgent(agent: ManagedAgent, source: object): Promise<boolean> {
    return this.agentUpdates.includesLiveAgent(
      agent,
      new Set(this.delivery.subscriptionIds(source, "agents")),
    );
  }

  public subscribesToTerminalDirectory(
    input: {
      cwd: string;
      workspaceId?: string;
    },
    source: object,
  ): Promise<boolean> {
    return this.terminalController.hasDirectorySubscription(input, source);
  }

  public publishToSource(source: object, message: SessionOutboundMessage): void {
    if (!this.authorization.allowsOutbound(message)) return;
    this.emitSubscribedEvent(message, source);
  }

  public wantsSourceEvent(source: object, event: SessionEventSubscription): boolean {
    return this.wantsEvent(event, source);
  }

  public wantsSourceNotification(source: object, event: SessionEventSubscription): boolean {
    // COMPAT(ownedSubscriptions): added in v0.8.0, remove legacy notification selection after 2027-03-09.
    if (!this.delivery.isModern(source)) return true;
    return [...this.eventSubscriptions.values()].some(
      (subscription) =>
        subscription.owner.source === source &&
        subscription.notifications &&
        subscription.events.has(event),
    );
  }

  public publish(message: SessionOutboundMessage): void {
    this.emit(message);
  }

  /** Browser tabs open where the person is, so remember which client wrote to the agent. */
  private noteBrowserRequester(agentId: string, fromAgentId?: string): void {
    if (!fromAgentId) this.browserToolsBroker?.noteRequester(agentId, this.clientId);
  }

  private async registerBrowserHost(
    request: Extract<SessionInboundMessage, { type: "browser.host.register.request" }>,
    respond = true,
  ): Promise<void> {
    if (!this.browserToolsBroker) throw new Error("Browser hosting is unavailable");
    let unregister: (() => void) | undefined;
    const owner = this.delivery.begin("browser-host", undefined, () => unregister?.());
    try {
      unregister = this.browserToolsBroker.registerClient({
        id: owner.id,
        hostKind: request.hostKind,
        label: request.label,
        instanceId: request.instanceId,
        ownerKey: this.clientId,
        supportedCommands: request.supportedCommands,
        sendBrowserAutomationRequest: (message) => owner.emit(message),
      });
      if (respond)
        this.emit({
          type: "browser.host.register.response",
          payload: { requestId: request.requestId, subscriptionId: owner.responseId },
        });
    } catch (error) {
      await owner.release();
      throw error;
    }
  }

  /**
   * Native preview needs workspace write, then the workspace and its project must
   * both still exist.
   */
  private async authorizedNativePreviewWorkspace(workspaceId: string): Promise<boolean> {
    if (!this.authorization.allowsPermission("workspace.write")) return false;
    const workspace = await this.workspaceRegistry.get(workspaceId);
    if (!workspace?.projectId || workspace.archivedAt) return false;
    const project = await this.projectRegistry.get(workspace.projectId);
    return (
      !!project && !project.archivedAt && this.authorization.allowsPermission("workspace.write")
    );
  }

  /** Compose the original actor with existing Session project and operation owners. */
  public resolveAgentWorkflowAccess(
    agentId: string,
    options?: { retainPlacement?: boolean },
  ): Promise<AgentWorkflowAccess | null> {
    return createAgentWorkflowAccess({
      agentId,
      ...(options?.retainPlacement &&
      this.workspaceRegistry.capturePlacement &&
      this.projectRegistry.capturePlacement
        ? {
            capturePlacement: async (workspaceId: string, projectId: string) => {
              const workspace = await this.workspaceRegistry.capturePlacement!(workspaceId);
              const project = await this.projectRegistry.capturePlacement!(projectId);
              if (workspace.record.projectId !== projectId)
                throw new Error("EXTENSION_TOOL_SCOPE_DENIED");
              return () => {
                workspace.assertCurrent();
                project.assertCurrent();
              };
            },
          }
        : {}),
      sessionId: this.sessionId,
      principalId: this.principalId,
      developer: false,
      current: () =>
        !this.isCleanedUp &&
        !this.viewerDesktop &&
        this.authorization.allowsPermission("workspace.read") &&
        this.authorization.allowsPermission("workspace.write"),
      readAgent: () => {
        const agent = this.agentManager.getAgent(agentId);
        const localOrigin = this.agentManager.getLocalWorkflowOrigin(agentId);
        return agent?.workspaceId
          ? {
              agentId,
              workspaceId: agent.workspaceId,
              cwd: agent.config.cwd,
              internal: agent.internal,
              daemonOwned: agent.owner?.kind === "daemon",
              originId:
                agent.owner?.kind === "device"
                  ? agent.owner.principalId
                  : (agent.restartRecovery?.principalId ?? localOrigin),
              originKey: JSON.stringify([
                agent.owner ?? null,
                agent.restartRecovery?.principalId ?? null,
                localOrigin ?? null,
              ]),
            }
          : null;
      },
      principal: (id) => localOwnerPrincipal(id) ?? this.revalidatePrincipal?.(id),
      workspace: async (id) => {
        // Workflows are project-scoped; a projectless workspace has none.
        const workspace = await this.workspaceRegistry.get(id);
        return workspace?.projectId ? { ...workspace, projectId: workspace.projectId } : null;
      },
      project: (id) => this.projectRegistry.get(id),
      resourcesAllowed: () => Promise.resolve(true),
      publishAllowed: async (cwd) =>
        this.allowsAppAction("publish") && allowsPublishCwd(cwd, await this.publishRoots()),
      publishCurrent: () => this.allowsAppAction("publish"),
      shareAllowed: () => this.allowsAppAction("shareApp"),
      desktopAllowed: () =>
        this.desktopViewingAllowed() &&
        (this.lockedHost?.allowsRemoteDesktop(this.isRemote) ?? true),
      extensionAllowed: () =>
        !this.isCleanedUp &&
        !this.viewerDesktop &&
        this.authorization.allowsPermission("daemon.manage"),
    });
  }

  private canOwnAppIdleActor(source: object, _projectId: string | null): boolean {
    if (
      this.isCleanedUp ||
      this.viewerDesktop ||
      !this.clientSources.has(source) ||
      !this.authorization.allowsPermission("workspace.read") ||
      !this.authorization.allowsPermission("workspace.write")
    )
      return false;
    if (this.isRemote) {
      if (!this.principalId) return false;
      try {
        const principal = this.revalidatePrincipal?.(this.principalId);
        return (
          !!principal &&
          principal.permissions.includes("workspace.read") &&
          principal.permissions.includes("workspace.write")
        );
      } catch {
        return false;
      }
    }
    return true;
  }

  private reconcileAppIdleActors(): void {
    this.appIdle?.reconcileActor(this);
    for (const source of this.clientSources.keys()) this.appIdle?.reconcileActor(source);
  }

  /** Which desktop authority this session presents: an app-only viewer or the owner. */
  private desktopAccessKind(): "viewer" | "owner" {
    return this.viewerDesktop ? "viewer" : "owner";
  }

  /** Owner-authorized desktop management: a viewer never gets it implicitly. */
  private desktopManageAllowed(): boolean {
    if (this.viewerDesktop) return false;
    return this.authorization.allowsPermission("daemon.manage");
  }

  /**
   * Whether this device may control the screen, not only watch it. A desktop-only viewer lane
   * has its own interaction scope; every other connection needs the `desktop.control` grant.
   */
  private desktopControlPermitted(): boolean {
    return this.viewerDesktop || this.authorization.allowsPermission("desktop.control");
  }

  private desktopViewingAllowed(): boolean {
    return (
      !this.isCleanedUp &&
      (!this.isRemote ||
        allowsHostCapability(
          this.daemonConfigStore.get().features?.remoteAccess,
          "desktop",
          this.desktopAccessKind(),
        )) &&
      (this.viewerDesktop
        ? this.authorization.allowsPermission("desktop.use")
        : this.authorization.allowsPermission("workspace.read") &&
          this.authorization.allowsPermission("desktop.use")) &&
      this.desktopManageAllowed()
    );
  }

  /**
   * The computer-use live preview shows the same pixels as Remote Desktop, so it asks Remote
   * Desktop's questions. It is stricter on the lock screen: no picture of a locked computer.
   */
  private createDesktopPreviewSource(
    engine: SessionOptions["streamEngineRegistry"],
  ): DesktopPreviewSource | undefined {
    if (!engine) return undefined;
    return {
      engine,
      allowed: (source) =>
        this.desktopViewingAllowed() &&
        source !== undefined &&
        this.desktopRelayAllowed?.(source) !== false,
      locked: () => this.lockedHost?.state().locked === true,
    };
  }

  private createWholeDesktopSession(
    service: SessionOptions["wholeDesktop"],
  ): DesktopSessionController {
    return new DesktopSessionController({
      service,
      delivery: this.delivery,
      kind: this.desktopAccessKind(),
      allowed: () => this.desktopViewingAllowed(),
      relayAllowed: this.desktopRelayAllowed,
      isRemote: this.desktopTimeMetered,
      controlAllowed: () =>
        this.desktopControlPermitted() &&
        (!this.isRemote ||
          allowsHostCapability(
            this.daemonConfigStore.get().features?.remoteAccess,
            "desktopControl",
            this.desktopAccessKind(),
          )),
      controlPermitted: () => this.desktopControlPermitted(),
      nativeAllowed: () => this.lockedHost?.allowsRemoteDesktop(this.isRemote) ?? true,
      screenLocked: () =>
        this.lockedHost?.lockBlocksDesktop() === true ||
        (process.platform === "linux" && readLinuxScreenLocked()),
      // Windows only: there the viewer must know about an allowed lock, to stop ordinary
      // input and use the elevated service instead.
      lockedButAllowed: () =>
        process.platform === "win32" && this.lockedHost?.lockObserved() === true,
      captureLost: () =>
        process.platform === "win32" && this.lockedHost?.lockBlocksDesktop() === true,
      note: (event, code, locked) =>
        this.sessionLogger.info({ code, locked }, `remote desktop session ${event}`),
      nativeInputAllowed: () => this.lockedHost?.allowsRemoteDesktopInput(this.isRemote) ?? true,
      inputPermitted: () =>
        !this.isCleanedUp &&
        this.authorization.allowsInbound({ type: "stream.desktop.native-input.request" }),
      canConfigure: () =>
        !this.viewerDesktop && this.authorization.allowsPermission("daemon.manage"),
      deviceId: this.clientId,
      principalId: this.principalId,
      reply: (message) => this.emit(message),
    });
  }

  private dispatchStreamMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    return (
      this.previewRtcSession.dispatch(msg) ??
      this.wholeDesktop.dispatch(msg) ??
      this.streamSession.dispatch(msg)
    );
  }

  /** Publish/store requests, kept out of `dispatchMiscMessage` to bound its complexity. */
  private dispatchPublishMessage(msg: SessionInboundMessage): Promise<void> | null {
    if (
      msg.type === "preview.access.state.request" ||
      msg.type === "preview.access.content.request" ||
      msg.type === "preview.access.approve.request" ||
      msg.type === "preview.access.revoke.request"
    )
      return this.previewAccessSession.handle(msg);
    if (msg.type === "preview.viewer-app.request") return this.viewerAppSession.handle(msg);
    if (msg.type === "publish.local.request") return this.localPublishSession.handle(msg);
    if (!msg.type.startsWith("publish.")) return null;
    return runPublishRequest(this.publishContext, msg);
  }

  /**
   * Publish requests run project code (fastlane, expo prebuild, npm scripts). The
   * client-supplied `cwd` must be inside a registered project or workspace, so a client
   * cannot point publishing at an arbitrary directory (P43-SEC-02).
   */
  private async publishRoots(): Promise<string[]> {
    const [projects, workspaces] = await Promise.all([
      this.projectRegistry.list(),
      this.workspaceRegistry.listAll(),
    ]);
    return [
      ...projects.map((project) => project.rootPath),
      ...workspaces.map((workspace) => workspace.cwd),
    ].filter((root): root is string => typeof root === "string" && root.length > 0);
  }

  private readonly publishContext: PublishSessionContext = {
    publishRoots: () => this.publishRoots(),
    allowsPublish: () => this.allowsAppAction("publish"),
    storeSubmissionSession: () => this.storeSubmissionSession,
    emit: (message) => this.emit(message),
  };

  private async handleWorkspaceScriptKeepRunningRequest(
    request: Extract<SessionInboundMessage, { type: "workspace.script.keep-running.request" }>,
  ): Promise<void> {
    try {
      const script = await this.workspaceScripts.keepRunning(request);
      this.emit({
        type: "workspace.script.keep-running.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          script,
          error: null,
        },
      });
    } catch {
      this.emit({
        type: "workspace.script.keep-running.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          script: null,
          error: "PREVIEW_KEEP_RUNNING_DENIED",
        },
      });
    }
  }

  private async subscribeWorkspaceSetup(
    request: Extract<SessionInboundMessage, { type: "workspace.setup.subscribe.request" }>,
  ): Promise<void> {
    if (
      !this.supports(CLIENT_CAPS.workspaceSetupObservation) ||
      !this.delivery.isModern(this.delivery.currentSource)
    )
      throw new Error("Workspace setup observation requires owned subscriptions");
    // Resolve persisted blocked state first. Register and read the current cache in one
    // synchronous turn afterward, so a setup transition during this read cannot be lost.
    let initial: WorkspaceSetupSnapshot | null = null;
    await handleWorkspaceSetupStatusRequestMessage(
      {
        workspaceSetupSnapshots: this.workspaceSetupObservation,
        getWorkspace: (id) => this.workspaceRegistry.get(id),
        emit: (message) => {
          if (message.type === "workspace_setup_status_response")
            initial = message.payload.snapshot;
        },
      },
      { ...request, type: "workspace_setup_status_request" },
    );
    let stop: (() => void) | undefined;
    const owner = this.delivery.begin("workspace-setup", undefined, () => stop?.());
    stop = this.workspaceSetupObservation.subscribe((workspaceId, snapshot) => {
      if (workspaceId === request.workspaceId)
        owner.emit({ type: "workspace_setup_progress", payload: { workspaceId, ...snapshot } });
    });
    this.emit({
      type: "workspace.setup.subscribe.response",
      payload: {
        requestId: request.requestId,
        subscriptionId: owner.responseId,
        workspaceId: request.workspaceId,
        snapshot: this.workspaceSetupObservation.get(request.workspaceId) ?? initial,
      },
    });
  }

  private async subscribeProviderUpdates(
    request: Extract<
      SessionInboundMessage,
      { type: "provider.installation.update.subscribe.request" }
    >,
  ): Promise<void> {
    if (!this.delivery.isModern(this.delivery.currentSource))
      throw new Error("Provider update observation requires owned subscriptions");
    const installations = this.providerSnapshotManager.installations;
    let stop: (() => void) | undefined;
    const owner = this.delivery.begin("provider-update", undefined, () => stop?.());
    // Register and read in one synchronous turn so no progress falls between them.
    stop = installations.observeUpdates(request.provider, (event) => owner.emit(event));
    this.emit({
      type: "provider.installation.update.subscribe.response",
      payload: {
        requestId: request.requestId,
        subscriptionId: owner.responseId,
        provider: request.provider,
        update: installations.getUpdate(request.provider),
        error: null,
      },
    });
  }

  private dispatchSubscriptionMessage(
    msg: SessionInboundMessage,
    source?: object,
  ): Promise<void> | undefined {
    if (msg.type === "workspace.setup.subscribe.request") return this.subscribeWorkspaceSetup(msg);
    const botsPages = this.dispatchBotPagesMessage(msg);
    if (botsPages) return botsPages;
    const botsSession = this.botSession.dispatch(msg);
    if (botsSession) return botsSession;
    const harness = this.harnessExperimentSession.dispatch(msg);
    if (harness) return harness;
    const remoteModels = this.remoteModelsSession.dispatch(msg, source);
    if (remoteModels) return remoteModels;
    const workOnThisComputer = this.workOnThisComputerSession?.dispatch(msg, source);
    if (workOnThisComputer) return workOnThisComputer;
    const nativePreview = this.nativePreviewSession.dispatch(msg);
    if (nativePreview) return nativePreview;
    if (msg.type === "browser.host.register.request") return this.registerBrowserHost(msg);
    if (msg.type === "provider.installation.update.subscribe.request")
      return this.subscribeProviderUpdates(msg);
    if (msg.type === "browser.automation.execute.response") {
      if (source)
        this.browserToolsBroker?.receiveResponse(
          msg,
          this.delivery.subscriptionIds(source, "browser-host"),
        );
      return Promise.resolve();
    }
    if (msg.type === "subscription.release.request") {
      return this.delivery.release(msg.subscriptionId).then(() => {
        this.emit({
          type: "subscription.release.response",
          payload: { requestId: msg.requestId, subscriptionId: msg.subscriptionId },
        });
        return undefined;
      });
    }
    return undefined;
  }

  /** Private Session state handed to the Manager host without widening its visibility. */
  private managerHostContext(session: Session) {
    return {
      managerHost: this.managerHost,
      managerPeerHost: this.managerPeerHost,
      delivery: this.delivery,
      isRemote: this.isRemote,
      principalId: this.principalId,
      authorization: this.authorization,
      agentManager: this.agentManager,
      agentStorage: this.agentStorage,
      get isCleanedUp() {
        return session.isCleanedUp;
      },
    };
  }

  private dispatchManagerMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    return dispatchHostManagerMessage(this.managerHostContext(this), msg, (outbound) =>
      this.emit(outbound),
    );
  }

  private imageValidationSignal(additional?: AbortSignal): AbortSignal {
    return AbortSignal.any([this.imageValidation.signal, ...(additional ? [additional] : [])]);
  }

  private dispatchDomainSessionMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    return (
      this.connectedHostSession?.dispatch(msg) ??
      this.tunnelSession?.dispatch(msg) ??
      this.mcpServerSession?.dispatch(msg)
    );
  }

  private async dispatchInboundMessage(msg: SessionInboundMessage, source?: object): Promise<void> {
    const promise =
      this.dispatchDomainSessionMessage(msg) ??
      this.dispatchSubscriptionMessage(msg, source) ??
      this.dispatchManagerMessage(msg) ??
      this.dispatchVoiceAndControlMessage(msg) ??
      this.dispatchAgentObservationMessage(msg, source) ??
      this.dispatchHubExecutionMessage(msg) ??
      this.dispatchCreationMessage(msg, source) ??
      this.dispatchAgentOwnerMessage(msg) ??
      this.dispatchCloudCheckpointMessage(msg) ??
      this.dispatchScreeningConsentMessage(msg) ??
      this.dispatchAgentDiscoveryMessage(msg) ??
      this.dispatchAgentLifecycleMessage(msg) ??
      this.dispatchConfigMessage(msg, source) ??
      this.dispatchCheckoutMessage(msg) ??
      this.dispatchWorkspaceLifecycleMessage(msg) ??
      this.dispatchWorkspaceFileMessage(msg, source) ??
      this.dispatchLanguageMessage(msg) ??
      this.dispatchProviderMessage(msg, source) ??
      this.dispatchOrchestrationSkillsMessage(msg) ??
      this.dispatchAgentSetupMessage(msg) ??
      this.dispatchPluginDirectoryMessage(msg) ??
      this.dispatchPluginMessage(msg) ??
      this.dispatchPluginRpcMessage(msg) ??
      this.dispatchHostServiceMessage(msg) ??
      this.dispatchOwnerAccountTransferMessage(msg, source) ??
      this.dispatchHostSettingsMessage(msg) ??
      dispatchServiceConnectionMessage(this.serviceConnections, msg, (response) =>
        this.emit(response),
      ) ??
      this.dispatchSharedQueueMessage(msg) ??
      this.dispatchScreenAskMessage(msg) ??
      this.dispatchMcpAppsMessage(msg, source) ??
      this.dispatchWorkbenchMessage(msg, source) ??
      this.dispatchIntegrationContextMessage(msg) ??
      this.peerSession.dispatch(msg) ??
      this.connectedCliSession.dispatch(msg) ??
      this.dispatchWorkspaceManagementMessage(msg) ??
      this.dispatchEventResponsibilityMessage(msg) ??
      this.dispatchMiscMessage(msg);
    if (promise) await promise;
  }

  private dispatchAgentObservationMessage(
    msg: SessionInboundMessage,
    source?: object,
  ): Promise<void> | undefined {
    return (
      this.dispatchAgentRewindMessage(msg, source) ??
      this.dispatchAgentRelationshipMessage(msg) ??
      this.messageReactionsSession.dispatch(msg, source) ??
      this.formDraftsSession.dispatch(msg, source) ??
      this.watchCallsSession.dispatch(msg, source) ??
      this.chatShellSession.dispatch(msg, source) ??
      this.hostMemorySession.dispatch(msg, source) ??
      this.chatArtifactsSession.dispatch(msg, source) ??
      this.computerControlSession.dispatch(msg, source) ??
      this.agentPreviewActivitySession.dispatch(msg, source) ??
      this.dispatchAgentTimelineMessage(msg, source)
    );
  }

  /** Only the receiving computer's Files policy admits transferred files. */
  private allowsFileTransfer(): boolean {
    return fileTransferAllowed(this.fileTransferDenial());
  }

  private uploadTransferPolicy(purpose: string | undefined): [boolean, FileTransferDenial] {
    return resolveUploadTransferPolicy(purpose, this.fileTransferDenial());
  }

  /** Why this connection may not send files here; "unavailable" when the policy cannot be read. */
  private fileTransferDenial(): FileTransferDenial {
    return resolveFileTransferDenial(
      this.isRemote,
      () => this.daemonConfigStore.get().features?.remoteAccess,
    );
  }

  private dispatchScreenAskMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (!ScreenAskSession.handles(msg.type)) return undefined;
    this.screenAskSession ??= new ScreenAskSession({
      isLocalDesktop: () =>
        !this.isCleanedUp &&
        !this.isRemote &&
        !this.viewerDesktop &&
        this.authorization.allowsPermission("daemon.manage"),
      emit: (response) => this.emit(response),
      ports: {
        source: () =>
          createConfiguredSourceWorker({
            providers: this.providerSnapshotManager,
            store: this.daemonConfigStore,
            owner: () => true,
            assertAuthorized: () => {
              this.admitLockedHostPrompt();
              if (this.isCleanedUp) throw new Error("SCREEN_ASK_UNAVAILABLE");
            },
          }),
        providers: () =>
          this.providerSnapshotManager
            .remoteModelSourceProviders({ owner: true })
            .map((id) => ({ id, label: this.providerSnapshotManager.getProviderLabel(id) })),
      },
    });
    const request = msg as Parameters<ScreenAskSession["handle"]>[0];
    // Not awaited: a model turn must not hold back this connection's other messages.
    void this.screenAskSession.handle(request);
    return Promise.resolve();
  }

  private dispatchSharedQueueMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (!SharedQueueSession.handles(msg.type)) return undefined;
    const request = msg as Parameters<SharedQueueSession["handle"]>[0];
    const target = sharedQueuePromptTarget(request);
    if (!target) return this.sharedQueueSession.handle(request);
    // The host sends a published or staged entry later, without this connection.
    return this.assertDeviceMaySpeakInto(target).then(
      () => this.sharedQueueSession.handle(request),
      (error: unknown) =>
        this.emit({
          type: "rpc_error",
          payload: {
            requestType: request.type,
            requestId: (request as { requestId: string }).requestId,
            error: getErrorMessage(error),
            code: "connected_accounts_denied",
          },
        }),
    );
  }

  /** Sends one queued entry with this request's authority (explicit "send now"). */
  private async sendSharedQueueEntry(
    input: Parameters<ConstructorParameters<typeof SharedQueueSession>[0]["sendEntry"]>[0],
  ): Promise<void> {
    const routingEntryBlocked = !this.isRoutingEntryOwner();
    const { entry, prompt, activeTurnBehavior, signal } = input;
    this.admitLockedHostPrompt();
    this.assertAgentProviderAllowed(entry.agentId);
    await this.assertDeviceMaySpeakInto(entry.agentId);
    await this.noteMessageSteering(entry.agentId);
    const messageId = `shared:${entry.sourceId}:${entry.id}`;
    const send = async () => {
      const remoteRunOptions = this.remoteTurnRunOptions(entry.agentId, routingEntryBlocked);
      const managerTurn = await prepareSessionManagerTurn(this.managerHostContext(this), {
        agentId: entry.agentId,
        messageId,
        taskMode: entry.taskMode,
        signal,
        guards: [
          () => this.assertAgentProviderAllowed(entry.agentId),
          remoteRunOptions.assertCanRun,
        ],
      });
      const result = await sendPromptToAgent({
        agentMessages: this.agentMessages,
        agentManager: this.agentManager,
        agentStorage: this.agentStorage,
        agentId: entry.agentId,
        prompt,
        messageId,
        taskMode: entry.taskMode,
        activeTurnBehavior,
        clearPendingPermissions: true,
        runOptions: {
          ...remoteRunOptions,
          personMessage: this.allowsAppAction("publish"),
          ...this.ownerMessage(true),
          initializationAdmission: this.remoteProviderInitializationAdmission(),
          assertCanRun: managerTurn.assertCanRun,
          resolveHarnessExperiment: () => this.resolveHarnessExperiment(entry.agentId),
        },
        logger: this.sessionLogger,
      });
      if (result.disposition === "turn_started")
        await waitForAgentRunStartWithTimeout(
          this.agentManager,
          entry.agentId,
          result.started ?? Promise.resolve(),
          signal,
        );
    };
    await this.messageReceipts.send({
      agentId: entry.agentId,
      messageId,
      request: { prompt, activeTurnBehavior },
      prepare: async () => {
        await this.prepareAgentMessage(entry.agentId, entry.text);
      },
      send,
    });
  }

  private mcpAppsSession?: ReturnType<typeof createMcpAppsSessionHandler>;
  private readonly unsubscribeMcpRegistryChange: () => void;
  /** Taken when the MCP Apps handler is created; nothing is in flight before then. */
  private mcpAppsScopeSignature?: string;

  private dispatchMcpAppsMessage(
    msg: SessionInboundMessage,
    source?: object,
  ): Promise<void> | undefined {
    if (!msg.type.startsWith("mcp.apps.")) return undefined;
    this.mcpAppsScopeSignature ??= this.readMcpAppsScopeSignature();
    this.mcpAppsSession ??= createMcpAppsSessionHandler({
      sessionId: this.sessionId,
      allowed: () => this.allowsOwnerAdmin(),
      server: (name) => {
        const servers = this.daemonConfigStore.get().mcp?.servers;
        return planAllowedServer(
          name,
          servers && Object.hasOwn(servers, name) ? servers[name] : undefined,
          this.agentManager.connectionsIncluded?.() !== false,
        );
      },
      emit: (message) => this.emit(message),
    });
    return this.mcpAppsSession.handle(
      msg,
      source ?? this.delivery.currentSource,
      this.delivery.requestSignal,
    );
  }

  /** Computer-management authority, rechecked at the feature boundary. */
  private allowsOwnerAdmin(): boolean {
    return (
      !this.isCleanedUp &&
      this.authorization.allowsPermission("daemon.manage") &&
      this.authorization.allowsPermission("workspace.read")
    );
  }

  private async handleUnloadAgentRequest(agentId: string, requestId: string): Promise<void> {
    const assertAuthorized = () => {
      if (this.isCleanedUp || !this.authorization.allowsPermission("workspace.write"))
        throw new Error("CHAT_UNLOAD_ACCESS_DENIED");
    };
    try {
      const unloaded = await this.agentManager.unloadAgent(agentId, assertAuthorized, "user");
      this.emit({
        type: "agent.unload.response",
        payload: { requestId, agentId, accepted: true, unloaded, error: null },
      });
    } catch (error) {
      this.sessionLogger.warn({ err: error, agentId, requestId }, "Failed to unload agent");
      this.emit({
        type: "agent.unload.response",
        payload: {
          requestId,
          agentId,
          accepted: false,
          unloaded: false,
          error: getErrorMessageOr(error, "Failed to unload agent"),
        },
      });
    }
  }

  /** Owner tasks and workspace tools: this computer's own daemon and workspace authority. */
  public allowsWorkspaceManagement(): boolean {
    if (
      this.isCleanedUp ||
      !this.authorization.allowsPermission("daemon.manage") ||
      !this.authorization.allowsPermission("workspace.write")
    )
      return false;
    if (!this.isRemote) return true;
    if (!this.principalId) return false;
    try {
      const principal = this.revalidatePrincipal?.(this.principalId);
      return (
        !!principal &&
        principal.permissions.includes("daemon.manage") &&
        principal.permissions.includes("workspace.write")
      );
    } catch {
      return false;
    }
  }

  public allowsWorkspaceBoard(): boolean {
    if (
      this.isCleanedUp ||
      !this.authorization.allowsPermission("workspace.write") ||
      !this.authorization.allowsPermission("workspace.read")
    )
      return false;
    if (!this.isRemote) return true;
    if (!this.principalId) return false;
    try {
      const principal = this.revalidatePrincipal?.(this.principalId);
      return (
        !!principal &&
        principal.permissions.includes("workspace.write") &&
        principal.permissions.includes("workspace.read")
      );
    } catch {
      return false;
    }
  }

  private dispatchWorkspaceManagementMessage(
    msg: SessionInboundMessage,
  ): Promise<void> | undefined {
    // The base environments session owns workspace.environments.request.
    if (
      msg.type === "workspace.environments.request" &&
      this.workspaceEnvironmentsSession.available()
    )
      return undefined;
    return this.workspaceManagementHandler()?.dispatch(msg);
  }

  private workspaceManagementHandler() {
    if (!this.workspaceManagementHost) return undefined;
    if (this.workspaceManagementSession) return this.workspaceManagementSession;
    const callerId = this.principalId ?? `local:${this.clientId}`;
    const { authority, boardAuthority } = createWorkspaceManagementAuthority({
      sessionId: this.sessionId,
      callerId,
      allowed: () => this.clientSources.size > 0 && this.allowsWorkspaceManagement(),
      allowsBoard: () => this.clientSources.size > 0 && this.allowsWorkspaceBoard(),
      allowsProject: () => this.allowsWorkspaceManagement(),
      projects: this.projectRegistry,
      workspaces: this.workspaceRegistry,
    });
    return (this.workspaceManagementSession = createWorkspaceManagementSession({
      supportsDashboards: () => this.supports(CLIENT_CAPS.artifactDashboards),
      host: this.workspaceManagementHost,
      authority,
      boardAuthority: () => boardAuthority,
      createCleanup: (context) =>
        createWorkspaceCleanupSessionFeature({
          projects: this.projectRegistry,
          workspaces: this.workspaceRegistry,
          agents: this.agentManager,
          agentStorage: this.agentStorage,
          git: {
            getSnapshot: (cwd, options) => this.workspaceGitService.getSnapshot(cwd, options),
            resolveDefaultBranch: (cwd) => resolveRepositoryDefaultBranch(cwd),
          },
          authority: context,
          supportsOriginReasons: () => this.supports(CLIENT_CAPS.workspaceCleanupOriginReasons),
          logger: this.sessionLogger,
          emit: (message) => {
            if (context.allowed()) this.emit(message);
          },
          activity: async () => {
            context.assertCurrent();
            const records = await this.workspaceRegistry.listAll();
            const terminalManager = this.terminalManager;
            const terminals = terminalManager
              ? (
                  await Promise.all(
                    terminalManager
                      .listDirectories()
                      .map((cwd) => terminalManager.getTerminals(cwd)),
                  )
                ).flat()
              : [];
            context.assertCurrent();
            return records.map((workspace) => ({
              workspaceId: workspace.workspaceId,
              activeTerminals: terminals.filter(
                (terminal) =>
                  terminal.getExitInfo() === null &&
                  (terminal.workspaceId === workspace.workspaceId ||
                    (!terminal.workspaceId && isSameOrDescendantPath(workspace.cwd, terminal.cwd))),
              ).length,
              setupRunning: this.workspaceSetupRuntime.isRunning(workspace.workspaceId),
            }));
          },
          archive: async (request, hooks) => {
            const scope = { projectId: request.projectId, workspaceId: request.workspaceId };
            const original = await this.workspaceRegistry.get(scope.workspaceId);
            if (!original || original.archivedAt || original.projectId !== scope.projectId)
              throw new Error("WORKSPACE_CLEANUP_STALE");
            let committed = false;
            const assertCurrent = () => {
              context.assertCurrent();
              context.assertProjectCurrent(scope.projectId);
              if (!committed) context.assertScopeCurrent(scope);
              hooks.assertCurrent();
              if (
                this.agentManager
                  .listAgents({ includeInternal: true })
                  .some(
                    (agent) =>
                      agent.workspaceId === scope.workspaceId &&
                      (agent.lifecycle === "running" ||
                        agent.lifecycle === "initializing" ||
                        agent.pendingPermissions.size > 0),
                  ) ||
                this.workspaceSetupRuntime.isRunning(scope.workspaceId) ||
                (this.terminalManager &&
                  this.terminalManager.hasLiveTerminalsForWorkspace?.(
                    scope.workspaceId,
                    original.cwd,
                  ) !== false)
              )
                throw new Error("WORKSPACE_CLEANUP_PROTECTED");
            };
            const result = await archiveByScope(
              {
                paseoHome: this.paseoHome,
                lifecycle: this.commandLifecycle,
                paseoWorktreesBaseRoot: this.worktreesRoot,
                github: this.github,
                workspaceGitService: this.workspaceGitService,
                projectConfigStore: this.projectConfigStore,
                agentManager: this.agentManager,
                agentStorage: this.agentStorage,
                findWorkspaceIdForCwd: (cwd) => this.findWorkspaceIdForCwd(cwd),
                getWorkspace: (id) => this.workspaceRegistry.get(id),
                listActiveWorkspaces: () => this.listActiveWorkspaceRefs(),
                hasSkippedWorkspaceRecords: () => this.hasSkippedWorkspaceRecords(),
                archiveWorkspaceRecord: async (id) => {
                  await this.archiveWorkspaceRecord(id);
                  const record = await this.workspaceRegistry.get(id);
                  if (!record?.archivedAt || record.projectId !== scope.projectId)
                    throw new Error("WORKSPACE_CLEANUP_UNKNOWN");
                  committed = true;
                  await hooks.onRecordArchived({
                    workspaceId: id,
                    projectId: record.projectId,
                    archivedAt: record.archivedAt,
                  });
                },
                emitWorkspaceUpdatesForWorkspaceIds: (ids) =>
                  this.emitWorkspaceUpdatesForWorkspaceIds(ids),
                markWorkspaceArchiving: (ids, at) => this.markWorkspaceArchiving(ids, at),
                clearWorkspaceArchiving: (ids) => this.clearWorkspaceArchiving(ids),
                assertWorkspaceAutomationAllowed: (id) =>
                  assertWorkspaceAutomationAllowedForWorkspace(this.workspaceRegistry, id),
                isCheckoutUntrusted: (checkoutPath) =>
                  isCheckoutUntrusted(this.workspaceRegistry, checkoutPath),
                killTerminalsForWorkspace: (id) =>
                  this.terminalController.killTerminalsForWorkspace(id),
                stopWorkspaceSetup: (id) => this.workspaceSetupRuntime.stop(id),
                sessionLogger: this.sessionLogger,
                signal: hooks.signal,
                beforeEffect: hooks.beforeEffect,
                preserveUncommittedChanges: true,
                assertCurrent,
              },
              {
                scope: { kind: "workspace", workspaceId: scope.workspaceId },
                requestId: request.requestId,
              },
            );
            if (result.status === "blocked") throw new Error("WORKSPACE_CLEANUP_PROTECTED");
            const record = await this.workspaceRegistry.get(scope.workspaceId);
            return {
              archivedWorkspaceIds: result.archivedWorkspaceIds,
              archivedAt: record?.archivedAt ?? null,
              diskReclaimed: result.removedDirectory,
            };
          },
        }),
      emit: (message) => this.emit(message),
      onDisposalFailure: () =>
        this.sessionLogger.warn(
          { code: "ENVIRONMENT_UNKNOWN" },
          "Environment command cleanup could not be confirmed",
        ),
    }));
  }

  private retireWorkspaceManagement(): Promise<void> {
    const retired = this.workspaceManagementSession;
    this.workspaceManagementSession = undefined;
    return (retired?.dispose() ?? Promise.resolve()).catch(() =>
      this.sessionLogger.warn(
        { code: "ENVIRONMENT_UNKNOWN" },
        "Environment command cleanup could not be confirmed",
      ),
    );
  }

  private eventResponsibilitySession?: ReturnType<typeof createEventResponsibilitySessionHandler>;
  private readonly eventResponsibilityAuthorityListeners = new Set<() => void>();

  /** Owner authority over event responsibilities: this computer's read and write grants. */
  private eventResponsibilityGrant(_scope: ResponsibilityScope): boolean {
    if (
      this.isCleanedUp ||
      !this.authorization.allowsPermission("daemon.manage") ||
      !this.authorization.allowsPermission("workspace.read") ||
      !this.authorization.allowsPermission("workspace.write")
    )
      return false;
    if (!this.isRemote) return true;
    if (!this.principalId) return false;
    try {
      const principal = this.revalidatePrincipal?.(this.principalId);
      return (
        !!principal &&
        principal.permissions.includes("daemon.manage") &&
        principal.permissions.includes("workspace.read") &&
        principal.permissions.includes("workspace.write")
      );
    } catch {
      return false;
    }
  }

  private retireEventResponsibilities(): void {
    for (const listener of this.eventResponsibilityAuthorityListeners) listener();
    this.eventResponsibilitySession?.dispose();
    this.eventResponsibilitySession = undefined;
    this.eventResponsibilityAuthorityListeners.clear();
  }

  private eventWorkflowPorts(actorId: string, scope: ResponsibilityScope) {
    return createEventWorkflowPorts({
      actorId,
      scope,
      delivery: this.delivery,
      eventResponsibilityGrant: (current) => this.eventResponsibilityGrant(current),
      admitLockedHostPrompt: () => this.admitLockedHostPrompt(),
      agentManager: this.agentManager,
      agentStorage: this.agentStorage,
      workspaceRegistry: this.workspaceRegistry,
      daemonConfigStore: this.daemonConfigStore,
      assertRemoteCreateAdmission: (provider, workspaceId) =>
        this.assertRemoteCreateAdmission(provider, workspaceId),
      paseoHome: this.paseoHome,
      sessionLogger: this.sessionLogger,
      createSessionAgent: async (request, id, onReady, unattended, fence) =>
        (await this.createSessionAgent(request, id, onReady, unattended, fence)).agent,
      createSessionAgentAuthority: () => ({}),
    });
  }

  private dispatchEventResponsibilityMessage(
    msg: SessionInboundMessage,
  ): Promise<void> | undefined {
    if (!isEventResponsibilityRequest(msg)) return undefined;
    return (async () => {
      try {
        if (!this.eventResponsibilityGrant(msg.scope))
          throw new Error("event_responsibility_denied");
        const actorId = this.isRemote
          ? this.principalId
          : (this.principalId ?? this.engineeringServerId);
        if (!actorId) throw new Error("event_responsibility_unavailable");
        if (!this.eventResponsibilitySession) {
          const configuration = new ResponsibilityConfigurationObserver();
          this.eventResponsibilitySession = createEventResponsibilitySessionHandler({
            actor: { id: actorId, role: "owner" },
            source: this.scriptRuntimeStore,
            projects: this.projectRegistry,
            workspaces: this.workspaceRegistry,
            currentGrant: (scope) => this.eventResponsibilityGrant(scope),
            subscribeAuthority: (listener) => {
              this.eventResponsibilityAuthorityListeners.add(listener);
              return () => {
                this.eventResponsibilityAuthorityListeners.delete(listener);
              };
            },
            configuredSource: async (workspace, scriptName) => {
              if (!workspace.projectId) return false;
              const scope = {
                projectId: workspace.projectId,
                workspaceId: workspace.workspaceId,
                scriptName,
              };
              if (!this.eventResponsibilityGrant(scope)) return false;
              if (!(await configuration.observe(workspace.cwd))) return false;
              const scripts = await this.workspaceScripts.list(workspace.workspaceId);
              return (
                this.eventResponsibilityGrant(scope) &&
                scripts.some((script) => script.scriptName === scriptName)
              );
            },
            subscribeSourceConfiguration: configuration.subscribe,
            persistenceForScope: (creator, scope) => {
              const key = createHash("sha256")
                .update(
                  JSON.stringify([creator, scope.projectId, scope.workspaceId, scope.scriptName]),
                )
                .digest("hex");
              return createResponsibilityPersistence(
                resolve(this.paseoHome, "event-responsibilities", `${key}.json`),
              );
            },
            workflowPorts: (scope) => this.eventWorkflowPorts(actorId, scope),
            emit: (message) => this.emit(message),
            disposeConfiguration: () => configuration.dispose(),
          });
        }
        await this.eventResponsibilitySession.handle(msg, this.delivery.requestSignal);
      } catch (error) {
        const code =
          error instanceof Error && error.message === "event_responsibility_denied"
            ? error.message
            : "event_responsibility_unavailable";
        this.emit({
          type: "rpc_error",
          payload: { requestId: msg.requestId, requestType: msg.type, code, error: code },
        });
      }
    })();
  }

  public allowsBotCapability(feature: BotsSessionFeature): boolean {
    return this.botSession.allows(feature);
  }

  public allowsBotPages(): boolean {
    return (
      !!this.botPages && (!this.isRemote || !!this.principalId) && this.allowsOwnerAccountTransfer()
    );
  }

  private dispatchBotPagesMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type !== "bot.pages.request") return undefined;
    const signal = this.delivery.requestSignal;
    const service = this.botPages;
    const allowed = async () => !signal.aborted && this.allowsBotPages();
    if (!service || !this.allowsBotPages()) return Promise.reject(new Error("BOT_PAGES_DENIED"));
    return service.service
      .execute(
        {
          ownerId: "owner",
          actor: "owner",
          authorize: allowed,
          authorizeAgent: async (agentId) => (await allowed()) && service.authorizeAgent(agentId),
        },
        msg.request,
        signal,
      )
      .then((result) => {
        if (!signal.aborted && this.allowsBotPages())
          this.emit({
            type: "bot.pages.response",
            payload: { requestId: msg.requestId, result },
          });
        return undefined;
      });
  }

  public allowsHarnessExperiments(): boolean {
    return this.harnessExperimentSession.allowed();
  }

  /** Live Owner authority: a paired principal is revalidated at every boundary. */
  private harnessExperimentOwnerAllowed(): boolean {
    if (
      this.isCleanedUp ||
      this.viewerDesktop ||
      !this.authorization.allowsPermission("daemon.manage")
    )
      return false;
    if (!this.isRemote) return true;
    if (!this.principalId) return false;
    try {
      const principal = this.revalidatePrincipal?.(this.principalId);
      return !!principal && principal.permissions.includes("daemon.manage");
    } catch {
      return false;
    }
  }

  private assertHarnessExperimentOwner = (): void => {
    if (!this.harnessExperimentOwnerAllowed()) throw new Error("HARNESS_EXPERIMENT_DENIED");
  };

  /**
   * Authority a Managed Goal continuation carries to its own turns: the same Session
   * grant and the exact workspace the Goal was admitted in, re-proved before each run.
   */
  private goalTurnAdmission(agentId: string, workspaceId: string | undefined): AgentRunOptions {
    const assertCurrent = () => {
      this.assertAgentTurnSessionAuthority(agentId);
      if (this.agentManager.getAgent(agentId)?.workspaceId !== workspaceId)
        throw new Error("AGENT_GOAL_UNAVAILABLE");
    };
    return {
      initializationAdmission: this.remoteProviderInitializationAdmission(),
      goalAuthorityForAgent: (targetId) => this.goalTurnAdmission(targetId, workspaceId),
      assertCanRun: assertCurrent,
      assertAdmissionCurrent: async () => assertCurrent(),
    };
  }

  /** The human turn may run only while this Session still holds the write grant. */
  private assertAgentTurnSessionAuthority(agentId: string): void {
    // Hub service principals are host-wired and withdraw authority through the
    // relationship's live Session permissions, rather than device pairing records.
    const hubExecution =
      this.hubExecutionController !== null && this.authorization.allowsPermission("hub.execute");
    if (
      this.isCleanedUp ||
      (!this.authorization.allowsPermission("workspace.write") && !hubExecution)
    )
      throw new Error("ACCESS_DENIED");
    if (
      this.isRemote &&
      !hubExecution &&
      this.principalId &&
      !this.savedGrant(this.principalId)?.permissions.includes("workspace.write")
    )
      throw new Error("ACCESS_DENIED");
    this.assertAgentProviderAllowed(agentId);
  }

  /** Bind to this admitted human turn's exact host runtime and selected workspace. */
  private async resolveHarnessExperiment(
    agentId: string,
  ): Promise<HarnessExperimentBinding | undefined> {
    if (!this.harnessExperiments || !this.harnessExperimentOwnerAllowed()) return undefined;
    const agent = this.agentManager.getAgent(agentId);
    if (
      !agent?.workspaceId ||
      agent.owner?.kind === "daemon" ||
      !this.agentManager.supportsHarnessExperiments(agent.provider)
    )
      return undefined;
    const { workspaceId, provider, cwd, session } = agent;
    const model = agent.config.model;
    const owner = JSON.stringify(agent.owner ?? null);
    const workspace = await this.workspaceRegistry.get(workspaceId);
    if (!workspace?.projectId || workspace.archivedAt || workspace.untrustedSource)
      return undefined;
    const projectId = workspace.projectId;
    const principalId = this.isRemote ? this.principalId! : "owner";
    if (
      !(
        await this.harnessExperiments.getSelection(
          principalId,
          projectId,
          this.assertHarnessExperimentOwner,
        )
      ).enabled
    )
      return undefined;
    const assertIdentity = () => {
      this.assertHarnessExperimentOwner();
      this.assertAgentTurnSessionAuthority(agentId);
      const latestAgent = this.agentManager.getAgent(agentId);
      if (
        !latestAgent ||
        latestAgent.workspaceId !== workspaceId ||
        latestAgent.provider !== provider ||
        latestAgent.cwd !== cwd ||
        latestAgent.session !== session ||
        latestAgent.config.model !== model ||
        !this.agentManager.supportsHarnessExperiments(provider) ||
        JSON.stringify(latestAgent.owner ?? null) !== owner
      )
        throw new Error("HARNESS_EXPERIMENT_DENIED");
    };
    const current = async () => {
      assertIdentity();
      const latest = await this.workspaceRegistry.get(workspaceId);
      assertIdentity();
      if (
        !latest ||
        latest.archivedAt ||
        latest.projectId !== workspace.projectId ||
        latest.cwd !== workspace.cwd ||
        latest.untrustedSource
      )
        throw new Error("HARNESS_EXPERIMENT_DENIED");
      try {
        const [root, actual] = await Promise.all([realpath(workspace.cwd), realpath(cwd)]);
        const within = relative(root, actual);
        if (within === ".." || within.startsWith(`..${sep}`) || isAbsolute(within))
          throw new Error("HARNESS_EXPERIMENT_DENIED");
      } catch {
        throw new Error("HARNESS_EXPERIMENT_DENIED");
      }
      assertIdentity();
    };
    return this.harnessExperiments.bind(
      principalId,
      projectId,
      current,
      this.harnessLifetime.signal,
    );
  }

  public reconcileCrossHostToolAccess(): void {
    if (!this.crossHostToolAccess.allows()) this.remoteModelsSession.revokeRoutes();
  }

  /** Everything the MCP Apps handler resolves from daemon config: the registry and the remote policy. */
  private readMcpAppsScopeSignature(): string {
    const config = this.daemonConfigStore.get();
    return JSON.stringify([
      config.mcp?.servers ?? null,
      config.features?.remoteAccess ?? null,
      this.agentManager.connectionsIncluded?.() !== false,
    ]);
  }

  private invalidateMcpAppsSession(options?: { onlyIfScopeChanged?: boolean }): void {
    this.retireEventResponsibilities();
    if (this.isRemote) {
      try {
        const policy = this.daemonConfigStore.get().features?.remoteAccess;
        if (!allowsHostCapability(policy, "models", "owner")) this.remoteModelsSession.revoke();
      } catch {
        this.remoteModelsSession.revoke();
      }
    }
    // An unrelated config write must not abort an in-flight MCP Apps request.
    if (this.mcpAppsSession) {
      const signature = this.readMcpAppsScopeSignature();
      const scopeChanged = signature !== this.mcpAppsScopeSignature;
      this.mcpAppsScopeSignature = signature;
      if (!options?.onlyIfScopeChanged || scopeChanged) this.mcpAppsSession.invalidate();
    }
    this.engineeringWorkbenchInstance?.invalidate();
  }

  private get engineeringWorkbench(): EngineeringWorkbench {
    return (this.engineeringWorkbenchInstance ??= new EngineeringWorkbench({
      agentManager: this.agentManager,
      agentStorage: this.agentStorage,
      workspaceRegistry: this.workspaceRegistry,
      projectRegistry: this.projectRegistry,
      daemonConfigStore: this.daemonConfigStore,
      serverId: this.engineeringServerId,
      orchestrationSkills: this.orchestrationSkills,
      semantic: this.semanticSearchPort,
      sourceObservation: this.engineeringSourceObservation,
      requestSignal: () => this.delivery.requestSignal,
      currentSource: () => this.delivery.currentSource,
      isCleanedUp: () => this.isCleanedUp,
      allowsOwner: () => this.allowsOwnerAccountTransfer(),
      ownerWorkspaceAccess: (input) => this.ownerWorkspaceAccess(input),
      engineeringProjectAccess: (projectId) => this.engineeringProjectAccess(projectId),
      projectReview: () => this.projectReviewSession,
      emit: (message) => this.emit(message),
    }));
  }

  private dispatchWorkbenchMessage(
    msg: SessionInboundMessage,
    source?: object,
  ): Promise<void> | undefined {
    return msg.type.startsWith("tool.diagnostics.") ||
      msg.type === "workspace.engineering.request" ||
      msg.type === "project.skill_effectiveness.request"
      ? this.engineeringWorkbench.dispatch(msg, source)
      : undefined;
  }

  /** Owner may register a project tool for remote streaming right now. */
  private projectToolRegistrationAllowed(): boolean {
    if (
      this.isCleanedUp ||
      !this.authorization.allowsPermission("daemon.manage") ||
      !supportsProjectToolRegistration() ||
      this.streamControlPlane?.supportsDocumentLaunch() !== true ||
      !(this.streamEngineRegistry?.hasEngine() ?? true)
    )
      return false;
    if (!this.isRemote) return true;
    if (!this.principalId) return false;
    try {
      const principal = this.revalidatePrincipal?.(this.principalId);
      return principal?.permissions.includes("daemon.manage") === true;
    } catch {
      return false;
    }
  }

  private dispatchIntegrationContextMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type === "cross.host.tools.access.request") {
      this.emit(crossHostToolsAccessResponse(this.crossHostToolAccess, msg.requestId));
      return Promise.resolve();
    }
    if (msg.type !== "integrations.context.read.request") return undefined;
    const signal = this.delivery.requestSignal;
    const integrationContext =
      this.agentManager.mayUseConnectedAccounts?.(this.pairedDeviceStamp()) === false
        ? undefined
        : this.integrationContext;
    const planAllows = () => this.agentManager.connectionsIncluded?.() !== false;
    const upgradeRequired = {
      status: "unavailable",
      code: "forbidden",
      message: CONNECTIONS_PLAN_REQUIRED,
    } as const;
    const read = planAllows()
      ? readIntegrationContext(integrationContext, msg.url, signal)
      : Promise.resolve(upgradeRequired);
    return read.then((result) => {
      if (!signal.aborted && !this.isCleanedUp)
        this.emit({
          type: "integrations.context.read.response",
          payload: { requestId: msg.requestId, result: planAllows() ? result : upgradeRequired },
        });
      return undefined;
    });
  }

  private dispatchHostSettingsMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (!HostSettingsSession.handles(msg.type)) return undefined;
    return this.hostSettings.handle(msg as Parameters<HostSettingsSession["handle"]>[0]);
  }

  /** True when this session may read and edit host speech settings and local models. */
  public allowsSpeechSettings(): boolean {
    return this.hostSettings.allowsSpeechSettings();
  }

  private isRoutingEntryOwner(): boolean {
    const principalId = this.principalId;
    if (!principalId || principalId.startsWith("hub:") || !this.isOwnerClient()) return false;
    if (isLocalOwnerPrincipalId(principalId)) return true;
    if (
      !this.isRemote ||
      !OWNER_PERMISSIONS.every((permission) => this.authorization.allowsPermission(permission))
    )
      return false;
    try {
      const current = this.revalidatePrincipal?.(principalId);
      return (
        !!current &&
        OWNER_PERMISSIONS.every((permission) => current.permissions.includes(permission))
      );
    } catch {
      return false;
    }
  }

  /** The Owner's own connection: not a plugin, a routed computer or a narrowed grant. */
  private isOwnerClient(): boolean {
    return (
      this.allowsOwnerAccountTransfer() && !this.isRouted() && !isPluginConnection(this.clientId)
    );
  }

  private dispatchShareMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    return this.dispatchWorkspaceShareMessage(msg);
  }

  private dispatchWorkspaceShareMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type === "team.member_access.request") return this.teamMemberSession(msg);
    if (!msg.type.startsWith("workspace.share.")) return undefined;
    return this.workspaceShareSession(msg as WorkspaceShareRequest);
  }

  /** Owner authority for the (retired) owner account transfer feature. */
  public allowsOwnerAccountTransfer(): boolean {
    if (
      this.isCleanedUp ||
      this.developerPolicy ||
      this.viewerDesktop ||
      !this.authorization.allowsPermission("daemon.manage")
    )
      return false;
    if (this.isRemote && this.principalId) {
      try {
        const current = this.revalidatePrincipal?.(this.principalId);
        return !!current && current.permissions.includes("daemon.manage");
      } catch {
        return false;
      }
    }
    return true;
  }

  /**
   * Only an Owner connection may define what Publish runs (ADR-0324). A Hub
   * relationship is never an Owner for this purpose even if an operator granted it
   * `daemon.manage`; its principal id carries the reserved `hub:` prefix.
   */
  public allowsPublishScriptOwnership(): boolean {
    return (
      !this.principalId?.startsWith("hub:") &&
      this.allowsOwnerAccountTransfer() &&
      this.allowsAppAction("publish")
    );
  }

  private captureChannelManagement() {
    const signal = this.delivery.requestSignal;
    const principalId = this.principalId;
    const assertCurrent = () => {
      if (
        signal.aborted ||
        this.principalId !== principalId ||
        (this.isRemote && !principalId) ||
        !this.allowsOwnerAccountTransfer()
      )
        throw new Error("CHANNEL_MANAGEMENT_REVOKED");
    };
    assertCurrent();
    return { assertCurrent };
  }

  public allowsScheduleRunCancellation(): boolean {
    return (
      this.agentManager.supportsExpectedRunCancellationAdmission === true &&
      this.currentScheduleCancellationCallerKey() !== null
    );
  }

  private currentScheduleCancellationCallerKey(): string | null {
    if (
      this.viewerDesktop ||
      !this.allowsOwnerAccountTransfer() ||
      !this.authorization.allowsPermission("automation.manage")
    )
      return null;
    if (this.isRemote) {
      if (!this.principalId) return null;
      try {
        const current = this.revalidatePrincipal?.(this.principalId);
        if (!current || !current.permissions.includes("automation.manage")) return null;
      } catch {
        return null;
      }
    }
    return JSON.stringify([this.sessionId, this.principalId ?? "local-owner"]);
  }

  private scheduleCancellationOwnerCurrent(principalId: string): boolean {
    if (principalId === "owner" || principalId === "local-owner") return true;
    try {
      const principal = this.revalidatePrincipal?.(principalId);
      return !!principal && principal.permissions.includes("daemon.manage");
    } catch {
      return false;
    }
  }

  private currentScheduleCancellationTarget(agentId: string): ScheduleCancellationTarget | null {
    const agent = this.agentManager.getAgent(agentId);
    if (
      !agent ||
      agent.id !== agentId ||
      agent.internal ||
      ("archivedAt" in agent && agent.archivedAt) ||
      agent.owner?.kind === "daemon"
    )
      return null;
    if (
      agent.owner?.kind === "device" &&
      !this.scheduleCancellationOwnerCurrent(agent.owner.principalId)
    )
      return null;
    return {
      workspaceId: agent.workspaceId ?? null,
      ownerKey: JSON.stringify(agent.owner ?? null),
    };
  }

  private captureScheduleRunCancellation(): CapturedScheduleCancellationAuthority {
    const signal = this.delivery.requestSignal;
    const principalId = this.principalId;
    return captureScheduleCancellationAuthority({
      callerKey: () =>
        !signal.aborted && this.principalId === principalId
          ? this.currentScheduleCancellationCallerKey()
          : null,
      target: (agentId) => this.currentScheduleCancellationTarget(agentId),
      storedCurrent: async (agentId, original) => {
        const record = await this.agentStorage.get(agentId);
        return (
          !!record &&
          !record.archivedAt &&
          !record.internal &&
          record.owner?.kind !== "daemon" &&
          (record.workspaceId ?? null) === original.workspaceId &&
          JSON.stringify(record.owner ?? null) === original.ownerKey &&
          (record.owner?.kind !== "device" ||
            this.scheduleCancellationOwnerCurrent(record.owner.principalId))
        );
      },
      workspaceCurrent: async (workspaceId) => {
        const workspace = await this.workspaceRegistry.get(workspaceId);
        if (!workspace || workspace.archivedAt) return false;
        if (!workspace.projectId) return true;
        const project = await this.projectRegistry.get(workspace.projectId);
        return !!project && !project.archivedAt;
      },
    });
  }

  private dispatchOwnerAccountTransferMessage(
    msg: SessionInboundMessage,
    source?: object,
  ): Promise<void> | undefined {
    if (msg.type !== "owner.accounts.transfer.request") return undefined;
    return this.handleOwnerAccountTransfer(msg, source);
  }

  private async handleOwnerAccountTransfer(
    msg: Extract<SessionInboundMessage, { type: "owner.accounts.transfer.request" }>,
    source?: object,
  ): Promise<void> {
    const physical = source ?? this.delivery.currentSource;
    if (!this.ownerAccountTransferHost || !physical || !this.allowsOwnerAccountTransfer()) {
      this.emit({
        type: "owner.accounts.transfer.response",
        payload: { requestId: msg.requestId, diagnostic: "OWNER_ACCOUNT_DENIED" },
      });
      return;
    }
    let controller = this.ownerAccountTransferSessions.get(physical);
    if (!controller) {
      controller = this.ownerAccountTransferHost.session(
        () => {
          if (!this.allowsOwnerAccountTransfer())
            throw new AccountTransferError("OWNER_ACCOUNT_DENIED");
        },
        () => this.accountTransferTransport?.(physical) ?? null,
      );
      this.ownerAccountTransferSessions.set(physical, controller);
    }
    const result = await controller.execute(msg);
    if (!this.allowsOwnerAccountTransfer()) return;
    this.emit({
      type: "owner.accounts.transfer.response",
      payload: { requestId: msg.requestId, ...result },
    });
  }

  /** True when this session may read and edit the Amble Routing list. */
  public allowsAmbleRouting(): boolean {
    return this.ambleRoutingSession.allows();
  }

  private handleAmbleRouting(
    msg: Extract<
      SessionInboundMessage,
      {
        type:
          | "lyre.routing.list.get.request"
          | "lyre.routing.list.save.request"
          | "lyre.routing.usage.get.request";
      }
    >,
  ): Promise<void> {
    this.ambleRoutingSession.handle(msg);
    return Promise.resolve();
  }

  /**
   * The `amble-routing` provider-snapshot entry for sessions that may create chats. It carries one
   * model and no entry list.
   */
  private ambleRoutingProviderEntry(): ProviderSnapshotEntry | null {
    return this.ambleRoutingSession.providerEntry();
  }

  private allowsWorkspaceEnvironments(): boolean {
    return (
      !this.isCleanedUp &&
      this.authorization.allowsPermission("daemon.manage") &&
      this.authorization.allowsPermission("workspace.write")
    );
  }

  private dispatchWorkspaceEnvironmentsMessage(
    msg: SessionInboundMessage,
  ): Promise<void> | undefined {
    return this.workspaceEnvironmentsSession.dispatch(msg);
  }

  /** Global presentation includes project identifiers, so it retains live Owner authority. */
  public allowsSidebarSync(): boolean {
    if (
      this.isCleanedUp ||
      this.viewerDesktop ||
      !this.authorization.allowsPermission("daemon.manage")
    )
      return false;
    if (!this.isRemote) return true;
    if (!this.principalId) return false;
    try {
      const principal = this.revalidatePrincipal?.(this.principalId);
      return principal?.permissions.includes("daemon.manage") === true;
    } catch {
      return false;
    }
  }

  /**
   * Pins and list order belong to one person, and the host keeps one document for everyone. Only
   * this computer and devices signed in to the host's account take part; anything else, including
   * a device paired by invitation with Full Access, is not known to be the same person.
   */
  public allowsSidebarSyncLists(): boolean {
    if (!this.allowsSidebarSync()) return false;
    const principalId = this.principalId;
    if (!this.isRemote && (!principalId || isLocalOwnerPrincipalId(principalId))) return true;
    if (!principalId) return false;
    try {
      return this.isHostAccountPrincipal?.(principalId) === true;
    } catch {
      return false;
    }
  }

  /**
   * Registry placement guard: the record must stay at the identity (cwd/root, project, archive
   * state) it had when authority was captured. The registries expose mutation events, so the
   * check is synchronous and cheap.
   */
  private placementIdentities = new Map<string, string | null>();
  private placementSubscriptions: Array<() => void> | null = null;
  private observePlacements(): void {
    if (this.placementSubscriptions) return;
    const workspaceIdentity = (record: PersistedWorkspaceRecord | null) =>
      record ? JSON.stringify([record.projectId, record.cwd, record.archivedAt ?? null]) : null;
    const projectIdentity = (record: PersistedProjectRecord | null) =>
      record
        ? JSON.stringify([record.projectId, record.rootPath, record.archivedAt ?? null])
        : null;
    this.placementSubscriptions = [
      this.workspaceRegistry.subscribeToMutations?.((mutation) => {
        this.placementIdentities.set(
          `workspace:${mutation.workspaceId}`,
          mutation.kind === "remove" ? null : workspaceIdentity(mutation.workspace),
        );
      }),
      this.projectRegistry.subscribeToMutations?.((mutation) => {
        this.placementIdentities.set(
          `project:${mutation.projectId}`,
          mutation.kind === "remove" ? null : projectIdentity(mutation.project),
        );
      }),
    ].filter((unsubscribe): unsubscribe is () => void => !!unsubscribe);
  }
  private async capturePlacement<T extends PersistedWorkspaceRecord | PersistedProjectRecord>(
    kind: "workspace" | "project",
    id: string,
  ): Promise<{ record: T; assertCurrent(): void } | null> {
    this.observePlacements();
    const record = (await (kind === "workspace"
      ? this.workspaceRegistry.get(id)
      : this.projectRegistry.get(id))) as T | null;
    if (!record || record.archivedAt) return null;
    const identity =
      kind === "workspace"
        ? JSON.stringify([
            (record as PersistedWorkspaceRecord).projectId,
            (record as PersistedWorkspaceRecord).cwd,
            record.archivedAt ?? null,
          ])
        : JSON.stringify([
            (record as PersistedProjectRecord).projectId,
            (record as PersistedProjectRecord).rootPath,
            record.archivedAt ?? null,
          ]);
    const key = `${kind}:${id}`;
    this.placementIdentities.set(key, identity);
    return {
      record: structuredClone(record),
      assertCurrent: () => {
        if (this.placementIdentities.get(key) !== identity) throw new Error("PLACEMENT_CHANGED");
      },
    };
  }

  /** Current owner authority over one registered workspace; null when not an owner session. */
  private async ownerWorkspaceAccess(input: { workspaceId: string; cwd: string }) {
    if (
      !this.allowsOwnerAccountTransfer() ||
      !this.authorization.allowsPermission("workspace.read")
    )
      return null;
    try {
      const workspace = await this.capturePlacement<PersistedWorkspaceRecord>(
        "workspace",
        input.workspaceId,
      );
      // Apps send Windows paths with forward slashes; the registry stores them with backslashes.
      if (!workspace?.record.projectId || !areEquivalentPaths(workspace.record.cwd, input.cwd))
        return null;
      const project = await this.capturePlacement<PersistedProjectRecord>(
        "project",
        workspace.record.projectId,
      );
      if (!project) return null;
      const current = () => {
        try {
          workspace.assertCurrent();
          project.assertCurrent();
          return (
            !this.isCleanedUp &&
            this.allowsOwnerAccountTransfer() &&
            this.authorization.allowsPermission("workspace.read")
          );
        } catch {
          return false;
        }
      };
      if (!current()) return null;
      const writeCurrent = () =>
        current() && this.authorization.allowsPermission("workspace.write");
      return {
        root: input.cwd,
        projectId: project.record.projectId,
        workspaceId: input.workspaceId,
        current,
        writeCurrent,
        authorize: async (write = false) => (write ? writeCurrent() : current()),
      };
    } catch {
      return null;
    }
  }

  /** Current owner authority over one registered project. */
  private async engineeringProjectAccess(projectId: string) {
    if (
      !this.allowsOwnerAccountTransfer() ||
      !this.authorization.allowsPermission("workspace.read")
    )
      return null;
    try {
      const project = await this.capturePlacement<PersistedProjectRecord>("project", projectId);
      if (!project) return null;
      const current = () => {
        try {
          project.assertCurrent();
          return (
            !this.isCleanedUp &&
            this.allowsOwnerAccountTransfer() &&
            this.authorization.allowsPermission("workspace.read")
          );
        } catch {
          return false;
        }
      };
      return {
        projectId,
        root: project.record.rootPath,
        current,
        authorize: async (write = false) =>
          current() && (!write || this.authorization.allowsPermission("workspace.write")),
      };
    } catch {
      return null;
    }
  }

  private projectReviewSession?: ReturnType<typeof createProjectReviewSession>;

  /**
   * Declared scripts come from the project config and the launch re-reads the revision right
   * before it starts, so a check edited after review is refused (PROJECT_REVIEW_CHECK_CHANGED).
   */
  private projectReviewScripts(): ProjectReviewScriptPorts {
    const declared = async (workspaceId: string) => {
      const workspace = await this.workspaceRegistry.get(workspaceId);
      if (!workspace) throw new Error("PROJECT_REVIEW_CHECK_UNAVAILABLE");
      const saved = await readPaseoConfig(workspace.cwd);
      if (!saved.ok) throw new Error("PROJECT_REVIEW_CHECK_UNAVAILABLE");
      const configs = getScriptConfigs(saved.config);
      if (configs.size > 200) throw new Error("PROJECT_REVIEW_LIMIT");
      const running = new Set(
        (await this.workspaceScripts.list(workspaceId))
          .filter((script) => script.lifecycle === "running")
          .map((script) => script.scriptName),
      );
      return [...configs].map(([name, config]) => ({
        name,
        type: isServiceScript(config) ? ("service" as const) : ("script" as const),
        revision: createHash("sha256").update(JSON.stringify(config)).digest("hex"),
        running: running.has(name),
      }));
    };
    return {
      declared,
      launch: async ({ workspaceId, scriptName, admission }) => {
        admission.assertCurrent();
        const current = (await declared(workspaceId)).find((entry) => entry.name === scriptName);
        if (!current || current.revision !== admission.expectedRevision || current.running)
          throw new Error("PROJECT_REVIEW_CHECK_CHANGED");
        admission.assertCurrent();
        await this.workspaceScripts.launch({ workspaceId, scriptName });
        const executions = await this.workspaceScripts.listExecutions(workspaceId, scriptName);
        const latest = executions.reduce<(typeof executions)[number] | undefined>(
          (best, entry) => (!best || entry.startedAt > best.startedAt ? entry : best),
          undefined,
        );
        return { executionId: latest?.executionId };
      },
      getExecution: (input) => this.workspaceScripts.getExecution(input),
    };
  }

  private dispatchProjectReviewMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type !== "workspace.project_review.request") return undefined;
    this.projectReviewSession ??= createProjectReviewSession({
      authorize: (request) => this.ownerWorkspaceAccess(request),
      scripts: this.projectReviewScripts(),
      emit: (message) => this.emitProjectReviewReply(message),
    });
    return this.projectReviewSession
      .handle(msg, this.delivery.requestSignal)
      .catch((error: unknown) => {
        const value = error instanceof Error ? error.message : "";
        const code = /^PROJECT_REVIEW_[A-Z_]{1,60}$/.test(value)
          ? value
          : "PROJECT_REVIEW_UNAVAILABLE";
        this.emit({
          type: "rpc_error",
          payload: { requestId: msg.requestId, requestType: msg.type, code, error: code },
        });
      });
  }

  private emitProjectReviewReply(
    response: Extract<SessionOutboundMessage, { type: "workspace.project_review.response" }>,
  ): void {
    const session = this.projectReviewSession;
    void session?.authorizeReply(response).then((allowed) => {
      if (allowed && !this.isCleanedUp && session.consumeReply(response)) this.emit(response);
      return undefined;
    });
  }

  private connectedBuild: ConnectedBuildService | undefined;
  private connectedBuildSession: ReturnType<typeof createConnectedBuildSession> | undefined;
  private readonly connectedBuildLifetime = new AbortController();

  private nativeDevelopment: NativeDevelopmentHost | undefined;
  private nativeDevelopmentSession: NativeDevelopmentSession | undefined;

  public setNativeDevelopment(host: NativeDevelopmentHost | undefined): void {
    if (this.nativeDevelopment === host) return;
    const previous = this.nativeDevelopmentSession;
    previous?.revoke();
    void previous?.dispose().catch(() => {});
    this.nativeDevelopment = host;
    this.nativeDevelopmentSession = host?.createSession({
      authority: (workspaceId, publish) =>
        this.nativeDevelopmentAuthority(workspaceId, publish, host),
      createExporter: (binding) => this.storeSubmissionSession.createIosArtifactExportPort(binding),
      emit: (message) => this.emit(message),
    });
  }

  public allowsNativeDevelopment(publish = false): boolean {
    return (
      !!this.nativeDevelopment &&
      this.allowsConnectedBuild() &&
      (!publish ||
        (this.authorization.allowsPermission("publish.manage") && this.allowsAppAction("publish")))
    );
  }

  private async nativeDevelopmentAuthority(
    workspaceId: string,
    publish: boolean,
    host: NativeDevelopmentHost,
  ) {
    const service = this.connectedBuild;
    const source = this.delivery.currentSource;
    if (!source || !service || !this.allowsNativeDevelopment(publish)) return null;
    const authority = await this.connectedBuildAuthority(workspaceId, service);
    if (!authority) return null;
    const current = () =>
      this.nativeDevelopment === host &&
      this.allowsNativeDevelopment(publish) &&
      authority.current();
    const authorize = async () => current() && (await authority.authorize()) && current();
    return (await authorize()) ? { ...authority, source, current, authorize } : null;
  }

  public setConnectedBuild(service: ConnectedBuildService | undefined): void {
    if (this.connectedBuild === service) return;
    const previous = this.connectedBuildSession;
    previous?.revoke();
    void previous?.dispose().catch(() => {});
    this.connectedBuild = service;
    this.connectedBuildSession = service
      ? createConnectedBuildSession({
          service,
          authority: (workspaceId) => this.connectedBuildAuthority(workspaceId, service),
          emit: (message) => this.emit(message),
          delivery: this.delivery,
        })
      : undefined;
  }

  /** Connected build writes into the workspace, so it needs live read and write authority. */
  public allowsConnectedBuild(): boolean {
    return Boolean(
      this.connectedBuild &&
      !this.isCleanedUp &&
      !this.viewerDesktop &&
      this.authorization.allowsPermission("workspace.read") &&
      this.authorization.allowsPermission("workspace.write"),
    );
  }

  private async connectedBuildAuthority(
    workspaceId: string,
    service: ConnectedBuildService,
  ): Promise<ConnectedBuildAuthority | null> {
    if (!this.allowsConnectedBuild() || !this.delivery.currentSource) return null;
    try {
      const signal = AbortSignal.any([
        this.delivery.requestSignal,
        this.connectedBuildLifetime.signal,
      ]);
      const workspace = await this.capturePlacement<PersistedWorkspaceRecord>(
        "workspace",
        workspaceId,
      );
      const project = workspace?.record.projectId
        ? await this.capturePlacement<PersistedProjectRecord>("project", workspace.record.projectId)
        : null;
      if (!workspace || !project) return null;
      const current = () => {
        try {
          workspace.assertCurrent();
          project.assertCurrent();
          return !signal.aborted && this.connectedBuild === service && this.allowsConnectedBuild();
        } catch {
          return false;
        }
      };
      const authorize = async () => {
        if (!current()) return false;
        try {
          await assertWorkspaceAutomationAllowedForWorkspace(this.workspaceRegistry, workspaceId);
        } catch {
          return false;
        }
        return current();
      };
      if (!(await authorize())) return null;
      return { principalId: "local-owner", signal, current, authorize };
    } catch {
      return null;
    }
  }

  private configurationPreflightSession?: ReturnType<typeof createConfigurationPreflightSession>;

  private dispatchConfigurationPreflightMessage(
    msg: SessionInboundMessage,
  ): Promise<void> | undefined {
    if (msg.type !== "host.configuration.preflight.request") return undefined;
    if (!this.configurationPreflightSession) {
      const plugins = this.pluginRuntime;
      const sources =
        this.orchestrationSkills && plugins?.inspectInstalledConfiguration
          ? createConfigurationPreflightSources({
              skills: this.orchestrationSkills,
              plugins: {
                inspectInstalledConfiguration: plugins.inspectInstalledConfiguration.bind(plugins),
              },
              registry: () => this.daemonConfigStore.get().mcp?.servers ?? {},
              authorize: async (projectId) =>
                !this.isCleanedUp &&
                this.allowsOwnerAccountTransfer() &&
                (!projectId || !!(await this.engineeringProjectAccess(projectId))),
              project: async (projectId) =>
                (await resolveCatalogProject(this.projectRegistry, projectId)) ?? null,
            })
          : {
              readSelected: async () => {
                throw new Error("CONFIGURATION_PREFLIGHT_UNAVAILABLE");
              },
            };
      this.configurationPreflightSession = createConfigurationPreflightSession({
        ...sources,
        authorize: async (request) => {
          const project = request.projectId
            ? await this.engineeringProjectAccess(request.projectId)
            : null;
          if (request.projectId && !project) return null;
          const current = () =>
            !this.isCleanedUp &&
            this.allowsOwnerAccountTransfer() &&
            (!project || project.current());
          return current()
            ? {
                current,
                authorize: async () =>
                  current() && (!project || (await project.authorize())) && current(),
              }
            : null;
        },
        emit: (response) => this.emitGuardedReply(response),
      });
    }
    return this.configurationPreflightSession
      .handle(msg, this.delivery.requestSignal)
      .catch((error: unknown) => {
        const value = error instanceof Error ? error.message : "";
        const code = /^CONFIGURATION_PREFLIGHT_[A-Z_]{1,80}$/.test(value)
          ? value
          : "CONFIGURATION_PREFLIGHT_UNAVAILABLE";
        this.emit({
          type: "rpc_error",
          payload: { requestId: msg.requestId, requestType: msg.type, code, error: code },
        });
      });
  }

  /** A guarded reply is delivered only while the authority that produced it is still current. */
  private emitGuardedReply(
    response: Extract<SessionOutboundMessage, { type: "host.configuration.preflight.response" }>,
  ): void {
    const session = this.configurationPreflightSession;
    void session?.authorizeReply(response).then((allowed) => {
      if (allowed && !this.isCleanedUp && session.consumeReply(response)) this.emit(response);
      return undefined;
    });
  }

  private dispatchAgentAssistanceMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    return msg.type === "workspace.semantic_search.request" ||
      msg.type === "composer.refine.request" ||
      msg.type === "composer.refine.cancel"
      ? this.agentAssistance.handle(msg, this.delivery.requestSignal)
      : undefined;
  }

  /**
   * Semantic search is a host-owner operation (Owner/App-Only roles); each request stays bound
   * to the native session and config that admitted it. Prompt refinement is retired (ADR-0159).
   */
  private createAgentAssistance(semanticSearch: SemanticSearchToolPort | undefined) {
    return createAgentAssistanceSession({
      semantic: semanticSearch,
      canConfigure: () => this.allowsOwnerAccountTransfer(),
      authorizeSemantic: async (request) => {
        try {
          const current = this.agentManager.getAgent(request.agentId);
          if (
            this.isCleanedUp ||
            current?.workspaceId !== request.workspaceId ||
            current.cwd !== request.cwd
          )
            return null;
          const nativeSession = current.session;
          const identity = (agent: NonNullable<typeof current>) =>
            JSON.stringify({
              provider: agent.provider,
              owner: agent.owner,
              internal: agent.config.internal,
            });
          const actorIdentity = identity(current);
          const access = await semanticSearch?.resolveAccess(request.agentId);
          if (!access) return null;
          const scopeCurrent = () => {
            try {
              const agent = this.agentManager.getAgent(request.agentId);
              return (
                !this.isCleanedUp &&
                this.allowsOwnerAccountTransfer() &&
                agent?.session === nativeSession &&
                agent?.workspaceId === request.workspaceId &&
                agent.cwd === request.cwd &&
                identity(agent) === actorIdentity
              );
            } catch {
              return false;
            }
          };
          return {
            ...access,
            current: scopeCurrent,
            authorize: async () => scopeCurrent() && (await access.authorize()) && scopeCurrent(),
            authorizePath: async (file) =>
              scopeCurrent() &&
              (await (access.authorizePath?.(file) ?? access.authorize())) &&
              scopeCurrent(),
          };
        } catch {
          return null;
        }
      },
      emit: (message) => this.emitAssistanceReply(message),
    });
  }

  /** A semantic reply is delivered only while its original scope authority is still current. */
  private emitAssistanceReply(message: SessionOutboundMessage): void {
    if (message.type !== "workspace.semantic_search.response") {
      this.emit(message);
      return;
    }
    void this.agentAssistance.authorizeSemanticReply(message).then((allowed) => {
      if (allowed && !this.isCleanedUp && this.agentAssistance.consumeSemanticReply(message))
        this.emit(message);
      return undefined;
    });
  }

  /** Managed provider installation is a host-owner operation. */
  public allowsProviderInstallation(): boolean {
    return !this.isCleanedUp && this.authorization.allowsPermission("daemon.manage");
  }

  private dispatchProviderInstallMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    return this.providerInstallSession.dispatch(msg);
  }

  private dispatchSidebarSyncMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type !== "sidebar.sync.exchange.request") return undefined;
    return handleSidebarSyncExchange(
      msg,
      this.sidebarSync,
      () => this.allowsSidebarSync(),
      (message) => this.emit(message),
      () => this.allowsSidebarSyncLists(),
    );
  }

  private dispatchTemporaryContainerMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "sandbox.container.list.request":
        return this.temporaryContainersSession.handleListRequest(msg);
      case "sandbox.container.create.request":
        return this.temporaryContainersSession.handleCreateRequest(msg);
      case "sandbox.container.remove.request":
        return this.temporaryContainersSession.handleRemoveRequest(msg);
      case "sandbox.container.action.request":
        return this.temporaryContainersSession.handleActionRequest(msg);
      case "sandbox.container.tool.request":
        return this.temporaryContainersSession.handleToolRequest(msg);
      default:
        return undefined;
    }
  }

  /** Paired-device management, the Wake-on-LAN grant and the local lock-state report. */
  private dispatchHostAccessMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "paired.devices.request":
        return this.pairedDeviceSession.handle(msg);
      case "host.wake.grant.request":
        return this.handleHostWakeGrantRequest(msg);
      case "host_lock_state":
        this.handleHostLockState(msg);
        return Promise.resolve();
      default:
        return undefined;
    }
  }

  /** Owner authority over paired devices; a remote owner is re-read from the live pairing record. */
  public allowsPairedDeviceManagement(): boolean {
    if (!this.allowsOwnerAccountTransfer() || !this.authorization.allowsPermission("access.manage"))
      return false;
    if (!this.isRemote || !this.principalId) return true;
    try {
      const current = this.revalidatePrincipal?.(this.principalId);
      return !!current && current.permissions.includes("access.manage");
    } catch {
      return false;
    }
  }

  /**
   * Host-owned remote-access policy for share/publish actions. A local owner always passes;
   * a remote owner needs the permission and the host's saved capability policy.
   */
  public allowsAppAction(action: "shareApp" | "publish"): boolean {
    if (this.isCleanedUp) return false;
    const permission = action === "shareApp" ? "access.manage" : "publish.manage";
    const granted =
      this.authorization.allowsPermission(permission) ||
      (action === "shareApp" && this.authorization.allowsPermission("app.share"));
    return (
      granted &&
      (!this.isRemote ||
        allowsHostCapability(this.daemonConfigStore.get().features?.remoteAccess, action, "owner"))
    );
  }

  private async handleHostWakeGrantRequest(
    request: Extract<SessionInboundMessage, { type: "host.wake.grant.request" }>,
  ): Promise<void> {
    const result = this.hostWake?.grant(this.principalId ?? "") ?? {
      ok: false as const,
      code: "WAKE_UNAVAILABLE" as const,
    };
    this.emit({
      type: "host.wake.grant.response",
      payload: {
        requestId: request.requestId,
        ok: result.ok,
        code: result.ok ? null : result.code,
        grant: result.ok
          ? { allowed: result.grant.allowed, targets: [...result.grant.targets] }
          : null,
      },
    });
  }

  /**
   * Only the local owner may report the host's OS lock state. A paired/external
   * session is ignored so it can neither fake "unlocked" to bypass the refusal nor
   * fake "locked" to deny local service.
   */
  private handleHostLockState(msg: { locked: boolean; observedAt?: number }): void {
    if (this.isRemote) return;
    this.lockedHost?.observe(
      msg.observedAt === undefined
        ? { locked: msg.locked }
        : { locked: msg.locked, observedAt: msg.observedAt },
    );
    this.wholeDesktop.hostLockChanged();
  }

  /**
   * Runs the host-owned locked-host gate and converts its refusal into the wire
   * denial code. Returns whether the resulting agent must be unattended.
   */
  private admitLockedHostPrompt(): boolean {
    if (!this.lockedHost) return false;
    try {
      return this.lockedHost.admitRemotePrompt(this.isRemote).unattended;
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      if (typeof code === "string" && error instanceof Error) {
        throw new SessionRequestError(code, error.message);
      }
      throw error;
    }
  }

  private dispatchHostAppsMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type !== "host.apps.list.request") return undefined;
    return this.handleHostAppsListRequest(msg);
  }

  private async handleHostAppsListRequest(
    msg: Extract<SessionInboundMessage, { type: "host.apps.list.request" }>,
  ): Promise<void> {
    const catalog = await readHostAppsCatalog();
    this.emit({
      type: "host.apps.list.response",
      payload: {
        requestId: msg.requestId,
        supported: catalog.supported,
        ...(catalog.reason ? { reason: catalog.reason } : {}),
        apps: catalog.apps,
      },
    });
  }

  private dispatchHostServiceMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    return this.dispatchHostServiceCore(msg) ?? this.dispatchHostServiceExtensions(msg);
  }

  private dispatchHostServiceCore(msg: SessionInboundMessage): Promise<void> | undefined {
    return this.dispatchHostServiceRuntime(msg) ?? this.dispatchHostServiceData(msg);
  }

  private dispatchHostServiceRuntime(msg: SessionInboundMessage): Promise<void> | undefined {
    return (
      this.dispatchTerminalMessage(msg) ??
      this.dispatchScheduleMessage(msg) ??
      this.dispatchWorkspaceEnvironmentsMessage(msg) ??
      this.dispatchTemporaryContainerMessage(msg) ??
      this.dispatchSidebarSyncMessage(msg) ??
      this.dispatchProviderInstallMessage(msg) ??
      this.slackAgentSession(msg) ??
      this.skillProposalsSession(msg) ??
      this.channelAgentSession(msg) ??
      this.a2aSession(msg) ??
      this.externalBotsSession(msg)
    );
  }

  private dispatchHostServiceData(msg: SessionInboundMessage): Promise<void> | undefined {
    return (
      this.dispatchShareMessage(msg) ??
      this.dispatchMediaRelayMessage(msg) ??
      this.dispatchStreamMessage(msg) ??
      this.dispatchAgentAssistanceMessage(msg) ??
      this.connectedBuildSession?.dispatch(msg) ??
      this.nativeDevelopmentSession?.dispatch(msg) ??
      this.dispatchConfigurationPreflightMessage(msg) ??
      this.dispatchProjectReviewMessage(msg) ??
      this.dispatchProviderKeysMessage(msg) ??
      this.credentialPoolPort.dispatch(msg) ??
      this.gitToolsSession(msg)
    );
  }

  private dispatchHostServiceExtensions(msg: SessionInboundMessage): Promise<void> | undefined {
    return (
      this.dispatchHostAppsMessage(msg) ??
      this.dispatchHostAccessMessage(msg) ??
      this.speechModelsSession.dispatch(msg)
    );
  }

  private dispatchWorkspaceLifecycleMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    return (
      this.dispatchWorkspaceStateMessage(msg) ??
      this.dispatchWorkspaceLabelMessage(msg) ??
      this.dispatchWorkspaceSetupMessage(msg) ??
      this.dispatchMetadataMessage(msg) ??
      this.dispatchWorkspaceAndProjectMessage(msg)
    );
  }

  private dispatchMetadataMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "agent.metadata.update.request":
        return this.handleAgentMetadataUpdateRequest(msg);
      case "workspace.metadata.update.request":
        return this.handleWorkspaceMetadataUpdateRequest(msg);
      default:
        return undefined;
    }
  }

  private dispatchAgentSetupMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type !== "agent.setup.scan.request") return undefined;
    return handleAgentSetupScan(msg, {
      allowed: () => this.allowsOwnerAccountTransfer(),
      emit: (message) => this.emit(message),
    });
  }

  private dispatchOrchestrationSkillsMessage(
    msg: SessionInboundMessage,
  ): Promise<void> | undefined {
    if (!this.orchestrationSkills || !msg.type.startsWith("agent.skills.")) return undefined;
    const skills = this.orchestrationSkills;
    const emitStatus = (
      type:
        | "agent.skills.get_status.response"
        | "agent.skills.reconcile.response"
        | "agent.skills.uninstall.response",
      requestId: string,
      operation: Promise<import("./orchestration-skills/index.js").SkillsSnapshot>,
    ) =>
      operation.then((status) => {
        this.emit({ type, payload: { requestId, ...status } });
        return undefined;
      });
    switch (msg.type) {
      case "agent.skills.import.preview.request":
      case "agent.skills.import.apply.request":
        return handleSetupImport(msg, {
          allowed: () => this.allowsOwnerAccountTransfer(),
          emit: (message) => this.emit(message),
          service: () =>
            createSetupImportService({
              resolveProject: (projectId) => resolveCatalogProject(this.projectRegistry, projectId),
              authorize: setupImportProjectAuthorizer({
                allowed: () => this.allowsOwnerAccountTransfer(),
                resolveProject: (projectId) =>
                  resolveCatalogProject(this.projectRegistry, projectId),
              }),
            }),
        });
      case "agent.skills.catalog.list.request":
        return (async () => {
          const projects = msg.includeProjectSkills
            ? await listCatalogProjects(this.projectRegistry)
            : [];
          const items = await skills.listCatalog(projects, msg.includeLibrary);
          this.emit({
            type: "agent.skills.catalog.list.response",
            payload: { requestId: msg.requestId, items },
          });
        })();
      case "agent.skills.catalog.read.request":
        return resolveCatalogProject(this.projectRegistry, msg.projectId)
          .then((project) => skills.readCatalog(msg.id, project))
          .then((detail) => {
            this.emit({
              type: "agent.skills.catalog.read.response",
              payload: { requestId: msg.requestId, detail },
            });
            return undefined;
          });
      case "agent.skills.catalog.save.request":
        return resolveCatalogProject(this.projectRegistry, msg.projectId)
          .then((project) => skills.saveCatalog(msg.id, msg.content, msg.expectedRevision, project))
          .then((result) => {
            this.emit({
              type: "agent.skills.catalog.save.response",
              payload: { requestId: msg.requestId, ...result },
            });
            return undefined;
          });
      case "agent.skills.catalog.install.request":
        return skills.installCatalog(msg.id).then((result) => {
          this.emit({
            type: "agent.skills.catalog.install.response",
            payload: { requestId: msg.requestId, ...result },
          });
          return undefined;
        });
      case "agent.skills.catalog.remove.request":
        return resolveCatalogProject(this.projectRegistry, msg.projectId)
          .then((project) => skills.removeCatalog(msg.id, msg.expectedRevision, project))
          .then((result) => {
            this.emit({
              type: "agent.skills.catalog.remove.response",
              payload: { requestId: msg.requestId, ...result },
            });
            return undefined;
          });
      case "agent.skills.get_status.request":
        return emitStatus(
          "agent.skills.get_status.response",
          msg.requestId,
          this.orchestrationSkills.getStatus(),
        );
      case "agent.skills.reconcile.request":
        return emitStatus(
          "agent.skills.reconcile.response",
          msg.requestId,
          this.orchestrationSkills.reconcile(),
        );
      case "agent.skills.uninstall.request":
        return emitStatus(
          "agent.skills.uninstall.response",
          msg.requestId,
          this.orchestrationSkills.uninstall(),
        );
      case "agent.skills.save_selection.request":
        return this.orchestrationSkills
          .saveSelection(msg.selection, msg.confirmedRemovals)
          .then((result) => {
            this.emit({
              type: "agent.skills.save_selection.response",
              payload: { requestId: msg.requestId, ...result },
            });
            return undefined;
          });
      case "agent.skills.import_legacy_selection.request":
        return this.orchestrationSkills
          .importLegacySelectionIfUnset(msg.selection)
          .then((result) => {
            this.emit({
              type: "agent.skills.import_legacy_selection.response",
              payload: { requestId: msg.requestId, ...result },
            });
            return undefined;
          });
      default:
        return undefined;
    }
  }

  private clientPluginCatalog() {
    const appVersion = this.delivery.currentSource
      ? (this.clientSources.get(this.delivery.currentSource)?.appVersion ?? null)
      : this.appVersion;
    const capabilities = this.supports(CLIENT_CAPS.pluginRequirementCapabilities)
      ? ["teams-storage-v1", "context-links-v1"]
      : [];
    if (
      this.supports(CLIENT_CAPS.pluginRequirementCapabilities) &&
      this.supports(CLIENT_CAPS.pluginDictationAudio)
    ) {
      capabilities.push("plugin-dictation-audio-v1");
    }
    if (
      this.supports(CLIENT_CAPS.pluginRequirementCapabilities) &&
      this.supports(CLIENT_CAPS.pluginTerminalAppearance)
    ) {
      capabilities.push("terminal-appearance-v1");
    }
    if (
      this.supports(CLIENT_CAPS.pluginRequirementCapabilities) &&
      this.supports(CLIENT_CAPS.pluginChords)
    ) {
      capabilities.push("chords-v1");
    }
    if (
      this.supports(CLIENT_CAPS.pluginRequirementCapabilities) &&
      this.supports(CLIENT_CAPS.pluginHostSidebar)
    ) {
      capabilities.push("host-sidebar-settings-v1");
    }
    if (
      this.supports(CLIENT_CAPS.pluginRequirementCapabilities) &&
      this.supports(CLIENT_CAPS.teamsPeople)
    ) {
      capabilities.push("teams-people-v1");
    }
    return compatiblePluginCatalog(this.pluginRuntime?.catalog() ?? [], appVersion, capabilities);
  }

  private assertClientPlugin(pluginId: string) {
    const plugin = this.pluginRuntime?.catalog().find((candidate) => candidate.id === pluginId);
    if (plugin && !this.clientPluginCatalog().some((candidate) => candidate.id === pluginId)) {
      throw new Error("PLUGIN_CLIENT_INCOMPATIBLE: Update this client to use the extension.");
    }
  }

  private requirePluginRuntime() {
    if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
    return this.pluginRuntime;
  }

  private dispatchPluginAction(
    type:
      | "plugin.reload.response"
      | "plugin.enable.response"
      | "plugin.disable.response"
      | "plugin.set_required.response",
    requestId: string,
    action: Promise<import("@getpaseo/protocol/messages").PluginListItem>,
  ): Promise<void> {
    return action.then((plugin) => {
      this.emit({ type, payload: { requestId, plugin } });
      return undefined;
    });
  }

  private dispatchPluginMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type === "plugin.list.request") {
      const runtime = this.pluginRuntime;
      return Promise.all([
        runtime?.listPlugins() ?? Promise.resolve([]),
        runtime?.listReinstallOffers?.() ?? Promise.resolve([] as string[]),
      ]).then(([plugins, reinstallOffers]) => {
        this.emit({
          type: "plugin.list.response",
          payload: {
            requestId: msg.requestId,
            plugins,
            ...(reinstallOffers.length > 0 ? { reinstallOffers } : {}),
          },
        });
        return undefined;
      });
    }
    if (msg.type === "plugin.logs.get.request") {
      const runtime = this.requirePluginRuntime();
      this.emit({
        type: "plugin.logs.get.response",
        payload: {
          requestId: msg.requestId,
          pluginId: msg.pluginId,
          entries: runtime.getLogs(msg.pluginId),
        },
      });
      return undefined;
    }
    if (msg.type === "plugin.reload.request") {
      return this.dispatchPluginAction(
        "plugin.reload.response",
        msg.requestId,
        this.requirePluginRuntime().reloadPlugin(msg.pluginId),
      );
    }
    if (msg.type === "plugin.enable.request") {
      return this.dispatchPluginAction(
        "plugin.enable.response",
        msg.requestId,
        this.requirePluginRuntime().enablePlugin(msg.pluginId),
      );
    }
    if (msg.type === "plugin.disable.request") {
      return this.dispatchPluginAction(
        "plugin.disable.response",
        msg.requestId,
        this.requirePluginRuntime().disablePlugin(msg.pluginId),
      );
    }
    if (msg.type === "plugin.set_required.request") {
      const runtime = this.requirePluginRuntime();
      if (!runtime.setPluginRequired) throw new Error("Plugin service is unavailable");
      return this.dispatchPluginAction(
        "plugin.set_required.response",
        msg.requestId,
        runtime.setPluginRequired(msg.pluginId, msg.required),
      );
    }
    if (msg.type === "plugin.trust.request") {
      if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
      return this.pluginRuntime.setPluginTrusted(msg.pluginId, msg.trusted).then((plugin) => {
        this.emit({
          type: "plugin.trust.response",
          payload: { requestId: msg.requestId, plugin },
        });
        return undefined;
      });
    }
    if (msg.type === "plugin.connected_accounts.set.request") {
      if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
      // The owner's choice only: a plugin's own session cannot make it.
      if (parsePluginClientId(this.clientId))
        throw new Error("Plugins cannot change connected account access");
      return this.pluginRuntime.setConnectedAccounts(msg.pluginId, msg.allowed).then((plugin) => {
        this.emit({
          type: "plugin.connected_accounts.set.response",
          payload: { requestId: msg.requestId, plugin },
        });
        return undefined;
      });
    }
    if (msg.type === "plugin.remove.request") {
      return this.requirePluginRuntime()
        .removePlugin(msg.pluginId)
        .then(() => {
          this.emit({ type: "plugin.remove.response", payload: { requestId: msg.requestId } });
          return undefined;
        });
    }
    if (msg.type === "plugin.catalog.get.request") {
      const cached = new Map(
        msg.cachedClientBundles?.map((entry) => [entry.id, entry.clientBundleHash]),
      );
      // A client that already holds a bundle with this hash is not sent it again.
      const plugins = this.clientPluginCatalog().map(({ clientBundle, ...plugin }) =>
        plugin.clientBundleHash !== undefined && cached.get(plugin.id) === plugin.clientBundleHash
          ? plugin
          : Object.assign(plugin, { clientBundle }),
      );
      this.emit({
        type: "plugin.catalog.get.response",
        payload: { requestId: msg.requestId, plugins },
      });
      return undefined;
    }
    return undefined;
  }

  private dispatchPluginRpcMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type === "plugin.rpc.invoke.request") {
      if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
      this.assertClientPlugin(msg.pluginId);
      return this.pluginRuntime
        .invokePluginRpc(msg.pluginId, msg.method, msg.input)
        .then((output) => this.replyPluginRpc(msg, output));
    }
    if (msg.type === "plugin.rpc.subscribe.request") return this.subscribePluginRpc(msg);
    return undefined;
  }

  /** A `Uint8Array` output is the binary form of `plugin.rpc.invoke.response`. */
  private async replyPluginRpc(
    request: Extract<SessionInboundMessage, { type: "plugin.rpc.invoke.request" }>,
    output: unknown,
  ): Promise<void> {
    const response: SessionOutboundMessage = {
      type: "plugin.rpc.invoke.response",
      payload: { requestId: request.requestId, output },
    };
    if (!(output instanceof Uint8Array)) {
      this.emit(response);
      return;
    }
    // The frame is the binary form of the response, so it needs the response's permission.
    if (!this.authorization.allowsOutbound(response)) return;
    if (!this.supports(CLIENT_CAPS.pluginBinaryPayloads) || this.onBinaryMessage === null)
      throw new Error(
        `Update Amble to receive the binary output of plugin RPC ${request.pluginId}.${request.method}`,
      );
    await this.emitBinaryReply(
      encodePluginOutputFrame(request.requestId, output),
      this.delivery.currentSource,
    );
  }

  private async subscribePluginRpc(
    request: Extract<SessionInboundMessage, { type: "plugin.rpc.subscribe.request" }>,
  ): Promise<void> {
    if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
    this.assertClientPlugin(request.pluginId);
    const subscription = this.pluginRuntime.subscribePluginRpc(
      request.pluginId,
      request.method,
      request.input,
    );
    const owner = this.delivery.begin("plugin-rpc", undefined, () => subscription.release());
    try {
      await subscription.ready;
    } catch (error) {
      await owner.release();
      throw error;
    }
    if (owner.signal.aborted) return;
    this.emit({
      type: "plugin.rpc.subscribe.response",
      payload: { requestId: request.requestId, subscriptionId: owner.responseId },
    });
    const close = (reason?: string) => {
      owner.emit({
        type: "plugin.rpc.closed",
        payload: {
          subscriptionId: owner.responseId,
          ...(reason === undefined ? {} : { error: reason }),
        },
      });
      void owner.release().catch(() => undefined);
    };
    subscription.attach({
      event: (event) => {
        const message: SessionOutboundMessage = {
          type: "plugin.rpc.event",
          payload: { subscriptionId: owner.responseId, event },
        };
        if (!(event instanceof Uint8Array)) {
          owner.emit(message);
          return;
        }
        if (!this.authorization.allowsOutbound(message)) return;
        if (this.onBinaryMessage === null) {
          subscription.release();
          close("This connection cannot carry binary plugin events");
          return;
        }
        owner.emitBinary(encodePluginEventFrame(owner.responseId, event));
      },
      closed: close,
    });
  }

  private dispatchPluginRegistryMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type === "plugin.registry.list.request") {
      if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
      return this.pluginRuntime.listRegistry().then((index) => {
        this.emit({
          type: "plugin.registry.list.response",
          payload: { requestId: msg.requestId, index },
        });
        return undefined;
      });
    }
    if (msg.type === "plugin.registry.get.request") {
      if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
      return this.pluginRuntime.getRegistryPlugin(msg.id).then((plugin) => {
        this.emit({
          type: "plugin.registry.get.response",
          payload: { requestId: msg.requestId, plugin },
        });
        return undefined;
      });
    }
    return undefined;
  }

  private dispatchPluginDirectoryMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type === "plugin.source.install.request") {
      const pluginRuntime = this.pluginRuntime;
      if (!pluginRuntime) throw new Error("Plugin service is unavailable");
      const source = msg.source;
      const install = async (): Promise<void> => {
        // A registry listing of an Amble add-on pins the release in the add-on's own repository.
        // Read the reviewed registry detail first; older hosts and cached bundles fall through to
        // the curated compatibility path below.
        if (/^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(source)) {
          // Only a failed lookup falls back. An install that fails is reported, never retried
          // along another path.
          const listing = await pluginRuntime.getRegistryPlugin(source).catch(() => null);
          const request = listing ? releaseDownloadFor(source, listing.artifact) : null;
          if (request) {
            const plugin = await installAddonDownload({
              request,
              plugins: pluginRuntime,
              home: this.paseoHome,
            });
            this.emit({
              type: "plugin.source.install.response",
              payload: { requestId: msg.requestId, plugin },
            });
            return;
          }
        }
        // An Amble-released package installs from its verified release download, like add-ons did.
        const release = getCuratedRelease(source);
        if (release) {
          const request = await resolveCuratedRelease(release);
          const plugin = await installAddonDownload({
            request,
            plugins: pluginRuntime,
            home: this.paseoHome,
          });
          this.emit({
            type: "plugin.source.install.response",
            payload: { requestId: msg.requestId, plugin },
          });
          return;
        }
        const plugin = await pluginRuntime.installSource({
          // COMPAT(plugin-source-path): accepted for v0.7 clients; remove after 2027-09-01.
          source: formatPluginSourceReference(msg.source, msg.pluginPath),
          ...(msg.id ? { id: msg.id } : {}),
          ...(msg.ref ? { ref: msg.ref } : {}),
          ...(msg.enabled === false ? { enabled: false } : {}),
        });
        this.emit({
          type: "plugin.source.install.response",
          payload: { requestId: msg.requestId, plugin },
        });
      };
      return install();
    }
    if (msg.type === "plugin.addon.install.request") {
      const pluginRuntime = this.pluginRuntime;
      if (!pluginRuntime) throw new Error("Plugin service is unavailable");
      return installAddonDownload({
        request: {
          id: msg.id,
          version: msg.version,
          url: msg.url,
          checksumsUrl: msg.checksumsUrl,
          sha256: msg.sha256,
        },
        plugins: pluginRuntime,
        home: this.paseoHome,
      }).then((plugin) => {
        this.emit({
          type: "plugin.addon.install.response",
          payload: { requestId: msg.requestId, plugin },
        });
        return undefined;
      });
    }
    if (msg.type === "plugin.source.status.request") {
      if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
      return this.pluginRuntime.statusSources(msg.pluginId).then((plugins) => {
        this.emit({
          type: "plugin.source.status.response",
          payload: { requestId: msg.requestId, plugins },
        });
        return undefined;
      });
    }
    if (msg.type === "plugin.source.install.preview.request") {
      if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
      return this.pluginRuntime
        .previewInstall({ source: msg.source, ref: msg.ref })
        .then((preview) => {
          this.emit({
            type: "plugin.source.install.preview.response",
            payload: { requestId: msg.requestId, preview },
          });
          return undefined;
        });
    }
    if (msg.type === "plugin.source.update.preview.request") {
      if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
      return this.pluginRuntime
        .previewUpdates({ pluginId: msg.pluginId, target: msg.target })
        .then((plugins) => {
          this.emit({
            type: "plugin.source.update.preview.response",
            payload: { requestId: msg.requestId, plugins },
          });
          return undefined;
        });
    }
    if (msg.type === "plugin.source.update.apply.request") {
      if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
      return this.pluginRuntime.applyUpdates(msg.proposals).then((plugins) => {
        this.emit({
          type: "plugin.source.update.apply.response",
          payload: { requestId: msg.requestId, plugins },
        });
        return undefined;
      });
    }
    if (msg.type === "plugin.source.update.request") {
      if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
      return this.pluginRuntime.updateSources(msg.pluginId).then((plugins) => {
        this.emit({
          type: "plugin.source.update.response",
          payload: { requestId: msg.requestId, plugins },
        });
        return undefined;
      });
    }
    if (msg.type === "plugin.directory.install.request") {
      if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
      return this.pluginRuntime.installDirectory({ path: msg.path, id: msg.id }).then((plugin) => {
        this.emit({
          type: "plugin.directory.install.response",
          payload: { requestId: msg.requestId, plugin },
        });
        return undefined;
      });
    }
    if (msg.type === "plugin.directory.inspect.request") {
      if (!this.pluginRuntime) throw new Error("Plugin service is unavailable");
      return this.pluginRuntime.inspectDirectory(msg.path).then(({ id }) => {
        this.emit({
          type: "plugin.directory.inspect.response",
          payload: { requestId: msg.requestId, id },
        });
        return undefined;
      });
    }
    return this.dispatchPluginRegistryMessage(msg);
  }

  private subscribeToPluginChanges(
    pluginRuntime: SessionOptions["pluginRuntime"],
  ): (() => void) | null {
    if (!pluginRuntime) return null;
    const catalog = pluginRuntime.subscribe((pluginId) => {
      this.emit({ type: "status", payload: { status: "plugin_catalog_changed", pluginId } });
    });
    const settings = pluginRuntime.subscribeSettings?.((pluginId, settingsId) => {
      this.emit({
        type: "status",
        payload: { status: "plugin_settings_changed", pluginId, settingsId },
      });
    });
    return () => {
      catalog();
      settings?.();
    };
  }

  private dispatchVoiceAndControlMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "voice_audio_chunk":
      case "abort_request":
      case "audio_played":
      case "set_voice_mode":
      case "dictation_stream_start":
      case "dictation_stream_chunk":
      case "dictation_stream_finish":
      case "dictation_stream_cancel":
        return this.voiceSessions.handleMessage(msg);
      case "restart_server_request":
        return this.handleRestartServerRequest(msg.requestId, msg.reason, {
          keepTerminals: msg.killTerminals !== true,
        });
      case "shutdown_server_request":
        return this.handleShutdownServerRequest(msg.requestId, {
          keepTerminals: msg.keepTerminals === true,
        });
      case "client_heartbeat":
        this.handleClientHeartbeat(msg);
        return undefined;
      case "ping": {
        const now = Date.now();
        this.emit({
          type: "pong",
          payload: {
            requestId: msg.requestId,
            clientSentAt: msg.clientSentAt,
            serverReceivedAt: now,
            serverSentAt: now,
          },
        });
        return undefined;
      }
      default:
        return undefined;
    }
  }

  private dispatchAgentRewindMessage(
    msg: SessionInboundMessage,
    source?: object,
  ): Promise<void> | undefined {
    switch (msg.type) {
      case "agent.rewind.preview.request":
        return this.handleAgentRewindPreviewRequest(msg, source);
      case "agent.rewind.request":
        return this.handleAgentRewindRequest(msg, source);
      case "agent.provider.switch.request":
        return this.handleAgentProviderSwitchRequest(msg, source);
      default:
        return undefined;
    }
  }

  private dispatchAgentRelationshipMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "agent.detach.request":
        return this.handleDetachAgentRequest(msg.agentId, msg.requestId);
      default:
        return undefined;
    }
  }

  private dispatchAgentTimelineMessage(
    msg: SessionInboundMessage,
    source?: object,
  ): Promise<void> | undefined {
    switch (msg.type) {
      case "fetch_agent_timeline_request":
        return this.handleFetchAgentTimelineRequest(msg, source);
      case "agent.timeline.append.request":
        return this.handleAgentTimelineAppendRequest(msg);
      case "agent.timeline.search.request":
        return this.handleAgentTimelineSearchRequest(msg, source);
      case "agent.timeline.list_prompts.request":
        return this.handleAgentTimelineListPromptsRequest(msg, source);
      case "agent.prompts.history.request":
        return this.handleAgentPromptHistoryRequest(msg, source);
      case "agent.provider_subagents.list.request":
        return this.handleProviderSubagentListRequest(msg);
      case "agent.background_processes.request":
      case "agent.background_process.stop.request":
        return this.backgroundProcessSession.dispatch(msg, source);
      case "agent.unload.request":
        return this.handleUnloadAgentRequest(msg.agentId, msg.requestId);
      case "agent.provider_subagents.archive.request":
        return this.handleProviderSubagentArchiveRequest(msg);
      case "agent.background_work.list.request":
        return this.handleAgentBackgroundWorkListRequest(msg);
      case "agent.background_work.stop.request":
        return this.handleAgentBackgroundWorkStopRequest(msg);
      case "agent.queue.sync.request":
        return this.handleAgentQueueSyncRequest(msg, source);
      case "agent.archive.sync.request":
        return this.handleArchivedAgentHeadSyncRequest(msg, source);
      case "workspace.archive.sync.request":
        return this.handleArchivedWorkspaceHeadSyncRequest(msg, source);
      case "agent.queue.withdraw.request":
        return this.handleAgentQueueWithdrawRequest(msg);
      case "agent.queue.move.request":
        return this.handleAgentQueueMoveRequest(msg);
      case "agent.queue.promote.request":
        return this.handleAgentQueuePromoteRequest(msg);
      case "agent.queue.image.request":
        return this.handleAgentQueueImageRequest(msg);
      case "agent.provider_subagents.timeline.get.request":
        return this.handleProviderSubagentTimelineRequest(msg, source);
      case "session.events.set_subscription.request":
        return this.handleSetEventSubscriptionRequest(msg, source);
      case "agent.timeline.set_subscription.request":
        return this.handleAgentTimelineSubscription(msg, source);
      case "agent.fork_context.request":
        return this.handleAgentForkContextRequest(msg);
      default:
        return undefined;
    }
  }

  private handleSetEventSubscriptionRequest(
    msg: Extract<SessionInboundMessage, { type: "session.events.set_subscription.request" }>,
    source?: object,
  ): Promise<void> | undefined {
    const owner = this.delivery.begin("events", undefined, async (id) => {
      this.eventSubscriptions.delete(id);
      this.refreshObservationProducers();
      if (msg.events.includes("checkout_status_update"))
        await this.workspaceObservation.reconcileNow();
    });
    this.eventSubscriptions.set(owner.id, {
      owner,
      events: new Set(msg.events),
      notifications: msg.notifications === true,
    });
    this.emitForSource(
      {
        type: "session.events.set_subscription.response",
        payload: { requestId: msg.requestId, subscriptionId: owner.responseId },
      },
      source,
    );
    if (msg.events.includes("status.server_info")) this.onGitToolsReadinessChanged?.();
    this.refreshObservationProducers();
    if (!msg.events.includes("checkout_status_update")) return undefined;
    return this.workspaceObservation.reconcileNow().catch(async (error) => {
      await owner.release();
      throw error;
    });
  }

  private dispatchHubExecutionMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type === "hub.execution.agent.create.request") {
      return this.hubExecutionController?.createAgent(msg);
    }
    if (msg.type === "hub.execution.agent.validate.request") {
      return this.hubExecutionController?.validateAgent(msg);
    }
    if (msg.type === "hub.execution.control.request") {
      return this.hubExecutionController?.controlExecution(msg);
    }
    return undefined;
  }

  private dispatchCreationMessage(
    msg: SessionInboundMessage,
    source?: object,
  ): Promise<void> | undefined {
    switch (msg.type) {
      case "agent.create.request":
        return this.handleAgentCreation(msg, source);
      case "agent.orchestrate.request":
        return this.handleAgentCreation({ ...msg, type: "agent.create.request" }, source);
      case "creation.subscribe.request":
        return this.handleCreationSubscription(msg, source);
      case "workspace.create.request":
        return this.handleWorkspaceCreation(msg, source);
      default:
        return undefined;
    }
  }

  private dispatchAgentDiscoveryMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "fetch_agents_request":
        return this.handleFetchAgents(msg);
      case "fetch_agent_history_request":
        return this.handleFetchAgentHistory(msg);
      case "history.transcripts.search.request":
        return this.handleTranscriptSearch(msg);
      case "fetch_recent_provider_sessions_request":
        return this.handleFetchRecentProviderSessions(msg);
      case "fetch_agent_request":
        return this.handleFetchAgent(msg.agentId, msg.requestId);
      default:
        return undefined;
    }
  }

  private dispatchAgentLifecycleMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "delete_agent_request":
        return this.handleDeleteAgentRequest(msg.agentId, msg.requestId);
      case "archive_agent_request":
        return this.handleArchiveAgentRequest(msg.agentId, msg.requestId);
      case "agent.unarchive.request":
        return this.handleUnarchiveAgentRequest(msg.agentId, msg.requestId);
      case "close_items_request":
        return this.handleCloseItemsRequest(msg);
      case "update_agent_request":
        return this.handleUpdateAgentRequest(
          msg.agentId,
          msg.name,
          msg.labels,
          msg.requestId,
          msg.goalModeChange,
          msg.goalEdit,
        );
      case "project.rename.request":
        return this.handleProjectRenameRequest(msg.projectId, msg.customName, msg.requestId);
      case "project.icon.set.request":
        return this.handleProjectIconSetRequest(msg);
      case "send_agent_message_request":
        return this.handleSendAgentMessageRequest(msg);
      case "wait_for_finish_request":
        return this.handleWaitForFinish(msg.agentId, msg.requestId, msg.timeoutMs);
      case "create_agent_request":
        return this.handleCreateAgentRequest(msg);
      case "resume_agent_request":
        return this.handleResumeAgentRequest(msg);
      case "import_agent_request":
        return this.handleImportAgentRequest(msg);
      case "refresh_agent_request":
        return this.handleRefreshAgentRequest(msg);
      case "cancel_agent_request":
        return this.handleCancelAgentRequest(msg.agentId, msg.requestId);
      case "agent_permission_response":
        return this.handleAgentPermissionResponse(msg);
      case "clear_agent_attention":
        return this.handleClearAgentAttention(msg.agentId, msg.requestId);
      default:
        return undefined;
    }
  }

  // COMPAT(ambleAiRemoved): managed AI screening was removed 2026-11-17. Older apps still send the
  // consent request; answer it with a fixed, clear "unavailable" result instead of dropping it.
  private dispatchScreeningConsentMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type !== "managed.ai.screening.consent.request") return undefined;
    this.emit({
      type: "managed.ai.screening.consent.response",
      payload: { requestId: msg.requestId, state: null, error: "MANAGED_AI_SCREENING_UNAVAILABLE" },
    });
    return Promise.resolve();
  }

  private cloudCheckpoints: CloudCheckpointHostPort | undefined;
  private cloudRuntimeAdmission: SessionOptions["cloudRuntimeAdmission"];
  public setCloudRuntimeAdmission(gate: SessionOptions["cloudRuntimeAdmission"]): void {
    this.cloudRuntimeAdmission = gate;
  }

  public setCloudCheckpoints(port: CloudCheckpointHostPort | undefined): void {
    this.cloudCheckpoints = port;
  }

  // COMPAT(cloudCheckpointSafeReturn): retain through 2027-11-07.
  public allowsCloudCheckpointSafeReturn(): boolean {
    return this.cloudCheckpoints?.safeReturn === true && this.allowsCloudCheckpoints();
  }

  // COMPAT(cloudProjectSync): retain through 2027-11-07.
  public allowsCloudProjectSync(): boolean {
    return (
      this.cloudCheckpoints?.projectSync === true &&
      this.allowsCloudCheckpoints() &&
      this.allowsOwnerAccountTransfer()
    );
  }

  /** Checkpoints write into the workspace, so they need live write authority. */
  public allowsCloudCheckpoints(): boolean {
    return (
      !!this.cloudCheckpoints &&
      !this.isCleanedUp &&
      !this.viewerDesktop &&
      cloudPrincipalCurrent(this.isRemote, this.principalId, this.revalidatePrincipal) &&
      this.authorization.allowsPermission("workspace.write")
    );
  }

  private readonly cloudCheckpointContext: CloudCheckpointSessionContext = {
    requestSignal: () => this.delivery.requestSignal,
    port: () => this.cloudCheckpoints,
    allowsCheckpoints: () => this.allowsCloudCheckpoints(),
    allowsOwner: () => this.allowsOwnerAccountTransfer(),
    workspaceRegistry: () => this.workspaceRegistry,
    projectRegistry: () => this.projectRegistry,
    harnessSignal: () => this.harnessLifetime.signal,
    principalId: () => (this.isRemote && this.principalId ? this.principalId : "local-owner"),
    isCleanedUp: () => this.isCleanedUp,
    emit: (message) => this.emit(message),
  };

  private dispatchCloudCheckpointMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type !== "cloud.checkpoint.request") return undefined;
    return handleCloudCheckpointRequest(this.cloudCheckpointContext, msg);
  }

  private readonly taskBudgetContext: TaskBudgetSessionContext = {
    isCleanedUp: () => this.isCleanedUp,
    allowsWorkspaceWrite: () => this.authorization.allowsPermission("workspace.write"),
    agentManager: () => this.agentManager,
    emit: (message) => this.emit(message),
  };
  private readonly passwordManagersContext: PasswordManagersSessionContext = {
    allowsOwner: () => this.allowsOwnerAccountTransfer(),
    admin: () => this.agentManager.getPasswordManagersAdmin(),
    emit: (message) => this.emit(message),
  };

  private readonly apiKeysContext: ApiKeysSessionContext = {
    allowsOwner: () => this.allowsOwnerAccountTransfer(),
    admin: () => this.agentManager.getApiKeysAdmin(),
    emit: (message) => this.emit(message),
  };
  private readonly siteLoginsContext: SiteLoginsSessionContext = {
    allowsOwner: () => this.allowsOwnerAccountTransfer(),
    agentManager: () => this.agentManager,
    emit: (message) => this.emit(message),
  };
  private readonly checkoutVaultContext: CheckoutVaultSessionContext = {
    allowsOwner: () => this.allowsOwnerAccountTransfer(),
    agentManager: () => this.agentManager,
    emit: (message) => this.emit(message),
  };

  /** COMPAT(nativeReview): the feature was removed in 0.2.9; answer old apps instead of hanging. */
  private refuseNativeReview(
    msg: Extract<SessionInboundMessage, { type: "agent.native_review.request" }>,
  ): void {
    this.emit({
      type: "agent.native_review.response",
      payload: {
        requestId: msg.requestId,
        agentId: msg.agentId,
        supported: false,
        token: null,
        turnId: null,
        error: NATIVE_REVIEW_DIAGNOSTIC_CODES.UNAVAILABLE,
      },
    });
  }

  /** Task budgets and site sign-ins: owner operations backed by AgentManager. */
  private dispatchAgentOwnerMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "agent.task_budget.get.request":
      case "agent.task_budget.set.request":
        return handleTaskBudgetRequest(this.taskBudgetContext, msg);
      case "agent.native_review.request":
        return Promise.resolve(this.refuseNativeReview(msg));
      case "password_managers.manage.request":
        return handlePasswordManagersRequest(this.passwordManagersContext, msg);
      case "api_keys.manage.request":
        return handleApiKeysRequest(this.apiKeysContext, msg);
      case "site_logins.list.request":
      case "site_logins.forget.request":
        return handleSiteLoginsRequest(this.siteLoginsContext, msg);
      case "checkout_vault.list.request":
      case "checkout_vault.forget.request":
        return handleCheckoutVaultRequest(this.checkoutVaultContext, msg);
      default:
        return undefined;
    }
  }

  private canSetWorkerPermissionLevel(): boolean {
    return this.isOwnerClient() && !this.principalId?.startsWith("hub:");
  }

  private dispatchConfigMessage(
    msg: SessionInboundMessage,
    source?: object,
  ): Promise<void> | undefined {
    switch (msg.type) {
      case "approval.preapproved.request":
        return handlePreapprovedChatRequest(msg, {
          report: (agentId) => this.agentManager.preapprovedReport(agentId),
          set: (agentId, enabled) => this.agentManager.setPreapprovedOnly(agentId, enabled),
          emit: (message) => this.emit(message),
        });
      case "set_agent_mode_request":
        return this.agentConfigSession.handleSetAgentModeRequest(msg);
      case "set_agent_model_request":
        return this.agentConfigSession.handleSetAgentModelRequest(msg);
      case "set_agent_feature_request":
        return this.agentConfigSession.handleSetAgentFeatureRequest(msg);
      case "set_agent_thinking_request":
        return this.agentConfigSession.handleSetAgentThinkingRequest(msg);
      case "agent.config.apply.request":
        return this.agentConfigSession.handleAgentConfigApplyRequest(msg);
      case "agent.provider.continue.request":
        return this.agentConfigSession.handleAgentProviderContinueRequest(msg);
      case "get_daemon_config_request":
        this.emit({
          type: "get_daemon_config_response",
          payload: {
            requestId: msg.requestId,
            config: toWireDaemonConfig(this.daemonConfigStore.get()),
          },
        });
        return undefined;
      case "set_daemon_config_request":
        if (
          msg.config.orchestration?.workerPermissionLevel !== undefined &&
          !this.canSetWorkerPermissionLevel()
        )
          throw new Error("Only the computer owner can set orchestration permissions.");
        // The reviewed profile import carries its revision; the response gains the new revision
        // when the outbound projection decorates it for an owner.
        return (
          Object.hasOwn(msg.config, "sharedAgentProfilesImport")
            ? this.applySharedProfilesImport(msg.config)
            : this.patchDaemonConfig(msg.config)
        ).then((config) => {
          return this.emit({
            type: "set_daemon_config_response",
            payload: {
              requestId: msg.requestId,
              config: toWireDaemonConfig(config),
            },
          });
        });
      case "read_project_config_request":
        return this.projectConfigSession.handleReadProjectConfigRequest(msg);
      case "write_project_config_request":
        return this.projectConfigSession.handleWriteProjectConfigRequest(msg);
      default:
        return this.dispatchDaemonMessage(msg, source);
    }
  }

  private patchDaemonConfig(requested: MutableDaemonConfigPatch) {
    const apply = () =>
      patchDaemonConfigFromSettings(
        {
          get: () => this.daemonConfigStore.get(),
          patch: (patch) =>
            this.daemonConfigStore.patch(
              (current) => {
                assertNoExternalRequiredPluginMutation(current.plugins, patch.plugins);
                return patch;
              },
              () => this.canSetWorkerPermissionLevel(),
            ),
        },
        requested,
      );
    if (!requested.removeProviders?.length) return Promise.resolve(apply());
    return removeProvidersSafely(
      {
        paseoHome: this.paseoHome,
        providers: this.daemonConfigStore.get().providers,
        removing: requested.removeProviders,
        clientShowsDeletion: this.supports(CLIENT_CAPS.providerCopyRemoval),
        isInUse: async (id) =>
          this.agentManager.listAgents().some((agent) => agent.provider === id) ||
          (await this.agentStorage.listAll()).some((agent) => agent.provider === id),
      },
      apply,
    );
  }

  private dispatchDaemonMessage(
    msg: SessionInboundMessage,
    source?: object,
  ): Promise<void> | undefined {
    switch (msg.type) {
      case "daemon.get_status.request":
        return this.daemonSession.handleGetStatusRequest(
          msg,
          source && this.getSourceLocalEndpoint?.(source),
          { usesRelay: this.isSourceOnRelay?.(source) === true },
        );
      case "daemon.relay.set.request":
        return this.daemonSession.handleSetRelayRequest(msg, {
          usesRelay: this.isSourceOnRelay?.(source) === true,
        });
      case "daemon.tailscale.set.request":
        return this.daemonSession.handleSetTailscaleRequest(
          msg,
          source && this.getSourceLocalEndpoint?.(source),
        );
      case "daemon.clients.list.request":
        return this.daemonSession.handleListClientsRequest(msg, this.delivery);
      case "daemon.get_pairing_offer.request":
        return this.daemonSession.handleGetPairingOfferRequest(msg);
      case "daemon.config.reload.request":
        return this.daemonSession.handleConfigReloadRequest(msg);
      case "daemon.auth.password.set.request":
        return this.daemonSession.handleSetPasswordRequest(msg);
      case "hub.management.daemon.connect.request":
      case "hub.management.daemon.get_status.request":
      case "hub.management.daemon.disconnect.request":
      case "hub.management.daemon.permissions.update.request":
        return this.daemonSession.handleHubRelationshipRequest(msg);
      case "diagnostics.request":
        return this.daemonSession.handleDiagnosticsRequest(msg);
      case "daemon.update.request":
        return this.daemonSession.handleUpdateRequest(msg);
      default:
        return undefined;
    }
  }

  // eslint-disable-next-line complexity
  private dispatchCheckoutMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "diff.subscribe.request":
        return this.diffSession.subscribe(msg, this.delivery, (reply) => this.emit(reply));
      case "diff.unsubscribe.request":
        return this.delivery.release(msg.subscriptionId);
      case "checkout.file_status.subscribe.request":
        return this.checkoutSession.handleSubscribeFileStatusRequest(msg, this.delivery);
      case "checkout.file_status.unsubscribe.request":
        return this.checkoutSession.handleUnsubscribeFileStatusRequest(msg, this.delivery);
      case "checkout_status_request":
        return this.checkoutSession.handleStatusRequest(msg);
      case "checkout.commits.list.request":
        return this.checkoutSession.handleCommitsListRequest(msg);
      case "checkout.worktrees.list.request":
        return this.checkoutSession.handleWorktreesListRequest(msg);
      case "checkout.commits.file_diff.request":
        return this.checkoutSession.handleCommitFileDiffRequest(msg, this.delivery.requestSignal);
      case "validate_branch_request":
        return this.checkoutSession.handleValidateBranchRequest(msg);
      case "branch_suggestions_request":
        return this.checkoutSession.handleBranchSuggestionsRequest(msg);
      case "directory_suggestions_request":
        return this.handleDirectorySuggestionsRequest(msg);
      case "checkout.diff.get.request":
        return this.checkoutSession.handleReadDiffRequest(msg);
      case "subscribe_checkout_diff_request":
        return this.checkoutSession.handleSubscribeDiffRequest(msg, this.delivery);
      case "unsubscribe_checkout_diff_request":
        return this.checkoutSession.handleUnsubscribeDiffRequest(msg, this.delivery);
      case "checkout_switch_branch_request":
        return this.checkoutSession.handleCheckoutSwitchBranchRequest(msg);
      case "checkout.rename_branch.request":
        return this.checkoutSession.handleCheckoutRenameBranchRequest(msg);
      case "checkout_commit_request":
        return this.checkoutSession.handleCheckoutCommitRequest(msg);
      case "checkout_merge_request":
        return this.checkoutSession.handleCheckoutMergeRequest(msg);
      case "checkout_merge_from_base_request":
        return this.checkoutSession.handleCheckoutMergeFromBaseRequest(msg);
      case "checkout_pull_request":
        return this.checkoutSession.handleCheckoutPullRequest(msg);
      case "checkout_push_request":
        return this.checkoutSession.handleCheckoutPushRequest(msg);
      case "checkout.refresh.request":
        return this.checkoutSession.handleRefreshRequest(msg);
      case "checkout.discard_changes.request":
        return this.checkoutSession.handleCheckoutDiscardChangesRequest(msg);
      case "checkout_pr_create_request":
        return this.checkoutSession.handleCheckoutPrCreateRequest(msg);
      case "checkout_pr_merge_request":
        return this.checkoutSession.handleCheckoutPrMergeRequest(msg);
      case "checkout.forge.set_auto_merge.request":
      case "checkout.github.set_auto_merge.request":
        return this.checkoutSession.handleCheckoutForgeSetAutoMergeRequest(msg);
      case "checkout.forge.get_check_details.request":
      case "checkout.github.get_check_details.request":
        return this.checkoutSession.handleCheckoutForgeGetCheckDetailsRequest(msg);
      case "checkout_pr_status_request":
        return this.checkoutSession.handleCheckoutPrStatusRequest(msg);
      case "pull_request_timeline_request":
        return this.checkoutSession.handlePullRequestTimelineRequest(msg);
      case "forge.search.request":
      case "github_search_request":
        return this.checkoutSession.handleForgeSearchRequest(msg);
      case "stash_save_request":
        return this.checkoutSession.handleStashSaveRequest(msg);
      case "stash_pop_request":
        return this.checkoutSession.handleStashPopRequest(msg);
      case "stash_list_request":
        return this.checkoutSession.handleStashListRequest(msg);
      default:
        return undefined;
    }
  }

  private dispatchWorkspaceAndProjectMessage(
    msg: SessionInboundMessage,
  ): Promise<void> | undefined {
    switch (msg.type) {
      case "fetch_workspaces_request":
        return this.handleFetchWorkspacesRequest(msg);
      case "fetch_workspace_request":
        return this.handleFetchWorkspaceRequest(msg);
      case "project.list.request":
        return this.handleProjectListRequest(msg);
      case "project.suggestions.request":
        return this.handleProjectSuggestionsRequest(msg);
      case "paseo_worktree_list_request":
        return this.handlePaseoWorktreeListRequest(msg);
      case "paseo_worktree_archive_request":
        return this.handlePaseoWorktreeArchiveRequest(msg);
      case "list_managed_worktrees_request":
        return this.handleListManagedWorktreesRequest(msg);
      case "create_paseo_worktree_request":
        return this.handleCreatePaseoWorktreeRequest(msg);
      // COMPAT(desktopEditorBridge): added in v0.1.88, remove after 2026-12-03 once old clients no longer call daemon editor RPCs.
      case "list_available_editors_request":
        return this.handleLegacyListAvailableEditorsRequest(msg);
      case "open_in_editor_request":
        return this.handleLegacyOpenInEditorRequest(msg);
      case "open_project_request":
        return this.handleOpenProjectRequest(msg);
      case "project.add.request":
        return this.handleProjectAddRequest(msg);
      case "project.create_directory.request":
        return this.handleProjectCreateDirectoryRequest(msg);
      case "workspace.github.search_repositories.request":
        return this.handleWorkspaceGithubSearchRepositoriesRequest(msg);
      case "project.github.clone.request":
        return this.handleProjectGithubCloneRequest(msg);
      case "archive_workspace_request":
        return this.handleArchiveWorkspaceRequest(msg);
      case "project.remove.request":
        return this.handleProjectRemoveRequest(msg);
      case "workspace.title.set.request":
        return this.handleWorkspaceTitleSetRequest(msg.workspaceId, msg.title, msg.requestId);
      case "workspace.pin.set.request":
        return this.handleWorkspacePinSetRequest(msg.workspaceId, msg.pinned, msg.requestId);
      case "workspace.base_branch.set.request":
        return this.handleWorkspaceBaseBranchSetRequest(msg);
      default:
        return undefined;
    }
  }

  private dispatchWorkspaceSetupMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    if (msg.type === "workspace_setup_status_request") {
      return this.handleWorkspaceSetupStatusRequest(msg);
    }
    if (msg.type === "workspace.setup.run.request") {
      return this.handleWorkspaceSetupRunRequest(msg);
    }
    return undefined;
  }

  private dispatchWorkspaceLabelMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "workspace.label.list.request":
        return this.handleWorkspaceLabelList(msg);
      case "workspace.label.assignment.set.request":
        return this.handleWorkspaceLabelAssignment(msg);
      case "workspace.label.update.request":
        return this.handleWorkspaceLabelUpdate(msg);
      case "workspace.label.delete.request":
        return this.handleWorkspaceLabelDelete(msg);
      case "workspace.label.delete.inspect.request":
        return this.handleWorkspaceLabelDeleteInspection(msg);
      default:
        return undefined;
    }
  }

  private dispatchLanguageMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    return dispatchLanguageServiceMessage(this.languageServices, msg, {
      clientKey: this.languageClientKey,
      untrusted: (root) => isCheckoutUntrusted(this.workspaceRegistry, root),
      authorized: () => !this.isCleanedUp && this.authorization.allowsInbound(msg),
      reachesDaemonState: (cwd, relativePath) =>
        this.daemonState.reachesDaemonState({ cwd, relativePath }),
      emit: (response) => this.emit(response),
    });
  }

  private dispatchWorkspaceFileMessage(
    msg: SessionInboundMessage,
    source?: object,
  ): Promise<void> | undefined {
    switch (msg.type) {
      case "file_explorer_request":
        return this.workspaceFilesSession.handleFileExplorerRequest(msg, source);
      case "files.search.request":
        return this.workspaceFilesSession.handleFilesSearchRequest(msg, source);
      case "fs.file.subscribe.request":
        return this.workspaceFilesSession.handleFileSubscribeRequest(msg, this.delivery);
      case "fs.file.unsubscribe.request":
        return this.workspaceFilesSession.handleFileUnsubscribeRequest(msg, this.delivery);
      case "fs.file.import.request":
        return this.workspaceFilesSession.handleFileImportRequest(msg, source);
      case "fs.report.export.request":
        return this.workspaceFilesSession.handleReportExportRequest(msg, source);
      case "fs.file.write.request":
        return this.workspaceFilesSession.handleFileWriteRequest(msg);
      case "fs.entry.create.request":
        return this.workspaceFilesSession.handleFileEntryCreateRequest(msg);
      case "fs.entry.rename.request":
        return this.workspaceFilesSession.handleFileEntryRenameRequest(msg);
      case "fs.entry.duplicate.request":
        return this.workspaceFilesSession.handleFileEntryDuplicateRequest(msg);
      case "fs.entry.delete.request":
        return this.workspaceFilesSession.handleFileEntryDeleteRequest(msg);
      case "project_icon_request":
        return this.workspaceFilesSession.handleProjectIconRequest(msg);
      case "project.icon.get.request":
        return this.handleProjectIconGetRequest(msg.projectId, msg.requestId);
      case "fs.file.checkpoint.request":
        return this.workspaceFilesSession.handleFileCheckpointRequest(msg);
      case "file.download.request":
        return this.workspaceFilesSession.handleDownloadRequest(msg, this.delivery);
      case "file_download_token_request":
        return this.workspaceFilesSession.handleFileDownloadTokenRequest(
          msg,
          this.delivery.requestSignal,
        );
      case "file.upload.request":
        this.workspaceFilesSession.handleFileUploadRequest(
          msg,
          this.delivery,
          ...this.uploadTransferPolicy(msg.purpose),
        );
        return undefined;
      case "file.transfer.commit.request":
        return this.workspaceFilesSession.handleFileTransferCommit(msg, this.delivery);
      default:
        return undefined;
    }
  }

  private dispatchWorkspaceStateMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "workspace.recovery.inspect.request":
        return this.handleWorkspaceRecoveryInspectRequest(msg);
      case "workspace.archive.inspect.request":
        return this.handleWorkspaceArchiveInspectRequest(msg);
      case "workspace.archive.list.request":
        return this.handleWorkspaceArchiveListRequest(msg);
      case "workspace.recovery.restore.request":
        return this.handleWorkspaceRecoveryRestoreRequest(msg);
      case "workspace.archive.undo.request":
        return this.handleWorkspaceArchiveUndoRequest(msg);
      case "workspace.clear_attention.request":
        return this.handleWorkspaceClearAttentionRequest(msg);
      case "workspace.mark_unread.request":
        return this.handleWorkspaceMarkUnreadRequest(msg);
      case "agent.mark_unread.request":
        return this.handleAgentMarkUnreadRequest(msg);
      default:
        return undefined;
    }
  }

  /** The synchronous config view provider-account bookkeeping reads back in the same tick. */
  private providerConfigStore() {
    const store = this.daemonConfigStore;
    return {
      get: () => store.get(),
      patch: (patch: Parameters<typeof store.patchSync>[0]) => store.patchSync(patch),
    };
  }

  /** True when this session may manage the credential pool. */
  public allowsCredentialPool(): boolean {
    return this.credentialPoolPort.available();
  }

  private dispatchProviderKeysMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    return msg.type === "provider.keys.request" ? this.handleProviderKeysRequest(msg) : undefined;
  }

  /**
   * Account removal reads stored agents so an in-use account cannot be deleted;
   * every other operation executes directly against the provider connections.
   */
  private async handleProviderKeysRequest(
    msg: Extract<SessionInboundMessage, { type: "provider.keys.request" }>,
  ): Promise<void> {
    const stored = msg.operation === "remove-account" ? await this.agentStorage.listAll() : [];
    const connections = new ProviderConnections(this.providerConfigStore(), this.paseoHome, {
      isAccountInUse: (id) =>
        stored.some((agent) => agent.provider === id) ||
        this.agentManager.listAgents().some((agent) => agent.provider === id),
    });
    const result =
      msg.operation === "verify-account"
        ? await connections.verifyAccount(msg.id, {
            assertAuthorized: () => {
              if (!this.allowsOwnerAccountTransfer())
                throw new AccountTransferError("OWNER_ACCOUNT_DENIED");
            },
            checkAuth: () => this.providerCatalogSession.checkAccountAuth(msg.id),
            refresh: () =>
              this.providerCatalogSession.refreshAccountCatalog(
                msg.id,
                typeof (
                  this.daemonConfigStore.get().providers[msg.id]?.params as
                    | Record<string, unknown>
                    | undefined
                )?.ambleAccountTransferId === "string",
              ),
          })
        : connections.execute(msg);
    this.credentialPoolPort.providerKeysApplied(msg, result);
    this.emit({
      type: "provider.keys.response",
      payload: { requestId: msg.requestId, ...result },
    });
  }

  /** Live authority for provider setup, including the physical requesting source. */
  private authorizeProviderSetup(source?: object): boolean {
    if (this.isCleanedUp || this.viewerDesktop) return false;
    if (!this.authorization.allowsPermission("daemon.manage")) return false;
    if (source && !this.clientSources.has(source)) return false;
    if (this.isRemote) {
      // A cached grant is not enough: the paired principal must still hold the authority now.
      if (!this.principalId) return false;
      try {
        const current = this.revalidatePrincipal?.(this.principalId);
        return !!current && current.permissions.includes("daemon.manage");
      } catch {
        return false;
      }
    }
    return true;
  }

  private dispatchProviderMessage(
    msg: SessionInboundMessage,
    source?: object,
  ): Promise<void> | undefined {
    switch (msg.type) {
      case "get_provider_availability_request":
        return this.providerCatalogSession.handleGetProviderAvailabilityRequest(msg);
      case "provider_setup_request":
        return this.providerCatalogSession.handleProviderSetupRequest(msg, source);
      case "list_provider_models_request":
        return this.providerCatalogSession.handleListProviderModelsRequest(msg);
      case "list_provider_modes_request":
        return this.providerCatalogSession.handleListProviderModesRequest(msg);
      case "list_provider_features_request":
        return this.providerCatalogSession.handleListProviderFeaturesRequest(msg);
      case "provider.controls.list.request":
        return this.providerCatalogSession.handleProviderControlsListRequest(msg);
      case "list_available_providers_request":
        return this.providerCatalogSession.handleListAvailableProvidersRequest(msg);
      case "get_providers_snapshot_request":
        return this.providerCatalogSession.handleGetProvidersSnapshotRequest(msg);
      case "refresh_providers_snapshot_request":
        return this.providerCatalogSession.handleRefreshProvidersSnapshotRequest(msg);
      case "provider_diagnostic_request":
        return this.providerCatalogSession.handleProviderDiagnosticRequest(msg);
      case "provider.installation.inspect.request":
        return this.providerCatalogSession.handleInspectProviderInstallationRequest(msg);
      case "provider.installation.check_updates.request":
        return this.providerCatalogSession.handleCheckProviderUpdatesRequest(msg);
      case "provider.installation.update.request":
        return this.providerCatalogSession.handleUpdateProviderRequest(msg);
      case "provider.instance.secrets.set.request":
        return this.providerCatalogSession.handleProviderInstanceSecretsSetRequest(msg);
      case "provider.usage.list.request":
        return this.usageSession.handleLegacyList(msg);
      case "usage.list_reports.request":
        return this.usageSession.handleListReports(msg);
      case "daemon.get_computer_stats.request":
      case "daemon.get_reply_costs.request":
      case "usage.history.get.request":
      case "checkout.history.read.request":
      case "checkout.history.write.request":
        return handleSidebarAndHistoryRequest(msg, {
          paseoHome: this.paseoHome,
          listAgents: () => this.agentStorage.listAll(),
          emit: (message) => this.emit(message),
          workspaceDirectories: async () =>
            (await this.workspaceRegistry.listAll())
              .filter((workspace) => !workspace.archivedAt)
              .map((workspace) => workspace.cwd),
        });
      case "usage.reset.read.request":
      case "usage.reset.consume.request":
        return this.usageSession.handleReset(msg);
      case "agent.resolve_usage_report.request":
        return this.usageSession.handleResolveAgentReport(msg);
      case "localmodel.inspect.request":
        return this.localModelSession.handleInspectRequest(msg);
      case "localmodel.install.request":
        return this.localModelSession.handleInstallRequest(msg);
      case "localmodel.catalog.request":
        return this.localModelSession.handleCatalogRequest(msg);
      case "localmodel.recommendation.request":
        return this.localModelSession.handleRecommendationRequest(msg);
      case "localmodel.managed.request":
        return this.localModelSession.handleManagedRequest(msg);
      case "modelserver.discovery.request":
        return this.modelDiscoverySession.handleRequest(msg);
      case "aigateway.probe.request":
        return this.aiGatewaySession.handleProbeRequest(msg);
      case "lyre.routing.list.get.request":
      case "lyre.routing.list.save.request":
      case "lyre.routing.usage.get.request":
        return this.handleAmbleRouting(msg);
      default:
        return undefined;
    }
  }

  /**
   * Cloudflare Calls SFU signaling. Gated on `features.mediaRelay`; the daemon only answers when
   * the Calls gateway on the relay worker is reachable. Media never traverses this socket.
   */
  private mediaSessionId: string | null = null;
  private dispatchMediaRelayMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    const relay = this.mediaRelay;
    if (msg.type === "media.relay.get_config.request") {
      return (async () => {
        const config = relay
          ? await relay.getConfig()
          : { status: "unavailable" as const, reason: "MEDIA_RELAY_UNCONFIGURED" };
        this.emit({
          type: "media.relay.get_config.response",
          payload: { requestId: msg.requestId, ...config },
        });
      })();
    }
    if (msg.type === "media.relay.session.request") {
      return (async () => {
        const result = relay
          ? await relay.openSession({ sdp: msg.sdp, sessionId: msg.sessionId })
          : { status: "error" as const, reason: "MEDIA_RELAY_UNCONFIGURED" };
        if (result.status === "ok" && result.sessionId) this.mediaSessionId = result.sessionId;
        this.emit({
          type: "media.relay.session.response",
          payload: { requestId: msg.requestId, ...result },
        });
      })();
    }
    if (msg.type === "media.relay.trickle.request") {
      return (async () => {
        const accepted = relay
          ? await relay.trickle({ sessionId: msg.sessionId, candidate: msg.candidate })
          : false;
        this.emit({
          type: "media.relay.trickle.response",
          payload: { requestId: msg.requestId, accepted },
        });
      })();
    }
    if (msg.type === "media.relay.close.request") {
      const sessionId = this.mediaSessionId;
      this.mediaSessionId = null;
      return Promise.resolve(relay?.close(sessionId));
    }
    return undefined;
  }

  private dispatchTerminalMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "start_workspace_script_request":
        return this.handleStartWorkspaceScriptRequest(msg);
      case "workspace.script.list.request":
        return this.handleWorkspaceScriptListRequest(msg);
      case "workspace.script.execution.list.request":
        return this.handleWorkspaceScriptExecutionListRequest(msg);
      case "workspace.script.execution.get.request":
        return this.handleWorkspaceScriptExecutionGetRequest(msg);
      case "workspace.script.start.request":
        return this.handleWorkspaceScriptStartRequest(msg);
      case "workspace.script.stop.request":
        return this.handleWorkspaceScriptStopRequest(msg);
      case "workspace.script.keep-running.request":
        return this.handleWorkspaceScriptKeepRunningRequest(msg);
      case "workspace.script.tunnel.open.request":
        return this.handleWorkspaceScriptTunnelOpenRequest(msg);
      case "workspace.script.tunnel.close.request":
        return this.handleWorkspaceScriptTunnelCloseRequest(msg);
      default:
        return this.terminalController.dispatch(msg, this.delivery);
    }
  }

  private dispatchScheduleMessage(msg: SessionInboundMessage): Promise<void> | undefined {
    switch (msg.type) {
      case "schedule/create":
        return this.scheduleSession.handleScheduleCreateRequest(msg);
      case "schedule/list":
        return this.scheduleSession.handleScheduleListRequest(msg);
      case "schedule/inspect":
        return this.scheduleSession.handleScheduleInspectRequest(msg);
      case "schedule/logs":
        return this.scheduleSession.handleScheduleLogsRequest(msg);
      case "schedule/resend_notice":
        return this.scheduleSession.handleScheduleResendNoticeRequest(msg);
      case "schedule/pause":
        return this.scheduleSession.handleSchedulePauseRequest(msg);
      case "schedule/resume":
        return this.scheduleSession.handleScheduleResumeRequest(msg);
      case "schedule/delete":
        return this.scheduleSession.handleScheduleDeleteRequest(msg);
      case "schedule/run-once":
        return this.scheduleSession.handleScheduleRunOnceRequest(msg);
      case "schedule/cancel-run":
        return this.scheduleSession.handleScheduleCancelRunRequest(msg);
      case "schedule/update":
        return this.scheduleSession.handleScheduleUpdateRequest(msg);
      default:
        return undefined;
    }
  }

  private async dispatchMiscMessage(msg: SessionInboundMessage): Promise<void> {
    const publish = this.dispatchPublishMessage(msg);
    if (publish) {
      await publish;
      return;
    }
    switch (msg.type) {
      case "list_commands_request":
        await this.handleListCommandsRequest(msg);
        return;
      case "register_push_token":
        this.handleRegisterPushToken(
          msg.token,
          msg.preferences,
          msg.workspaceNotificationMutes,
          msg.notificationMode,
          msg.appBadge,
          msg.notificationSound,
          msg.voipToken,
          msg.agentNotificationMutes,
        );
        return;
      case "push.unregister.request":
        this.pushNotifications.revoke(msg.token);
        if (this.currentClientMetadata().pushToken?.trim() === msg.token.trim()) {
          this.currentClientMetadata().pushToken = null;
        }
        // The PushKit token belongs to the same registration; revoke it with the push token.
        if (this.currentClientMetadata().voipToken) {
          this.voipRing?.revoke(this.currentClientMetadata().voipToken);
          this.currentClientMetadata().voipToken = null;
        }
        this.emit({
          type: "push.unregister.response",
          payload: { requestId: msg.requestId },
        });
        return;
      case "network.tunnel.create_ticket.request": {
        if (!this.createNetworkTunnelTicket) {
          throw new Error("Network tunnel is not available on this session");
        }
        const issued = this.createNetworkTunnelTicket(this.getPermissions());
        this.emit({
          type: "network.tunnel.create_ticket.response",
          payload: {
            requestId: msg.requestId,
            ticket: issued.ticket,
            expiresAtMs: issued.expiresAtMs,
          },
        });
        return;
      }
    }
  }

  public resetPeakInflight(): void {
    this.peakInflightRequests = this.inflightRequests;
  }

  public getSessionId(): string {
    return this.sessionId;
  }

  public async handleBinaryFrame(
    binaryFrame: Exclude<BinaryFrame, { kind: "plugin" }>,
    source: object,
  ): Promise<void> {
    // A limited device sends binary frames only to type into a terminal it was given.
    const toggles = this.authorization.deviceToggles();
    if (toggles && !(binaryFrame.kind === "terminal" && toggles.has("terminal"))) return;
    if (binaryFrame.kind === "host_route") {
      this.connectedHostSession?.binary(binaryFrame.frame, source);
      return;
    }
    if (!this.authorization.allowsPermission("workspace.write")) {
      return;
    }
    if (binaryFrame.kind === "file_transfer") {
      await this.workspaceFilesSession.handleFileTransferFrame(binaryFrame.frame, source);
      return;
    }
    if (binaryFrame.kind === "terminal") {
      this.terminalController.handleBinaryFrame(binaryFrame.frame, source);
    }
  }

  private async handleRestartServerRequest(
    requestId: string,
    reason: string | undefined,
    options: { keepTerminals: boolean },
  ): Promise<void> {
    const lifecycleReason = normalizeClientRestartRpcReason(reason);
    const payload: { status: string } & Record<string, unknown> = {
      status: "restart_requested",
      clientId: this.clientId,
    };
    if (reason && reason.trim().length > 0) {
      payload.reason = reason;
    }
    payload.requestId = requestId;

    this.sessionLogger.warn(
      { reason: lifecycleReason, keepTerminals: options.keepTerminals },
      "Restart requested via websocket",
    );
    this.emit({
      type: "status",
      payload,
    });

    this.emitLifecycleIntent({
      type: "restart",
      clientId: this.clientId,
      requestId,
      reason: lifecycleReason,
      keepTerminals: options.keepTerminals,
    });
  }

  private async handleShutdownServerRequest(
    requestId: string,
    options: { keepTerminals: boolean },
  ): Promise<void> {
    const reason = CLIENT_SHUTDOWN_RPC_REASON;
    this.sessionLogger.warn(
      { reason, keepTerminals: options.keepTerminals },
      "Shutdown requested via websocket",
    );
    this.emit({
      type: "status",
      payload: {
        status: "shutdown_requested",
        clientId: this.clientId,
        requestId,
      },
    });

    this.emitLifecycleIntent({
      type: "shutdown",
      clientId: this.clientId,
      requestId,
      reason,
      keepTerminals: options.keepTerminals,
    });
  }

  private emitLifecycleIntent(intent: SessionLifecycleIntent): void {
    if (!this.onLifecycleIntent) {
      return;
    }
    try {
      this.onLifecycleIntent(intent);
    } catch (error) {
      this.sessionLogger.error({ err: error, intent }, "Lifecycle intent handler failed");
    }
  }

  private applySharedProfilesImport(patch: MutableDaemonConfigPatch) {
    assertNoExternalRequiredPluginMutation(this.daemonConfigStore.get().plugins, patch.plugins);
    return this.sharedConfiguration.applyPatch(
      patch,
      this.authorization.allowsPermission("daemon.manage"),
    );
  }

  private async handleDeleteAgentRequest(agentId: string, requestId: string): Promise<void> {
    this.sessionLogger.info({ agentId }, `Deleting agent ${agentId} from registry`);

    const knownAgent =
      this.agentManager.getAgent(agentId) ?? (await this.agentStorage.get(agentId));
    // Deleting a Bot's canonical agent is a real removal. Archive and pause never reach this path.
    if (knownAgent && readBotAgentDescriptor(knownAgent.labels)?.dotId) {
      try {
        await this.scheduleService.deleteForAgent(agentId);
      } catch {
        // Keep the agent and report failure rather than claiming a removal that left schedules.
        throw new Error("AGENT_SCHEDULE_REMOVAL_FAILED");
      }
    }

    const preClosure = this.agentManager.capturePreClosureActiveState(agentId);
    const releaseTeardownGuard = this.agentManager.beginAgentArchive(agentId);

    // File-backed storage still needs an early delete fence before closeAgent().
    beginAgentDeleteIfSupported(this.agentStorage, agentId);

    try {
      try {
        await closeAgentCommand({ agentManager: this.agentManager }, agentId);
      } catch (error) {
        this.sessionLogger.warn(
          { err: error, agentId },
          `Failed to close agent ${agentId} during delete`,
        );
      }

      // Drain queued persistence from the just-closed agent before removing its
      // durable snapshot, otherwise an in-flight background write can recreate it.
      await this.agentManager.flush();

      // History goes before the record: if it cannot be removed, the request fails and the record
      // stays, so the user still sees the agent, can keep using it, and can delete it again.
      try {
        await this.agentManager.deleteAgentState(agentId);
      } catch (error) {
        abandonAgentDeleteIfSupported(this.agentStorage, agentId);
        throw error;
      }
      await this.agentStorage.remove(agentId);
      // Directory removal is daemon-wide; agent_deleted below stays a source-scoped RPC reply.
      if (knownAgent) {
        const title =
          "lifecycle" in knownAgent
            ? (knownAgent.config.title ?? null)
            : (knownAgent.title ?? null);
        await this.agentManager.notifyAgentRemoved(
          {
            id: knownAgent.id,
            workspaceId: knownAgent.workspaceId,
            internal: knownAgent.internal,
            title,
          },
          preClosure,
        );
      }
    } finally {
      releaseTeardownGuard();
    }
    await this.agentStorage.remove(agentId);
    // Directory removal is daemon-wide; agent_deleted below stays a source-scoped RPC reply.
    if (knownAgent) this.agentManager.notifyAgentRemoved(knownAgent);

    this.emit({
      type: "agent_deleted",
      payload: {
        agentId,
        requestId,
      },
    });
  }

  private async handleArchiveAgentRequest(agentId: string, requestId: string): Promise<void> {
    this.sessionLogger.info({ agentId }, `Archiving agent ${agentId}`);

    const { archivedAt } = await this.archiveAgentForClose(agentId);

    this.emit({
      type: "agent_archived",
      payload: {
        agentId,
        archivedAt,
        requestId,
      },
    });
  }

  private async archiveAgentForClose(
    agentId: string,
    options?: { emitWorkspaceUpdate?: boolean },
  ): Promise<{ agentId: string; archivedAt: string; workspaceId: string | null }> {
    const { archivedAt, record: archivedRecord } = await archiveAgentCommand(
      {
        agentManager: this.agentManager,
        agentStorage: this.agentStorage,
        logger: this.sessionLogger,
      },
      agentId,
    );

    let workspaceId = archivedRecord?.workspaceId ?? null;
    if (archivedRecord && this.agentUpdates.hasSubscription()) {
      const payload = await this.agentUpdates.emitStoredRecord(archivedRecord);
      workspaceId = payload?.workspaceId ?? workspaceId;
    }
    if (options?.emitWorkspaceUpdate !== false && workspaceId) {
      await this.emitWorkspaceUpdateForWorkspaceId(workspaceId);
    }

    return { agentId, archivedAt, workspaceId };
  }

  private async handleUnarchiveAgentRequest(agentId: string, requestId: string): Promise<void> {
    this.sessionLogger.info({ agentId, requestId }, `Unarchiving agent ${agentId}`);

    try {
      const preRecord = await this.agentStorage.get(agentId);
      const preLiveAgent = this.agentManager.getAgent(agentId);
      if ((!preRecord && !preLiveAgent) || preLiveAgent?.internal || preRecord?.internal) {
        throw new Error(`Unknown agent '${agentId}'`);
      }

      await unarchiveAgentState(this.agentStorage, this.agentManager, agentId);
      const record = await this.agentStorage.get(agentId);
      const liveAgent = this.agentManager.getAgent(agentId);
      if ((!record && !liveAgent) || liveAgent?.internal || record?.internal) {
        throw new Error(`Unknown agent '${agentId}'`);
      }
      if (record && !record.internal) {
        // Wait for any queued agent_update (including from a concurrent unarchive) so
        // agent.unarchive.response lands after the upsert.
        await this.agentUpdates.flushAgentUpdates(agentId);
      }

      this.emit({
        type: "agent.unarchive.response",
        payload: {
          requestId,
          agentId,
          error: null,
        },
      });
    } catch (error) {
      const message = getErrorMessageOr(error, "Failed to unarchive agent");
      this.sessionLogger.error({ err: error, agentId, requestId }, "Failed to unarchive agent");
      this.emit({
        type: "agent.unarchive.response",
        payload: {
          requestId,
          agentId,
          error: message,
        },
      });
    }
  }

  private async handleDetachAgentRequest(agentId: string, requestId: string): Promise<void> {
    this.sessionLogger.info({ agentId, requestId }, "Detaching agent from parent");

    try {
      const result = await detachAgentCommand({ agentManager: this.agentManager }, agentId);
      const affectedWorkspaceIds = new Set<string>();

      if (!result.live) {
        const payload = await this.agentUpdates.emitStoredRecord(result.record);
        if (payload?.workspaceId) {
          affectedWorkspaceIds.add(payload.workspaceId);
        }
      } else if (result.record.workspaceId) {
        affectedWorkspaceIds.add(result.record.workspaceId);
      }

      if (result.previousParentAgentId) {
        const rootWorkspaceId = await this.resolveDelegationRootWorkspaceId(
          result.previousParentAgentId,
        );
        if (rootWorkspaceId) {
          affectedWorkspaceIds.add(rootWorkspaceId);
        }
      }

      await this.emitWorkspaceUpdatesForWorkspaceIds(affectedWorkspaceIds);

      this.emit({
        type: "agent.detach.response",
        payload: {
          requestId,
          agentId,
          accepted: true,
          error: null,
        },
      });
    } catch (error) {
      const message = getErrorMessageOr(error, "Failed to detach agent");
      this.sessionLogger.error({ err: error, agentId, requestId }, "Failed to detach agent");
      this.emit({
        type: "agent.detach.response",
        payload: {
          requestId,
          agentId,
          accepted: false,
          error: message,
        },
      });
    }
  }

  private async handleCloseItemsRequest(msg: CloseItemsRequest): Promise<void> {
    const CLOSE_ITEMS_CONCURRENCY = 5;
    const agentIds = msg.agentIds;
    const limit = pLimit(CLOSE_ITEMS_CONCURRENCY);
    const targetWorkspaceIds = new Set<string>();
    await Promise.all(
      agentIds.map(async (agentId) => {
        const workspaceId =
          this.agentManager.getAgent(agentId)?.workspaceId ??
          (await this.agentStorage.get(agentId).catch(() => null))?.workspaceId ??
          null;
        if (workspaceId) {
          targetWorkspaceIds.add(workspaceId);
        }
      }),
    );

    let archiveResults: Array<
      PromiseSettledResult<{ agentId: string; archivedAt: string; workspaceId: string | null }>
    > = [];

    await this.withCoalescedWorkspaceUpdates(
      targetWorkspaceIds,
      agentIds,
      async (affectedWorkspaceIds) => {
        archiveResults = await Promise.allSettled(
          agentIds.map((agentId) =>
            limit(async () => {
              const result = await this.archiveAgentForClose(agentId, {
                emitWorkspaceUpdate: false,
              });
              if (result.workspaceId) {
                affectedWorkspaceIds.add(result.workspaceId);
              }
              return result;
            }),
          ),
        );
      },
    );

    const agents: Array<{ agentId: string; archivedAt: string }> = [];
    const failedAgents: Array<{ agentId: string; error: string }> = [];
    for (let i = 0; i < archiveResults.length; i += 1) {
      const result = archiveResults[i];
      if (result.status === "fulfilled") {
        agents.push({ agentId: result.value.agentId, archivedAt: result.value.archivedAt });
      } else {
        const agentId = agentIds[i];
        const error = getErrorMessageOr(result.reason, "Failed to archive agent");
        this.sessionLogger.warn(
          { err: result.reason, agentId, requestId: msg.requestId },
          "Failed to archive agent during close_items batch",
        );
        failedAgents.push({ agentId, error });
      }
    }

    const terminals = [];
    for (const terminalId of msg.terminalIds) {
      try {
        terminals.push(this.terminalController.killTerminalForClose(terminalId));
      } catch (error) {
        this.sessionLogger.warn(
          { err: error, terminalId, requestId: msg.requestId },
          "Failed to kill terminal during close_items batch",
        );
        terminals.push({
          terminalId,
          success: false,
        });
      }
    }

    this.emit({
      type: "close_items_response",
      payload: {
        agents,
        ...(failedAgents.length > 0 ? { failedAgents } : {}),
        terminals,
        requestId: msg.requestId,
      },
    });
  }

  private async unarchiveAgentByHandle(handle: AgentPersistenceHandle): Promise<{
    record: StoredAgentRecord;
    didUnarchive: boolean;
    originalArchivedAt: string | null;
  } | null> {
    const records = await this.agentStorage.listByProviderSession(
      handle.provider,
      handle.sessionId,
    );
    const matched = records.reduce<StoredAgentRecord | null>((latest, candidate) => {
      if (!latest) {
        return candidate;
      }
      const updatedDelta =
        Date.parse(resolveStoredAgentUpdatedAt(candidate)) -
        Date.parse(resolveStoredAgentUpdatedAt(latest));
      if (updatedDelta !== 0) {
        return updatedDelta > 0 ? candidate : latest;
      }
      return Date.parse(candidate.createdAt) > Date.parse(latest.createdAt) ? candidate : latest;
    }, null);
    if (!matched) {
      return null;
    }
    const didUnarchive = await unarchiveAgentState(
      this.agentStorage,
      this.agentManager,
      matched.id,
    );
    return {
      record: matched,
      didUnarchive,
      originalArchivedAt: matched.archivedAt ?? null,
    };
  }

  private async handleUpdateAgentRequest(
    agentId: string,
    name: string | undefined,
    labels: Record<string, string> | undefined,
    requestId: string,
    goalModeChange?: import("@getpaseo/protocol/agent-goal").AgentGoalModeChange,
    goalEdit?: import("@getpaseo/protocol/agent-goal").AgentGoalEdit,
  ): Promise<void> {
    const requestSignal = this.delivery.requestSignal;
    this.sessionLogger.info(
      {
        agentId,
        requestId,
        hasName: typeof name === "string",
        labelCount: labels ? Object.keys(labels).length : 0,
      },
      "session: update_agent_request",
    );

    try {
      const result = await updateAgentCommand(
        { agentManager: this.agentManager },
        {
          agentId,
          name,
          labels,
          goalModeChange,
          goalEdit,
          assertCanChangeGoalMode:
            goalModeChange || goalEdit
              ? async () => {
                  if (
                    !this.authorization.allowsPermission("workspace.write") ||
                    requestSignal.aborted ||
                    this.isCleanedUp
                  )
                    throw new Error("AGENT_GOAL_UNAVAILABLE");
                }
              : undefined,
        },
      );

      if (!result.accepted) {
        this.emit({
          type: "update_agent_response",
          payload: {
            requestId,
            agentId,
            accepted: false,
            error: result.error,
          },
        });
        return;
      }

      this.emit({
        type: "update_agent_response",
        payload: { requestId, agentId, accepted: true, error: null },
      });
    } catch (error) {
      if (goalModeChange || goalEdit) {
        const message = error instanceof Error ? error.message : "";
        const code = [
          "AGENT_GOAL_CHANGED",
          "AGENT_GOAL_UNAVAILABLE",
          "AGENT_GOAL_MODE_UNSUPPORTED",
          "AGENT_GOAL_MODE_BUSY",
          "AGENT_GOAL_EDIT_UNSUPPORTED",
          "AGENT_GOAL_INVALID_OBJECTIVE",
          "AGENT_GOAL_ALREADY_COMPLETE",
        ].includes(message)
          ? message
          : goalEdit
            ? "AGENT_GOAL_EDIT_FAILED"
            : "AGENT_GOAL_MODE_FAILED";
        this.emit({
          type: "update_agent_response",
          payload: { requestId, agentId, accepted: false, error: code },
        });
        return;
      }
      this.sessionLogger.error(
        { err: error, agentId, requestId },
        "session: update_agent_request error",
      );
      this.emit({
        type: "activity_log",
        payload: {
          id: uuidv4(),
          timestamp: new Date(),
          type: "error",
          content: `Failed to update agent: ${getErrorMessage(error)}`,
        },
      });
      this.emit({
        type: "update_agent_response",
        payload: {
          requestId,
          agentId,
          accepted: false,
          error: getErrorMessageOr(error, "Failed to update agent"),
        },
      });
    }
  }

  private async handleProjectRenameRequest(
    projectId: string,
    customName: string | null,
    requestId: string,
  ): Promise<void> {
    this.sessionLogger.info(
      { projectId, requestId, hasCustomName: typeof customName === "string" },
      "session: project.rename.request",
    );

    try {
      const existing = await this.projectRegistry.get(projectId);
      if (!existing || isBotsHomeProject(this.paseoHome, existing)) {
        this.emit({
          type: "project.rename.response",
          payload: {
            requestId,
            projectId,
            accepted: false,
            customName: null,
            error: "Project not found",
          },
        });
        return;
      }

      const trimmed = customName?.trim() ?? "";
      const nextCustomName = trimmed.length === 0 ? null : trimmed;

      const updated = {
        ...existing,
        customName: nextCustomName,
        updatedAt: new Date().toISOString(),
      };
      await this.projectRegistry.upsert(updated);

      this.emit({
        type: "project.rename.response",
        payload: {
          requestId,
          projectId,
          accepted: true,
          customName: nextCustomName,
          error: null,
        },
      });

      // Emit a project.update so clients that track the project as an empty
      // project (no workspaces yet) receive the resolved name immediately.
      await this.emitProjectUpdate({ kind: "upsert", project: updated });

      // Re-emit descriptors for every workspace under this project so the new
      // resolved name lands in the UI immediately.
      const workspaces = await this.workspaceRegistry.listActive();
      const affectedWorkspaceIds = workspaces
        .filter((workspace) => workspace.projectId === existing.projectId)
        .map((workspace) => workspace.workspaceId);
      if (affectedWorkspaceIds.length > 0) {
        await this.emitWorkspaceUpdatesForWorkspaceIds(affectedWorkspaceIds);
      }
    } catch (error) {
      this.sessionLogger.error(
        { err: error, projectId, requestId },
        "session: project.rename.request error",
      );
      this.emit({
        type: "activity_log",
        payload: {
          id: uuidv4(),
          timestamp: new Date(),
          type: "error",
          content: `Failed to rename project: ${getErrorMessage(error)}`,
        },
      });
      this.emit({
        type: "project.rename.response",
        payload: {
          requestId,
          projectId,
          accepted: false,
          customName: null,
          error: getErrorMessageOr(error, "Failed to rename project"),
        },
      });
    }
  }

  private async handleProjectIconSetRequest(
    request: Extract<SessionInboundMessage, { type: "project.icon.set.request" }>,
  ): Promise<void> {
    const { projectId, requestId } = request;
    try {
      const updated = await this.projectIconStore.setCustomIcon({
        projectId,
        source: request.source,
        projects: this.projectRegistry,
      });

      this.emit({
        type: "project.icon.set.response",
        payload: { requestId, projectId, accepted: true, error: null },
      });
      await this.emitProjectUpdate({ kind: "upsert", project: updated });

      const affectedWorkspaceIds = (await this.workspaceRegistry.listActive())
        .filter((workspace) => workspace.projectId === projectId)
        .map((workspace) => workspace.workspaceId);
      if (affectedWorkspaceIds.length > 0) {
        await this.emitWorkspaceUpdatesForWorkspaceIds(affectedWorkspaceIds);
      }
    } catch (error) {
      this.emit({
        type: "project.icon.set.response",
        payload: {
          requestId,
          projectId,
          accepted: false,
          error: getErrorMessageOr(error, "Failed to update project icon"),
        },
      });
    }
  }

  private async handleProjectIconGetRequest(projectId: string, requestId: string): Promise<void> {
    try {
      const project = await this.projectRegistry.get(projectId);
      if (!project) throw new Error("Project not found");

      const icon = await this.projectIcons.read(project);
      this.emit({
        type: "project.icon.get.response",
        payload: { projectId, icon, error: null, requestId },
      });
    } catch (error) {
      this.emit({
        type: "project.icon.get.response",
        payload: { projectId, icon: null, error: getErrorMessage(error), requestId },
      });
    }
  }

  private async handleProjectRemoveRequest(
    request: Extract<SessionInboundMessage, { type: "project.remove.request" }>,
  ): Promise<void> {
    const { projectId, requestId } = request;
    const force = request.force === true;
    this.sessionLogger.info({ projectId, requestId, force }, "session: project.remove.request");

    let removedWorkspaceIds: string[] = [];
    try {
      await assertNotBotsHomeProject(this.paseoHome, this.projectRegistry, projectId);
      const project = await this.projectRegistry.get(projectId);
      const resolvedProjectId = project?.projectId ?? projectId;
      const projectWorkspaces = (await this.workspaceRegistry.listActive()).filter(
        (workspace) => workspace.projectId === resolvedProjectId,
      );
      const activeWorkspaces = projectWorkspaces.filter((workspace) => !workspace.archivedAt);

      // COMPAT(workspaceArchiveWarnings): added in v0.22.0, remove after 2027-06-15 once client floor >= v0.22.0.
      // Clients without workspace_archive_warnings keep the legacy flow (records archived, directories untouched).
      if (!this.supports(CLIENT_CAPS.workspaceArchiveWarnings)) {
        await this.removeProjectLegacy({
          projectId,
          resolvedProjectId,
          projectWorkspaces,
          activeWorkspaceIds: activeWorkspaces.map((workspace) => workspace.workspaceId),
          removedWorkspaceIds,
          requestId,
        });
        return;
      }

      const archiveResult = await this.createWorkspaceArchive().archiveSet({
        workspaces: activeWorkspaces,
        force,
        requestId,
      });
      removedWorkspaceIds = archiveResult.archivedWorkspaceIds;

      if (archiveResult.status === "blocked") {
        this.emit({
          type: "project.remove.response",
          payload: {
            requestId,
            projectId,
            accepted: false,
            removedWorkspaceIds,
            error: formatArchiveWarningsSummary(
              archiveResult.blocked.flatMap((entry) => entry.warnings),
            ),
            blocked: archiveResult.blocked,
          },
        });
        return;
      }

      if (archiveResult.status === "directory_left_behind") {
        const { path: leftBehindPath, reason } = archiveResult.leftBehind;
        const message = `Couldn't delete ${leftBehindPath}: ${reason}. The project was kept.`;
        this.sessionLogger.warn(
          {
            projectId,
            requestId,
            workspaceId: archiveResult.leftBehind.workspaceId,
            path: leftBehindPath,
            reason,
          },
          "session: project.remove.request kept project after disposal left directory behind",
        );
        this.emit({
          type: "project.remove.response",
          payload: {
            requestId,
            projectId,
            accepted: false,
            removedWorkspaceIds,
            error: message,
          },
        });
        return;
      }

      if (archiveResult.status === "failed") {
        throw archiveResult.error;
      }

      await this.finalizeRemovedProject({
        projectId,
        resolvedProjectId,
        projectWorkspaces,
        removedWorkspaceIds,
      });

      this.emit({
        type: "project.remove.response",
        payload: {
          requestId,
          projectId,
          accepted: true,
          removedWorkspaceIds,
          error: null,
        },
      });
    } catch (error) {
      this.sessionLogger.error(
        { err: error, projectId, requestId },
        "session: project.remove.request error",
      );
      this.emit({
        type: "activity_log",
        payload: {
          id: uuidv4(),
          timestamp: new Date(),
          type: "error",
          content: `Failed to remove project: ${getErrorMessage(error)}`,
        },
      });
      this.emit({
        type: "project.remove.response",
        payload: {
          requestId,
          projectId,
          accepted: false,
          removedWorkspaceIds,
          error: getErrorMessageOr(error, "Failed to remove project"),
        },
      });
    }
  }

  // COMPAT(workspaceArchiveWarnings): added in v0.22.0, remove after 2027-06-15 once client floor >= v0.22.0.
  private async removeProjectLegacy(input: {
    projectId: string;
    resolvedProjectId: string;
    projectWorkspaces: readonly PersistedWorkspaceRecord[];
    activeWorkspaceIds: string[];
    removedWorkspaceIds: string[];
    requestId: string;
  }): Promise<void> {
    const {
      projectId,
      resolvedProjectId,
      projectWorkspaces,
      activeWorkspaceIds,
      removedWorkspaceIds,
      requestId,
    } = input;

    this.markWorkspaceArchiving(activeWorkspaceIds, new Date().toISOString());
    try {
      if (activeWorkspaceIds.length > 0) {
        await this.publishWorkspaceArchiveUpdates(activeWorkspaceIds);
      }
      for (const workspaceId of activeWorkspaceIds) {
        const archivedAt = new Date().toISOString();
        await archiveWorkspaceContents(
          {
            agentManager: this.agentManager,
            agentStorage: this.agentStorage,
            killTerminalsForWorkspace: (id) =>
              this.terminalController.killTerminalsForWorkspace(id),
            sessionLogger: this.sessionLogger,
          },
          workspaceId,
          archivedAt,
        );
        await this.archiveWorkspaceRecord(workspaceId, archivedAt);
        removedWorkspaceIds.push(workspaceId);
      }

      await this.finalizeRemovedProject({
        projectId,
        resolvedProjectId,
        projectWorkspaces,
        removedWorkspaceIds,
      });
    } finally {
      this.clearWorkspaceArchiving(activeWorkspaceIds);
      if (activeWorkspaceIds.length > 0) {
        await this.publishWorkspaceArchiveUpdates(activeWorkspaceIds);
      }
    }

    this.emit({
      type: "project.remove.response",
      payload: {
        requestId,
        projectId,
        accepted: true,
        removedWorkspaceIds,
        error: null,
      },
    });
  }

  private async finalizeRemovedProject(input: {
    projectId: string;
    resolvedProjectId: string;
    projectWorkspaces: readonly PersistedWorkspaceRecord[];
    removedWorkspaceIds: readonly string[];
  }): Promise<void> {
    const { projectId, resolvedProjectId, projectWorkspaces, removedWorkspaceIds } = input;
    await this.projectRegistry.remove(resolvedProjectId);
    await this.projectIconStore.removeCustomIcon(resolvedProjectId).catch((error) => {
      this.sessionLogger.warn(
        { err: error, projectId: resolvedProjectId },
        "Failed to clean up removed project icon",
      );
    });

    const updateIds =
      removedWorkspaceIds.length > 0
        ? removedWorkspaceIds
        : [projectWorkspaces[0]?.workspaceId ?? projectId];
    await this.emitWorkspaceUpdatesForWorkspaceIds(updateIds, { removedProjectId: projectId });
  }

  private async handleWorkspaceTitleSetRequest(
    workspaceId: string,
    title: string | null,
    requestId: string,
  ): Promise<void> {
    this.sessionLogger.info(
      { workspaceId, requestId, hasTitle: typeof title === "string" },
      "session: workspace.title.set.request",
    );

    try {
      const trimmed = title?.trim() ?? "";
      const nextTitle = trimmed.length === 0 ? null : trimmed;
      const updatedAt = new Date().toISOString();
      const updated = await this.workspaceRegistry.update(workspaceId, (existing) => ({
        ...existing,
        title: nextTitle,
        updatedAt,
      }));
      if (!updated) {
        this.emit({
          type: "workspace.title.set.response",
          payload: {
            requestId,
            workspaceId,
            accepted: false,
            title: null,
            error: "Workspace not found",
          },
        });
        return;
      }

      this.emit({
        type: "workspace.title.set.response",
        payload: {
          requestId,
          workspaceId,
          accepted: true,
          title: nextTitle,
          error: null,
        },
      });
    } catch (error) {
      this.sessionLogger.error(
        { err: error, workspaceId, requestId },
        "session: workspace.title.set.request error",
      );
      this.emit({
        type: "activity_log",
        payload: {
          id: uuidv4(),
          timestamp: new Date(),
          type: "error",
          content: `Failed to set workspace title: ${getErrorMessage(error)}`,
        },
      });
      this.emit({
        type: "workspace.title.set.response",
        payload: {
          requestId,
          workspaceId,
          accepted: false,
          title: null,
          error: getErrorMessageOr(error, "Failed to set workspace title"),
        },
      });
    }
  }

  private async handleAgentMetadataUpdateRequest(
    request: Extract<SessionInboundMessage, { type: "agent.metadata.update.request" }>,
  ): Promise<void> {
    const { agentId, patch, requestId } = request;
    this.sessionLogger.info({ agentId, requestId }, "session: agent.metadata.update.request");
    try {
      const metadata = await this.agentManager.setMetadata(agentId, patch);
      this.emit({
        type: "agent.metadata.update.response",
        payload: { requestId, agentId, accepted: true, metadata, error: null },
      });
    } catch (error) {
      this.sessionLogger.error(
        { err: error, agentId, requestId },
        "session: agent.metadata.update.request error",
      );
      this.emit({
        type: "agent.metadata.update.response",
        payload: {
          requestId,
          agentId,
          accepted: false,
          metadata: null,
          error: getErrorMessageOr(error, "Failed to update agent metadata"),
        },
      });
    }
  }

  private async handleWorkspaceMetadataUpdateRequest(
    request: Extract<SessionInboundMessage, { type: "workspace.metadata.update.request" }>,
  ): Promise<void> {
    const { workspaceId, patch, requestId } = request;
    this.sessionLogger.info(
      { workspaceId, requestId },
      "session: workspace.metadata.update.request",
    );
    const reject = (error: string) =>
      this.emit({
        type: "workspace.metadata.update.response",
        payload: { requestId, workspaceId, accepted: false, metadata: null, error },
      });
    try {
      const updatedAt = new Date().toISOString();
      const updated = await this.workspaceRegistry.update(workspaceId, (existing) => ({
        ...existing,
        metadata: applyRecordPatch(existing.metadata, patch),
        updatedAt,
      }));
      if (!updated) {
        reject("Workspace not found");
        return;
      }
      this.emit({
        type: "workspace.metadata.update.response",
        payload: {
          requestId,
          workspaceId,
          accepted: true,
          metadata: updated.metadata,
          error: null,
        },
      });
      await this.emitWorkspaceUpdatesForWorkspaceIds([workspaceId]);
    } catch (error) {
      this.sessionLogger.error(
        { err: error, workspaceId, requestId },
        "session: workspace.metadata.update.request error",
      );
      reject(getErrorMessageOr(error, "Failed to update workspace metadata"));
    }
  }

  private async handleWorkspaceBaseBranchSetRequest(
    msg: WorkspaceBaseBranchSetRequest,
  ): Promise<void> {
    try {
      this.workspaceBaseBranch ??= createWorkspaceBaseBranchService({
        paseoHome: this.paseoHome,
        worktreesRoot: this.worktreesRoot,
        workspaceRegistry: this.workspaceRegistry,
        workspaceGitService: this.workspaceGitService,
      });
      const baseRef = await this.workspaceBaseBranch.setBaseBranch(msg);
      this.emit({
        type: "workspace.base_branch.set.response",
        payload: {
          requestId: msg.requestId,
          workspaceId: msg.workspaceId,
          accepted: true,
          baseRef,
          error: null,
        },
      });
    } catch (error) {
      this.emit({
        type: "workspace.base_branch.set.response",
        payload: {
          requestId: msg.requestId,
          workspaceId: msg.workspaceId,
          accepted: false,
          baseRef: null,
          error: getErrorMessage(error),
        },
      });
    }
  }

  private async handleWorkspacePinSetRequest(
    workspaceId: string,
    pinned: boolean,
    requestId: string,
  ): Promise<void> {
    const logContext = { workspaceId, pinned, requestId };
    this.sessionLogger.info(logContext, "session: workspace.pin.set.request");
    const emitResponse = (accepted: boolean, pinnedAt: string | null, error: string | null) => {
      this.emit({
        type: "workspace.pin.set.response",
        payload: { requestId, workspaceId, accepted, pinnedAt, error },
      });
    };

    try {
      const nextPinnedAt = pinned ? new Date().toISOString() : null;
      const updatedAt = new Date().toISOString();
      const updated = await this.workspaceRegistry.update(workspaceId, (existing) => ({
        ...existing,
        pinnedAt: nextPinnedAt,
        updatedAt,
      }));
      if (!updated) {
        emitResponse(false, null, "Workspace not found");
        return;
      }
      emitResponse(true, nextPinnedAt, null);
      await this.emitWorkspaceUpdatesForWorkspaceIds([workspaceId]);
    } catch (error) {
      this.sessionLogger.error(
        { ...logContext, err: error },
        "session: workspace.pin.set.request error",
      );
      this.emit({
        type: "activity_log",
        payload: {
          id: uuidv4(),
          timestamp: new Date(),
          type: "error",
          content: `Failed to pin workspace: ${getErrorMessage(error)}`,
        },
      });
      emitResponse(false, null, getErrorMessageOr(error, "Failed to pin workspace"));
    }
  }

  private async handleWorkspaceArchiveListRequest(
    request: Extract<SessionInboundMessage, { type: "workspace.archive.list.request" }>,
  ): Promise<void> {
    const listed = await listArchivedWorkspaces({
      dependencies: {
        listWorkspaces: () => this.workspaceRegistry.listAll(),
        listProjects: () => this.projectRegistry.list(),
        agentStorage: this.agentStorage,
      },
      request: {
        ...request,
        includeProjectless: this.supports(CLIENT_CAPS.projectlessWorkspaces),
      },
    });
    this.emit({
      type: "workspace.archive.list.response",
      payload: { requestId: request.requestId, ...listed },
    });
  }

  private async handleWorkspaceRecoveryInspectRequest(
    request: Extract<SessionInboundMessage, { type: "workspace.recovery.inspect.request" }>,
  ): Promise<void> {
    const state = await this.workspaceRecovery.inspect(request.workspaceId);
    this.emit({
      type: "workspace.recovery.inspect.response",
      payload: {
        requestId: request.requestId,
        state,
      },
    });
  }

  private async handleWorkspaceRecoveryRestoreRequest(
    request: Extract<SessionInboundMessage, { type: "workspace.recovery.restore.request" }>,
  ): Promise<void> {
    try {
      await this.restoreWorkspaceAndEmit(request.workspaceId);
      this.emit({
        type: "workspace.recovery.restore.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          accepted: true,
          error: null,
        },
      });
    } catch (error) {
      const message = getErrorMessageOr(error, "Failed to recover workspace");
      this.sessionLogger.warn(
        { err: error, workspaceId: request.workspaceId, requestId: request.requestId },
        "session: workspace.recovery.restore.request rejected",
      );
      this.emit({
        type: "workspace.recovery.restore.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          accepted: false,
          error: message,
        },
      });
    }
  }

  /**
   * Handle text message to agent (with optional image attachments)
   */
  private async handleSendAgentMessage(
    agentId: string,
    text: string,
    messageId?: string,
    images?: Array<{ data: string; mimeType: string }>,
    attachments?: AgentAttachment[],
    runOptions?: AgentRunOptions,
    options?: { spokenInput?: boolean },
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    const routingEntryBlocked = !this.isRoutingEntryOwner();
    this.sessionLogger.info(
      {
        agentId,
        textPreview: text.substring(0, 50),
        imageCount: images?.length ?? 0,
        attachmentCount: attachments?.length ?? 0,
      },
      `Sending text to agent ${agentId}${
        images && images.length > 0 ? ` with ${images.length} image attachment(s)` : ""
      }${
        attachments && attachments.length > 0
          ? ` and ${attachments.length} structured attachment(s)`
          : ""
      }`,
    );

    const promptText = options?.spokenInput ? wrapSpokenInput(text) : text;
    const prompt = buildAgentPrompt(promptText, images, attachments);

    try {
      await this.assertRemotePromptAllowed(agentId);
      this.noteBrowserRequester(agentId);
      const remoteRunOptions = this.remoteTurnRunOptions(agentId, routingEntryBlocked);
      const taskMode = runOptions?.taskMode;
      const managerTurn = await prepareSessionManagerTurn(this.managerHostContext(this), {
        agentId,
        messageId,
        taskMode,
        guards: [runOptions?.assertCanRun, remoteRunOptions.assertCanRun],
      });
      await sendPromptToAgent({
        agentMessages: this.agentMessages,
        agentManager: this.agentManager,
        agentStorage: this.agentStorage,
        agentId,
        prompt,
        messageId: managerTurn.messageId,
        taskMode,
        runOptions: {
          ...runOptions,
          ...remoteRunOptions,
          personRequest: this.allowsAppAction("publish"),
          ...this.localOwnerRequest(taskMode !== "manager"),
          ...this.ownerMessage(true),
          assertCanRun: managerTurn.assertCanRun,
          initializationAdmission: this.remoteProviderInitializationAdmission(),
          resolveHarnessExperiment: () => this.resolveHarnessExperiment(agentId),
          imageValidationSignal: this.imageValidationSignal(runOptions?.imageValidationSignal),
          imageInputOwnershipSignal: this.imageValidationSignal(
            runOptions?.imageInputOwnershipSignal,
          ),
        },
        // A typed or spoken message from the human answers any permission the
        // agent is blocked on.
        clearPendingPermissions: true,
        logger: this.sessionLogger,
      });
      return { ok: true };
    } catch (error) {
      this.handleAgentRunError(agentId, error, "Failed to send agent message");
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Handle create agent request
   */
  private creationUpdate(snapshot: CreationSnapshot): SessionOutboundMessage {
    return {
      type: snapshot.kind === "workspace" ? "workspace.create.update" : "agent.create.update",
      payload: snapshot,
    };
  }

  private async handleCreationSubscription(
    request: Extract<SessionInboundMessage, { type: "creation.subscribe.request" }>,
    source?: object,
  ): Promise<void> {
    let unsubscribe = () => {};
    const owner =
      request.subscribe === false
        ? undefined
        : this.delivery.begin(
            "creation",
            undefined,
            () => unsubscribe(),
            JSON.stringify([request.kind, request.idempotencyKey]),
          );
    try {
      const observation = await this.creationService.subscribe(
        request.kind,
        request.idempotencyKey,
        (snapshot) => owner?.emit(this.creationUpdate(snapshot)),
      );
      unsubscribe = observation.unsubscribe;
      if (!owner || owner.signal.aborted) unsubscribe();
      this.emitForSource(
        {
          type: "creation.subscribe.response",
          payload: {
            requestId: request.requestId,
            subscriptionId: owner?.responseId,
            snapshot: observation.snapshot,
            error: null,
          },
        },
        source,
      );
    } catch (error) {
      await owner?.release();
      this.emitForSource(
        {
          type: "creation.subscribe.response",
          payload: {
            requestId: request.requestId,
            snapshot: null,
            error: error instanceof Error ? error.message : String(error),
          },
        },
        source,
      );
    }
  }

  private creationResourceExists = async (
    kind: "workspace" | "agent",
    id: string,
  ): Promise<boolean> =>
    kind === "workspace"
      ? (await this.workspaceRegistry.get(id)) !== null
      : this.agentManager.getAgent(id) != null || (await this.agentStorage.get(id)) !== null;

  private createRequestedAgent(
    request: AgentCreateRequest,
    observer?: (snapshot: CreationSnapshot) => void,
  ): Promise<CreationSnapshot> {
    const { requestId, type: _type, subscribe: _subscribe, idempotencyKey, ...intent } = request;
    return this.creationService.create(
      {
        kind: "agent",
        key: idempotencyKey ?? requestId,
        request: intent,
        workspaceId: request.workspaceId,
        agentId: request.agentId,
        hasAgent: true,
        hasPrompt: hasInitialCreationPrompt(request),
        exists: this.creationResourceExists,
        readAgent: async (id) => {
          const record = await this.agentStorage.get(id);
          return record ? this.buildStoredAgentPayload(record) : null;
        },
        createAgent: (id, _workspace, onReady) =>
          this.createSessionAgent({ ...request, type: "create_agent_request" }, id, onReady),
      },
      observer,
    );
  }

  private async handleAgentCreation(request: AgentCreateRequest, source?: object): Promise<void> {
    const { requestId, subscribe } = request;
    const progress = subscribe
      ? this.delivery.operation(
          (message) =>
            message.type === "workspace.create.update" || message.type === "agent.create.update",
          () => {},
        )
      : undefined;
    try {
      const creation = await this.createRequestedAgent(
        request,
        progress ? (snapshot) => progress.emit(this.creationUpdate(snapshot)) : undefined,
      );
      this.emitForSource(
        {
          type: "agent.create.response",
          payload: { requestId, agent: creation.agent ?? null, error: creation.error, creation },
        },
        source,
      );
    } catch (error) {
      this.emitForSource(
        {
          type: "agent.create.response",
          payload: {
            requestId,
            agent: null,
            error: error instanceof Error ? error.message : String(error),
          },
        },
        source,
      );
    } finally {
      await progress?.release();
    }
  }

  private async resolveCreatedAgentSourceCwd(
    source: Extract<SessionInboundMessage, { type: "workspace.create.request" }>["source"],
    workspaceDirectory: string,
  ): Promise<string> {
    if (source.kind === "directory") return source.path;
    if (source.kind === "worktree") return resolveWorktreeSourceCwd(source, this.projectRegistry);
    return workspaceDirectory;
  }

  private async handleWorkspaceCreation(
    request: Extract<SessionInboundMessage, { type: "workspace.create.request" }>,
    source?: object,
  ): Promise<void> {
    const { requestId, subscribe, type: _type, idempotencyKey, ...intent } = request;
    const progress = subscribe
      ? this.delivery.operation(
          (message) =>
            message.type === "workspace.create.update" || message.type === "agent.create.update",
          () => {},
        )
      : undefined;
    try {
      if (
        request.agent &&
        !this.authorization.allowsPermission("workspace.write") &&
        !this.authorization.allowsPermission("hub.execute")
      ) {
        throw new Error("Session is not authorized to create an agent");
      }
      const agentInput = request.agent;
      this.botsCreation.assertWorkspace(request);
      const preResolvedAgentPrompt = agentInput
        ? await resolveAgentPrompt({
            paseoHome: this.paseoHome,
            text: agentInput.initialPrompt?.trim() ?? "",
            images: agentInput.images,
            attachments: agentInput.attachments,
            logger: this.sessionLogger,
          })
        : undefined;
      const creation = await this.creationService.create(
        {
          kind: "workspace",
          key: idempotencyKey ?? requestId,
          request: intent,
          workspaceId: request.workspaceId,
          agentId: agentInput?.agentId,
          hasAgent: Boolean(agentInput),
          hasPrompt: hasInitialCreationPrompt(agentInput),
          exists: this.creationResourceExists,
          repeatableProvision: request.source.kind === "chat",
          provision: async (id) => {
            const descriptor = await this.createRequestedWorkspace(
              {
                ...request,
                firstAgentContext: agentInput
                  ? {
                      prompt: agentInput.initialPrompt?.trim() || undefined,
                      attachments: agentInput.attachments,
                    }
                  : request.firstAgentContext,
              },
              id,
            );
            const workspace = await this.workspaceRegistry.get(descriptor.id);
            return {
              workspace: descriptor,
              setupSkippedReason: workspace?.untrustedSource
                ? formatWorkspaceAutomationBlockedMessage(workspace.untrustedSource)
                : undefined,
            };
          },
          createAgent: agentInput
            ? async (id, workspace, onReady) => {
                if (!workspace?.workspaceDirectory)
                  throw new Error("Created workspace has no directory");
                if (
                  request.source.kind === "managed_directory" &&
                  agentInput.config.cwd.trim().length > 0 &&
                  resolve(agentInput.config.cwd.trim()) !== resolve(workspace.workspaceDirectory)
                ) {
                  throw new Error("Agent directory must be inside the workspace source");
                }
                const sourceCwd = await this.resolveCreatedAgentSourceCwd(
                  request.source,
                  workspace.workspaceDirectory,
                );
                return this.createSessionAgent(
                  {
                    ...agentInput,
                    type: "create_agent_request",
                    requestId,
                    config: {
                      ...agentInput.config,
                      cwd: resolveCreatedAgentDirectory({
                        workspaceDirectory: workspace.workspaceDirectory,
                        sourceCwd,
                        requestedCwd: agentInput.config.cwd,
                      }),
                    },
                    workspaceId: workspace.id,
                  },
                  id,
                  onReady,
                  undefined,
                  undefined,
                  preResolvedAgentPrompt,
                );
              }
            : undefined,
        },
        progress ? (snapshot) => progress.emit(this.creationUpdate(snapshot)) : undefined,
      );
      this.emitForSource(
        {
          type: "workspace.create.response",
          payload: {
            requestId,
            workspace: creation.workspace ?? null,
            agent: creation.agent,
            creation,
            setupSkippedReason: creation.setupSkippedReason,
            error: creation.error,
            errorCode: creation.errorCode,
            setupTerminalId: null,
          },
        },
        source,
      );
    } catch (error) {
      const { code, message } = toWireError(error);
      this.emitForSource(
        {
          type: "workspace.create.response",
          payload: {
            requestId,
            workspace: null,
            error: message,
            errorCode: code,
            setupTerminalId: null,
          },
        },
        source,
      );
    } finally {
      await progress?.release();
    }
  }

  private async handleCreateAgentRequest(msg: CreateAgentRequestMessage): Promise<void> {
    try {
      // Host-owned fail-closed gate: a remote create while the OS is observed locked with
      // the opt-in off throws before any provider work.
      this.admitLockedHostPrompt();
      let agent: AgentSnapshotPayload;
      if (msg.idempotencyKey !== undefined) {
        if (msg.initialPrompt !== undefined) {
          throw new Error("Idempotent creation requires sending the initial prompt separately");
        }
        const creation = await this.createRequestedAgent({ ...msg, type: "agent.create.request" });
        if (creation.error || !creation.agent)
          throw new SessionRequestError(
            creation.errorCode ?? "unknown",
            creation.error ?? "Agent creation failed",
          );
        const record = await this.agentStorage.get(creation.agent.id);
        if (!record) throw new Error("Previously created agent no longer exists");
        agent = this.buildStoredAgentPayload(record);
      } else {
        ({ agent } = await this.createSessionAgent(msg));
      }
      this.emit({
        type: "status",
        payload: {
          status: "agent_created",
          agentId: agent.id,
          requestId: msg.requestId,
          agent,
        },
      });
    } catch (error) {
      const wireError = toWireError(error);
      this.sessionLogger.error({ err: error }, "Failed to create agent");
      this.emit({
        type: "status",
        payload: {
          status: "agent_create_failed",
          requestId: msg.requestId,
          error: wireError.message,
          errorCode: wireError.code,
        },
      });
      this.emit({
        type: "activity_log",
        payload: {
          id: uuidv4(),
          timestamp: new Date(),
          type: "error",
          content: `Failed to create agent: ${wireError.message}`,
        },
      });
    }
  }

  private validatePublicAgentWorkspaceIntent(request: CreateAgentRequestMessage): void {
    if (request.git !== undefined || request.worktreeName !== undefined) {
      throw new Error(
        "Legacy git/worktreeName agent placement was removed. Use createWorkspace({ source, agent, idempotencyKey }) to create a workspace with an agent, or create the workspace first and pass workspaceId.",
      );
    }
    if (request.internal)
      throw new Error(
        "Public internal agents were removed; create a background workspace instead.",
      );
  }

  private async createSessionAgent(
    msg: CreateAgentRequestMessage,
    agentId?: string,
    onAgentReady?: (agent: AgentSnapshotPayload) => Promise<void>,
    unattended = false,
    admissionFence?: { assertCurrent(): Promise<void>; assertLive(): void },
    preResolvedPrompt?: ResolvedAgentPrompt,
  ): Promise<CreatedAgent> {
    const routingEntryOwner = this.isRoutingEntryOwner();
    const {
      config,
      worktreeName,
      initialPrompt,
      clientMessageId,
      outputSchema,
      reasoningSummary,
      worktree,
      autoArchive,
      images,
      attachments,
      env,
    } = msg;
    this.sessionLogger.info(
      { cwd: config.cwd, provider: config.provider, worktreeName },
      `Creating agent in ${config.cwd} (${config.provider})${
        worktreeName ? ` with worktree ${worktreeName}` : ""
      }`,
    );

    let createdWorktreeForCleanup: CreateAmbleWorktreeWorkflowResult | null = null;
    let createdAgentId: string | null = null;
    try {
      const requestedCwd = resolve(config.cwd);
      const needsRequestedDirectory = Boolean(worktree) || (!msg.workspaceId && !msg.callerAgentId);
      if (needsRequestedDirectory && !(await this.filesystem.isDirectory(requestedCwd))) {
        throw new Error(`Working directory does not exist or is not a directory: ${requestedCwd}`);
      }
      this.validatePublicAgentWorkspaceIntent(msg);
      this.botsCreation.assertChat(msg);
      // Saved projects are not added again, so a new chat is when Amble next opens them.
      await renameEarlierProjectNames(requestedCwd, {
        logger: this.sessionLogger,
        daemonHome: this.paseoHome,
      });
      const trimmedPrompt = initialPrompt?.trim();
      // Reject attachments before provisioning a workspace or worktree.
      const resolvedPrompt =
        preResolvedPrompt ??
        (await resolveAgentPrompt({
          paseoHome: this.paseoHome,
          text: trimmedPrompt ?? "",
          images,
          attachments,
          logger: this.sessionLogger,
        }));
      const { provisionalTitle } = resolveCreateAgentTitles({
        configTitle: config.title,
        initialPrompt: trimmedPrompt,
      });

      const firstAgentContext = withInlineImageCount(
        { prompt: trimmedPrompt || undefined, attachments },
        images,
      );
      const workspacePromptTitle = resolveFirstAgentPromptTitle(firstAgentContext);
      const createdWorktree = await this.createAgentLifecycleDispatch.createWorktreeForRequest({
        cwd: config.cwd,
        target: worktree,
        firstAgentContext,
        firstAgentSelection: config,
        ...(await this.workspaceBackgroundIntent(msg.background, msg.callerAgentId)),
      });
      createdWorktreeForCleanup = createdWorktree;
      const resolvedIntent = await this.resolveSessionCreateAgentIntent({
        request: msg,
        createdWorktree,
        workspacePromptTitle,
      });
      const resolvedCwd = resolve(resolvedIntent.config.cwd);
      if (!(await this.filesystem.isDirectory(resolvedCwd))) {
        throw new Error(`Working directory does not exist or is not a directory: ${resolvedCwd}`);
      }

      this.assertRemoteProviderAllowed(resolvedIntent.config.provider);
      const authority = this.createSessionAgentAuthority(resolvedIntent.config.provider);
      if (admissionFence) await admissionFence.assertCurrent();
      const botsCreation = await this.botsCreation.prepare(
        msg,
        agentId,
        resolvedIntent.intent.workspaceId,
      );
      const managerInitial = prepareInitialManagerCreate(this.managerHostContext(this), {
        taskMode: msg.taskMode,
        clientMessageId,
        requestId: msg.requestId,
      });
      const { snapshot, liveSnapshot, initialPromptStarted } = await createAgentCommand(
        {
          agentManager: this.agentManager,
          agentStorage: this.agentStorage,
          logger: this.sessionLogger,
          paseoHome: this.paseoHome,
          worktreesRoot: this.worktreesRoot,
          providerSnapshotManager: this.providerSnapshotManager,
          workerPermissionLevel:
            this.daemonConfigStore.get().orchestration?.workerPermissionLevel ?? undefined,
        },
        {
          kind: "session",
          crossHostOrchestration: Boolean(
            msg.crossHostOrchestration || (this.isRemote && msg.labels?.[PARENT_SERVER_ID_LABEL]),
          ),
          routingEntryOwner: msg.callerAgentId ? undefined : routingEntryOwner,
          routingEntryBlocked: !routingEntryOwner,
          unattended,
          personRequest: !msg.callerAgentId && !unattended && this.allowsAppAction("publish"),
          ...this.localOwnerRequest(
            !msg.callerAgentId && !unattended && msg.taskMode !== "manager",
          ),
          ...this.createSessionAgentAuthority(resolvedIntent.config.provider),
          imageValidationSignal: this.imageValidationSignal(),
          resolveHarnessExperiment: !msg.callerAgentId
            ? () =>
                createdAgentId
                  ? this.resolveHarnessExperiment(createdAgentId)
                  : Promise.resolve(undefined)
            : undefined,
          ...(admissionFence
            ? {
                assertAdmissionCurrent: admissionFence.assertCurrent,
                assertCanRun: () => {
                  authority.assertCanRun();
                  admissionFence.assertLive();
                },
              }
            : {}),
          onAgentReady: async (agent) => {
            createdAgentId = agent.id;
            // A chat started from somebody else's, as by the command line, stays theirs.
            if (msg.callerAgentId && (await ambleKnownOutside(msg.callerAgentId)))
              outsideSteeringFor(this.agentManager)?.mark(agent.id);
            await botsCreation.admit(agent.id);
            const principalId = this.principalId;
            if (
              principalId &&
              isLocalOwnerPrincipalId(principalId) &&
              this.isOwnerClient() &&
              !msg.callerAgentId &&
              !unattended
            ) {
              this.agentManager.recordLocalWorkflowOrigin(agent.id, principalId);
            }
            await onAgentReady?.(await this.buildAgentPayload(agent));
          },
          agentId: botsCreation.agentId,
          config: resolvedIntent.config,
          workspaceId: resolvedIntent.intent.workspaceId,
          background: resolvedIntent.background,
          initialPrompt,
          source: msg.callerAgentId
            ? { kind: "agent-message", agentId: msg.callerAgentId }
            : undefined,
          ...managerInitial,
          outputSchema,
          reasoningSummary,
          images,
          attachments,
          resolvedPrompt,
          labels: resolvedIntent.intent.labels,
          metadata: msg.metadata,
          env,
          provisionalTitle,
          firstAgentContext,
        },
      );
      createdAgentId = snapshot.id;
      // `snapshot` predates the initial prompt; subscribers keep the last state they receive.
      await this.agentUpdates.forwardLiveAgent(
        this.agentManager.getAgent(snapshot.id) ?? liveSnapshot,
      );
      if (resolvedIntent.createdDirectoryWorkspace && hasInitialCreationPrompt(msg)) {
        this.workspaceAutoName.scheduleForDirectory(
          {
            workspaceId: resolvedIntent.intent.workspaceId,
            cwd: resolvedIntent.config.cwd,
            firstAgentContext,
          },
          {
            currentSelection: this.getFocusedOrFallbackAgentSelectionForCwd(
              resolvedIntent.config.cwd,
              this.getAgentSelectionFromSnapshot(liveSnapshot.config, liveSnapshot.runtimeInfo),
            ),
          },
        );
      }
      this.createAgentLifecycleDispatch.registerAutoArchiveIfRequested({
        autoArchive,
        agentId: snapshot.id,
        createdWorktree,
      });
      this.sessionLogger.info(
        { agentId: snapshot.id, provider: snapshot.provider },
        "Created agent",
      );
      this.noteBrowserRequester(snapshot.id, msg.callerAgentId);
      return { agent: await this.buildAgentPayload(liveSnapshot), initialPromptStarted };
    } catch (error) {
      await this.createAgentLifecycleDispatch.cleanupCreatedWorktreeAfterFailedAgentCreate({
        createdWorktree: createdWorktreeForCleanup,
        createdAgentId,
      });
      throw error;
    }
  }

  private async resolveSessionCreateAgentIntent(input: {
    request: CreateAgentRequestMessage;
    createdWorktree: CreateAmbleWorktreeWorkflowResult | null;
    workspacePromptTitle: string | null;
  }): Promise<ResolvedSessionCreateAgentIntent> {
    const { request, createdWorktree } = input;
    const callerAgent = await this.resolveCreationCaller(request.callerAgentId);

    let config = request.config;

    const intent = await resolveCreateAgentIntent({
      explicitWorkspaceId: createdWorktree?.workspace.workspaceId ?? request.workspaceId,
      caller: callerAgent,
      labels: request.labels,
      resolveWorkspace: async (workspaceId) => {
        if (createdWorktree?.workspace.workspaceId === workspaceId) {
          return { workspaceId, cwd: createdWorktree.workspace.cwd };
        }
        const workspace = await this.workspaceRegistry.get(workspaceId);
        if (!workspace || workspace.archivedAt) {
          throw new Error(`Workspace ${workspaceId} not found`);
        }
        return { workspaceId, cwd: workspace.cwd };
      },
      createWorkspace: async () => ({
        workspaceId: await this.workspaceProvisioning.resolveOrCreateWorkspaceIdForCreateAgent({
          createdWorktree: null,
          cwd: config.cwd,
          initialTitle: input.workspacePromptTitle,
          background: inheritWorkspaceBackground(request.background, callerAgent),
          callerWorkspaceId: callerAgent?.workspaceId,
        }),
        cwd: config.cwd,
      }),
    });
    config = { ...config, cwd: intent.cwd };

    return {
      config,
      intent,
      background: inheritAgentBackground(request.background, callerAgent),
      createdDirectoryWorkspace: !createdWorktree && !request.workspaceId && !callerAgent,
    };
  }

  private async handleResumeAgentRequest(
    msg: Extract<SessionInboundMessage, { type: "resume_agent_request" }>,
  ): Promise<void> {
    const { handle, overrides, requestId } = msg;
    if (!handle) {
      this.sessionLogger.warn("Resume request missing persistence handle");
      if (requestId) {
        this.emit({
          type: "rpc_error",
          payload: {
            requestId,
            requestType: msg.type,
            error: "Unable to resume agent: missing persistence handle",
            code: "agent_resume_failed",
          },
        });
      }
      this.emit({
        type: "activity_log",
        payload: {
          id: uuidv4(),
          timestamp: new Date(),
          type: "error",
          content: "Unable to resume agent: missing persistence handle",
        },
      });
      return;
    }
    this.sessionLogger.info(
      { sessionId: handle.sessionId, provider: handle.provider },
      `Resuming agent ${handle.sessionId} (${handle.provider})`,
    );
    try {
      const matched = await this.unarchiveAgentByHandle(handle);
      const effectiveOverrides = matched
        ? { ...buildConfigOverrides(matched.record), ...overrides }
        : overrides;
      let snapshot: ManagedAgent;
      try {
        snapshot = await this.agentManager.resumeAgentFromPersistence(
          withStoredClaudePromptSnapshot(handle, matched?.record.persistence),
          effectiveOverrides,
          undefined,
          {
            workspaceId: matched?.record.workspaceId,
            internal: matched?.record.internal,
            approveProjectResources: true,
            initializationAdmission: this.remoteProviderInitializationAdmission(),
          },
          { purpose: "interactive" },
        );
      } catch (error) {
        if (matched?.didUnarchive && matched.originalArchivedAt) {
          await this.agentManager.archiveSnapshot(matched.record.id, matched.originalArchivedAt);
        }
        throw error;
      }
      await unarchiveAgentState(this.agentStorage, this.agentManager, snapshot.id);
      await this.agentUpdates.forwardLiveAgent(snapshot);
      const timelineSize = (await this.agentManager.getTimeline(snapshot.id)).length;
      if (requestId) {
        const agentPayload = await this.buildAgentPayload(snapshot);
        this.emit({
          type: "status",
          payload: {
            status: "agent_resumed",
            agentId: snapshot.id,
            requestId,
            timelineSize,
            agent: agentPayload,
          },
        });
      }
    } catch (error) {
      const message = getErrorMessage(error);
      this.sessionLogger.error({ err: error }, "Failed to resume agent");
      if (requestId) {
        this.emit({
          type: "rpc_error",
          payload: {
            requestId,
            requestType: msg.type,
            error: message,
            code: "agent_resume_failed",
          },
        });
      }
      this.emit({
        type: "activity_log",
        payload: {
          id: uuidv4(),
          timestamp: new Date(),
          type: "error",
          content: `Failed to resume agent: ${message}`,
        },
      });
    }
  }

  private async handleImportAgentRequest(
    msg: Extract<SessionInboundMessage, { type: "import_agent_request" }>,
  ): Promise<void> {
    const normalized = normalizeImportAgentRequest(msg);
    if ("error" in normalized) {
      this.emit({
        type: "status",
        payload: {
          status: "agent_create_failed",
          requestId: msg.requestId,
          error: normalized.error,
        },
      });
      return;
    }
    const { provider, providerHandleId, requestId } = normalized;
    this.sessionLogger.info(
      { providerHandleId, provider },
      `Importing agent ${providerHandleId} (${provider})`,
    );

    try {
      if (!normalized.cwd) {
        throw new Error("Import requires cwd from the selected provider session");
      }
      const { snapshot, timelineSize, createdWorkspace } = await importProviderSession({
        request: normalized,
        workspaceProvisioning: this.workspaceProvisioning,
        agentManager: this.agentManager,
        agentStorage: this.agentStorage,
        logger: this.sessionLogger,
      });
      if (createdWorkspace) {
        await this.registerWorkspaceForImportedAgent(createdWorkspace);
      }
      const agentPayload = await this.buildAgentPayload(snapshot);
      this.emit({
        type: "status",
        payload: {
          status: "agent_resumed",
          agentId: snapshot.id,
          requestId,
          timelineSize,
          agent: agentPayload,
        },
      });
    } catch (error) {
      const { code, message } = toWireError(error);
      this.sessionLogger.error({ err: error }, "Failed to import agent");
      this.emit({
        type: "status",
        payload: {
          status: "agent_create_failed",
          requestId,
          error: message,
          errorCode: code,
        },
      });
      this.emit({
        type: "activity_log",
        payload: {
          id: uuidv4(),
          timestamp: new Date(),
          type: "error",
          content: `Failed to import agent: ${message}`,
        },
      });
    }
  }

  private async handleRefreshAgentRequest(
    msg: Extract<SessionInboundMessage, { type: "refresh_agent_request" }>,
  ): Promise<void> {
    const { agentId, requestId } = msg;
    this.sessionLogger.info({ agentId }, `Refreshing agent ${agentId} from persistence`);

    try {
      await this.restoreOwningWorkspaceForLegacyAgentRefresh(agentId);
      // Runtime replacement is serialized, but the reply also reconciles provider history.
      // Share the whole reload and reconciliation across connections, including failures.
      // A session with its own admission gate never joins another connection's refresh:
      // joining would skip that gate.
      const admission = this.remoteProviderInitializationAdmission();
      const refreshes =
        pendingAgentRefreshes.get(this.agentManager) ??
        new Map<
          string,
          Promise<{
            snapshot: ManagedAgent;
            reconciled: Awaited<ReturnType<AgentManager["reconcileProviderHistory"]>> | null;
          }>
        >();
      pendingAgentRefreshes.set(this.agentManager, refreshes);
      let refresh = admission
        ? this.refreshAgentFromPersistence(agentId, admission)
        : refreshes.get(agentId);
      if (!refresh) {
        const started = this.refreshAgentFromPersistence(agentId);
        refresh = started;
        refreshes.set(agentId, started);
        void started
          .catch(() => undefined)
          .finally(() => {
            if (refreshes.get(agentId) === started) refreshes.delete(agentId);
          });
      }
      const { snapshot, reconciled } = await refresh;
      const liveAgent = this.agentManager.getAgent(agentId);
      const storedRecord = await this.agentStorage.get(agentId);
      if (!storedRecord?.archivedAt) {
        if (!liveAgent && storedRecord) {
          await this.agentUpdates.forwardStoredAgent(storedRecord);
        } else {
          await this.agentUpdates.forwardLiveAgent(liveAgent ?? snapshot);
        }
      }
      const timelineSize = (await this.agentManager.getTimeline(agentId)).length;
      if (requestId) {
        this.emit({
          type: "status",
          payload: {
            status: "agent_refreshed",
            agentId,
            requestId,
            timelineSize,
            ...(reconciled?.kind === "diverged" ? { historyDiverged: true } : {}),
          },
        });
      }
    } catch (error) {
      const message = getErrorMessage(error);
      this.sessionLogger.error({ err: error, agentId }, `Failed to refresh agent ${agentId}`);
      if (requestId) {
        this.emit({
          type: "rpc_error",
          payload: {
            requestId,
            requestType: msg.type,
            error: message,
            code: error instanceof WorktreeRequestError ? error.code : "agent_refresh_failed",
          },
        });
      }
      this.emit({
        type: "activity_log",
        payload: {
          id: uuidv4(),
          timestamp: new Date(),
          type: "error",
          content: `Failed to refresh agent: ${message}`,
        },
      });
    }
  }

  private async refreshAgentFromPersistence(
    agentId: string,
    initializationAdmission?: AgentInitializationAdmission,
  ): Promise<{
    snapshot: ManagedAgent;
    reconciled: Awaited<ReturnType<AgentManager["reconcileProviderHistory"]>> | null;
  }> {
    await unarchiveAgentState(this.agentStorage, this.agentManager, agentId);
    // Without stored history, loading the agent imports the provider's; with it, Reload agent
    // keeps the history and brings in what the provider added.
    const historyPresent = await this.agentManager.hasStoredHistory(agentId);
    let snapshot: ManagedAgent;
    const existing = this.agentManager.getAgent(agentId);
    if (existing) {
      await this.interruptAgentIfRunning(agentId);
      snapshot = await this.agentManager.reloadAgentSession(agentId, undefined, {
        // Rehydrating wipes the owned rows and re-imports them silently under a new epoch.
        // Kept history is reconciled below instead, which publishes what the provider added.
        rehydrateFromDisk: !historyPresent,
        initializationAdmission,
      });
    } else {
      const record = await this.agentStorage.get(agentId);
      if (!record) {
        throw new Error(`Agent not found: ${agentId}`);
      }
      const registeredProviderIds = this.providerSnapshotManager.listRegisteredProviderIds();
      if (!isStoredAgentProviderAvailable(record, registeredProviderIds)) {
        throw new Error(`Agent ${agentId} references unavailable provider '${record.provider}'`);
      }
      if (!toAgentPersistenceHandle(registeredProviderIds, record.persistence)) {
        throw new Error(`Agent ${agentId} cannot be refreshed because it lacks persistence`);
      }
      // Share the loader's per-agent in-flight operation with timeline fetches.
      // Unarchiving publishes the record before provider resume finishes, so
      // the agent pane can otherwise race this request and resume it twice.
      snapshot = await ensureAgentLoaded(agentId, {
        agentManager: this.agentManager,
        agentStorage: this.agentStorage,
        initializationAdmission,
        logger: this.sessionLogger,
      });
    }
    const reconciled = historyPresent
      ? await this.agentManager.reconcileProviderHistory(agentId)
      : null;
    return { snapshot, reconciled };
  }

  private async handleCancelAgentRequest(agentId: string, requestId?: string): Promise<void> {
    this.sessionLogger.info({ agentId }, `Cancel request received for agent ${agentId}`);

    try {
      // Stopping a chat needs the same access to it as sending to it.
      await this.assertRemoteMessageAllowed(agentId);
      // A chat a restart cut off is not running yet. Stop means it is not resumed either.
      if (!this.agentManager.hasInFlightRun(agentId))
        await this.agentStorage.dropRestartRecovery(agentId);
      await cancelAgentRunCommand(
        {
          agentManager: this.agentManager,
          agentStorage: this.agentStorage,
          logger: this.sessionLogger,
        },
        agentId,
      );
      if (requestId) {
        const agent = this.agentManager.getAgent(agentId);
        const payload = agent ? await this.buildAgentPayload(agent) : null;
        this.emit({
          type: "cancel_agent_response",
          payload: {
            requestId,
            agentId,
            agent: payload,
            error: null,
          },
        });
      }
    } catch (error) {
      if (requestId) {
        this.sessionLogger.error(
          { err: error, agentId },
          `Failed to cancel running agent on request for agent ${agentId}`,
        );
        const agent = this.agentManager.getAgent(agentId);
        const payload = agent ? await this.buildAgentPayload(agent) : null;
        this.emit({
          type: "cancel_agent_response",
          payload: {
            requestId,
            agentId,
            agent: payload,
            error: errorToFriendlyMessage(error),
          },
        });
      } else {
        this.handleAgentRunError(agentId, error, "Failed to cancel running agent on request");
      }
    }
  }

  private readonly archiveReadProofs = new WeakMap<object, () => void>();
  private readonly rewindLocalActor = {};
  private rewindScopeRevision = 0;
  private rewindScopeSubscriptions: Array<() => void> | null = null;
  private observeRewindScope(): void {
    if (this.rewindScopeSubscriptions) return;
    const changed = () => {
      this.rewindScopeRevision += 1;
    };
    this.rewindScopeSubscriptions = [
      this.projectRegistry.subscribeToMutations?.(changed),
      this.workspaceRegistry.subscribeToMutations?.(changed),
    ].filter((unsubscribe): unsubscribe is () => void => !!unsubscribe);
  }
  private disposeRewindScope(): void {
    this.rewindScopeRevision++;
    for (const unsubscribe of this.rewindScopeSubscriptions ?? []) unsubscribe();
    this.rewindScopeSubscriptions = null;
  }
  private rewindFileAuthorizer(agentId: string) {
    this.observeRewindScope();
    const original = this.agentManager.getAgent(agentId);
    const cwd = original?.config.cwd;
    const workspaceId = original?.workspaceId;
    const revision = this.rewindScopeRevision;
    const current = () => {
      const agent = this.agentManager.getAgent(agentId);
      return (
        !this.isCleanedUp &&
        this.authorization.allowsPermission("workspace.write") &&
        this.rewindScopeRevision === revision &&
        !!agent &&
        agent.config.cwd === cwd &&
        agent.workspaceId === workspaceId
      );
    };
    return Object.assign(
      async (file: string) => {
        if (!current()) return false;
        const allowed = await this.authorizeRewindFile(agentId, file);
        return allowed && current();
      },
      { current },
    );
  }
  private async authorizeRewindFile(agentId: string, file: string): Promise<boolean> {
    const agent = this.agentManager.getAgent(agentId);
    if (this.isCleanedUp || !agent || !this.authorization.allowsPermission("workspace.write"))
      return false;
    if (!agent.workspaceId) return false;
    const workspace = await this.workspaceRegistry.get(agent.workspaceId);
    if (
      !workspace?.projectId ||
      workspace.archivedAt ||
      resolve(workspace.cwd) !== resolve(agent.config.cwd)
    )
      return false;
    const project = await this.projectRegistry.get(workspace.projectId);
    if (!project || project.archivedAt) return false;
    // The existing write admission owns the file-mutation permission.
    const request = {
      type: "fs.file.checkpoint.request" as const,
      cwd: agent.config.cwd,
      path: file,
      requestId: "rewind-authorize",
      operation: { action: "list" as const },
    };
    if (!this.authorization.allowsInbound(request)) return false;
    // A peer's claim on this file refuses the restore, as it refuses any other file mutation.
    await this.peerSession.assertNoClaimOnFileMutation(request);
    return this.rewindRegistrationsCurrent(
      agent.workspaceId,
      workspace.projectId,
      agent.config.cwd,
    );
  }
  private async rewindRegistrationsCurrent(
    workspaceId: string,
    projectId: string,
    cwd: string,
  ): Promise<boolean> {
    const [workspace, project] = await Promise.all([
      this.workspaceRegistry.get(workspaceId),
      this.projectRegistry.get(projectId),
    ]);
    return (
      !this.isCleanedUp &&
      this.authorization.allowsPermission("workspace.write") &&
      !!workspace &&
      !workspace.archivedAt &&
      workspace.projectId === projectId &&
      resolve(workspace.cwd) === resolve(cwd) &&
      !!project &&
      !project.archivedAt
    );
  }
  /**
   * The provider writes the files itself, so everything a reviewed restore checks per file is
   * checked before it starts. Where it cannot list them, any peer claim on the branch refuses.
   */
  private async authorizeProviderRewind(
    agentId: string,
    files: string[] | null,
    authorize: (file: string) => Promise<boolean>,
  ): Promise<void> {
    const cwd = this.agentManager.getAgent(agentId)?.config.cwd;
    if (!cwd) throw new Error("REWIND_ACCESS_DENIED");
    const paths = [".", ...(files ? await providerRewindPaths(cwd, files) : [])];
    for (const path of paths) if (!(await authorize(path))) throw new Error("REWIND_ACCESS_DENIED");
    if (!files) await this.peerSession.assertNoClaimOnFileMutation({ cwd });
  }
  private async handleAgentRewindPreviewRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.rewind.preview.request" }>,
    source?: object,
  ): Promise<void> {
    try {
      const authorize = this.rewindFileAuthorizer(msg.agentId);
      const preview = await this.agentManager.previewRewind(
        msg.agentId,
        msg.messageId,
        msg.mode,
        source ?? this.rewindLocalActor,
        authorize,
      );
      for (const file of preview.files)
        if (!(await authorize(file.path))) throw new Error("REWIND_ACCESS_DENIED");
      this.emitForSource(
        {
          type: "agent.rewind.preview.response",
          payload: { requestId: msg.requestId, agentId: msg.agentId, preview, error: null },
        },
        source,
      );
    } catch (error) {
      this.emitForSource(
        {
          type: "agent.rewind.preview.response",
          payload: {
            requestId: msg.requestId,
            agentId: msg.agentId,
            preview: null,
            error: rewindPreviewRefusal(error),
          },
        },
        source,
      );
    }
  }
  /**
   * Resumes an idle-collected agent under this connection's provider access. The manager would
   * otherwise resume it without that check, and the file authorizer needs its live directory.
   * Missing and archived agents are left for the rewind to refuse.
   */
  private async loadCollectedAgentForRewind(agentId: string): Promise<void> {
    if (this.agentManager.getAgent(agentId)) return;
    const record = await this.agentStorage.get(agentId);
    if (!record || record.archivedAt) return;
    await ensureUnarchivedAgentLoaded(agentId, {
      agentManager: this.agentManager,
      agentStorage: this.agentStorage,
      initializationAdmission: this.remoteProviderInitializationAdmission(),
      logger: this.sessionLogger,
    });
  }

  private async handleAgentRewindRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.rewind.request" }>,
    source?: object,
  ): Promise<void> {
    const progress: RewindApplyProgress = { written: 0, unknown: false };
    try {
      await this.loadCollectedAgentForRewind(msg.agentId);
      this.assertAgentProviderAllowed(msg.agentId);
      this.rewindInitiators.set(msg.agentId, source);
      const authorize = this.rewindFileAuthorizer(msg.agentId);
      await this.agentManager.rewind(
        msg.agentId,
        msg.messageId,
        msg.mode,
        msg.mode === "conversation"
          ? undefined
          : {
              actor: source ?? this.rewindLocalActor,
              reviewToken: msg.reviewToken,
              authorize,
              authorizeProviderRestore: msg.providerRestore
                ? async (files: string[] | null) => {
                    await this.authorizeProviderRewind(msg.agentId, files, authorize);
                    progress.unknown = true;
                  }
                : undefined,
              write: async (file, cwd) => {
                const authorizeWrite = reviewedRewindWriteAuthorization(cwd, file, authorize);
                if (!(await authorizeWrite())) throw new Error("REWIND_ACCESS_DENIED");
                let result;
                try {
                  result = await new FileCheckpoints(this.paseoHome).write({
                    root: cwd,
                    relativePath: file.path,
                    content: file.target,
                    expectedRevision: file.revision,
                    expectedModifiedAt: "",
                    authorizeWrite,
                  });
                } catch (error) {
                  progress.unknown = true;
                  throw error;
                }
                if (result.status === "written") progress.written += 1;
                else {
                  if (!isCleanRewindRefusal(result)) progress.unknown = true;
                  throw new Error("REWIND_WRITE_REFUSED");
                }
              },
            },
      );
      this.emitForSource(
        {
          type: "agent.rewind.response",
          payload: { requestId: msg.requestId, agentId: msg.agentId, ok: true, error: null },
        },
        source,
      );
    } catch (error) {
      let message = reviewedRewindFailure(error, progress, {
        tokenSupplied: msg.reviewToken !== undefined,
      });
      if (msg.mode === "conversation")
        message = error instanceof Error ? error.message : "Failed to rewind agent";
      this.emitForSource(
        {
          type: "agent.rewind.response",
          payload: {
            requestId: msg.requestId,
            agentId: msg.agentId,
            ok: false,
            error: message,
          },
        },
        source,
      );
    } finally {
      this.rewindInitiators.delete(msg.agentId);
    }
  }

  private async deliverTimelineRetirement(
    retirement: Extract<AgentManagerEvent, { type: "timeline_retirement" }>,
    initiatingSource?: object,
  ): Promise<void> {
    const { agentId, epoch, seq, retireFromSeq, retirementCount } = retirement;
    const agent = this.agentManager.getAgent(agentId);
    if (!agent) return;
    const rewind: SessionOutboundMessage = {
      type: "agent.timeline.rewind",
      payload: { agentId, epoch, seq, retireFromSeq },
    };
    const legacyEpoch = legacyWireEpoch(epoch, retirementCount);
    const replacement: SessionOutboundMessage = {
      type: "agent.timeline.replacement",
      payload: { agentId, epoch: legacyEpoch },
    };
    const readActiveRows = async () =>
      (await this.agentManager.fetchTimeline(agentId, { limit: 0 })).rows;

    if (this.clientSources.size === 0 || !this.onMessageToSource) {
      if (this.appliesRewinds()) this.emit(rewind);
      else if (this.supports(CLIENT_CAPS.timelineReplacementInvalidation)) this.emit(replacement);
      else {
        this.emitReconstructedTimelineRows(
          agentId,
          agent.provider,
          await readActiveRows(),
          legacyEpoch,
        );
      }
      return;
    }

    for (const subscription of this.timelineSubscriptions.values()) {
      const source = subscription.owner.source;
      if (!subscription.agentIds.has(agentId)) continue;
      if (this.appliesRewinds(source)) {
        this.sendToTimelineSubscription(subscription, agentId, rewind);
        continue;
      }
      // COMPAT(timelineRewindOperations): added in v0.18.0, remove after 2027-05-25. An older
      // client that started the rewind refetches its history when the rewind response arrives.
      if (
        this.delivery.isModern(source) ||
        (source !== initiatingSource &&
          this.supportsForSource(CLIENT_CAPS.timelineReplacementInvalidation, source))
      ) {
        this.sendToTimelineSubscription(subscription, agentId, replacement);
      }
    }
    // COMPAT(timelineReplacementInvalidation): added in v0.5.0, remove reconstructed replay after 2027-02-21.
    const replaySources = [...this.clientSources]
      .filter(
        ([source, { capabilities }]) =>
          !this.delivery.isModern(source) &&
          !capabilities.has(CLIENT_CAPS.timelineReplacementInvalidation),
      )
      .map(([source]) => source);
    if (replaySources.length === 0) return;
    const rows = await readActiveRows();
    for (const source of replaySources) {
      this.emitReconstructedTimelineRows(agentId, agent.provider, rows, legacyEpoch, source);
    }
  }

  private emitReconstructedTimelineRows(
    agentId: string,
    provider: ManagedAgent["provider"],
    rows: AgentTimelineFetchResult["rows"],
    epoch: string,
    source?: object,
  ): void {
    for (const row of rows) {
      if (!this.supportsTimelineItem(row.item, source)) {
        continue;
      }
      const event = serializeAgentStreamEvent({
        type: "timeline",
        provider: row.provider ?? provider,
        item: row.item,
        ...(row.turnId ? { turnId: row.turnId } : {}),
        timestamp: row.timestamp,
      });
      if (!event) continue;
      this.emitForSource(
        {
          type: "agent_stream",
          payload: {
            agentId,
            event,
            timestamp: row.timestamp,
            seq: row.seq,
            seqStart: row.seqStart,
            epoch,
          },
        },
        source,
      );
    }
  }

  private isPathWithinRoot(rootPath: string, candidatePath: string): boolean {
    const resolvedRoot = resolve(rootPath);
    const resolvedCandidate = resolve(candidatePath);
    if (resolvedCandidate === resolvedRoot) {
      return true;
    }
    return resolvedCandidate.startsWith(resolvedRoot + sep);
  }

  /**
   * Handle clearing agent attention flag
   */
  private async handleClearAgentAttention(
    agentId: string | string[],
    requestId?: string,
  ): Promise<void> {
    const agentIds = Array.isArray(agentId) ? agentId : [agentId];

    try {
      for (const id of agentIds) {
        if (!this.agentManager.getAgent(id) && !(await this.agentStorage.get(id))) {
          throw new Error(`Agent not found: ${id}`);
        }
      }
      await Promise.all(agentIds.map((id) => this.agentManager.clearAgentAttention(id)));
      if (requestId) {
        const agents = (
          await Promise.all(
            agentIds.map(async (id) => {
              const agent = this.agentManager.getAgent(id);
              return agent ? this.buildAgentPayload(agent) : null;
            }),
          )
        ).filter((payload): payload is NonNullable<typeof payload> => payload !== null);
        this.emit({
          type: "clear_agent_attention_response",
          payload: {
            requestId,
            agentId,
            agents,
          },
        });
      }
    } catch (error) {
      this.sessionLogger.error({ err: error, agentIds }, "Failed to clear agent attention");
      // Don't throw - this is not critical
    }
  }

  /**
   * Handle client heartbeat for activity tracking
   */
  private handleClientHeartbeat(msg: {
    deviceType: "web" | "mobile";
    focusedAgentId: string | null;
    focusedTerminalId?: string | null;
    lastActivityAt: string;
    appVisible: boolean;
    appVisibilityChangedAt?: string;
    workspaceNotificationMutes?: import("@getpaseo/protocol/workspace-notifications").WorkspaceNotificationMutes;
    agentNotificationMutes?: import("@getpaseo/protocol/agent-notifications").AgentNotificationMutes;
    notificationMode?: import("@getpaseo/protocol/agent-attention-notification").NotificationMode;
  }): void {
    const focusedTerminalId = msg.focusedTerminalId?.trim() || null;
    const appVisibilityChangedAt = msg.appVisibilityChangedAt
      ? new Date(msg.appVisibilityChangedAt)
      : new Date(msg.lastActivityAt);
    const metadata = this.currentClientMetadata();
    const previousFocusedAgentId = metadata.activity?.focusedAgentId ?? null;
    const previousFocusedTerminalId = metadata.activity?.focusedTerminalId ?? null;
    metadata.activity = {
      deviceType: msg.deviceType,
      focusedAgentId: msg.focusedAgentId,
      focusedTerminalId,
      lastActivityAt: new Date(msg.lastActivityAt),
      appVisible: msg.appVisible,
      appVisibilityChangedAt,
    };
    if (
      previousFocusedAgentId !== msg.focusedAgentId ||
      previousFocusedTerminalId !== focusedTerminalId
    ) {
      this.workspaceObservation.scheduleReconcile({ immediate: true });
    }
    if (msg.appVisible && focusedTerminalId) {
      void this.clearFocusedTerminalAttention(focusedTerminalId);
    }
    if (msg.workspaceNotificationMutes !== undefined)
      metadata.workspaceNotificationMutes = msg.workspaceNotificationMutes;
    if (msg.agentNotificationMutes !== undefined)
      metadata.agentNotificationMutes = msg.agentNotificationMutes;
    if (msg.notificationMode !== undefined) metadata.notificationMode = msg.notificationMode;
    if (metadata.pushToken) this.renewPushSubscription(metadata);
  }

  private async clearFocusedTerminalAttention(terminalId: string): Promise<void> {
    const terminalManager = this.terminalManager;
    if (!terminalManager) {
      return;
    }
    try {
      await terminalManager.clearTerminalAttention(terminalId);
    } catch (error) {
      this.sessionLogger.warn({ err: error, terminalId }, "Failed to clear terminal attention");
    }
  }

  /** The lease carries the device's workspace mutes so push delivery can honor them. */
  private renewPushSubscription(
    metadata: {
      pushToken: string | null;
      workspaceNotificationMutes?: import("@getpaseo/protocol/workspace-notifications").WorkspaceNotificationMutes;
      agentNotificationMutes?: import("@getpaseo/protocol/agent-notifications").AgentNotificationMutes;
      notificationMode?: import("@getpaseo/protocol/agent-attention-notification").NotificationMode;
      appBadge?: import("@getpaseo/protocol/app-badge").PushAppBadge;
      notificationSound?: import("@getpaseo/protocol/notification-sound").NotificationSoundId;
    },
    preferences?: Parameters<PushNotifications["renew"]>[1],
  ): void {
    if (!metadata.pushToken) return;
    this.pushNotifications.renew(metadata.pushToken, preferences, {
      // "Mine" matches prompts by this connection's principal and client.
      ...promptNotificationSource({ clientId: this.clientId, principalId: this.principalId }),
      mode: metadata.notificationMode ?? "all",
      workspaceNotificationMutes: metadata.workspaceNotificationMutes,
      agentNotificationMutes: metadata.agentNotificationMutes,
      appBadge: metadata.appBadge,
      notificationSound: metadata.notificationSound,
    });
  }

  /**
   * Handle push token registration
   */
  private handleRegisterPushToken(
    token: string,
    preferences?: Parameters<PushNotifications["renew"]>[1],
    workspaceNotificationMutes?: import("@getpaseo/protocol/workspace-notifications").WorkspaceNotificationMutes,
    notificationMode?: import("@getpaseo/protocol/agent-attention-notification").NotificationMode,
    appBadge?: import("@getpaseo/protocol/app-badge").PushAppBadge,
    notificationSound?: import("@getpaseo/protocol/notification-sound").NotificationSoundId,
    voipToken?: string,
    agentNotificationMutes?: import("@getpaseo/protocol/agent-notifications").AgentNotificationMutes,
  ): void {
    const metadata = this.currentClientMetadata();
    metadata.pushToken = token;
    if (notificationMode !== undefined) metadata.notificationMode = notificationMode;
    // Each registration states the whole choice; one without it asks for no number.
    metadata.appBadge = appBadge;
    metadata.notificationSound = notificationSound;
    if (workspaceNotificationMutes !== undefined)
      metadata.workspaceNotificationMutes = workspaceNotificationMutes;
    // Only a build with incoming call push sends this; an older or normal phone leaves it out and
    // its previous token (if any) keeps its lease.
    if (voipToken !== undefined) {
      this.voipRing?.register(voipToken, {
        principalId: this.principalId,
        clientId: this.clientId,
      });
      metadata.voipToken = voipToken;
    }
    if (agentNotificationMutes !== undefined)
      metadata.agentNotificationMutes = agentNotificationMutes;
    this.renewPushSubscription(metadata, preferences);
    this.sessionLogger.info("Registered push token");
  }

  /**
   * Handle list commands request for an agent
   */
  private async handleListCommandsRequest(
    msg: Extract<SessionInboundMessage, { type: "list_commands_request" }>,
  ): Promise<void> {
    const { agentId, requestId, draftConfig } = msg;
    this.sessionLogger.debug(
      { agentId, draftConfig },
      `Handling list commands request for agent ${agentId}`,
    );

    try {
      const existing = this.agentManager.getAgent(agentId);
      // Check the record even when loaded: a timeline read loads an archived agent for history,
      // and listing its commands would start the provider process.
      const stored = await this.agentStorage.get(agentId);
      // An agent that is not loaded is answered from the list its session last reported, so
      // reading commands does not resume the provider session and wait for it to be ready.
      const known =
        !existing && stored && !stored.archivedAt
          ? knownStoredCommands(this.agentManager, stored)
          : undefined;
      if (known) {
        observeRequestPhase(this.delivery.requestTimings, "lookup");
        observeRequestPhase(this.delivery.requestTimings, "provider");
        this.emit({
          type: "list_commands_response",
          payload: { agentId, commands: known, error: null, requestId },
        });
        observeRequestPhase(this.delivery.requestTimings, "serialize");
        return;
      }
      const agent =
        !stored?.archivedAt && (existing || stored)
          ? await ensureAgentLoaded(agentId, {
              agentManager: this.agentManager,
              agentStorage: this.agentStorage,
              purpose: "history",
              logger: this.sessionLogger,
            })
          : null;

      observeRequestPhase(this.delivery.requestTimings, "lookup");
      if (agent?.session) {
        let commands: Awaited<ReturnType<AgentManager["listAgentCommands"]>>;
        try {
          commands = dedupeSlashCommands(await this.agentManager.listAgentCommands(agentId));
        } finally {
          observeRequestPhase(this.delivery.requestTimings, "provider");
        }
        rememberAgentCommands(this.agentManager, agent, commands);
        this.emit({
          type: "list_commands_response",
          payload: { agentId, commands, error: null, requestId },
        });
        observeRequestPhase(this.delivery.requestTimings, "serialize");
        return;
      }

      if (!agent && draftConfig) {
        const sessionConfig: AgentSessionConfig = {
          provider: draftConfig.provider,
          cwd: expandTilde(draftConfig.cwd),
          ...(draftConfig.modeId ? { modeId: draftConfig.modeId } : {}),
          ...(draftConfig.model ? { model: draftConfig.model } : {}),
          ...(draftConfig.thinkingOptionId
            ? { thinkingOptionId: draftConfig.thinkingOptionId }
            : {}),
        };

        let commands: Awaited<ReturnType<AgentManager["listDraftCommands"]>>;
        try {
          // Repeated draft lookups (typing in a new chat) share one provider probe and listing.
          commands = dedupeSlashCommands(
            await readDraftCommands(this.agentManager, this.daemonConfigStore, sessionConfig),
          );
        } finally {
          observeRequestPhase(this.delivery.requestTimings, "provider");
        }
        this.emit({
          type: "list_commands_response",
          payload: { agentId, commands, error: null, requestId },
        });
        observeRequestPhase(this.delivery.requestTimings, "serialize");
        return;
      }

      this.emit({
        type: "list_commands_response",
        payload: {
          agentId,
          commands: [],
          error: agent ? `Agent does not support listing commands` : `Agent not found: ${agentId}`,
          requestId,
        },
      });
      observeRequestPhase(this.delivery.requestTimings, "serialize");
    } catch (error) {
      this.sessionLogger.error({ err: error, agentId, draftConfig }, "Failed to list commands");
      this.emit({
        type: "list_commands_response",
        payload: { agentId, commands: [], error: getErrorMessage(error), requestId },
      });
      observeRequestPhase(this.delivery.requestTimings, "serialize");
    }
  }

  /**
   * Handle agent permission response from user
   */
  private async handleAgentPermissionResponse({
    agentId,
    requestId,
    response,
    answeredBy,
  }: Extract<SessionInboundMessage, { type: "agent_permission_response" }>): Promise<void> {
    try {
      // Approving, or answering a question, steers the chat like a message does. Denying is free,
      // but words sent with a denial reach the model too.
      if (response.behavior !== "deny") await this.assertDeviceMaySpeakInto(agentId);
      if (response.behavior !== "deny" || response.message) this.noteLimitedSteering(agentId);
      // Site sign-in prompts carry credentials in the response; they never reach the provider
      // path, logs or the echo below.
      const sitePrompt = await this.agentManager.respondSitePrompt(agentId, requestId, response, {
        owner: this.allowsOwnerAccountTransfer(),
        person: answeredBy === "person",
        mayEnterKeys: mayEnterKeys({
          authorization: this.authorization,
          isPerson: !isPluginConnection(this.clientId) && !this.viewerDesktop,
          roots: async () =>
            (await this.workspaceRegistry.listActive()).map((workspace) => workspace.cwd),
        }),
        mayPublish: async (projectId: string, cwd: string) => {
          if (!this.isOwnerClient()) return false;
          const access = await this.resolveAgentWorkflowAccess(agentId);
          return (
            access?.projectId === projectId &&
            access.cwd === cwd &&
            (await access.authorize("publish"))
          );
        },
      });
      if (sitePrompt) {
        // `sitePrompt` is the host's sanitized decision, never the client's `response`.
        if (this.delivery.isModern(this.delivery.currentSource)) {
          this.delivery.reply({
            type: "agent_permission_resolved",
            payload: { agentId, requestId, resolution: sitePrompt },
          });
        }
        return;
      }
      await respondToAgentPermission({
        agentManager: this.agentManager,
        agentId,
        requestId,
        response,
        logger: this.sessionLogger,
        ownerDecision: ownerDecisionFor({ ownerClient: this.isOwnerClient(), answeredBy }),
      });
      // COMPAT(ownedSubscriptions): added in v0.8.0, remove after 2027-03-09.
      // Legacy clients consume the single domain resolution; modern request outcomes
      // are independent of whether this socket (or its logical Session) observes it.
      if (this.delivery.isModern(this.delivery.currentSource)) {
        this.delivery.reply({
          type: "agent_permission_resolved",
          payload: { agentId, requestId, resolution: response },
        });
      }
    } catch (error) {
      this.sessionLogger.error(
        { err: error, agentId, requestId },
        "Failed to respond to permission",
      );
      this.emit({
        type: "activity_log",
        payload: {
          id: uuidv4(),
          timestamp: new Date(),
          type: "error",
          content: `Failed to respond to permission: ${getErrorMessage(error)}`,
        },
      });
      throw error;
    }
  }

  /**
   * A spoken answer passes the checks a tapped one does. It is never the Owner's own tap, so
   * it cannot allow anything in a shared chat.
   */
  private async answerPermissionByVoice(
    message: Extract<SessionInboundMessage, { type: "agent_permission_response" }>,
  ): Promise<void> {
    const { agentId, requestId, response } = message;
    const lockMs = ambleUiLockWindow(message);
    if (lockMs > 0 && this.computerUse?.isAmbleUnderControl(lockMs))
      throw new Error(AMBLE_UI_LOCKED);
    if (
      !this.authorization.allowsInbound(message) ||
      (this.isLimitedDevice() && !(await this.deviceMayName(message)))
    )
      throw new Error(`Session is not authorized for ${message.type}`);
    if (response.behavior !== "deny") await this.assertDeviceMaySpeakInto(agentId);
    if (response.behavior !== "deny" || response.message) this.noteLimitedSteering(agentId);
    await respondToAgentPermission({
      agentManager: this.agentManager,
      agentId,
      requestId,
      response,
      logger: this.sessionLogger,
      ownerDecision: false,
    });
  }

  private async handleDirectorySuggestionsRequest(msg: DirectorySuggestionsRequest): Promise<void> {
    const { query, limit, requestId, cwd, includeFiles, includeDirectories, matchMode } = msg;

    try {
      const workspaceCwd = cwd?.trim();
      const searchesWorkspace = Boolean(workspaceCwd);
      const homeRoot = process.env.HOME ?? homedir();
      // readdir on TCC-protected folders under ~/Library blocks forever for a process that cannot
      // show a consent prompt, so discovery never starts one.
      const excludedDiscoveryPaths =
        !searchesWorkspace && process.platform === "darwin" ? [join(homeRoot, "Library")] : [];
      const searchRoot = workspaceCwd ? expandTilde(workspaceCwd) : homeRoot;
      const foundEntries = await searchDirectoryEntries({
        root: searchRoot,
        query,
        pathFormat: searchesWorkspace ? "relative" : "absolute",
        pathQueryPolicy: searchesWorkspace ? "slashes" : "rooted",
        blankQueryBehavior: searchesWorkspace ? "children" : "none",
        rootAliases: searchesWorkspace ? [] : ["~"],
        traversableHiddenDirectoryNames: searchesWorkspace
          ? WORKSPACE_SEARCH_HIDDEN_DIRECTORIES
          : [],
        confidentResultScanThreshold: searchesWorkspace ? undefined : 5_000,
        respectGitIgnore: searchesWorkspace,
        excludedDiscoveryPaths,
        includeFiles,
        includeDirectories,
        matchMode,
        limit,
      });
      const entries = foundEntries.filter(
        (entry) =>
          !this.daemonState.reachesDaemonState({ cwd: searchRoot, relativePath: entry.path }),
      );
      const directories = entries
        .filter((entry) => entry.kind === "directory")
        .map((entry) => entry.path);
      this.emit({
        type: "directory_suggestions_response",
        payload: {
          directories,
          entries,
          error: null,
          requestId,
        },
      });
    } catch (error) {
      this.emit({
        type: "directory_suggestions_response",
        payload: {
          directories: [],
          entries: [],
          error: error instanceof Error ? error.message : String(error),
          requestId,
        },
      });
    }
  }

  private async handlePaseoWorktreeListRequest(
    msg: Extract<SessionInboundMessage, { type: "paseo_worktree_list_request" }>,
  ): Promise<void> {
    return handleWorktreeListRequest(
      {
        emit: (message) => this.emit(message),
        paseoHome: this.paseoHome,
        workspaceGitService: this.workspaceGitService,
      },
      msg,
    );
  }

  private async handleListManagedWorktreesRequest(
    msg: Extract<SessionInboundMessage, { type: "list_managed_worktrees_request" }>,
  ): Promise<void> {
    return handleListManagedWorktreesRequestMessage(
      {
        emit: (message) => this.emit(message),
        // Repeated Refresh presses share one scan instead of stacking them.
        listManagedWorktrees: () =>
          (this.managedWorktreeListing ??= this.listManagedWorktreesForRetention({
            measureSizes: true,
          }).finally(() => {
            this.managedWorktreeListing = null;
          })),
      },
      msg,
    );
  }

  private buildArchiveDependencies(): ArchiveDependencies {
    return this.buildWorkspaceArchiveDependencies();
  }

  private async handlePaseoWorktreeArchiveRequest(
    msg: Extract<SessionInboundMessage, { type: "paseo_worktree_archive_request" }>,
  ): Promise<void> {
    const dependencies = {
      ...this.buildWorkspaceArchiveDependencies(),
      workspaceGitService: this.workspaceGitService,
      workspaceArchive: this.createWorkspaceArchive(),
      emit: (message: SessionOutboundMessage) => this.emit(message),
      // COMPAT(workspaceArchiveWarnings): added in v0.22.0, remove after 2027-06-15 once client floor >= v0.22.0.
      skipBuiltInChecks: !this.supports(CLIENT_CAPS.workspaceArchiveWarnings),
    };
    if (!msg.onlyIfRemovable) return handleWorktreeArchiveRequest(dependencies, msg);
    // Settings removal (ADR-0448): the same safety check as cleanup, never forced.
    // A check that fails must still answer: the client waits for this response without a timeout.
    const blocker = msg.worktreePath
      ? await this.findManagedWorktreeBlocker(msg.worktreePath).catch(
          () => "Git could not check the worktree.",
        )
      : "No worktree was named.";
    if (blocker) {
      this.emit({
        type: "paseo_worktree_archive_response",
        payload: {
          success: false,
          removedAgents: [],
          error: { code: "NOT_ALLOWED", message: blocker },
          requestId: msg.requestId,
        },
      });
      return;
    }
    const preserving = {
      ...this.buildWorkspaceArchiveDependencies(),
      preserveUncommittedChanges: true,
    };
    return handleWorktreeArchiveRequest(
      {
        ...preserving,
        ...dependencies,
        preserveUncommittedChanges: true,
        workspaceArchive: this.workspaceArchiveFactory(preserving),
      },
      { ...msg, scope: "worktree", force: false, confirmDiscardUncommittedChanges: undefined },
    );
  }

  /** Why a worktree must stay, read fresh right before a removal; null when it may go. */
  private async findManagedWorktreeBlocker(path: string): Promise<string | null> {
    const matches = createRealpathAwarePathMatcher(path);
    const entries = await this.listManagedWorktreesForRetention({
      measureSizes: false,
      onlyPath: path,
    });
    const entry = entries.find((candidate) => matches(candidate.path));
    if (!entry) return "This is not a worktree Amble manages.";
    return entry.removable ? null : (entry.notRemovableReason ?? "The worktree was left in place.");
  }

  private async listManagedWorktreesForRetention(options: {
    measureSizes: boolean;
    onlyPath?: string;
  }) {
    return listManagedWorktreesForSettings({
      onlyPath: options.onlyPath,
      listWorkspaces: async () =>
        (await this.workspaceRegistry.listActive())
          .filter((workspace) => !workspace.archivedAt)
          .map((workspace) => ({
            workspaceId: workspace.workspaceId,
            cwd: workspace.cwd,
            worktreeRoot: workspace.worktreeRoot,
            mainRepoRoot: workspace.mainRepoRoot,
            title: workspace.title,
            displayName: workspace.displayName,
          })),
      listWorktreesForRepo: (repoRoot) =>
        listPaseoWorktrees({
          cwd: repoRoot,
          paseoHome: this.paseoHome,
          worktreesRoot: this.worktreesRoot,
        }),
      // A chat that is saved but not loaded (after a restart) still owns its worktree.
      listAgents: async () => [
        ...this.agentManager.listAgents().map((agent) => ({
          id: agent.id,
          cwd: agent.cwd,
          workspaceId: agent.workspaceId ?? null,
          lifecycle: agent.lifecycle,
        })),
        ...(await this.agentStorage.listActive()).map((record) => ({
          id: record.id,
          cwd: record.cwd,
          workspaceId: record.workspaceId ?? null,
          lifecycle: "saved",
        })),
      ],
      listTerminalCwds: () => this.terminalManager?.listDirectories() ?? [],
      ...(options.measureSizes ? {} : { measureSize: async () => null }),
    });
  }

  /**
   * Automatic worktree cleanup (ADR-0448). Installs the daemon-wide trigger that runs after a
   * worktree is created or archived. Off unless the person turned it on in Settings.
   */
  private installWorktreeRetention(): void {
    const trigger = createWorktreeRetentionTrigger({
      logger: this.sessionLogger,
      run: () =>
        runWorktreeCleanup({
          getSettings: () => {
            const config = this.daemonConfigStore.get();
            return resolveWorktreeRetentionSettings({
              autoCleanup: config.worktreeAutoCleanup,
              keepCount: config.worktreeKeepCount,
            });
          },
          listManagedWorktrees: async () =>
            (await this.listManagedWorktreesForRetention({ measureSizes: false })).map((entry) => ({
              path: entry.path,
              lastUsedAt: entry.lastUsedAt ? Date.parse(entry.lastUsedAt) : null,
              ownedByLiveChat: entry.ownedByLiveChat,
              // Any other reason it cannot be removed keeps it out of cleanup.
              isCwdOfRunningAgentOrTerminal: !entry.removable && !entry.ownedByLiveChat,
            })),
          isAmbleOwned: createAmbleOwnershipCheck({
            paseoHome: this.paseoHome,
            worktreesRoot: this.worktreesRoot,
          }),
          removeWorktree: createArchiveWorktreeRemover(() => this.buildArchiveDependencies()),
          findBlocker: (path) => this.findManagedWorktreeBlocker(path),
          logger: this.sessionLogger,
        }),
    });
    this.worktreeRetentionTrigger = trigger;
    setWorktreeRetentionTrigger(trigger);
  }

  private async listAllTerminals(): Promise<TerminalSession[]> {
    const terminalManager = this.terminalManager;
    if (!terminalManager) {
      return [];
    }
    const directories = terminalManager.listDirectories();
    const terminalsByDirectory = await Promise.all(
      directories.map((cwd) => terminalManager.getTerminals(cwd)),
    );
    return terminalsByDirectory.flat();
  }

  // A terminal belongs to the workspace it carries, whatever its cwd. Needs-input stays: the
  // terminal is still waiting on the user, like an agent's pending permission.
  private async clearWorkspaceTerminalAttention(workspaceId: string): Promise<void> {
    const terminalManager = this.terminalManager;
    if (!terminalManager) {
      return;
    }
    const finishedTerminals = (await this.listAllTerminals()).filter(
      (terminal) =>
        terminal.workspaceId === workspaceId &&
        terminal.getActivity()?.attentionReason === "finished",
    );
    for (const terminal of finishedTerminals) {
      await terminalManager.clearTerminalAttention(terminal.id);
    }
  }

  private async listTerminalActivityContributions(): Promise<
    Array<{ cwd: string; workspaceId?: string; activity: TerminalActivity | null }>
  > {
    return (await this.listAllTerminals()).map((session) => {
      const contribution: { cwd: string; workspaceId?: string; activity: TerminalActivity | null } =
        {
          cwd: session.cwd,
          activity: session.getActivity(),
        };
      if (session.workspaceId) {
        contribution.workspaceId = session.workspaceId;
      }
      return contribution;
    });
  }

  /**
   * Build the current agent list payload (live + persisted), optionally filtered by labels.
   */
  private listAgentPayloads(
    filter?: Parameters<AgentDirectory["list"]>[0],
  ): Promise<AgentSnapshotPayload[]> {
    return this.agentDirectory.list(filter);
  }

  private async resolveAgentIdentifier(
    identifier: string,
  ): Promise<{ ok: true; agentId: string } | { ok: false; notFound: boolean; error: string }> {
    const trimmed = identifier.trim();
    if (!trimmed) {
      return { ok: false, notFound: false, error: "Agent identifier cannot be empty" };
    }

    // An internal agent, live or recently archived, is addressable by its exact
    // id and nothing else: the caller that created it holds the id, and no
    // listing ever includes it.
    if (this.agentManager.getAgent(trimmed) || this.agentManager.getRetiredInternalAgent(trimmed)) {
      return { ok: true, agentId: trimmed };
    }

    // A complete agent ID names one agent. When none has it, no prefix or
    // title answers for it, so a command never acts on a different agent.
    if (FULL_AGENT_ID_PATTERN.test(trimmed)) {
      const record = await this.agentStorage.get(trimmed);
      if (record && !record.internal) return { ok: true, agentId: trimmed };
      return { ok: false, notFound: true, error: `Agent not found: ${trimmed}` };
    }

    // Explicit identifier resolution admits archived agents by ID prefix.
    const stored = await this.agentStorage.listAll();
    const storedRecords = stored.filter((record) => !record.internal);
    const knownIds = new Set<string>();
    for (const record of storedRecords) {
      knownIds.add(record.id);
    }
    for (const agent of this.agentManager.listAgents()) {
      knownIds.add(agent.id);
    }

    if (knownIds.has(trimmed)) {
      return { ok: true, agentId: trimmed };
    }

    const prefixMatches = Array.from(knownIds).filter((id) => id.startsWith(trimmed));
    if (prefixMatches.length === 1) {
      return { ok: true, agentId: prefixMatches[0] };
    }
    if (prefixMatches.length > 1) {
      return {
        ok: false,
        notFound: false,
        error: `Agent identifier "${trimmed}" is ambiguous (${prefixMatches
          .slice(0, 5)
          .map((id) => id.slice(0, 8))
          .join(", ")}${prefixMatches.length > 5 ? ", …" : ""})`,
      };
    }

    const titleMatches = storedRecords.filter((record) => record.title === trimmed);
    if (titleMatches.length === 1) {
      return { ok: true, agentId: titleMatches[0].id };
    }
    if (titleMatches.length > 1) {
      return {
        ok: false,
        notFound: false,
        error: `Agent title "${trimmed}" is ambiguous (${titleMatches
          .slice(0, 5)
          .map((r) => r.id.slice(0, 8))
          .join(", ")}${titleMatches.length > 5 ? ", …" : ""})`,
      };
    }

    return { ok: false, notFound: true, error: `Agent not found: ${trimmed}` };
  }

  /**
   * An agent that is no longer live, in its settled form: the retained snapshot
   * of a recently archived internal agent, else its stored record. Null when
   * neither exists, and for a stored internal record, which is never served.
   */
  private async readSettledAgent(
    agentId: string,
  ): Promise<{ record: StoredAgentRecord; lastMessage: string | null } | null> {
    const retired = this.agentManager.getRetiredInternalAgent(agentId);
    if (retired) {
      return { record: retired.record, lastMessage: retired.lastMessage };
    }
    const record = await this.agentStorage.get(agentId);
    if (!record || record.internal) {
      return null;
    }
    return { record, lastMessage: await this.agentManager.getLastAssistantMessage(agentId) };
  }

  private async getAgentPayloadById(agentId: string): Promise<AgentSnapshotPayload | null> {
    const live = this.agentManager.getAgent(agentId);
    if (live) {
      const payload = await this.buildAgentPayload(live);
      return this.isProviderVisibleToClient(payload.provider) ? payload : null;
    }

    const settled = await this.readSettledAgent(agentId);
    if (!settled) {
      return null;
    }
    const payload = this.buildStoredAgentPayload(settled.record);
    return this.isProviderVisibleToClient(payload.provider) ? payload : null;
  }

  private async resolveDelegationRootWorkspaceId(agentId: string): Promise<string | null> {
    const seen = new Set<string>();
    let currentAgentId = agentId;

    while (true) {
      if (seen.has(currentAgentId)) {
        return null;
      }
      seen.add(currentAgentId);

      const live = this.agentManager.getAgent(currentAgentId);
      const source = live ?? (await this.agentStorage.get(currentAgentId));
      if (!source) {
        return null;
      }
      if ("archivedAt" in source && source.archivedAt) {
        return null;
      }

      const parentAgentId = getParentAgentIdFromLabels(source.labels);
      if (!parentAgentId) {
        return source.workspaceId ?? null;
      }
      currentAgentId = parentAgentId;
    }
  }

  private async buildActiveProjectPlacementsByWorkspaceId(
    includeProjectless = true,
  ): Promise<Map<string, ProjectPlacementPayload | null>> {
    const [persistedWorkspaces, persistedProjects] = await Promise.all([
      this.workspaceRegistry.listActive(),
      this.projectRegistry.list(),
    ]);
    const activeProjects = new Map(
      persistedProjects
        .filter((project) => !project.archivedAt)
        .map((project) => [project.projectId, project] as const),
    );
    const placementsByWorkspaceId = new Map<string, ProjectPlacementPayload | null>();

    const pairs = persistedWorkspaces.flatMap((workspace) => {
      if (workspace.archivedAt) return [];
      if (workspace.projectId === null) {
        if (includeProjectless) {
          placementsByWorkspaceId.set(workspace.workspaceId, null);
        }
        return [];
      }
      const project = activeProjects.get(workspace.projectId);
      if (!project) return [];
      return [{ workspace, project }];
    });
    const placements = await Promise.all(
      pairs.map(({ workspace, project }) =>
        this.buildProjectPlacementForWorkspace(workspace, project),
      ),
    );
    for (let i = 0; i < pairs.length; i += 1) {
      placementsByWorkspaceId.set(pairs[i].workspace.workspaceId, placements[i]);
    }

    return placementsByWorkspaceId;
  }

  private async collectFetchAgentsEntries(params: {
    candidates: AgentSnapshotPayload[];
    limit: number;
    getPlacement: (workspaceId: string | undefined) => Promise<{
      project: ProjectPlacementPayload | null;
      workspace: PersistedWorkspaceRecord | null;
    } | null>;
    filter: AgentUpdatesFilter | undefined;
    includeProjectless: boolean;
    search?: string;
    conversationSearch?: ReturnType<typeof createConversationSearch>;
  }): Promise<FetchAgentsResponseEntry[]> {
    const { candidates, limit, getPlacement, filter, includeProjectless, search } = params;
    const { conversationSearch } = params;
    const matchesSearch = search
      ? prepareAgentHistoryQuery(search, { oneWorkspace: Boolean(filter?.workspaceId) })
      : null;
    const matchedEntries: FetchAgentsResponseEntry[] = [];
    const batchSize = 25;
    for (
      let start = 0;
      start < candidates.length && matchedEntries.length <= limit;
      start += batchSize
    ) {
      const batch = candidates.slice(start, start + batchSize);
      const batchEntries = await Promise.all(
        batch.map(async (agent) => {
          const resolved = await getPlacement(agent.workspaceId);
          if (!resolved || (!includeProjectless && !resolved.project)) return null;
          const workspace = search ? await this.workspaceForAgentSearch(agent, resolved) : null;
          return { entry: { agent, project: resolved.project }, workspace };
        }),
      );
      for (const candidate of batchEntries) {
        if (!candidate) {
          continue;
        }
        const { entry, workspace } = candidate;
        if (
          !matchesAgentUpdatesFilter({
            agent: entry.agent,
            project: entry.project,
            filter,
          })
        ) {
          continue;
        }
        let matched: FetchAgentsResponseEntry | null = entry;
        // The workspace joins the candidate so a workspace without a project is found by its name.
        if (conversationSearch)
          matched = await conversationSearch.match({ ...entry, workspace: workspace ?? undefined });
        else if (matchesSearch && !matchesSearch({ ...entry, workspace })) matched = null;
        if (!matched) continue;
        matchedEntries.push(matched);
        if (matchedEntries.length > limit) {
          break;
        }
      }
    }
    return matchedEntries;
  }

  /**
   * Inclusive discovery for the requesting source. Exact-ID reads never pass through this.
   * COMPAT(backgroundAgents): added in v0.15.0, remove after 2027-05-03 once client floor
   * >= v0.15.0. Sources without the capability see background workspaces' agents only.
   */
  private resolveBackgroundVisibility(
    includeBackground: boolean | undefined,
  ): BackgroundVisibility {
    if (!includeBackground) return false;
    return this.supports(CLIENT_CAPS.backgroundAgents) ? true : "workspaces";
  }

  private async listFetchAgentsEntries(
    request: AgentDirectoryRequestMessage,
    backgroundVisibility: BackgroundVisibility,
    options?: {
      includeProjectless?: boolean;
      conversationSearch?: ReturnType<typeof createConversationSearch>;
    },
  ): Promise<{
    entries: FetchAgentsResponseEntry[];
    pageInfo: FetchAgentsResponsePageInfo;
    searchTruncated?: boolean;
  }> {
    const includeProjectless =
      options?.includeProjectless ?? this.supports(CLIENT_CAPS.projectlessWorkspaces);
    const filter = this.resolveFetchAgentsFilter(request);
    const scope = request.type === "fetch_agents_request" ? request.scope : undefined;
    const sort = this.agentsPager.normalizeSort(request.sort);
    const limit = request.page?.limit ?? 200;
    const cursorToken = request.page?.cursor;
    const activePlacementsByWorkspaceId =
      scope === "active"
        ? await this.buildActiveProjectPlacementsByWorkspaceId(includeProjectless)
        : null;

    if (request.type === "fetch_agents_request" && !request.sort?.length) {
      return this.queryFetchAgents({
        filter,
        order: request.order,
        backgroundVisibility,
        activePlacementsByWorkspaceId,
        includeProjectless,
        limit,
        cursorToken,
      });
    }

    return this.listSortedFetchAgentsEntries({
      request,
      filter,
      backgroundVisibility,
      activePlacementsByWorkspaceId,
      includeProjectless,
      sort,
      limit,
      cursorToken,
      conversationSearch: options?.conversationSearch,
    });
  }

  private resolveFetchAgentsFilter(
    request: AgentDirectoryRequestMessage,
  ): AgentUpdatesFilter | undefined {
    if (request.filter?.archivedOnly) {
      return { ...request.filter, includeArchived: true };
    }
    if (
      request.type === "fetch_agent_history_request" &&
      request.filter?.includeArchived === undefined
    ) {
      return { ...request.filter, includeArchived: true };
    }
    return request.filter;
  }

  private async queryFetchAgents(input: {
    filter: AgentUpdatesFilter | undefined;
    order?: "updated_at" | "attention";
    backgroundVisibility: BackgroundVisibility;
    activePlacementsByWorkspaceId: Map<string, ProjectPlacementPayload | null> | null;
    includeProjectless: boolean;
    limit: number;
    cursorToken: string | undefined;
  }): Promise<{ entries: FetchAgentsResponseEntry[]; pageInfo: FetchAgentsResponsePageInfo }> {
    const {
      filter,
      order,
      backgroundVisibility,
      activePlacementsByWorkspaceId,
      includeProjectless,
      limit,
      cursorToken,
    } = input;
    try {
      const result = await this.agentDirectory.queryAgents(
        {
          query: filter?.query,
          order,
          workspaceId: filter?.workspaceId,
          cwd: filter?.cwd,
          statuses: filter?.statuses,
          labels: filter?.labels,
          projectKeys: filter?.projectKeys,
          requiresAttention: filter?.requiresAttention,
          thinkingOptionId: filter?.thinkingOptionId,
          includeArchived: filter?.includeArchived,
          archivedOnly: filter?.archivedOnly,
          excludeSubagents: filter?.excludeSubagents,
          includeBackground: backgroundVisibility,
          activePlacementsByWorkspaceId,
          requireProjectPlacement: true,
          includeProjectless,
          limit,
          cursor: cursorToken,
        },
        (listFilter) => this.listAgentPayloads(listFilter),
      );
      return {
        entries: result.entries,
        pageInfo: {
          nextCursor: result.nextCursor,
          prevCursor: cursorToken ?? null,
          hasMore: result.hasMore,
          totalCount: result.totalCount,
        },
      };
    } catch (error) {
      if (error instanceof CursorError) {
        throw new SessionRequestError("invalid_cursor", error.message);
      }
      throw error;
    }
  }

  private createAgentPlacementLookup(
    activePlacementsByWorkspaceId: Map<string, ProjectPlacementPayload | null> | null,
  ): (workspaceId: string | undefined) => Promise<{
    project: ProjectPlacementPayload | null;
    workspace: PersistedWorkspaceRecord | null;
  } | null> {
    const placementByWorkspaceId = new Map<
      string,
      Promise<{
        project: ProjectPlacementPayload | null;
        workspace: PersistedWorkspaceRecord | null;
      } | null>
    >();
    return (workspaceId) => {
      if (!workspaceId) return Promise.resolve(null);
      if (activePlacementsByWorkspaceId) {
        if (!activePlacementsByWorkspaceId.has(workspaceId)) {
          return Promise.resolve(null);
        }
        return Promise.resolve({
          project: activePlacementsByWorkspaceId.get(workspaceId) ?? null,
          workspace: null,
        });
      }
      const existing = placementByWorkspaceId.get(workspaceId);
      if (existing) return existing;
      const placementPromise = this.resolveWorkspacePlacementEntry(workspaceId);
      placementByWorkspaceId.set(workspaceId, placementPromise);
      return placementPromise;
    };
  }

  private async filterSortedAgentCandidates(input: {
    candidates: AgentSnapshotPayload[];
    filter: AgentUpdatesFilter | undefined;
    activePlacementsByWorkspaceId: Map<string, ProjectPlacementPayload | null> | null;
    includeProjectless: boolean;
    getPlacement: (workspaceId: string | undefined) => Promise<{
      project: ProjectPlacementPayload | null;
      workspace: PersistedWorkspaceRecord | null;
    } | null>;
  }): Promise<AgentSnapshotPayload[]> {
    const { candidates, filter, activePlacementsByWorkspaceId, includeProjectless, getPlacement } =
      input;
    const prefiltered = filter
      ? candidates.filter((agent) => matchesAgentSnapshotFilters(agent, filter))
      : candidates;

    const projectKeys =
      filter?.projectKeys && filter.projectKeys.length > 0
        ? new Set(filter.projectKeys.filter((item) => item.trim().length > 0))
        : null;
    const queryText = filter?.query?.trim() ?? "";

    if (!projectKeys?.size && !queryText) {
      if (activePlacementsByWorkspaceId) {
        return prefiltered;
      }
      const uniqueWorkspaceIds = [
        ...new Set(
          prefiltered.map((agent) => agent.workspaceId).filter((id): id is string => Boolean(id)),
        ),
      ];
      const placements = await Promise.all(uniqueWorkspaceIds.map((id) => getPlacement(id)));
      const validWorkspaceIds = new Set(
        uniqueWorkspaceIds.filter((_, index) => {
          const placement = placements[index];
          return placement !== null && (includeProjectless || placement.project !== null);
        }),
      );
      return prefiltered.filter(
        (agent) => agent.workspaceId !== undefined && validWorkspaceIds.has(agent.workspaceId),
      );
    }

    const matched: AgentSnapshotPayload[] = [];
    for (const agent of prefiltered) {
      if (
        await this.matchesSortedAgentCandidate({
          agent,
          projectKeys,
          queryText,
          includeProjectless,
          getPlacement,
        })
      ) {
        matched.push(agent);
      }
    }
    return matched;
  }

  /** A workspace without a project has no placement, so a search reads its names from the record. */
  private async workspaceForAgentSearch(
    agent: AgentSnapshotPayload,
    resolved: {
      project: ProjectPlacementPayload | null;
      workspace: PersistedWorkspaceRecord | null;
    },
  ): Promise<PersistedWorkspaceRecord | null> {
    if (resolved.workspace) return resolved.workspace;
    if (resolved.project || !agent.workspaceId) return null;
    return this.workspaceRegistry.get(agent.workspaceId);
  }

  private async matchesSortedAgentCandidate(input: {
    agent: AgentSnapshotPayload;
    projectKeys: ReadonlySet<string> | null;
    queryText: string;
    includeProjectless: boolean;
    getPlacement: (workspaceId: string | undefined) => Promise<{
      project: ProjectPlacementPayload | null;
      workspace: PersistedWorkspaceRecord | null;
    } | null>;
  }): Promise<boolean> {
    const { agent, projectKeys, queryText, includeProjectless, getPlacement } = input;
    const resolved = await getPlacement(agent.workspaceId);
    if (!resolved) return false;
    if (!includeProjectless && !resolved.project) return false;
    if (projectKeys?.size && (!resolved.project || !projectKeys.has(resolved.project.projectKey))) {
      return false;
    }
    if (!queryText) return true;
    const workspace = await this.workspaceForAgentSearch(agent, resolved);
    return Boolean(
      agentQueryMatchClass(queryText, agent, resolved.project, workspace ?? undefined),
    );
  }

  private async loadSortedAgentCandidates(input: {
    request: AgentDirectoryRequestMessage;
    filter: AgentUpdatesFilter | undefined;
    backgroundVisibility: BackgroundVisibility;
    activePlacementsByWorkspaceId: Map<string, ProjectPlacementPayload | null> | null;
    sort: SortSpec<FetchAgentsRequestSort["key"]>[];
  }): Promise<AgentSnapshotPayload[]> {
    const { request, filter, backgroundVisibility, activePlacementsByWorkspaceId, sort } = input;
    const workspaceIdFilter = filter?.workspaceId?.trim();
    let agents = await this.listAgentPayloads({
      workspaceIds: workspaceIdFilter ? [workspaceIdFilter] : undefined,
      labels: filter?.labels,
      includeArchived: filter?.includeArchived,
      includeBackground: backgroundVisibility,
      includeUnavailablePersisted: request.type === "fetch_agent_history_request",
    });
    if (workspaceIdFilter) {
      agents = agents.filter((agent) => agent.workspaceId === workspaceIdFilter);
    }
    if (activePlacementsByWorkspaceId) {
      agents = agents.filter(
        (agent) =>
          !agent.archivedAt &&
          agent.workspaceId != null &&
          activePlacementsByWorkspaceId.has(agent.workspaceId),
      );
    }
    return [...agents].sort((left, right) => this.agentsPager.compare(left, right, sort));
  }

  private async listSortedFetchAgentsEntries(input: {
    request: AgentDirectoryRequestMessage;
    filter: AgentUpdatesFilter | undefined;
    backgroundVisibility: BackgroundVisibility;
    activePlacementsByWorkspaceId: Map<string, ProjectPlacementPayload | null> | null;
    includeProjectless: boolean;
    sort: SortSpec<FetchAgentsRequestSort["key"]>[];
    limit: number;
    cursorToken: string | undefined;
    conversationSearch?: ReturnType<typeof createConversationSearch>;
  }): Promise<{ entries: FetchAgentsResponseEntry[]; pageInfo: FetchAgentsResponsePageInfo }> {
    const {
      request,
      filter,
      backgroundVisibility,
      activePlacementsByWorkspaceId,
      includeProjectless,
      sort,
      limit,
      cursorToken,
    } = input;
    const decodedCursor = cursorToken ? this.decodeAgentCursor(cursorToken, sort) : null;
    let candidates = await this.loadSortedAgentCandidates({
      request,
      filter,
      backgroundVisibility,
      activePlacementsByWorkspaceId,
      sort,
    });
    const getPlacement = this.createAgentPlacementLookup(activePlacementsByWorkspaceId);

    let totalCount: number | undefined;
    if (request.type === "fetch_agents_request") {
      candidates = await this.filterSortedAgentCandidates({
        candidates,
        filter,
        activePlacementsByWorkspaceId,
        includeProjectless,
        getPlacement,
      });
      totalCount = candidates.length;
    } else if (!includeProjectless && !activePlacementsByWorkspaceId) {
      candidates = await this.filterSortedAgentCandidates({
        candidates,
        filter,
        activePlacementsByWorkspaceId,
        includeProjectless,
        getPlacement,
      });
    }

    if (decodedCursor) {
      candidates = candidates.filter(
        (agent) => this.agentsPager.compareWithCursor(agent, decodedCursor, sort) > 0,
      );
    }

    const matchedEntries = await this.collectFetchAgentsEntries({
      candidates,
      limit,
      getPlacement,
      filter,
      includeProjectless,
      search: agentDirectorySearchQuery(request),
      conversationSearch: input.conversationSearch,
    });
    const pagedEntries = matchedEntries.slice(0, limit);
    const hasMore = matchedEntries.length > limit;
    return {
      entries: pagedEntries,
      pageInfo: {
        nextCursor:
          hasMore && pagedEntries.length > 0
            ? this.agentsPager.encode(pagedEntries[pagedEntries.length - 1].agent, sort)
            : null,
        prevCursor: cursorToken ?? null,
        hasMore,
        ...(totalCount !== undefined ? { totalCount } : {}),
      },
    };
  }

  private readonly agentsPager = createFetchAgentsPager();

  private decodeAgentCursor(token: string, sort: SortSpec<FetchAgentsRequestSort["key"]>[]) {
    try {
      return this.agentsPager.decode(token, sort);
    } catch (error) {
      if (error instanceof CursorError) {
        throw new SessionRequestError("invalid_cursor", error.message);
      }
      throw error;
    }
  }

  private async resolveWorkspaceProjectRecord(
    workspace: PersistedWorkspaceRecord,
    projectRecord?: PersistedProjectRecord | null,
  ): Promise<PersistedProjectRecord | null> {
    if (projectRecord !== undefined) return projectRecord;
    if (!workspace.projectId) return null;
    return this.projectRegistry.get(workspace.projectId);
  }

  private async describeWorkspaceRecord(
    workspace: PersistedWorkspaceRecord,
    projectRecord?: PersistedProjectRecord | null,
    includeGitData = false,
  ): Promise<WorkspaceDescriptorPayload> {
    const resolvedProjectRecord = await this.resolveWorkspaceProjectRecord(
      workspace,
      projectRecord,
    );
    const snapshot = this.workspaceRuntimeStore.get(workspace.cwd);
    const project = resolvedProjectRecord
      ? await this.buildProjectPlacementForWorkspace(workspace, resolvedProjectRecord)
      : undefined;

    return projectWorkspaceDescriptorRecord({
      workspace,
      resolvedProjectRecord,
      snapshot,
      includeGitData,
      setupStatus: this.workspaceSetupObservation.status(workspace),
      scripts: await this.buildWorkspaceScriptPayloadSnapshot(workspace, resolvedProjectRecord),
      project,
    });
  }

  private describeWorkspaceRecordWithGitData(
    workspace: PersistedWorkspaceRecord,
    projectRecord?: PersistedProjectRecord | null,
  ): Promise<WorkspaceDescriptorPayload> {
    return this.describeWorkspaceRecord(workspace, projectRecord, true);
  }

  private async describeCreatedWorktreeWorkspace(
    result: CreateAmbleWorktreeResult,
  ): Promise<WorkspaceDescriptorPayload> {
    const projectRecord = result.workspace.projectId
      ? await this.projectRegistry.get(result.workspace.projectId)
      : null;
    return {
      id: result.workspace.workspaceId,
      projectId: result.workspace.projectId,
      projectDisplayName: projectRecord
        ? resolveProjectDisplayName(projectRecord)
        : result.workspace.projectId,
      projectCustomName: projectRecord?.customName ?? null,
      projectCustomIconRevision: projectRecord?.customIconRevision ?? null,
      projectRootPath: projectRecord?.rootPath ?? result.repoRoot,
      workspaceDirectory: result.workspace.cwd,
      setupStatus: this.workspaceSetupObservation.status(result.workspace),
      worktreeSlug: basename(result.worktree.worktreePath),
      projectKind: projectRecord?.kind ?? "git",
      workspaceKind: result.workspace.kind,
      background: result.workspace.background,
      parentWorkspaceId: result.workspace.parentWorkspaceId,
      name: resolveWorkspaceName({
        title: result.workspace.title,
        derivedDisplayName: result.worktree.branchName || result.workspace.displayName,
      }),
      title: result.workspace.title,
      pinnedAt: result.workspace.pinnedAt,
      ...(result.workspace.labels && result.workspace.labels.length > 0
        ? { labels: result.workspace.labels }
        : {}),
      metadata: result.workspace.metadata,
      archivingAt: null,
      status: "done",
      statusEnteredAt: result.workspace.createdAt,
      activityAt: null,
      createdAt: result.workspace.createdAt,
      lastUserMessageAt: null,
      diffStat: { additions: 0, deletions: 0 },
      scripts: [],
      gitRuntime: {
        currentBranch: result.worktree.branchName || null,
        remoteUrl: null,
        isPaseoOwnedWorktree: true,
        isDirty: false,
        aheadBehind: null,
        aheadOfOrigin: null,
        behindOfOrigin: null,
      },
      githubRuntime: null,
    };
  }

  private resolveWorkspaceDescriptorName(
    workspace: PersistedWorkspaceRecord,
    options: { includeGitData: boolean; snapshot?: WorkspaceGitRuntimeSnapshot | null },
  ): string {
    const snapshot =
      options.snapshot !== undefined
        ? options.snapshot
        : this.workspaceRuntimeStore.get(workspace.cwd);
    return resolveWorkspaceDescriptorName({
      workspace,
      includeGitData: options.includeGitData,
      snapshot,
    });
  }

  private async buildWorkspaceDescriptor(input: {
    workspace: PersistedWorkspaceRecord;
    projectRecord?: PersistedProjectRecord | null;
    includeGitData: boolean;
  }): Promise<WorkspaceDescriptorPayload> {
    if (input.includeGitData && input.workspace.kind !== "directory") {
      return this.describeWorkspaceRecordWithGitData(input.workspace, input.projectRecord);
    }
    return this.describeWorkspaceRecord(input.workspace, input.projectRecord);
  }

  markWorkspaceArchiving(workspaceIds: Iterable<string>, archivingAt: string): void {
    this.workspaceArchiveOperations.markArchiving(workspaceIds, archivingAt);
  }

  clearWorkspaceArchiving(workspaceIds: Iterable<string>): void {
    this.workspaceArchiveOperations.clearArchiving(workspaceIds);
  }

  private async buildWorkspaceDescriptorMap(options: {
    includeGitData: boolean;
    workspaceIds?: Iterable<string>;
  }): Promise<Map<string, WorkspaceDescriptorPayload>> {
    return this.workspaceDirectory.buildDescriptorMap(options);
  }

  // external path→workspace adapter, not ownership. Used by archive-by-path flows
  // where the request carries a worktree path (unique to one workspace) rather
  // than a workspaceId. This is a directory lookup for an archive target, not a
  // status/ownership attribution.
  private async findWorkspaceIdForCwd(cwd: string): Promise<string | null> {
    // Explicit archive administration must prefer an archived exact match to an active ancestor.
    const workspaces = await this.workspaceRegistry.listAll();
    return resolveWorkspaceIdForPath(cwd, workspaces);
  }

  private matchesWorkspaceFilter(input: {
    workspace: WorkspaceDescriptorPayload;
    filter: FetchWorkspacesRequestFilter | undefined;
  }): boolean {
    return this.workspaceDirectory.matchesFilter(input);
  }

  private async listFetchWorkspacesEntries(
    request: Extract<SessionInboundMessage, { type: "fetch_workspaces_request" }>,
    options?: { includeProjectless?: boolean },
  ): Promise<{
    entries: FetchWorkspacesResponseEntry[];
    emptyProjects: WorkspaceProjectDescriptorPayload[];
    pageInfo: FetchWorkspacesResponsePageInfo;
  }> {
    try {
      return await this.workspaceDirectory.listFetchEntries(
        {
          ...request,
          filter: {
            ...request.filter,
            ...(request.includeBackground ? { includeBackground: true } : {}),
          },
        },
        {
          includeProjectless:
            options?.includeProjectless ?? this.supports(CLIENT_CAPS.projectlessWorkspaces),
        },
      );
    } catch (error) {
      if (error instanceof CursorError) {
        throw new SessionRequestError("invalid_cursor", error.message);
      }
      throw error;
    }
  }

  private recordWorkspaceUpdateVisibility(
    subscription: WorkspaceUpdatesSubscriptionState,
    payload: WorkspaceUpdatePayload,
  ): void {
    if (payload.kind === "upsert") {
      if (payload.workspace.projectId) {
        subscription.visibleEmptyProjectIds?.delete(payload.workspace.projectId);
      }
    } else {
      if (payload.emptyProject) {
        subscription.visibleEmptyProjectIds?.add(payload.emptyProject.projectId);
      }
      if (payload.removedProjectId) {
        subscription.visibleEmptyProjectIds?.delete(payload.removedProjectId);
      }
    }
  }

  private enqueueOutboundWorkspacePayloads(
    subscription: WorkspaceUpdatesSubscriptionState,
    payloads: readonly WorkspaceUpdatePayload[],
  ): void {
    if (
      payloads.length === 0 ||
      this.workspaceUpdatesSubscriptions.get(subscription.subscriptionId) !== subscription
    ) {
      return;
    }
    if (payloads.length === 1) {
      const payload = payloads[0];
      const workspaceId = payload.kind === "upsert" ? payload.workspace.id : payload.id;
      // Supersede any older unsent burst frame for this workspace before emitting immediately
      // so interactive RPC handlers (create/open/detach) never wait behind or get overwritten
      // by a draining multi-workspace burst.
      subscription.outboundPacedByWorkspaceId.delete(workspaceId);
      this.recordWorkspaceUpdateVisibility(subscription, payload);
      subscription.lastEmittedByWorkspaceId.set(workspaceId, payload);
      subscription.owner.emit({ type: "workspace_update", payload });
      return;
    }
    // Queue multi-workspace bursts for paced one-at-a-time draining without holding
    // `activeFlush` or blocking unrelated interactive RPC replies. Latest-wins per
    // workspace ID prevents stale queued frames from overwriting newer state.
    for (const payload of payloads) {
      const workspaceId = payload.kind === "upsert" ? payload.workspace.id : payload.id;
      this.recordWorkspaceUpdateVisibility(subscription, payload);
      subscription.lastEmittedByWorkspaceId.set(workspaceId, payload);
      subscription.outboundPacedByWorkspaceId.set(workspaceId, payload);
    }
    if (!subscription.outboundPump) {
      this.pumpOutboundWorkspaceUpdates(subscription);
    }
  }

  private pumpOutboundWorkspaceUpdates(subscription: WorkspaceUpdatesSubscriptionState): void {
    const pump = (async () => {
      while (subscription.outboundPacedByWorkspaceId.size > 0) {
        if (
          this.workspaceUpdatesSubscriptions.get(subscription.subscriptionId) !== subscription ||
          subscription.owner.signal.aborted
        ) {
          subscription.outboundPacedByWorkspaceId.clear();
          return;
        }
        const nextEntry = subscription.outboundPacedByWorkspaceId.entries().next().value;
        if (!nextEntry) {
          return;
        }
        const [workspaceId, payload] = nextEntry;
        subscription.outboundPacedByWorkspaceId.delete(workspaceId);
        try {
          await subscription.owner.emitAndWait({ type: "workspace_update", payload });
        } catch (error) {
          subscription.outboundPacedByWorkspaceId.clear();
          if (!subscription.owner.signal.aborted) {
            this.sessionLogger.debug(
              { err: error, subscriptionId: subscription.subscriptionId },
              "Stopping workspace_update burst after send failure",
            );
          }
          return;
        }
      }
    })().finally(() => {
      if (subscription.outboundPump === pump) {
        subscription.outboundPump = null;
      }
      if (
        subscription.outboundPacedByWorkspaceId.size > 0 &&
        this.workspaceUpdatesSubscriptions.get(subscription.subscriptionId) === subscription &&
        !subscription.owner.signal.aborted
      ) {
        this.pumpOutboundWorkspaceUpdates(subscription);
      }
    });
    subscription.outboundPump = pump;
  }

  private flushBootstrappedWorkspaceUpdates(
    subscription: WorkspaceUpdatesSubscriptionState,
    options?: {
      snapshotByWorkspaceId?: Map<string, BootstrapUpdateSnapshot>;
    },
  ): void {
    if (
      this.workspaceUpdatesSubscriptions.get(subscription.subscriptionId) !== subscription ||
      !subscription.isBootstrapping
    ) {
      return;
    }

    subscription.isBootstrapping = false;
    const pending = Array.from(subscription.pendingUpdatesByWorkspaceId.values());
    subscription.pendingUpdatesByWorkspaceId.clear();

    const payloadsToEmit: WorkspaceUpdatePayload[] = [];
    for (const payload of pending) {
      if (payload.kind === "upsert") {
        const snapshot = options?.snapshotByWorkspaceId?.get(payload.workspace.id);
        const updateActivityAtMs = payload.workspace.activityAt
          ? Date.parse(payload.workspace.activityAt)
          : null;
        const shouldEmit = shouldEmitPendingBootstrapUpdate({
          snapshot: snapshot
            ? {
                status: snapshot.status,
                statusEnteredAt: snapshot.statusEnteredAt,
                activityAtMs: snapshot.activityAtMs,
                waitingOn: snapshot.waitingOn,
                heartbeatCount: snapshot.heartbeatCount,
              }
            : null,
          update: {
            status: payload.workspace.status,
            statusEnteredAt: payload.workspace.statusEnteredAt ?? null,
            activityAtMs: Number.isNaN(updateActivityAtMs) ? null : updateActivityAtMs,
            waitingOn: payload.workspace.waitingOn,
            heartbeatCount: payload.workspace.heartbeatCount,
          },
        });
        if (!shouldEmit) {
          continue;
        }
      }
      payloadsToEmit.push(payload);
    }
    this.enqueueOutboundWorkspacePayloads(subscription, payloadsToEmit);
  }

  private async buildProjectDescriptor(
    project: PersistedProjectRecord,
  ): Promise<WorkspaceProjectDescriptorPayload> {
    const icon = await this.projectIcons.snapshot(project);
    return {
      projectId: project.projectId,
      ...(project.projectKey ? { projectKey: project.projectKey } : {}),
      projectDisplayName: resolveProjectDisplayName(project),
      projectCustomName: project.customName ?? null,
      projectCustomIconRevision: project.customIconRevision ?? null,
      projectIconRevision: icon.revision,
      projectRootPath: project.rootPath,
      projectKind: project.kind,
    };
  }

  private async withWorkspaceCheckout<T>(
    workspaceId: string,
    run: (checkoutPath: string | null) => Promise<T>,
  ): Promise<T> {
    const workspace = await this.workspaceRegistry.get(workspaceId);
    if (!workspace) {
      return run(null);
    }
    const checkoutPath = await resolveWorkspaceBackingPath(workspace, {
      paseoHome: this.paseoHome,
      paseoWorktreesBaseRoot: this.worktreesRoot,
    });
    return this.workspaceArchiveOperations.withCheckout(checkoutPath, () => run(checkoutPath));
  }

  private async withCheckoutForDirectory<T>(cwd: string, run: () => Promise<T>): Promise<T> {
    const normalizedCwd = resolve(cwd);
    const matchingWorkspace = await findCheckoutMatchingWorkspace({
      normalizedCwd,
      workspaces: await this.workspaceRegistry.listAll(),
    });
    let checkoutPath = normalizedCwd;
    if (matchingWorkspace) {
      checkoutPath = await resolveWorkspaceBackingPath(matchingWorkspace, {
        paseoHome: this.paseoHome,
        paseoWorktreesBaseRoot: this.worktreesRoot,
      });
    } else {
      const checkout = await this.workspaceGitService.getCheckout(normalizedCwd);
      if (checkout.isGit && checkout.worktreeRoot) {
        checkoutPath = resolve(checkout.worktreeRoot);
      }
    }
    return this.workspaceArchiveOperations.withCheckout(checkoutPath, run);
  }

  private async restoreWorkspaceAndEmit(workspaceId: string): Promise<void> {
    await this.workspaceArchiveOperations.restore(workspaceId, () =>
      this.withWorkspaceCheckout(workspaceId, async () => {
        await this.workspaceRecovery.restore(workspaceId);
        await this.publishRecoveredWorkspace(workspaceId);
      }),
    );
  }

  private async publishRecoveredWorkspace(workspaceId: string): Promise<void> {
    const workspace = await this.workspaceRegistry.get(workspaceId);
    if (!workspace) {
      throw new Error(`Recovered workspace record not found: ${workspaceId}`);
    }
    if (this.onWorkspaceRecovered) {
      try {
        await this.onWorkspaceRecovered(workspace);
        return;
      } catch (error) {
        this.sessionLogger.warn(
          { err: error, workspaceId },
          "Failed to publish workspace recovery to active sessions",
        );
      }
    }
    await this.refreshRecoveredWorkspaceForExternalMutation(workspace);
  }

  private async restoreOwningWorkspaceForLegacyAgentRefresh(agentId: string): Promise<void> {
    // COMPAT(worktreeRestore): clients older than v0.1.105 used refresh_agent_request
    // as their explicit recovery RPC. Remove after 2027-01-11.
    if (!clientUsesLegacyWorkspaceRestore(this.appVersion)) {
      return;
    }
    const record = await this.agentStorage.get(agentId);
    if (!record?.workspaceId) {
      return;
    }
    const recovery = await this.workspaceRecovery.inspect(record.workspaceId);
    if (recovery.kind !== "recoverable") {
      return;
    }
    await this.restoreWorkspaceAndEmit(record.workspaceId);
  }

  private async createPaseoWorktree(
    input: CreatePaseoWorktreeInput,
  ): Promise<CreateAmbleWorktreeResult> {
    const configuredDirectory = this.daemonConfigStore.get().worktreeDirectory?.trim() || undefined;
    const worktreeDirectory = input.worktreeDirectory ?? configuredDirectory;
    const result = await createPaseoWorktree(
      worktreeDirectory ? { ...input, worktreeDirectory } : input,
      {
        lifecycle: this.pluginRuntime,
        worktreeManagers: this.pluginRuntime,
        github: this.github,
        workspaceGitService: this.workspaceGitService,
        workspaceProvisioning: this.workspaceProvisioning,
      },
    );
    void Promise.all([
      this.gitMutation.notifyGitMutation(input.cwd, "create-worktree"),
      this.gitMutation.notifyGitMutation(result.worktree.worktreePath, "create-worktree"),
    ]).catch((error) => {
      this.sessionLogger.warn(
        { err: error, cwd: input.cwd, worktreePath: result.worktree.worktreePath },
        "Failed to warm git snapshots after creating worktree",
      );
    });
    return result;
  }

  private async listActiveWorkspaceRefs(): Promise<ActiveWorkspaceRef[]> {
    const workspaces = await this.workspaceRegistry.listActive();
    return workspaces
      .filter((workspace) => !workspace.archivedAt)
      .map((workspace) => ({
        workspaceId: workspace.workspaceId,
        cwd: workspace.cwd,
        kind: workspace.kind,
        worktreeRoot: workspace.worktreeRoot,
        isPaseoOwnedWorktree: workspace.isPaseoOwnedWorktree,
        isPaseoOwnedDirectory: workspace.isPaseoOwnedDirectory,
        mainRepoRoot: workspace.mainRepoRoot,
        worktreeManagerPluginId: workspace.worktreeManagerPluginId,
        untrustedSource: workspace.untrustedSource,
      }));
  }

  private async hasSkippedWorkspaceRecords(): Promise<boolean> {
    return (await this.workspaceRegistry.hasSkippedRecords?.()) ?? false;
  }

  private async archiveWorkspaceRecord(workspaceId: string, archivedAt?: string): Promise<void> {
    const archiveTimestamp = archivedAt ?? new Date().toISOString();
    const existingWorkspace = await archivePersistedWorkspaceRecord({
      workspaceId,
      archivedAt: archiveTimestamp,
      workspaceRegistry: this.workspaceRegistry,
    });
    if (!existingWorkspace) {
      this.workspaceObservation.forgetWorkspace(workspaceId);
      return;
    }

    if (!existingWorkspace.archivedAt) {
      const activeSiblings =
        existingWorkspace.projectId !== null
          ? (await this.workspaceRegistry.listActive()).filter(
              (workspace) =>
                workspace.projectId === existingWorkspace.projectId && !workspace.archivedAt,
            )
          : [];
      this.sessionLogger.info(
        {
          workspaceId,
          workspaceCwd: existingWorkspace.cwd,
          projectId: existingWorkspace.projectId,
          projectArchived: existingWorkspace.projectId !== null && activeSiblings.length === 0,
          archivedAt: archiveTimestamp,
        },
        "Workspace archived",
      );
    }

    await this.teardownArchivedWorkspace(existingWorkspace.workspaceId);
  }

  private async teardownArchivedWorkspace(workspaceId: string): Promise<void> {
    this.workspaceObservation.forgetWorkspace(workspaceId);
    await closeWorkspaceServiceTunnels(this.tunnelManager, workspaceId);
    this.scriptRuntimeStore?.removeForWorkspace(workspaceId);
    releaseWorkspaceServicePortPlan(workspaceId);
  }

  private async withCoalescedWorkspaceUpdates(
    targetWorkspaceIds: ReadonlySet<string>,
    agentIds: readonly string[],
    work: (affectedWorkspaceIds: Set<string>) => Promise<void>,
  ): Promise<void> {
    const affectedWorkspaceIds = new Set<string>();
    for (const workspaceId of targetWorkspaceIds) {
      this.heldWorkspaceUpdateCounts.set(
        workspaceId,
        (this.heldWorkspaceUpdateCounts.get(workspaceId) ?? 0) + 1,
      );
    }
    try {
      await work(affectedWorkspaceIds);
      await Promise.all(agentIds.map((agentId) => this.agentUpdates.flushAgentUpdates(agentId)));
    } finally {
      for (const workspaceId of targetWorkspaceIds) {
        const nextCount = (this.heldWorkspaceUpdateCounts.get(workspaceId) ?? 0) - 1;
        if (nextCount > 0) {
          this.heldWorkspaceUpdateCounts.set(workspaceId, nextCount);
        } else {
          this.heldWorkspaceUpdateCounts.delete(workspaceId);
        }
      }
    }
    const workspaceIdsToEmit: string[] = [];
    for (const workspaceId of new Set([...targetWorkspaceIds, ...affectedWorkspaceIds])) {
      if (this.heldWorkspaceUpdateCounts.has(workspaceId)) continue;
      if (
        this.heldWorkspaceUpdatesPending.has(workspaceId) ||
        affectedWorkspaceIds.has(workspaceId)
      ) {
        this.heldWorkspaceUpdatesPending.delete(workspaceId);
        workspaceIdsToEmit.push(workspaceId);
      }
    }
    if (workspaceIdsToEmit.length > 0) {
      try {
        await this.emitWorkspaceUpdatesForWorkspaceIds(workspaceIdsToEmit);
      } catch (error) {
        this.sessionLogger.warn(
          { err: error, workspaceIds: workspaceIdsToEmit },
          "Failed to emit batched workspace updates after close_items",
        );
      }
    }
  }

  private async emitWorkspaceUpdatesForWorkspaceIds(
    workspaceIds: Iterable<string>,
    options?: WorkspaceUpdateOptions,
  ): Promise<void> {
    const immediateWorkspaceIds = new Set<string>();
    for (const workspaceId of workspaceIds) {
      if (this.workspaceRegistry.isBroadcastDeferred?.(workspaceId)) continue;
      if (!options && (this.heldWorkspaceUpdateCounts.get(workspaceId) ?? 0) > 0) {
        this.heldWorkspaceUpdatesPending.add(workspaceId);
        continue;
      }
      immediateWorkspaceIds.add(workspaceId);
    }
    if (immediateWorkspaceIds.size === 0) return;
    await Promise.all(
      [...this.workspaceUpdatesSubscriptions.values()].map((subscription) =>
        this.enqueueWorkspaceUpdates(immediateWorkspaceIds, subscription, options),
      ),
    );
  }

  private mergeWorkspaceUpdateOptions(
    existing: WorkspaceUpdateOptions | undefined,
    incoming: WorkspaceUpdateOptions | undefined,
  ): WorkspaceUpdateOptions | undefined {
    if (!existing) return incoming;
    if (!incoming) return existing;
    return {
      optimisticStatus: incoming.optimisticStatus ?? existing.optimisticStatus,
      removedProjectId: incoming.removedProjectId ?? existing.removedProjectId,
    };
  }

  private enqueueWorkspaceUpdates(
    workspaceIds: ReadonlySet<string>,
    subscription: WorkspaceUpdatesSubscriptionState,
    options: WorkspaceUpdateOptions | undefined,
  ): Promise<void> {
    if (this.workspaceUpdatesSubscriptions.get(subscription.subscriptionId) !== subscription) {
      return Promise.resolve();
    }
    if (!subscription.queuedFlush) {
      let resolveFlush!: () => void;
      let rejectFlush!: (error: unknown) => void;
      const promise = new Promise<void>((res, rej) => {
        resolveFlush = res;
        rejectFlush = rej;
      });
      subscription.queuedFlush = {
        optionsByWorkspaceId: new Map(),
        promise,
        resolve: resolveFlush,
        reject: rejectFlush,
      };
    }
    for (const workspaceId of workspaceIds) {
      const previousOptions = subscription.queuedFlush.optionsByWorkspaceId.get(workspaceId);
      subscription.queuedFlush.optionsByWorkspaceId.set(
        workspaceId,
        this.mergeWorkspaceUpdateOptions(previousOptions, options),
      );
    }
    const waiter = subscription.queuedFlush.promise;
    if (!subscription.activeFlush) {
      this.drainWorkspaceUpdateQueue(subscription);
    }
    return waiter;
  }

  private drainWorkspaceUpdateQueue(subscription: WorkspaceUpdatesSubscriptionState): void {
    const run = (async () => {
      while (subscription.queuedFlush) {
        const batch = subscription.queuedFlush;
        subscription.queuedFlush = null;
        if (this.workspaceUpdatesSubscriptions.get(subscription.subscriptionId) !== subscription) {
          batch.resolve();
          return;
        }
        try {
          await this.delivery.forSource(subscription.owner.source, () =>
            this.emitWorkspaceUpdateBatch(batch.optionsByWorkspaceId, subscription),
          );
          batch.resolve();
        } catch (error) {
          batch.reject(error);
        }
      }
    })().finally(() => {
      if (subscription.activeFlush === run) {
        subscription.activeFlush = null;
      }
      if (subscription.queuedFlush) {
        this.drainWorkspaceUpdateQueue(subscription);
      }
    });
    subscription.activeFlush = run;
  }

  private collectWorkspaceUpdatePayload(
    subscription: WorkspaceUpdatesSubscriptionState,
    workspaceId: string,
    payload: WorkspaceUpdatePayload,
    payloadsToEmit: WorkspaceUpdatePayload[],
  ): void {
    if (subscription.isBootstrapping) {
      this.recordWorkspaceUpdateVisibility(subscription, payload);
      subscription.pendingUpdatesByWorkspaceId.set(workspaceId, payload);
      return;
    }
    payloadsToEmit.push(payload);
  }

  private async emitWorkspaceUpdateBatch(
    optionsByWorkspaceId: ReadonlyMap<string, WorkspaceUpdateOptions | undefined>,
    subscription: WorkspaceUpdatesSubscriptionState,
  ): Promise<void> {
    if (this.workspaceUpdatesSubscriptions.get(subscription.subscriptionId) !== subscription) {
      return;
    }

    const descriptorsByWorkspaceId = await this.buildWorkspaceDescriptorMap({
      workspaceIds: optionsByWorkspaceId.keys(),
      includeGitData: true,
    });

    const supportsProjectless = this.supportsForSource(
      CLIENT_CAPS.projectlessWorkspaces,
      subscription.owner.source,
    );
    const payloadsToEmit: WorkspaceUpdatePayload[] = [];
    const observationNotifications: Array<() => void> = [];
    for (const [workspaceId, options] of optionsByWorkspaceId) {
      if (this.workspaceUpdatesSubscriptions.get(subscription.subscriptionId) !== subscription) {
        return;
      }
      const workspace = descriptorsByWorkspaceId.get(workspaceId);
      const filteredWorkspace = this.selectVisibleWorkspaceForSubscription(
        workspace,
        subscription.filter,
        supportsProjectless,
      );
      const nextWorkspace = this.applyOptimisticWorkspaceStatus(
        filteredWorkspace,
        options?.optimisticStatus,
      );
      const lastEmitted = subscription.lastEmittedByWorkspaceId.get(workspaceId);
      this.workspaceObservation.recordDescriptorState(workspaceId, nextWorkspace);
      if (!nextWorkspace) {
        if (this.shouldSkipWorkspaceRemoval(lastEmitted, options?.removedProjectId)) {
          continue;
        }
        if (this.workspaceUpdatesSubscriptions.get(subscription.subscriptionId) !== subscription) {
          return;
        }
        subscription.lastEmittedByWorkspaceId.delete(workspaceId);
        observationNotifications.push(() => this.workspaceObservation.onDescriptorRemoved());
        const removePayload = await this.buildWorkspaceRemoveUpdatePayload(
          workspaceId,
          options?.removedProjectId,
        );
        const sequencedRemove = this.directorySync.sequenceWorkspaceUpdate(
          removePayload,
          workspace ?? null,
          workspaceId,
          subscription.syncEnabled === true,
          subscription.filter?.includeBackground,
        );
        this.collectWorkspaceUpdatePayload(
          subscription,
          workspaceId,
          sequencedRemove,
          payloadsToEmit,
        );
        continue;
      }

      const nextPayload: WorkspaceUpdatePayload = this.directorySync.sequenceWorkspaceUpdate(
        { kind: "upsert", workspace: nextWorkspace },
        workspace ?? null,
        workspaceId,
        subscription.syncEnabled === true,
        subscription.filter?.includeBackground,
      );

      if (
        lastEmitted &&
        lastEmitted.kind === "upsert" &&
        equal(lastEmitted.workspace, nextWorkspace)
      ) {
        continue;
      }

      const previousWorkspace = lastEmitted?.kind === "upsert" ? lastEmitted.workspace : null;
      observationNotifications.push(() =>
        this.workspaceObservation.onDescriptorUpsert(previousWorkspace, nextWorkspace),
      );
      this.collectWorkspaceUpdatePayload(subscription, workspaceId, nextPayload, payloadsToEmit);
    }

    this.enqueueOutboundWorkspacePayloads(subscription, payloadsToEmit);
    for (const notify of observationNotifications) {
      notify();
    }
  }

  private selectVisibleWorkspaceForSubscription(
    workspace: WorkspaceDescriptorPayload | undefined,
    filter: WorkspaceUpdatesSubscriptionState["filter"],
    supportsProjectless: boolean,
  ): WorkspaceDescriptorPayload | null {
    if (!workspace) return null;
    if (!supportsProjectless && workspace.projectId === null) return null;
    return this.matchesWorkspaceFilter({ workspace, filter }) ? workspace : null;
  }

  private applyOptimisticWorkspaceStatus(
    workspace: WorkspaceDescriptorPayload | null,
    optimisticStatus: WorkspaceDescriptorPayload["status"] | undefined,
  ): WorkspaceDescriptorPayload | null {
    if (!workspace || !optimisticStatus) {
      return workspace;
    }
    return { ...workspace, status: optimisticStatus };
  }

  private shouldSkipWorkspaceRemoval(
    lastEmitted: WorkspaceUpdatePayload | undefined,
    removedProjectId: string | undefined,
  ): boolean {
    if (lastEmitted?.kind === "remove") {
      return !removedProjectId || lastEmitted.removedProjectId === removedProjectId;
    }
    return !lastEmitted && !removedProjectId;
  }

  private async buildWorkspaceRemoveUpdatePayload(
    workspaceId: string,
    removedProjectId?: string,
  ): Promise<WorkspaceUpdatePayload> {
    if (removedProjectId) {
      return { kind: "remove", id: workspaceId, removedProjectId };
    }
    return {
      kind: "remove",
      id: workspaceId,
      ...(await this.resolveProjectWithoutActiveWorkspacesForArchivedWorkspace(workspaceId)),
    };
  }

  // When a workspace is archived its project may have no active workspaces left.
  // Resolve that project parent so the `remove` update can carry it, keeping the
  // sidebar in sync without a full re-hydration.
  private async resolveProjectWithoutActiveWorkspacesForArchivedWorkspace(
    workspaceId: string,
  ): Promise<{ emptyProject: WorkspaceProjectDescriptorPayload } | null> {
    const archivedWorkspace = await this.workspaceRegistry.get(workspaceId);
    if (!archivedWorkspace || archivedWorkspace.projectId === null) {
      return null;
    }
    const projectWithoutActiveWorkspaces = (await this.workspaceDirectory.listEmptyProjects()).find(
      (project) => project.projectId === archivedWorkspace.projectId,
    );
    return projectWithoutActiveWorkspaces ? { emptyProject: projectWithoutActiveWorkspaces } : null;
  }

  private async emitWorkspaceUpdateForTerminalContribution(
    event: TerminalWorkspaceContributionChangedEvent,
  ): Promise<void> {
    // A terminal's activity contributes only to the workspace it carries. A
    // terminal with no workspaceId attributes to nothing — status is per-id.
    if (!event.workspaceId) {
      return;
    }
    await this.emitWorkspaceUpdatesForWorkspaceIds([event.workspaceId]);
  }

  // A git fact (branch, diff, dirty, PR) changed at `cwd`. Every workspace whose
  // OWN cwd is this folder re-derives its git facts from that folder (id → cwd)
  // and emits its own per-id descriptor. This is a deliberate same-folder fan,
  // not a cwd → id ownership lookup: git never resolves which workspace owns a
  // path. See `workspaceIdsOnCheckout`.
  private async emitWorkspaceUpdateForCwd(cwd: string, options?: {}): Promise<void> {
    if (this.workspaceUpdatesSubscriptions.size === 0) return;
    const workspaceIds = workspaceIdsOnCheckout(await this.workspaceRegistry.listActive(), cwd);
    if (workspaceIds.length === 0) {
      return;
    }
    await this.emitWorkspaceUpdatesForWorkspaceIds(workspaceIds, options);
  }

  private async handleFetchAgents(
    request: Extract<SessionInboundMessage, { type: "fetch_agents_request" }>,
  ): Promise<void> {
    const owner = request.subscribe
      ? this.delivery.begin("agents", request.subscribe.subscriptionId, (id) => {
          this.agentUpdates.clearSubscription(id);
          this.refreshObservationProducers();
        })
      : null;
    const subscriptionId = owner?.responseId;
    const backgroundVisibility = this.resolveBackgroundVisibility(
      request.includeBackground || request.filter?.includeBackground,
    );
    try {
      if (owner) {
        this.agentUpdates.beginSubscription({
          subscriptionId: owner.id,
          isProviderVisible: (provider) =>
            this.delivery.forSource(owner.source, () => this.isProviderVisibleToClient(provider)),
          filter: request.filter,
          backgroundVisibility,
          syncEnabled: Boolean(request.sync),
          emit: (message) => {
            if (message.type === "agent_update") owner.emit(message);
          },
        });
        this.refreshObservationProducers();
      }

      const synced = request.sync
        ? await this.readAgentDirectorySync(request, backgroundVisibility)
        : null;
      const payload = synced
        ? synced.payload
        : await this.listFetchAgentsEntries(request, backgroundVisibility);
      const snapshotAgentIds = resolveAgentSubscriptionSnapshotIds(synced, payload, request);
      const snapshotUpdatedAtByAgentId = new Map<string, number>();
      for (const entry of payload.entries) {
        const parsedUpdatedAt = Date.parse(entry.agent.updatedAt);
        if (!Number.isNaN(parsedUpdatedAt)) {
          snapshotUpdatedAtByAgentId.set(entry.agent.id, parsedUpdatedAt);
        }
      }

      this.emit({
        type: "fetch_agents_response",
        payload: {
          requestId: request.requestId,
          ...(subscriptionId ? { subscriptionId } : {}),
          ...payload,
        },
      });

      if (subscriptionId) {
        this.agentUpdates.flushBootstrapped(owner!.id, {
          snapshotUpdatedAtByAgentId,
          snapshotAgentIds,
        });
      }
    } catch (error) {
      if (subscriptionId) {
        await owner?.release();
      }
      const code = error instanceof SessionRequestError ? error.code : "fetch_agents_failed";
      const message = error instanceof Error ? error.message : "Failed to fetch agents";
      this.sessionLogger.error({ err: error }, "Failed to handle fetch_agents_request");
      this.emit({
        type: "rpc_error",
        payload: {
          requestId: request.requestId,
          requestType: request.type,
          error: message,
          code,
        },
      });
    }
  }

  private async handleTranscriptSearch(
    request: Extract<SessionInboundMessage, { type: "history.transcripts.search.request" }>,
  ): Promise<void> {
    const signal = this.delivery.requestSignal;
    const active = () => !signal.aborted && this.historyAuthorityCurrent();
    const { type: _type, requestId, ...search } = request;
    try {
      const { chats, existingAgentIds } = await this.listSearchableChats();
      const payload = await searchTranscripts({
        request: search,
        chats,
        existingAgentIds,
        index: await openTranscriptIndex(this.paseoHome),
        source: this.agentManager.savedHistory,
        isActive: active,
      });
      // Access may have changed while indexing: check every returned chat again.
      const allowed = new Set<string>();
      for (const agentId of new Set(payload.results.map((result) => result.agentId)))
        if (await this.authorizeHistoryAgent(agentId)) allowed.add(agentId);
      if (!active()) return;
      this.emit({
        type: "history.transcripts.search.response",
        payload: {
          requestId,
          ...payload,
          results: payload.results.filter((result) => allowed.has(result.agentId)),
        },
      });
    } catch (error) {
      this.sessionLogger.error({ err: error }, "Failed to search transcripts");
      if (!active()) return;
      this.emit({
        type: "history.transcripts.search.response",
        payload: {
          requestId,
          results: [],
          coverage: { chats: 0, searched: 0, pending: 0, withoutMessages: 0, truncated: false },
          projects: [],
          providers: [],
          error: "unavailable",
        },
      });
    }
  }

  /** The chats this caller may read, by the same per-chat check History uses. */
  private async listSearchableChats() {
    const records = await this.agentStorage.listAll();
    const chats: SearchableChat[] = [];
    const projects = new Map<string, string | null>();
    for (const record of records) {
      if (record.internal || !this.isProviderVisibleToClient(record.provider)) continue;
      let projectId: string | null = null;
      if (!(await this.authorizeHistoryAgent(record.id, (id) => (projectId = id)))) continue;
      let projectName: string | null = null;
      if (projectId) {
        if (!projects.has(projectId)) {
          const project = await this.projectRegistry.get(projectId);
          projects.set(projectId, project ? resolveProjectDisplayName(project) : null);
        }
        projectName = projects.get(projectId) ?? null;
      }
      chats.push({
        agentId: record.id,
        title: record.title ?? null,
        provider: record.provider,
        workspaceId: record.workspaceId ?? null,
        projectId,
        projectName,
        archivedAt: record.archivedAt ?? null,
        updatedAt: record.lastActivityAt ?? record.updatedAt,
      });
    }
    return { chats, existingAgentIds: new Set(records.map((record) => record.id)) };
  }

  private async handleFetchAgentHistory(
    request: Extract<SessionInboundMessage, { type: "fetch_agent_history_request" }>,
  ): Promise<void> {
    try {
      const signal = this.delivery.requestSignal;
      const active = () => !signal.aborted && this.historyAuthorityCurrent();
      const query = agentDirectorySearchQuery(request);
      const authorizedProjects = new Map<string, string | null>();
      // Names only: without the message cache, no message text is read or matched.
      const search = query
        ? createConversationSearch({
            query,
            scope: { oneWorkspace: Boolean(request.filter?.workspaceId) },
            readRecord: (id) => this.agentStorage.get(id),
            resolveProjectId: async (id) =>
              id ? ((await this.workspaceRegistry.get(id))?.projectId ?? null) : null,
            authorize: (id) =>
              this.authorizeHistoryAgent(id, (projectId) => authorizedProjects.set(id, projectId)),
            isActive: active,
            signal,
          })
        : undefined;
      const payload = await this.listFetchAgentsEntries(
        request,
        this.resolveBackgroundVisibility(request.filter?.includeBackground),
        { conversationSearch: search },
      );
      if (search) {
        // The search candidates carried their workspace; the reply does not.
        payload.entries = (await search.filterCurrent(payload.entries)).map(
          ({
            workspace: _workspace,
            ...entry
          }: FetchAgentsResponseEntry & { workspace?: unknown }) => entry,
        );
      }
      if (!active()) return;
      // A later result may have awaited while authority changed. Recheck every resolved
      // result without another await before replying.
      if (search)
        payload.entries = payload.entries.filter(
          (entry) => authorizedProjects.has(entry.agent.id) && this.historyAuthorityCurrent(),
        );
      this.emit({
        type: "fetch_agent_history_response",
        payload: {
          requestId: request.requestId,
          ...payload,
          entries: projectAgentHistoryEntries(payload.entries),
        },
      });
    } catch (error) {
      const code = error instanceof SessionRequestError ? error.code : "fetch_agent_history_failed";
      const message = error instanceof Error ? error.message : "Failed to fetch agent history";
      this.sessionLogger.error({ err: error }, "Failed to handle fetch_agent_history_request");
      this.emit({
        type: "rpc_error",
        payload: {
          requestId: request.requestId,
          requestType: request.type,
          error: message,
          code,
        },
      });
    }
  }

  /** Live Owner read authority for saved conversations: rechecked at every awaited boundary. */
  private historyAuthorityCurrent(): boolean {
    if (
      this.isCleanedUp ||
      this.viewerDesktop ||
      !this.authorization.allowsPermission("workspace.read")
    )
      return false;
    if (!this.isRemote) return true;
    if (!this.principalId) return false;
    try {
      return !!this.savedGrant(this.principalId)?.permissions.includes("workspace.read");
    } catch {
      return false;
    }
  }

  private async authorizeHistoryAgent(
    agentId: string,
    admitted?: (projectId: string | null) => void,
  ): Promise<boolean> {
    if (!this.historyAuthorityCurrent()) return false;
    const record = await this.agentStorage.get(agentId);
    if (!this.historyAuthorityCurrent() || record?.internal) return false;
    const workspaceId = record?.workspaceId ?? this.agentManager.getAgent(agentId)?.workspaceId;
    if (!workspaceId) return false;
    const workspace = await this.workspaceRegistry.get(workspaceId);
    if (!workspace || !this.historyAuthorityCurrent()) return false;
    // A workspace without a project (Amble) has no project to check; its agents stay searchable.
    if (workspace.projectId === null) {
      admitted?.(null);
      return true;
    }
    const project = await this.projectRegistry.get(workspace.projectId);
    if (!project || !this.historyAuthorityCurrent()) return false;
    admitted?.(workspace.projectId);
    return true;
  }

  private async handleFetchRecentProviderSessions(
    request: Extract<SessionInboundMessage, { type: "fetch_recent_provider_sessions_request" }>,
  ): Promise<void> {
    try {
      const result = await listImportableProviderSessions({
        request,
        agentManager: this.agentManager,
        agentStorage: this.agentStorage,
        providerSnapshotManager: this.providerSnapshotManager,
      });
      this.emit({
        type: "fetch_recent_provider_sessions_response",
        payload: {
          requestId: request.requestId,
          entries: result.entries,
          ...(result.filteredAlreadyImportedCount > 0
            ? { filteredAlreadyImportedCount: result.filteredAlreadyImportedCount }
            : {}),
          ...(result.providerErrors.length > 0 ? { providerErrors: result.providerErrors } : {}),
        },
      });
    } catch (error) {
      const code =
        error instanceof ImportSessionsRequestError
          ? error.code
          : "fetch_recent_provider_sessions_failed";
      const message =
        error instanceof Error ? error.message : "Failed to fetch recent provider sessions";
      this.sessionLogger.error(
        { err: error },
        "Failed to handle fetch_recent_provider_sessions_request",
      );
      this.emit({
        type: "rpc_error",
        payload: {
          requestId: request.requestId,
          requestType: request.type,
          error: message,
          code,
        },
      });
    }
  }

  private async handleArchivedWorkspacesRequest(
    request: Extract<SessionInboundMessage, { type: "fetch_workspaces_request" }>,
  ): Promise<void> {
    try {
      // Authority/default-OFF refusal precedes catalogue and request-option work.
      if (!this.gitToolsWorktreeArchiveManagementAvailable())
        throw new SessionRequestError(
          "GIT_TOOLS_DENIED",
          "Worktree archive management is unavailable.",
        );
      this.assertArchiveCatalogueOptions(request);
      const generation = this.gitToolsGeneration;
      const sourceId = request.filter!.archivedForWorkspaceId!;
      const proof = await this.gitToolsSession.captureWorktreeSource!(sourceId);
      const source = await this.workspaceRegistry.get(sourceId);
      if (!source || source.archivedAt)
        throw new SessionRequestError(
          "GIT_TOOLS_WORKSPACE_UNAVAILABLE",
          "The source workspace is unavailable.",
        );
      const sourceIdentity = { projectId: source.projectId, cwd: source.cwd };
      const payload = await this.workspaceDirectory.listArchivedEntries(sourceId, request.page);
      const current = await this.workspaceRegistry.get(sourceId);
      proof.assertCurrent();
      if (
        !this.gitToolsWorktreeArchiveManagementAvailable() ||
        generation !== this.gitToolsGeneration
      )
        throw new SessionRequestError("GIT_TOOLS_DENIED", "Worktree archive authority changed.");
      if (
        !current ||
        current.archivedAt ||
        current.projectId !== sourceIdentity.projectId ||
        current.cwd !== sourceIdentity.cwd ||
        payload.archivedEntries.some((entry) => entry.projectId !== sourceIdentity.projectId)
      )
        throw new SessionRequestError(
          "GIT_TOOLS_WORKSPACE_UNAVAILABLE",
          "The source workspace changed.",
        );
      this.archiveReadProofs.set(payload.archivedEntries, () => {
        if (
          !this.gitToolsWorktreeArchiveManagementAvailable() ||
          generation !== this.gitToolsGeneration
        )
          throw new Error("GIT_TOOLS_DENIED");
        proof.assertCurrent();
      });
      this.emit({
        type: "fetch_workspaces_response",
        payload: { requestId: request.requestId, ...payload },
      });
    } catch (error) {
      let code = "GIT_TOOLS_WORKSPACE_UNAVAILABLE";
      if (error instanceof CursorError) code = "invalid_cursor";
      if (error instanceof SessionRequestError) code = error.code;
      this.emit({
        type: "rpc_error",
        payload: {
          requestId: request.requestId,
          requestType: request.type,
          code,
          error:
            error instanceof SessionRequestError
              ? error.message
              : "Archived workspaces could not be read.",
        },
      });
    }
  }
  private assertArchiveCatalogueOptions(
    request: Extract<SessionInboundMessage, { type: "fetch_workspaces_request" }>,
  ): void {
    if (
      request.subscribe ||
      request.sync ||
      request.sort ||
      request.filter?.query ||
      request.filter?.projectId
    )
      throw new SessionRequestError(
        "GIT_TOOLS_INVALID_REQUEST",
        "Archive requests cannot subscribe or sort the active directory.",
      );
  }

  private confirmArchiveDelivery(
    message: Extract<SessionOutboundMessage, { type: "fetch_workspaces_response" }>,
  ): SessionOutboundMessage {
    try {
      const proof = this.archiveReadProofs.get(message.payload.archivedEntries!);
      if (!proof) throw new Error("GIT_TOOLS_WORKSPACE_UNAVAILABLE");
      proof();
      return message;
    } catch (error) {
      const code =
        error instanceof Error && error.message === "GIT_TOOLS_DENIED"
          ? "GIT_TOOLS_DENIED"
          : "GIT_TOOLS_WORKSPACE_UNAVAILABLE";
      return {
        type: "rpc_error",
        payload: {
          requestId: message.payload.requestId,
          requestType: "fetch_workspaces_request",
          code,
          error: code,
        },
      };
    }
  }

  private async handleFetchWorkspacesRequest(
    request: Extract<SessionInboundMessage, { type: "fetch_workspaces_request" }>,
  ): Promise<void> {
    if (request.filter?.archivedForWorkspaceId !== undefined) {
      await this.handleArchivedWorkspacesRequest(request);
      return;
    }
    const owner = request.subscribe
      ? this.delivery.begin("workspaces", request.subscribe.subscriptionId, async (id) => {
          this.workspaceUpdatesSubscriptions.get(id)?.outboundPacedByWorkspaceId.clear();
          this.workspaceUpdatesSubscriptions.delete(id);
          this.refreshObservationProducers();
          await this.workspaceObservation.reconcileNow();
        })
      : null;
    const subscriptionId = owner?.responseId;
    const subscription: WorkspaceUpdatesSubscriptionState | null = owner
      ? {
          subscriptionId: owner.id,
          owner,
          syncEnabled: Boolean(request.sync),
          filter: {
            ...request.filter,
            ...(request.includeBackground ? { includeBackground: true } : {}),
          },
          isBootstrapping: true,
          pendingUpdatesByWorkspaceId: new Map(),
          lastEmittedByWorkspaceId: new Map(),
          visibleEmptyProjectIds: new Set(),
          activeFlush: null,
          queuedFlush: null,
          outboundPacedByWorkspaceId: new Map(),
          outboundPump: null,
        }
      : null;
    if (subscription) {
      this.workspaceUpdatesSubscriptions.set(subscription.subscriptionId, subscription);
      this.refreshObservationProducers();
    }
    try {
      this.sessionLogger.debug(
        {
          requestId: request.requestId,
          subscribeRequested: Boolean(request.subscribe),
          filter: request.filter ?? null,
          sort: request.sort ?? null,
          page: request.page ?? null,
        },
        "fetch_workspaces_request_received",
      );
      const { payload, clientWorkspaces } = request.sync
        ? await this.readWorkspaceDirectorySync(request)
        : await this.listFetchWorkspacesEntries(request).then((page) => ({
            payload: page,
            clientWorkspaces: page.entries,
          }));

      this.sessionLogger.debug(
        {
          requestId: request.requestId,
          subscriptionId,
          pageInfo: payload.pageInfo,
          payload: summarizeFetchWorkspacesEntries(payload.entries),
        },
        "fetch_workspaces_response_ready",
      );
      const snapshot = this.buildBootstrapSnapshot(clientWorkspaces);
      if (subscription) {
        this.seedWorkspaceSubscriptionSnapshot(
          subscription,
          clientWorkspaces,
          payload.emptyProjects,
        );
      }

      this.emit({
        type: "fetch_workspaces_response",
        payload: {
          requestId: request.requestId,
          ...(subscriptionId ? { subscriptionId } : {}),
          ...payload,
        },
      });

      if (subscription) {
        await this.workspaceObservation.reconcileNow();
        this.flushBootstrappedWorkspaceUpdates(subscription, snapshot);
      }
    } catch (error) {
      await owner?.release();
      const code = error instanceof SessionRequestError ? error.code : "fetch_workspaces_failed";
      const message = error instanceof Error ? error.message : "Failed to fetch workspaces";
      this.sessionLogger.error({ err: error }, "Failed to handle fetch_workspaces_request");
      this.emit({
        type: "rpc_error",
        payload: {
          requestId: request.requestId,
          requestType: request.type,
          error: message,
          code,
        },
      });
    }
  }

  private async handleFetchWorkspaceRequest(
    request: Extract<SessionInboundMessage, { type: "fetch_workspace_request" }>,
  ): Promise<void> {
    const workspaceId = request.workspaceId.trim();
    if (!workspaceId) {
      this.emit({
        type: "fetch_workspace_response",
        payload: {
          requestId: request.requestId,
          workspace: null,
          error: "workspaceId is required",
        },
      });
      return;
    }
    try {
      const workspace = await this.workspaceDirectory.getWorkspace(workspaceId);
      this.emit({
        type: "fetch_workspace_response",
        payload: {
          requestId: request.requestId,
          workspace,
          error: null,
        },
      });
    } catch (error) {
      const code = error instanceof SessionRequestError ? error.code : "fetch_workspace_failed";
      const message = error instanceof Error ? error.message : "Failed to fetch workspace";
      this.sessionLogger.error({ err: error }, "Failed to handle fetch_workspace_request");
      this.emit({
        type: "rpc_error",
        payload: {
          requestId: request.requestId,
          requestType: request.type,
          error: message,
          code,
        },
      });
    }
  }

  private async handleProjectListRequest(
    request: Extract<SessionInboundMessage, { type: "project.list.request" }>,
  ): Promise<void> {
    try {
      const projects = await Promise.all(
        (await this.projectRegistry.list())
          .filter((project) => !project.archivedAt && !isBotsHomeProject(this.paseoHome, project))
          .map((project) => this.buildProjectDescriptor(project)),
      );
      const synchronized = request.sync
        ? this.directorySync.synchronizeProjects(projects, request.sync)
        : null;
      this.emit({
        type: "project.list.response",
        payload: {
          requestId: request.requestId,
          ...(synchronized ?? { projects }),
        },
      });
    } catch (error) {
      this.sessionLogger.error({ err: error }, "Failed to handle project.list.request");
      this.emit({
        type: "rpc_error",
        payload: {
          requestId: request.requestId,
          requestType: "project.list.request",
          error: error instanceof Error ? error.message : "Failed to list projects",
          code: "project_list_failed",
        },
      });
    }
  }

  private async handleProjectSuggestionsRequest(
    request: Extract<SessionInboundMessage, { type: "project.suggestions.request" }>,
  ): Promise<void> {
    try {
      const result = await listProjectSuggestions({
        request,
        agentManager: this.agentManager,
        projectRegistry: this.projectRegistry,
        workspaceGitService: this.workspaceGitService,
        paseoWorktreesRoot: resolveAmbleWorktreesBaseRoot({
          paseoHome: this.paseoHome,
          worktreesRoot: this.worktreesRoot,
        }),
      });
      this.emit({
        type: "project.suggestions.response",
        payload: { requestId: request.requestId, ...result },
      });
    } catch (error) {
      this.sessionLogger.error({ err: error }, "Failed to handle project.suggestions.request");
      this.emit({
        type: "rpc_error",
        payload: {
          requestId: request.requestId,
          requestType: request.type,
          error: error instanceof Error ? error.message : "Failed to list project suggestions",
          code:
            error instanceof ProjectSuggestionsRequestError
              ? error.code
              : "project_suggestions_failed",
        },
      });
    }
  }

  private requireWorkspaceLabels(): WorkspaceLabelService {
    if (!this.workspaceLabelService) {
      throw new SessionRequestError("workspace_labels_unavailable", "Workspace labels unavailable");
    }
    return this.workspaceLabelService;
  }

  private emitWorkspaceLabelError(
    request: { requestId: string; type: string },
    error: unknown,
  ): void {
    this.emit({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        code: workspaceLabelErrorCode(error),
        error: error instanceof Error ? error.message : "Workspace label operation failed",
      },
    });
  }

  private async handleWorkspaceLabelList(
    request: Extract<SessionInboundMessage, { type: "workspace.label.list.request" }>,
  ): Promise<void> {
    const service = this.requireWorkspaceLabels();
    if (!request.subscribe) {
      this.emit({
        type: "workspace.label.list.response",
        payload: { requestId: request.requestId, ...(await service.list(request.sync)) },
      });
      return;
    }
    let bootstrap: ReturnType<typeof service.subscribe> | undefined;
    const owner = this.delivery.begin("labels", request.subscribe.subscriptionId, async () => {
      await bootstrap?.then(
        (subscription) => subscription.unsubscribe(),
        () => undefined,
      );
    });
    try {
      type LiveChange = Parameters<Parameters<typeof service.subscribe>[0]["onChange"]>[0];
      const pending = new Map<string, LiveChange>();
      let ready = false;
      const emitChange = (change: LiveChange): void => {
        owner.emit({
          type: "workspace.label.update",
          payload: change,
        });
      };
      bootstrap = service.subscribe({
        cursor: request.sync,
        onChange: (change) => {
          if (owner.signal.aborted) return;
          if (!ready)
            pending.set(change.kind === "upsert" ? change.label.name : change.name, change);
          else emitChange(change);
        },
      });
      const subscription = await bootstrap;
      if (owner.signal.aborted) return;
      this.emit({
        type: "workspace.label.list.response",
        payload: {
          requestId: request.requestId,
          subscriptionId: owner.responseId,
          ...subscription.snapshot,
        },
      });
      ready = true;
      for (const change of pending.values()) {
        if (change.seq > subscription.snapshot.sync.headSeq) emitChange(change);
      }
      pending.clear();
    } catch (error) {
      await owner.release();
      this.emitWorkspaceLabelError(request, error);
    }
  }

  private async handleWorkspaceLabelAssignment(
    request: Extract<SessionInboundMessage, { type: "workspace.label.assignment.set.request" }>,
  ): Promise<void> {
    try {
      const result = await this.requireWorkspaceLabels().setAssignment(request);
      this.emit({
        type: "workspace.label.assignment.set.response",
        payload: { requestId: request.requestId, ...result },
      });
    } catch (error) {
      this.emitWorkspaceLabelError(request, error);
    }
  }

  private async handleWorkspaceLabelUpdate(
    request: Extract<SessionInboundMessage, { type: "workspace.label.update.request" }>,
  ): Promise<void> {
    try {
      const result = await this.requireWorkspaceLabels().update(request);
      this.emit({
        type: "workspace.label.update.response",
        payload: { requestId: request.requestId, ...result },
      });
    } catch (error) {
      this.emitWorkspaceLabelError(request, error);
    }
  }

  private async handleWorkspaceLabelDelete(
    request: Extract<SessionInboundMessage, { type: "workspace.label.delete.request" }>,
  ): Promise<void> {
    try {
      const result = await this.requireWorkspaceLabels().delete(request.name);
      this.emit({
        type: "workspace.label.delete.response",
        payload: { requestId: request.requestId, ...result },
      });
    } catch (error) {
      this.emitWorkspaceLabelError(request, error);
    }
  }

  private async handleWorkspaceLabelDeleteInspection(
    request: Extract<SessionInboundMessage, { type: "workspace.label.delete.inspect.request" }>,
  ): Promise<void> {
    try {
      const affectedWorkspaceCount = await this.requireWorkspaceLabels().countAffectedWorkspaces(
        request.name,
      );
      this.emit({
        type: "workspace.label.delete.inspect.response",
        payload: { requestId: request.requestId, affectedWorkspaceCount },
      });
    } catch (error) {
      this.emitWorkspaceLabelError(request, error);
    }
  }

  private async readAgentDirectorySync(
    request: Extract<SessionInboundMessage, { type: "fetch_agents_request" }>,
    backgroundVisibility: BackgroundVisibility,
  ) {
    if (request.scope !== "active" || request.filter) {
      throw new SessionRequestError(
        "invalid_request",
        "Sequenced agent directory reads require scope=active and no filter.",
      );
    }
    // The canonical collection is complete; only the read below is scoped.
    const snapshot = await this.listFetchAgentsEntries(
      { ...request, page: { limit: Number.MAX_SAFE_INTEGER } },
      true,
      { includeProjectless: true },
    );
    const result = this.directorySync.synchronizeAgents(
      snapshot.entries,
      request.sync ?? {},
      backgroundVisibility,
    );
    const snapshotAgentIds = (
      await Promise.all(
        snapshot.entries.map(async (entry) =>
          (await this.agentDirectory.includes(entry.agent, backgroundVisibility))
            ? entry.agent.id
            : null,
        ),
      )
    ).filter((id): id is string => id !== null);
    const entries = await Promise.all(
      result.entries.map(async (entry) =>
        (await this.agentDirectory.includes(entry.agent, backgroundVisibility)) ? entry : null,
      ),
    );
    return {
      payload: { ...result, entries: entries.filter((entry) => entry !== null) },
      snapshotAgentIds,
    };
  }

  // A sequenced read returns entries tagged with `syncSeq` (and in changes mode only the entries
  // after the client's cursor), while the client holds every visible descriptor after applying it.
  // Return that full, untagged, visibility-filtered set so the subscription seeds from what the
  // client actually holds instead of re-emitting unchanged workspaces on the next Git snapshot.
  private async readWorkspaceDirectorySync(
    request: Extract<SessionInboundMessage, { type: "fetch_workspaces_request" }>,
  ) {
    if (request.filter)
      throw new SessionRequestError(
        "invalid_request",
        "Sequenced workspace directory reads do not support filters.",
      );
    const allWorkspaces = await this.workspaceDirectory.listDescriptors();
    const result = this.directorySync.synchronizeWorkspaces(
      allWorkspaces,
      request.sync ?? {},
      request.includeBackground,
    );
    const matchesVisibility = (workspace: WorkspaceDescriptorPayload) =>
      request.includeBackground || !workspace.background;
    return {
      payload: {
        ...result,
        entries: result.entries.filter(matchesVisibility),
      },
      clientWorkspaces: allWorkspaces.filter(matchesVisibility),
    };
  }

  // Build the bootstrap snapshot used by `flushBootstrappedWorkspaceUpdates`
  // to decide which pending updates to drop. Captures the status,
  // statusEnteredAt, and activityAt (parsed to ms) for each workspace entry
  // so a status-only change (e.g. the unmask case), a statusEnteredAt-only
  // change (e.g. a fresh unmask time), AND a fresher activity all still
  // ship to the client.
  private buildBootstrapSnapshot(entries: FetchWorkspacesResponseEntry[]): {
    snapshotByWorkspaceId: Map<string, BootstrapUpdateSnapshot>;
  } {
    const snapshotByWorkspaceId = new Map<string, BootstrapUpdateSnapshot>();
    for (const entry of entries) {
      const parsedActivity = entry.activityAt ? Date.parse(entry.activityAt) : null;
      snapshotByWorkspaceId.set(entry.id, {
        status: entry.status,
        statusEnteredAt: entry.statusEnteredAt ?? null,
        activityAtMs: Number.isNaN(parsedActivity) ? null : parsedActivity,
        waitingOn: entry.waitingOn,
        heartbeatCount: entry.heartbeatCount,
      });
    }
    return { snapshotByWorkspaceId };
  }

  private seedWorkspaceSubscriptionSnapshot(
    subscription: WorkspaceUpdatesSubscriptionState,
    entries: FetchWorkspacesResponseEntry[],
    emptyProjects: WorkspaceProjectDescriptorPayload[],
  ): void {
    if (this.workspaceUpdatesSubscriptions.get(subscription.subscriptionId) !== subscription)
      return;
    for (const entry of entries) {
      subscription.lastEmittedByWorkspaceId.set(entry.id, {
        kind: "upsert",
        workspace: entry,
      });
    }
    for (const project of emptyProjects) {
      subscription.visibleEmptyProjectIds?.add(project.projectId);
    }
  }

  private async registerWorkspaceForImportedAgent(
    workspace: PersistedWorkspaceRecord,
  ): Promise<void> {
    try {
      if (!workspace.background) {
        this.workspaceObservation.touchWorkspace(workspace.workspaceId);
      }
      await this.describeWorkspaceRecord(workspace);
      await this.emitWorkspaceUpdateForWorkspaceId(workspace.workspaceId);
      await this.workspaceObservation.reconcileNow();
    } catch (error) {
      this.sessionLogger.warn(
        { err: error, workspaceId: workspace.workspaceId, cwd: workspace.cwd },
        "Failed to register workspace for imported agent",
      );
    }
  }

  private async resolveCreationCaller(
    callerAgentId?: string,
  ): Promise<(CreateAgentCaller & { background?: boolean }) | null> {
    if (!callerAgentId) return null;
    let caller: (CreateAgentCaller & { background?: boolean }) | null =
      this.agentManager.getAgent(callerAgentId);
    if (!caller) {
      const stored = await this.agentStorage.get(callerAgentId);
      if (stored && !stored.archivedAt) caller = stored;
    }
    if (!caller) throw new Error(`Caller agent ${callerAgentId} not found`);
    return {
      id: caller.id,
      cwd: caller.cwd,
      workspaceId: caller.workspaceId,
      background: caller.background,
    };
  }

  private async workspaceBackgroundIntent(
    background: boolean | undefined,
    callerAgentId: string | undefined,
  ): Promise<{ background?: boolean; callerWorkspaceId?: string }> {
    const caller = await this.resolveCreationCaller(callerAgentId);
    return {
      background: inheritWorkspaceBackground(background, caller),
      callerWorkspaceId: caller?.workspaceId,
    };
  }

  private async createRequestedWorkspace(
    request: Extract<SessionInboundMessage, { type: "workspace.create.request" }>,
    workspaceId?: string,
  ): Promise<WorkspaceDescriptorPayload> {
    if (request.internal)
      throw new Error(
        "Public internal workspaces were removed; use background workspace creation.",
      );
    if (request.agent?.background !== undefined)
      throw new Error("Configure background on the workspace, not its initial agent.");
    let creationRequest = request;
    // Hooks belong to the operation: retries fingerprint the caller's input
    // and must not rerun hooks or compare their potentially changing output.
    if (this.pluginRuntime) {
      const { type, requestId, ...input } = request;
      const transformed = await this.pluginRuntime.before("workspace.create.before", input);
      // Launch uses the caller's agent input, so naming must read the same selection.
      creationRequest = { ...transformed, type, requestId, agent: request.agent };
    }
    if (creationRequest.firstAgentContext && request.agent?.images?.length) {
      // Attach derived naming data after the public workspace hook has validated its result.
      creationRequest = {
        ...creationRequest,
        firstAgentContext: withInlineImageCount(
          creationRequest.firstAgentContext,
          request.agent.images,
        ),
      };
    }
    if (creationRequest.source.kind === "managed_directory") {
      return this.handleWorkspaceCreateManagedDirectory(creationRequest, workspaceId);
    }
    if (creationRequest.firstAgentContext && request.agent?.images?.length) {
      // Attach derived naming data after the public workspace hook has validated its result.
      creationRequest = {
        ...creationRequest,
        firstAgentContext: withInlineImageCount(
          creationRequest.firstAgentContext,
          request.agent.images,
        ),
      };
    }
    return creationRequest.source.kind === "directory" || creationRequest.source.kind === "chat"
      ? this.handleWorkspaceCreateLocal(creationRequest, workspaceId)
      : this.handleWorkspaceCreateWorktree(creationRequest, workspaceId);
  }

  private async handleWorkspaceCreateManagedDirectory(
    request: Extract<SessionInboundMessage, { type: "workspace.create.request" }>,
    workspaceId?: string,
  ): Promise<WorkspaceDescriptorPayload> {
    if (request.source.kind !== "managed_directory") {
      throw new Error("Unexpected workspace source");
    }

    const explicitTitle = request.title?.trim() || null;
    const promptTitle = resolveFirstAgentPromptTitle(request.firstAgentContext);
    const backgroundIntent = await this.workspaceBackgroundIntent(
      request.background,
      request.callerAgentId,
    );
    const workspace = await this.workspaceProvisioning.createWorkspaceForManagedDirectory({
      workspaceId,
      title: explicitTitle ?? promptTitle,
      metadata: request.metadata,
      expectsInitialAgent: Boolean(request.firstAgentContext),
      ...backgroundIntent,
    });
    if (!workspace.background) {
      this.workspaceObservation.touchWorkspace(workspace.workspaceId);
    }
    const descriptor = await this.describeWorkspaceRecord(workspace);
    await this.emitCreatedWorkspaceUpdate(
      descriptor,
      request.firstAgentContext ? "running" : undefined,
    );
    await this.workspaceObservation.reconcileNow();
    void this.workspaceGitService
      .getSnapshot(workspace.cwd, { force: true, includeForge: true, reason: "open_project" })
      .catch((error) => {
        this.sessionLogger.warn(
          { err: error, cwd: workspace.cwd },
          "Background snapshot refresh failed after workspace.create",
        );
      });
    if (request.firstAgentContext) {
      const firstAgentContext = request.firstAgentContext;
      this.workspaceAutoName.scheduleForDirectory(
        {
          workspaceId: workspace.workspaceId,
          cwd: workspace.cwd,
          firstAgentContext,
        },
        {
          currentSelection: this.getFocusedOrFallbackAgentSelectionForCwd(
            workspace.cwd,
            request.agent?.config,
          ),
        },
      );
    }
    return descriptor;
  }

  private async handleWorkspaceCreateLocal(
    request: Extract<SessionInboundMessage, { type: "workspace.create.request" }>,
    workspaceId?: string,
  ): Promise<WorkspaceDescriptorPayload> {
    if (request.source.kind !== "directory" && request.source.kind !== "chat") {
      throw new Error("Unexpected workspace source");
    }

    const source = request.source;
    const explicitTitle = request.title?.trim() || null;
    const promptTitle = resolveFirstAgentPromptTitle(request.firstAgentContext);
    const backgroundIntent = await this.workspaceBackgroundIntent(
      request.background,
      request.callerAgentId,
    );
    const workspace =
      source.kind === "chat"
        ? await this.workspaceProvisioning.createChatWorkspace(this.paseoHome, {
            expectsInitialAgent: Boolean(request.firstAgentContext),
          })
        : await this.withCheckoutForDirectory(expandTilde(source.path), async () => {
            const cwd = expandTilde(source.path);
            const directoryExists = await this.filesystem.isDirectory(cwd).catch(() => false);
            if (!directoryExists) {
              throw new SessionRequestError("directory_not_found", `Directory not found: ${cwd}`);
            }
            return this.workspaceProvisioning.createWorkspaceForDirectory(
              cwd,
              explicitTitle ?? promptTitle,
              source.projectId,
              {
                expectsInitialAgent: Boolean(request.firstAgentContext),
                workspaceId,
                metadata: request.metadata,
                ...backgroundIntent,
              },
            );
          });
    if (!workspace.background) {
      this.workspaceObservation.touchWorkspace(workspace.workspaceId);
    }
    const descriptor = await this.describeWorkspaceRecord(workspace);
    await this.emitCreatedWorkspaceUpdate(
      descriptor,
      request.firstAgentContext ? "running" : undefined,
    );
    await this.workspaceObservation.reconcileNow();
    void this.workspaceGitService
      .getSnapshot(workspace.cwd, { force: true, includeForge: true, reason: "open_project" })
      .catch((error) => {
        this.sessionLogger.warn(
          { err: error, cwd: workspace.cwd },
          "Background snapshot refresh failed after workspace.create",
        );
      });
    if (request.firstAgentContext && source.kind !== "chat") {
      const firstAgentContext = request.firstAgentContext;
      this.workspaceAutoName.scheduleForDirectory(
        {
          workspaceId: workspace.workspaceId,
          cwd: workspace.cwd,
          firstAgentContext,
        },
        {
          currentSelection: this.getFocusedOrFallbackAgentSelectionForCwd(
            workspace.cwd,
            request.agent?.config,
          ),
        },
      );
    }
    return descriptor;
  }

  private async handleWorkspaceCreateWorktree(
    request: Extract<SessionInboundMessage, { type: "workspace.create.request" }>,
    workspaceId?: string,
  ): Promise<WorkspaceDescriptorPayload> {
    if (request.source.kind !== "worktree") {
      throw new Error("Unexpected workspace source");
    }

    const source = request.source;

    if (!source.cwd && !source.projectId) {
      throw new SessionRequestError(
        "source_required",
        "cwd or projectId is required for a worktree-backed workspace",
      );
    }

    const sourceCwd = await resolveWorktreeSourceCwd(source, this.projectRegistry);

    const result = await this.createPaseoWorktreeWorkflow({
      cwd: sourceCwd,
      workspaceId,
      projectId: source.projectId,
      worktreeSlug: source.worktreeSlug,
      action: source.action,
      refName: source.refName,
      baseBranch: source.baseBranch,
      branchName: source.branchName,
      checkoutSource: source.checkoutSource,
      githubPrNumber: source.githubPrNumber,
      firstAgentContext: request.firstAgentContext,
      firstAgentSelection: request.agent?.config,
      title: request.title,
      metadata: request.metadata,
      ...(await this.workspaceBackgroundIntent(request.background, request.callerAgentId)),
      ...(this.daemonConfigStore.get().worktreeDirectory?.trim()
        ? { worktreeDirectory: this.daemonConfigStore.get().worktreeDirectory }
        : {}),
    });

    const descriptor = await this.describeCreatedWorktreeWorkspace(result);
    await this.emitCreatedWorkspaceUpdate(
      descriptor,
      request.firstAgentContext ? "running" : undefined,
    );
    return descriptor;
  }

  private async handleOpenProjectRequest(
    request: Extract<SessionInboundMessage, { type: "open_project_request" }>,
  ): Promise<void> {
    const requestedCwd = request.cwd;
    const cwd = expandTilde(requestedCwd);

    if (
      !this.supports(CLIENT_CAPS.projectlessWorkspaces) &&
      resolveManagedWorkspaceScope(cwd, this.paseoHome)
    ) {
      this.emit({
        type: "open_project_response",
        payload: {
          requestId: request.requestId,
          workspace: null,
          error: "Opening a projectless workspace requires a newer client",
        },
      });
      return;
    }

    try {
      const opened = await this.withCheckoutForDirectory(cwd, async () => {
        const directoryExists = await this.filesystem.isDirectory(cwd).catch(() => false);
        if (!directoryExists) {
          return null;
        }
        await renameEarlierProjectNames(cwd, {
          logger: this.sessionLogger,
          daemonHome: this.paseoHome,
        });
        const projectsBefore = new Map<string, PersistedProjectRecord>();
        for (const project of await this.projectRegistry.list()) {
          projectsBefore.set(project.projectId, project);
        }
        const workspacesBefore = new Map<string, PersistedWorkspaceRecord>();
        for (const workspaceRecord of await this.workspaceRegistry.listActive()) {
          workspacesBefore.set(workspaceRecord.workspaceId, workspaceRecord);
        }
        const workspace = await this.workspaceProvisioning.findOrCreateWorkspaceForDirectory(cwd);
        return { workspace, projectsBefore, workspacesBefore };
      });
      if (!opened) {
        this.sessionLogger.info(
          { requestedCwd, resolvedCwd: cwd, reason: "directory_not_found" },
          "Open project rejected",
        );
        this.emit({
          type: "open_project_response",
          payload: {
            requestId: request.requestId,
            workspace: null,
            error: `Directory not found: ${cwd}`,
            errorCode: "directory_not_found",
          },
        });
        return;
      }
      const { workspace, projectsBefore, workspacesBefore } = opened;
      const project = workspace.projectId
        ? await this.projectRegistry.get(workspace.projectId)
        : null;
      this.workspaceObservation.touchWorkspace(workspace.workspaceId);
      const descriptor = await this.describeWorkspaceRecord(workspace);
      await this.emitWorkspaceUpdateForWorkspaceId(workspace.workspaceId);
      await this.workspaceObservation.reconcileNow();
      this.sessionLogger.info(
        {
          requestedCwd,
          resolvedCwd: cwd,
          workspaceCwd: workspace.cwd,
          workspaceId: workspace.workspaceId,
          workspaceKind: workspace.kind,
          workspaceTransition: describeRegistryTransition(
            workspacesBefore.get(workspace.workspaceId) ?? null,
          ),
          projectId: workspace.projectId,
          projectKind: project?.kind ?? null,
          projectTransition: describeRegistryTransition(
            workspace.projectId ? (projectsBefore.get(workspace.projectId) ?? null) : null,
          ),
        },
        "Project opened",
      );
      this.emit({
        type: "open_project_response",
        payload: {
          requestId: request.requestId,
          workspace: descriptor,
          error: null,
        },
      });
      void this.workspaceGitService
        .getSnapshot(workspace.cwd, {
          force: true,
          includeForge: true,
          reason: "open_project",
        })
        .catch((error) => {
          this.sessionLogger.warn(
            { err: error, cwd: workspace.cwd },
            "Background snapshot refresh failed after open_project",
          );
        });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to open project";
      this.sessionLogger.error({ err: error, cwd }, "Failed to open project");
      this.emit({
        type: "open_project_response",
        payload: {
          requestId: request.requestId,
          workspace: null,
          error: message,
        },
      });
    }
  }

  private async handleProjectAddRequest(
    request: Extract<SessionInboundMessage, { type: "project.add.request" }>,
  ): Promise<void> {
    const requestedCwd = request.cwd;
    const cwd = expandTilde(requestedCwd);
    const directoryExists = await this.filesystem.isDirectory(cwd).catch(() => false);
    if (!directoryExists) {
      this.sessionLogger.info(
        { requestedCwd, resolvedCwd: cwd, reason: "directory_not_found" },
        "Add project rejected",
      );
      this.emit({
        type: "project.add.response",
        payload: {
          requestId: request.requestId,
          project: null,
          error: `Directory not found: ${cwd}`,
          errorCode: "directory_not_found",
        },
      });
      return;
    }

    try {
      await renameEarlierProjectNames(cwd, {
        logger: this.sessionLogger,
        daemonHome: this.paseoHome,
      });
      const projectsBefore = new Map<string, PersistedProjectRecord>();
      for (const project of await this.projectRegistry.list()) {
        projectsBefore.set(project.projectId, project);
      }
      const project = await this.workspaceProvisioning.findOrCreateProjectForDirectory(cwd);
      this.sessionLogger.info(
        {
          requestedCwd,
          resolvedCwd: cwd,
          projectId: project.projectId,
          projectKind: project.kind,
          projectTransition: describeRegistryTransition(
            projectsBefore.get(project.projectId) ?? null,
          ),
        },
        "Project added",
      );
      this.emit({
        type: "project.add.response",
        payload: {
          requestId: request.requestId,
          project: await this.buildProjectDescriptor(project),
          error: null,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to add project";
      this.sessionLogger.error({ err: error, cwd }, "Failed to add project");
      this.emit({
        type: "project.add.response",
        payload: {
          requestId: request.requestId,
          project: null,
          error: message,
        },
      });
    }
  }

  private async handleProjectCreateDirectoryRequest(
    request: Extract<SessionInboundMessage, { type: "project.create_directory.request" }>,
  ): Promise<void> {
    try {
      const result = await createProjectDirectory(
        { parentPath: request.parentPath, name: request.name },
        {
          registerProject: (directoryPath) =>
            this.workspaceProvisioning.findOrCreateProjectForDirectory(directoryPath),
        },
      );
      this.emit({
        type: "project.create_directory.response",
        payload: {
          requestId: request.requestId,
          directoryPath: result.directoryPath,
          project: await this.buildProjectDescriptor(result.project),
          error: null,
          errorCode: null,
        },
      });
    } catch (error) {
      const requestError =
        error instanceof ProjectDirectoryRequestError
          ? error
          : new ProjectDirectoryRequestError(
              "registration_failed",
              error instanceof Error ? error.message : "Failed to create project directory",
            );
      this.sessionLogger.error(
        {
          err: error,
          parentPath: request.parentPath,
          name: request.name,
          errorCode: requestError.code,
        },
        "Failed to create project directory",
      );
      this.emit({
        type: "project.create_directory.response",
        payload: {
          requestId: request.requestId,
          directoryPath: requestError.directoryPath,
          project: null,
          error: requestError.message,
          errorCode: requestError.code,
        },
      });
    }
  }

  private async handleWorkspaceGithubSearchRepositoriesRequest(
    request: Extract<
      SessionInboundMessage,
      { type: "workspace.github.search_repositories.request" }
    >,
  ): Promise<void> {
    try {
      const searchRepositories = (this.github as Partial<GitHubService>).searchRepositories;
      if (!searchRepositories) {
        throw new Error("GitHub repository search is unavailable");
      }
      const repositories = await searchRepositories.call(this.github, {
        cwd: homedir(),
        query: request.query,
        limit: request.limit,
      });
      this.emit({
        type: "workspace.github.search_repositories.response",
        payload: {
          requestId: request.requestId,
          repositories,
          status: "success",
          available: true,
          error: null,
        },
      });
    } catch (error) {
      const missing = error instanceof GitHubCliMissingError;
      const unauthenticated = error instanceof GitHubAuthenticationError;
      const commandError = error instanceof GitHubCommandError ? error.stderr.trim() : "";
      let message: string;
      if (missing) {
        message = "GitHub CLI (gh) is not installed or not in PATH";
      } else if (unauthenticated) {
        message = "GitHub CLI is not authenticated. Run gh auth login on the host.";
      } else if (commandError) {
        message = commandError;
      } else {
        message = error instanceof Error ? error.message : "GitHub search failed";
      }
      let payload: WorkspaceGithubSearchRepositoriesResponsePayload;
      if (missing) {
        payload = {
          status: "unavailable",
          requestId: request.requestId,
          repositories: [],
          reason: "gh_missing",
          available: false,
          error: message,
        };
      } else if (unauthenticated) {
        payload = {
          status: "unauthenticated",
          requestId: request.requestId,
          repositories: [],
          available: false,
          error: message,
        };
      } else {
        payload = {
          status: "error",
          requestId: request.requestId,
          repositories: [],
          available: true,
          error: message,
        };
      }
      this.sessionLogger.warn({ err: error }, "GitHub repository search failed");
      this.emit({
        type: "workspace.github.search_repositories.response",
        payload,
      });
    }
  }

  private async handleProjectGithubCloneRequest(
    request: Extract<SessionInboundMessage, { type: "project.github.clone.request" }>,
  ): Promise<void> {
    let normalizedRepo = request.repo;
    let checkoutPath: string | null = null;
    try {
      const repo = normalizeCloneRepository({
        repo: request.repo,
        cloneProtocol: request.cloneProtocol,
      });
      normalizedRepo = repo.displayName;
      const targetParent = resolve(expandTilde(request.targetDirectory.trim()));
      checkoutPath = resolve(targetParent, repo.name);
      if (!isPathInsideRoot(targetParent, checkoutPath)) {
        throw new Error("Resolved checkout path must stay inside the target directory");
      }

      await this.filesystem.ensureDirectory(targetParent);
      try {
        await lstat(checkoutPath);
        throw new Error(`Checkout path already exists: ${checkoutPath}`);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }

      const cloneStagingPath = await mkdtemp(resolve(targetParent, ".paseo-clone-"));
      try {
        await runGitCommand(["clone", repo.cloneUrl, cloneStagingPath], {
          cwd: targetParent,
          timeout: 5 * 60 * 1000,
          maxOutputBytes: 1024 * 1024,
          logger: this.sessionLogger,
        });
        await rename(cloneStagingPath, checkoutPath);
      } catch (error) {
        await rm(cloneStagingPath, { recursive: true, force: true }).catch((cleanupError) => {
          this.sessionLogger.warn(
            { err: cleanupError, cloneStagingPath },
            "Failed to clean up partial GitHub clone",
          );
        });
        throw error;
      }

      const project =
        await this.workspaceProvisioning.findOrCreateProjectForDirectory(checkoutPath);

      this.emit({
        type: "project.github.clone.response",
        payload: {
          requestId: request.requestId,
          repo: repo.displayName,
          checkoutPath,
          project: await this.buildProjectDescriptor(project),
          error: null,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to clone GitHub repo";
      this.sessionLogger.error(
        { err: error, repo: request.repo, targetDirectory: request.targetDirectory },
        "Failed to clone GitHub project",
      );
      this.emit({
        type: "project.github.clone.response",
        payload: {
          requestId: request.requestId,
          repo: normalizedRepo,
          checkoutPath,
          project: null,
          error: message,
        },
      });
    }
  }

  // Named accessor: the workspace descriptor builder and the git-watch test both read a workspace's
  // scripts snapshot through here; the workspace-scripts module owns the payload assembly.
  private buildWorkspaceScriptPayloadSnapshot(
    workspace: PersistedWorkspaceRecord,
    project: PersistedProjectRecord | null,
  ): Promise<WorkspaceDescriptorPayload["scripts"]> {
    return this.workspaceScripts.buildSnapshot(workspace, project);
  }

  private handleStartWorkspaceScriptRequest(request: StartWorkspaceScriptRequest): Promise<void> {
    return this.workspaceScripts.start(request);
  }

  private async handleWorkspaceScriptExecutionListRequest(
    request: WorkspaceScriptExecutionListRequest,
  ): Promise<void> {
    try {
      const executions = await this.workspaceScripts.listExecutions(
        request.workspaceId,
        request.scriptName,
      );
      this.emit({
        type: "workspace.script.execution.list.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          executions,
          error: null,
        },
      });
    } catch (error) {
      this.emit({
        type: "workspace.script.execution.list.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          executions: [],
          error: workspaceScriptExecutionErrorCode(error),
        },
      });
    }
  }

  private async handleWorkspaceScriptExecutionGetRequest(
    request: WorkspaceScriptExecutionGetRequest,
  ): Promise<void> {
    try {
      const execution = await this.workspaceScripts.getExecution(request);
      this.emit({
        type: "workspace.script.execution.get.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          executionId: request.executionId,
          execution,
          error: null,
        },
      });
    } catch (error) {
      this.emit({
        type: "workspace.script.execution.get.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          executionId: request.executionId,
          execution: null,
          error: workspaceScriptExecutionErrorCode(error),
        },
      });
    }
  }

  private async handleWorkspaceScriptListRequest(
    request: WorkspaceScriptListRequest,
  ): Promise<void> {
    try {
      const scripts = await this.workspaceScripts.list(request.workspaceId);
      this.emit({
        type: "workspace.script.list.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scripts,
          error: null,
        },
      });
    } catch (error) {
      this.emit({
        type: "workspace.script.list.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scripts: [],
          error: error instanceof Error ? error.message : "Failed to list workspace scripts",
        },
      });
    }
  }

  private async handleWorkspaceScriptStartRequest(
    request: WorkspaceScriptStartRequest,
  ): Promise<void> {
    try {
      const script = await this.workspaceScripts.launch({
        workspaceId: request.workspaceId,
        scriptName: request.scriptName,
      });
      this.emit({
        type: "workspace.script.start.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          script,
          error: null,
        },
      });
    } catch (error) {
      this.emit({
        type: "workspace.script.start.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          script: null,
          error: error instanceof Error ? error.message : "Failed to start workspace script",
        },
      });
    }
  }

  private async handleWorkspaceScriptStopRequest(
    request: WorkspaceScriptStopRequest,
  ): Promise<void> {
    try {
      const script = await this.workspaceScripts.stop(request);
      this.emit({
        type: "workspace.script.stop.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          script,
          error: null,
        },
      });
    } catch (error) {
      this.emit({
        type: "workspace.script.stop.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          script: null,
          error: error instanceof Error ? error.message : "Failed to stop workspace script",
        },
      });
    }
  }

  private async handleWorkspaceScriptTunnelOpenRequest(
    request: WorkspaceScriptTunnelOpenRequest,
  ): Promise<void> {
    try {
      // Amble: service tunnels follow the same owner rule as tunnel.exposure.open (ADR-0033).
      if (this.isRemote) {
        throw new Error(
          "Open a public tunnel on the computer that runs the app. A connected device cannot publish its ports.",
        );
      }
      const script = await this.workspaceScripts.openTunnel(request);
      this.emit({
        type: "workspace.script.tunnel.open.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          script,
          error: null,
        },
      });
    } catch (error) {
      this.emit({
        type: "workspace.script.tunnel.open.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          script: null,
          error: error instanceof Error ? error.message : "Failed to open tunnel",
        },
      });
    }
  }

  private async handleWorkspaceScriptTunnelCloseRequest(
    request: WorkspaceScriptTunnelCloseRequest,
  ): Promise<void> {
    try {
      const script = await this.workspaceScripts.closeTunnel(request);
      this.emit({
        type: "workspace.script.tunnel.close.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          script,
          error: null,
        },
      });
    } catch (error) {
      this.emit({
        type: "workspace.script.tunnel.close.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          scriptName: request.scriptName,
          script: null,
          error: error instanceof Error ? error.message : "Failed to stop tunnel",
        },
      });
    }
  }

  // COMPAT(desktopEditorBridge): added in v0.1.88, remove after 2026-12-03 once old clients no longer call daemon editor RPCs.
  private async handleLegacyListAvailableEditorsRequest(
    request: Extract<SessionInboundMessage, { type: "list_available_editors_request" }>,
  ): Promise<void> {
    this.emit({
      type: "list_available_editors_response",
      payload: {
        requestId: request.requestId,
        editors: [],
        error: "Editor opening moved to the desktop app and is no longer supported by the daemon",
      },
    });
  }

  private async handleLegacyOpenInEditorRequest(
    request: Extract<SessionInboundMessage, { type: "open_in_editor_request" }>,
  ): Promise<void> {
    this.emit({
      type: "open_in_editor_response",
      payload: {
        requestId: request.requestId,
        error: "Editor opening moved to the desktop app and is no longer supported by the daemon",
      },
    });
  }

  private async handleCreatePaseoWorktreeRequest(
    request: Extract<SessionInboundMessage, { type: "create_paseo_worktree_request" }>,
  ): Promise<void> {
    return handleCreateWorktreeRequest(
      {
        paseoHome: this.paseoHome,
        worktreesRoot: this.worktreesRoot,
        describeWorkspaceRecord: (result) => this.describeCreatedWorktreeWorkspace(result),
        emit: (message) => this.emit(message),
        sessionLogger: this.sessionLogger,
        createPaseoWorktreeWorkflow: (input) => this.createPaseoWorktreeWorkflow(input),
      },
      request,
    );
  }

  private async createPaseoWorktreeWorkflow(
    input: CreatePaseoWorktreeInput,
  ): Promise<CreateAmbleWorktreeWorkflowResult> {
    return createWorktreeWorkflow(
      {
        lifecycle: this.commandLifecycle,
        paseoHome: this.paseoHome,
        worktreesRoot: this.worktreesRoot,
        createPaseoWorktree: (workflowInput) => this.createPaseoWorktree(workflowInput),
        warmWorkspaceGitData: (workspace) => this.warmWorkspaceGitDataForWorkspace(workspace),
        autoNameWorkspaceBranchForFirstAgent: (autoNameInput) =>
          this.scheduleGitWorktreeAutoName(autoNameInput),
        startWorkspaceSetup: (workspaceId, operation) =>
          this.workspaceSetupRuntime.start(workspaceId, operation),
        assertWorkspaceAutomationAllowed: (workspaceId) =>
          assertWorkspaceAutomationAllowedForWorkspace(this.workspaceRegistry, workspaceId),
        emitWorkspaceUpdateForWorkspaceId: (workspaceId) =>
          this.emitWorkspaceUpdateForWorkspaceId(workspaceId),
        cacheWorkspaceSetupSnapshot: (workspaceId, snapshot) => {
          this.workspaceSetupObservation.cache(workspaceId, snapshot);
        },
        emit: (message) => this.emit(message),
        sessionLogger: this.sessionLogger,
        terminalManager: this.terminalManager,
        serviceProxy: this.serviceProxy,
        serviceProxyPublicBaseUrl: this.serviceProxyPublicBaseUrl,
        scriptRuntimeStore: this.scriptRuntimeStore,
        projectConfigStore: this.projectConfigStore,
        getDaemonTcpPort: this.getDaemonTcpPort,
        getDaemonTcpHost: this.getDaemonTcpHost,
        onScriptsChanged: (workspaceId, workspaceDirectory) => {
          this.workspaceScripts.emitStatusUpdate(workspaceId, workspaceDirectory);
        },
      },
      input,
    );
  }

  private async handleWorkspaceSetupStatusRequest(
    request: Extract<SessionInboundMessage, { type: "workspace_setup_status_request" }>,
  ): Promise<void> {
    return handleWorkspaceSetupStatusRequestMessage(
      {
        emit: (message) => this.emit(message),
        workspaceSetupSnapshots: this.workspaceSetupObservation,
        getWorkspace: (workspaceId) => this.workspaceRegistry.get(workspaceId),
      },
      request,
    );
  }

  private async handleWorkspaceSetupRunRequest(
    request: Extract<SessionInboundMessage, { type: "workspace.setup.run.request" }>,
  ): Promise<void> {
    return handleWorkspaceSetupRunRequestMessage(
      {
        lifecycle: this.commandLifecycle,
        getWorkspace: (workspaceId) => this.workspaceRegistry.get(workspaceId),
        clearAutomationBlock: (workspaceId) =>
          this.withWorkspaceCheckout(workspaceId, async (checkoutPath) => {
            const current = await this.workspaceRegistry.get(workspaceId);
            if (!current || current.archivedAt) {
              throw new Error(`Workspace not found: ${workspaceId}`);
            }
            return clearWorkspaceAutomationBlock(this.workspaceRegistry, workspaceId, {
              checkoutPath,
            });
          }),
        startWorkspaceSetup: (workspaceId, operation) =>
          this.workspaceSetupRuntime.start(workspaceId, operation),
        paseoHome: this.paseoHome,
        worktreesRoot: this.worktreesRoot,
        emitWorkspaceUpdateForWorkspaceId: (workspaceId) =>
          this.emitWorkspaceUpdateForWorkspaceId(workspaceId),
        cacheWorkspaceSetupSnapshot: (workspaceId, snapshot) =>
          this.workspaceSetupObservation.cache(workspaceId, snapshot),
        emit: (message) => this.emit(message),
        sessionLogger: this.sessionLogger,
        terminalManager: this.terminalManager,
        serviceProxy: this.serviceProxy,
        serviceProxyPublicBaseUrl: this.serviceProxyPublicBaseUrl,
        scriptRuntimeStore: this.scriptRuntimeStore,
        projectConfigStore: this.projectConfigStore,
        getDaemonTcpPort: this.getDaemonTcpPort,
        getDaemonTcpHost: this.getDaemonTcpHost,
        onScriptsChanged: (workspaceId, workspaceDirectory) =>
          this.workspaceScripts.emitStatusUpdate(workspaceId, workspaceDirectory),
      },
      request,
    );
  }

  private buildWorkspaceArchiveDependencies(): ArchiveDependencies {
    return {
      lifecycle: this.commandLifecycle,
      paseoHome: this.paseoHome,
      paseoWorktreesBaseRoot: this.worktreesRoot,
      worktreeManagers: this.pluginRuntime,
      workspaceArchiveOperations: this.workspaceArchiveOperations,
      github: this.github,
      workspaceGitService: this.workspaceGitService,
      projectConfigStore: this.projectConfigStore,
      agentManager: this.agentManager,
      agentStorage: this.agentStorage,
      findWorkspaceIdForCwd: (cwd) => this.findWorkspaceIdForCwd(cwd),
      getWorkspace: (workspaceId) => this.workspaceRegistry.get(workspaceId),
      listActiveWorkspaces: () => this.listActiveWorkspaceRefs(),
      hasSkippedWorkspaceRecords: () => this.hasSkippedWorkspaceRecords(),
      archiveWorkspaceRecord: (workspaceId, archivedAt) =>
        this.archiveWorkspaceRecord(workspaceId, archivedAt),
      emitWorkspaceUpdatesForWorkspaceIds: this.publishWorkspaceArchiveUpdates,
      markWorkspaceArchiving: (workspaceIds, archivingAt) =>
        this.markWorkspaceArchiving(workspaceIds, archivingAt),
      clearWorkspaceArchiving: (workspaceIds) => this.clearWorkspaceArchiving(workspaceIds),
      assertWorkspaceAutomationAllowed: (workspaceId) =>
        assertWorkspaceAutomationAllowedForWorkspace(this.workspaceRegistry, workspaceId),
      isCheckoutUntrusted: (checkoutPath) =>
        isCheckoutUntrusted(this.workspaceRegistry, checkoutPath),
      killTerminalsForWorkspace: (workspaceId) =>
        this.terminalController.killTerminalsForWorkspace(workspaceId),
      stopWorkspaceSetup: (workspaceId) => this.workspaceSetupRuntime.stop(workspaceId),
      sessionLogger: this.sessionLogger,
    };
  }

  private createWorkspaceArchive(): WorkspaceArchive {
    return this.workspaceArchiveFactory(this.buildWorkspaceArchiveDependencies());
  }

  private async handleWorkspaceArchiveInspectRequest(
    request: Extract<SessionInboundMessage, { type: "workspace.archive.inspect.request" }>,
  ): Promise<void> {
    try {
      const results = await this.createWorkspaceArchive().inspect(request.workspaceIds);
      this.emit({
        type: "workspace.archive.inspect.response",
        payload: {
          requestId: request.requestId,
          results,
          error: null,
        },
      });
    } catch (error) {
      const message = getErrorMessageOr(error, "Failed to inspect workspace archive safety");
      this.sessionLogger.error(
        { err: error, workspaceIds: request.workspaceIds, requestId: request.requestId },
        "Failed to inspect workspace archive safety",
      );
      this.emit({
        type: "workspace.archive.inspect.response",
        payload: {
          requestId: request.requestId,
          results: [],
          error: message,
        },
      });
    }
  }

  private async handleArchiveWorkspaceRequest(
    request: Extract<SessionInboundMessage, { type: "archive_workspace_request" }>,
  ): Promise<void> {
    try {
      // COMPAT(workspaceArchiveWarnings): added in v0.22.0, remove after 2027-06-15 once client floor >= v0.22.0.
      const skipBuiltInChecks = !this.supports(CLIENT_CAPS.workspaceArchiveWarnings);
      // Claim the archive queue before any await, so an undo sent right behind this request
      // queues after it and cancels it instead of running first.
      const outcome = await this.workspaceArchiveOperations.archive(
        request.workspaceId,
        async (signal) => {
          const existing = await this.workspaceRegistry.get(request.workspaceId);
          if (!existing) {
            throw new Error(`Workspace not found: ${request.workspaceId}`);
          }
          return this.createWorkspaceArchive().archive({
            scope: { kind: "workspace", workspaceId: existing.workspaceId },
            force: request.force,
            confirmDiscardUncommittedChanges: request.confirmDiscardUncommittedChanges,
            uncommittedChangesFingerprint: request.uncommittedChangesFingerprint,
            requestId: request.requestId,
            signal,
            skipBuiltInChecks,
          });
        },
        request.force,
      );

      if (outcome.kind === "canceled") {
        this.emit({
          type: "archive_workspace_response",
          payload: {
            requestId: request.requestId,
            workspaceId: request.workspaceId,
            archivedAt: null,
            error: "Workspace archive was undone",
            canceled: true,
          },
        });
        return;
      }

      if (outcome.kind === "blocked") {
        this.emit({
          type: "archive_workspace_response",
          payload: {
            requestId: request.requestId,
            workspaceId: request.workspaceId,
            archivedAt: null,
            error: formatArchiveWarningsSummary(outcome.warnings),
            warnings: outcome.warnings,
          },
        });
        return;
      }

      const archivedWorkspace = await this.workspaceRegistry.get(request.workspaceId);
      const archivedAt = archivedWorkspace?.archivedAt ?? new Date().toISOString();
      this.emit({
        type: "archive_workspace_response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          archivedAt,
          error: null,
          removedDirectory: outcome.result.removedDirectory,
          directoryLeftBehind: outcome.result.directoryLeftBehind,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to archive workspace";
      this.sessionLogger.error(
        { err: error, workspaceId: request.workspaceId },
        "Failed to archive workspace",
      );
      this.emit({
        type: "archive_workspace_response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          archivedAt: null,
          error: message,
          ...(error instanceof DirtyWorktreeArchiveError
            ? {
                archiveRefusal: {
                  code: "WORKSPACE_ARCHIVE_UNCOMMITTED_CHANGES" as const,
                  count: error.count,
                  paths: error.paths,
                  fingerprint: error.fingerprint,
                  statusCheckFailed: error.statusCheckFailed,
                },
              }
            : {}),
        },
      });
    }
  }

  private async handleWorkspaceArchiveUndoRequest(
    request: Extract<SessionInboundMessage, { type: "workspace.archive.undo.request" }>,
  ): Promise<void> {
    try {
      await this.workspaceArchiveOperations.undo(request.workspaceId, (input) =>
        this.withWorkspaceCheckout(request.workspaceId, () =>
          this.restoreArchivedWorkspaceAndAgents(request.workspaceId, input),
        ),
      );
      this.emit({
        type: "workspace.archive.undo.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          accepted: true,
          error: null,
        },
      });
    } catch (error) {
      this.sessionLogger.warn(
        { err: error, workspaceId: request.workspaceId, requestId: request.requestId },
        "session: workspace.archive.undo.request rejected",
      );
      this.emit({
        type: "workspace.archive.undo.response",
        payload: {
          requestId: request.requestId,
          workspaceId: request.workspaceId,
          accepted: false,
          error: getErrorMessageOr(error, "Failed to undo the workspace archive"),
        },
      });
    }
  }

  // Runs on the archive lane after any in-flight archive has stopped, so the record reflects how
  // far it got: still active when it was canceled early, archived (directory kept or removed)
  // otherwise.
  private async restoreArchivedWorkspaceAndAgents(
    workspaceId: string,
    input: WorkspaceArchiveUndoInput,
  ): Promise<void> {
    const workspace = await this.workspaceRegistry.get(workspaceId);
    if (!workspace) {
      throw new Error(`Workspace not found: ${workspaceId}`);
    }
    if (workspace.archivedAt) {
      await this.workspaceRecovery.restore(workspaceId);
    } else if (input.archivedAt) {
      await this.workspaceProvisioning.ensureWorkspaceRecordUnarchived(workspace, input.archivedAt);
    }
    await this.publishRecoveredWorkspace(workspaceId);
  }

  private async handleWorkspaceClearAttentionRequest(
    request: Extract<SessionInboundMessage, { type: "workspace.clear_attention.request" }>,
  ): Promise<void> {
    const { requestId, workspaceId } = request;
    const requestedWorkspaceIds = Array.isArray(workspaceId) ? workspaceId : [workspaceId];
    let agents: AgentSnapshotPayload[];
    try {
      agents = await this.listAgentPayloads({
        workspaceIds: requestedWorkspaceIds,
        includeBackground: true,
      });
    } catch (error) {
      const message = getErrorMessage(error);
      const results = requestedWorkspaceIds.map((requestedWorkspaceId) => ({
        workspaceId: requestedWorkspaceId,
        clearedAgentIds: [],
        success: false,
        error: message,
      }));
      this.emit({
        type: "workspace.clear_attention.response",
        payload: {
          requestId,
          workspaceId,
          clearedAgentIds: [],
          results,
          success: false,
          error: message,
        },
      });
      return;
    }
    const results: Array<{
      workspaceId: string;
      clearedAgentIds: string[];
      success: boolean;
      error: string | null;
    }> = [];

    for (const requestedWorkspaceId of requestedWorkspaceIds) {
      const clearedAgentIds: string[] = [];
      try {
        const workspace = await this.workspaceRegistry.get(requestedWorkspaceId);
        if (!workspace || workspace.archivedAt) {
          throw new Error(`Workspace not found: ${requestedWorkspaceId}`);
        }

        // Clearing attention is scoped to the workspace that OWNS the agent, by
        // workspaceId — never by comparing cwd strings. A sibling workspace
        // sharing the same directory keeps its own agents' attention.
        const clearableAgentIds = agents
          .filter((agent) => !agent.archivedAt)
          .filter((agent) => agent.workspaceId === workspace.workspaceId)
          .filter((agent) => agent.requiresAttention === true)
          .filter((agent) => (agent.pendingPermissions?.length ?? 0) === 0)
          .filter((agent) => agent.attentionReason !== "permission")
          .map((agent) => agent.id);

        for (const agentId of clearableAgentIds) {
          const liveAgent = this.agentManager.getAgent(agentId);
          if (liveAgent) {
            await this.agentManager.clearAgentAttention(agentId);
            clearedAgentIds.push(agentId);
            continue;
          }

          const record = await this.agentStorage.get(agentId);
          if (
            !record ||
            record.internal ||
            record.archivedAt ||
            record.requiresAttention !== true
          ) {
            continue;
          }
          await this.agentManager.clearAgentAttention(agentId);
          clearedAgentIds.push(agentId);
        }
        await this.clearWorkspaceTerminalAttention(workspace.workspaceId);

        await this.emitWorkspaceUpdateForWorkspaceId(workspace.workspaceId);
        results.push({
          workspaceId: requestedWorkspaceId,
          clearedAgentIds,
          success: true,
          error: null,
        });
      } catch (error) {
        const message = getErrorMessage(error);
        this.sessionLogger.error(
          { err: error, workspaceId: requestedWorkspaceId },
          "Failed to clear workspace attention",
        );
        results.push({
          workspaceId: requestedWorkspaceId,
          clearedAgentIds,
          success: false,
          error: message,
        });
      }
    }

    const clearedAgentIds = results.flatMap((result) => result.clearedAgentIds);
    const failedResults = results.filter((result) => !result.success);
    this.emit({
      type: "workspace.clear_attention.response",
      payload: {
        requestId,
        workspaceId,
        clearedAgentIds,
        results,
        success: failedResults.length === 0,
        error:
          failedResults.length === 0
            ? null
            : failedResults
                .map((result) => result.error)
                .filter((error) => error !== null)
                .join("; "),
      },
    });
  }

  private async handleWorkspaceMarkUnreadRequest(
    request: Extract<SessionInboundMessage, { type: "workspace.mark_unread.request" }>,
  ): Promise<void> {
    const { requestId, workspaceId } = request;
    let markedAgentId: string | null = null;
    try {
      const workspace = await this.workspaceRegistry.get(workspaceId);
      if (!workspace || workspace.archivedAt) {
        throw new Error(`Workspace not found: ${workspaceId}`);
      }

      const agents = (
        await this.listAgentPayloads({
          workspaceIds: [workspaceId],
          includeBackground: true,
          includeAncestors: true,
        })
      ).filter((agent) => this.isProviderVisibleToClient(agent.provider));
      const agentsById = new Map(agents.map((agent) => [agent.id, agent] as const));
      const candidates = agents
        .filter((agent) => !agent.archivedAt && !agent.background)
        .filter((agent) => agent.workspaceId === workspace.workspaceId)
        .filter((agent) => resolveWorkspaceRootAgent(agent, agentsById)?.id === agent.id)
        .filter(
          (agent) =>
            agent.status === "idle" || agent.status === "closed" || agent.status === "error",
        )
        .filter((agent) => agent.requiresAttention !== true)
        .filter((agent) => (agent.pendingPermissions?.length ?? 0) === 0)
        .sort(
          (left, right) =>
            right.updatedAt.localeCompare(left.updatedAt) || left.id.localeCompare(right.id),
        );
      const candidate = candidates[0];
      if (!candidate) {
        throw new Error(`Workspace has no read agent to mark unread: ${workspaceId}`);
      }

      await this.agentManager.markAgentUnread(candidate.id);
      markedAgentId = candidate.id;
      this.emit({
        type: "workspace.mark_unread.response",
        payload: {
          requestId,
          workspaceId,
          markedAgentId,
          success: true,
          error: null,
        },
      });
    } catch (error) {
      const message = getErrorMessage(error);
      this.sessionLogger.error({ err: error, workspaceId }, "Failed to mark workspace unread");
      this.emit({
        type: "workspace.mark_unread.response",
        payload: {
          requestId,
          workspaceId,
          markedAgentId,
          success: false,
          error: message,
        },
      });
    }
  }

  private async handleAgentMarkUnreadRequest(
    request: Extract<SessionInboundMessage, { type: "agent.mark_unread.request" }>,
  ): Promise<void> {
    const { requestId, agentId } = request;
    try {
      const stored = await this.agentStorage.get(agentId);
      if (!stored) {
        throw new Error(`Agent not found: ${agentId}`);
      }
      await this.agentManager.markAgentUnread(agentId);
      this.emit({
        type: "agent.mark_unread.response",
        payload: {
          requestId,
          agentId,
          success: true,
          error: null,
        },
      });
    } catch (error) {
      const message = getErrorMessage(error);
      this.sessionLogger.error({ err: error, agentId }, "Failed to mark agent unread");
      this.emit({
        type: "agent.mark_unread.response",
        payload: {
          requestId,
          agentId,
          success: false,
          error: message,
        },
      });
    }
  }

  private async handleFetchAgent(agentIdOrIdentifier: string, requestId: string): Promise<void> {
    // An unknown agent is a null agent, not an error. Errors are for empty or ambiguous identifiers.
    const resolved = await this.resolveAgentIdentifier(agentIdOrIdentifier);
    if (!resolved.ok) {
      this.emit({
        type: "fetch_agent_response",
        payload: {
          requestId,
          agent: null,
          project: null,
          error: resolved.notFound ? null : resolved.error,
        },
      });
      return;
    }

    const agent = await this.getAgentPayloadById(resolved.agentId);
    const workspace = agent?.workspaceId
      ? (this.workspaceRegistry.peekSync?.(agent.workspaceId) ??
        (await this.workspaceRegistry.get(agent.workspaceId)))
      : null;
    if (
      !agent ||
      (workspace?.projectId === null && !this.supports(CLIENT_CAPS.projectlessWorkspaces))
    ) {
      this.emit({
        type: "fetch_agent_response",
        payload: { requestId, agent: null, project: null, error: null },
      });
      return;
    }

    const project = agent.workspaceId
      ? await this.buildProjectPlacementForWorkspaceId(agent.workspaceId)
      : null;
    this.emit({
      type: "fetch_agent_response",
      payload: { requestId, agent, project, error: null },
    });
  }

  private async replyWithCachedAgentTimeline(
    msg: Extract<SessionInboundMessage, { type: "fetch_agent_timeline_request" }>,
    direction: AgentTimelineFetchDirection,
    pageLimit: number,
    cursor: AgentTimelineCursor | undefined,
    source?: object,
  ): Promise<boolean> {
    const cache = this.agentHistoryCache;
    if (
      !cache ||
      msg.preferCached !== true ||
      direction !== "tail" ||
      cursor ||
      this.agentManager.getAgent(msg.agentId)
    )
      return false;
    let cached = null;
    try {
      cached = await readCachedAgentHistoryPage({
        agentId: msg.agentId,
        cache,
        readRecord: (agentId) => this.agentStorage.get(agentId),
        resolveProjectId: async (workspaceId) =>
          workspaceId ? ((await this.workspaceRegistry.get(workspaceId))?.projectId ?? null) : null,
        isActive: () => !this.isCleanedUp && this.authorization.allowsPermission("workspace.read"),
      });
    } catch {
      this.sessionLogger.debug(
        { code: "AGENT_HISTORY_CACHE_UNAVAILABLE" },
        "Temporary chat snapshot unavailable",
      );
    }
    if (!cached || this.agentManager.getAgent(msg.agentId) || !cached.isCurrent()) return false;
    const page = cached.snapshot;
    const record = cached.record;
    const rows = pageLimit > 0 ? page.rows.slice(-pageLimit) : page.rows;
    this.emitForSource(
      {
        type: "fetch_agent_timeline_response",
        payload: {
          requestId: msg.requestId,
          agentId: msg.agentId,
          agent: this.buildStoredAgentPayload(
            record,
            new Set(this.agentManager.getRegisteredProviderIds()),
          ),
          direction,
          projection: "projected",
          epoch: page.epoch,
          reset: false,
          staleCursor: false,
          gap: false,
          window: page.window,
          startCursor: null,
          endCursor: null,
          hasOlder: page.hasOlder || rows.length < page.rows.length,
          hasNewer: false,
          cached: true,
          cachedAt: cached.cachedAt,
          entries: rows
            .filter((row) => this.supportsTimelineItem(row.item, source))
            .map((row) => ({
              provider: record.provider,
              item: row.item,
              timestamp: row.timestamp,
              seqStart: row.seqStart,
              seqEnd: row.seqEnd,
              sourceSeqRanges: row.sourceSeqRanges,
              collapsed: [],
            })),
          error: null,
        },
      },
      source,
    );
    return true;
  }

  private async handleFetchAgentTimelineRequest(
    msg: Extract<SessionInboundMessage, { type: "fetch_agent_timeline_request" }>,
    source?: object,
  ): Promise<void> {
    const direction: AgentTimelineFetchDirection = msg.direction ?? (msg.cursor ? "after" : "tail");
    const projection = "projected" as const;
    const cursor = msg.cursor ? this.readWireCursor(msg.cursor, source) : undefined;

    try {
      if (
        await this.replyWithCachedAgentTimeline(
          msg,
          direction,
          msg.limit ?? (direction === "after" ? 0 : 200),
          cursor,
          source,
        )
      )
        return;
      const historySource = await this.resolveAgentHistorySource(msg.agentId);
      const historyProvider =
        historySource.kind === "live"
          ? historySource.agent.provider
          : historySource.record.provider;

      const fetchedControlTimeline = await this.agentManager.fetchTimeline(msg.agentId, {
        direction,
        cursor,
        limit: msg.limit,
        wholeTurns: msg.wholeTurns,
      });
      const record =
        historySource.kind === "stored"
          ? historySource.record
          : await this.agentStorage.get(msg.agentId);
      const agentPayload = this.projectTimelineAgent({
        agentId: msg.agentId,
        source: historySource,
        record,
      });
      const selectedTimeline = {
        timeline: fetchedControlTimeline,
        entries: fetchedControlTimeline.rows,
        startSeq: fetchedControlTimeline.startSeq,
        endSeq: fetchedControlTimeline.endSeq,
        hasOlder: fetchedControlTimeline.hasOlder,
        hasNewer: fetchedControlTimeline.hasNewer,
      };
      const epoch = this.wireEpoch(
        fetchedControlTimeline.epoch,
        fetchedControlTimeline.retirementCount,
        source,
      );
      const startCursor =
        selectedTimeline.startSeq !== null ? { epoch, seq: selectedTimeline.startSeq } : null;
      const endCursor =
        selectedTimeline.endSeq !== null ? { epoch, seq: selectedTimeline.endSeq } : null;
      const entries = selectedTimeline.entries.filter((entry) =>
        this.supportsTimelineItem(entry.item, source),
      );

      const response: SessionOutboundMessage = {
        type: "fetch_agent_timeline_response",
        payload: {
          requestId: msg.requestId,
          agentId: msg.agentId,
          agent: agentPayload,
          direction,
          projection,
          epoch,
          reset: fetchedControlTimeline.reset,
          staleCursor: fetchedControlTimeline.staleCursor,
          gap: fetchedControlTimeline.gap,
          window: selectedTimeline.timeline.window,
          startCursor,
          endCursor,
          hasOlder: selectedTimeline.hasOlder,
          hasNewer: selectedTimeline.hasNewer,
          ...(msg.mergeWindow === true ? { mergeWindow: true } : {}),
          ...(this.appliesRewinds(source)
            ? { retirements: fetchedControlTimeline.retirements }
            : {}),
          activeSegmentStartSeq: fetchedControlTimeline.activeSegmentStartSeq,
          entries: entries.map((entry) => {
            const payloadEntry = {
              // A row keeps the provider that wrote it; older rows have none.
              provider: entry.provider ?? historyProvider,
              item: entry.item,
              timestamp: entry.timestamp,
              seqStart: entry.seqStart,
              seqEnd: entry.seqEnd,
              sourceSeqRanges: entry.sourceSeqRanges,
              turnMetrics: entry.turnMetrics,
              turnId: undefined as string | undefined,
              collapsed: (
                source
                  ? this.supportsForSource(CLIENT_CAPS.reasoningMergeEnum, source)
                  : this.supports(CLIENT_CAPS.reasoningMergeEnum)
              )
                ? entry.collapsed
                : entry.collapsed.filter((value) => value !== "reasoning_merge"),
            };
            payloadEntry.turnId = entry.turnId;
            return payloadEntry;
          }),
          error: null,
        },
      };
      if (source && this.onMessageToSource) {
        try {
          await this.onMessageToSource(source, this.delivery.authorizeReply(response, source));
        } catch (error) {
          if (error instanceof Error && error.message === "Logical message too large") throw error;
          return;
        }
      } else {
        this.emit(response);
      }
    } catch (error) {
      this.sessionLogger.error(
        { err: error, agentId: msg.agentId },
        "Failed to handle fetch_agent_timeline_request",
      );
      this.emitForSource(
        {
          type: "fetch_agent_timeline_response",
          payload: {
            requestId: msg.requestId,
            agentId: msg.agentId,
            agent: null,
            direction,
            projection,
            epoch: "",
            reset: false,
            staleCursor: false,
            gap: false,
            window: { minSeq: 0, maxSeq: 0, nextSeq: 0 },
            startCursor: null,
            endCursor: null,
            hasOlder: false,
            hasNewer: false,
            ...(msg.mergeWindow === true ? { mergeWindow: true } : {}),
            entries: [],
            error: error instanceof Error ? error.message : String(error),
          },
        },
        source,
      );
    }
  }

  private async handleAgentTimelineAppendRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.timeline.append.request" }>,
  ): Promise<void> {
    const pluginId = parsePluginClientId(this.clientId);
    if (!pluginId) throw new Error("Only plugin sessions can append plugin timeline items");
    assertPluginTimelineKind(msg.item.kind);
    assertPluginTimelineDataSize(msg.item.data);
    const { seq, epoch, retirementCount } = await this.agentManager.appendTimelineItem(
      msg.agentId,
      { ...msg.item, pluginId },
    );
    this.emit({
      type: "agent.timeline.append.response",
      payload: { requestId: msg.requestId, seq, epoch: this.wireEpoch(epoch, retirementCount) },
    });
  }

  private async handleAgentTimelineSearchRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.timeline.search.request" }>,
    source?: object,
  ): Promise<void> {
    try {
      await this.loadAgentHistoryPayload(msg.agentId);
      const rows = await this.agentManager.getTimelineRows(msg.agentId);
      const before = await this.agentManager.fetchTimeline(msg.agentId, {
        direction: "tail",
        limit: 1,
      });
      const result = await searchTimeline({ rows, query: msg.query, cursor: msg.cursor });
      const after = await this.agentManager.fetchTimeline(msg.agentId, {
        direction: "tail",
        limit: 1,
      });
      if (after.epoch !== before.epoch || after.retirementCount !== before.retirementCount) {
        throw new Error("History changed; search again");
      }
      const epoch = this.wireEpoch(before.epoch, before.retirementCount, source);
      this.emitForSource(
        {
          type: "agent.timeline.search.response",
          payload: {
            requestId: msg.requestId,
            agentId: msg.agentId,
            epoch,
            ...result,
            error: null,
          },
        },
        source,
      );
    } catch (error) {
      this.emitForSource(
        {
          type: "agent.timeline.search.response",
          payload: {
            requestId: msg.requestId,
            agentId: msg.agentId,
            epoch: "",
            locations: [],
            nextCursor: null,
            error: error instanceof Error ? error.message : String(error),
          },
        },
        source,
      );
    }
  }

  private async handleAgentTimelineListPromptsRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.timeline.list_prompts.request" }>,
    source?: object,
  ): Promise<void> {
    try {
      await this.loadAgentHistoryPayload(msg.agentId);
      const { head, rows } = await this.agentManager.getTimelinePrompts(msg.agentId);
      const index = buildTimelinePromptIndex(
        this.wireEpoch(head.epoch, head.retirementCount, source),
        rows,
      );
      this.emitForSource(
        {
          type: "agent.timeline.list_prompts.response",
          payload: {
            requestId: msg.requestId,
            agentId: msg.agentId,
            ...index,
            error: null,
          },
        },
        source,
      );
    } catch (error) {
      if (error instanceof Error && error.message === `Agent not found: ${msg.agentId}`) {
        this.sessionLogger.debug(
          { agentId: msg.agentId },
          "Agent unavailable for agent.timeline.list_prompts.request",
        );
      } else {
        this.sessionLogger.error(
          { err: error, agentId: msg.agentId },
          "Failed to handle agent.timeline.list_prompts.request",
        );
      }
      this.emitForSource(
        {
          type: "agent.timeline.list_prompts.response",
          payload: {
            requestId: msg.requestId,
            agentId: msg.agentId,
            epoch: "",
            prompts: [],
            error: error instanceof Error ? error.message : String(error),
          },
        },
        source,
      );
    }
  }

  private async handleAgentPromptHistoryRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.prompts.history.request" }>,
    source?: object,
  ): Promise<void> {
    try {
      const scope = msg.scope ?? (msg.agentId ? "thread" : msg.workspaceId ? "project" : "all");
      const limit = Math.min(msg.limit ?? 200, 500);
      const collected: ReturnType<typeof collectPersonPromptsFromRows> = [];
      const seenTexts = new Set<string>();
      const placementCache = new Map<string, Promise<ProjectPlacementPayload | null>>();
      const getPlacement = (workspaceId: string | undefined) => {
        if (!workspaceId) return Promise.resolve(null);
        const existing = placementCache.get(workspaceId);
        if (existing) return existing;
        const promise = this.buildProjectPlacementForWorkspaceId(workspaceId);
        placementCache.set(workspaceId, promise);
        return promise;
      };

      const appendForAgent = async (agentId: string, workspaceId?: string): Promise<void> => {
        await ensureAgentLoaded(agentId, {
          agentManager: this.agentManager,
          agentStorage: this.agentStorage,
          logger: this.sessionLogger,
          purpose: "history",
        });
        const rows = await this.agentManager.getTimelineRows(agentId);
        const placement = await getPlacement(workspaceId);
        collected.push(
          ...collectPersonPromptsFromRows({
            agentId,
            workspaceId,
            projectId: placement?.projectKey ?? undefined,
            rows,
          }),
        );
      };

      if (scope === "thread") {
        if (!msg.agentId) {
          this.emitForSource(
            {
              type: "agent.prompts.history.response",
              payload: { requestId: msg.requestId, prompts: [], error: null },
            },
            source,
          );
          return;
        }
        const live = this.agentManager.getAgent(msg.agentId);
        const stored = live ? null : await this.agentStorage.get(msg.agentId);
        const workspaceId = live?.workspaceId ?? stored?.workspaceId ?? msg.workspaceId;
        await appendForAgent(msg.agentId, workspaceId);
      } else {
        const listed = await this.listAgentPayloads({
          ...(scope === "project" && msg.workspaceId ? { workspaceIds: [msg.workspaceId] } : {}),
          includeBackground: false,
          includeArchived: true,
          includeUnavailablePersisted: true,
        });
        const candidates = [...listed]
          .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
          .slice(0, 40);
        if (msg.agentId && !candidates.some((entry) => entry.id === msg.agentId)) {
          const live = this.agentManager.getAgent(msg.agentId);
          const stored = live ? null : await this.agentStorage.get(msg.agentId);
          const workspaceId = live?.workspaceId ?? stored?.workspaceId;
          if (
            (live || stored) &&
            (scope !== "project" || !msg.workspaceId || workspaceId === msg.workspaceId)
          ) {
            try {
              await appendForAgent(msg.agentId, workspaceId ?? undefined);
            } catch {
              // Skip unavailable thread history.
            }
          }
        }
        for (const agent of candidates) {
          if (scope === "project" && msg.workspaceId && agent.workspaceId !== msg.workspaceId) {
            continue;
          }
          try {
            await appendForAgent(agent.id, agent.workspaceId ?? undefined);
          } catch {
            // Skip archived or unavailable agent histories without failing the full search.
          }
        }
      }

      collected.sort((a, b) => b.createdAt - a.createdAt);
      const prompts: typeof collected = [];
      for (const entry of collected) {
        if (seenTexts.has(entry.text)) continue;
        seenTexts.add(entry.text);
        prompts.push(entry);
        if (prompts.length >= limit) break;
      }

      this.emitForSource(
        {
          type: "agent.prompts.history.response",
          payload: {
            requestId: msg.requestId,
            prompts,
            error: null,
          },
        },
        source,
      );
    } catch (error) {
      this.sessionLogger.error(
        { err: error, agentId: msg.agentId },
        "Failed to handle agent.prompts.history.request",
      );
      this.emitForSource(
        {
          type: "agent.prompts.history.response",
          payload: {
            requestId: msg.requestId,
            prompts: [],
            error: error instanceof Error ? error.message : String(error),
          },
        },
        source,
      );
    }
  }

  /**
   * Provider children are part of their parent's history: a stored parent, archived or not, is
   * read without resuming its provider.
   */
  private async loadProviderSubagentParent(parentAgentId: string): Promise<void> {
    const source = await loadAgentHistory(parentAgentId, {
      agentManager: this.agentManager,
      agentStorage: this.agentStorage,
      logger: this.sessionLogger,
      purpose: "history",
    });
    const internal = source.kind === "live" ? source.agent.internal : source.record.internal;
    if (internal) {
      throw new Error(`Unknown agent '${parentAgentId}'`);
    }
  }

  private async handleProviderSubagentListRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.provider_subagents.list.request" }>,
  ): Promise<void> {
    try {
      // An unloaded parent whose finished subagent list is already known is answered from that
      // list; resuming its provider session would only rebuild the same in-memory read.
      const includeArchived = msg.includeArchived === true;
      const known = includeArchived
        ? undefined
        : await knownStoredProviderSubagents(
            this.agentManager,
            this.agentStorage,
            msg.parentAgentId,
          );
      if (known) {
        this.emit({
          type: "agent.provider_subagents.list.response",
          payload: {
            requestId: msg.requestId,
            parentAgentId: msg.parentAgentId,
            subagents: known,
            error: null,
          },
        });
        return;
      }
      await this.loadProviderSubagentParent(msg.parentAgentId);
      const subagents = await this.agentManager.listProviderSubagents(msg.parentAgentId, {
        includeArchived,
      });
      if (!includeArchived) {
        rememberProviderSubagents(this.agentManager, msg.parentAgentId, subagents);
      }
      this.emit({
        type: "agent.provider_subagents.list.response",
        payload: {
          requestId: msg.requestId,
          parentAgentId: msg.parentAgentId,
          subagents,
          error: null,
        },
      });
    } catch (error) {
      this.emit({
        type: "agent.provider_subagents.list.response",
        payload: {
          requestId: msg.requestId,
          parentAgentId: msg.parentAgentId,
          subagents: [],
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  private async handleProviderSubagentArchiveRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.provider_subagents.archive.request" }>,
  ): Promise<void> {
    try {
      await this.loadProviderSubagentParent(msg.parentAgentId);
      const { archived, skippedIds } = await this.agentManager.archiveProviderSubagents(
        msg.parentAgentId,
        {
          ...(msg.subagentIds !== undefined ? { subagentIds: msg.subagentIds } : {}),
          ...(msg.parentSubagentId !== undefined ? { parentSubagentId: msg.parentSubagentId } : {}),
        },
      );
      this.emit({
        type: "agent.provider_subagents.archive.response",
        payload: {
          requestId: msg.requestId,
          parentAgentId: msg.parentAgentId,
          archived,
          skippedIds,
          error: null,
        },
      });
    } catch (error) {
      this.emit({
        type: "agent.provider_subagents.archive.response",
        payload: {
          requestId: msg.requestId,
          parentAgentId: msg.parentAgentId,
          archived: [],
          skippedIds: [],
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  private async handleAgentBackgroundWorkStopRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.background_work.stop.request" }>,
  ): Promise<void> {
    let error: string | null = null;
    try {
      const target = await this.resolveVisibleAgent(msg.agentId);
      if ("error" in target) throw new Error(target.error);
      await this.agentManager.stopAgentBackgroundWork({
        agentId: msg.agentId,
        itemId: msg.itemId,
        stopToken: msg.stopToken,
        canManageAutomation: this.authorization.allowsPermission("automation.manage"),
      });
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
    this.emit({
      type: "agent.background_work.stop.response",
      payload: {
        requestId: msg.requestId,
        agentId: msg.agentId,
        itemId: msg.itemId,
        error,
      },
    });
  }

  private async handleAgentBackgroundWorkListRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.background_work.list.request" }>,
  ): Promise<void> {
    try {
      this.emit({
        type: "agent.background_work.list.response",
        payload: {
          requestId: msg.requestId,
          agentId: msg.agentId,
          items: await this.readAgentBackgroundWork(msg.agentId),
          error: null,
        },
      });
    } catch (error) {
      this.emit({
        type: "agent.background_work.list.response",
        payload: {
          requestId: msg.requestId,
          agentId: msg.agentId,
          items: [],
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  private resolveAgentQueue(options: SessionOptions): AgentQueueBackend {
    if (options.agentQueue) return options.agentQueue;
    return createAgentQueueBackend({
      agentMessages: this.agentMessages,
      onError: (error, { agentId }) =>
        this.sessionLogger.error({ err: error, agentId }, "Failed to emit agent queue update"),
    });
  }

  private handleAgentQueueSyncRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.queue.sync.request" }>,
    source?: object,
  ): Promise<void> {
    return handleSyncRequest({
      resource: AgentQueueCollection,
      backend: this.agentQueue,
      delivery: this.delivery,
      emitForSource: (message, target) => this.emitForSource(message, target),
      request: msg,
      sourceSocket: source,
      authorize: async ({ agentId }) => {
        const target = await this.resolveVisibleAgent(agentId);
        if ("error" in target) throw new Error(target.error);
      },
    });
  }

  private handleArchivedWorkspaceHeadSyncRequest(
    msg: Extract<SessionInboundMessage, { type: "workspace.archive.sync.request" }>,
    source?: object,
  ): Promise<void> {
    const showsProjectless = source
      ? this.supportsForSource(CLIENT_CAPS.projectlessWorkspaces, source)
      : this.supports(CLIENT_CAPS.projectlessWorkspaces);
    // No per-row authorization, as `workspace.archive.list.request` has none.
    return handleSyncRequest({
      resource: ArchivedWorkspaceHead,
      // A client that cannot show a projectless workspace reads a head that never holds one.
      backend: showsProjectless
        ? this.archiveHeads.workspaces
        : this.archiveHeads.workspacesWithProject,
      delivery: this.delivery,
      emitForSource: (message, target) => this.emitForSource(message, target),
      request: msg,
      sourceSocket: source,
      authorize: () => {},
    });
  }

  private handleArchivedAgentHeadSyncRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.archive.sync.request" }>,
    source?: object,
  ): Promise<void> {
    return handleSyncRequest({
      resource: ArchivedAgentHead,
      backend: this.archiveHeads.agents,
      delivery: this.delivery,
      emitForSource: (message, target) => this.emitForSource(message, target),
      request: msg,
      sourceSocket: source,
      authorize: async ({ workspaceId }) => {
        if (!(await this.workspaceRegistry.get(workspaceId))) {
          throw new Error("Workspace not found");
        }
      },
    });
  }

  private async handleAgentQueueWithdrawRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.queue.withdraw.request" }>,
  ): Promise<void> {
    try {
      const target = await this.resolveVisibleAgent(msg.agentId);
      if ("error" in target) throw new Error(target.error);
      const result = await this.agentMessages.withdraw(msg.agentId, msg.messageId);
      if (result.status === "withdrawn") await this.agentQueue.flush({ agentId: msg.agentId });
      this.emit({
        type: "agent.queue.withdraw.response",
        payload:
          result.status === "withdrawn"
            ? {
                requestId: msg.requestId,
                agentId: msg.agentId,
                messageId: msg.messageId,
                withdrawn: true,
                item: toQueuedAgentMessagePayload(result.item),
                reason: null,
                error: null,
              }
            : {
                requestId: msg.requestId,
                agentId: msg.agentId,
                messageId: msg.messageId,
                withdrawn: false,
                item: null,
                reason: result.status,
                error: null,
              },
      });
    } catch (error) {
      this.emit({
        type: "agent.queue.withdraw.response",
        payload: {
          requestId: msg.requestId,
          agentId: msg.agentId,
          messageId: msg.messageId,
          withdrawn: false,
          item: null,
          reason: null,
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  private async handleAgentQueueImageRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.queue.image.request" }>,
  ): Promise<void> {
    const { requestId, agentId, messageId, imageIndex } = msg;
    const reply = { requestId, agentId, messageId, imageIndex };
    try {
      const target = await this.resolveVisibleAgent(agentId);
      if ("error" in target) throw new Error(target.error);
      const { items } = await this.agentMessages.list(agentId);
      const image = await readQueuedImage({
        paseoHome: this.paseoHome,
        items,
        messageId,
        imageIndex,
      });
      this.emit({ type: "agent.queue.image.response", payload: { ...reply, image, error: null } });
    } catch (error) {
      this.emit({
        type: "agent.queue.image.response",
        payload: { ...reply, image: null, error: errorToFriendlyMessage(error) },
      });
    }
  }

  private async handleAgentQueueMoveRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.queue.move.request" }>,
  ): Promise<void> {
    const reply = { requestId: msg.requestId, agentId: msg.agentId, messageId: msg.messageId };
    try {
      const target = await this.resolveVisibleAgent(msg.agentId);
      if ("error" in target) throw new Error(target.error);
      const outcome = await this.agentMessages.move(
        msg.agentId,
        msg.messageId,
        msg.beforeMessageId,
      );
      if (outcome === "moved") await this.agentQueue.flush({ agentId: msg.agentId });
      this.emit({
        type: "agent.queue.move.response",
        payload: {
          ...reply,
          moved: outcome === "moved",
          reason: outcome === "moved" ? null : outcome,
          error: null,
        },
      });
    } catch (error) {
      this.emit({
        type: "agent.queue.move.response",
        payload: {
          ...reply,
          moved: false,
          reason: null,
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  private async handleAgentQueuePromoteRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.queue.promote.request" }>,
  ): Promise<void> {
    try {
      const target = await this.resolveVisibleAgent(msg.agentId);
      if ("error" in target) throw new Error(target.error);
      const outcome = await this.agentMessages.promote(
        msg.agentId,
        msg.messageId,
        msg.activeTurnBehavior,
      );
      if (outcome.status === "promoted") {
        const dispatchedIds = [...(await outcome.dispatched)];
        await this.agentQueue.flush({ agentId: msg.agentId });
        this.emit({
          type: "agent.queue.promote.response",
          payload: {
            requestId: msg.requestId,
            agentId: msg.agentId,
            messageId: msg.messageId,
            promoted: true,
            dispatchedIds,
            reason: null,
            error: null,
          },
        });
        return;
      }
      this.emit({
        type: "agent.queue.promote.response",
        payload: {
          requestId: msg.requestId,
          agentId: msg.agentId,
          messageId: msg.messageId,
          promoted: false,
          reason: outcome.status,
          error: null,
        },
      });
    } catch (error) {
      this.emit({
        type: "agent.queue.promote.response",
        payload: {
          requestId: msg.requestId,
          agentId: msg.agentId,
          messageId: msg.messageId,
          promoted: false,
          reason: null,
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  private async readAgentBackgroundWork(agentId: string): Promise<AgentBackgroundWorkItem[]> {
    const target = await this.resolveVisibleAgent(agentId);
    if ("error" in target) throw new Error(target.error);
    if (!this.agentManager.getAgentBackgroundWorkSummary(agentId)) {
      throw new Error("Background work inventory is unavailable");
    }
    return this.projectBackgroundWorkItems(this.agentManager.listAgentBackgroundWork(agentId));
  }

  private async resolveVisibleAgent(
    agentId: string,
  ): Promise<{ agent: ManagedAgent | null; record: StoredAgentRecord | null } | { error: string }> {
    const record = await this.agentStorage.get(agentId);
    const agent = this.agentManager.getAgent(agentId);
    if ((!agent && !record) || agent?.internal || record?.internal) {
      return { error: `Unknown agent '${agentId}'` };
    }
    if (record?.archivedAt) {
      return { error: `Agent is archived: ${agentId}` };
    }
    return { agent, record };
  }

  private async handleProviderSubagentTimelineRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.provider_subagents.timeline.get.request" }>,
    source?: object,
  ): Promise<void> {
    const direction: AgentTimelineFetchDirection = msg.direction ?? (msg.cursor ? "after" : "tail");
    try {
      await this.loadProviderSubagentParent(msg.parentAgentId);
      const descriptor = await this.agentManager.getProviderSubagent(
        msg.parentAgentId,
        msg.subagentId,
      );
      if (!descriptor) {
        throw new Error("Provider subagent not found");
      }
      // COMPAT(projectedSubagentTimeline): added after v0.8.0, remove after 2027-03-14.
      const supportsProjection = source
        ? this.supportsForSource(CLIENT_CAPS.projectedSubagentTimeline, source)
        : this.supports(CLIENT_CAPS.projectedSubagentTimeline);
      const timeline = await this.agentManager.fetchProviderSubagentTimeline(
        msg.parentAgentId,
        msg.subagentId,
        {
          direction,
          cursor: msg.cursor,
          limit: msg.limit ?? (direction === "after" ? 0 : 200),
        },
      );
      const rows = timeline.rows.filter((row) => this.supportsTimelineItem(row.item, source));
      this.emitForSource(
        {
          type: "agent.provider_subagents.timeline.get.response",
          payload: {
            requestId: msg.requestId,
            parentAgentId: msg.parentAgentId,
            subagentId: msg.subagentId,
            provider: descriptor.provider,
            direction,
            epoch: timeline.epoch,
            projection: "projected",
            startCursor:
              timeline.startSeq === null ? null : { epoch: timeline.epoch, seq: timeline.startSeq },
            endCursor:
              timeline.endSeq === null ? null : { epoch: timeline.epoch, seq: timeline.endSeq },
            reset: timeline.reset,
            staleCursor: timeline.staleCursor,
            gap: timeline.gap,
            window: timeline.window,
            hasOlder: supportsProjection && timeline.hasOlder,
            hasNewer: supportsProjection && timeline.hasNewer,
            descriptor,
            rows: supportsProjection
              ? rows.map((row) => ({
                  item: row.item,
                  timestamp: row.timestamp,
                  seq: row.seqEnd,
                  seqStart: row.seqStart,
                  seqEnd: row.seqEnd,
                  sourceSeqRanges: row.sourceSeqRanges,
                }))
              : [
                  {
                    seq: timeline.window.maxSeq,
                    timestamp: new Date().toISOString(),
                    item: {
                      type: "assistant_message",
                      text: "Please upgrade the Amble app to view this subagent conversation.",
                    },
                  },
                ],
            error: null,
          },
        },
        source,
      );
    } catch (error) {
      this.emitForSource(
        {
          type: "agent.provider_subagents.timeline.get.response",
          payload: {
            requestId: msg.requestId,
            parentAgentId: msg.parentAgentId,
            subagentId: msg.subagentId,
            provider: null,
            direction,
            epoch: "",
            reset: false,
            staleCursor: false,
            gap: false,
            window: { minSeq: 0, maxSeq: 0, nextSeq: 0 },
            hasOlder: false,
            hasNewer: false,
            descriptor: null,
            rows: [],
            error: error instanceof Error ? error.message : String(error),
          },
        },
        source,
      );
    }
  }

  private async handleAgentForkContextRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.fork_context.request" }>,
  ): Promise<void> {
    try {
      const agentPayload = await this.loadAgentHistoryPayload(msg.agentId);
      const timeline = await this.agentManager.fetchTimeline(msg.agentId, {
        direction: "tail",
        limit: 0,
      });
      const forkContext = buildAgentForkContextAttachment({
        rows: timeline.rows,
        cursorBoundary: msg.boundaryCursor
          ? {
              timelineEpoch: this.wireEpoch(timeline.epoch, timeline.retirementCount),
              cursor: msg.boundaryCursor,
            }
          : null,
        boundaryMessageId: msg.boundaryMessageId,
        agentTitle: agentPayload.title,
        cwd: agentPayload.cwd,
      });

      this.emit({
        type: "agent.fork_context.response",
        payload: {
          requestId: msg.requestId,
          agentId: msg.agentId,
          attachment: forkContext.attachment,
          itemCount: forkContext.itemCount,
          boundaryCursor: forkContext.boundaryCursor,
          boundaryMessageId: forkContext.boundaryMessageId,
          error: null,
        },
      });
    } catch (error) {
      this.sessionLogger.error(
        { err: error, agentId: msg.agentId },
        "Failed to handle agent.fork_context.request",
      );
      this.emit({
        type: "agent.fork_context.response",
        payload: {
          requestId: msg.requestId,
          agentId: msg.agentId,
          attachment: null,
          itemCount: 0,
          boundaryCursor: msg.boundaryCursor ?? null,
          boundaryMessageId: msg.boundaryMessageId ?? null,
          error: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  private async prepareAgentMessage(agentId: string, text: string): Promise<void> {
    await ensureAgentLoaded(agentId, {
      agentManager: this.agentManager,
      agentStorage: this.agentStorage,
      initializationAdmission: this.remoteProviderInitializationAdmission(),
      logger: this.sessionLogger,
    });
    const stored = await this.agentStorage.get(agentId);
    if (stored && !stored.title && !stored.lastUserMessageAt) {
      const { provisionalTitle } = resolveCreateAgentTitles({ initialPrompt: text });
      if (provisionalTitle) await this.agentManager.setTitle(agentId, provisionalTitle);
    }
  }

  /** An agent sender that names no behavior gets the host's "Subagent replies" setting. */
  private agentSenderBehavior(
    requested: AgentActiveTurnBehavior | undefined,
    recipientId: string,
    /** Set only for a sender on this computer, whose parent can be read. */
    localSenderId: string | undefined,
  ): AgentMessageBehavior {
    // COMPAT(agentActiveTurnBehaviors): added in v0.17.2, remove after 2027-05-22 once client
    // floor >= v0.17.2. Older CLIs and connected hosts send steer for every default agent send,
    // meaning wait for the turn to end, so only their interrupt stays an interrupt.
    if (!this.supports(CLIENT_CAPS.agentActiveTurnBehaviors))
      return requested === "interrupt" ? "interrupt" : "queue";
    const setting = this.daemonConfigStore.get().agentReplyDelivery;
    const sender = localSenderId ? this.agentManager.getAgent(localSenderId) : null;
    return (
      honoredAgentReplyBehavior({
        requested,
        setting,
        replyToParent: getParentAgentIdFromLabels(sender?.labels) === recipientId,
      }) ??
      defaultAgentReplyBehavior(
        setting,
        Boolean(this.agentManager.getAgent(recipientId)?.pendingPermissions?.size),
      )
    );
  }

  /**
   * A queued message is dispatched later by the host, without this connection's run options. Refuse
   * what that would drop, and apply the remote provider gate while the sender is still known.
   */
  private async admitQueuedPersonMessage(
    agentId: string,
    taskMode: PromptTaskMode | undefined,
  ): Promise<void> {
    // A Manager turn is admitted against the sender's own connection, which is gone by then.
    if (taskMode === "manager") {
      throw new Error("Manager mode cannot be queued. Send it now, or choose Interrupt or Steer.");
    }
    if (!this.isRemote) return;
    const provider =
      this.agentManager.getAgent(agentId)?.provider ??
      (await this.agentStorage.get(agentId))?.provider;
    if (!provider) throw new Error(`Agent not found: ${agentId}`);
    this.assertRemoteProviderAllowed(provider);
  }

  private async handleAgentProviderSwitchRequest(
    msg: Extract<SessionInboundMessage, { type: "agent.provider.switch.request" }>,
    source?: object,
  ): Promise<void> {
    const routingEntryBlocked = !this.isRoutingEntryOwner();
    const resolved = await this.resolveAgentIdentifier(msg.agentId);
    if (!resolved.ok) {
      this.emitForSource(
        {
          type: "agent.provider.switch.response",
          payload: {
            requestId: msg.requestId,
            agentId: msg.agentId,
            accepted: false,
            error: resolved.error,
          },
        },
        source,
      );
      return;
    }

    const agentId = resolved.agentId;
    try {
      await this.assertDeviceMaySpeakInto(agentId);
      const { prompt, uploadedImages, clientUploadedImages, attachments } =
        await resolveAgentPrompt({
          paseoHome: this.paseoHome,
          text: msg.text,
          images: msg.images,
          attachments: msg.attachments,
          logger: this.sessionLogger,
        });
      const providerSwitch: QueuedProviderSwitch = {
        provider: msg.provider,
        model: msg.model,
        modeId: msg.modeId,
        thinkingOptionId: msg.thinkingOptionId,
        providerOptions: msg.providerOptions,
      };
      const request = {
        kind: "provider_switch",
        provider: msg.provider,
        model: msg.model ?? null,
        modeId: msg.modeId ?? null,
        thinkingOptionId: msg.thinkingOptionId ?? null,
        providerOptions: msg.providerOptions ?? null,
        prompt,
        ...(clientUploadedImages.length > 0 ? { uploadedImages: clientUploadedImages } : {}),
      };
      if (msg.activeTurnBehavior === "queue") {
        await this.queueProviderSwitch(
          agentId,
          msg,
          providerSwitch,
          request,
          routingEntryBlocked,
          attachments,
        );
        await this.agentQueue.flush({ agentId });
        const queuedAgent = await this.getAgentPayloadById(agentId);
        this.emitForSource(
          {
            type: "agent.provider.switch.response",
            payload: {
              requestId: msg.requestId,
              agentId,
              accepted: true,
              deliveryStatus: "queued",
              messageId: msg.messageId,
              ...(queuedAgent ? { agent: queuedAgent } : {}),
              error: null,
            },
          },
          source,
        );
        return;
      }
      let switchQueued = false;
      const send = async (beforeDispatch: () => Promise<void>): Promise<"queued" | void> => {
        // The switch takes its place in the agent's message order, so a message sent while the
        // target opens runs after it, on the target.
        const switched = await this.agentMessages.sendDirect(
          {
            recipientId: agentId,
            prompt,
            text: msg.text,
            attachments,
            uploadedImages,
            messageId: msg.messageId,
            sessionMode: providerSwitch.modeId ?? undefined,
            routingEntryBlocked,
            providerSwitch,
            fingerprint: fingerprintRequest(request),
          },
          (joined) =>
            startProviderSwitchTurn({
              routingEntryBlocked: joined.routingEntryBlocked,
              agentManager: this.agentManager,
              logger: this.sessionLogger,
              agentId,
              providerSwitch,
              prompt: joined.prompt,
              uploadedImages: joined.uploadedImages,
              messageId: msg.messageId,
              beforeDispatch,
            }),
        );
        if (switched.disposition === "queued") {
          switchQueued = true;
          void switched.receipt.dispatched.catch((error) => {
            if (error instanceof Error && error.name === "AbortError") return;
            this.handleAgentRunError(agentId, error, "Failed to dispatch queued provider switch");
          });
          await this.agentQueue.flush({ agentId });
          return "queued";
        }
        if (switched.disposition === "dispatched") {
          return;
        }
        const stored = await this.agentStorage.get(agentId);
        if (stored && !stored.title && !stored.lastUserMessageAt) {
          const { provisionalTitle } = resolveCreateAgentTitles({ initialPrompt: msg.text });
          if (provisionalTitle) await this.agentManager.setTitle(agentId, provisionalTitle);
        }
        if (switched.disposition === "turn_started") {
          try {
            await waitForAgentRunStartWithTimeout(
              this.agentManager,
              agentId,
              switched.started,
              this.delivery.requestSignal,
            );
          } catch (startError) {
            const liveAgent = this.agentManager.getAgent(agentId) ?? switched.agent;
            throw new AgentProviderSwitchStartError(liveAgent, startError);
          }
        }
      };

      await this.messageReceipts.send({ agentId, messageId: msg.messageId, request, send });

      const agentPayload = await this.getAgentPayloadById(agentId);
      this.emitForSource(
        {
          type: "agent.provider.switch.response",
          payload: {
            requestId: msg.requestId,
            agentId,
            accepted: true,
            ...(switchQueued
              ? {
                  deliveryStatus: "queued" as const,
                  messageId: msg.messageId,
                }
              : {}),
            ...(agentPayload ? { agent: agentPayload } : {}),
            error: null,
          },
        },
        source,
      );
    } catch (error) {
      if (this.delivery.requestSignal.aborted) return;
      if (error instanceof AgentProviderSwitchStartError) {
        this.handleAgentRunError(
          agentId,
          error.cause ?? error,
          "Failed to start turn after provider switch",
        );
        const agentPayload =
          (await this.getAgentPayloadById(agentId)) ?? toAgentPayload(error.agent);
        this.emitForSource(
          {
            type: "agent.provider.switch.response",
            payload: {
              requestId: msg.requestId,
              agentId,
              accepted: false,
              agent: agentPayload,
              error: errorToFriendlyMessage(error),
            },
          },
          source,
        );
        return;
      }
      this.emitForSource(
        {
          type: "agent.provider.switch.response",
          payload: {
            requestId: msg.requestId,
            agentId,
            accepted: false,
            error: errorToFriendlyMessage(error),
          },
        },
        source,
      );
    }
  }

  /** Save a switch in the agent's message queue, to run once the running turn ends. */
  private async queueProviderSwitch(
    agentId: string,
    msg: Extract<SessionInboundMessage, { type: "agent.provider.switch.request" }>,
    providerSwitch: QueuedProviderSwitch,
    request: Record<string, unknown>,
    routingEntryBlocked: boolean,
    attachments: AgentAttachment[],
  ): Promise<void> {
    await this.messageReceipts.accept({
      agentId,
      messageId: msg.messageId,
      request,
      admit: async () => {
        await this.prepareAgentMessage(agentId, msg.text);
        if (msg.messageId) await this.keepQueuedSender(agentId, msg.messageId, {});
        const receipt = await this.agentMessages.enqueue({
          routingEntryBlocked,
          recipientId: agentId,
          messageId: msg.messageId,
          fingerprint: fingerprintRequest(request),
          text: msg.text,
          attachments,
          providerSwitch,
          activeTurnBehavior: "queue",
          clearPendingPermissions: false,
        });
        void receipt.dispatched.catch((error) => {
          if (error instanceof Error && error.name === "AbortError") return;
          this.handleAgentRunError(agentId, error, "Failed to dispatch queued provider switch");
        });
      },
    });
  }

  /** Remembers who queued a message, for its row and for the turn that will carry it. */
  private async keepQueuedSender(
    agentId: string,
    messageId: string,
    msg: Partial<
      Pick<
        Extract<SessionInboundMessage, { type: "send_agent_message_request" }>,
        "queuedMessage" | "reasoningSummary"
      >
    >,
  ): Promise<void> {
    const { deviceName, editedBy } = msg.queuedMessage ?? {};
    const { reasoningSummary } = msg;
    const paired =
      this.isRemote && !isLocalOwnerPrincipalId(this.principalId) ? this.principalId : undefined;
    const kept = {
      ...(deviceName ? { deviceName } : {}),
      ...(editedBy ? { editedBy, editedAt: new Date().toISOString() } : {}),
      ...(reasoningSummary ? { reasoningSummary } : {}),
      ...(paired ? { principalId: paired } : {}),
    };
    if (Object.keys(kept).length > 0) await this.queuedDetails?.record(agentId, messageId, kept);
    this.queuedTurns?.remember(agentId, messageId, () =>
      this.queuedTurnOptions(agentId, reasoningSummary),
    );
  }

  /** What a direct send would give the turn, built when the queued turn starts. */
  private queuedTurnOptions(
    agentId: string,
    reasoningSummary: AgentRunOptions["reasoningSummary"],
  ): AgentRunOptions {
    const options: AgentRunOptions = {
      // The queued message's own block, when it has one, replaces this at delivery.
      ...this.remoteTurnRunOptions(agentId, !this.isRoutingEntryOwner()),
      ...this.localOwnerRequest(true),
      initializationAdmission: this.remoteProviderInitializationAdmission(),
      goalUserRequest: true,
      personMessage: this.allowsAppAction("publish"),
      ...this.ownerMessage(true),
      ...(reasoningSummary ? { reasoningSummary } : {}),
    };
    // The rest only a still-connected session can vouch for; the message is delivered either way.
    if (this.isCleanedUp) return options;
    return {
      ...options,
      imageValidationSignal: this.imageValidationSignal(),
      imageInputOwnershipSignal: this.imageValidationSignal(),
      resolveHarnessExperiment: () => this.resolveHarnessExperiment(agentId),
      goalAuthorityForAgent: (targetId) =>
        this.goalTurnAdmission(targetId, this.agentManager.getAgent(agentId)?.workspaceId),
    };
  }

  /** An Owner connection's authority stands in for another stored credential (ISS-058). */
  private async authorizeQueuedAgentMessage(sourceAgentId: string, agentId: string): Promise<void> {
    const actor = ownerConnectionActor({
      isRemote: this.isRemote,
      principalId: this.principalId,
      isCleanedUp: () => this.isCleanedUp,
      revalidate: this.revalidatePrincipal,
    });
    await this.agentManager.authorizeAgentMessage?.(sourceAgentId, agentId, actor);
  }

  /** A blocker for a new turn once this calendar month's reported API cost reaches the cap. */
  private isLimitedSender(): boolean {
    if (
      this.authorization.deviceToggles() !== null ||
      !this.authorization.allowsInbound({ type: "terminal_input" })
    )
      return true;
    // A paired device with wide permissions is still somebody else's unless it is the owner's.
    const device = this.pairedDeviceStamp();
    return !!device && this.agentManager.isOwnerHeld?.(device) === false;
  }

  /** A limited device can steer a chat with a message or an answer; the switch then skips it. */
  private noteLimitedSteering(agentId: string): boolean {
    const limited = this.isLimitedSender();
    if (limited) outsideSteeringFor(this.agentManager)?.mark(agentId);
    return limited;
  }

  /** Records whose words a message carries, for "Amble permissions". */
  private async noteMessageSteering(agentId: string, sourceAgentId?: string): Promise<void> {
    if (this.noteLimitedSteering(agentId) || isPluginConnection(this.clientId)) return;
    const steering = outsideSteeringFor(this.agentManager);
    if (sourceAgentId) {
      if (!(await isAmbleOwnAgent(sourceAgentId))) steering?.mark(agentId);
      return;
    }
    steering?.ownerSpoke(agentId, this.agentManager.getAgent(agentId)?.lifecycle === "running");
  }

  private async monthlySpendRefusal(): Promise<string | null> {
    const limitUsd = this.daemonConfigStore.get().monthlyApiLimitUsd;
    if (typeof limitUsd !== "number") return null;
    return monthlySpendRefusal({
      home: this.paseoHome,
      limitUsd,
      warn: (err, message) => this.sessionLogger.warn({ err }, message),
    });
  }

  private async handleSendAgentMessageRequest(
    msg: Extract<SessionInboundMessage, { type: "send_agent_message_request" }>,
  ): Promise<void> {
    const routingEntryBlocked = !this.isRoutingEntryOwner();
    const resolved = await this.resolveAgentIdentifier(msg.agentId);
    observeRequestPhase(this.delivery.requestTimings, "lookup");
    if (!resolved.ok) {
      this.emit({
        type: "send_agent_message_response",
        payload: {
          requestId: msg.requestId,
          agentId: msg.agentId,
          accepted: false,
          error: resolved.error,
        },
      });
      observeRequestPhase(this.delivery.requestTimings, "serialize");
      return;
    }

    try {
      const agentId = resolved.agentId;
      noteMessageSender(this.agentManager, agentId, {
        authorization: this.authorization,
        fromAgent: Boolean(msg.sourceAgentId),
      });
      await this.noteMessageSteering(agentId, msg.sourceAgentId);

      // Host-owned fail-closed gate: refuse a remote prompt to a locked host when the
      // opt-in is off, before building a prompt or touching a provider.
      this.admitLockedHostPrompt();
      await this.assertRemotePromptAllowed(agentId);
      this.noteBrowserRequester(agentId, msg.sourceAgentId);
      // A follow-up from another agent carries no mode actor on this host; refusing it here
      // tells the sender instead of dropping the queued message at dispatch.
      const modeRefusal = agentFollowupModeRefusal(msg);
      if (modeRefusal) {
        this.emit({
          type: "send_agent_message_response",
          payload: { requestId: msg.requestId, agentId, accepted: false, error: modeRefusal },
        });
        observeRequestPhase(this.delivery.requestTimings, "serialize");
        return;
      }
      const spendRefusal = (await ambleGatesOff(agentId)) ? null : await this.monthlySpendRefusal();
      if (spendRefusal) {
        this.emit({
          type: "send_agent_message_response",
          payload: { requestId: msg.requestId, agentId, accepted: false, error: spendRefusal },
        });
        observeRequestPhase(this.delivery.requestTimings, "serialize");
        return;
      }
      const { prompt, uploadedImages, clientUploadedImages, attachments } =
        await resolveAgentPrompt({
          paseoHome: this.paseoHome,
          text: msg.text,
          images: msg.images,
          attachments: msg.attachments,
          logger: this.sessionLogger,
        });
      const imageValidationSignal = this.imageValidationSignal(this.delivery.requestSignal);
      const imageInputOwnershipSignal = this.imageValidationSignal();
      observeRequestPhase(this.delivery.requestTimings, "lookup");
      this.sessionLogger.trace(
        {
          agentId,
          messageId: msg.messageId,
          activeTurnBehavior: msg.activeTurnBehavior,
          textPrefix: msg.text.slice(0, 80),
        },
        "agent.session.send_agent_message",
      );
      observeRequestPhase(this.delivery.requestTimings, "prepare");
      const saved = await savedDefaultForTyped({
        message: msg,
        busy:
          Boolean(this.agentManager.agentAssists?.hasBusyPreferences) &&
          this.agentManager.hasInFlightRun(agentId) &&
          !this.agentManager.hasPendingPermissions(agentId),
        savedDefault: () =>
          this.agentManager.agentAssists!.busyDefault(
            undefined,
            this.remoteTurnRunOptions(agentId, routingEntryBlocked),
          ),
      });
      const followup = resolveCrossHostFollowup(
        saved ? { ...msg, activeTurnBehavior: saved } : msg,
      );
      const requested = saved ?? msg.activeTurnBehavior;
      const request = {
        prompt,
        ...(clientUploadedImages.length > 0 ? { uploadedImages: clientUploadedImages } : {}),
        sourceAgentId: msg.sourceAgentId,
        sourceAgentServerId: msg.sourceAgentServerId,
        sessionMode: msg.sessionMode,
        activeTurnBehavior: msg.activeTurnBehavior ?? (msg.sourceAgentId ? "steer" : "interrupt"),
        ...(msg.safeFollowup ? { safeFollowup: true } : {}),
      };
      const fingerprint = msg.messageId ? fingerprintRequest(request) : undefined;
      let sideAnswer: string | undefined;
      let messageReceipt: AgentMessageReceipt | undefined;
      const enqueue = async () => {
        const queuedId = msg.messageId ?? uuidv4();
        if (!msg.sourceAgentId) {
          await this.admitQueuedPersonMessage(agentId, followup.taskMode);
          await prepareKeepingMessage({
            saves: this.preLoadSaves,
            isLoaded: () => Boolean(this.agentManager.getAgent(agentId)),
            agentId,
            messageId: queuedId,
            msg,
            attachments,
            fingerprint,
            taskMode: followup.taskMode,
            principalId:
              this.isRemote && !isLocalOwnerPrincipalId(this.principalId)
                ? this.principalId
                : undefined,
            prepare: () => this.prepareAgentMessage(agentId, msg.text),
          });
          await this.keepQueuedSender(agentId, queuedId, msg);
        } else if (!msg.sourceAgentServerId) {
          // The queue delivers without a sender check, so a local sender is admitted here. A
          // sender on another computer is admitted by the peer connection that carried it.
          await this.authorizeQueuedAgentMessage(msg.sourceAgentId, agentId);
        }
        const receipt = await this.agentMessages.enqueue({
          routingEntryBlocked,
          recipientId: agentId,
          messageId: queuedId,
          fingerprint,
          text: msg.text,
          attachments,
          ...(msg.sourceAgentId
            ? {
                source: {
                  kind: "agent-message" as const,
                  agentId: msg.sourceAgentId,
                  serverId: msg.sourceAgentServerId,
                  title: !msg.sourceAgentServerId
                    ? await resolveLocalSenderTitle(
                        msg.sourceAgentId,
                        this.agentManager,
                        this.agentStorage,
                      )
                    : undefined,
                },
              }
            : {}),
          activeTurnBehavior: msg.sourceAgentId
            ? this.agentSenderBehavior(
                requested,
                agentId,
                msg.sourceAgentServerId ? undefined : msg.sourceAgentId,
              )
            : "queue",
          sessionMode: msg.sessionMode,
          ...(msg.sessionMode && !msg.sourceAgentId ? { modeActor: OWNER_CONNECTION_ACTOR } : {}),
          clearPendingPermissions: false,
          ...(msg.sourceAgentId ? {} : { insertBeforeId: msg.queuedMessage?.insertBeforeId }),
        });
        messageReceipt = receipt;
        void receipt.dispatched.catch((error) => {
          if (error instanceof Error && error.name === "AbortError") return;
          this.handleAgentRunError(agentId, error, "Failed to dispatch queued agent message");
        });
      };
      const send = async (beforeDispatch: () => Promise<void>): Promise<"queued" | void> => {
        // A side question, suggested-replies, prompt-suggestion or draft-guess request must not load or retitle the target conversation.
        if (
          !msg.sourceAgentId &&
          parseSideQuestion(msg.text) === undefined &&
          !isSuggestedRepliesRequest(msg.text) &&
          !isPromptSuggestionsRequest(msg.text) &&
          parseDraftGuessesRequest(msg.text) === undefined
        ) {
          await prepareKeepingMessage({
            saves: this.preLoadSaves,
            isLoaded: () => Boolean(this.agentManager.getAgent(agentId)),
            agentId,
            messageId: msg.messageId ?? uuidv4(),
            msg,
            attachments,
            fingerprint,
            taskMode: followup.taskMode,
            principalId:
              this.isRemote && !isLocalOwnerPrincipalId(this.principalId)
                ? this.principalId
                : undefined,
            prepare: () => this.prepareAgentMessage(agentId, msg.text),
          });
        }
        let result: Awaited<ReturnType<typeof sendPromptToAgent>>;
        try {
          const remoteRunOptions = this.remoteTurnRunOptions(agentId, routingEntryBlocked);
          const managerTurn = await prepareSessionManagerTurn(this.managerHostContext(this), {
            agentId,
            messageId: msg.messageId,
            fallbackMessageId: msg.requestId,
            taskMode: followup.taskMode,
            guards: [remoteRunOptions.assertCanRun],
          });
          result = await sendPromptToAgent({
            agentMessages: this.agentMessages,
            agentManager: this.agentManager,
            agentStorage: this.agentStorage,
            beforeDispatch,
            text: msg.text,
            attachments,
            fingerprint,
            ...(uploadedImages.length > 0 ? { uploadedImages } : {}),
            agentId,
            prompt,
            messageId: managerTurn.messageId,
            activeTurnBehavior: followup.activeTurnBehavior,
            sessionMode: msg.sessionMode,
            ...(msg.sessionMode && !msg.sourceAgentId ? { modeActor: OWNER_CONNECTION_ACTOR } : {}),
            taskMode: followup.taskMode,
            clearPendingPermissions: followup.clearPendingPermissions,
            runOptions: {
              ...followup.runOptions,
              ...remoteRunOptions,
              assertCanRun: managerTurn.assertCanRun,
              initializationAdmission: this.remoteProviderInitializationAdmission(),
              ...(msg.reasoningSummary !== undefined
                ? { reasoningSummary: msg.reasoningSummary }
                : {}),
              imageValidationSignal,
              imageInputOwnershipSignal,
              resolveHarnessExperiment: !msg.sourceAgentId
                ? () => this.resolveHarnessExperiment(agentId)
                : undefined,
              goalAuthorityForAgent: (targetId) =>
                this.goalTurnAdmission(targetId, this.agentManager.getAgent(agentId)?.workspaceId),
              goalUserRequest: !msg.sourceAgentId,
              personRequest: !msg.sourceAgentId && this.allowsAppAction("publish"),
              ...this.localOwnerRequest(!msg.sourceAgentId && followup.taskMode !== "manager"),
              ...this.ownerMessage(!msg.sourceAgentId),
            },
            logger: this.sessionLogger,
          });
        } finally {
          observeRequestPhase(this.delivery.requestTimings, "provider");
        }
        if (result.disposition === "out_of_band" && "answer" in result && result.answer) {
          sideAnswer = result.answer;
        }
        if (result.disposition === "queued") {
          messageReceipt = result.receipt;
          void result.receipt.dispatched.catch((error) => {
            if (error instanceof Error && error.name === "AbortError") return;
            this.handleAgentRunError(agentId, error, "Failed to dispatch queued agent message");
          });
          await this.agentQueue.flush({ agentId });
          return "queued";
        }
        if (result.disposition === "dispatched") {
          messageReceipt = result.receipt;
          return;
        }
        if (result.disposition === "turn_started") {
          try {
            await waitForAgentRunStartWithTimeout(
              this.agentManager,
              agentId,
              result.started ?? Promise.resolve(),
              this.delivery.requestSignal,
            );
          } finally {
            observeRequestPhase(this.delivery.requestTimings, "run_start");
          }
        }
      };
      // COMPAT(agentLimit): a person's message that would start a turn past the agent limit waits
      // in the queue, with the same admission as one they queued themselves.
      const waitsForSlot =
        !msg.sourceAgentId &&
        requested !== "queue" &&
        parseSideQuestion(msg.text) === undefined &&
        !isSuggestedRepliesRequest(msg.text) &&
        !isPromptSuggestionsRequest(msg.text) &&
        parseDraftGuessesRequest(msg.text) === undefined &&
        this.agentMessages.mustWaitForSlot(agentId, msg.text);
      if (msg.sourceAgentId || requested === "queue" || waitsForSlot) {
        // The queue owns the message until it is delivered, so a retry is answered at once.
        if (msg.messageId)
          await this.messageReceipts.accept({
            agentId,
            messageId: msg.messageId,
            request,
            admit: enqueue,
          });
        else await enqueue();
        await this.agentQueue.flush({ agentId });
      } else if (msg.messageId) {
        await this.messageReceipts.send({ agentId, messageId: msg.messageId, request, send });
      } else {
        await send(async () => {});
      }

      this.emit({
        type: "send_agent_message_response",
        payload: {
          requestId: msg.requestId,
          agentId,
          accepted: true,
          ...(sideAnswer !== undefined ? { sideAnswer } : {}),
          ...(messageReceipt ? projectAgentMessageReceipt(messageReceipt) : {}),
          error: null,
        },
      });
      observeRequestPhase(this.delivery.requestTimings, "serialize");
    } catch (error) {
      if (this.delivery.requestSignal.aborted) return;
      this.handleAgentRunError(resolved.agentId, error, "Failed to send agent message");
      this.emit({
        type: "send_agent_message_response",
        payload: {
          requestId: msg.requestId,
          agentId: resolved.agentId,
          accepted: false,
          error: errorToFriendlyMessage(error),
        },
      });
      observeRequestPhase(this.delivery.requestTimings, "serialize");
    }
  }

  private async handleWaitForFinish(
    agentIdOrIdentifier: string,
    requestId: string,
    timeoutMs?: number,
  ): Promise<void> {
    const sourceSignal = this.delivery.requestSignal;
    sourceSignal.throwIfAborted();
    const resolved = await this.resolveAgentIdentifier(agentIdOrIdentifier);
    if (!resolved.ok) {
      this.emit({
        type: "wait_for_finish_response",
        payload: {
          requestId,
          status: "error",
          final: null,
          error: resolved.error,
          lastMessage: null,
        },
      });
      return;
    }

    const agentId = resolved.agentId;
    const abortController = new AbortController();
    const hasTimeout = typeof timeoutMs === "number" && timeoutMs > 0;
    const timeoutHandle = hasTimeout
      ? setTimeout(() => {
          abortController.abort("timeout");
        }, timeoutMs)
      : null;

    try {
      const waitSignal = AbortSignal.any([abortController.signal, sourceSignal]);
      await this.agentMessages.waitForDispatch(agentId, waitSignal);
      await this.agentManager.waitForProviderSwitchUnlessAborted(agentId, waitSignal);

      const live = this.agentManager.getAgent(agentId);
      if (!live) {
        const settled = await this.readSettledAgent(agentId);
        if (!settled) {
          this.emit({
            type: "wait_for_finish_response",
            payload: {
              requestId,
              status: "error",
              final: null,
              error: `Agent not found: ${agentId}`,
              lastMessage: null,
            },
          });
          return;
        }
        const { record, lastMessage } = settled;
        const final = this.buildStoredAgentPayload(record);
        let status: "permission" | "error" | "idle";
        if (record.attentionReason === "permission") {
          status = "permission";
        } else if (record.lastStatus === "error") {
          status = "error";
        } else {
          status = "idle";
        }
        const error = resolveWaitForFinishError({ status, final });
        this.emit({
          type: "wait_for_finish_response",
          payload: { requestId, status, final, error, lastMessage },
        });
        return;
      }

      let result = await this.agentManager.waitForAgentEvent(agentId, {
        signal: AbortSignal.any([abortController.signal, sourceSignal]),
        waitForActive: true,
      });
      let final = await this.getAgentPayloadById(agentId);
      if (!final) {
        throw new Error(`Agent ${agentId} disappeared while waiting`);
      }

      let status: "permission" | "error" | "idle";
      if (result.permission) {
        status = "permission";
      } else if (result.status === "error") {
        status = "error";
      } else {
        status = "idle";
      }
      const error = resolveWaitForFinishError({ status, final });

      this.emit({
        type: "wait_for_finish_response",
        payload: { requestId, status, final, error, lastMessage: result.lastMessage },
      });
    } catch (error) {
      if (sourceSignal.aborted) return;
      const isAbort =
        error instanceof Error &&
        (error.name === "AbortError" || error.message.toLowerCase().includes("aborted"));
      if (!isAbort) {
        const message = errorToFriendlyMessage(error);
        this.sessionLogger.error({ err: error, agentId }, "wait_for_finish_request failed");
        const final = await this.getAgentPayloadById(agentId);
        this.emit({
          type: "wait_for_finish_response",
          payload: {
            requestId,
            status: "error",
            final,
            error: message,
            lastMessage: null,
          },
        });
        return;
      }

      const final = await this.getAgentPayloadById(agentId);
      if (!final) {
        throw new Error(`Agent ${agentId} disappeared while waiting`, { cause: error });
      }
      this.emit({
        type: "wait_for_finish_response",
        payload: { requestId, status: "timeout", final, error: null, lastMessage: null },
      });
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }
  }

  /**
   * Emit a message to the client
   */
  // COMPAT(explicitEventSubscriptions): added in v0.8.0, remove legacy broadcasts after 2027-03-08.
  private wantsEvent(event: SessionEventSubscription, source?: object): boolean {
    // COMPAT(workspaceSetupObservation): added in v0.12.0, remove global setup delivery after 2027-04-19 once client floor >= v0.12.0.
    if (
      event === "workspace_setup_progress" &&
      source &&
      this.supportsForSource(CLIENT_CAPS.workspaceSetupObservation, source)
    )
      return false;
    for (const subscription of this.eventSubscriptions.values()) {
      if (
        (!source || subscription.owner.source === source) &&
        subscription.events.has(event) &&
        !(
          event === "workspace_setup_progress" &&
          this.supportsForSource(CLIENT_CAPS.workspaceSetupObservation, subscription.owner.source)
        )
      )
        return true;
    }
    if (!source && this.clientSources.size > 0) {
      return [...this.clientSources.keys()].some((candidate) => this.wantsEvent(event, candidate));
    }
    if (source && this.delivery.isModern(source)) return false;
    if (!source && !this.delivery.hasLegacySources()) return false;
    // COMPAT(ownedSubscriptions): added in v0.8.0, remove implicit event delivery after 2027-03-09.
    const capabilities = source
      ? (this.clientSources.get(source)?.capabilities ?? this.clientCapabilities)
      : this.clientCapabilities;
    return legacyWantsEvent(event, capabilities);
  }

  private emitEventToOwner(
    subscription: { owner: OwnedSubscription; notifications: boolean },
    message: SessionOutboundMessage,
    notified: Set<object>,
  ): void {
    if (
      message.type !== "agent_attention_required" &&
      message.type !== "terminal_attention_required" &&
      message.type !== "plugin.notification"
    ) {
      subscription.owner.emit(message);
      return;
    }
    const shouldNotify =
      message.payload.shouldNotify &&
      subscription.notifications &&
      !notified.has(subscription.owner.source);
    if (message.type === "agent_attention_required") {
      subscription.owner.emit({ ...message, payload: { ...message.payload, shouldNotify } });
    } else if (message.type === "terminal_attention_required") {
      subscription.owner.emit({ ...message, payload: { ...message.payload, shouldNotify } });
    } else {
      subscription.owner.emit({ ...message, payload: { ...message.payload, shouldNotify } });
    }
    if (shouldNotify) notified.add(subscription.owner.source);
  }

  private hasAnyLegacyProjectlessSource(): boolean {
    if (this.clientSources.size === 0) {
      return !this.supports(CLIENT_CAPS.projectlessWorkspaces);
    }
    for (const source of this.clientSources.keys()) {
      if (!this.supportsForSource(CLIENT_CAPS.projectlessWorkspaces, source)) {
        return true;
      }
    }
    return false;
  }

  private resolveAgentWorkspaceProjectlessState(agentId: string): boolean | "unknown" {
    const agent = this.agentManager.getAgent(agentId);
    const workspaceId = agent?.workspaceId;
    if (!workspaceId) return "unknown";
    const peeked = this.workspaceRegistry.peekSync?.(workspaceId);
    return peeked === undefined ? "unknown" : peeked !== null && peeked.projectId === null;
  }

  private async resolveAgentWorkspaceProjectless(agentId: string): Promise<boolean> {
    const workspaceId =
      this.agentManager.getAgent(agentId)?.workspaceId ??
      (await this.agentStorage.get(agentId).catch(() => null))?.workspaceId;
    if (!workspaceId) return false;
    const workspace =
      this.workspaceRegistry.peekSync?.(workspaceId) ??
      (await this.workspaceRegistry.get(workspaceId).catch(() => null));
    return workspace !== null && workspace.projectId === null;
  }

  private async emitSubscribedEventAfterLookup(
    agentId: string,
    message: SessionOutboundMessage,
    onlySource?: object,
  ): Promise<void> {
    const projectless = await this.resolveAgentWorkspaceProjectless(agentId);
    if (!this.isCleanedUp) {
      this.emitSubscribedEvent(message, onlySource, projectless);
    }
  }

  private shouldDeliverSubscribedEventToSource(
    event: SessionEventSubscription,
    source: object,
    isProjectlessAgent: boolean,
  ): boolean {
    if (isProjectlessAgent && !this.supportsForSource(CLIENT_CAPS.projectlessWorkspaces, source)) {
      return false;
    }
    return (
      event !== "workspace_setup_progress" ||
      !this.supportsForSource(CLIENT_CAPS.workspaceSetupObservation, source)
    );
  }

  private deliverSubscribedEventToLegacySources(
    event: SessionEventSubscription,
    message: SessionOutboundMessage,
    deliveredCount: number,
    delivered: ReadonlySet<object>,
    isProjectlessAgent: boolean,
    onlySource?: object,
  ): void {
    // COMPAT(ownedSubscriptions): added in v0.8.0, remove implicit event delivery after 2027-03-09.
    if (this.onMessageToSource && this.clientSources.size > 0) {
      for (const source of this.clientSources.keys()) {
        if (
          (onlySource && source !== onlySource) ||
          delivered.has(source) ||
          this.delivery.isModern(source) ||
          !this.shouldDeliverSubscribedEventToSource(event, source, isProjectlessAgent) ||
          !this.wantsEvent(event, source)
        )
          continue;
        const projected = this.hubExecutionEventForSource(message, source);
        if (projected) this.onMessageToSource(source, projected);
      }
      return;
    }
    if (
      deliveredCount === 0 &&
      !(isProjectlessAgent && !this.supports(CLIENT_CAPS.projectlessWorkspaces)) &&
      this.wantsEvent(event)
    ) {
      const projected = this.hubExecutionEventForSource(message);
      if (projected) this.onMessage(projected);
    }
  }

  private emitSubscribedEvent(
    message: SessionOutboundMessage,
    onlySource?: object,
    resolvedAgentProjectless?: boolean,
  ): boolean {
    const event = sessionEventCategory(message);
    if (!event) return false;
    if (!this.authorization.allowsOutbound(message)) return true;

    let isProjectlessAgent = resolvedAgentProjectless ?? false;
    const agentId = resolvedAgentProjectless === undefined ? subscribedAgentId(message) : null;
    if (agentId) {
      const state = this.resolveAgentWorkspaceProjectlessState(agentId);
      if (state === "unknown" && this.hasAnyLegacyProjectlessSource()) {
        void this.emitSubscribedEventAfterLookup(agentId, message, onlySource);
        return true;
      }
      isProjectlessAgent = state === true;
    }

    const delivered = new Set<object>();
    const notified = new Set<object>();
    for (const subscription of this.eventSubscriptions.values()) {
      if (
        !subscription.events.has(event) ||
        (onlySource && subscription.owner.source !== onlySource) ||
        !this.shouldDeliverSubscribedEventToSource(
          event,
          subscription.owner.source,
          isProjectlessAgent,
        )
      )
        continue;
      const projected = this.hubExecutionEventForSource(message, subscription.owner.source);
      if (!projected) continue;
      this.emitEventToOwner(subscription, projected, notified);
      delivered.add(subscription.owner.source);
    }
    this.deliverSubscribedEventToLegacySources(
      event,
      message,
      delivered.size,
      delivered,
      isProjectlessAgent,
      onlySource,
    );
    return true;
  }

  // COMPAT(timelineProviderSwitches): a hub peer without the capability parses the timeline union
  // strictly and rejects a provider_switch item. Session streams and timeline pages drop it in
  // supportsTimelineItem and handleFetchAgentTimelineRequest; a hub execution stream is delivered
  // as a subscription event, so it is dropped here for the same peers.
  private hubExecutionEventForSource(
    message: SessionOutboundMessage,
    source?: object,
  ): SessionOutboundMessage | null {
    if (message.type !== "hub.execution.agent.stream") return message;
    const event = message.payload.event;
    if (event.type !== "timeline" || event.item.type !== "provider_switch") return message;
    const supports = source
      ? this.supportsForSource(CLIENT_CAPS.timelineProviderSwitches, source)
      : this.supports(CLIENT_CAPS.timelineProviderSwitches);
    return supports ? message : null;
  }

  // COMPAT(configProjection): hosts from the previous release parse `features` in the host
  // config strictly, so every config reply and push is projected to what the recipient
  // advertised. Retain while that release is supported (until at least 2027-06-01).
  private messageForClient(
    message: SessionOutboundMessage,
    source?: object,
  ): SessionOutboundMessage {
    const projected = this.projectMessageForClient(message, source);
    const adapted = this.adaptMessageForClient(projected, source);
    // The permission to deliver belongs to the message as given. Rewriting names copies it.
    if (adapted !== message) this.delivery.carryProof(message, adapted);
    return adapted;
  }

  private projectMessageForClient(
    message: SessionOutboundMessage,
    source?: object,
  ): SessionOutboundMessage {
    // COMPAT(botsWireNames): a peer that does not advertise the Bots names is sent the 0.2.3 names.
    const hasBotsNames = source
      ? this.supportsForSource(CLIENT_CAPS.botsWireNames, source)
      : this.supports(CLIENT_CAPS.botsWireNames);
    if (!hasBotsNames) message = botsWireToLegacy(message);
    // COMPAT(ambleWireNames): the Amble spelling only for a client that reads it.
    const hasAmbleNames = source
      ? this.supportsForSource(CLIENT_CAPS.ambleWireNames, source)
      : this.supports(CLIENT_CAPS.ambleWireNames);
    if (hasAmbleNames) message = toAmbleWire(message);
    // COMPAT(ambleLabels): released apps and plugins read the earlier label keys.
    message = withBothLabelNamesDeep(message);
    // A git tools result is confirmed at the actual final send, after any time it spent queued
    // or retained: a result produced under an authority/registry epoch that has since changed is
    // replaced by the refresh-required error instead of being delivered.
    if (message.type === "fetch_workspaces_response" && message.payload.archivedEntries)
      return this.confirmArchiveDelivery(message);
    if (message.type === "git.tools.read.response" || message.type === "git.tools.execute.response")
      return this.gitToolsSession.confirmDelivery(message) as SessionOutboundMessage;
    // Previous clients strictly enumerate permissions: `app.share` is a newer capability, so it
    // is withheld from a client that does not declare the app-action policy.
    if (message.type === "status" && message.payload.status === "server_info") {
      const permissions = message.payload.permissions as readonly string[] | undefined;
      const supportsActions = source
        ? this.supportsForSource(CLIENT_CAPS.appActionPolicy, source)
        : this.supports(CLIENT_CAPS.appActionPolicy);
      if (supportsActions || !permissions?.includes("app.share")) return message;
      const copy = {
        ...message,
        payload: {
          ...message.payload,
          permissions: permissions.filter((permission) => permission !== "app.share"),
        },
      } as SessionOutboundMessage;
      this.delivery.carryProof(message, copy);
      return copy;
    }
    let config: MutableDaemonConfig;
    if (
      message.type === "get_daemon_config_response" ||
      message.type === "set_daemon_config_response"
    ) {
      config = message.payload.config;
    } else if (message.type === "status" && message.payload.status === "daemon_config_changed") {
      config = message.payload.config as MutableDaemonConfig;
    } else {
      return message;
    }
    const has = (capability: ClientCapability): boolean =>
      source ? this.supportsForSource(capability, source) : this.supports(capability);
    // COMPAT(sharedAgentProfilesCas): added in v0.1.11, remove after 2027-06-01. Owners receive the
    // profile revision that reviewed imports compare against; everyone else never sees it.
    const projected = this.sharedConfiguration.publicConfig(
      publicSpeechConfig(
        publicHostWakeConfig(
          // Credentials are removed for each recipient; see the provider-keys README.
          publicDaemonConfig(config, this.authorization.allowsPermission("daemon.manage")),
          has(CLIENT_CAPS.hostWakePolicy),
          has(CLIENT_CAPS.appActionPolicy),
          has(CLIENT_CAPS.desktopControlPolicy),
          has(CLIENT_CAPS.fileTransfer),
        ),
        has(CLIENT_CAPS.speechSettingsConfig),
      ),
      this.authorization.allowsPermission("daemon.manage"),
    );
    const copy = {
      ...message,
      payload: {
        ...message.payload,
        config: publicReplyDelivery(projected, has(CLIENT_CAPS.agentReplyAlwaysSteer)),
      },
    } as SessionOutboundMessage;
    this.delivery.carryProof(message, copy);
    return copy;
  }

  private emit(msg: SessionOutboundMessage): void {
    if (msg.type === "sidebar.sync.exchange.response" && !this.allowsSidebarSync()) return;
    if (this.harnessExperimentSession.isResponse(msg) && !this.harnessExperimentSession.allowed())
      return;
    const action = appActionCapability(msg.type);
    if (action !== null && !this.allowsAppAction(action)) return;
    if (!this.authorization.allowsOutbound(msg)) return;
    // COMPAT(permissionsManage): older clients reject the whole message over an unknown name.
    if (
      (msg.type === "paired.devices.response" ||
        msg.type.startsWith("daemon.clients.") ||
        msg.type.startsWith("hub.management.")) &&
      (!this.supports(CLIENT_CAPS.permissionsManage) || !this.supports(CLIENT_CAPS.desktopControl))
    ) {
      if (!this.supports(CLIENT_CAPS.permissionsManage)) msg = withoutPermissionsManage(msg);
      // COMPAT(desktopControl): older clients reject the whole message over an unknown name.
      if (!this.supports(CLIENT_CAPS.desktopControl)) msg = withoutDesktopControl(msg);
    }
    if (msg.type === "workspace_setup_progress") {
      const { workspaceId, subscriptionId: _subscriptionId, ...snapshot } = msg.payload;
      this.workspaceSetupObservation.publish(workspaceId, snapshot);
      return;
    }
    if (this.delivery.reply(msg)) return;
    if (this.emitSubscribedEvent(msg)) return;
    // JSON.stringify(msg) is only computed when trace is enabled — it runs for
    // every outbound message otherwise, and trace is disabled by default.
    // Optional-chained because test logger stubs don't implement isLevelEnabled.
    if (this.sessionLogger.isLevelEnabled?.("trace")) {
      this.sessionLogger.trace(
        {
          messageType: msg.type,
          payloadBytes: JSON.stringify(msg).length,
        },
        "agent.session.outbound",
      );
    }
    if (msg.type === "workspace_setup_status_response") {
      if (this.clientSources.size > 0 && this.onMessageToSource) {
        for (const [source] of this.clientSources) {
          this.onMessageToSource(source, msg);
        }
        return;
      }
    }
    this.onMessage(msg);
  }

  /** Adapts one outbound message to what the receiving client's capabilities can read. */
  private adaptMessageForClient(
    message: SessionOutboundMessage,
    source?: object,
  ): SessionOutboundMessage {
    const supportsWaiting = source
      ? this.supportsForSource(CLIENT_CAPS.workspaceWaitingStatus, source)
      : this.supports(CLIENT_CAPS.workspaceWaitingStatus);
    const supportsProjectless = source
      ? this.supportsForSource(CLIENT_CAPS.projectlessWorkspaces, source)
      : this.supports(CLIENT_CAPS.projectlessWorkspaces);
    return workspaceProjectlessForClient(
      workspaceStatusForClient(
        this.workspaceSetupMessageForClient(message, source),
        supportsWaiting,
      ),
      supportsProjectless,
    );
  }

  // COMPAT(workspaceSetupBlocked): added in v0.8.0, remove after 2027-03-07 once client floor >= v0.8.0.
  private workspaceSetupMessageForClient(
    message: SessionOutboundMessage,
    source?: object,
  ): SessionOutboundMessage {
    if (
      message.type !== "workspace_setup_progress" &&
      message.type !== "workspace_setup_status_response"
    )
      return message;
    const supportsBlocked = source
      ? this.supportsForSource(CLIENT_CAPS.workspaceSetupBlocked, source)
      : this.supports(CLIENT_CAPS.workspaceSetupBlocked);
    const snapshot =
      message.type === "workspace_setup_progress" ? message.payload : message.payload.snapshot;
    if (supportsBlocked || snapshot?.status !== "blocked") return message;
    const legacySnapshot = {
      ...snapshot,
      status: "failed" as const,
      error:
        "Workspace setup is blocked pending approval of code from a fork pull request. Update Amble to review and run setup.",
    };
    return message.type === "workspace_setup_progress"
      ? { ...message, payload: { ...message.payload, ...legacySnapshot } }
      : { ...message, payload: { ...message.payload, snapshot: legacySnapshot } };
  }

  private emitBinary(frame: Uint8Array): void {
    if (!this.onBinaryMessage) {
      return;
    }
    try {
      this.onBinaryMessage(frame);
    } catch (error) {
      this.sessionLogger.error({ err: error }, "Failed to emit binary frame");
    }
  }

  private async emitBinaryReply(frame: Uint8Array, source?: object): Promise<void> {
    if (source && this.onBinaryMessageToSource) {
      this.delivery.authorizeBinaryReply(frame, source);
      await this.onBinaryMessageToSource(source, frame);
      return;
    }
    this.emitBinary(frame);
  }

  private observeSourceSend(send: () => void | Promise<void>): Promise<void> {
    let pending: Promise<void>;
    try {
      pending = Promise.resolve(send());
    } catch (error) {
      pending = Promise.reject(error);
    }
    // Legacy producers fire and forget; owned streams await the same failure.
    void pending.catch((error) =>
      this.sessionLogger.warn({ err: error }, "Failed to emit source frame"),
    );
    return pending;
  }

  private emitForSource(msg: SessionOutboundMessage, source?: object): void {
    if (source && this.onMessageToSource) {
      msg = this.delivery.authorizeReply(msg, source);
      this.onMessageToSource(source, msg);
      return;
    }
    this.emit(msg);
  }

  /**
   * Clean up session resources
   */
  public async cleanup(): Promise<void> {
    // Begin Git retirement immediately, but its drain must not gate other owners. Observe its
    // rejection before any unrelated cleanup can yield or fail, and report it only after
    // every other owner has finished retiring.
    const gitToolsDisposal = this.gitToolsSession.dispose().then(
      () => null,
      (reason: unknown) => ({ reason }),
    );
    const sessionDisposal = this.cleanupSessionOwners().then(
      () => null,
      (reason: unknown) => ({ reason }),
    );
    const failures = (await Promise.all([gitToolsDisposal, sessionDisposal])).filter(
      (failure): failure is { reason: unknown } => failure !== null,
    );
    if (failures.length > 1)
      throw new AggregateError(
        failures.map((failure) => failure.reason),
        "Session cleanup failed",
      );
    if (failures[0]) throw failures[0].reason;
  }

  private async cleanupSessionOwners(): Promise<void> {
    this.sessionLogger.trace({}, "agent.session.lifecycle.cleanup");
    this.isCleanedUp = true;
    if (
      this.worktreeRetentionTrigger &&
      getWorktreeRetentionTrigger() === this.worktreeRetentionTrigger
    ) {
      setWorktreeRetentionTrigger(null);
    }
    this.botSession.dispose();
    this.credentialPoolPort.dispose();
    this.imageValidation.abort();
    this.disposeRewindScope();
    this.reconcileAppIdleActors();
    this.storeSubmissionSession.dispose();
    this.wholeDesktop.revoke();
    this.messageReactionsSession.dispose();
    this.chatShellSession.dispose();
    this.unsubscribeMcpRegistryChange();
    this.mcpAppsSession?.dispose();
    void this.engineeringWorkbenchInstance?.dispose();
    const workspaceManagementDisposal = this.retireWorkspaceManagement();
    this.retireEventResponsibilities();
    this.sharedQueueSession.dispose();
    this.screenAskSession?.close();
    this.workspaceFilesSession.dispose();
    this.voiceSessions.dispose();
    this.streamSession.dispose();
    this.unsubscribeSetupObservation();
    this.localModelSession.revoke();
    for (const controller of this.ownerAccountTransferSessions.values()) controller.dispose();
    this.ownerAccountTransferSessions.clear();
    await this.delivery.close();
    await this.workspaceEnvironmentsSession.dispose();
    await workspaceManagementDisposal;

    if (this.unsubscribeAgentEvents) {
      this.unsubscribeAgentEvents();
      this.unsubscribeAgentEvents = null;
    }
    if (this.ownsAgentQueue) {
      this.agentQueue.close();
    }
    if (this.ownsArchiveHeads) {
      this.archiveHeads.close();
    }
    this.unsubscribeProjectMutations?.();
    this.unsubscribeProjectMutations = null;
    this.unsubscribePluginChanges?.();
    this.unsubscribePluginChanges = null;
    this.unsubscribeUsageReports?.();
    this.unsubscribeUsageReports = null;
    this.unsubscribeWorkspaceMutations?.();
    this.unsubscribeWorkspaceMutations = null;
    this.unsubscribeBeforeWorkspacePublish?.();
    this.unsubscribeBeforeWorkspacePublish = null;
    this.agentUpdates.dispose();
    await this.serviceConnections.dispose();
    await this.hubExecutionController?.cleanup();
    if (this.unsubscribeTerminalWorkspaceContributionEvents) {
      this.unsubscribeTerminalWorkspaceContributionEvents();
      this.unsubscribeTerminalWorkspaceContributionEvents = null;
    }
    this.providerInstallation?.revoke(this.providerInstallOwner);
    this.agentAssistance.dispose();
    const mediaSessionId = this.mediaSessionId;
    this.mediaSessionId = null;
    void this.mediaRelay?.close(mediaSessionId)?.catch(() => undefined);
    this.configurationPreflightSession?.dispose();
    this.connectedBuildLifetime.abort();
    this.connectedBuildSession?.revoke();
    void this.connectedBuildSession?.dispose().catch(() => {});
    this.nativeDevelopmentSession?.revoke();
    void this.nativeDevelopmentSession?.dispose().catch(() => {});
    this.projectReviewSession?.dispose();
    for (const unsubscribe of this.placementSubscriptions ?? []) unsubscribe();
    this.placementSubscriptions = null;
    if (this.unsubscribeProjectConfigChanges) {
      this.unsubscribeProjectConfigChanges();
      this.unsubscribeProjectConfigChanges = null;
    }
    this.providerCatalogSession.dispose();

    this.terminalController.dispose();

    this.checkoutSession.cleanup();

    this.workspaceObservation.dispose();
  }
}

interface CloneRepositoryInput {
  name: string;
  displayName: string;
  cloneUrl: string;
}

function normalizeCloneRepository(input: {
  repo: string;
  cloneProtocol?: "https" | "ssh";
}): CloneRepositoryInput {
  const trimmed = input.repo.trim();
  if (!trimmed) {
    throw new Error("Repository is required");
  }

  const remote = parseGitRemoteLocation(trimmed);
  if (remote) {
    const segments = remote.path.split("/").filter(Boolean);
    const name = segments.at(-1);
    // The remote can be any forge, so judge the last path segment as a checkout directory name:
    // GitLab and Gitea mint names GitHub's character class would reject.
    if (!name || !isValidCheckoutDirectoryName(name)) {
      throw new Error("Repository name contains invalid characters");
    }
    return { name, displayName: remote.path, cloneUrl: trimmed };
  }

  const [owner, rawName, ...extra] = trimmed.split("/");
  if (!owner || !rawName || extra.length > 0) {
    throw new Error("Repository must use owner/repo format or a git remote URL");
  }
  const name = rawName.endsWith(".git") ? rawName.slice(0, -4) : rawName;
  if (!isValidGitHubRepoSegment(owner) || !isValidGitHubRepoSegment(name)) {
    throw new Error("Repository contains invalid characters");
  }
  if (!input.cloneProtocol) {
    throw new Error("Clone protocol is required for owner/repo repository names");
  }
  const cloneUrl =
    input.cloneProtocol === "ssh"
      ? `git@github.com:${owner}/${name}.git`
      : `https://github.com/${owner}/${name}.git`;
  return {
    name,
    displayName: `${owner}/${name}`,
    cloneUrl,
  };
}

function isValidGitHubRepoSegment(value: string): boolean {
  return /^[A-Za-z0-9._-]+$/u.test(value);
}

function statusEventCategory(
  status: Extract<SessionOutboundMessage, { type: "status" }>["payload"]["status"],
): SessionEventSubscription | null {
  switch (status) {
    case "server_info":
      return "status.server_info";
    case "daemon_config_changed":
      return "status.daemon_config_changed";
    case "plugin_catalog_changed":
      return "status.plugin_catalog_changed";
    case "plugin_settings_changed":
      return "status.plugin_settings_changed";
    case "usage_report_changed":
      return "status.usage_report_changed";
    default:
      return null;
  }
}

function subscribedAgentId(message: SessionOutboundMessage): string | null {
  switch (message.type) {
    case "agent_attention_required":
    case "agent_permission_request":
    case "agent_permission_resolved":
    case "agent.background_work.update":
      return message.payload.agentId;
    case "agent.provider_subagents.update":
      return message.payload.kind === "upsert"
        ? message.payload.subagent.parentAgentId
        : message.payload.parentAgentId;
    default:
      return null;
  }
}

function sessionEventCategory(message: SessionOutboundMessage): SessionEventSubscription | null {
  switch (message.type) {
    case "tool.diagnostics.invalidated":
      return "tool.diagnostics.invalidated";
    case "mcp.apps.invalidated":
      return "mcp.apps.invalidated";
    case "project.update":
    case "providers_snapshot_update":
    case "agent_attention_required":
    case "agent_permission_request":
    case "agent_permission_resolved":
    case "checkout_status_update":
    case "script_status_update":
    case "workspace_setup_progress":
    case "agent.provider_subagents.update":
    case "agent.background_work.update":
    case "terminal_attention_required":
    case "plugin.notification":
    case "provider.auth.changed":
    case "activity_log":
    case "hub.execution.agent.update":
    case "hub.execution.agent.stream":
      return message.type;
    case "status":
      return statusEventCategory(message.payload.status);
    default:
      return null;
  }
}

// COMPAT(ownedSubscriptions): added in v0.8.0, remove implicit event delivery after 2027-03-09.
function legacyWantsEvent(
  event: SessionEventSubscription,
  capabilities: ReadonlySet<ClientCapability>,
): boolean {
  if (event === "project.update" && !capabilities.has(CLIENT_CAPS.projectUpdates)) return false;
  switch (event) {
    case "project.update":
    case "providers_snapshot_update":
    case "agent_attention_required":
    case "agent_permission_request":
    case "agent_permission_resolved":
      return !capabilities.has(CLIENT_CAPS.explicitEventSubscriptions);
    case "agent.provider_subagents.update":
      return capabilities.has(CLIENT_CAPS.providerSubagents);
    // Old apps parse outbound messages strictly and do not know this type.
    case "agent.background_work.update":
    case "plugin.notification":
    case "provider.auth.changed":
    // Older apps poll usage instead; this event only reaches sources that ask for it.
    case "status.usage_report_changed":
      return false;
    default:
      return true;
  }
}

function createHostSession(options: SessionOptions, session: Session): ConnectedHostSession | null {
  if (!options.connectedHosts) return null;
  return new ConnectedHostSession(
    options.connectedHosts,
    session.delivery,
    { sourceId: options.sourceId ?? "owner", manageSources: false },
    () => session.getPermissions(),
    (message) => session.publish(message),
    () => !session.isRouted(),
    session.getSessionId(),
    (source) => options.getTransportBufferedAmount?.(source) ?? 0,
  );
}

function createTunnelSession(options: SessionOptions, session: Session): TunnelSession | null {
  if (!options.tunnelManager) return null;
  return new TunnelSession(
    options.tunnelManager,
    session.delivery,
    (message) => session.publish(message),
    // Public exposure stays with this computer's own owner (ADR-0033).
    () => !options.isRemote,
  );
}

function createMcpServerSession(
  options: SessionOptions,
  session: Session,
): McpServerSession | null {
  if (!options.mcpServer) return null;
  return new McpServerSession(
    options.mcpServer,
    session.delivery,
    (message) => session.publish(message),
    () => session.getPermissions(),
  );
}

function hostSource(options: SessionOptions): string {
  return options.sourceId ?? "owner";
}

function assertNoExternalRequiredPluginMutation(
  currentPlugins:
    | Record<string, { source: string; path: string; enabled?: boolean; required?: boolean }>
    | undefined,
  patchedPlugins:
    | Record<string, { source: string; path: string; enabled?: boolean; required?: boolean }>
    | undefined,
): void {
  if (patchedPlugins === undefined) return;
  const previous = currentPlugins ?? {};
  const ids = new Set([...Object.keys(previous), ...Object.keys(patchedPlugins)]);
  for (const pluginId of ids) {
    const before = previous[pluginId];
    const after = patchedPlugins[pluginId];
    const wasRequired = before?.required === true;
    const isRequired = after?.required === true;
    if (wasRequired !== isRequired) {
      throw new Error(
        `Cannot change required flag for plugin "${pluginId}" via daemon config patch; use plugin.set_required instead`,
      );
    }
    if (
      wasRequired &&
      (!after ||
        before?.enabled !== after.enabled ||
        before?.path !== after.path ||
        before?.source !== after.source)
    ) {
      throw new Error(
        `Cannot modify required plugin "${pluginId}" via daemon config patch; use the plugin management commands instead`,
      );
    }
  }
}

function dedupeSlashCommands<T extends { name: string }>(commands: readonly T[]): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const command of commands) {
    if (seen.has(command.name)) continue;
    seen.add(command.name);
    unique.push(command);
  }
  return unique;
}

/** A reviewed Amble registry release artifact as the host's verified add-on download request. */
function releaseDownloadFor(
  source: string,
  artifact: PluginListingDetail["artifact"],
): AddonDownloadRequest | null {
  const id = source.split("/")[1];
  if (
    !id ||
    artifact.kind !== "release" ||
    !artifact.repository ||
    !artifact.version ||
    !artifact.tag ||
    !artifact.asset ||
    !artifact.checksums ||
    !artifact.sha256
  )
    return null;
  const base = `${artifact.repository}/releases/download/${artifact.tag}/`;
  return {
    id,
    version: artifact.version,
    url: `${base}${artifact.asset}`,
    checksumsUrl: `${base}${artifact.checksums}`,
    sha256: artifact.sha256,
    repository: artifact.repository,
  };
}
