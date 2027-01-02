// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mountTurnAftercare } from "../features/conversations/turn-aftercare/mount.js";
import {
  createApprovalStore,
  createLanguageServices,
} from "../features/app-development/language-services/index.js";
import { closeTranscriptIndex } from "../features/conversations/transcript-search/index.js";
import { watchGrantRegistryFor } from "../features/mobile-viewer/watch-calls/index.js";
import { createSecureKeyEntry } from "../features/safety/secure-key-entry/index.js";
import { startScratchCleanup } from "../features/agent-session/scratch-cleanup/index.js";
import {
  monthlySpendRefusal,
  startReplyCosts,
} from "../features/work-tracking/reply-costs/index.js";
import { startCodeSafetyWarnings } from "../features/safety/code-safety-warnings/index.js";
import { HostMemory, HostMemoryReview } from "../features/agent-tools/host-memory/index.js";
import { AgentTerminalTracker } from "../features/agent-tools/agent-terminal-cleanup.js";
import { startWindowsConsoleHostSweep } from "./managed-processes/windows-console-host-sweep.js";
import { createRealpathAwarePathMatcher } from "../utils/path.js";
import { createAgUiHost } from "../integrations/ag-ui/index.js";
import { FinishedSubagentCleanup } from "../features/agent-session/subagent-cleanup/index.js";
import {
  ContextHandoffAuthority,
  ContextHandoffService,
} from "../features/conversations/context-handoff/index.js";
import { eventTriggerCapability } from "../features/events-and-schedules/event-triggers/index.js";
import { createCrossHostAgentComposition } from "../features/cross-host/cross-host-agent-bridge/index.js";
import { startPluginsInBackground } from "../features/plugin-inventory/curated-plugins/index.js";
import { startTrustedPluginUpdates } from "../features/plugin-inventory/curated-plugins/trusted-updates.js";
import { OWNER_LAN_EMIT, OWNER_V1_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { mountHostAccount } from "../features/host-presence/host-account/index.js";
import { McpServerRegistrySchema } from "@getpaseo/protocol/mcp-registry";
import { resolveModelRetirement } from "@getpaseo/protocol/model-retirement";
import { applyMcpRegistryWrite } from "../features/mcp/mcp-servers/index.js";
import {
  createCodeIntelligenceAccessResolver,
  createCodeIntelligenceService,
} from "../features/agent-tools/code-intelligence/index.js";
import {
  ScheduleWebhookService,
  createScheduleWebhookIngress,
  createScheduleWebhookOwnerRoutes,
  createScheduleWebhookStore,
} from "../features/events-and-schedules/schedule-webhooks/index.js";
import {
  createChannelAgentService,
  lifecycleRestartRequester,
  createChannelAgentExecutionAdapter,
} from "../features/chat-agents/channel-agent/index.js";
import {
  chatDrainGraceMs,
  chatDrainTimeoutMs,
  drainChatAgents,
} from "../features/conversations/chat-drain/index.js";
import {
  createSkillAuthoringHost,
  type SkillAuthoringService,
} from "../features/agent-learning/skill-authoring/index.js";
import { createSenderScheduleGuard } from "../features/chat-agents/sender-schedules/index.js";
import {
  createStandingIntentHost,
  createStandingIntentStore,
  createStandingIntentsOwnerService,
} from "../features/chat-agents/standing-intents/index.js";
import { createChannelAgentWebhookRoutes } from "../features/chat-agents/channel-agent-http/index.js";
import {
  createA2ARoutes,
  createA2AService,
  DEFAULT_A2A_PROVIDER,
} from "../features/chat-agents/a2a-channel/index.js";
import {
  createExternalConnectorRoutes,
  createExternalConnectorWellKnownRoutes,
  isPublicConnectorRequest,
} from "../features/agent-session/bots/external-connector/http.js";
import {
  createConnectorListenerApp,
  createConnectorLocalAccess,
} from "../features/agent-session/bots/external-connector/local-listener.js";
import { createConnectorTunnel } from "../features/agent-session/bots/external-connector/tunnel.js";
import {
  ExternalConnectorService,
  type ExternalConnectorService as ExternalConnectorServiceType,
} from "../features/agent-session/bots/external-connector/service.js";
import { ChannelPromptBroker } from "../features/chat-agents/channel-prompts/index.js";
import { createChatPlatformTransportFactory } from "../integrations/chat-platforms/index.js";
import {
  initializeWorkspaceManagementHost,
  nameBotsHomeProjectsAtStartup,
} from "../features/workspaces/workspace-management/index.js";
import {
  createAgentHistoryCache,
  createAgentHistoryCacheRuntime,
} from "../features/agent-tools/agent-history-cache/index.js";
import {
  McpOauthService,
  McpOauthStore,
  openUrlOnHost,
  withOauthHeaders,
} from "../features/mcp/mcp-oauth/index.js";
import {
  ConnectorAccountStore,
  ConnectorsService,
  isConnectorDisabledForAgent,
} from "../features/connections/connectors/index.js";
import type { PreviewOffer } from "@getpaseo/protocol/client-preview";
import { startAlwaysOnBackfill } from "../features/agent-session/bots/agent-tools/index.js";
import { chordsMemoryScopeKey } from "../features/agent-session/bots/memory-binding/index.js";
import { headlessBrowserFromEnvironment } from "./browser-tools/headless-host.js";
import { assertBotsResponsibilityToolDispatch } from "../features/agent-session/bots/responsibilities/index.js";
import { createBotRunTargetService } from "../features/agent-session/bots/run-target/index.js";
import { extendBotsSessionServices } from "../features/agent-session/bots/session/index.js";
import { createHarnessExperimentService } from "../features/providers/harness-experiments/index.js";
import { createIntegrationContextService } from "../features/connections/integration-context/index.js";
import { createServiceConnectionToolPort } from "../features/connections/service-connections/index.js";
import {
  createPlanRecord,
  planGatedIntegrationContext,
} from "../features/connections/plan/index.js";
import { countRunningAgents } from "../features/events-and-schedules/keep-awake-agents/index.js";
import { createFileObserver } from "./file-observer/index.js";
import { createSemanticSearchService } from "../features/retrieval/semantic-search/index.js";
import { createLocalPublishManager } from "../features/store-publishing/local-publish/index.js";
import { MediaRelayService } from "../features/remote-desktop/remote-media/index.js";
import { createCallsGatewayClient } from "@getpaseo/relay/calls-client";
import { readAmbleEnv } from "../utils/amble-env.js";
import {
  mountPreviewTestSession,
  PREVIEW_TEST_SESSION_PATH,
} from "../features/mobile-viewer/preview-test-session/index.js";
import { PairingSnapshot } from "../features/pairing/client-identity/index.js";
import {
  ReviewerPairing,
  verifyPinnedReviewerPolicy,
} from "../features/pairing/reviewer-pairing/index.js";
import {
  RemoteOwnerAdmission,
  OwnerLanSettings,
  DirectPairingRequests,
  advertiseAmble,
  createDirectPairingRoutes,
  createRemoteOwnerOfferRoute,
  createRemoteOwnerRoutes,
  createOwnerOverlayHost,
  createOwnerOverlayStore,
  openOwnerOverlayDoor,
  startOwnerLanListener,
  allowsPairedBrowser,
  createOwnerLanRearm,
  startDesktopOwnerIpcListener,
  stopDesktopOwnerIpcListener,
  type OwnerLanRearm,
} from "../features/remote-routes/remote-access/index.js";
import {
  createBootstrapLockedHost,
  createLockedHostRoutes,
} from "../features/host-presence/locked-host/index.js";
import {
  PrivateStreamRelayHost,
  StreamControlPlane,
  StreamEngineRegistry,
  StreamGrants,
  createPendingForgetStore,
  createStreamRelayAdmission,
  syncAppOnlyStreamGrants,
  syncPairedDeviceViewGrants,
} from "../features/remote-desktop/stream-relay/index.js";
import {
  createAgentCallerResolver,
  createAgentRemoteDesktopService,
} from "../features/remote-desktop/agent-remote-desktop/index.js";
import {
  WholeDesktopService,
  createDesktopConfigStore,
} from "../features/remote-desktop/whole-desktop/index.js";
import { resolveHostDistribution } from "../features/host-presence/host-distribution/index.js";
import { isPaidTier, limitsForTier } from "../features/account-billing/entitlements/tier-limits.js";
import {
  WebAccessService,
  createWebAccessRoutes,
} from "../features/browser-access/web-access/index.js";
import {
  connectComputerUsePrompts,
  createComputerUseComposition,
  createComputerUseRoutes,
  refuseOwnerWritesWhileAmbleControlled,
  createBotComputerAccess,
  listBotComputerChoices,
  TalkService,
  type AppAccessEvent,
} from "../features/safety/computer-use/index.js";
import {
  AccountAccessStore,
  createAccountHostBinding,
  createAccountHostBindingRoutes,
  createHostDirectoryResponder,
  hostDirectoryOffer,
} from "../features/pairing/account-access/index.js";
import { composeTeamMemberAccess } from "../features/pairing/team-member-access/index.js";
import { createConfiguredAccountOwnerAdmission } from "./account-owner-admission.js";
import {
  createAccountHostProofVerifier,
  createTeamProofVerifier,
  createTeamSwitch,
  createAccountSessionVerifier,
  createRemoteAccessTimeClient,
  probeRemoteAccessTimeDeployment,
} from "../integrations/supabase/index.js";
import { createDeferredRemoteAccessTime } from "../features/remote-routes/remote-access-time/index.js";
import { createVoiceInputRuntime } from "../features/voice/managed-voice/index.js";
import {
  createHostAccountAuthorization,
  createHostAccountAuthorizationRoutes,
} from "../features/host-presence/host-account/index.js";
import { OpenAISTT } from "./speech/providers/openai/stt.js";
import { createTaskQueueRuntime } from "./agent/multitask-team/index.js";
import { stageQueuedAgentCommand } from "./agent/create-agent/index.js";
import { resolveDaemonHostDisplayName } from "../utils/host-display-name.js";
import { integrationConnectionGeneration } from "../features/connections/integration-context/index.js";
import {
  assertManagerResourceCurrent,
  createLocalManagerHost,
  createManagerAdaptation,
  createManagerOutcomeCheck,
  createManagerProjects,
  createManagerResourceAdmission,
  createManagerResourceDiscovery,
  managerSupport,
} from "../features/manager-suite/manager-host/index.js";
import {
  createManagerPeerAssembly,
  deferManagerPeers,
} from "../features/manager-suite/manager-peer-host/index.js";
import { createLocalVoiceInput } from "./speech/index.js";
import { decrypt, deriveSharedKey, importPublicKey } from "@getpaseo/relay/e2ee";
import { createHostWake } from "../features/host-presence/host-wake/index.js";
import {
  requirePreviewLocalOwner,
  PreviewRtcSessions,
  RenderedPreviewEngineBridge,
  startDirectPreviewListener,
  type PrivatePreviewHost,
} from "../features/mobile-viewer/client-preview/index.js";
import { createPreviewComposition } from "./preview-composition.js";
import {
  connectAgentPreviewLifecycle,
  createAgentPreviewService,
} from "../features/app-development/agent-preview-tools/index.js";
import { SHARED_CONTENT_LIST_METHOD } from "../features/mobile-viewer/client-preview/index.js";
import { createPairedDeviceManagement } from "../features/pairing/paired-device-management/index.js";
import { isLocalOwnerPrincipalId } from "./authorization/local-owner.js";
import {
  connectHostAgentMessageAuthority,
  createAgentOwnerCheck,
} from "../features/pairing/owner-connection-authority/host.js";
import { connectHostRunEvidenceAdmission } from "../features/verification/run-evidence-admission/host.js";
import { createHostScheduleReceiptWriter } from "../features/events-and-schedules/schedule-receipts/host.js";
import { managerTaskQueue } from "../features/manager-suite/manager-host/availability.js";
import { createHostManagerLifecycle } from "../features/manager-suite/manager-background-lifecycle/host.js";
import { createManagerLifecycleOwnerRoutes } from "../features/manager-suite/manager-background-lifecycle/index.js";
import { createPreviewNotificationDispatcher } from "../features/mobile-viewer/preview-notifications/index.js";
import { LOCAL_PREVIEW_UPGRADE_PATHS } from "./preview-composition.js";
import { createHostFolderAccess } from "../features/host-presence/host-distribution/index.js";
import {
  configureGitRepositoryDiscoveryBoundary,
  resolveRepositoryDiscoveryBoundary,
} from "../utils/run-git-command.js";
import { OWNER_PERMISSIONS } from "./authorization/index.js";
import {
  cloudRuntimeConfiguration,
  CloudRuntimeAdmission,
  createCloudRuntimeAssembly,
  guardCloudTerminalCreation,
  startCloudGitProxy,
  type CloudRuntimeAssembly,
} from "../features/cloud/cloud-runtime/index.js";
import { createCloudRuntimeHost } from "../features/cloud/cloud-runtime/index.js";
import { createCloudCheckpointComposition } from "../features/cloud/cloud-workspace-checkpoints/index.js";
import {
  SiteLogins,
  createSiteLoginStore,
  createSitePromptBridge,
  handleSitePromptResponse,
} from "../features/browser-access/site-logins/index.js";
import {
  CheckoutVault,
  createCheckoutPromptBridge,
  createCheckoutVaultStore,
  createClaimLedger,
  handleCheckoutPromptResponse,
} from "../features/browser-access/checkout-vault/index.js";
import {
  PasswordManagers,
  PasswordManagerService,
  createNodeExec,
} from "../features/browser-access/password-managers/index.js";
import { HostRequestTrust } from "../features/safety/request-trust/index.js";
import { ProactivitySettingsStore } from "../features/agent-session/bots/proactivity/index.js";
import { ProactiveNudges } from "../features/work-tracking/proactive-nudges/index.js";
import { createKeyBroker } from "../features/connections/api-keys/index.js";
import {
  createShareStore,
  createWorkspaceShareDoor,
  createWorkspaceShareService,
} from "../features/conversations/workspace-share/index.js";
import {
  createWorkspaceShareHost,
  ownerPrincipals,
} from "../features/conversations/workspace-share/host/index.js";
import { createDeferredBotChatCheck } from "../features/agent-session/bots/chat-membership/index.js";
import { createUnloadAgentAuthorizer } from "../features/conversations/chat-unloading/index.js";
import {
  hasLiveSessionsForProvider,
  HostProviderInstallation,
} from "../features/providers/provider-install/index.js";
import { OwnerAccountTransferHost } from "../features/remote-routes/owner-account-transfer/index.js";
import {
  createAmbleRouting,
  describeRoutingConnection,
  routingEntryVisibleToCaller,
} from "../features/routing/amble-routing/index.js";
import { createAutoRestart } from "../features/routing/auto-restart/index.js";
import { UsageResetResolver } from "../features/providers/usage-resets/index.js";
import {
  AgentRestartRecovery,
  createRestartRecovery,
  createRestartRecoveryAuthorization,
  createRestartRecoveryContinuation,
  isRestartRecoveryPending,
  resolveRestartRecoveryPrompt,
  describeCutOffStep,
  EffectFenceStore,
  reconcileUncertain,
  setEffectFences,
  withCutOffStep,
  withFenceNote,
  RESTART_RECOVERY_PROMPT,
} from "./agent/restart-recovery/index.js";
import { DEFAULT_RESUME_PROMPT } from "@getpaseo/protocol/restart-recovery";
import { ensureUnarchivedAgentLoaded } from "./agent/agent-loading.js";
import { unarchiveWorkspaceAgents } from "./workspace-archive-service.js";
import { sendPromptToAgent, unarchiveAgentState } from "./agent/agent-prompt.js";
import { createChangeRequestWatches } from "./agent/change-request-watches/index.js";
import { createIdleRuntimeCleanup } from "./agent/idle-runtime-cleanup/index.js";
import {
  agentSubscriptionsSchema,
  buildCheckReceipts,
  createAgentSubscriptions,
  createSqliteAgentSubscriptionStore,
  createSubscriptionObservation,
  currentTurnStart,
  markSharedWorkspace,
} from "./agent/agent-subscriptions/index.js";
import {
  agentMessageQueueSchema,
  createSqliteAgentMessageQueueStore,
  type AgentMessageDelivery,
  type AgentMessageQueueStore,
} from "./agent/agent-messages/index.js";
import type { AgentQueueBackend } from "./session/agent-queue-source.js";
import {
  connectWorkspaceGitToRuntimeStore,
  createWorkspaceRuntimeStore,
} from "./workspace-runtime-store/index.js";
import type { PluginRegistries } from "@getpaseo/protocol/plugin-registry";
import { describeHookWorkspace } from "./plugins/lifecycle/index.js";
import express from "express";
import { createServer as createHTTPServer, type IncomingMessage, type ServerResponse } from "http";
import { constants } from "fs";
import { mkdir, open, rm, stat } from "fs/promises";
import { openDownloadFile, downloadFileRevision } from "./file-explorer/service.js";
import { HttpResourceBudget } from "./http-resource-budget.js";
import { createFileDownloadHandler } from "../features/file-previews/file-download-redemption/index.js";
import { createHostImageInputStaging } from "../features/file-previews/image-input/index.js";
import {
  createAgentMcpAuthMiddleware,
  resolveMcpCaller,
} from "../features/agent-tools/agent-mcp-auth/index.js";
import { requireNativeAgentMcpRequest } from "./agent-mcp-browser-guard.js";
import { randomUUID } from "node:crypto";
import {
  getCachedHostMachineKind,
  primeHostMachineKind,
  type HostMachineKind,
} from "./host-machine-kind.js";
import { getHostName } from "./host-name.js";
import { applyWindowsNoDefaultCurrentDirectoryInExePath } from "./paseo-env.js";
import path from "node:path";
import { authorizeManagedGoal } from "../features/agent-session/agent-goals/index.js";
import { createBusyBehaviorFileStore } from "../features/queueing/side-questions/index.js";
import {
  completeSourceInference,
  createConfiguredSourceWorker,
} from "../features/models/remote-models/index.js";
import { toStoredAgentRecord } from "./agent/agent-projections.js";
import { SentAttachmentArchive } from "./agent/sent-attachment-archive.js";
import { readUploadedImageFile } from "./file-upload/index.js";
import type { Logger } from "pino";
import { migrateLegacyBotsData } from "../features/agent-session/bots/legacy-data-migration.js";
import { createBotsComposition } from "../features/agent-session/bots/composition/index.js";
import { moveBotFoldersAtStartup } from "../features/agent-session/bots/folder-move/index.js";
import { createHostMessageReactions } from "../features/agent-session/message-reactions/index.js";
import {
  chatArtifactsSchema,
  createHostChatArtifacts,
} from "../features/agent-session/chat-artifacts/index.js";
import { composeChannelBotTarget } from "../features/chat-agents/bot-target/index.js";
import { z } from "zod";

import {
  createDaemonListeners,
  parseListenString,
  formatListenTarget,
  splitListen,
  type ListenTarget,
  type TailscaleNetwork,
} from "./listeners.js";
export { parseListenString, formatListenTarget, type ListenTarget } from "./listeners.js";
import {
  createLoopbackAgentEndpoint,
  createTerminalActivityJsonParser,
  isLoopbackRemoteAddress,
  type LoopbackAgentEndpoint,
} from "./loopback-agent-endpoint.js";

function resolveBoundListenTarget(
  listenTarget: ListenTarget,
  httpServer: ReturnType<typeof createHTTPServer>,
): ListenTarget {
  if (listenTarget.type !== "tcp") {
    return listenTarget;
  }

  const address = httpServer.address();
  if (!address || typeof address === "string") {
    throw new Error("HTTP server did not expose a TCP address after listening");
  }

  return {
    type: "tcp",
    host: listenTarget.host,
    port: address.port,
  };
}

export async function fanOutReconciledWorkspaceUpdates(input: {
  sessions: Iterable<{
    syncWorkspaceGitObserversForExternalWorkspaceIds(workspaceIds: Iterable<string>): Promise<void>;
    emitWorkspaceUpdatesForExternalWorkspaceIds(workspaceIds: Iterable<string>): Promise<void>;
  }>;
  workspaceIds: readonly string[];
  logger: Pick<Logger, "warn">;
}): Promise<void> {
  await Promise.all(
    Array.from(input.sessions, async (session) => {
      try {
        await session.syncWorkspaceGitObserversForExternalWorkspaceIds(input.workspaceIds);
      } catch (error) {
        input.logger.warn(
          { err: error },
          "Failed to sync workspace Git observers after reconciliation",
        );
      }
      try {
        await session.emitWorkspaceUpdatesForExternalWorkspaceIds(input.workspaceIds);
      } catch (error) {
        input.logger.warn({ err: error }, "Failed to emit workspace updates after reconciliation");
      }
    }),
  );
}

import { VoiceAssistantWebSocketServer } from "./websocket-server.js";
import { WorkspaceSetupRuntime } from "./workspace-setup-runtime.js";
import { createWorkspaceLabelService } from "./workspace-labels/index.js";
import { createChangeRequestRouter } from "../services/change-request-router.js";
import { createForgeService } from "../services/forge-registry.js";
import { createForgeResolver } from "../services/forge-resolver.js";
import { createGitHubService } from "../services/github-service.js";
import { createPaseoWorktree as createRegisteredAmbleWorktree } from "./paseo-worktree-service.js";
import { createWorkspaceProvisioningService } from "./session/workspace-provisioning/workspace-provisioning-service.js";
import { createPaseoWorktreeWorkflow } from "./worktree-session.js";
import { DownloadTokenStore } from "./file-download/token-store.js";
import { formatAttachmentContentDisposition } from "./file-download/content-disposition.js";
import type { OpenAiSpeechProviderConfig } from "./speech/providers/openai/config.js";
import type { LocalSpeechProviderConfig } from "./speech/providers/local/config.js";
import type { RequestedSpeechProviders } from "./speech/speech-types.js";
import { createSpeechService, type SpeechService } from "./speech/speech-runtime.js";
import { createSpeechSettingsOwner } from "./speech/speech-settings.js";
import { ConnectedCliAgentService } from "../features/providers/connected-cli-agents/index.js";
import { createSpeechSettingsService } from "./speech/speech-settings-service.js";
import { AgentProcessStore } from "./agent/agent-process/agent-process-store.js";
import { AgentManager, type ManagedAgent } from "./agent/agent-manager.js";
import {
  createStoredAgentTimeline,
  timelineSchema,
  type AgentTimeline,
} from "./agent/timeline/index.js";
import { type DaemonDatabase } from "./database/index.js";
import { openDaemonDatabaseOrQuarantine } from "../features/queueing/database-recovery/index.js";
import {
  backupBeforeRecordDatabase,
  createRecordDatabase,
  recordsSchema,
  type RecordDatabase,
} from "./record-database/index.js";
import { toRecoveredDatabaseNotice } from "./recovered-database-notice.js";
import { AgentStorage } from "./agent/agent-storage.js";
import { attachAgentStoragePersistence } from "./persistence-hooks.js";
import {
  createAgentMcpServer,
  createAgentToolCatalog as createFilteredAgentToolCatalog,
  createAmbleMcpServer,
} from "./agent/mcp-server.js";
import { mcpServerSchema, PaseoMcpServer } from "./mcp-server/index.js";
import {
  currentAgentProtections,
  loadAgentProtections,
} from "../features/safety/agent-protections/index.js";
import {
  createAmbleToolCatalog,
  createAmbleAgentToolManifest,
  type AmbleToolHostDependencies,
} from "./agent/tools/paseo-tools.js";
import type { AmbleToolRuntimeContext } from "./agent/tools/types.js";
import {
  RemoteContextStore,
  createRemoteContextAuthority,
  createRemoteTerminalHost,
} from "../features/models/remote-models/index.js";
import { createAgentProviderRuntime } from "./agent/provider-runtime.js";
import { PROVIDER_BACKGROUND_REFRESH_INTERVAL_MS } from "./agent/provider-refresh-schedule.js";
import { bootstrapWorkspaceRegistries } from "./workspace-registry-bootstrap.js";
import { WorkspaceReconciliationService } from "./workspace-reconciliation-service.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
  type WorkspaceArchiveContext,
} from "./workspace-registry.js";
import { workspaceRegistryFiles } from "./workspace-registry-storage.js";
import { CheckoutDiffManager } from "./checkout-diff-manager.js";
import { createCorsMiddleware } from "./cors-policy.js";
import { ScheduleService } from "./schedule/service.js";
import { DaemonConfigStore, type MutableDaemonConfig } from "./daemon-config-store.js";
import {
  resolveDaemonToolsFromConfigOptions,
  resolveDaemonToolsFromMutableConfig,
  type ResolvedDaemonToolsConfig,
} from "./tools-config.js";
import { createBranchChangeRouteHandler } from "./script-route-branch-handler.js";
import { resolveInitialOrchestrationConfig } from "./orchestration-config.js";
import { createOrchestrationSkills, resolveCatalogProject } from "./orchestration-skills/index.js";
import { createPeerRuntime } from "./peer/runtime.js";
import { createAgentEngineeringSources } from "../features/agent-learning/agent-engineering-sources/index.js";
import { createAgentEngineeringToolService } from "../features/agent-learning/agent-engineering-tools/index.js";
import type { EngineeringWorkspaceAccess } from "../features/agent-learning/agent-engineering-session/index.js";
import { createAgentPublishHostPort } from "../features/store-publishing/agent-publish/index.js";
import {
  createPublishSetupApprovals,
  createPublishSetupService,
  publishSetupAttendance,
} from "../features/store-publishing/publish-setup/index.js";
import { createCredentialPool } from "../features/providers/credential-pool/index.js";
import { createStoreReleaseEnvironment } from "./store-submission/session.js";
import { createOwnerScriptReader } from "../features/store-publishing/store-submission/index.js";
import {
  resolveReloadableConfig,
  resolveListenAddress,
  type ResolvedDaemonSettings,
  type CliConfigOverrides,
} from "./config.js";
import { isAmbleToolPolicyEnabled, resolvePaseoToolPolicy } from "./agent/paseo-tool-policy.js";
import { BrowserAccessStore } from "./browser-tools/access-policy.js";
import { createBrowserAccessRoutes } from "./browser-tools/access-routes.js";
import {
  BrowserPressGuard,
  createBrowserPressGuardRoutes,
  PressGuardBook,
  PressPrompts,
  createParentAnswers,
  type HostPromptAnswers,
} from "../features/browser-access/press-guard/index.js";
import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import { BrowserToolsBroker, DEFAULT_MAX_TABS_PER_WORKSPACE } from "./browser-tools/broker.js";
import { CrossHostComputerBroker } from "../features/cross-host/work-on-this-computer/index.js";
import { DaemonConfigBrowserToolsPolicy } from "./browser-tools/policy.js";
import { WorkspaceGitServiceImpl } from "./workspace-git-service.js";
import { resolveWorkspaceIdForPath } from "./resolve-workspace-id-for-path.js";
import {
  archivePersistedWorkspaceRecord,
  killTerminalsForWorkspace,
  type ActiveWorkspaceRef,
  type ArchiveDependencies,
} from "./workspace-archive-service.js";
import { WorkspaceArchiveOperations } from "./workspace-archive-operations.js";
import {
  createWorkspaceArchive,
  formatArchiveWarningsSummary,
  type WorkspaceArchive,
  type WorkspaceArchiveFactory,
} from "./workspace-archive/index.js";
import { setupAutoArchiveOnMerge } from "./auto-archive-on-merge/index.js";
import { wrapSessionMessage, type SessionOutboundMessage } from "./messages.js";
import type { TerminalManager } from "../terminal/terminal-manager.js";
import { createConfiguredTerminalManager } from "../terminal/terminal-manager-factory.js";
import { withTerminalCreateHook } from "../terminal/terminal-create-hook.js";
import { applyTerminalAgentHookSetting } from "../terminal/agent-hooks/terminal-agent-hook-setting.js";
import { daemonKeyFingerprint, loadOrCreateDaemonKeyPair } from "./daemon-keypair.js";
import { createRelayControl } from "./relay-control.js";
import { createRelayRuntime, type RelayRuntime } from "./relay-runtime.js";
import { resolveRelayLocks } from "./relay-settings.js";
import { admitSecuredRelaySocket } from "./websocket/secure-relay-ingress.js";
import type { PushNotifications, PushNotificationSender } from "./push/index.js";
import { VoipRingService, type VoipPushSender } from "./push/voip-ring.js";
import { getOrCreateServerId } from "./server-id.js";
import { createChatUnloadWork, type ChatUnloadWork } from "./chat-unload-work.js";
import { resolveDaemonFoundationVersion, resolveDaemonVersion } from "./daemon-version.js";
import type { AgentClient, AgentProvider } from "./agent/agent-sdk-types.js";
import type {
  AgentProfile,
  AgentSkillSelection,
  FirstAgentContext,
  PluginSource,
  RecoveredDatabaseNotice,
  TerminalProfile,
} from "@getpaseo/protocol/messages";
import type {
  AgentProviderRuntimeSettingsMap,
  ProviderOverride,
} from "./agent/provider-launch-config.js";
import { type PersistedConfig } from "./persisted-config.js";
import {
  createServiceProxySubsystem,
  isLoopbackListenHost,
  type ServiceProxySubsystem,
} from "./service-proxy.js";
import {
  createPublicLinkOwnerRoutes,
  createPublicLinkUnavailableRoutes,
  PublicLinkStore,
} from "../features/remote-routes/public-links/index.js";
import { releaseWorkspaceServicePortPlan } from "./workspace-service-port-registry.js";
import { FileObserver } from "./file-explorer/observer.js";
import { ProjectConfigStore } from "../utils/paseo-config-file.js";
import { ScriptHealthMonitor } from "./script-health-monitor.js";
import { createScriptStatusEmitter } from "./script-status-projection.js";
import { WorkspaceScriptRuntimeStore } from "./workspace-script-runtime-store.js";
import { WorkspaceServiceHintStore } from "./workspace-service-hints.js";
import { createWorkspaceScriptsService } from "./session/workspace-scripts/workspace-scripts-service.js";
import { createSharedAppIdle } from "../features/preview-lifecycle/app-idle/index.js";
import { createHostProviderUsageResets } from "./agent/providers/provider-usage-resets.js";
import {
  assertWorkspaceAutomationAllowedForWorkspace,
  isCheckoutUntrusted,
} from "./workspace-automation-gate.js";
import { spawnWorkspaceScript } from "./worktree-bootstrap.js";
import {
  createManagedProcessRegistry,
  createSystemManagedProcessTable,
  type ManagedProcessRegistry,
} from "./managed-processes/managed-processes.js";
import { terminateWithTreeKill } from "../utils/tree-kill.js";
import { withTimeout } from "../utils/promise-timeout.js";
import { isHostnameAllowed, type HostnamesConfig } from "./hostnames.js";
import {
  desktopLoopbackOrigins,
  desktopLoopbackPort,
  startDesktopLoopback,
  type DesktopLoopback,
} from "./desktop-loopback.js";
import {
  createRequireBearerMiddleware,
  extractHttpBearerToken,
  type DaemonAuthConfig,
} from "./auth.js";
import { AgentMcpTokenRegistry } from "./agent/mcp-token-registry.js";
import { resolveDaemonPasswordStore } from "./auth/daemon-password-store.js";
import { requirePasswordForNetworkHttp } from "../features/password-connections/index.js";
import {
  isOwnerSocket,
  isUnixOwnerEndpoint,
  removeStaleUnixSocket,
  startOwnerListener,
  type OwnerListener,
} from "./owner-ipc.js";
import { createWebUiMiddleware } from "./web-ui.js";
import { WorkspaceAutoName } from "./workspace-auto-name.js";
import { createGitMutationService } from "./session/git-mutation/git-mutation-service.js";
import { workspaceIdsOnCheckout } from "./workspace-directory.js";
import { configureGitProcessPolicy } from "../utils/run-git-command.js";
import { resolveGitProcessPolicy } from "../utils/git-process-scheduler.js";
import { acquireDaemonProcessLauncher } from "../utils/spawn.js";
import { resolveFirstAgentPromptTitle } from "./agent/create-agent-title.js";
import {
  createAgentCommand,
  type CreateAgentCommandDependencies,
} from "./agent/create-agent/create.js";
import { archiveAgentCommand, cancelAgentRunCommand } from "./agent/lifecycle-command.js";
import { CreateAgentLifecycleDispatch } from "./agent/create-agent-lifecycle-dispatch.js";
import {
  HubRelationshipController,
  type HubRelationshipClock,
  type HubRelationshipRetryPolicy,
} from "./hub/relationship-controller.js";
import {
  DirectHubRelationshipRemote,
  type HubRelationshipRemote,
} from "./hub/relationship-remote.js";
import { DaemonExecutions } from "./hub/daemon-executions.js";
import { PluginService } from "./plugins/index.js";
import { createPluginWorkspaceArchiveCheck } from "./plugins/workspace-archive-check.js";
import {
  closeWorkspaceServiceTunnels,
  parseServiceTunnelExposureId,
  TunnelManager,
} from "./tunnels/index.js";
import { refusePublicTunnelTarget } from "./network-tunnel/index.js";
import { BuiltinPluginLoader } from "./plugins/builtin/index.js";
import { BundledAddonLoader } from "./plugins/builtin/addons.js";
import { ManagedPluginSources } from "./plugins/managed-source.js";
import { AMBLE_PLUGINS_REGISTRY_URL } from "./plugins/managed-source/registry.js";
import { ProjectIconStore } from "../utils/project-custom-icon.js";
import { initOperatorPolicy } from "../features/operator-policy/index.js";
import {
  AmblePermissionsStore,
  OutsideSteering,
  ambleGatesOff,
  createAmblePermissionsRoutes,
  isAmbleOwnAgent,
  isOwnAgentForAmblePermissions,
  registerOutsideSteering,
  type LaunchingAgent,
  setAmbleGatesOff,
  isOutsideWork,
  setAmbleLaunchCheck,
  setAmbleKnownOutside,
  setAmbleOwnAgent,
  setAmbleSwitchOff,
} from "../features/safety/amble-permissions/index.js";
import { startedByLimitedDevice } from "../features/safety/secure-key-entry/host.js";

const MCP_DEBUG_BATCH_LIMIT = 10;
const MCP_DEBUG_SECRET = "[redacted]";
const DOWNLOAD_OPEN_FLAGS =
  process.platform === "win32" ? constants.O_RDONLY : constants.O_RDONLY | constants.O_NOFOLLOW;

const TerminalActivityReportSchema = z.object({
  terminalId: z.string().min(1),
  token: z.string().min(1),
  state: z.enum(["running", "idle", "needs-input"]),
});

const TERMINAL_ACTIVITY_STATE_MAP = {
  running: "working",
  idle: "idle",
  "needs-input": "attention",
} as const;

export function createTerminalActivityRouteHandler(
  terminalManager: TerminalManager,
): express.RequestHandler {
  return async (req, res) => {
    if (!isLoopbackRemoteAddress(req.socket.remoteAddress)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const parsed = TerminalActivityReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid terminal activity report" });
      return;
    }

    const validation = terminalManager.validateTerminalActivityToken(
      parsed.data.terminalId,
      parsed.data.token,
    );
    if (validation !== "valid") {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    try {
      const updated = await terminalManager.setTerminalActivity(
        parsed.data.terminalId,
        TERMINAL_ACTIVITY_STATE_MAP[parsed.data.state],
      );
      if (!updated) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
      res.status(204).end();
    } catch {
      res.status(500).json({ error: "Failed to update terminal activity" });
    }
  };
}

function describeMcpRequest(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { shape: value === null ? "null" : typeof value };
  }
  const request = value as Record<string, unknown>;
  return {
    shape: "request",
    ...(typeof request.jsonrpc === "string" ? { jsonrpc: request.jsonrpc } : {}),
    ...(typeof request.method === "string" ? { method: request.method } : {}),
    hasId: "id" in request,
    hasParams: "params" in request,
  };
}

function describeMcpDebugPayload(value: unknown): Record<string, unknown> {
  if (!Array.isArray(value)) return describeMcpRequest(value);
  const sampled = value.slice(0, MCP_DEBUG_BATCH_LIMIT).map(describeMcpRequest);
  return {
    shape: "batch",
    count: value.length,
    sampled,
    ...(sampled.length < value.length ? { skipped: value.length - sampled.length } : {}),
  };
}

export type AmbleOpenAIConfig = OpenAiSpeechProviderConfig;
export type AmbleLocalSpeechConfig = LocalSpeechProviderConfig;

export interface AmbleSpeechSttLanguages {
  dictation: string | undefined;
  voice: string;
}

export interface AmbleSpeechConfig {
  providers: RequestedSpeechProviders;
  // Where local models live, whether or not a feature currently uses the local provider.
  localModelsDir: string;
  sttLanguages?: AmbleSpeechSttLanguages;
  local?: AmbleLocalSpeechConfig;
}

export type DaemonLifecycleIntent =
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
    }
  | {
      type: "fatal";
      reason: string;
      keepTerminals: false;
    };

export interface PaseoDaemonConfig {
  listen: string;
  paseoHome: string;
  /** Supabase project that verifies account sessions and host proofs; absent leaves sign-in inert. */
  accountAccess?: { projectUrl: string; publishableKey: string };
  daemonVersion?: string;
  /** Test seam: the foundation version that plugin `paseo` requirements are checked against. */
  foundationVersion?: string;
  desktopManaged?: boolean;
  /** The 127.0.0.1 port beside a desktop host's pipe or socket. Defaults to the daemon port. */
  desktopLoopbackPort?: number;
  worktreesRoot?: string;
  corsAllowedOrigins: string[];
  allowedHosts?: HostnamesConfig;
  hostnames?: HostnamesConfig;
  trustedProxies?: true | string[];
  tools?: ResolvedDaemonToolsConfig;
  mcpEnabled?: boolean;
  mcpInjectIntoAgents?: boolean;
  usageEnabled?: boolean;
  /** Persisted `daemon.displayName`; empty falls back to the OS hostname. */
  hostDisplayName?: string;
  browserToolsEnabled?: boolean;
  git?: {
    maxProcessesPerSecond: number;
    maxProcessConcurrency: number;
  };
  autoArchiveAfterMerge?: boolean;
  enableTerminalAgentHooks?: boolean;
  /** Absent means on. Off runs terminals in-process and closes them on every stop. */
  terminalSurvival?: boolean;
  appendSystemPrompt?: string;
  defaultSystemPrompt?: boolean;
  terminalProfiles?: TerminalProfile[];
  agentProfiles?: AgentProfile[];
  remoteDesktop?: import("@getpaseo/protocol/host-settings").RemoteDesktopConfig;
  /** Persisted `features.peerCoordination`; default off. */
  peerCoordination?: boolean;
  remoteAccess?: import("@getpaseo/protocol/messages").HostRemoteAccess;
  skillSelection?: AgentSkillSelection;
  /** As saved: any part may be absent until startup fills it in. */
  orchestration?: Partial<
    NonNullable<import("@getpaseo/protocol/messages").MutableDaemonConfig["orchestration"]>
  >;
  pluginsEnabled?: boolean;
  plugins?: Record<string, PluginSource>;
  pluginRegistries?: PluginRegistries;
  pluginRegistryUrl?: string;
  mcpDebug: boolean;
  isDev?: boolean;
  agentClients: Partial<Record<AgentProvider, AgentClient>>;
  agentStoragePath: string;
  relayEnabled?: boolean;
  relayEnabledMutable?: boolean;
  relayRequireProtectedSecurity?: boolean;
  relayEndpoint?: string;
  relayPublicEndpoint?: string;
  relayUseTls?: boolean;
  relayPublicUseTls?: boolean;
  serviceProxy?: {
    publicBaseUrl: string | null;
    standaloneListen: string | null;
  };
  deprecatedConfigWarnings?: string[];
  webUi?: {
    enabled: boolean;
    distDir: string | null;
  };
  appBaseUrl?: string;
  auth?: DaemonAuthConfig;
  openai?: AmbleOpenAIConfig;
  speech?: AmbleSpeechConfig;
  voiceLlmProvider?: AgentProvider | null;
  voiceLlmProviderExplicit?: boolean;
  voiceLlmModel?: string | null;
  dictationFinalTimeoutMs?: number;
  downloadTokenTtlMs?: number;
  agentProviderSettings?: AgentProviderRuntimeSettingsMap;
  idleRuntimeCleanup?: boolean;
  keepAgentsThroughRestart?: boolean;
  resumeOnStartup?: boolean;
  resumePrompt?: string;
  providerCatalogRefreshTimeoutMs?: number;
  metadataGeneration?: {
    providers?: Array<{
      provider: string;
      model?: string;
      thinkingOptionId?: string;
    }>;
    instructions?: string;
  };
  providerOverrides?: Record<string, ProviderOverride>;
  log?: PersistedConfig["log"];
  onLifecycleIntent?: (intent: DaemonLifecycleIntent) => void;
  pushNotificationSender?: PushNotificationSender;
  /** Relay-owned APNs sender for a Bot's incoming call push; absent: open apps ring only. */
  voipPushSender?: VoipPushSender;
  pushNotifications?: PushNotifications;
  managedProcesses?: ManagedProcessRegistry;
  configReload?: {
    env: NodeJS.ProcessEnv;
    cli?: CliConfigOverrides;
    overrideControlledPaths: string[];
    relayEnabledFallback: boolean;
    startupPersisted: PersistedConfig;
  };
}

/** Build the Calls media relay from the relay config the daemon already uses. */
function createMediaRelayService(
  config: Pick<
    PaseoDaemonConfig,
    "relayPublicEndpoint" | "relayEndpoint" | "relayPublicUseTls" | "relayUseTls"
  >,
): MediaRelayService {
  const endpoint = config.relayPublicEndpoint ?? config.relayEndpoint ?? "relay.amblecode.com:443";
  const useTls =
    config.relayPublicUseTls ?? config.relayUseTls ?? endpoint === "relay.amblecode.com:443";
  const gatewayOrigin = `${useTls ? "https" : "http"}://${endpoint}`;
  return new MediaRelayService({
    calls: createCallsGatewayClient({
      baseUrl: gatewayOrigin,
      gatewayToken: readAmbleEnv(process.env, "CALLS_GATEWAY_TOKEN"),
    }),
    gatewayOrigin,
    appId: readAmbleEnv(process.env, "CALLS_APP_ID"),
  });
}

export interface PaseoDaemon {
  config: PaseoDaemonConfig;
  agentManager: AgentManager;
  agentStorage: AgentStorage;
  terminalManager: TerminalManager;
  tunnelManager: TunnelManager;
  scriptRuntimeStore: WorkspaceScriptRuntimeStore;
  serviceProxy: ServiceProxySubsystem;
  browserToolsBroker: BrowserToolsBroker;
  /** Admits plugin code running inside this daemon; never reachable over a connection. */
  attachPluginSocket: VoiceAssistantWebSocketServer["attachPluginSocket"];
  start(): Promise<void>;
  /** Stops the daemon. Terminals keep running for the next daemon only with keepTerminals. */
  stop(options?: {
    keepTerminals?: boolean;
    /** A restart: working agents may be left for the next daemon, if the setting allows it. */
    keepAgents?: boolean;
    chatDrainTimeoutMs?: number;
  }): Promise<void>;
  getListenTarget(): ListenTarget | null;
  getOwnerEndpoint(): string | undefined;
  getServerId(): string;
}

export interface AmbleDaemonDependencies {
  /**
   * Test hosts supply the per-run secret that agent MCP capabilities derive from, so a test can
   * connect to /_internal/mcp/agents as one of its agents. Production leaves it unset and gets a random one.
   */
  agentMcpAuthToken?: string;
  /** Test hosts can move the plugin usage registry's clock without waiting for the throttle. */
  usageSourcesNow?: () => number;
  builtinPlugins?: BuiltinPluginLoader;
  bundledAddons?: BundledAddonLoader;
  lazyTerminalWorker?: boolean;
  speechService?: SpeechService;
  /** Where workspace reconciliation reads checkouts. Defaults to the daemon's Git service. */
  reconciliationCheckouts?: Pick<WorkspaceGitServiceImpl, "getCheckout">;
  getTailscaleNetwork?: () => TailscaleNetwork;
  hubRelationshipRemote?: HubRelationshipRemote;
  hubRelationshipClock?: HubRelationshipClock;
  hubRelationshipRetryPolicy?: HubRelationshipRetryPolicy;
  createHubDaemonId?: () => string;
  startOwnerListener?: typeof startOwnerListener;
  serverFeatureOverrides?: {
    daemonStatusRpc?: boolean;
    relayConfig?: boolean;
  };
}

function resolveBuiltinPluginLoader(dependencies: AmbleDaemonDependencies): BuiltinPluginLoader {
  // The seeded preview-test backend serves a bounded sample session, so it loads no
  // bundled plugins (their RPCs and providers are outside that session).
  if (readAmbleEnv(process.env, "PREVIEW_TEST_BRIDGE_SECRET_FILE")) {
    return new BuiltinPluginLoader(undefined, []);
  }
  return dependencies.builtinPlugins ?? new BuiltinPluginLoader();
}

function resolveBundledAddonLoader(dependencies: AmbleDaemonDependencies): BundledAddonLoader {
  // Same sample-session rule as the built-in plugins: the preview-test backend lists none.
  // `PASEO_BUNDLED_ADDONS=0` is the same opt-out for daemons that tests start as processes.
  if (
    readAmbleEnv(process.env, "PREVIEW_TEST_BRIDGE_SECRET_FILE") ||
    process.env.PASEO_BUNDLED_ADDONS === "0"
  ) {
    return new BundledAddonLoader("");
  }
  return dependencies.bundledAddons ?? new BundledAddonLoader();
}

function createBootstrapManagedProcessRegistry(
  config: Pick<PaseoDaemonConfig, "paseoHome" | "managedProcesses">,
  logger: Logger,
): ManagedProcessRegistry {
  if (config.managedProcesses) {
    return config.managedProcesses;
  }

  return createManagedProcessRegistry({
    paseoHome: config.paseoHome,
    processTable: createSystemManagedProcessTable(),
    terminateProcess: terminateWithTreeKill,
    logger,
  });
}

async function reconcileManagedProcessLedger(
  managedProcesses: ManagedProcessRegistry,
  logger: Logger,
): Promise<void> {
  const reapResult = await managedProcesses.reapStale();
  if (reapResult.checked > 0 || reapResult.errors.length > 0) {
    logger.info(reapResult, "Managed helper process ledger reconciled");
  }
}

function mountWebUi(app: express.Application, config: PaseoDaemonConfig, logger: Logger): void {
  app.use(
    createWebUiMiddleware({
      enabled: config.webUi?.enabled ?? false,
      distDir: config.webUi?.distDir ?? null,
      label: getHostName(),
      logger,
    }),
  );
}

function resolveExpressTrustProxySetting(config: PaseoDaemonConfig): true | string[] {
  return config.trustedProxies ?? ["loopback"];
}

function createInitialRelayConfig(config: ResolvedDaemonSettings): MutableDaemonConfig["relay"] {
  const endpoint = config.relayEndpoint ?? "relay.amblecode.com:443";
  const useTls = config.relayUseTls ?? endpoint === "relay.amblecode.com:443";
  return {
    enabled: config.relayEnabled ?? true,
    endpoint,
    publicEndpoint: config.relayPublicEndpoint ?? endpoint,
    useTls,
    publicUseTls: config.relayPublicUseTls ?? useTls,
    requireProtectedSecurity: config.relayRequireProtectedSecurity ?? true,
  };
}

/** The relay settings a launch override holds, which clients cannot change. */
function resolveDaemonRelayLocks(config: PaseoDaemonConfig) {
  return resolveRelayLocks(resolveReloadEnv(config), config.configReload?.cli);
}

function createInitialMetadataGenerationConfig(
  config: ResolvedDaemonSettings,
): MutableDaemonConfig["metadataGeneration"] {
  const instructions = config.metadataGeneration?.instructions?.trim();
  return {
    providers: config.metadataGeneration?.providers ?? [],
    ...(instructions ? { instructions } : {}),
  };
}

function resolveReloadEnv(config: PaseoDaemonConfig): NodeJS.ProcessEnv {
  return config.configReload?.env ?? process.env;
}

function isListenOverridden(config: PaseoDaemonConfig): boolean {
  return config.configReload?.overrideControlledPaths.includes("daemon.listen") === true;
}

function createInitialMutableDaemonConfig(config: ResolvedDaemonSettings): MutableDaemonConfig {
  const providers = config.providerOverrides ?? {};
  const tools = resolveDaemonToolsFromConfigOptions({
    tools: config.tools,
    mcpEnabled: config.mcpEnabled,
    mcpInjectIntoAgents: config.mcpInjectIntoAgents,
    browserToolsEnabled: config.browserToolsEnabled,
  });

  const initialConfig: MutableDaemonConfig = {
    ...(config.hostDisplayName !== undefined ? { displayName: config.hostDisplayName } : {}),
    relay: createInitialRelayConfig(config),
    tools: {
      enabled: tools.enabled,
      groups: { ...tools.groups },
    },
    // COMPAT(legacyToolsConfig): added in v0.18.2, keep legacy fields synced for older clients.
    mcp: {
      enabled: config.mcpEnabled ?? true,
      injectIntoAgents: tools.enabled,
    },
    ...(config.hostnames !== undefined ? { hostnames: config.hostnames } : {}),
    cors: { allowedOrigins: config.corsAllowedOrigins },
    trustedProxies: config.trustedProxies ?? ["loopback"],
    git: config.git ?? resolveGitProcessPolicy({ env: process.env }),
    app: { baseUrl: config.appBaseUrl ?? "https://app.amblecode.com" },
    ...(config.providerCatalogRefreshTimeoutMs !== undefined
      ? { catalogRefreshTimeoutMs: config.providerCatalogRefreshTimeoutMs }
      : {}),
    usage: { enabled: config.usageEnabled !== false },
    // COMPAT(legacyToolsConfig): added in v0.18.2, keep legacy field synced for older clients.
    browserTools: { enabled: tools.groups.browser },
    providers,
    metadataGeneration: createInitialMetadataGenerationConfig(config),
    autoArchiveAfterMerge: config.autoArchiveAfterMerge ?? false,
    enableTerminalAgentHooks: config.enableTerminalAgentHooks ?? false,
    idleRuntimeCleanup: config.idleRuntimeCleanup !== false,
    keepAgentsThroughRestart: config.keepAgentsThroughRestart === true,
    resumeOnStartup: config.resumeOnStartup !== false,
    resumePrompt: config.resumePrompt ?? DEFAULT_RESUME_PROMPT,
    appendSystemPrompt: config.appendSystemPrompt ?? "",
    defaultSystemPrompt: config.defaultSystemPrompt ?? false,
    pluginsEnabled: config.pluginsEnabled ?? true,
    plugins: config.plugins ?? {},
    skills: { selection: config.skillSelection },
    orchestration: resolveInitialOrchestrationConfig(config),
  };

  if (config.terminalProfiles !== undefined) {
    initialConfig.terminalProfiles = config.terminalProfiles;
  }

  if (config.agentProfiles !== undefined) {
    initialConfig.agentProfiles = config.agentProfiles;
  }

  if (config.remoteDesktop !== undefined) {
    initialConfig.remoteDesktop = config.remoteDesktop;
  }

  return initialConfig;
}

export async function createPaseoDaemon(
  config: PaseoDaemonConfig,
  rootLogger: Logger,
  dependencies: AmbleDaemonDependencies = {},
): Promise<PaseoDaemon> {
  applyWindowsNoDefaultCurrentDirectoryInExePath(process.env);
  const logger = rootLogger.child({ module: "bootstrap" });
  // Start the tiny Linux process-launcher helper before loading SQLite, registries,
  // or workspaces while daemon RSS is small so the one-time helper fork() stays cheap.
  const releaseProcessLauncher = await acquireDaemonProcessLauncher({
    socketBaseDir: path.join(config.paseoHome, "run"),
    logger: rootLogger.child({ module: "process-launcher" }),
  });
  let database: DaemonDatabase | null = null;
  let timeline: AgentTimeline | null = null;
  const startupCleanups: Array<() => void | Promise<void>> = [];
  try {
    // Start hardware detection at the beginning of bootstrap so it overlaps with disk/registry init
    // and does not hold up the listener when probes are slow.
    const hostMachineKindReady = primeHostMachineKind();
    configureGitProcessPolicy(config.git ?? resolveGitProcessPolicy({ env: process.env }));
    for (const warning of config.deprecatedConfigWarnings ?? []) {
      logger.warn(warning);
    }
    const obsoleteTimelineDirectory = path.join(config.paseoHome, "agent-timelines");
    await rm(obsoleteTimelineDirectory, { recursive: true, force: true }).catch((error) => {
      logger.warn(
        { err: error, path: obsoleteTimelineDirectory },
        "Failed to remove obsolete agent timeline data",
      );
    });
    await mkdir(config.paseoHome, { recursive: true });
    await initOperatorPolicy();
    // COMPAT(botsStorageNames): Bots data written by 0.2.3 is copied before any Bots store opens.
    await migrateLegacyBotsData(config.paseoHome, logger);
    // The recovery itself reports no time; the daemon notes when it learned of it.
    const recoveredAt = new Date().toISOString();
    const databasePath = path.join(config.paseoHome, "paseo.db");
    // Records go into the database only once a backup of them exists.
    const recordsBackedUp = await backupBeforeRecordDatabase({
      home: config.paseoHome,
      agentsPath: config.agentStoragePath,
      databasePath,
      logger,
    });
    const opened = await openDaemonDatabaseOrQuarantine({
      path: databasePath,
      modules: [
        timelineSchema,
        agentMessageQueueSchema,
        agentSubscriptionsSchema,
        chatArtifactsSchema,
        mcpServerSchema,
        ...(recordsBackedUp ? [recordsSchema] : []),
      ],
      logger: rootLogger.child({ module: "database" }),
    });
    database = opened.database;
    const quarantined = opened.quarantined;
    timeline = createStoredAgentTimeline(database);
    const agentMessageQueueStore = createSqliteAgentMessageQueueStore(database);
    return await assembleAmbleDaemon({
      config,
      logger,
      dependencies,
      hostMachineKindReady,
      database,
      timeline,
      agentMessageQueueStore,
      recordDatabase: recordsBackedUp ? createRecordDatabase(database, logger) : undefined,
      startupCleanups,
      recoveredDatabase: quarantined
        ? toRecoveredDatabaseNotice(quarantined, recoveredAt)
        : undefined,
      releaseProcessLauncher,
    });
  } catch (error) {
    // Handles the failed assembly opened and never handed to a running daemon (the guest voice
    // ledger is a file the host cannot remove while it stays open).
    for (const cleanup of startupCleanups.toReversed()) {
      await Promise.resolve()
        .then(cleanup)
        .catch((cleanupError) => {
          logger.warn({ err: cleanupError }, "Failed to release a resource after a failed start");
        });
    }
    try {
      if (timeline) {
        await timeline.close();
      }
      database?.close();
    } finally {
      await releaseProcessLauncher().catch(() => undefined);
    }
    throw error;
  }
}

/** What `createPaseoDaemon` opens before assembling the daemon around it. */
interface AmbleDaemonAssembly {
  config: PaseoDaemonConfig;
  logger: Logger;
  dependencies: AmbleDaemonDependencies;
  hostMachineKindReady: Promise<HostMachineKind | null>;
  database: DaemonDatabase;
  timeline: AgentTimeline;
  agentMessageQueueStore: AgentMessageQueueStore;
  recordDatabase: RecordDatabase | undefined;
  /** Release steps for resources opened during assembly; run only if assembly throws. */
  startupCleanups: Array<() => void | Promise<void>>;
  /** Set when this run replaced an unreadable database; shown to managing clients. */
  recoveredDatabase?: RecoveredDatabaseNotice;
  releaseProcessLauncher: () => Promise<void>;
}

/** The local owner channel is optional unless it is the only listener the daemon has. */
async function startOwnerIpcListener(input: {
  startOwner: typeof startOwnerListener;
  paseoHome: string;
  httpServer: Parameters<typeof startOwnerListener>[1];
  ownerIsSoleListener: boolean;
  logger: Logger;
}): Promise<Awaited<ReturnType<typeof startOwnerListener>> | null> {
  const { startOwner, paseoHome, httpServer, ownerIsSoleListener, logger } = input;
  let ownerListener: Awaited<ReturnType<typeof startOwnerListener>> | null = null;
  try {
    ownerListener = await startOwner(paseoHome, httpServer);
  } catch (error) {
    if (ownerIsSoleListener) {
      throw error;
    }
    logger.warn(
      { err: error },
      "Failed to start local owner IPC listener; continuing without local owner IPC",
    );
  }
  if (!ownerListener && ownerIsSoleListener) {
    throw new Error(
      "Local owner IPC listener is unavailable and no network listener is configured",
    );
  }
  return ownerListener;
}

function resolveBootstrapRuntimeSettings(config: PaseoDaemonConfig) {
  return {
    daemonVersion: config.daemonVersion ?? resolveDaemonVersion(import.meta.url),
    foundationVersion: config.foundationVersion ?? resolveDaemonFoundationVersion(import.meta.url),
    relayEnabledMutable: config.relayEnabledMutable ?? true,
    pluginRegistryUrl: config.pluginRegistryUrl?.trim() || AMBLE_PLUGINS_REGISTRY_URL,
    downloadTokenTtlMs: config.downloadTokenTtlMs ?? 60000,
    hostnames: config.hostnames ?? config.allowedHosts,
    appBaseUrl: config.appBaseUrl ?? "https://app.amblecode.com",
    mcpEnabled: config.mcpEnabled ?? true,
  };
}

function createBootstrapPublicLinks(
  config: PaseoDaemonConfig,
  listenTarget: ListenTarget,
  logger: Logger,
) {
  const serviceProxyPublicBaseUrl = config.serviceProxy?.publicBaseUrl
    ? config.serviceProxy.publicBaseUrl
    : null;
  // ADR-0033: the host-owned grant file is the only thing that can make a public alias reachable.
  // No grant means every public request is denied before it reaches a service.
  const publicLinks = new PublicLinkStore(config.paseoHome, serviceProxyPublicBaseUrl, {
    recoverCorrupt: true,
  });
  if (publicLinks.recoveredCorrupt)
    logger.warn(
      { code: "PUBLIC_LINK_STORE_RECOVERED" },
      "The public-link grant file was unreadable; it was kept aside and public links start disabled",
    );
  const daemonListenerIsLoopback =
    listenTarget.type !== "tcp" || isLoopbackListenHost(listenTarget.host);
  // Public links are mounted only when the supported public topology is present: a dedicated
  // service-only listener, and a daemon listener that is either loopback-only or password-gated.
  // The daemon listener itself keeps serving local previews; the public listener is the one that
  // grant-gates or denies local aliases (see startStandalone).
  const publicLinksEnabled =
    Boolean(serviceProxyPublicBaseUrl) &&
    Boolean(config.serviceProxy?.standaloneListen) &&
    (daemonListenerIsLoopback || Boolean(config.auth?.password));
  const publicLinksDisabledReason =
    serviceProxyPublicBaseUrl && !publicLinksEnabled
      ? !config.serviceProxy?.standaloneListen
        ? "service_proxy_listener_required"
        : "daemon_password_required"
      : null;
  if (publicLinksDisabledReason)
    logger.warn(
      { code: "PUBLIC_LINK_NOT_MOUNTED", reason: publicLinksDisabledReason },
      "Public service links are not mounted: configure the dedicated serviceProxy.listen listener and keep the daemon listener loopback-only or password-gated",
    );
  const serviceProxy = createServiceProxySubsystem({
    logger,
    publicBaseUrl: serviceProxyPublicBaseUrl,
    publicLinks: publicLinksEnabled ? publicLinks : undefined,
    trustProxy: resolveExpressTrustProxySetting(config),
  });
  return {
    serviceProxyPublicBaseUrl,
    publicLinks,
    publicLinksEnabled,
    publicLinksDisabledReason,
    serviceProxy,
  };
}

function createBootstrapPasswordStore(
  config: PaseoDaemonConfig,
  daemonConfigStore: DaemonConfigStore,
) {
  return resolveDaemonPasswordStore(config.auth, (hash) =>
    daemonConfigStore.persistAuthPasswordHash(hash),
  );
}

function createBootstrapAccountAccessStore(paseoHome: string, serverId: string, logger: Logger) {
  let accountAccessStore: AccountAccessStore | null = null;
  try {
    accountAccessStore = new AccountAccessStore(paseoHome, serverId);
  } catch {
    logger.warn({ code: "ACCOUNT_ACCESS_SETUP_REQUIRED" }, "Account host binding is unavailable");
  }
  return accountAccessStore;
}

function createBootstrapAccountVerifiers(config: PaseoDaemonConfig, logger: Logger) {
  let verifyAccountHostProof: ReturnType<typeof createAccountHostProofVerifier> | null = null;
  let verifyAccountSession: ReturnType<typeof createAccountSessionVerifier> | null = null;
  try {
    if (config.accountAccess) {
      verifyAccountHostProof = createAccountHostProofVerifier(config.accountAccess);
      verifyAccountSession = createAccountSessionVerifier(config.accountAccess);
    }
  } catch {
    logger.warn({ code: "ACCOUNT_ACCESS_SETUP_REQUIRED" }, "Account host binding is unavailable");
  }
  return { verifyAccountHostProof, verifyAccountSession };
}

function createBootstrapTeamVerification(
  config: PaseoDaemonConfig,
  verifyAccountSession: ReturnType<typeof createAccountSessionVerifier> | null,
) {
  return {
    // The configuration was already validated where account verifiers were made.
    verify:
      config.accountAccess && verifyAccountSession
        ? createTeamProofVerifier(config.accountAccess)
        : null,
    enabled: config.accountAccess
      ? createTeamSwitch(config.accountAccess)
      : () => Promise.resolve(false),
  };
}

function resolveBootstrapRelaySettings(config: PaseoDaemonConfig) {
  const relayEnabled = config.relayEnabled ?? true;
  const relayEndpoint = config.relayEndpoint ?? "relay.amblecode.com:443";
  const relayPublicEndpoint = config.relayPublicEndpoint ?? relayEndpoint;
  const relayUseTls = config.relayUseTls ?? relayEndpoint === "relay.amblecode.com:443";
  const relayPublicUseTls = config.relayPublicUseTls ?? relayUseTls;
  return { relayEnabled, relayEndpoint, relayPublicEndpoint, relayUseTls, relayPublicUseTls };
}

async function prepareBootstrapCloud(config: PaseoDaemonConfig, logger: Logger) {
  // Active only inside an Amble Cloud computer; an ordinary local daemon activates nothing.
  const cloudRuntimeConfig = cloudRuntimeConfiguration(process.env, config.paseoHome);
  const cloudAdmission = cloudRuntimeConfig ? new CloudRuntimeAdmission() : undefined;
  // Before any agent or terminal starts, so they inherit git's proxy configuration (no token on disk).
  if (cloudRuntimeConfig) await startCloudGitProxy({ config: cloudRuntimeConfig, logger });
  return { cloudRuntimeConfig, cloudAdmission };
}

function reconciliationCheckoutsFor(
  dependencies: AmbleDaemonDependencies,
  workspaceGitService: WorkspaceGitServiceImpl,
): Pick<WorkspaceGitServiceImpl, "getCheckout"> {
  return dependencies.reconciliationCheckouts ?? workspaceGitService;
}

async function assembleAmbleDaemon({
  config,
  logger,
  dependencies,
  hostMachineKindReady,
  database,
  timeline,
  agentMessageQueueStore,
  recordDatabase,
  startupCleanups,
  recoveredDatabase,
  releaseProcessLauncher,
}: AmbleDaemonAssembly): Promise<PaseoDaemon> {
  const runtimeSettings = resolveBootstrapRuntimeSettings(config);
  const bootstrapStart = performance.now();
  const elapsed = () => `${(performance.now() - bootstrapStart).toFixed(0)}ms`;
  const daemonVersion = runtimeSettings.daemonVersion;
  const initialMutableConfig = createInitialMutableDaemonConfig(config);
  // Read before any agent tool can ask, so a saved choice applies from the first call.
  await loadAgentProtections(config.paseoHome);
  let localSpeech: ReturnType<typeof createSpeechService> | null = null;
  const managedVoice = createVoiceInputRuntime({
    local: createLocalVoiceInput(() => localSpeech?.resolveLocalDictationStt?.() ?? null, logger),
    logger,
  });
  startupCleanups.push(() => managedVoice.close());
  const createManagedSpeechService = () => {
    const service = createSpeechService({
      logger,
      openaiConfig: config.openai,
      speechConfig: config.speech,
      retainLocalInput: true,
      inputOverride: new OpenAISTT(
        {
          apiKey: "managed",
          managed: {
            maximumAudioMs: () => {
              const usage = managedVoice.status().usage;
              return usage?.allowed ? Math.min(usage.remainingMs ?? 120_000, 120_000) : 0;
            },
            transcribe: managedVoice.transcribe,
          },
        },
        logger,
      ),
    });
    localSpeech = service;
    return service;
  };
  const speechService = dependencies.speechService ?? createManagedSpeechService();
  // Voice input admission reads the local model of the speech service in use.
  localSpeech = speechService;
  logger.info({ elapsed: elapsed() }, "Speech service created");
  const relayLocks = resolveDaemonRelayLocks(config);
  const daemonConfigStore = new DaemonConfigStore(config.paseoHome, initialMutableConfig, logger, {
    relayEnabledMutable: runtimeSettings.relayEnabledMutable,
    relayLocks,
    startupPersisted: config.configReload?.startupPersisted,
    speech: createSpeechSettingsOwner({
      paseoHome: config.paseoHome,
      env: resolveReloadEnv(config),
      speechService,
    }),
    reloadSource: {
      resolve: (persisted) => {
        const reloaded = resolveReloadableConfig(persisted, {
          env: resolveReloadEnv(config),
          cli: config.configReload?.cli,
          relayEnabledFallback: config.configReload?.relayEnabledFallback,
        });
        return {
          mutable: createInitialMutableDaemonConfig(reloaded),
          listen: config.configReload
            ? resolveListenAddress(resolveReloadEnv(config), config.configReload.cli, persisted)
            : persisted.daemon?.listen,
          overrideControlledPaths: reloaded.overrideControlledPaths,
        };
      },
    },
  });
  const credentialPool = createCredentialPool({
    paseoHome: config.paseoHome,
    configStore: daemonConfigStore,
    logger,
    agents: () => ({ storage: agentStorage, manager: agentManager }),
    agentStoragePath: config.agentStoragePath,
  });
  const orchestrationSkills = createOrchestrationSkills(daemonConfigStore);
  void orchestrationSkills.autoUpdate().catch((error) => {
    logger.error({ err: error }, "Failed to maintain orchestration skills at startup");
  });
  const browserToolsPolicy = new DaemonConfigBrowserToolsPolicy(daemonConfigStore);
  const headlessBrowser = headlessBrowserFromEnvironment(process.env);
  // The Bots live screen is advertised only while a browser host is registered, so tell clients when
  // that changes. Trailing debounce: a window that keeps reconnecting sends one update, not one each.
  let browserHostAnnounceTimer: NodeJS.Timeout | null = null;
  // Which agents may use the browser tools. Stored beside the daemon data, not in the config a paired
  // client can patch; only the host owner's local route changes it.
  const browserAccess = new BrowserAccessStore(path.join(config.paseoHome, "browser-access"));
  await browserAccess.load();
  // "Amble permissions": beside the other browser choices, out of reach of paired clients.
  const amblePermissions = new AmblePermissionsStore(config.paseoHome);
  await amblePermissions.load();
  const pressGuardBook = new PressGuardBook(path.join(config.paseoHome, "browser-access"));
  await pressGuardBook.load();
  // Asks in the agent's chat before its browser press buys, sends or deletes. The chat lives in the
  // agent manager, which is built later; until then nothing can be asked and held presses are refused.
  let pressPrompts: PressPrompts | null = null;
  let isAgentRunning: (agentId: string) => boolean = () => false;
  let isAgentUnattended: (agentId: string) => boolean = () => false;
  let isChatShared: (agentId: string) => boolean = () => true;
  let noteInChat: ((agentId: string, message: string) => Promise<unknown>) | null = null;
  // Filled once the agent manager exists. Until then a held press always asks.
  let requestTrust: HostRequestTrust | null = null;
  const browserPressGuard = new BrowserPressGuard({
    book: pressGuardBook,
    prompts: { ask: async (agentId, card) => pressPrompts?.ask(agentId, card) ?? null },
    isLive: (agentId) => isAgentRunning(agentId),
    skipsPrompts: (agentId) => isAgentUnattended(agentId),
    ambleOff: ambleGatesOff,
    isSharedChat: (agentId) => isChatShared(agentId),
    note: async (agentId, message) => noteInChat?.(agentId, message),
    trust: {
      check: async (input) => {
        if (!requestTrust) return false;
        const decision = await requestTrust.check(input.agentId, {
          kind: input.kind,
          site: input.probe.site,
          label: input.probe.label,
          url: input.probe.url,
          ...(input.detail ? { detail: input.detail } : {}),
        });
        return decision.covered;
      },
    },
  });
  // Declared before the broker: a headless browser host registers during startup and announces
  // itself on a timer, which can run long before the server below is created.
  let wsServer: VoiceAssistantWebSocketServer | null = null;
  const browserToolsBroker = new BrowserToolsBroker({
    preferredHostKind: headlessBrowser.preferredHostKind,
    resolveParentAgentId: (agentId) =>
      getParentAgentIdFromLabels(agentManager.getAgent(agentId)?.labels),
    maxTabsPerWorkspace: DEFAULT_MAX_TABS_PER_WORKSPACE,
    authorizeAgentTool: (caller, command) => browserAccess.decide(caller, command),
    guardPress: (press) => browserPressGuard.check(press),
    onAvailabilityChanged: () => {
      if (browserHostAnnounceTimer) clearTimeout(browserHostAnnounceTimer);
      browserHostAnnounceTimer = setTimeout(() => {
        browserHostAnnounceTimer = null;
        wsServer?.refreshServerInfo();
      }, 250);
      browserHostAnnounceTimer.unref();
    },
  });
  const headlessBrowserHost = headlessBrowser.start(browserToolsBroker);
  const workOnThisComputerBroker = new CrossHostComputerBroker();
  // Filled in once the listeners exist; a tunnel can only be asked for after that.
  let amblePorts: () => number[] = () => [];
  const tunnelManager = new TunnelManager({
    logger,
    refuseTarget: (host, port) => refusePublicTunnelTarget(host, port, amblePorts()),
  });
  let stopTrustedPluginUpdates: () => void = () => {};
  const pluginRuntime: PluginService = new PluginService(logger, daemonConfigStore, daemonVersion, {
    foundationVersion: runtimeSettings.foundationVersion,
    tunnelManager,
    usageResets: createHostProviderUsageResets({
      logger,
      started: config.agentProviderSettings,
      saved: () => daemonConfigStore.get().providers,
    }),
    usageAgents: {
      hasAgent: (id) => agentManager.getAgent(id) !== null,
      hasStoredAgent: async (id) => (await agentStorage.get(id)) !== null,
      usageSession: (id) => agentManager.usageSession(id),
      providerEnvironments: () => providerSnapshotManager.listProviderEnvironments(),
      resolveLaunch: (provider) => providerSnapshotManager.resolveUsageLaunch(provider),
      isProviderActive: (provider, options) =>
        providerSnapshotManager.isProviderActiveForUsage(provider, options),
    },
    usageNow: dependencies.usageSourcesNow,
    managedSources: new ManagedPluginSources(config.paseoHome, {
      registries: config.pluginRegistries,
      defaultUrl: runtimeSettings.pluginRegistryUrl,
    }),
    builtinPlugins: resolveBuiltinPluginLoader(dependencies),
    bundledAddons: resolveBundledAddonLoader(dependencies),
    home: config.paseoHome,
    settingsDirectory: path.join(config.paseoHome, "plugin-settings"),
    onRequiredPluginFailure: ({ pluginId, reason }) => {
      const message = `Required plugin "${pluginId}" stopped unexpectedly (${reason}). Stopping daemon to fail closed. Fix the plugin, or clear the required flag with "amble plugin unrequire ${pluginId} --offline" or in config.json.`;
      logger.fatal({ pluginId, reason }, message);
      if (config.onLifecycleIntent) {
        config.onLifecycleIntent({
          type: "fatal",
          reason: message,
          keepTerminals: false,
        });
        return;
      }
      void stop({ keepTerminals: false }).catch((stopError) => {
        logger.error({ err: stopError }, "Failed to stop daemon after required plugin failure");
      });
    },
  });

  const serverId = getOrCreateServerId(config.paseoHome, { logger });
  const { cloudRuntimeConfig, cloudAdmission } = await prepareBootstrapCloud(config, logger);
  let cloudRuntime: CloudRuntimeAssembly | null = null;
  let releaseCloudTerminalGuard: () => void = () => {};
  const assertCloudNewWork = () => {
    if (!cloudAdmission) return;
    if (!cloudRuntime) throw new Error("CLOUD_RUNTIME_NOT_READY");
    cloudRuntime.assertNewWork();
  };
  const daemonKeyPair = await loadOrCreateDaemonKeyPair(config.paseoHome, logger);
  logger.info({ elapsed: elapsed() }, "Daemon keys ready");
  const managedProcesses = createBootstrapManagedProcessRegistry(config, logger);
  // Reconcile the helper-process ledger in the background so it never blocks the
  // daemon from coming up; terminating a live leftover can take a few seconds.
  // Best-effort, so a failure is logged here rather than crashing startup.
  const agentProcesses = new AgentProcessStore({
    paseoHome: config.paseoHome,
    logger,
    enabled: () => daemonConfigStore.get().keepAgentsThroughRestart === true,
  });
  await agentProcesses.collect();
  void reconcileManagedProcessLedger(managedProcesses, logger).catch((error) => {
    logger.warn({ err: error }, "Failed to reconcile managed helper process ledger");
  });
  const windowsConsoleHostSweep = startWindowsConsoleHostSweep({ logger });
  let relayRuntime: RelayRuntime | null = null;
  let stopLanDiscovery: () => void = () => {};
  // Host-owned locked-host remote-session opt-in. Observation is reported by the
  // host desktop (powerMonitor) over a local-owner session; the daemon does not
  // read the OS lock itself. Default OFF; stale observations read as not locked.
  const lockedHost = await createBootstrapLockedHost(daemonConfigStore);
  // Remote-desktop owners are created once the preview host exists (they share its pairing
  // authority); the revocation and locked-host callbacks below read the live values.
  let streamRelayHost: PrivateStreamRelayHost | undefined;
  let directPreviewHost: PrivatePreviewHost | undefined;
  let wholeDesktop: WholeDesktopService | undefined;
  // Host-owned "disconnect from the web" gate. When off, the relay is stopped and
  // every off-LAN relay path is withdrawn regardless of the client-mutable relay
  // config, so a paired client cannot re-enable web access.
  const webAccess = new WebAccessService({
    readEnabled: () => daemonConfigStore.getWebAccess(),
    readRelayConfigEnabled: () =>
      daemonConfigStore.get().relay?.enabled ?? config.relayEnabled ?? true,
    enableRelay: () => {
      void daemonConfigStore.patch({ relay: { enabled: true } });
    },
    setRelayEnabled: (enabled) => relayRuntime?.setEnabled(enabled),
    saveEnabled: (enabled) => daemonConfigStore.saveWebAccess(enabled),
  });
  const relayControl = createRelayControl({
    store: daemonConfigStore,
    runtime: () => relayRuntime,
    locks: relayLocks,
    webAccessEnabled: () => webAccess.state().enabled,
  });
  // Host-owned desktop-control permission for agents. Off unless the local owner
  // turned it on and allowlisted apps.
  let isBotsManagedAgent: (agentId: string) => Promise<boolean> = async () => false;
  let emitAppAccessEvent: (agentId: string, event: AppAccessEvent) => void = () => undefined;
  const botComputerAccess = createBotComputerAccess(
    path.join(config.paseoHome, "computer-use-bots.json"),
  );
  const computerUse = createComputerUseComposition({
    readSettings: () => daemonConfigStore.getComputerUse(),
    saveSettings: (settings) => daemonConfigStore.saveComputerUse(settings),
    emitAccessEvent: () => emitAppAccessEvent,
    isBotManaged: () => isBotsManagedAgent,
    isBotSwitchedOn: (agentId) => botComputerAccess.allows(agentId),
    ambleOff: ambleGatesOff,
    agentRecords: () => ({ live: agentManager, saved: agentStorage }),
    // Amble's own app-access cards are counted by the service itself.
    hasPendingOwnerApproval: () =>
      agentManager.hasPendingOwnerPrompts((request) => request.name === "computer_use_app_access"),
    logger,
  });
  const computerUseTalk = new TalkService({ service: computerUse });

  const downloadTokenTtlMs = runtimeSettings.downloadTokenTtlMs;

  const downloadTokenStore = new DownloadTokenStore({
    ttlMs: downloadTokenTtlMs,
  });

  // Capability token authenticating the daemon's own agents to the loopback
  // Agent MCP endpoint (/_internal/mcp/agents). Random per daemon run, injected only into
  // local agent configs and the daemon's own MCP client — never sent to remote
  // clients — so it cannot be replayed off-box. This lets the injected MCP
  // authenticate even when the daemon password is set via the app (hash only,
  // no plaintext available). Mirrors the /api/files/download capability-token
  // pattern.
  const agentMcpAuthToken = dependencies.agentMcpAuthToken ?? randomUUID();
  // Per-agent capability tokens authenticating local agent processes to the
  // Agent MCP endpoint (/_internal/mcp/agents). Random 256-bit tokens, revoked on close,
  // archive, delete, or daemon shutdown.
  const agentMcpTokens = new AgentMcpTokenRegistry();

  const listenTarget = parseListenString(splitListen(config.listen)[0]);

  const app = express();
  app.set("trust proxy", resolveExpressTrustProxySetting(config));
  daemonConfigStore.onFieldChange("trustedProxies", (value) => {
    app.set("trust proxy", value ?? ["loopback"]);
  });
  let boundListenTarget: ListenTarget | null = null;
  let loopbackAgentEndpoint: LoopbackAgentEndpoint | null = null;
  let workspaceRegistry: FileBackedWorkspaceRegistry | null = null;
  logger.info({ elapsed: elapsed() }, "Preparing terminal manager");
  const terminalManager = withTerminalCreateHook(
    await createConfiguredTerminalManager({
      paseoHome: config.paseoHome,
      paseoVersion: daemonVersion,
      logger,
      getTerminalActivityUrl: () => loopbackAgentEndpoint?.getTerminalActivityUrl() ?? null,
      eagerLaunch: !dependencies.lazyTerminalWorker,
      terminalSurvival: config.terminalSurvival,
    }),
    pluginRuntime,
  );
  logger.info({ elapsed: elapsed() }, "Terminal manager ready");
  const agentTerminals = new AgentTerminalTracker();
  applyTerminalAgentHookSetting({ store: daemonConfigStore, logger });

  const workspaceFileObserver = new FileObserver();
  const languageServices = createLanguageServices({
    approvals: createApprovalStore(path.join(config.paseoHome, "language-services.json")),
  });
  const projectConfigStore = new ProjectConfigStore({
    fileObserver: workspaceFileObserver,
    logger: logger.child({ module: "project-config" }),
  });
  const {
    serviceProxyPublicBaseUrl,
    publicLinks,
    publicLinksEnabled,
    publicLinksDisabledReason,
    serviceProxy,
  } = createBootstrapPublicLinks(config, listenTarget, logger);
  const scriptRuntimeStore = new WorkspaceScriptRuntimeStore({
    serviceHints: new WorkspaceServiceHintStore(
      path.join(config.paseoHome, "workspace-service-hints.json"),
    ),
  });
  const workspaceSetupRuntime = new WorkspaceSetupRuntime();
  const workspaceArchiveOperations = new WorkspaceArchiveOperations();
  let configuredHostnames = runtimeSettings.hostnames;
  let appBaseUrl = runtimeSettings.appBaseUrl;
  daemonConfigStore.onFieldChange("hostnames", (value) => {
    configuredHostnames = value as HostnamesConfig | undefined;
  });
  daemonConfigStore.onFieldChange("app.baseUrl", (value) => {
    appBaseUrl = typeof value === "string" ? value : "https://app.amblecode.com";
  });
  let previewRtcSessions: PreviewRtcSessions | null = null;
  // The installer reads its own activation back in the same tick, so it gets the synchronous patch.
  const providerInstallation = new HostProviderInstallation({
    paseoHome: config.paseoHome,
    serverId,
    daemonConfigStore: {
      get: () => daemonConfigStore.get(),
      patch: (patch) => daemonConfigStore.patchSync(patch),
      restoreProviderIf: (provider, activated, previous) =>
        daemonConfigStore.restoreProviderIf(provider, activated, previous),
    },
  });
  // A dedicated service-proxy listener is a separate subsystem, not one of the daemon's
  // extra listeners: it must start even when the main daemon stays on one endpoint.
  let serviceProxyListenTarget: ListenTarget | null = config.serviceProxy?.standaloneListen
    ? parseListenString(config.serviceProxy.standaloneListen)
    : null;
  let scriptHealthMonitor!: ScriptHealthMonitor;
  const dispatchPreviewNotifications = createPreviewNotificationDispatcher({
    serverId,
    send: (payload) => wsServer?.sendPushNotification(payload),
    onError: (error, event) =>
      logger.warn(
        { err: error, workspaceId: event.workspaceId, scriptName: event.scriptName },
        "Failed to send preview notification",
      ),
  });
  const emitScriptStatus = createScriptStatusEmitter({
    onProjected: dispatchPreviewNotifications,
    sessions: () =>
      wsServer?.listSessions().map((session) => ({
        emit: (message) => session.emitServerMessage(message),
      })) ?? [],
    serviceProxy,
    runtimeStore: scriptRuntimeStore,
    projectConfigStore,
    tunnelManager,
    daemonPort: () => (boundListenTarget?.type === "tcp" ? boundListenTarget.port : null),
    resolveWorkspaceDirectory: async (workspaceId) =>
      (await workspaceRegistry?.get(workspaceId))?.cwd ?? null,
    serviceProxyPublicBaseUrl,
    resolveHealth: (workspaceId, scriptName) =>
      scriptHealthMonitor.getHealthForScript(workspaceId, scriptName),
    logger,
  });
  const handleBranchChange = createBranchChangeRouteHandler({
    serviceProxy,
    onRoutesChanged: (workspaceId) => {
      scriptHealthMonitor.invalidateWorkspace(workspaceId);
    },
    logger,
  });
  scriptHealthMonitor = new ScriptHealthMonitor({
    runtimeStore: scriptRuntimeStore,
    onChange: emitScriptStatus,
  });
  const unsubscribeServiceTunnelStatus = tunnelManager.subscribe((event) => {
    if (event.type !== "exposure.changed") return;
    const parsed = parseServiceTunnelExposureId(event.exposure.id);
    if (parsed) {
      void emitScriptStatus(parsed.workspaceId);
    }
  });

  // Host allowlist / DNS rebinding protection (vite-like semantics).
  // Validate the accepted connection so extra TCP listeners also enforce the allowlist.
  // The one addition: the Amble Connector's own routes accept the public origin saved for them.
  let externalBotsService: ExternalConnectorServiceType | undefined;
  app.use((req, res, next) => {
    if (req.socket.localPort !== undefined) {
      const hostHeader = typeof req.headers.host === "string" ? req.headers.host : undefined;
      if (
        !isHostnameAllowed(hostHeader, configuredHostnames) &&
        !isPublicConnectorRequest(externalBotsService, { path: req.path, hostHeader })
      ) {
        res.status(403).json({ error: "Invalid Host header" });
        return;
      }
    }
    next();
  });

  // Local preview aliases (`script--repo.localhost`) belong to the service proxy, not to the
  // daemon: route them before the daemon's CORS answers, web UI and bearer auth so a service
  // gets every request for its own address and a namespace miss is a proxy 404.
  app.use(serviceProxy.middleware());

  // MCP Server routes (/mcp with its /mcp/agents alias, OAuth discovery, /oauth/*): mounted after
  // the Host allowlist (DNS-rebinding check) and before global CORS, Web UI, and daemon bearer
  // auth, so browser requests carrying Origin to /mcp are refused with 403 and the MCP Server uses
  // its own auth independent of daemon credentials. Other paths fall through.
  let mcpServerRoutes: express.RequestHandler | null = null;
  app.use((req, res, next) => {
    if (!mcpServerRoutes) {
      next();
      return;
    }
    mcpServerRoutes(req, res, next);
  });

  // A desktop host's pipe or socket cannot be forwarded or opened in a browser.
  const loopbackPort = desktopLoopbackPort({
    desktopManaged: config.desktopManaged,
    listenType: listenTarget.type,
    setting: readAmbleEnv(process.env, "DESKTOP_LOOPBACK"),
    port: config.desktopLoopbackPort,
  });

  // CORS - credentialed access only for the exact origins this host trusts.
  const fixedAllowedOrigins = [
    // Packaged desktop renderers use the custom paseo:// protocol scheme.
    "paseo://app",
    // For TCP, add localhost variants
    ...(listenTarget.type === "tcp"
      ? [
          `http://${listenTarget.host}:${listenTarget.port}`,
          `http://localhost:${listenTarget.port}`,
          `http://127.0.0.1:${listenTarget.port}`,
        ]
      : []),
    ...desktopLoopbackOrigins(loopbackPort),
  ];
  const allowedOrigins = new Set([...config.corsAllowedOrigins, ...fixedAllowedOrigins]);
  daemonConfigStore.onFieldChange("cors.allowedOrigins", (value) => {
    allowedOrigins.clear();
    for (const origin of [...((value as string[] | undefined) ?? []), ...fixedAllowedOrigins]) {
      allowedOrigins.add(origin);
    }
  });

  app.use(createCorsMiddleware(allowedOrigins));

  const handleTerminalActivityRequest = createTerminalActivityRouteHandler(terminalManager);

  // Local, harmless, and token-gated; deliberately skips daemon auth.
  app.post(
    "/api/terminal-activity",
    createTerminalActivityJsonParser(),
    handleTerminalActivityRequest,
  );

  app.use(createExternalConnectorWellKnownRoutes(() => externalBotsService));

  // Serve the bundled browser web UI when enabled. Mounted after host/CORS
  // handling, but before daemon bearer auth, so static app files load without
  // the daemon password while API/WebSocket calls remain protected.
  mountWebUi(app, config, logger);

  // ---- Owner pairing (Owner / App-Only role model; no Developer role) ----
  // Free's limit until the verified plan lease is available further down.
  let pairedDeviceLimit = () => limitsForTier("free").pairedDevices;
  const pairings = new PairingSnapshot(config.paseoHome, {}, () => pairedDeviceLimit());
  const reviewerPairing = new ReviewerPairing(
    pairings,
    { serverId, daemonPublicKeyB64: daemonKeyPair.publicKeyB64 },
    verifyPinnedReviewerPolicy,
  );
  const accountAccessStore = createBootstrapAccountAccessStore(config.paseoHome, serverId, logger);
  const accountOwnerChange: { current?: (accountId: string | null) => void } = {};
  // `ownerChange` fires only on a verified bind or explicit sign-out, never at startup or lease
  // expiry, so background cloud sync can tell "no proof yet" from "signed out".
  const signedInAccountState: { known: boolean; accountId: string | null } = {
    known: false,
    accountId: null,
  };
  const { verifyAccountHostProof, verifyAccountSession } = createBootstrapAccountVerifiers(
    config,
    logger,
  );
  const accountHostBinding = createAccountHostBinding({
    hostId: serverId,
    daemonPublicKeyB64: daemonKeyPair.publicKeyB64,
    store: accountAccessStore,
    verifyProof: verifyAccountHostProof,
    ownerChange: accountOwnerChange,
    deviceRemoval: () => pairings.accountSweepStatus(),
    report: (code) => logger.warn({ code }, "Account owner binding was not saved"),
  });
  const buildRemoteOffer = () => {
    // The running relay, which an owner can move while the host runs.
    const running = relayRuntime?.getConfig();
    const relayEndpoint =
      running?.publicEndpoint ??
      config.relayPublicEndpoint ??
      config.relayEndpoint ??
      "relay.amblecode.com:443";
    return {
      serverId,
      daemonPublicKeyB64: daemonKeyPair.publicKeyB64,
      relayEndpoint,
      relayUseTls:
        running?.publicUseTls ??
        config.relayPublicUseTls ??
        config.relayUseTls ??
        relayEndpoint === "relay.amblecode.com:443",
    };
  };
  const ownerRelayOffer = () => (webAccess.relayAllowed() ? buildRemoteOffer() : null);
  const buildInvitationOffer = () => {
    webAccess.requireInvitationRelay();
    return buildRemoteOffer();
  };
  // Built once the agent, workspace and schedule owners below are ready.
  let contextHandoff: ContextHandoffService | undefined;
  const remoteOwner: RemoteOwnerAdmission = new RemoteOwnerAdmission(
    pairings,
    serverId,
    (principalId) => {
      // Withdraw this device's outstanding download capabilities and stop its
      // in-flight reads, then end its live sessions.
      downloadTokenStore.revokeForPrincipal(principalId);
      harnessExperiments.revokePrincipal(principalId);
      contextHandoff?.revokePrincipal(principalId);
      // The relay door shares this pairing authority: a revoked device's grants,
      // leases and engine sessions end with it.
      streamRelayHost?.revokeDevice(principalId);
      // Long direct preview leases end now, not at this device's next request.
      directPreviewHost?.revokeDirectOwnerSessions(principalId);
      wsServer?.updatePrincipalPermissions(principalId, []);
    },
    // Account login admits only this host's bound owner account; tester grants never apply here.
    createConfiguredAccountOwnerAdmission({
      store: accountAccessStore,
      verify: verifyAccountSession,
      ownerAccountId: () => accountAccessStore?.ownerAccountId() ?? null,
      allowsTesterGrant: () => false,
    }),
    undefined,
    buildInvitationOffer,
  );
  remoteOwner.setOlderAppCheck((id) => wsServer?.isOlderScreenControlApp(id) === true);
  remoteOwner.access.onPermissionsChanged((principalId, permissions, removed) => {
    if (removed) {
      // Whatever was opened under the wider set ends, as it does when a device is revoked.
      downloadTokenStore.revokeForPrincipal(principalId);
      streamRelayHost?.revokeDevice(principalId);
      directPreviewHost?.revokeDirectOwnerSessions(principalId);
      watchGrantRegistryFor(agentManager).revokeAll(principalId);
    }
    wsServer?.updatePrincipalPermissions(principalId, permissions);
  });
  if (pairings.pendingAccountSweep())
    logger.warn({ code: "ACCOUNT_DEVICE_REMOVAL_INCOMPLETE" }, "Account devices remain refused");
  // Switching the bound owner account revokes owners enrolled under the previous account.
  accountOwnerChange.current = (accountId) => {
    signedInAccountState.known = true;
    signedInAccountState.accountId = accountId;
    remoteOwner.access.revokeEnrolledAccountOwners(accountId);
  };
  // Live authority for issuer-bound download capabilities. A token is only redeemable
  // while its issuing principal still holds the grant that produced it. The local
  // full-Owner admission is not a paired record, so it keeps host authority.
  downloadTokenStore.setIssuerAuthority((issuerPrincipalId) => {
    if (isLocalOwnerPrincipalId(issuerPrincipalId)) return true;
    try {
      return remoteOwner.access
        .requirePrincipal(issuerPrincipalId)
        .permissions.includes("workspace.read");
    } catch {
      // Unknown, revoked or otherwise unauthorized: not authority.
      return false;
    }
  });
  let ownerLan: Awaited<ReturnType<typeof startOwnerLanListener>> | undefined;
  let ownerLanRearm: OwnerLanRearm = { schedule: () => {}, dispose: () => {} };
  let ownerIpcListener: Awaited<ReturnType<typeof startDesktopOwnerIpcListener>> = null;
  let desktopLoopback: DesktopLoopback | null = null;
  const ownerLanOffer = () =>
    ownerLan?.available()
      ? {
          kind: OWNER_LAN_EMIT,
          serverId,
          daemonPublicKeyB64: daemonKeyPair.publicKeyB64,
          endpoint: ownerLan.endpoint,
        }
      : null;
  const ownerOverlay: ReturnType<
    typeof createOwnerOverlayHost<Awaited<ReturnType<typeof startDirectPreviewListener>>>
  > = createOwnerOverlayHost<Awaited<ReturnType<typeof startDirectPreviewListener>>>({
    store: createOwnerOverlayStore(config.paseoHome),
    consent: () => daemonConfigStore.getOwnerOverlay(),
    environment: process.env,
    identity: { serverId, daemonPublicKeyB64: daemonKeyPair.publicKeyB64 },
    // `previewComposition` is composed later; this runs only on an owner request.
    nearbyInterfaces: (): string[] => {
      const preview = previewComposition.previewLanSettings.state().effective;
      return [
        ...ownerLanSettings.usedInterfaceNames(),
        ...(preview ? [preview.interfaceName] : []),
      ];
    },
    nearbyAddresses: () => [ownerLan?.endpoint.address, lanPreviewEndpoint?.address],
    logger,
  });
  const ownerLanSettings: OwnerLanSettings = new OwnerLanSettings({
    read: () => daemonConfigStore.getOwnerLan(),
    save: (selection) => daemonConfigStore.saveOwnerLan(selection),
    environment: process.env,
    available: () => ownerLan?.available() ?? false,
    overlay: ownerOverlay.state,
    saveOverlay: (enabled) => daemonConfigStore.saveOwnerOverlay(enabled),
    adapters: ownerOverlay,
    withdraw: async () => {
      stopLanDiscovery();
      stopLanDiscovery = () => {};
      await ownerLan?.close();
      ownerLan = undefined;
    },
  });
  // This endpoint exposes only the daemon public key and relay address. The
  // six-digit enrollment code is supplied separately and is never discoverable
  // over the network.
  app.get("/api/remote-access/offer", createRemoteOwnerOfferRoute(buildRemoteOffer));
  const directPairingRequests = new DirectPairingRequests();
  app.use(
    "/api/direct-pairing",
    createDirectPairingRoutes(
      () => remoteOwner.access,
      serverId,
      directPairingRequests,
      (origin) => allowedOrigins.has(origin),
    ),
  );

  let scheduleWebhooks: ScheduleWebhookService | undefined;
  // Signed webhook deliveries authenticate with their own binding token, not the daemon bearer.
  app.use(
    "/api/schedule-webhooks/receive",
    createScheduleWebhookIngress(() => scheduleWebhooks),
  );
  let channelAgentService: ReturnType<typeof createChannelAgentService> | undefined;
  let a2aService: ReturnType<typeof createA2AService> | undefined;
  // One-time-code prompts and approval cards for author-bound chat turns. In memory only, so a
  // card from before a restart answers nothing. See features/chat-agents/channel-prompts/README.md.
  const channelPromptBroker = new ChannelPromptBroker();
  // Channel webhooks authenticate with their own signed delivery token, not the daemon bearer.
  app.use(
    "/api/channel-agent",
    createChannelAgentWebhookRoutes(() => channelAgentService),
  );
  // A2A is a separate owner-created peer surface (ADR-0136). Its Agent Card is public; every
  // JSON-RPC call needs a per-peer token.
  app.use(
    "/api/a2a",
    createA2ARoutes(() => a2aService),
  );
  // External hosted-agent connector. Off by default; every route self-authenticates with a
  // per-Bot connector token or OAuth token, and no daemon owner credential is accepted here.
  app.use(
    "/api/external-bots",
    createExternalConnectorRoutes(() => externalBotsService),
  );
  // Holds the owner account's bearer for the Cloud entitlement gate (Cloud is a Pro feature). It
  // used to double as the removed Amble AI lease holder; only the Cloud gate reads it now.
  const hostAccountAuthorization = createHostAccountAuthorization();
  let ownerListener: OwnerListener | null = null;
  // Amble's owner routes are served by Amble's desktop pipe. The owner IPC listener gets them
  // only when it is the daemon's one listener.
  let ownerIpcServesOwnerRoutes = false;
  const passwordStore = createBootstrapPasswordStore(config, daemonConfigStore);
  daemonConfigStore.attachPasswordOwner(passwordStore);
  const daemonAuth: DaemonAuthConfig = {
    getPasswordHash: () => passwordStore.getPasswordHash(),
    verifyPassword: (token, options) => passwordStore.verify(token, options),
    managedByEnv: passwordStore.getStatus().managedByEnv,
    passwordStore,
  };
  app.use(requirePasswordForNetworkHttp(() => passwordStore.getPasswordHash()));
  app.use(
    createRequireBearerMiddleware(daemonAuth, (context) => {
      logger.warn(context, "Rejected HTTP request with invalid daemon password");
    }),
  );

  // Privileged owner routes use the local IPC listener only. Loopback TCP is reachable by
  // untrusted web content and is not owner authority.
  app.use(
    [
      "/api/remote-access",
      "/api/account-access",
      "/api/host-account",
      "/api/managed-ai",
      "/api/locked-host",
      "/api/web-access",
      "/api/browser-access",
      "/api/browser-press-guard",
      "/api/computer-use",
      "/api/schedule-webhooks",
      "/api/cross-host-agent",
      "/api/client-preview",
      "/api/public-links",
      "/api/manager-lifecycle",
      "/api/client-preview",
    ],
    (req, res, next) => {
      if (isOwnerSocket(req.socket) && !ownerIpcServesOwnerRoutes) {
        res.status(403).json({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
        return;
      }
      requirePreviewLocalOwner(req, res, next);
    },
  );
  // Composed after the manager host; the route reads it per request.
  let managerLifecycle: ReturnType<typeof createHostManagerLifecycle> | undefined;
  app.use(
    "/api/manager-lifecycle",
    createManagerLifecycleOwnerRoutes(() => managerLifecycle),
  );

  const httpResourceBudget = new HttpResourceBudget();
  // The native endpoint bypasses daemon bearer auth. Admit its owner or agent-scoped capability
  // before the shared JSON parser reads the body. `mcpEnabled` and `agentManager` are composed
  // later in bootstrap and are read per request.
  // The internal loopback agent endpoint applies this same check before it parses a body.
  const authorizeAgentMcpRequest = createAgentMcpAuthMiddleware({
    enabled: () => mcpEnabled,
    reachableWhenDisabled: (req) => {
      const bearer = extractHttpBearerToken(req.header("authorization"));
      const callerAgentId =
        (bearer ? agentMcpTokens.resolve(bearer) : null) ??
        resolveMcpCaller(req.query.callerAgentId);
      return Boolean(
        callerAgentId &&
        hasActiveVoiceTools(callerAgentId) &&
        isLoopbackRemoteAddress(req.socket.remoteAddress),
      );
    },
    getPasswordHash: () => passwordStore.getPasswordHash(),
    verifyPassword: (token, options) => passwordStore.verify(token, options),
    capabilityRoot: agentMcpAuthToken,
    resolveAgentToken: (token) => agentMcpTokens.resolve(token),
    isAgentActive: (agentId) => agentManager.isAgentMcpCallerActive(agentId),
    agentExists: (agentId) =>
      !!agentManager.getAgent(agentId) || agentManager.openingAgentDiscovery.isOpening(agentId),
    budget: httpResourceBudget,
    onError: (err) => logger.error({ err }, "Failed to authorize Agent MCP request"),
  });
  app.use("/_internal/mcp/agents", requireNativeAgentMcpRequest, authorizeAgentMcpRequest);

  app.use(express.json());

  const hostDirectory = createHostDirectoryResponder({
    binding: accountHostBinding,
    offer: () => {
      if (!webAccess.relayAllowed()) throw new Error("ACCOUNT_ACCESS_UNAVAILABLE");
      return hostDirectoryOffer(buildRemoteOffer(), {
        name: resolveDaemonHostDisplayName(undefined, daemonConfigStore.get().displayName),
        platform: process.platform,
      });
    },
    openBox: (ephemeralPublicKeyB64, sealedBytes) => {
      const shared = deriveSharedKey(
        daemonKeyPair.keyPair.secretKey,
        importPublicKey(ephemeralPublicKeyB64),
      );
      try {
        return new Uint8Array(decrypt(shared, new Uint8Array(sealedBytes).buffer));
      } finally {
        shared.fill(0);
      }
    },
  });
  // ADR-0033: owner-only grant controls. The route itself re-checks local-owner authority, and the
  // public alias authorization stays in the service proxy, not in this UI. When the safe public
  // topology is absent, a read-only answer names why, including when nothing was set up.
  app.use(
    "/api/public-links",
    publicLinksEnabled
      ? createPublicLinkOwnerRoutes(publicLinks, serviceProxy)
      : createPublicLinkUnavailableRoutes(publicLinksDisabledReason),
  );
  app.use("/api/account-access", createAccountHostBindingRoutes(accountHostBinding, hostDirectory));
  app.use("/api/host-account", createHostAccountAuthorizationRoutes(hostAccountAuthorization));
  // COMPAT(ambleAiRemoved): older desktop shells install the account bearer at the old path. The
  // route only feeds the Cloud entitlement gate now. Remove after 2027-06-30.
  app.use("/api/managed-ai", createHostAccountAuthorizationRoutes(hostAccountAuthorization));
  app.use(
    "/api/locked-host",
    createLockedHostRoutes({
      service: lockedHost,
      saveEnabled: (enabled) => daemonConfigStore.saveLockedHost(enabled),
      saveDesktopEnabled: (enabled) => daemonConfigStore.saveLockedDesktop(enabled),
      onChanged: () => wholeDesktop?.reconcileNativeAccess(),
    }),
  );
  // Before the other local-owner routes: an agent driving Amble may not click its way into them.
  app.use(
    [
      "/api/web-access",
      "/api/browser-access",
      "/api/browser-press-guard",
      "/api/amble-permissions",
      "/api/remote-access",
    ],
    refuseOwnerWritesWhileAmbleControlled(computerUse),
  );
  app.use("/api/web-access", createWebAccessRoutes({ service: webAccess }));
  app.use("/api/browser-access", createBrowserAccessRoutes({ store: browserAccess }));
  app.use("/api/amble-permissions", createAmblePermissionsRoutes({ store: amblePermissions }));
  app.use("/api/browser-press-guard", createBrowserPressGuardRoutes({ book: pressGuardBook }));
  app.use(
    "/api/computer-use",
    createComputerUseRoutes({
      service: computerUse,
      bots: botComputerAccess,
      listBotChoices: (switchedOn) =>
        listBotComputerChoices({
          agents: () => agentStorage.listActive(),
          isRefusedBot: (agentId) => isBotsManagedAgent(agentId),
          switchedOn,
        }),
      onBotSwitchedOff: (agentId) => computerUse.withdrawAgentAccess(agentId),
      saveSettings: (settings) => daemonConfigStore.saveComputerUse(settings),
      talk: computerUseTalk,
      remoteDesktop: {
        enabled: () => daemonConfigStore.getAgentDesktopControl(),
        available: () => streamEngineRegistry.nativeAgentInputAvailable(),
        save: (enabled) => daemonConfigStore.saveAgentDesktopControl(enabled),
      },
    }),
  );
  app.use(
    "/api/remote-access",
    createRemoteOwnerRoutes(
      remoteOwner.access,
      buildRemoteOffer,
      undefined,
      () => directPairingRequests.take(remoteOwner.access),
      {
        state: () => ownerLanSettings.state(),
        save: (input) => ownerLanSettings.save(input),
        prepareNearby: () => {
          if (!ownerLan?.available()) throw new Error("OWNER_LAN_UNAVAILABLE");
          return ownerLan.prepareNearby();
        },
        nearbyState: (input) => {
          if (!ownerLan?.available()) throw new Error("OWNER_LAN_UNAVAILABLE");
          return ownerLan.nearbyState(input);
        },
        pin: () => {
          if (!ownerLan?.available()) throw new Error("OWNER_LAN_UNAVAILABLE");
          return {
            kind: OWNER_LAN_EMIT,
            serverId,
            daemonPublicKeyB64: daemonKeyPair.publicKeyB64,
            endpoint: ownerLan.endpoint,
          };
        },
      },
      () => directPairingRequests.takeNotices(),
      { save: (input) => ownerLanSettings.saveOverlayRequest(input) },
      buildInvitationOffer,
    ),
  );

  // Health check endpoint
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  app.get("/api/status", (_req, res) => {
    const machineKind = getCachedHostMachineKind();
    const passwordStatus = passwordStore.getStatus();
    const runningAgentCount = countRunningAgents(
      agentManager.listAgents({ includeInternal: true }),
    );
    res.json({
      status: "server_info",
      serverId,
      hostname: getHostName(),
      version: daemonVersion,
      ...(machineKind ? { machineKind } : {}),
      runningAgentCount,
      listen: formatListenTarget(boundListenTarget ?? listenTarget),
      passwordConfigured: passwordStatus.configured,
      passwordManagedByEnv: passwordStatus.managedByEnv,
    });
  });

  const handleFileDownload = createFileDownloadHandler({
    downloadTokenStore,
    open,
    openFlags: DOWNLOAD_OPEN_FLAGS,
    openDownloadFile,
    downloadFileRevision,
    formatAttachmentContentDisposition,
    logger,
  });

  app.get("/api/files/download", (req, res) => {
    const reservation = httpResourceBudget.acquire("download", req, res);
    if (!reservation) return;
    void handleFileDownload(req, res, reservation).finally(() => reservation.complete());
  });

  const httpServer = createHTTPServer(app);
  const listeners = createDaemonListeners({
    http: httpServer,
    listen: config.listen,
    overridden: isListenOverridden(config),
    getMain: () => boundListenTarget,
    getTailscaleNetwork: dependencies.getTailscaleNetwork,
  });
  daemonConfigStore.attachListeners(listeners);
  // Every port that answers as Amble: the main and extra listeners, the agents' loopback
  // endpoint and the paired-device doors.
  amblePorts = () => {
    const agentEndpoint = loopbackAgentEndpoint?.getTarget();
    return [
      boundListenTarget?.type === "tcp" ? boundListenTarget.port : undefined,
      agentEndpoint?.type === "tcp" ? agentEndpoint.port : undefined,
      ownerLan?.endpoint.port,
      lanPreviewEndpoint?.port,
      ...listeners
        .status()
        .extraListeners.map(({ address }) => Number(address.slice(address.lastIndexOf(":") + 1))),
    ].filter((value): value is number => value !== undefined);
  };

  // Local service addresses carry WebSockets too (live reload). The handler ignores every host
  // that is not a service route, and the daemon's `/ws` handler skips the ones that are.
  httpServer.on("upgrade", serviceProxy.upgradeHandler({ passthroughUnknown: true }));

  const agentStorage = new AgentStorage(config.agentStoragePath, logger, { recordDatabase });
  const projectRegistry = new FileBackedProjectRegistry(
    path.join(config.paseoHome, "projects", "projects.json"),
    logger,
  );
  const harnessExperiments = createHarnessExperimentService(config.paseoHome, (id) =>
    projectRegistry.get(id),
  );
  // Git discovery must not climb above the data root into an unrelated repository.
  configureGitRepositoryDiscoveryBoundary(
    await resolveRepositoryDiscoveryBoundary(config.paseoHome),
  );
  // Mac App Store hosts regain access to selected folders; other editions do nothing.
  const hostFolderAccess = createHostFolderAccess(resolveHostDistribution(), config.paseoHome);
  hostFolderAccess.refresh();
  // A captured unload admission must not survive a placement change (ADR-0082).
  let chatUnloadPlacementRevision = 0;
  const unsubscribeHarnessProjects = projectRegistry.subscribeToMutations((mutation) => {
    chatUnloadPlacementRevision++;
    harnessExperiments.revokeProject(mutation.projectId);
  });
  const projectIconStore = new ProjectIconStore({
    paseoHome: config.paseoHome,
    worktreesRoot: config.worktreesRoot,
  });
  const workspaceRegistryFile = workspaceRegistryFiles(config.paseoHome);
  workspaceRegistry = new FileBackedWorkspaceRegistry(workspaceRegistryFile.filePath, logger, {
    legacyFilePath: workspaceRegistryFile.legacyFilePath,
    recordDatabase,
  });
  const workspaceLabelService = createWorkspaceLabelService({
    paseoHome: config.paseoHome,
    workspaceRegistry,
  });
  const github = createGitHubService();
  const forgeResolver = createForgeResolver({
    createService: (forge) => (forge === "github" ? github : createForgeService(forge)),
  });
  const workspaceGitService = new WorkspaceGitServiceImpl({
    logger,
    paseoHome: config.paseoHome,
    worktreesRoot: config.worktreesRoot,
    deps: {
      forgeResolver,
    },
  });
  const workspaceRuntimeStore = createWorkspaceRuntimeStore();
  connectWorkspaceGitToRuntimeStore(workspaceGitService, workspaceRuntimeStore);
  workspaceRegistry.subscribeToMutations(async (mutation) => {
    chatUnloadPlacementRevision++;
    if (mutation.kind === "remove" && mutation.workspace) {
      const cwd = path.resolve(mutation.workspace.cwd);
      const workspaces = await workspaceRegistry.listActive();
      const hasActiveWorkspace = workspaces.some(
        (workspace) => !workspace.archivedAt && path.resolve(workspace.cwd) === cwd,
      );
      if (!hasActiveWorkspace) workspaceRuntimeStore.remove(cwd);
    }
    if (mutation.kind === "archive" && mutation.workspace) {
      pluginRuntime.emit("workspace.archive.after", {
        workspace: describeHookWorkspace(mutation.workspace),
      });
    }
  });
  const workspaceProvisioning = createWorkspaceProvisioningService({
    getArchivingAt: (id) => workspaceArchiveOperations.getArchivingAt(id),
    paseoHome: config.paseoHome,
    unarchiveWorkspaceAgents: (request) =>
      unarchiveWorkspaceAgents({
        ...request,
        agentStorage,
        unarchiveAgent: (id) => unarchiveAgentState(agentStorage, agentManager, id),
        sessionLogger: logger,
      }),
    lifecycle: pluginRuntime,
    serverId,
    projectRegistry,
    workspaceRegistry,
    workspaceGitService,
    isDirectory: async (target) => (await stat(target).catch(() => null))?.isDirectory() ?? false,
    logger,
  });
  const remoteContextStore = new RemoteContextStore(config.agentStoragePath);
  const remoteTerminalHost = createRemoteTerminalHost({
    manager: terminalManager,
    getAgent: (agentId) => agentManager.getAgent(agentId),
    getWorkspace: (workspaceId) => workspaceRegistry?.get(workspaceId) ?? Promise.resolve(null),
    getProject: (projectId) => projectRegistry.get(projectId),
    requirePrincipal: (principalId) => remoteOwner.access.requirePrincipal(principalId),
  });
  const remoteContextAuthority = createRemoteContextAuthority({
    getAgent: (agentId) => agentStorage.get(agentId),
    getWorkspace: (workspaceId) => workspaceRegistry?.get(workspaceId) ?? Promise.resolve(null),
    getProject: (projectId) => projectRegistry.get(projectId),
    requirePrincipal: (principalId) => remoteOwner.access.requirePrincipal(principalId),
  });
  const agentProviderRuntime = await createAgentProviderRuntime({
    paseoHome: config.paseoHome,
    logger,
    snapshotManager: {
      remoteTerminalHost,
      remoteContextStore,
      remoteContextAuthority,
      refreshTimeoutMs: config.providerCatalogRefreshTimeoutMs,
      runtimeSettings: config.agentProviderSettings,
      providerOverrides: config.providerOverrides,
      workspaceGitService,
      managedProcesses,
      isDev: config.isDev === true,
      extraClients: config.agentClients,
      backgroundRefresh: { intervalMs: PROVIDER_BACKGROUND_REFRESH_INTERVAL_MS },
    },
  });
  const providerSnapshotManager = agentProviderRuntime.snapshotManager;
  // COMPAT(amble-routing): added in v0.1.10, remove after 2027-05-01.
  // The catalog reads the provider snapshot lazily, so the list can name any connection it registers.
  const ambleRouting = createAmbleRouting({
    home: config.paseoHome,
    catalog: {
      describe: (providerId) => {
        const entry = providerSnapshotManager
          .getSnapshot()
          .records.find((record) => record.entry.provider === providerId)?.entry;
        return describeRoutingConnection(providerId, entry, entry?.enabled !== false);
      },
    },
  });
  daemonConfigStore.onFieldChange("catalogRefreshTimeoutMs", (value) => {
    providerSnapshotManager.setRefreshTimeoutMs(typeof value === "number" ? value : undefined);
  });
  daemonConfigStore.onFieldChange("git.maxProcessesPerSecond", () => {
    const git = daemonConfigStore.get().git;
    if (git) configureGitProcessPolicy(git);
  });
  daemonConfigStore.onFieldChange("git.maxProcessConcurrency", () => {
    const git = daemonConfigStore.get().git;
    if (git) configureGitProcessPolicy(git);
  });
  const hasActiveVoiceTools = (agentId: string): boolean =>
    wsServer?.resolveVoiceCallerContext(agentId)?.enableVoiceTools === true;
  const initialAgentManagerState = providerSnapshotManager.getAgentManagerProviderState();
  const agentHistoryCache = createAgentHistoryCache({
    directory: path.join(config.paseoHome, "agent-history-cache"),
  });
  const agentHistoryCacheRuntime = createAgentHistoryCacheRuntime({
    cache: agentHistoryCache,
    readRecord: (agentId) => agentStorage.get(agentId),
    resolveProjectId: async (workspaceId) =>
      workspaceId ? ((await workspaceRegistry.get(workspaceId))?.projectId ?? null) : null,
    onError: (operation) =>
      logger.warn(
        { code: "AGENT_HISTORY_CACHE_UNAVAILABLE", operation },
        "Temporary chat snapshot unavailable",
      ),
  });
  let chatUnloadWork: ChatUnloadWork | undefined;
  const usageResets = new UsageResetResolver({
    usageSource: ({ agentId }) => pluginRuntime.cachedAgentUsageWindows(agentId),
  });
  ambleRouting.coordinator.withLiveUsage({
    connections: () => usageResets.liveConnections(),
    read: (connectionId) => usageResets.liveUsage(connectionId),
  });
  const imageInput = await createHostImageInputStaging(config.paseoHome, logger);
  // Assigned once the preview entitlement exists; unassigned reads as Free.
  let connectionHostTier: (() => string | null) | null = null;
  const planRecord = await createPlanRecord({
    paseoHome: config.paseoHome,
    onChange: () => wsServer?.refreshServerInfo(),
  });
  const planIncludesConnections = () => planRecord.included();
  const agentManager: AgentManager = new AgentManager({
    connectionsPlanCheck: planIncludesConnections,
    spendRefusal: async (agentId) => {
      const limitUsd = daemonConfigStore.get().monthlyApiLimitUsd;
      if (typeof limitUsd !== "number" || (await ambleGatesOff(agentId))) return null;
      return monthlySpendRefusal({
        home: config.paseoHome,
        limitUsd,
        warn: (err, message) => logger.warn({ err }, message),
      });
    },
    imageInputStaging: imageInput.owner,
    agentOwnerCheck: createAgentOwnerCheck(remoteOwner.access),
    agentProtections: () => currentAgentProtections(config.paseoHome),
    connectedAccountsCheck: (owner) =>
      owner.kind !== "device" || remoteOwner.access.allowsConnectedAccounts(owner.principalId),
    idleRuntimeSettings: () => daemonConfigStore.get(),
    idleRuntimeHasExternalWork: (agent) => !chatUnloadWork || chatUnloadWork.hasWork(agent),
    deferGoalContinuation: (agentId) => contextHandoff?.isTransitioning(agentId) ?? false,
    idleRuntimeScheduleGuard: (agentId) =>
      chatUnloadWork?.scheduleGuard(agentId) ?? Promise.resolve(() => false),
    onTimelineSnapshot: agentHistoryCacheRuntime.onTimelineSnapshot,
    onTimelineInvalidated: agentHistoryCacheRuntime.onTimelineInvalidated,
    sentAttachmentArchive: new SentAttachmentArchive(
      path.join(config.paseoHome, "sent-attachments"),
    ),
    readUploadedImage: async (uploadedImage) =>
      (await readUploadedImageFile({ paseoHome: config.paseoHome, uploadedImage })).bytes.toString(
        "base64",
      ),
    pluginLifecycle: pluginRuntime,
    pluginSessions: pluginRuntime,
    clients: initialAgentManagerState.clients,
    providerDefinitions: initialAgentManagerState.providerDefinitions,
    registry: agentStorage,
    ambleRouting: ambleRouting.coordinator.withAccounts(credentialPool.runtime),
    usageResets,
    credentialPoolBridge: credentialPool.runtime,
    timeline,
    appendSystemPrompt: config.appendSystemPrompt,
    autoCompactAtPercent: () => daemonConfigStore.get().autoCompactAtPercent ?? 0,
    defaultSystemPromptEnabled: config.defaultSystemPrompt,
    browserToolsOffered: () => daemonConfigStore.get().browserTools.enabled,
    onWorkspaceStateMayHaveChanged: ({ cwd }) => {
      workspaceGitService.onWorkspaceStateMayHaveChanged(cwd);
    },
    onAgentClosedOrArchived: (agentId) => agentTerminals.disposeForAgent(agentId, terminalManager),
    mcpTokenRegistry: agentMcpTokens,
    agentProcesses,
    hasActiveVoiceTools,
    resolvePaseoToolPolicy: (provider) =>
      resolvePaseoToolPolicy(provider, daemonConfigStore.get().providers),
    agentAssists: {
      preferences: createBusyBehaviorFileStore(
        path.join(config.paseoHome, "preferences", "busy-behavior.json"),
      ),
      source: (principalId) =>
        createConfiguredSourceWorker({
          providers: providerSnapshotManager,
          store: daemonConfigStore,
          // Developer sessions are retired: every principal is an Owner.
          owner: () => true,
          assertAuthorized: () => {
            assertCloudNewWork();
            if (
              principalId &&
              !remoteOwner.access
                .requirePrincipal(principalId)
                .permissions.includes("workspace.write")
            )
              throw new Error("AGENT_GOAL_UNAVAILABLE");
          },
        }),
    },
    authorizeManagedGoal: (agent, principalId) =>
      authorizeManagedGoal(
        { ...toStoredAgentRecord(agent), restartRecovery: { principalId } },
        {
          workspaces: workspaceRegistry,
          projects: projectRegistry,
          principal: (id) => remoteOwner.access.requirePrincipal(id),
          // Model lending is Developer-only and retired; Owner sessions hold every model.
          allowsModel: () => true,
          isRemoteProvider: (provider) => agentManager.isRemoteModelProvider(provider),
        },
        () => agentManager.getAgent(agent.id),
      ),
    resolveWorkspaceProjectResourceApproval: async (workspaceId, cwd) => {
      const workspace = await workspaceRegistry.get(workspaceId);
      return (
        workspace !== null &&
        workspace.archivedAt === null &&
        workspace.untrustedSource === undefined &&
        createRealpathAwarePathMatcher(workspace.cwd)(cwd)
      );
    },
    logger,
  });
  const runningAgentCwdById = new Map<string, string>();
  const unsubscribeRunningAgentInvalidation = agentManager.subscribe((event) => {
    if (event.type === "agent_removed") {
      const previousCwd = runningAgentCwdById.get(event.agentId);
      runningAgentCwdById.delete(event.agentId);
      if (previousCwd) {
        workspaceGitService.markUnwatchedStateStale(previousCwd);
      }
      return;
    }
    if (event.type !== "agent_state" || event.agent.internal) {
      return;
    }
    const previousCwd = runningAgentCwdById.get(event.agent.id);
    if (event.agent.lifecycle === "running") {
      runningAgentCwdById.set(event.agent.id, event.agent.cwd);
      return;
    }
    if (previousCwd) {
      runningAgentCwdById.delete(event.agent.id);
      workspaceGitService.markUnwatchedStateStale(previousCwd);
    }
  });
  requestTrust = new HostRequestTrust({
    messages: async (agentId) => {
      const page = await agentManager.fetchTimeline(agentId, { direction: "tail", limit: 200 });
      return page.rows.flatMap((row) =>
        row.item.type === "user_message" && !/^\s*<(paseo|amble|lyre)-/.test(row.item.text)
          ? [{ text: row.item.text, at: row.timestamp }]
          : [],
      );
    },
    model: (agentId) => {
      const agent = agentManager.getAgent(agentId);
      const model = agent?.config.model ?? agent?.runtimeInfo?.model;
      return agent && !agent.internal && model ? { provider: agent.provider, model } : null;
    },
    complete: async ({ provider, model, system, user, signal }) => {
      const result = await completeSourceInference(
        {
          provider,
          model,
          signal,
          input: {
            tools: [],
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
          },
        },
        createConfiguredSourceWorker({
          providers: providerSnapshotManager,
          store: daemonConfigStore,
          owner: () => true,
          assertAuthorized: () => assertCloudNewWork(),
        }),
      );
      if (result.toolCalls?.length || !result.text) throw new Error("REQUEST_TRUST_NO_ANSWER");
      return result.text;
    },
  });
  const proactivitySettings = new ProactivitySettingsStore(config.paseoHome);
  const proactiveNudges = new ProactiveNudges({
    home: config.paseoHome,
    appendNotification: async (agentId, title, body, nudgeId) => {
      await agentManager.appendTimelineItem(agentId, {
        type: "notification",
        level: "info",
        message: `Nudge: ${title}\n${body}`,
        nudgeId,
      });
    },
    appendLookRow: async (agentId, nudgeId) => {
      await agentManager.appendTimelineItem(agentId, {
        type: "notification",
        level: "info",
        message: "From a background look.",
        nudgeId,
      });
    },
    quietHours: () => wsServer?.quietHours() ?? null,
    chatGone: async (agentId) => {
      const record = await agentStorage.get(agentId);
      return !record || Boolean(record.archivedAt);
    },
    warn: (err, message) => logger.warn({ err }, message),
  });
  agentManager.subscribe(
    (event) => {
      if (
        event.type === "agent_stream" &&
        event.event.type === "timeline" &&
        event.event.item.type === "user_message" &&
        !/^\s*<(paseo|amble|lyre)-/.test(event.event.item.text)
      )
        void proactiveNudges
          .personSpoke(event.agentId, event.event.item.text)
          .catch((error: unknown) =>
            logger.warn({ err: error, agentId: event.agentId }, "Failed to record nudge reply"),
          );
    },
    { replayState: false },
  );
  mountTurnAftercare({ agentManager, daemonConfigStore, providerSnapshotManager, logger });
  const finishedSubagentCleanup = new FinishedSubagentCleanup({
    manager: agentManager,
    enabled: () => daemonConfigStore.get().autoArchiveFinishedSubagents === true,
    report: (agentId) =>
      logger.warn({ agentId, code: "SUBAGENT_AUTO_ARCHIVE_FAILED" }, "Subagent was not archived"),
  });
  const agUiHost = createAgUiHost({
    paseoHome: config.paseoHome,
    logger,
    onChange: () => syncPluginProviders(),
  });
  const syncPluginProviders = () => {
    agentManager.updateProviderRegistry(
      providerSnapshotManager.replacePluginProviders([
        ...pluginRuntime.getProviderRegistrations(),
        ...agUiHost.registrations(),
      ]),
    );
  };
  const forgetWhatCredentialsProduced = (providers: readonly AgentProvider[]) => {
    for (const provider of providers) agentManager.invalidateProviderAvailability(provider);
  };
  const unsubscribeInstanceSecrets = providerSnapshotManager.onInstanceSecretsChanged(
    forgetWhatCredentialsProduced,
  );
  const unsubscribePluginProviders =
    pluginRuntime.subscribeProviderRegistrations(syncPluginProviders);
  const unsubscribeObservedUsage = agentManager.onUsageObserved((agentId, observation) =>
    pluginRuntime.observeUsage(agentId, observation),
  );

  const detachAgentStoragePersistence = attachAgentStoragePersistence(
    logger,
    agentManager,
    agentStorage,
  );
  await agentStorage.initialize();
  const restartRecovery = createRestartRecovery({
    storage: agentStorage,
    settings: () => ({
      enabled: daemonConfigStore.get().resumeOnStartup !== false,
      prompt: daemonConfigStore.get().resumePrompt ?? DEFAULT_RESUME_PROMPT,
    }),
    // COMPAT(amble): Amble's AgentRestartRecovery owns unfinished turns it can resume.
    claimed: (record) => isRestartRecoveryPending(record),
    ownerEligible: createAgentOwnerCheck(remoteOwner.access),
    eligible: async (record) =>
      !record.workspaceId || !(await workspaceRegistry?.get(record.workspaceId))?.archivedAt,
    dispatch: (agentId, prompt) => {
      if (!wsServer) throw new Error("Daemon is not accepting agent messages");
      return sendPromptToAgent({
        agentMessages: wsServer.agentMessages,
        agentId,
        prompt,
        agentManager,
        agentStorage,
        logger,
        unarchive: false,
        resumesTurn: true,
        // Marks the turn, so another restart during it does not resume it again.
        runOptions: { isRestartRecovery: true },
      });
    },
    report: (agentId, err) => logger.error({ agentId, err }, "Agent restart recovery failed"),
  });
  // Read before restart recovery closes running records: a cut-off turn still belongs in the
  // notice and in the Bots folder move guard.
  const atWorkRecords = (await agentStorage.listAll()).filter(
    (record) =>
      !record.archivedAt &&
      (record.lastStatus === "running" || record.lastStatus === "initializing"),
  );
  const atWorkWhenStopped = new Set(atWorkRecords.map((record) => record.id));
  const restartRecoveryNotice =
    atWorkRecords.length > 0
      ? {
          recoveredAt: new Date().toISOString(),
          total: atWorkRecords.length,
          agents: atWorkRecords.slice(0, 20).map((record) => ({
            id: record.id,
            title: (record.title ?? "").trim().slice(0, 300),
          })),
        }
      : undefined;
  await restartRecovery.prepareStartup();
  logger.info({ elapsed: elapsed() }, "Agent storage initialized");
  await bootstrapWorkspaceRegistries({
    serverId,
    paseoHome: config.paseoHome,
    agentStorage,
    projectRegistry,
    workspaceRegistry,
    workspaceGitService,
    logger,
  });
  await nameBotsHomeProjectsAtStartup(config.paseoHome, projectRegistry, logger);
  await moveBotFoldersAtStartup({
    paseoHome: config.paseoHome,
    agentStoragePath: config.agentStoragePath,
    agentsAtWork: atWorkWhenStopped,
    openTerminalFolders: () => terminalManager.listDirectories(),
    agentStorage,
    workspaceRegistry,
    projectRegistry,
    providerOverrides: config.providerOverrides,
    logger,
  });
  await workspaceLabelService.initialize();
  logger.info({ elapsed: elapsed() }, "Workspace registries bootstrapped");
  const teardownArchivedWorkspaceRuntime = (workspaceId: string): void => {
    void closeWorkspaceServiceTunnels(tunnelManager, workspaceId);
    scriptRuntimeStore.removeForWorkspace(workspaceId);
    releaseWorkspaceServicePortPlan(workspaceId);
  };
  const workspaceReconciliation = new WorkspaceReconciliationService({
    serverId,
    paseoHome: config.paseoHome,
    projectRegistry,
    workspaceRegistry,
    logger,
    workspaceGitService: reconciliationCheckoutsFor(dependencies, workspaceGitService),
    onProjectUpdate: (update) => wsServer?.publishProjectUpdate(update),
    onWorkspaceArchived: teardownArchivedWorkspaceRuntime,
    onWorkspacesChanged: async (workspaceIds) => {
      await fanOutReconciledWorkspaceUpdates({
        sessions: wsServer?.listSessions() ?? [],
        workspaceIds,
        logger,
      });
    },
  });
  // Its pass runs Git in project directories and writes the registries, so both teardown paths
  // wait for it before they close the database and hand those directories back.
  let reconciliationDisposal: Promise<void> | null = null;
  const disposeWorkspaceReconciliation = () =>
    (reconciliationDisposal ??= withTimeout({
      promise: workspaceReconciliation.dispose(),
      timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
      label: "finish workspace reconciliation",
    }).catch((error) =>
      logger.warn({ err: error }, "Workspace reconciliation did not finish before shutdown"),
    ));
  await workspaceReconciliation.start();
  void workspaceReconciliation.reconcileNow().catch((error) => {
    logger.warn({ err: error }, "Initial workspace reconciliation failed");
  });
  const checkoutDiffManager = new CheckoutDiffManager({
    logger,
    paseoHome: config.paseoHome,
    workspaceGitService,
    workspaceRuntimeStore,
  });
  const hasSkippedWorkspaceRecordsExternal = () => workspaceRegistry.hasSkippedRecords();
  const archiveWorkspaceRecordExternal = async (
    workspaceId: string,
    context?: WorkspaceArchiveContext,
    archivedAt?: string,
  ) => {
    const existingWorkspace = await archivePersistedWorkspaceRecord({
      workspaceId,
      workspaceRegistry,
      context,
      archivedAt,
    });
    if (!existingWorkspace || existingWorkspace.archivedAt) return;
    teardownArchivedWorkspaceRuntime(workspaceId);
  };
  // external path→workspace adapter, not ownership: archive-by-path requests that
  // arrive with a worktree path and no workspaceId (old clients / CLI).
  const findWorkspaceIdForCwdExternal = async (cwd: string): Promise<string | null> => {
    // Explicit archive administration must prefer an archived exact match to an active ancestor.
    return resolveWorkspaceIdForPath(cwd, await workspaceRegistry.listAll());
  };
  const ensureWorkspaceForCreateExternal = async (
    cwd: string,
    firstAgentContext?: FirstAgentContext,
    context?: { background?: boolean; callerWorkspaceId?: string },
  ): Promise<string> => {
    const workspace = await workspaceProvisioning.createWorkspaceForDirectory(
      cwd,
      resolveFirstAgentPromptTitle(firstAgentContext),
      undefined,
      context,
    );
    if (firstAgentContext) {
      workspaceAutoName.scheduleForDirectory({
        workspaceId: workspace.workspaceId,
        cwd: workspace.cwd,
        firstAgentContext,
      });
    }
    return workspace.workspaceId;
  };
  const listActiveWorkspacesExternal = async (): Promise<ActiveWorkspaceRef[]> => {
    const workspaces = await workspaceRegistry.listActive();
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
  };
  const markWorkspaceArchiving = (workspaceIds: Iterable<string>, archivingAt: string) =>
    workspaceArchiveOperations.markArchiving(workspaceIds, archivingAt);
  const clearWorkspaceArchiving = (workspaceIds: Iterable<string>) =>
    workspaceArchiveOperations.clearArchiving(workspaceIds);
  const emitWorkspaceUpdatesExternal = async (workspaceIds: Iterable<string>) => {
    await wsServer?.publishWorkspaceUpdates(workspaceIds);
  };
  const ensureWorkspaceForCreateAndBroadcastExternal = async (
    cwd: string,
    firstAgentContext?: FirstAgentContext,
    context?: { background?: boolean; callerWorkspaceId?: string },
  ): Promise<string> => {
    const workspaceId = await ensureWorkspaceForCreateExternal(cwd, firstAgentContext, context);
    await emitWorkspaceUpdatesExternal([workspaceId]);
    return workspaceId;
  };
  const emitWorkspaceUpdateForCwdExternal = async (cwd: string) => {
    const workspaceIds = workspaceIdsOnCheckout(await workspaceRegistry.listActive(), cwd);
    await emitWorkspaceUpdatesExternal(workspaceIds);
  };
  const emitExternalSessionMessage = (message: SessionOutboundMessage) => {
    wsServer?.broadcast(wrapSessionMessage(message));
  };
  // Set only by the preview-test launcher. It mounts the bounded sample session below and
  // keeps the fixture backend away from model-generated workspace names and titles.
  const previewTestSecretFile = readAmbleEnv(process.env, "PREVIEW_TEST_BRIDGE_SECRET_FILE");
  let closePreviewTestSession: (() => void) | undefined;
  let closeLocalPreviews: (() => void) | undefined;
  let closeOwnerLocalPreviews: (() => void) | undefined;
  const workspaceAutoName = new WorkspaceAutoName({
    ...(previewTestSecretFile
      ? { generateWorkspaceName: async () => null, generateConversationTitle: async () => null }
      : {}),
    agentManager,
    workspaceRegistry,
    workspaceGitService,
    projectConfigStore,
    providerSnapshotManager,
    readDaemonConfig: () => ({ metadataGeneration: daemonConfigStore.get().metadataGeneration }),
    gitMutation: createGitMutationService({
      workspaceGitService,
      logger,
    }),
    emitWorkspaceUpdateForCwd: emitWorkspaceUpdateForCwdExternal,
    emitWorkspaceUpdateForWorkspaceId: async (workspaceId) => {
      await emitWorkspaceUpdatesExternal([workspaceId]);
    },
    logger,
  });

  // Every daemon and session archive caller builds its WorkspaceArchive here, so plugin
  // `workspace.archive.before` checks apply to the app, CLI, MCP, schedules and auto-archive alike.
  const pluginWorkspaceArchiveCheck = createPluginWorkspaceArchiveCheck({
    plugins: pluginRuntime,
    getWorkspace: (workspaceIdToCheck) => workspaceRegistry.get(workspaceIdToCheck),
  });
  const workspaceArchiveFactory: WorkspaceArchiveFactory = (archiveDeps) =>
    createWorkspaceArchive(archiveDeps, { extraChecks: [pluginWorkspaceArchiveCheck] });
  const buildDaemonWorkspaceArchiveDependencies = (
    overrides: Partial<ArchiveDependencies> = {},
  ): ArchiveDependencies => ({
    lifecycle: pluginRuntime,
    paseoHome: config.paseoHome,
    paseoWorktreesBaseRoot: config.worktreesRoot,
    worktreeManagers: pluginRuntime,
    workspaceArchiveOperations,
    github,
    workspaceGitService,
    projectConfigStore,
    agentManager,
    agentStorage,
    findWorkspaceIdForCwd: findWorkspaceIdForCwdExternal,
    listActiveWorkspaces: listActiveWorkspacesExternal,
    hasSkippedWorkspaceRecords: hasSkippedWorkspaceRecordsExternal,
    getWorkspace: (workspaceIdToGet) => workspaceRegistry.get(workspaceIdToGet),
    archiveWorkspaceRecord: (workspaceIdToArchive, archivedAt) =>
      archiveWorkspaceRecordExternal(workspaceIdToArchive, undefined, archivedAt),
    emitWorkspaceUpdatesForWorkspaceIds: emitWorkspaceUpdatesExternal,
    markWorkspaceArchiving,
    clearWorkspaceArchiving,
    killTerminalsForWorkspace: (workspaceIdToKill) =>
      killTerminalsForWorkspace(
        { terminalManager, sessionLogger: overrides.sessionLogger ?? logger },
        workspaceIdToKill,
      ),
    stopWorkspaceSetup: (workspaceIdToStop) => workspaceSetupRuntime.stop(workspaceIdToStop),
    assertWorkspaceAutomationAllowed: (guardedWorkspaceId) =>
      assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, guardedWorkspaceId),
    isCheckoutUntrusted: (checkoutPath) => isCheckoutUntrusted(workspaceRegistry, checkoutPath),
    sessionLogger: logger,
    ...overrides,
  });
  const createDaemonWorkspaceArchive = (
    overrides?: Partial<ArchiveDependencies>,
  ): WorkspaceArchive =>
    workspaceArchiveFactory(buildDaemonWorkspaceArchiveDependencies(overrides));

  setupAutoArchiveOnMerge({
    lifecycle: pluginRuntime,
    paseoHome: config.paseoHome,
    paseoWorktreesBaseRoot: config.worktreesRoot,
    worktreeManagers: pluginRuntime,
    workspaceArchiveOperations,
    daemonConfigStore,
    workspaceGitService,
    projectConfigStore,
    github,
    agentManager,
    agentStorage,
    terminalManager,
    logger,
    findWorkspaceIdForCwd: findWorkspaceIdForCwdExternal,
    getWorkspace: (workspaceId) => workspaceRegistry.get(workspaceId),
    assertWorkspaceAutomationAllowed: (guardedWorkspaceId) =>
      assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, guardedWorkspaceId),
    isCheckoutUntrusted: (checkoutPath) => isCheckoutUntrusted(workspaceRegistry, checkoutPath),
    listActiveWorkspaces: listActiveWorkspacesExternal,
    hasSkippedWorkspaceRecords: hasSkippedWorkspaceRecordsExternal,
    getAutoArchivedChangeRequestUrl: async (workspaceId) =>
      (await workspaceRegistry.get(workspaceId))?.autoArchivedChangeRequestUrl ?? null,
    archiveWorkspaceRecord: archiveWorkspaceRecordExternal,
    markWorkspaceArchiving,
    clearWorkspaceArchiving,
    emitWorkspaceUpdatesForWorkspaceIds: emitWorkspaceUpdatesExternal,
    createWorkspaceArchive: createDaemonWorkspaceArchive,
  });

  const createAmbleWorktreeForTools = async (
    input: Parameters<typeof createPaseoWorktreeWorkflow>[1],
  ) => {
    return createPaseoWorktreeWorkflow(
      {
        lifecycle: pluginRuntime,
        paseoHome: config.paseoHome,
        worktreesRoot: config.worktreesRoot,
        createPaseoWorktree: async (workflowInput) => {
          return createRegisteredAmbleWorktree(workflowInput, {
            lifecycle: pluginRuntime,
            worktreeManagers: pluginRuntime,
            github,
            workspaceGitService,
            workspaceProvisioning,
          });
        },
        warmWorkspaceGitData: async (workspace) => {
          await Promise.all(
            wsServer
              ?.listSessions()
              .map((session) => session.warmWorkspaceGitDataForWorkspace(workspace)) ?? [],
          );
        },
        autoNameWorkspaceBranchForFirstAgent: (autoNameInput) =>
          workspaceAutoName.scheduleForWorktree(autoNameInput),
        emitWorkspaceUpdateForWorkspaceId: async (workspaceId) => {
          await emitWorkspaceUpdatesExternal([workspaceId]);
        },
        cacheWorkspaceSetupSnapshot: () => {},
        startWorkspaceSetup: (workspaceId, operation) =>
          workspaceSetupRuntime.start(workspaceId, operation),
        assertWorkspaceAutomationAllowed: (guardedWorkspaceId) =>
          assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, guardedWorkspaceId),
        emit: emitExternalSessionMessage,
        sessionLogger: logger,
        terminalManager,
        scriptRuntimeStore,
        serviceProxy,
        projectConfigStore,
        getDaemonTcpPort: () => (boundListenTarget?.type === "tcp" ? boundListenTarget.port : null),
        getDaemonTcpHost: () => (boundListenTarget?.type === "tcp" ? boundListenTarget.host : null),
        onScriptsChanged: null,
      },
      input,
    );
  };

  const createAgentCommandDependencies: CreateAgentCommandDependencies = {
    agentManager,
    agentStorage,
    logger,
    paseoHome: config.paseoHome,
    worktreesRoot: config.worktreesRoot,
    terminalManager,
    providerSnapshotManager,
    createPaseoWorktree: createAmbleWorktreeForTools,
    ensureWorkspaceForCreate: ensureWorkspaceForCreateAndBroadcastExternal,
  };
  const createAgent = (input: Parameters<typeof createAgentCommand>[1]) =>
    createAgentCommand(createAgentCommandDependencies, input);
  const archiveWorkspaceByIdExternal = async (
    workspaceId: string,
    requestId: string,
    options?: { actorAgentId?: string },
  ) => {
    const result = await createDaemonWorkspaceArchive().archive({
      scope: { kind: "workspace", workspaceId },
      ...(options?.actorAgentId ? { actorAgentId: options.actorAgentId } : {}),
      requestId,
    });
    if (result.status === "blocked") {
      throw new Error(formatArchiveWarningsSummary(result.warnings));
    }
    return result;
  };
  const hubAgentLifecycle = new CreateAgentLifecycleDispatch({
    paseoHome: config.paseoHome,
    worktreesRoot: config.worktreesRoot,
    agentManager,
    workspaceArchive: createDaemonWorkspaceArchive(),
    createPaseoWorktreeWorkflow: createAmbleWorktreeForTools,
    archiveAgentForClose: (agentId) =>
      archiveAgentCommand({ agentManager, agentStorage, logger }, agentId),
    emit: emitExternalSessionMessage,
    emitAgentRemove: async () => undefined,
    logger,
  });
  const hubRelationships = new HubRelationshipController({
    paseoHome: config.paseoHome,
    hostname: getHostName(),
    serverId,
    daemonKeyFingerprint: daemonKeyFingerprint(daemonKeyPair.publicKeyB64),
    logger,
    remote: dependencies.hubRelationshipRemote ?? new DirectHubRelationshipRemote(),
    clock: dependencies.hubRelationshipClock,
    retryPolicy: dependencies.hubRelationshipRetryPolicy,
    createDaemonId: dependencies.createHubDaemonId,
    attachSocket: async (socket, options) => {
      if (!wsServer) throw new Error("WebSocket server is not running");
      await wsServer.attachExternalSocket(
        socket,
        { transport: "hub", hubDaemonId: options.daemonId },
        {
          principalId: options.principalId,
          permissions: options.permissions,
          authMethod: "hub",
          hubExecutionAgents: options.agents,
        },
        options.sessionProtocol === "legacy"
          ? {
              type: "hello",
              clientId: `hub:${options.daemonId}`,
              clientType: "hub",
              protocolVersion: 1,
            }
          : undefined,
      );
    },
    updateAttachedPermissions: (principalId, permissions) => {
      if (!wsServer) throw new Error("WebSocket server is not running");
      wsServer.updatePrincipalPermissions(principalId, permissions);
    },
    createExecutionAgents: (daemonId) =>
      new DaemonExecutions({
        daemonId,
        agentManager,
        agentStorage,
        createAgent,
        interruptAgent: (agentId) =>
          cancelAgentRunCommand({ agentManager, agentStorage, logger }, agentId),
        archiveWorkspace: archiveWorkspaceByIdExternal,
        cleanupFailedCreate: (input) =>
          hubAgentLifecycle.cleanupCreatedWorktreeAfterFailedAgentCreate(input),
      }),
  });

  const createScheduleLocalWorkspaceExternal = async (input: {
    cwd: string;
    firstAgentContext: FirstAgentContext;
  }) => {
    const workspace = await workspaceProvisioning.createWorkspaceForDirectory(
      input.cwd,
      resolveFirstAgentPromptTitle(input.firstAgentContext),
      undefined,
      // A schedule/automation run created this directory, not a person.
      { origin: "automation-run", inheritWorktreeProject: true },
    );
    workspaceAutoName.scheduleForDirectory({
      workspaceId: workspace.workspaceId,
      cwd: workspace.cwd,
      firstAgentContext: input.firstAgentContext,
    });
    await emitWorkspaceUpdatesExternal([workspace.workspaceId]);
    return workspace;
  };
  const createScheduleAmbleWorktreeExternal = async (input: {
    cwd: string;
    firstAgentContext: FirstAgentContext;
  }) => {
    const result = await createAmbleWorktreeForTools({
      cwd: input.cwd,
      firstAgentContext: input.firstAgentContext,
      // A schedule/automation run created this worktree, not a person.
      origin: "automation-run",
    });
    await emitWorkspaceUpdatesExternal([result.workspace.workspaceId]);
    return result;
  };
  const archiveScheduleWorkspaceExternal = async (workspaceId: string) => {
    const result = await createDaemonWorkspaceArchive().archive({
      scope: { kind: "workspace", workspaceId },
      requestId: "schedule-run-finish",
    });
    if (result.status === "blocked") {
      logger.warn(
        { workspaceId, warnings: result.warnings },
        "Scheduled run workspace stayed active because archive checks returned warnings",
      );
      return "blocked" as const;
    }
    return "archived" as const;
  };
  const botRunTarget = createBotRunTargetService({
    // COMPAT(botRunTarget): a Cloud host is the Cloud computer, so Cloud placement runs here.
    isCloudHost: Boolean(process.env.LYRE_CLOUD_COMPUTER_ID),
    approvals: {
      hasPending: async (agentId) =>
        (agentManager.getAgent(agentId)?.pendingPermissions.size ?? 0) > 0,
    },
    notify: {
      notice: async (notice) => {
        // Saved run history always records the skip; this adds the visible conversation notice.
        try {
          await agentManager.appendTimelineItem(notice.agentId, {
            type: "notification",
            level: "warning",
            message: notice.message,
          });
        } catch (error) {
          logger.warn(
            { err: error, code: "BOT_RUN_TARGET_NOTICE_UNAVAILABLE" },
            "Bot run target notice could not be added to the conversation",
          );
        }
      },
    },
  });
  const scheduleService = new ScheduleService({
    paseoHome: config.paseoHome,
    logger,
    agentManager,
    agentStorage,
    createAgent,
    createDirectoryWorkspace: createScheduleLocalWorkspaceExternal,
    createPaseoWorktreeWorkspace: createScheduleAmbleWorktreeExternal,
    archiveWorkspace: archiveScheduleWorkspaceExternal,
    runTarget: botRunTarget,
    recordRunReceipt: createHostScheduleReceiptWriter({
      agentManager,
      agentStorage,
      workspaces: workspaceRegistry,
      projects: projectRegistry,
      access: remoteOwner.access,
    }),
    admitDueRun: (schedule) => autoRestart.service.admitDueRun(schedule),
    continuationAttachment: (schedule, scheduledFor) =>
      autoRestart.service.continuationAttachment(schedule, scheduledFor),
    resolveReset: (input) => usageResets.resolve(input),
    resolveModelRetirement: async (provider, model) =>
      resolveModelRetirement(
        await providerSnapshotManager.listModels({ provider, wait: false }),
        model,
      ),
  });
  const autoRestart = createAutoRestart({
    home: config.paseoHome,
    schedules: scheduleService,
    agentManager,
    agentStorage,
    routing: ambleRouting.coordinator,
    config: daemonConfigStore,
    logger,
  });
  agentManager.setAutoRestart(autoRestart.service);
  scheduleWebhooks = new ScheduleWebhookService({
    ...createScheduleWebhookStore(path.join(config.paseoHome, "schedule-webhooks", "state.json")),
    inspect: (id) => scheduleService.inspect(id),
    run: (id, authorize, eventContext) =>
      scheduleService.runOnce(id, authorize, "webhook", eventContext),
  });
  app.use("/api/schedule-webhooks", createScheduleWebhookOwnerRoutes(scheduleWebhooks));
  const channelProviderDefinition = (provider: string) =>
    agentProviderRuntime.snapshotManager.getAgentManagerProviderState().providerDefinitions[
      provider
    ];
  // ADR-0350: a connection that names a Bot goes to that Bot; every other one is unchanged.
  const channelBotTarget = composeChannelBotTarget({
    base: createChannelAgentExecutionAdapter({
      agentManager,
      projects: projectRegistry,
      workspaces: workspaceRegistry,
      provisioning: workspaceProvisioning,
      paseoHome: config.paseoHome,
      providerDefinition: channelProviderDefinition,
    }),
    agentManager,
    providerDefinition: channelProviderDefinition,
  });
  const channelExecution = channelBotTarget.execution;
  const senderSchedules = createSenderScheduleGuard({
    directory: path.join(config.paseoHome, "channel-agent"),
    schedules: scheduleService,
    agents: agentStorage,
    onDiagnostic: (code) => logger.warn({ code }, "Chat sender schedules"),
  });
  // Standing intents: local storage and keyword matching only, in the chat-agent directory.
  const standingIntentStore = createStandingIntentStore({
    directory: path.join(config.paseoHome, "channel-agent"),
  });
  const standingIntentHost = createStandingIntentHost({
    store: standingIntentStore,
    onDiagnostic: (code) => logger.warn({ code }, "Standing intents"),
  });
  agentManager.setStandingIntents(standingIntentHost);
  let ingestConnectorEvent:
    | ((event: {
        platform: string;
        messageId?: string;
        senderId?: string;
        chatId?: string;
        threadId?: string;
        text: string;
      }) => Promise<unknown>)
    | undefined;
  channelAgentService = createChannelAgentService({
    senderSchedules,
    standingIntents: standingIntentHost,
    prompts: channelPromptBroker,
    directory: path.join(config.paseoHome, "channel-agent"),
    execution: channelExecution,
    transportFactory: createChatPlatformTransportFactory(),
    onDiagnostic: (code) => logger.warn({ code }, "Channel integration requires attention"),
    onAdmittedMessage: (message) => {
      void ingestConnectorEvent?.({
        platform: message.platform,
        messageId: message.eventId,
        senderId: message.userId,
        chatId: message.channelId,
        threadId: message.threadId,
        text: message.text,
      }).catch(() => undefined);
    },
    requestRestart: lifecycleRestartRequester(config.onLifecycleIntent, randomUUID, logger),
  });
  a2aService = createA2AService({
    directory: path.join(config.paseoHome, "a2a"),
    execution: channelExecution,
    defaultProvider: DEFAULT_A2A_PROVIDER,
    routePath: "/api/a2a",
    onDiagnostic: (code) => logger.warn({ code }, "A2A requires attention"),
  });
  externalBotsService = new ExternalConnectorService({
    directory: path.join(config.paseoHome, "external-bots"),
    logger,
    localAccess: createConnectorLocalAccess({
      service: () => externalBotsService,
      getDaemonAddress: () => (boundListenTarget?.type === "tcp" ? boundListenTarget : null),
      logger,
    }),
    tunnel: createConnectorTunnel({
      tunnels: tunnelManager,
      handler: createConnectorListenerApp(() => externalBotsService),
      logger,
    }),
    onQuestion: (question) =>
      logger.info(
        { questionId: question.id, botId: question.botId },
        "External Bot question needs the person",
      ),
  });
  const changeRequestWatches = createChangeRequestWatches({
    router: createChangeRequestRouter({ forgeResolver }),
    backgroundWork: agentManager,
    paseoHome: config.paseoHome,
    logger,
    isActive: async (agentId) => {
      const record = await agentStorage.get(agentId);
      return record ? !record.archivedAt : Boolean(agentManager.getAgent(agentId));
    },
    messages: () => {
      if (!wsServer) throw new Error("Daemon is not accepting agent messages");
      return wsServer.agentMessages;
    },
    receipts: () => {
      if (!wsServer) throw new Error("Daemon is not accepting agent messages");
      return wsServer.messageReceipts;
    },
  });

  agentManager.setArchivedQueueBoundary({
    pendingIds: (agentId) => wsServer?.agentMessages.pendingMessageIds(agentId) ?? [],
    pendingSources: (agentId) => wsServer?.agentMessages.pendingMessageSources(agentId) ?? [],
    clearArchived: async (agentId, options) => {
      if (!wsServer) return { cleared: false, unclearedIds: [] };
      try {
        await wsServer.agentMessages.clearRecipient(agentId, "archived", options);
        return { cleared: true };
      } catch (err) {
        logger.warn({ err, agentId }, "Could not clear archived agent's queue");
        return {
          cleared: false,
          unclearedIds: wsServer.agentMessages.unclearedMessageIds(agentId),
        };
      }
    },
  });

  startScratchCleanup({
    agents: agentManager,
    directory: path.join(config.paseoHome, "scratch-cleanup"),
    enabled: () => daemonConfigStore.get().cleanUpAgentScratchFiles === true,
    logger,
  });
  // Bound once the prompts exist, further down.
  let hostPromptAccess: HostPromptAnswers["access"] | null = null;
  const agentSubscriptions = createAgentSubscriptions({
    hostPrompt: async (subscriber, target, requestId) =>
      agentManager.hasSitePrompt(target, requestId)
        ? ((await hostPromptAccess?.(subscriber, target, requestId)) ?? "owner-only")
        : undefined,
    store: createSqliteAgentSubscriptionStore(database),
    serverId,
    // Imports the finish notices an earlier build saved in finish-subscriptions.json.
    paseoHome: config.paseoHome,
    replyDelivery: () => daemonConfigStore.get().agentReplyDelivery ?? "always-steer",
    logger,
    checkReceipts: async (agentId) => {
      const child = agentManager.getAgent(agentId);
      if (!child) return null;
      const rows = await agentManager.getTimeline(agentId);
      const receipts = buildCheckReceipts(rows, currentTurnStart(rows));
      if (!receipts) return null;
      // Two children of one parent in one workspace: no check judged the files as both left them.
      const parentId = getParentAgentIdFromLabels(child.labels);
      const shared =
        parentId !== null &&
        agentManager
          .listAgents()
          .some(
            (other) =>
              other.id !== agentId &&
              other.cwd === child.cwd &&
              getParentAgentIdFromLabels(other.labels) === parentId,
          );
      return shared ? markSharedWorkspace(receipts) : receipts;
    },
    messages: () => {
      if (!wsServer) throw new Error("Daemon is not accepting agent messages");
      return wsServer.agentMessages;
    },
    callerIsActive: async (agentId) => {
      const record = await agentStorage.get(agentId);
      return record ? !record.archivedAt : Boolean(agentManager.getAgent(agentId));
    },
    ...createSubscriptionObservation({
      agentManager,
      agentStorage,
      waitForResume: restartRecovery.waitForResume,
      serverId,
      logger,
      holdPermissionNotices: () => pluginRuntime.hasHook("agent.permission.before"),
      messages: () => {
        if (!wsServer) throw new Error("Daemon is not accepting agent messages");
        return wsServer.agentMessages;
      },
      hosts: () => {
        if (!wsServer) throw new Error("Daemon is not accepting host operations");
        return wsServer.toolHosts(OWNER_PERMISSIONS);
      },
    }),
  });

  agentManager.setAwaitedAgents(agentSubscriptions);
  agentManager.setAgentDetachedCallback(async (agentId) => {
    await agentSubscriptions
      .onAgentDetached(agentId)
      .catch((err) =>
        logger.warn({ err, agentId }, "Could not remove parent-bound subscriptions on detach"),
      );
  });

  agentManager.setAgentArchivedCallback(async (agentId, context) => {
    wsServer?.agentQueue.evict({ agentId });
    wsServer?.evictAgentNotificationState(agentId);
    await agentSubscriptions
      .onAgentClosed({
        agentId,
        reason: "archived",
        actorAgentId: context?.actorAgentId,
        title: context?.title,
        wasActive: context?.wasActive ?? false,
        hasQueuedMessageFrom: context?.hasQueuedMessageFrom,
      })
      .catch((err) =>
        logger.warn({ err, agentId }, "Could not update agent subscriptions on archive"),
      );
    await changeRequestWatches
      .archive(agentId)
      .catch((err) =>
        logger.warn({ err, agentId }, "Could not remove archived agent's change request watches"),
      );
    try {
      await scheduleService.completeForAgent(agentId);
    } catch (error) {
      logger.warn({ err: error, agentId }, "Failed to complete schedules for archived agent");
    }
  });
  logger.info({ elapsed: elapsed() }, "Schedule service recovered");
  logger.info({ elapsed: elapsed() }, "Loading persisted agent registry");
  // Startup loads persisted agent history once before restoring the registry.
  const persistedRecords = await agentStorage.listAll();
  logger.info(
    { elapsed: elapsed() },
    `Agent registry loaded (${persistedRecords.length} record${
      persistedRecords.length === 1 ? "" : "s"
    }); agents will initialize on demand`,
  );
  logger.info(
    "Voice mode configured for agent-scoped resume flow (no dedicated voice assistant provider)",
  );
  logger.info({ elapsed: elapsed() }, "Preparing voice and MCP runtime");

  /** A deleted agent's queue and subscriptions go with it, awaited before delete teardown releases its guard. */
  function connectAgentMessageLifecycle(
    agentMessages: AgentMessageDelivery,
    agentQueue: AgentQueueBackend,
    onAgentRemoved?: (agentId: string) => void,
  ): void {
    agentManager.setAgentRemovedCallback(async (agentId, context) => {
      await agentMessages
        .clearRecipient(
          agentId,
          "deleted",
          context?.title !== undefined ? { recipientTitle: context.title } : undefined,
        )
        .catch((err) => logger.warn({ err, agentId }, "Could not clear deleted agent's queue"));
      await agentSubscriptions
        .onAgentClosed({
          agentId,
          reason: "deleted",
          title: context?.title,
          wasActive: context?.wasActive ?? false,
          hasQueuedMessageFrom: context?.hasQueuedMessageFrom,
        })
        .catch((err) =>
          logger.warn({ err, agentId }, "Could not update agent subscriptions on delete"),
        );
      agentQueue.evict({ agentId });
      onAgentRemoved?.(agentId);
    });
    agentMessages.onWithdrawn(
      async ({
        recipientId,
        recipientTitle,
        id,
        reason,
        source,
        actorAgentId,
        alreadyAnnounced,
      }) => {
        // A withdrawn message was not dropped by its recipient closing, so there is no notice.
        if (reason === "withdrawn" || alreadyAnnounced) return;
        await agentSubscriptions.onQueuedMessageDropped({
          recipientId,
          ...(recipientTitle !== undefined ? { title: recipientTitle } : {}),
          messageId: id,
          reason,
          source,
          actorAgentId,
        });
      },
    );
  }

  const idleRuntimeCleanup = createIdleRuntimeCleanup({
    enabled: daemonConfigStore.get().idleRuntimeCleanup !== false,
    runtimes: () => agentManager.getRuntimeCleanupCandidates(),
    isProtected: (agentId) =>
      agentSubscriptions.hasPendingForCaller(agentId) ||
      (wsServer?.agentMessages.hasPending(agentId) ?? false),
    logger,
  });

  const unsubscribeIdleRuntimeCleanup = connectIdleRuntimeCleanupConfig(
    daemonConfigStore,
    idleRuntimeCleanup,
  );

  // Lets anyone holding a link read and message one chat (ADR-0385). It has its own
  // store and connection door and grants nothing in pairing or preview access.
  // Bots are composed further down; sharing asks them once they can answer.
  const shareBotChats = createDeferredBotChatCheck();
  const workspaceShare = createWorkspaceShareService({
    store: createShareStore(path.join(config.paseoHome, "workspace-share")),
    host: createWorkspaceShareHost({
      agentManager,
      agentStorage,
      workspaces: workspaceRegistry,
      botChat: shareBotChats.check,
      isOwnerPrincipal: ownerPrincipals(remoteOwner.access),
      // The preview entitlement is composed below; these run only for owner and guest requests.
      paid: () => isPaidTier(connectionHostTier?.() ?? "free"),
      computerName: () =>
        resolveDaemonHostDisplayName(undefined, daemonConfigStore.get().displayName),
      routes: () => {
        const relay = ownerRelayOffer();
        const lan = ownerLanOffer();
        return { ...(relay ? { relay } : {}), ...(lan ? { lan } : {}) };
      },
      logger,
    }),
    logger,
  });
  agentManager.setWorkspaceShareAuthority(workspaceShare);
  remoteOwner.setWorkspaceShareDoor(createWorkspaceShareDoor({ service: workspaceShare }));
  // Teammates reach only what the owner switched on for them (ADR-0420).
  const teamAccess = composeTeamMemberAccess({
    pairings,
    hostId: serverId,
    daemonPublicKeyB64: daemonKeyPair.publicKeyB64,
    ...createBootstrapTeamVerification(config, verifyAccountSession),
    ports: {
      chats: () => agentStorage.listActive(),
      workspaceProject: async (workspaceId) => {
        const workspace = await workspaceRegistry.get(workspaceId);
        const project = workspace?.projectId
          ? await projectRegistry.get(workspace.projectId)
          : null;
        return project ? { projectId: project.projectId, projectName: project.displayName } : null;
      },
      shares: workspaceShare,
      routes: () => {
        const relay = ownerRelayOffer();
        const lan = ownerLanOffer();
        return { ...(relay ? { relay } : {}), ...(lan ? { lan } : {}) };
      },
      computerName: () =>
        resolveDaemonHostDisplayName(undefined, daemonConfigStore.get().displayName) ?? "Computer",
    },
  });
  remoteOwner.setTeamMemberDoor(teamAccess.door);
  const retireAccountOwners = accountOwnerChange.current;
  accountOwnerChange.current = (accountId) => {
    // Signing out of this computer, or into another account, stops sharing it with a Team.
    try {
      teamAccess.owner.accountChanged(accountId);
    } finally {
      retireAccountOwners?.(accountId);
    }
  };

  // Owner/App-Only: there are no remote model providers on this host. A caller agent owned by a
  // paired device is admitted only while that device is still an Owner.
  const codeIntelligence = {
    service: createCodeIntelligenceService(),
    resolveAccess: createCodeIntelligenceAccessResolver({
      getAgent: (id) => {
        const agent = agentManager.getAgent(id);
        return agent
          ? {
              cwd: agent.cwd,
              provider: agent.provider,
              workspaceId: agent.workspaceId,
              owner: agent.owner,
              session: agent.session,
              internal: agent.config.internal,
            }
          : null;
      },
      getWorkspace: (id) => workspaceRegistry.get(id),
      getProject: (id) => projectRegistry.get(id),
      isRemoteModelProvider: () => false,
      requirePrincipal: (id) => remoteOwner.access.requirePrincipal(id),
    }),
  };
  const workspaceManagement = await initializeWorkspaceManagementHost(
    { hostHome: config.paseoHome, projects: projectRegistry, workspaces: workspaceRegistry },
    () => {
      logger.warn(
        { code: "ENVIRONMENT_STORAGE" },
        "Workspace tools are unavailable; check host storage",
      );
    },
  );
  // ADR-0319: the reviewed skill authoring owner is created below; the curator reads it late.
  let skillAuthoringService: SkillAuthoringService | undefined;
  // The host's record of what each chat made, with its own copies and retention.
  const chatArtifacts = createHostChatArtifacts({
    paseoHome: config.paseoHome,
    database,
    timeline,
    agentManager,
    agentStorage,
    retentionDays: () => daemonConfigStore.get().chatArtifactRetentionDays,
    logger,
  });
  // ADR-0361: chat reactions. The Bots composition adds them to turn admission.
  const messageReactions = createHostMessageReactions({
    paseoHome: config.paseoHome,
    agentManager,
    agentStorage,
    logger,
  });
  // A Bot's request to call may ring a closed phone. The relay supplies the APNs sender; without
  // one, nothing is pushed and the open-app ring is the only path (see docs and the lane report).
  const voipRing = new VoipRingService({
    logger,
    ...(config.voipPushSender ? { sender: config.voipPushSender } : {}),
  });
  const hostMemory = new HostMemory(path.join(config.paseoHome, "memory"));
  agentManager.setHostMemory(hostMemory, {
    isOwnerDevice: (principalId) =>
      isLocalOwnerPrincipalId(principalId) ||
      remoteOwner.access.requirePrincipal(principalId).permissions.includes("daemon.manage"),
    enrolledBot: (agentId) => botsRuntime.enrolledDotId(agentId),
  });
  const memoryReview = new HostMemoryReview({
    memoryFor: (agentId) => agentManager.memoryForAgent(agentId),
    model: (agentId) => {
      const agent = agentManager.getAgent(agentId);
      const model = agent?.config.model ?? agent?.runtimeInfo?.model;
      return agent && !agent.internal && model ? { provider: agent.provider, model } : null;
    },
    turns: async (agentId) => (await agentManager.getTimelinePrompts(agentId)).rows.length,
    recent: async (agentId) =>
      (await agentManager.fetchTimeline(agentId, { direction: "tail", limit: 200 })).rows.map(
        (row) => row.item,
      ),
    // The same tool-free inference the goal judge uses, on the chat's own provider and model.
    complete: async ({ provider, model, system, user, signal }) => {
      const result = await completeSourceInference(
        {
          provider,
          model,
          signal,
          input: {
            tools: [],
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
          },
        },
        createConfiguredSourceWorker({
          providers: providerSnapshotManager,
          store: daemonConfigStore,
          owner: () => true,
          assertAuthorized: () => assertCloudNewWork(),
        }),
      );
      if (result.toolCalls?.length || !result.text) throw new Error("MEMORY_REVIEW_NO_ANSWER");
      return result.text;
    },
    onError: (error, agentId) =>
      logger.debug({ err: error, agentId }, "Memory review did not save anything"),
  });
  agentManager.subscribe(
    (event) => {
      if (event.type === "agent_stream" && event.event.type === "turn_completed")
        void memoryReview.turnCompleted(event.agentId);
    },
    { replayState: false },
  );
  startReplyCosts({
    home: config.paseoHome,
    agentManager,
    warn: (error, message) => logger.warn({ err: error }, message),
  });
  startCodeSafetyWarnings({
    agentManager,
    enabled: () => daemonConfigStore.get().codeWarnings !== false,
    warn: (error, message) => logger.warn({ err: error }, message),
  });
  const {
    botsPagesHost,
    botsRuntime,
    botsRunSchedules,
    slackAgentService,
    botsKnowledgeHost,
    botsLearningTools,
    authorizeBotsAgentSetup,
    chordsHardening,
    botsCoordinator,
    botsRecordedChats,
    isBotChat,
    ingestConnectorEvent: assignConnectorEventIngest,
    botsLiveBrowser,
    assertBotHandoffRule,
    botsComputerPolicy,
    botsComputerHost,
    botsResearchConfiguration,
    botsResearchTools,
    botsConnectionsHost,
    botsResponsibilitiesReady,
    botsScheduleRemoval,
    botsPetsService,
    chordsRuntimeControl,
    chordsBotAssignmentStore,
    chordsSpaceCreators,
    syncBotPages,
    chordsComputerControl,
    chordsOwnerApprovals,
    chordsMemory,
    chordsRunRecall,
    botsMemorySource,
    botsAgentSetups,
    botsCapabilities,
    disposeBotsParity,
    ownerSharedPrompt,
  } = await createBotsComposition({
    asksPayments: () => pressGuardBook.payments === "ask",
    standingIntents: createStandingIntentsOwnerService(standingIntentStore),
    messageReactions,
    hostMemory,
    channelBotTarget: channelBotTarget.binding,
    config,
    logger,
    daemonConfigStore,
    assertNewWork: () => assertCloudNewWork(),
    orchestrationSkills,
    browserToolsPolicy,
    browserToolsBroker,
    headlessBrowserHost,
    serverId,
    quietHours: () => wsServer?.quietHours() ?? null,
    proactiveNudges,
    webAccess,
    workspaceRegistry,
    channelPromptBroker,
    accountAccessStore,
    remoteOwner,
    hostAccountAuthorization,
    agentStorage,
    projectRegistry,
    workspaceProvisioning,
    agentProviderRuntime,
    providerSnapshotManager,
    agentHistoryCache,
    agentManager,
    terminalManager,
    emitWorkspaceUpdatesExternal,
    scheduleService,
    agentSubscriptions,
    agentMessages: () => {
      if (!wsServer) throw new Error("Daemon is not accepting agent messages");
      return wsServer.agentMessages;
    },
    connectionHostTier: () => connectionHostTier,
    // COMPAT(botRunTarget): advertise the placement only when a Cloud wake or host can run it.
    botCloudRunAvailable: botRunTarget.cloudRunAvailable,
    setIsBotsManagedAgent: (reader) => {
      isBotsManagedAgent = reader;
    },
    // ADR-0319: assigned after the reviewed skill authoring host is created below.
    skillAuthoring: () => skillAuthoringService,
    // `request_call` also rings a closed phone when this build registered a PushKit token.
    ringPhone: (request) => voipRing.ring(request),
  });
  // A payment card is answered by the owner: no agent clicks in Amble while one waits.
  computerUse.addApprovalSource(() => chordsOwnerApprovals.hasPendingPayment());
  agentManager.setOwnerBotPrompt(ownerSharedPrompt);
  // Recovery runs after the Bots composition installs schedule admission and the Chords guard, so the
  // first sweep already uses the intended policy. Nothing before that point dispatches a due run.
  // Only occurrences before recovery count as downtime. Later slots wait for plugin startup.
  await scheduleService.recover();
  ingestConnectorEvent = assignConnectorEventIngest;
  shareBotChats.bind(isBotChat);
  const contextHandoffAuthority = new ContextHandoffAuthority({
    workspaces: workspaceRegistry,
    projects: projectRegistry,
    requirePrincipal: (id) => remoteOwner.access.requirePrincipal(id),
    isRemoteModelProvider: (provider) => agentManager.isRemoteModelProvider(provider),
  });
  contextHandoff = new ContextHandoffService({
    manager: agentManager,
    enabled: () => !previewTestSecretFile && daemonConfigStore.get().autoContextHandoff === true,
    reuseChat: () => true,
    authorize: contextHandoffAuthority.authorize,
    assertAuthority: contextHandoffAuthority.assert,
    runOptions: contextHandoffAuthority.runOptions,
    report: (code, agentId) => logger.warn({ code, agentId }, "Automatic context handoff stopped"),
    transferGoal: (sourceId, targetId, options) =>
      agentManager.transferGoalForContextHandoff(sourceId, targetId, options),
    sourceGoalOptions: (agentId, options) =>
      agentManager.goalOptionsForContextHandoffSource(agentId, options),
    releaseContinuation: (agentId, failedGoal) =>
      agentManager.wakeGoalContinuation(agentId, failedGoal),
  });
  const unsubscribeContextHandoffConfig = daemonConfigStore.onChange(() =>
    contextHandoff?.configurationChanged(),
  );
  const unsubscribeContextHandoffWorkspaces = workspaceRegistry.subscribeToMutations((mutation) =>
    contextHandoffAuthority.invalidateWorkspace(mutation.workspaceId),
  );
  const unsubscribeContextHandoffProjects = projectRegistry.subscribeToMutations((mutation) =>
    contextHandoffAuthority.invalidateProject(mutation.projectId),
  );
  await autoRestart.service
    .recover()
    .catch((err) => logger.warn({ err }, "Could not recover pending automatic restarts"));
  // Left-over schedules from earlier Bot removals are never deleted automatically. They stay in
  // the ordinary schedule inventory and are named here once so the owner can review them.
  void (async () => {
    try {
      const { document } = await chordsBotAssignmentStore.read();
      const orphaned = await botsScheduleRemoval.listOrphaned(
        new Set(document.bots.map((bot) => bot.id)),
      );
      if (orphaned.length)
        logger.warn(
          {
            code: "BOTS_ORPHANED_SCHEDULES",
            count: orphaned.length,
            scheduleIds: orphaned.map((row) => row.scheduleId),
          },
          "Schedules left from earlier Bot removals are listed for the owner and were not deleted",
        );
    } catch (error) {
      logger.warn({ err: error }, "Could not list schedules left from earlier Bot removals");
    }
  })();
  const integrationContextService = createIntegrationContextService({
    paseoHome: config.paseoHome,
  });
  const engineeringSourceFiles = createFileObserver();
  const semanticSearch = {
    service: createSemanticSearchService({
      cacheDir: path.join(config.paseoHome, "semantic-search"),
    }),
    resolveAccess: codeIntelligence.resolveAccess,
  };
  // Engineering tools re-check the captured agent identity on every call. The async authorize
  // path also re-reads the workspace and project, so a moved or archived placement fails closed.
  const resolveEngineeringAgentAccess = async (
    agentId: string,
  ): Promise<EngineeringWorkspaceAccess | null> => {
    const source = await codeIntelligence.resolveAccess(agentId);
    const agent = agentManager.getAgent(agentId);
    if (!source?.projectId || !agent?.workspaceId) return null;
    const { projectId } = source;
    const workspaceId = agent.workspaceId;
    const owner = JSON.stringify(agent.owner ?? null);
    const current = () => {
      const live = agentManager.getAgent(agentId);
      if (!live || live.internal) return false;
      return (
        live.session === agent.session &&
        live.config === agent.config &&
        live.cwd === agent.cwd &&
        live.workspaceId === workspaceId &&
        live.provider === agent.provider &&
        JSON.stringify(live.owner ?? null) === owner
      );
    };
    const authorize = async () => {
      if (!current()) return false;
      try {
        const workspace = await workspaceRegistry.get(workspaceId);
        const project = await projectRegistry.get(projectId);
        if (!workspace || !project || workspace.archivedAt || project.archivedAt) return false;
        if (workspace.projectId !== projectId) return false;
        return await source.authorize();
      } catch {
        return false;
      }
    };
    return {
      root: source.root,
      projectId,
      workspaceId,
      agentId,
      current,
      authorize,
    };
  };
  const runEvidenceAdmission = connectHostRunEvidenceAdmission({
    agentManager,
    computerId: serverId,
    resolveAccess: resolveEngineeringAgentAccess,
  });
  // Owner approval of agent-proposed skills runs the static skill guard (ADR-0198); the same
  // scanner reviews setup-import skill packages. `acknowledgeScan` stays an owner decision.
  const skillAuthoring = createSkillAuthoringHost({
    home: config.paseoHome,
    skills: orchestrationSkills,
    resolveProject: async (projectId) => {
      try {
        return await resolveCatalogProject(projectRegistry, projectId);
      } catch {
        return undefined;
      }
    },
    agentBelongsToProject: async (agentId, projectId) => {
      const workspaceId = agentManager.getAgent(agentId)?.workspaceId;
      if (!workspaceId) return false;
      return (await workspaceRegistry?.get(workspaceId))?.projectId === projectId;
    },
  });
  skillAuthoringService = skillAuthoring.service;
  const engineeringSources = createAgentEngineeringSources({
    skills: orchestrationSkills,
    resolveProject: async (projectId) => {
      try {
        return await resolveCatalogProject(projectRegistry, projectId);
      } catch {
        return undefined;
      }
    },
    canReadCatalog: (access) => access.current(),
    readPolicy: () => undefined,
    semantic: {
      service: semanticSearch.service,
      resolveAccess: (access) => semanticSearch.resolveAccess(access.agentId),
    },
  });
  // Local publish owns build artifacts for the desktop and paired clients. The preview
  // adapters that surface a published release inside the private viewer are composed
  // separately; until then the manager still serves explicit local-build operations.
  const localPublish = createLocalPublishManager({
    paseoHome: config.paseoHome,
    workspaces: workspaceRegistry,
    projects: projectRegistry,
    assertAutomationAllowed: (workspaceId) =>
      assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, workspaceId),
    logger,
  });
  const agentEngineering = createAgentEngineeringToolService({
    resolveAccess: resolveEngineeringAgentAccess,
    sources: engineeringSources,
  });
  // Store submission plus local build management through the local-publish manager. The
  // preview adapters that show a published build in the private viewer are composed separately.
  const agentPublish = createAgentPublishHostPort({
    environment: createStoreReleaseEnvironment(),
    readOwnerScripts: createOwnerScriptReader(config.paseoHome, projectRegistry, workspaceRegistry),
    localPublish,
    resolveAccess: async (agentId) => {
      const access = await wsServer?.resolveAgentWorkflowAccess(agentId);
      if (!access || !(await access.authorize("publish"))) return null;
      return { ...access, authorize: () => access.authorize("publish") };
    },
  });

  // The Publish assistant's tools: one project file per change, after a person approves the diff.
  const publishSetupApprovals = createPublishSetupApprovals(agentManager);
  const publishSetup = {
    service: createPublishSetupService({
      approvals: publishSetupApprovals,
      skipApproval: ambleGatesOff,
      environment: createStoreReleaseEnvironment(),
      turn: (agentId) => agentManager.getTurnMarker(agentId),
      attendance: async (agentId) =>
        publishSetupAttendance({
          agent: agentManager.getAgent(agentId),
          personRequestTurn: agentManager.isPersonRequestTurn(agentId),
        }),
    }),
    resolveAccess: agentPublish.resolveAccess,
  };

  // The Calls gateway is a `/calls/*` route on the relay worker, so the daemon never holds the
  // Calls API token. `media.relay.*` is answered only after the gateway probe succeeds.
  const mediaRelay = createMediaRelayService(config);
  void mediaRelay.probe();

  // Private sign-in prompts for browser tasks. Credentials go from the card to the page's own
  // fields on this host and are never returned to the agent; see features/browser-access/site-logins/README.md.
  const passwordManagers = new PasswordManagers({
    service: new PasswordManagerService({ exec: createNodeExec() }),
    home: config.paseoHome,
  });
  const siteLogins = new SiteLogins({
    broker: browserToolsBroker,
    store: createSiteLoginStore(config.paseoHome),
    emit: createSitePromptBridge(agentManager),
    loginSource: passwordManagers,
    chatPrompts: channelPromptBroker,
    settle: () => new Promise((resolve) => setTimeout(resolve, 800)),
  });
  agentManager.setPasswordManagersAdmin({
    list: () => passwordManagers.list(),
    unlock: (id, masterPassword) => passwordManagers.unlock(id, masterPassword),
    lock: (id) => passwordManagers.lock(id),
    setEnabled: (id, enabled) => passwordManagers.setEnabled(id, enabled),
  });
  // Saved payment cards (CVV never stored) and delivery addresses for checkout forms. Values go
  // only from the private card to the page's own fields; see features/browser-access/checkout-vault/.
  const checkoutVault = new CheckoutVault({
    broker: browserToolsBroker,
    store: createCheckoutVaultStore(config.paseoHome),
    claims: createClaimLedger(config.paseoHome),
    emit: createCheckoutPromptBridge(agentManager),
  });
  // Keys a person types into a chat card and the host writes to a dotenv file; see
  // features/safety/secure-key-entry/README.md.
  const secureKeys = createSecureKeyEntry({
    manager: agentManager,
    paseoHome: config.paseoHome,
    worktreesRoot: config.worktreesRoot,
  });
  // API keys agents may use but never see; see features/connections/api-keys/README.md.
  const keyBroker = createKeyBroker({ home: config.paseoHome, manager: agentManager });
  agentManager.setApiKeysAdmin(keyBroker.keys);
  agentManager.setSiteLoginAdmin({
    list: () => siteLogins.list(),
    forget: (origin) => siteLogins.forget(origin),
  });
  agentManager.setCheckoutVaultAdmin({
    listCards: () => checkoutVault.listCards(),
    listAddresses: () => checkoutVault.listAddresses(),
    forgetCard: (id) => checkoutVault.forgetCard(id),
    forgetAddress: (id) => checkoutVault.forgetAddress(id),
  });
  const browserPressPrompts = new PressPrompts(agentManager);
  pressPrompts = browserPressPrompts;
  const parentAnswers = createParentAnswers({
    serverId,
    enabled: () => pressGuardBook.parentAnswers,
    lineageProtected: () => {
      const protections = currentAgentProtections(config.paseoHome);
      return protections.approveOwnAgentsOnly || protections.manageOwnAgentsOnly;
    },
    prompts: browserPressPrompts,
    agent: (agentId) => {
      const agent = agentManager.getAgent(agentId);
      return agent ? { labels: agent.labels, title: agent.config.title } : null;
    },
    savedLabels: async (agentId) => (await agentStorage.get(agentId))?.labels,
    isSharedChat: (agentId) => agentManager.isSharedChat(agentId),
    record: (agentId, item) => agentManager.appendTimelineItem(agentId, item),
    logger,
  });
  hostPromptAccess = parentAnswers.access;
  // A subagent of a shared chat acts on what its guests say too.
  isChatShared = (agentId) => {
    const seen = new Set<string>();
    for (let id: string | null = agentId; id && !seen.has(id); ) {
      if (agentManager.isSharedChat(id)) return true;
      seen.add(id);
      id = getParentAgentIdFromLabels(agentManager.getAgent(id)?.labels);
    }
    return false;
  };
  noteInChat = (agentId, message) =>
    agentManager.appendTimelineItem(agentId, { type: "notification", level: "info", message });
  // Off reaches only the owner's own agents: never a shared chat, a limited device's request or a
  // team member's chat, nor anything started from one.
  const outsideSteering = new OutsideSteering(config.paseoHome);
  await outsideSteering.load();
  registerOutsideSteering(agentManager, outsideSteering);
  const isOwnersAmbleChat = (agentId: string, launching?: LaunchingAgent) =>
    isOwnAgentForAmblePermissions(
      {
        getAgent: (id) => (id === agentId && launching ? launching : agentManager.getAgent(id)),
        isGuestTurn: (id) => agentManager.isGuestTurn(id),
        isSharedChat: (id) => agentManager.isSharedChat(id),
        startedByLimitedDevice: (id) =>
          startedByLimitedDevice(agentManager, id) || outsideSteering.has(id),
        isOwnerHeld: (owner) => agentManager.isOwnerHeld(owner),
      },
      agentId,
    );
  const isOwnersAmbleAgent = async (agentId: string) => isOwnersAmbleChat(agentId);
  setAmbleSwitchOff(() => !amblePermissions.on);
  setAmbleLaunchCheck(
    (agentId, launching) =>
      !amblePermissions.on && !isOutsideWork() && isOwnersAmbleChat(agentId, launching),
  );
  setAmbleOwnAgent(isOwnersAmbleAgent);
  setAmbleKnownOutside(
    async (agentId) =>
      outsideSteering.has(agentId) ||
      isChatShared(agentId) ||
      (!!agentManager.getAgent(agentId) && !isOwnersAmbleChat(agentId)),
  );
  setAmbleGatesOff(async (agentId) => !amblePermissions.on && (await isOwnersAmbleAgent(agentId)));
  isAgentRunning = (agentId) => agentManager.getAgent(agentId)?.lifecycle === "running";
  isAgentUnattended = (agentId) => {
    const agent = agentManager.getAgent(agentId);
    if (!agent) return false;
    return providerSnapshotManager.classifyMode({
      provider: agent.provider,
      cwd: agent.cwd,
      modeId: agent.currentModeId,
      providerOptions: agent.effectiveOptions ?? agent.config.providerOptions,
      controls: agent.controls,
      availableModes: agent.availableModes,
    }).isUnattended;
  };
  // Answers the desktop-control and browser press cards as well; every other host prompt is a site
  // sign-in.
  emitAppAccessEvent = connectComputerUsePrompts({
    manager: agentManager,
    requests: computerUse.accessRequests,
    otherwise: async (agentId, requestId, response, responder) =>
      // First: an answer to a key card carries the keys, so nothing else may see it.
      (await secureKeys.respond(agentId, requestId, response, responder)) ??
      (await publishSetupApprovals.respond(agentId, requestId, response, responder)) ??
      browserPressPrompts.respond(agentId, requestId, response, responder) ??
      keyBroker.approvals.respond(agentId, requestId, response, responder) ??
      handleCheckoutPromptResponse({ service: checkoutVault }, agentId, requestId, response) ??
      handleSitePromptResponse(
        { manager: agentManager, service: siteLogins },
        agentId,
        requestId,
        response,
        responder,
      ),
  });

  const multitaskTaskQueue = createTaskQueueRuntime({
    file: path.join(config.agentStoragePath, ".multitask", "task-queue.v1.sqlite"),
    agentManager,
    agentStorage,
    workspaces: workspaceRegistry,
    projects: projectRegistry,
    authority: {
      workspaces: workspaceRegistry,
      projects: projectRegistry,
      principal: (id) => remoteOwner.access.requirePrincipal(id),
      // Model lending is Developer-only and retired; Owner sessions hold every model.
      allowsModel: () => true,
      isRemoteProvider: (provider) => agentManager.isRemoteModelProvider(provider),
    },
    agentSubscriptions,
    orchestration: () => daemonConfigStore.get().orchestration,
    logger,
  });
  chatUnloadWork = createChatUnloadWork({
    terminals: terminalManager,
    queue: multitaskTaskQueue?.store,
    schedules: scheduleService,
  });
  let managerShutdownRequested = false;
  let managerHost: ReturnType<typeof createLocalManagerHost> | undefined;
  let managerPeer: ReturnType<typeof createManagerPeerAssembly> | undefined;
  const managerOutcome = createManagerOutcomeCheck({
    runtime: () => {
      if (!managerHost) throw new Error("MANAGER_UNAVAILABLE");
      return managerHost;
    },
    agents: agentManager,
    assertExecutionAllowed: (authority) =>
      lockedHost.admitRemotePrompt(!!authority.durablePrincipal?.principalId),
    assertInspectionCurrent: (task, receipt, authority) => {
      if (!managerHost) throw new Error("MANAGER_UNAVAILABLE");
      managerHost.evidence.assertInspectionCurrent(task, receipt, authority);
    },
  });
  const managerResourcePorts = {
    entries: () => providerSnapshotManager.getSnapshot().records.map((record) => record.entry),
    maxConcurrentWorkers: () => {
      const orchestration = daemonConfigStore.get().orchestration;
      return orchestration?.maxConcurrentWorkers !== undefined
        ? orchestration.maxConcurrentWorkers
        : (orchestration?.maxWorkers ?? null);
    },
    allowsModel: () => true,
    isRemote: (provider: string) => agentManager.isRemoteModelProvider(provider),
  };
  const managerResources = createManagerResourceDiscovery(managerResourcePorts);
  const managerAuthority = {
    assertHostCurrent: () => {
      if (managerShutdownRequested) throw new Error("MANAGER_UNAVAILABLE");
    },
    principal: (id: string) => {
      try {
        return remoteOwner.access.requirePrincipal(id);
      } catch {
        return null;
      }
    },
  };
  const managerProjects = createManagerProjects({
    hostId: serverId,
    parentPath: config.paseoHome,
    store: () => {
      if (!managerHost) throw new Error("MANAGER_UNAVAILABLE");
      return managerHost.store;
    },
    authority: managerAuthority,
    projects: projectRegistry,
    workspaces: workspaceRegistry,
    provisioning: workspaceProvisioning,
  });
  const managerPeers = deferManagerPeers(() => managerPeer?.peers);
  const managerQueue = managerTaskQueue(config.isDev, multitaskTaskQueue);
  if (managerQueue) {
    managerHost = createLocalManagerHost({
      hostId: serverId,
      hostName: () => resolveDaemonHostDisplayName(undefined, daemonConfigStore.get().displayName),
      metadataPath: path.join(config.agentStoragePath, ".manager", "manager.v1.sqlite"),
      authority: managerAuthority,
      peers: managerPeers,
      projectCreation: {
        ports: managerProjects.projects,
        authorizeProspective: managerProjects.authorizeProspective,
      },
      adaptation: createManagerAdaptation({
        hostId: serverId,
        host: () => {
          if (!managerHost) throw new Error("MANAGER_UNAVAILABLE");
          return managerHost;
        },
        peers: () => managerPeers,
        assertResource: (resource, authority) =>
          assertManagerResourceCurrent(managerResourcePorts, resource, authority),
      }),
      agents: agentManager,
      storage: agentStorage,
      projects: projectRegistry,
      workspaces: workspaceRegistry,
      queue: managerQueue,
      stage: (input) =>
        stageQueuedAgentCommand(
          {
            ...createAgentCommandDependencies,
            workerPermissionLevel: input.config?.managerCoordinator
              ? undefined
              : (daemonConfigStore.get().orchestration?.workerPermissionLevel ?? undefined),
          },
          input,
        ),
      createChat: () =>
        workspaceProvisioning.createChatWorkspace(config.paseoHome, {
          expectsInitialAgent: true,
        }),
      resources: managerResources,
      authorizeResource: createManagerResourceAdmission(managerResourcePorts),
      support: () =>
        managerSupport({
          entries: managerResourcePorts.entries,
          unavailableReason: (provider) =>
            agentManager.managerCoordinatorUnavailableReason(provider),
        }),
      connectors: planGatedIntegrationContext(integrationContextService, planIncludesConnections),
      connectionGeneration: (provider) =>
        integrationConnectionGeneration(config.paseoHome, provider),
      checkOutcome: managerOutcome.check,
      assertOutcome: managerOutcome.assertCurrent,
    });
    managerPeer = createManagerPeerAssembly({
      hostId: serverId,
      publicPin: daemonKeyPair.publicKeyB64,
      grantPath: path.join(config.agentStoragePath, ".manager", "peer-grants.v1.sqlite"),
      linkPath: path.join(config.agentStoragePath, ".manager", "peer-links.v1.sqlite"),
      authority: managerAuthority,
      host: () => {
        if (!managerHost) throw new Error("MANAGER_UNAVAILABLE");
        return managerHost;
      },
      agents: agentManager,
      queue: managerQueue,
      derivePeerSharedKey: (pin) =>
        deriveSharedKey(daemonKeyPair.keyPair.secretKey, importPublicKey(pin)),
      resource: (selection, authority) =>
        createManagerResourceAdmission(managerResourcePorts)(
          selection,
          { kind: "host" },
          authority,
        ),
    });
    managerPeers.attach();
    remoteOwner.setManagerPeerDoor(managerPeer.door);
  }

  const serviceConnectionTools = createServiceConnectionToolPort({
    paseoHome: config.paseoHome,
    connectionsIncluded: planIncludesConnections,
    amblePermissionsOff: ambleGatesOff,
    isConnectorDisabledForAgent: (agentId, connectorId) =>
      isConnectorDisabledForAgent(config.paseoHome, agentId, connectorId),
    getAgent: (id) => {
      const agent = agentManager.getAgent(id);
      return agent
        ? {
            cwd: agent.cwd,
            workspaceId: agent.workspaceId,
            provider: agent.provider,
            internal: agent.internal || agent.config.internal,
            owner: agent.owner,
            restartRecovery: agent.restartRecovery,
            session: agent.session,
          }
        : null;
    },
    getLocalOwnerTurn: (id) => agentManager.getLocalOwnerTurn(id),
    isRemoteProvider: (provider) => agentManager.isRemoteModelProvider(provider as AgentProvider),
    requirePrincipal: (id) => remoteOwner.access.requirePrincipal(id),
    allowsConnectedAccounts: (id) => remoteOwner.access.allowsConnectedAccounts(id),
    captureWorkspace: (id) => workspaceRegistry.capturePlacement?.(id) ?? Promise.resolve(null),
    captureProject: (id) => projectRegistry.capturePlacement?.(id) ?? Promise.resolve(null),
  });
  // Private app preview: the host that app-only devices view and that Paired Devices manages.
  // It has its own scripts service so preview launches do not share session script state.
  const appIdle = createSharedAppIdle({
    settings: () => daemonConfigStore.get().previewIdle,
    runtimes: scriptRuntimeStore,
    terminals: terminalManager,
    changed: (target) => void privatePreviewScripts.emitStatusUpdate(target.workspaceId, ""),
  });
  const privatePreviewScripts = createWorkspaceScriptsService({
    appIdle: appIdle.registry,
    serviceProxy,
    scriptRuntimeStore,
    terminalManager,
    workspaceRegistry,
    projectRegistry,
    projectConfigStore,
    workspaceRuntimeStore,
    getDaemonTcpPort: () => (boundListenTarget?.type === "tcp" ? boundListenTarget.port : null),
    getDaemonTcpHost: () => (boundListenTarget?.type === "tcp" ? boundListenTarget.host : null),
    serviceProxyPublicBaseUrl,
    resolveScriptHealth: (workspaceId, scriptName) =>
      scriptHealthMonitor.getHealthForScript(workspaceId, scriptName),
    logger,
    emit: (message) => wsServer?.broadcast(wrapSessionMessage(message)),
    publishStatusUpdate: (message) => wsServer?.publishScriptStatusUpdate(message),
    spawnWorkspaceScript,
    assertAutomationAllowed: (workspaceId) =>
      assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, workspaceId),
    getGlobalServicePorts: () => daemonConfigStore.readServicePorts(),
    lifecycle: pluginRuntime,
  });
  // The owner-LAN direct preview listener is the first candidate in the owner offer.
  let lanPreviewDirect: Awaited<ReturnType<typeof startDirectPreviewListener>> | undefined;
  let lanPreviewEndpoint: Extract<PreviewOffer, { version: 2 }>["direct"] | undefined;
  let lanPreviewAvailable = false;
  // Relayed viewing is metered against the plan's monthly hours by the account service. The
  // account owner here is the signed-in host's in-memory authorization; a host that is signed
  // out has no reservation to make, so its relayed views are refused rather than free.
  const remoteAccessTime = createDeferredRemoteAccessTime({
    probe: () => probeRemoteAccessTimeDeployment({ account: config.accountAccess }),
    dependencies: {
      client: createRemoteAccessTimeClient({
        account: config.accountAccess,
        authorization: () => {
          const access = hostAccountAuthorization.current();
          return access ? { token: access.token, hostId: access.hostId } : null;
        },
      }),
      identity: () => {
        const access = hostAccountAuthorization.current();
        return access ? `${access.subject}:${access.hostId ?? ""}` : null;
      },
    },
  });
  const previewComposition = createPreviewComposition({
    projectConfigStore,
    appIdle,
    remoteAccessTime,
    paseoHome: config.paseoHome,
    serverId,
    daemonPublicKeyB64: daemonKeyPair.publicKeyB64,
    logger,
    pairings,
    remoteOwner,
    ownerLanSettings,
    daemonConfigStore,
    workspaceRegistry,
    projectRegistry,
    workspaceGitService,
    scriptRuntimeStore,
    serviceProxy,
    terminalManager,
    scripts: privatePreviewScripts,
    sharedContentHostName: () =>
      resolveDaemonHostDisplayName(undefined, daemonConfigStore.get().displayName) ?? getHostName(),
    sharedContentAddons: {
      isRunning: (addonId) => pluginRuntime.isPluginRunning(addonId),
      list: (addonId, scope) =>
        pluginRuntime.invokePluginRpc(addonId, SHARED_CONTENT_LIST_METHOD, scope),
      onChange: (listener) => {
        const stopPlugins = pluginRuntime.subscribe(listener);
        const stopConfig = daemonConfigStore.onChange(listener);
        return () => {
          stopPlugins();
          stopConfig();
        };
      },
    },
    streamSources: async () => daemonConfigStore.get().remoteDesktop?.streamApps ?? [],
    offerRoute: () => ({
      ...buildRemoteOffer(),
      relayAllowed: webAccess.relayAllowed(),
      // No transport-level readiness signal here: an enabled runtime is the best available.
      relayControlReady: relayRuntime?.getConfig().enabled === true,
      webAccessEnabled: webAccess.state().enabled,
    }),
    onEntitlementChanged: () => {
      workspaceShare.planChanged();
      streamRelayHost?.revokeRemoteIfDisallowed();
      wsServer?.refreshServerInfo();
    },
    overlayDirect: ownerOverlay.previewEndpoint,
    lanDirect: () => lanPreviewEndpoint,
    lanAvailable: () => lanPreviewAvailable,
    // A paired device's `lyre.stream.*` admission rides the authenticated preview socket; the
    // relay door owns it from the first frame. Other frames keep the preview admission path.
    admitExternal: (socket, raw, transport) =>
      createStreamRelayAdmission(() => streamRelayHost)(socket, raw, transport),
  });
  const privatePreview = previewComposition.privatePreview;
  directPreviewHost = privatePreview;
  // Agents see and drive app previews through the same host and grants, under the browser switch.
  const agentPreview = createAgentPreviewService({
    resolveAccess: (agentId) =>
      wsServer?.resolveAgentWorkflowAccess(agentId, { retainPlacement: true }) ??
      Promise.resolve(null),
    previews: previewComposition.nativePreviews,
    enabled: () => browserToolsPolicy.isEnabled(),
    decide: (caller, command) => browserAccess.decide(caller, command),
    listServices: (workspaceId) => privatePreviewScripts.list(workspaceId),
    logger,
    turnId: (agentId) => {
      const agent = agentManager.getAgent(agentId);
      if (agent?.lifecycle !== "running") return null;
      return agent.activeForegroundTurnId ?? "autonomous";
    },
  });
  const disconnectAgentPreview = connectAgentPreviewLifecycle(agentPreview, {
    agents: agentManager,
    onSettingsChange: (listener) => daemonConfigStore.onChange(listener),
    enabled: () => browserToolsPolicy.isEnabled(),
  });
  // Anyone who joined through a team invitation can never enrol as an Owner.
  remoteOwner.access.setTeamGuard(privatePreview.teams);
  connectHostAgentMessageAuthority({
    agentManager,
    agentStorage,
    workspaces: workspaceRegistry,
    projects: projectRegistry,
    access: remoteOwner.access,
    coordinator: botsCoordinator,
    logger,
  });
  const cloudCheckpointsComposition = createCloudCheckpointComposition({
    controlUrl: process.env.LYRE_CLOUD_CHECKPOINT_CONTROL_URL,
    serverId,
    home: config.paseoHome,
    resolveWorkspace: async (id) => {
      const workspace = await workspaceRegistry?.get(id);
      const project = workspace?.projectId ? await projectRegistry.get(workspace.projectId) : null;
      if (!workspace || workspace.archivedAt || !project || project.archivedAt) return null;
      return {
        projectId: project.projectId,
        root: workspace.cwd,
        revision: JSON.stringify([
          workspace.updatedAt,
          project.updatedAt,
          workspace.cwd,
          project.rootPath,
        ]),
      };
    },
    webAccessEnabled: () => webAccess.state().enabled,
    signedInAccountId: () => {
      if (!accountAccessStore || !signedInAccountState.known) return undefined;
      return signedInAccountState.accountId;
    },
    projects: projectRegistry,
    workspaces: workspaceRegistry,
    watch: async (root, onChange) => {
      try {
        const subscription = await engineeringSourceFiles.subscribe(root, (error) => {
          if (!error) onChange();
        });
        return () => subscription.unsubscribe();
      } catch {
        // A root the platform cannot watch still gets reconcile scans.
        return () => {};
      }
    },
  });
  const cloudProjectSync = cloudCheckpointsComposition.projectSync;
  const cloudCheckpoints = cloudCheckpointsComposition.hostPort;
  if (cloudRuntimeConfig && cloudAdmission) {
    agentManager.setCloudRuntimeAdmissionGuard(assertCloudNewWork);
    // ADR-0086: a Cloud Bot never waits on a native permission prompt.
    agentManager.setCloudBotPermissionPolicy(async (agentId) => {
      try {
        return (await botsRuntime.isBotAgent(agentId)) ? "deny" : "allow";
      } catch {
        return "allow";
      }
    });
    releaseCloudTerminalGuard = guardCloudTerminalCreation(
      terminalManager,
      cloudAdmission,
      assertCloudNewWork,
    );
    privatePreview.setCloudRuntimeAdmission(cloudAdmission);
    cloudRuntime = await createCloudRuntimeAssembly({
      configuration: cloudRuntimeConfig,
      home: config.paseoHome,
      hostId: serverId,
      admission: cloudAdmission,
      projects: projectRegistry,
      workspaces: workspaceRegistry!,
      host: createCloudRuntimeHost({
        paseoHome: config.paseoHome,
        computerId: cloudRuntimeConfig.computerId,
        projects: projectRegistry,
        workspaces: workspaceRegistry!,
        agentManager,
        terminalManager,
        scriptRuntimeStore,
        privatePreview,
        flushStorage: () => agentStorage.flush(),
        schedules: { list: () => scheduleService.list() },
        connectionOffer: () => ({
          ...buildRemoteOffer(),
          hostname: resolveDaemonHostDisplayName(undefined, daemonConfigStore.get().displayName),
        }),
        createInvitation: async (signal) => {
          if (signal.aborted) throw new Error("CLOUD_RUNTIME_CANCELED");
          const offer = buildInvitationOffer();
          return {
            kind: OWNER_V1_EMIT,
            ...remoteOwner.access.approve({ permissions: OWNER_PERMISSIONS }),
            offer,
          };
        },
      }),
    });
  }
  connectionHostTier = () => privatePreview.entitlement.tier();
  privatePreview.entitlement.onLeaseUpdate((saidFree) =>
    planRecord.observe(privatePreview.entitlement.currentLease(), saidFree),
  );
  pairedDeviceLimit = () => privatePreview.entitlement.limits().pairedDevices;
  // Headless host account (LYRE_HOST_ACCOUNT_EMAIL/PASSWORD; off by default): supplies the
  // verified host lease and the owner account's bearer to the Cloud entitlement gate.
  const hostAccountRefresher = mountHostAccount({
    env: process.env,
    paseoHome: config.paseoHome,
    accountAccess: config.accountAccess,
    applyLease: (lease) => privatePreview.entitlement.update(lease),
    applyFree: () => privatePreview.entitlement.update({ plan: "free" }),
    tokens: hostAccountAuthorization,
    logger,
  });

  // Remote desktop and remote app streaming. The desktop registers the host engine over its
  // local owner session; the local owner is granted control of each configured stream app and
  // paired owners likewise, while project-scoped developers receive view.
  const streamGrants = new StreamGrants();
  const streamEngineRegistry = new StreamEngineRegistry(
    await createPendingForgetStore(path.join(config.paseoHome, "stream-forget-devices.json")),
  );
  // `streamRemoteApp` and the remote-desktop add-on in `server_info` follow the engine, which
  // registers after clients connect; without this they stay stale until the next reconnect.
  streamEngineRegistry.onChange(() => wsServer?.refreshServerInfo());
  const wholeDesktopService = new WholeDesktopService({
    remoteAccessTime,
    virtualDisplayAllowed: () =>
      resolveHostDistribution().edition !== "mac-app-store-host" &&
      privatePreview.entitlement.limits().virtualDisplays,
    allowLockedDesktopControl: () => lockedHost.allowsLockedDesktopControl(),
    store: createDesktopConfigStore(config.paseoHome, process.platform),
    native: streamEngineRegistry,
    nativeIceServers: () =>
      privatePreview.entitlement.allows() ? mediaRelay.getTurnServers() : Promise.resolve([]),
  });
  wholeDesktop = wholeDesktopService;
  wholeDesktopService.agentDesktop = createAgentRemoteDesktopService({
    engine: streamEngineRegistry,
    planAllows: () => privatePreview.entitlement.allows(),
    controlEnabled: () => daemonConfigStore.getAgentDesktopControl(),
    inputBlocked: () => computerUse.hasPendingApproval(),
    noteInput: () => computerUse.noteDesktopInput(),
    logger,
  });
  const syncStreamGrants = () => {
    streamGrants.revokeDevice("owner");
    const sourceIds = (daemonConfigStore.get().remoteDesktop?.streamApps ?? []).map(
      (streamApp) => streamApp.id,
    );
    for (const sourceId of sourceIds) streamGrants.grant("owner", sourceId, "control");
    const pairedPrincipals = remoteOwner.access.list();
    syncPairedDeviceViewGrants(
      streamGrants,
      // A Viewer (converted Developer record) never receives a paired-device stream grant;
      // app-only shares are granted separately below.
      pairedPrincipals.filter((principal) => !principal.viewer).map((principal) => principal.id),
      sourceIds,
      pairedPrincipals
        .filter((principal) => !principal.projectIds && !principal.viewer)
        .map((principal) => principal.id),
    );
    // An app-only share is viewable remotely only when the owner chose a stream source for it.
    syncAppOnlyStreamGrants(streamGrants, privatePreview.access.list(), sourceIds);
  };
  const streamControlPlane = new StreamControlPlane({
    grants: streamGrants,
    engine: streamEngineRegistry,
    refreshGrants: syncStreamGrants,
    sourceProjectIds: (sourceId) =>
      daemonConfigStore
        .get()
        .remoteDesktop?.streamApps.find((streamApp) => streamApp.id === sourceId)?.projectIds,
    deviceProjectIds: (deviceId) =>
      remoteOwner.access.list().find((principal) => principal.id === deviceId)?.projectIds,
  });
  // Paired-device relay door; shares the control plane's grants and engine so both revoke together.
  streamRelayHost = new PrivateStreamRelayHost({
    remoteAccessTime,
    serverId,
    access: privatePreview.access,
    grants: streamGrants,
    engine: streamEngineRegistry,
    iceServers: () => mediaRelay.getTurnServers(),
    signals: streamEngineRegistry,
    // Free and signed-out hosts are local and LAN only; relayed streams need a paid lease.
    remoteAllowed: () => isPaidTier(privatePreview.entitlement.tier()),
  });
  syncStreamGrants();
  daemonConfigStore.onFieldChange("daemon.remoteDesktop", syncStreamGrants);
  app.use("/api/client-preview", previewComposition.ownerRoutes);
  // The broker the agent tool catalog calls and the desktop responder polls; owner-gated above.
  const crossHostAgents = createCrossHostAgentComposition({
    serverId,
    logger,
    agent: (agentId) => agentManager.getAgent(agentId),
    requirePrincipal: (principalId) => remoteOwner.access.requirePrincipal(principalId),
    hostTier: () => privatePreview.entitlement.tier(),
    setLabels: (agentId, labels) => agentManager.setLabels(agentId, labels),
    ownersChat: isAmbleOwnAgent,
  });
  app.use("/api/cross-host-agent", crossHostAgents.ownerRoutes);
  const connectedBuild = previewComposition.connectedBuild;
  remoteOwner.setPreviewManagement(previewComposition.previewManagement);
  const createAgentToolHostDependencies = (
    runtime: AmbleToolRuntimeContext,
  ): AmbleToolHostDependencies => ({
    routingEntryOwner: runtime.routingEntryOwner,
    changeRequestWatches,
    hostMemory,
    crossHostAgentBridge: crossHostAgents.bridge,
    // Without this the desktop_* tools never register, even when the owner has Computer use on.
    computerUse,
    messageReactions,
    chatArtifacts: chatArtifacts.service,
    agentRemoteDesktop: wholeDesktopService.agentDesktop
      ? {
          service: wholeDesktopService.agentDesktop,
          resolveCaller: createAgentCallerResolver({
            getAgent: (agentId) => agentManager.getAgent(agentId),
            requirePrincipal: (principalId) => remoteOwner.access.requirePrincipal(principalId),
            isBotManaged: (agentId) => isBotsManagedAgent(agentId),
          }),
        }
      : undefined,
    agentSubscriptions: () => agentSubscriptions,
    agentMessages: () => {
      if (!wsServer) throw new Error("Daemon is not accepting agent messages");
      return wsServer.agentMessages;
    },
    serverId,
    hosts: () => {
      if (!wsServer) throw new Error("Daemon is not accepting host operations");
      return wsServer.toolHosts(OWNER_PERMISSIONS);
    },
    agentProtections: () => currentAgentProtections(config.paseoHome),
    hostPrompts: parentAnswers,
    agentManager,
    agentStorage,
    chatUnloading: {
      authorize: createUnloadAgentAuthorizer({
        getAgent: (id) => agentManager.getAgent(id),
        getStoredAgent: (id) => agentStorage.get(id),
        getWorkspace: (id) => workspaceRegistry.get(id),
        getProject: (id) => projectRegistry.get(id),
        requirePrincipal: (id) => remoteOwner.access.requirePrincipal(id),
        isRemoteProvider: (provider) =>
          agentManager.isRemoteModelProvider(provider as AgentProvider),
        placementRevision: () => chatUnloadPlacementRevision,
      }),
      unload: (id, assertCurrent) => agentManager.unloadAgent(id, assertCurrent),
      audit: (entry) => logger.info(entry, "agent.unload.audit"),
    },
    codeIntelligence,
    semanticSearch,
    agentEngineering,
    agentPublish,
    publishSetup,
    skillAuthoring: {
      service: skillAuthoring.service,
      resolveCaller: async (agentId) => {
        const workspaceId = agentManager.getAgent(agentId)?.workspaceId;
        if (!workspaceId) return null;
        const projectId = (await workspaceRegistry?.get(workspaceId))?.projectId;
        return projectId ? { agentId, projectId } : null;
      },
    },
    agentPreview,
    nativeBuildStatus: {
      // These tools refuse an access without its placement fence (`current`).
      resolveAccess: (agentId) =>
        wsServer?.resolveAgentWorkflowAccess(agentId, { retainPlacement: true }) ??
        Promise.resolve(null),
      read: (input) => previewComposition.nativeBuildStatus.read(input),
    },
    botPages: botsPagesHost.tools,
    botKnowledge: botsKnowledgeHost.tools,
    standingIntents: standingIntentHost,
    botResearch: {
      ...botsResearchTools,
      topicSearch: {
        configuration: botsResearchConfiguration.searchConfiguration,
        configurationCurrent: botsResearchConfiguration.configurationCurrent,
        beginOperation: (agentId, signal) =>
          botsRuntime.beginAgentOperation(agentId, "tool", signal),
        search: (server, revision) => botsResearchConfiguration.search(server, revision),
      },
    },
    botConnections: botsConnectionsHost.tools,
    botResponsibilities: botsResponsibilitiesReady.tools,
    // Also the Bot terminal lock: a Bot's terminal input is refused while a person holds the computer.
    assertBotResponsibilityToolDispatch: async (agentId, name, input) => {
      await botsLiveBrowser.assertTerminalInput(agentId, name);
      await assertBotHandoffRule(agentId, name, input);
      await assertBotsResponsibilityToolDispatch(botsResponsibilitiesReady, agentId, name, input);
    },
    botComputer: botsComputerHost.tools,
    botLearning: botsLearningTools,
    botRuntime: botsRuntime,
    botAgentSetups: {
      service: botsAgentSetups,
      authorize: authorizeBotsAgentSetup,
      // A paused or unavailable owner runtime throws its own code before any setup claim.
      assertRuntimeReady: () => botsRuntime.assertOwnerRunning("owner"),
      // Placement prefers an isolated computer, never blocks, and falls back to the host.
      provisionWorkspace: (dotId, title) => chordsHardening.provisionLaunchWorkspace(dotId, title),
      memorySnapshot: async (workspaceId, authorize) =>
        (await chordsMemory?.prepareScopeSnapshotText(
          { projectId: chordsMemoryScopeKey(workspaceId), ownerId: "owner" },
          authorize,
        )) ?? "",
      coordinator: botsCoordinator,
      recordedBots: botsRecordedChats,
      escalation: chordsHardening.escalation,
      callRequest: chordsHardening.callRequest,
      handoff: chordsHardening.handoff,
      liveBrowser: {
        requestHelp: (botId, reason, signal) => botsLiveBrowser.requestHelp(botId, reason, signal),
      },
      recall: chordsRunRecall,
      memorySource: botsMemorySource,
      memory: chordsMemory,
      control: {
        approvals: chordsOwnerApprovals,
        runtime: chordsRuntimeControl,
        computer: chordsComputerControl,
        computerPolicy: {
          read: (agentId) => botsComputerPolicy.store.get(agentId),
          write: (agentId, policy, expectedRevision) =>
            botsComputerPolicy.store.set(agentId, policy, expectedRevision),
        },
      },
      enroll: async (callerId, target, dotId) => {
        const authorize = () => authorizeBotsAgentSetup(callerId, target.agentId);
        await botsRuntime.enrollAgent(
          { ownerId: "owner", actor: "owner", authorize, authorizeAgent: authorize },
          target.agentId,
          dotId,
        );
        await botsRuntime.assertAgentAllowed(target.agentId);
      },
      assignments: chordsBotAssignmentStore,
      removeBotSchedules: (dotId) => botsScheduleRemoval.deleteForDot(dotId),
      spaceCreators: chordsSpaceCreators,
      syncPages: syncBotPages,
      pets: botsPetsService,
    },
    manager: managerHost?.tools,
    terminalManager,
    agentTerminals,
    callerPrincipalPermissions: (principalId) =>
      remoteOwner.access.requirePrincipal(principalId).permissions,
    getDaemonTcpPort: () => (boundListenTarget?.type === "tcp" ? boundListenTarget.port : null),
    scheduleService: senderSchedules.recording(scheduleService, runtime.callerAgentId),
    // `get_usage_status` answers from what the usage registry already holds; it never fetches.
    usageStatus: (agentId) => pluginRuntime.cachedAgentUsageWindows(agentId),
    providerSnapshotManager,
    getPeerRuntime: () => wsServer?.getPeerRuntime(),
    ambleRoutingProvider: (callerAgentId) =>
      routingEntryVisibleToCaller(
        {
          ownerOf: (id) => agentManager.getAgent(id)?.owner,
          principalOf: (id) => remoteOwner.access.requirePrincipal(id),
        },
        callerAgentId,
      )
        ? ambleRouting.coordinator.providerEntry()
        : null,
    routingUsageForProvider: (providerId) =>
      ambleRouting.coordinator.connectionUsageFor(providerId),
    daemonConfigStore,
    resolveTargetUsageReports: async (targets) => {
      if (daemonConfigStore.get().usage?.enabled === false) return targets.map(() => []);
      const scopes = targets.map((target) =>
        providerSnapshotManager.resolveTargetUsageScope(target).catch((err) => {
          logger.warn({ err, provider: target.provider }, "Failed to resolve target usage scope");
          return null;
        }),
      );
      return pluginRuntime.resolveTargetUsageReports(scopes, { maxWaitMs: 1500 });
    },
    github,
    workspaceGitService,
    projectConfigStore,
    worktreeManagers: pluginRuntime,
    workspaceArchiveOperations,
    createWorkspaceArchive: createDaemonWorkspaceArchive,
    assertWorkspaceAutomationAllowed: (guardedWorkspaceId) =>
      assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, guardedWorkspaceId),
    isCheckoutUntrusted: (checkoutPath) => isCheckoutUntrusted(workspaceRegistry, checkoutPath),
    findWorkspaceIdForCwd: findWorkspaceIdForCwdExternal,
    listActiveWorkspaces: listActiveWorkspacesExternal,
    archiveWorkspaceRecord: (workspaceId, archivedAt) =>
      archiveWorkspaceRecordExternal(workspaceId, undefined, archivedAt),
    lifecycle: pluginRuntime,
    emitWorkspaceUpdatesForWorkspaceIds: emitWorkspaceUpdatesExternal,
    workspaceRegistry,
    projectRegistry,
    workspaceRuntimeStore,
    getArchivingAt: (workspaceId) => workspaceArchiveOperations.getArchivingAt(workspaceId),
    createDirectoryWorkspace: async (cwd, title, projectId, context) => {
      const workspace = await workspaceProvisioning.createWorkspaceForDirectory(
        cwd,
        title,
        projectId,
        context,
      );
      await emitWorkspaceUpdatesExternal([workspace.workspaceId]);
      return workspace;
    },
    createManagedDirectoryWorkspace: async (input) => {
      const workspace = await workspaceProvisioning.createWorkspaceForManagedDirectory(input);
      await emitWorkspaceUpdatesExternal([workspace.workspaceId]);
      return workspace;
    },
    workspaceScripts: createWorkspaceScriptsService({
      appIdle: appIdle.registry,
      serviceProxy,
      scriptRuntimeStore,
      terminalManager,
      projectConfigStore,
      tunnelManager,
      workspaceRegistry,
      projectRegistry,
      getDaemonTcpPort: () => (boundListenTarget?.type === "tcp" ? boundListenTarget.port : null),
      serviceProxyPublicBaseUrl,
      workspaceRuntimeStore,
      getDaemonTcpHost: () => (boundListenTarget?.type === "tcp" ? boundListenTarget.host : null),
      resolveScriptHealth: (workspaceId, scriptName) =>
        scriptHealthMonitor.getHealthForScript(workspaceId, scriptName),
      logger,
      emit: (message) => wsServer?.broadcast(wrapSessionMessage(message)),
      publishStatusUpdate: (message) => wsServer?.publishScriptStatusUpdate(message),
      spawnWorkspaceScript,
      assertAutomationAllowed: (workspaceId) =>
        assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, workspaceId),
      getGlobalServicePorts: () => daemonConfigStore.readServicePorts(),
      lifecycle: pluginRuntime,
    }),
    markWorkspaceArchiving,
    clearWorkspaceArchiving,
    ensureWorkspaceForCreate: createAgentCommandDependencies.ensureWorkspaceForCreate,
    createPaseoWorktree: createAgentCommandDependencies.createPaseoWorktree,
    toolsConfig: getCurrentToolsConfig(),
    browserToolsEnabled: browserToolsPolicy.isEnabled(),
    browserToolsBroker,
    workOnThisComputerBroker,
    paseoToolPolicy:
      runtime.paseoToolPolicy ??
      (runtime.callerAgentId ? agentManager.getPaseoToolPolicy(runtime.callerAgentId) : undefined),
    paseoHome: config.paseoHome,
    worktreesRoot: config.worktreesRoot,
    callerAgentId: runtime.callerAgentId,
    enableVoiceTools: runtime.enableVoiceTools,
    voiceOnly: runtime.voiceOnly,
    integrationContext: integrationContextService,
    serviceConnections: serviceConnectionTools,
    multitaskTaskQueue,
    siteLogins,
    checkoutVault,
    proactiveNudges,
    proactivitySettings,
    keyBroker: keyBroker.keys,
    secureKeys,
    agentExtensions: {
      resolveAccess: (agentId) =>
        wsServer?.resolveAgentWorkflowAccess(agentId, { retainPlacement: true }) ??
        Promise.resolve(null),
      list: () => pluginRuntime.getAgentTools(),
      current: (id, generation) => pluginRuntime.isAgentToolCurrent(id, generation),
      invoke: (id, action, generation, input) =>
        pluginRuntime.invokeAgentTool(id, action, generation, input),
    },
    resolveSpeakHandler: (agentId) => wsServer?.resolveVoiceSpeakHandler(agentId) ?? null,
    resolveCallerContext: (agentId) => wsServer?.resolveVoiceCallerContext(agentId) ?? null,
    ...(workspaceManagement?.artifacts
      ? {
          artifacts: {
            service: workspaceManagement.artifacts,
            resolveAccess: (agentId: string) =>
              wsServer?.resolveAgentWorkflowAccess(agentId) ?? Promise.resolve(null),
          },
        }
      : {}),
    logger,
  });
  // Omit host memory tools when memory/search is off for the caller (ordinary agents by default).
  const createAgentToolCatalog = (runtime: AmbleToolRuntimeContext) =>
    createFilteredAgentToolCatalog(createAgentToolHostDependencies(runtime));
  const getCurrentToolsConfig = () => resolveDaemonToolsFromMutableConfig(daemonConfigStore.get());
  const mcpServer = new PaseoMcpServer({
    database,
    config: {
      read: () => daemonConfigStore.readMcpServer(),
      update: (change) => daemonConfigStore.updateMcpServer(change),
    },
    getDaemonAddress: () =>
      boundListenTarget?.type === "tcp"
        ? { host: boundListenTarget.host, port: boundListenTarget.port }
        : null,
    tunnels: tunnelManager,
    createMcpServer: async (permissions) =>
      createAmbleMcpServer(
        await createAmbleToolCatalog({
          ...createAgentToolHostDependencies({}),
          toolsConfig: undefined,
          allowedPermissions: new Set(permissions),
          hosts: () => {
            if (!wsServer) throw new Error("Daemon is not accepting host operations");
            return wsServer.toolHosts(permissions);
          },
        }),
        { name: "amble", version: daemonVersion },
      ),
    logger: logger.child({ module: "mcp-server" }),
  });
  mcpServerRoutes = mcpServer.routes;
  let mcpEnabled = runtimeSettings.mcpEnabled;
  const setAgentProviderToolsEnabled = (enabled: boolean) => {
    agentProviderRuntime.setPaseoToolCatalogFactory(
      enabled ? () => createAmbleAgentToolManifest(createAgentToolHostDependencies({})) : null,
    );
  };
  agentManager.setPaseoToolCatalogFactory(createAgentToolCatalog);
  const initialInject = mcpEnabled && getCurrentToolsConfig().enabled;
  agentManager.setPaseoToolsEnabled(initialInject);
  // Remote MCP sign-in (ADR-0150). Tokens stay in a host-private file; agents receive a launch
  // copy of the registry with a Bearer header, never the saved registry itself.
  const mcpOauth = new McpOauthService({
    store: new McpOauthStore(path.join(config.paseoHome, "mcp-oauth", "tokens.json")),
    openUrl: openUrlOnHost,
  });
  let hostMcpGeneration = 0;
  const applyHostMcpServers = async (lookaheadMs?: number) => {
    const generation = ++hostMcpGeneration;
    const registry = McpServerRegistrySchema.parse(daemonConfigStore.get().mcp?.servers ?? {});
    // The plain registry applies immediately so an edit never waits for a token refresh.
    agentManager.setHostMcpServers(registry);
    const withTokens = await withOauthHeaders(registry, mcpOauth, lookaheadMs).catch(
      () => registry,
    );
    if (generation === hostMcpGeneration) agentManager.setHostMcpServers(withTokens);
  };
  void applyHostMcpServers();
  mcpOauth.onChange(() => void applyHostMcpServers());
  // Refresh tokens that expire within five minutes. A running agent keeps the token it
  // launched with; the next launch or reload gets the new one.
  const mcpOauthTimer = setInterval(() => void applyHostMcpServers(5 * 60_000), 60_000);
  mcpOauthTimer.unref();
  setAgentProviderToolsEnabled(initialInject);

  // Owner-only connector catalogue (ADR-0161). Definitions are static; account secrets stay in
  // host-private files and registry entries are ordinary MCP servers reached through the
  // existing Tools and Bots connections path.
  const connectors = new ConnectorsService({
    home: config.paseoHome,
    planAllows: planIncludesConnections,
    accounts: new ConnectorAccountStore(path.join(config.paseoHome, "connectors", "accounts.json")),
    oauth: mcpOauth,
    agents: agentManager,
    registry: {
      read: () => daemonConfigStore.get().mcp?.servers ?? {},
      write: (write) => {
        const result = applyMcpRegistryWrite({
          current: daemonConfigStore.get().mcp?.servers ?? {},
          write,
          persist: (resolved) => void daemonConfigStore.patchSync({ mcp: { ...resolved } }),
        });
        if (result.ok) void applyHostMcpServers();
        return result;
      },
    },
  });

  {
    const agentMcpRoute = "/_internal/mcp/agents";

    // Stateless serving: createMcpHandler builds a fresh server per request and
    // serves both protocol eras — modern 2026-07-28 (per-request envelope) and
    // 2025-era clients through its stateless legacy fallback. No per-session
    // state is retained between requests, matching the previous
    // `sessionIdGenerator: undefined` transport.
    const createAgentMcpSession = async (
      callerAgentId?: string,
      options?: { voiceOnly?: boolean; routingEntryOwner?: true | undefined },
    ) => {
      if (callerAgentId && !options?.voiceOnly && agentManager.getAgent(callerAgentId))
        await agentManager.refreshPluginTools(callerAgentId);
      const agentMcpServer = await createAgentMcpServer(
        createAgentToolHostDependencies({
          callerAgentId,
          paseoToolPolicy: callerAgentId
            ? agentManager.getPaseoToolPolicy(callerAgentId)
            : undefined,
          voiceOnly: options?.voiceOnly,
          routingEntryOwner: options?.routingEntryOwner,
        }),
      );

      const { createMcpHandler } = await import("@modelcontextprotocol/server");
      const handler = createMcpHandler(() => agentMcpServer, {
        legacy: "stateless",
        onerror: (err: Error) => {
          logger.error({ err }, "Agent MCP transport error");
        },
      });
      return { handler };
    };

    const runAgentMcpRequest = async (
      req: express.Request,
      res: express.Response,
    ): Promise<void> => {
      // The disabled state and authentication ran before body parsing (createAgentMcpAuthMiddleware).
      // A per-agent token names its agent whatever the URL says.
      const bearer = extractHttpBearerToken(req.header("authorization"));
      const boundAgentId = bearer ? agentMcpTokens.resolve(bearer) : null;
      const callerAgentId = boundAgentId ?? resolveMcpCaller(req.query.callerAgentId);
      const voiceActive = Boolean(callerAgentId && hasActiveVoiceTools(callerAgentId));
      if (config.mcpDebug) {
        logger.debug(
          {
            method: req.method,
            url: req.originalUrl,
            sessionId: req.header("mcp-session-id"),
            authorization: req.header("authorization") ? MCP_DEBUG_SECRET : undefined,
            body: describeMcpDebugPayload(req.body),
          },
          "Agent MCP request",
        );
      }
      try {
        // Stateless: GET (standalone SSE) and DELETE (session termination) have no
        // meaning without sessions. The MCP client tolerates 405 on the GET stream
        // and never issues a DELETE because it is never handed a session id.
        if (req.method !== "POST") {
          res.status(405).json({
            jsonrpc: "2.0",
            error: {
              code: -32000,
              message: "Method not allowed",
            },
            id: null,
          });
          return;
        }
        // An agent that is still opening may only discover its tools.
        if (
          callerAgentId &&
          !agentManager.getAgent(callerAgentId) &&
          agentManager.openingAgentDiscovery.refuses(callerAgentId, req.body)
        ) {
          res.status(401).json({ error: "Unauthorized" });
          return;
        }
        const policy = callerAgentId ? agentManager.getPaseoToolPolicy(callerAgentId) : undefined;
        const generalAmbleToolsEnabled =
          mcpEnabled && agentManager.isPaseoToolsEnabled() && isAmbleToolPolicyEnabled(policy);
        const voiceOnly = voiceActive && !generalAmbleToolsEnabled;
        // Authentication already required the owner pipe or a credential for an unscoped URL.
        const owner =
          !boundAgentId &&
          !Object.hasOwn(req.query, "callerAgentId") &&
          (isOwnerSocket(req.socket) || isLoopbackRemoteAddress(req.socket.remoteAddress));
        const { toNodeHandler } = await import("@modelcontextprotocol/node");
        const { handler } = await createAgentMcpSession(callerAgentId, {
          voiceOnly,
          routingEntryOwner: owner ? true : undefined,
        });
        try {
          // express.json() already consumed the stream, so hand the parsed body over.
          await toNodeHandler(handler)(
            req as unknown as IncomingMessage,
            res as unknown as ServerResponse,
            req.body,
          );
        } finally {
          await handler.close();
        }
      } catch (err) {
        logger.error({ err }, "Failed to handle Agent MCP request");
        if (!res.headersSent) {
          res.status(500).json({
            jsonrpc: "2.0",
            error: {
              code: -32603,
              message: "Internal MCP server error",
            },
            id: null,
          });
        }
      }
    };

    const handleAgentMcpRequest: express.RequestHandler = (req, res) => {
      void runAgentMcpRequest(req, res);
    };

    app.post(agentMcpRoute, handleAgentMcpRequest);
    app.get(agentMcpRoute, handleAgentMcpRequest);
    app.delete(agentMcpRoute, handleAgentMcpRequest);
    logger.info({ route: agentMcpRoute, enabled: mcpEnabled }, "Agent MCP route mounted");

    loopbackAgentEndpoint = createLoopbackAgentEndpoint({
      // A socket or pipe daemon gives its agents MCP over that local channel only, so the
      // loopback endpoint serves it terminal activity and refuses MCP.
      authorizeAgentMcpRequest: (req, res, next) => {
        if (boundListenTarget?.type !== "tcp") {
          res.status(404).json({ error: "Agent MCP endpoint disabled" });
          return;
        }
        authorizeAgentMcpRequest(req, res, next);
      },
      handleAgentMcpRequest,
      handleTerminalActivityRequest,
    });
  }

  logger.info({ elapsed: elapsed() }, "Bootstrap complete, ready to start listening");

  // Calls a restart cut off are fenced here, and the provider tool hook reads the same store.
  const effectFences = new EffectFenceStore(path.join(config.paseoHome, "restart-fences"));
  setEffectFences(effectFences);
  // COMPAT(amble): Amble's unfinished-turn recovery runs after host services are ready.
  const agentRestartRecovery = new AgentRestartRecovery({
    processes: {
      isInterrupted: (id) => agentProcesses.isInterrupted(id),
      wasTakenOver: (id) => agentProcesses.wasTakenOver(id),
      discard: (id) => agentProcesses.discard(id),
      discardUnclaimed: () => agentProcesses.discardUnclaimed(),
    },
    enabled: () => daemonConfigStore.get().resumeOnStartup !== false,
    claim: (id) => agentStorage.claimRestartRecovery(id),
    abandon: (id) => agentStorage.dropRestartRecovery(id),
    list: async () =>
      (await agentStorage.listAll()).filter(
        (record) =>
          record.config?.managerCoordinator !== true &&
          !managerHost?.service.isManagerExecutionRecovery(record.id, record.restartRecovery ?? {}),
      ),
    get: (id) => agentStorage.get(id),
    isRunning: (id) => agentManager.hasInFlightRun(id),
    restore: async (id, initializationAdmission) => {
      await ensureUnarchivedAgentLoaded(id, {
        agentManager,
        agentStorage,
        logger,
        initializationAdmission,
      });
    },
    authorize: createRestartRecoveryAuthorization({
      getAgent: (id) => agentManager.getAgent(id),
      authority: {
        workspaces: workspaceRegistry,
        projects: projectRegistry,
        principal: (id) => remoteOwner.access.requirePrincipal(id),
        // Model lending is Developer-only and retired; Owner sessions hold every model.
        allowsModel: () => true,
        isRemoteProvider: (provider) => agentManager.isRemoteModelProvider(provider),
      },
    }),
    // Read live so a resume prompt changed after startup applies to the next recovery.
    prompt: async (id) => {
      const rows = await agentManager.getTimeline(id).catch(() => []);
      const configured = resolveRestartRecoveryPrompt(daemonConfigStore.get().resumePrompt);
      // Fence what the restart cut off before the agent can repeat it (effect-fence.ts).
      const record = await agentStorage.get(id).catch(() => null);
      const fenced = await reconcileUncertain(rows, record?.cwd ?? process.cwd()).catch(() => []);
      await effectFences.replace(id, fenced).catch((error) => {
        logger.warn({ err: error, agentId: id }, "Could not record the restart effect fence");
      });
      return withFenceNote(
        withCutOffStep(configured, RESTART_RECOVERY_PROMPT, describeCutOffStep(rows)),
        RESTART_RECOVERY_PROMPT,
        fenced,
      );
    },
    continue: createRestartRecoveryContinuation({
      getRecord: (id) => agentStorage.get(id),
      manager: agentManager,
      warn: (id, code) => logger.warn({ agentId: id, code }, "Restarted agent turn failed"),
    }),
    failed: async (id, code) => {
      if (agentManager.getAgent(id) && !agentManager.hasInFlightRun(id))
        await agentManager.closeAgent(id);
      await agentStorage.markRestartRecoveryFailed(id, code);
    },
    warn: (id, code) => logger.warn({ agentId: id, code }, "Agent restart recovery failed"),
  });

  const { onLifecycleIntent } = config;
  managerLifecycle = createHostManagerLifecycle({
    home: config.paseoHome,
    serverId,
    hasApprovedWork: () => {
      // Without Manager nothing approved can be running, so quitting may stop the daemon.
      if (config.isDev !== true) return false;
      if (!managerHost) throw new Error("MANAGER_UNAVAILABLE");
      return managerHost.store.listApprovedBackgroundTasks().length > 0;
    },
    shutdown:
      onLifecycleIntent &&
      ((requestId, reason) => {
        wsServer?.prepareForShutdown();
        agentManager.prepareForShutdown();
        onLifecycleIntent({
          type: "shutdown",
          clientId: "manager-lifecycle-owner-ipc",
          requestId,
          reason,
          // Nothing is left running for a successor: the app that asked is quitting.
          keepTerminals: false,
        });
      }),
  });

  function logListening(boundTarget: ListenTarget) {
    if (boundTarget.type === "tcp") {
      logger.info(
        {
          host: boundTarget.host,
          port: boundTarget.port,
          authRequired: !!passwordStore.getPasswordHash(),
          elapsed: elapsed(),
        },
        `Server listening on http://${boundTarget.host}:${boundTarget.port}`,
      );
    } else {
      logger.info(
        {
          path: boundTarget.path,
          authRequired: !!passwordStore.getPasswordHash(),
          elapsed: elapsed(),
        },
        `Server listening on ${boundTarget.path}`,
      );
    }
    if (passwordStore.getPasswordHash()) {
      logger.info("Daemon password authentication enabled");
    }
  }

  async function initializeAgentEndpoint(boundTarget: ListenTarget) {
    if (!loopbackAgentEndpoint) {
      throw new Error("Loopback agent endpoint was not initialized");
    }
    const startedAgentEndpoint = await loopbackAgentEndpoint.start(boundTarget);
    if (startedAgentEndpoint.dedicated) {
      logger.info(
        {
          host: startedAgentEndpoint.target.host,
          port: startedAgentEndpoint.target.port,
          elapsed: elapsed(),
        },
        `Internal loopback agent endpoint listening on http://${startedAgentEndpoint.target.host}:${startedAgentEndpoint.target.port}`,
      );
    }
    // Socket and pipe daemons inject their local channel instead of a TCP URL.
    const mcpBaseUrl = boundTarget.type === "tcp" ? loopbackAgentEndpoint.getMcpBaseUrl() : null;
    agentManager.setMcpBaseUrl(
      !mcpEnabled || config.mcpInjectIntoAgents === false ? null : mcpBaseUrl,
    );
    agentManager.setVoiceMcpBaseUrl(mcpBaseUrl);
    const mcpSocketPath = boundTarget.type === "tcp" ? null : boundTarget.path;
    agentManager.setMcpSocketPath(
      mcpEnabled && config.mcpInjectIntoAgents !== false ? mcpSocketPath : null,
    );
    const syncAgentToolsState = () => {
      const currentTools = getCurrentToolsConfig();
      const inject = mcpEnabled && currentTools.enabled;
      agentManager.setPaseoToolsEnabled(inject);
      setAgentProviderToolsEnabled(inject);
      agentManager.setMcpBaseUrl(inject ? mcpBaseUrl : null);
      agentManager.setMcpSocketPath(inject ? mcpSocketPath : null);
    };
    syncAgentToolsState();
    daemonConfigStore.onFieldChange("mcp.servers", () => {
      void applyHostMcpServers();
    });
    daemonConfigStore.onFieldChange("mcp.enabled", (value) => {
      mcpEnabled = value !== false;
      syncAgentToolsState();
    });
    daemonConfigStore.onFieldChange("tools", () => {
      syncAgentToolsState();
    });
    // COMPAT(legacyToolsConfig): added in v0.18.2, keep older config watchers in sync.
    daemonConfigStore.onFieldChange("mcp.injectIntoAgents", () => {
      syncAgentToolsState();
    });
    daemonConfigStore.onFieldChange("browserTools.enabled", () => {
      syncAgentToolsState();
    });
    daemonConfigStore.onFieldChange("defaultSystemPrompt", (value) => {
      agentManager.setDefaultSystemPromptEnabled(value === true);
    });
    daemonConfigStore.onFieldChange("appendSystemPrompt", (value) => {
      agentManager.setAppendSystemPrompt(typeof value === "string" ? value : "");
    });
    return mcpBaseUrl;
  }

  const start = async () => {
    let mainStarted = false;
    try {
      let machineKindTimeout: ReturnType<typeof setTimeout> | null = null;
      await Promise.race([
        hostMachineKindReady,
        new Promise<void>((resolve) => {
          machineKindTimeout = setTimeout(resolve, 150);
          machineKindTimeout.unref();
        }),
      ]).finally(() => {
        if (machineKindTimeout) clearTimeout(machineKindTimeout);
      });
      // Revocation closes over later-composed owners. Reconcile only after composition has
      // completed, before opening any client listener.
      reviewerPairing.reconcile((id) => remoteOwner.access.revoke(id));
      await localPublish.initialize();
      if (serviceProxyListenTarget) {
        const boundServiceProxyTarget = await serviceProxy.startStandalone({
          listenTarget: serviceProxyListenTarget,
        });
        serviceProxyListenTarget = boundServiceProxyTarget;
        logger.info(
          {
            listen: formatListenTarget(serviceProxyListenTarget),
            publicBaseUrl: serviceProxyPublicBaseUrl,
            elapsed: elapsed(),
          },
          "Service proxy listening",
        );
      }

      const startOwner = dependencies.startOwnerListener ?? startOwnerListener;
      const ownerIsSoleListener =
        listenTarget.type === "socket" && isUnixOwnerEndpoint(config.paseoHome, listenTarget.path);
      ownerIpcServesOwnerRoutes = ownerIsSoleListener;
      ownerListener = await startOwnerIpcListener({
        startOwner,
        paseoHome: config.paseoHome,
        httpServer,
        ownerIsSoleListener,
        logger,
      });

      const sharedEndpoint =
        listenTarget.type === "socket" &&
        ownerListener !== null &&
        path.resolve(listenTarget.path) === path.resolve(ownerListener.endpoint);
      if (listenTarget.type === "socket" && !sharedEndpoint) {
        await removeStaleUnixSocket(listenTarget.path);
      }
      // Start main HTTP server
      await new Promise<void>((resolve, reject) => {
        const onError = (err: Error) => {
          httpServer.off("listening", onListening);
          reject(err);
        };
        const onListening = () => {
          httpServer.off("error", onError);
          mainStarted = true;
          const logAndResolve = async () => {
            boundListenTarget = resolveBoundListenTarget(listenTarget, httpServer);
            const mcpBaseUrl = await initializeAgentEndpoint(boundListenTarget);
            const {
              relayEnabled,
              relayEndpoint,
              relayPublicEndpoint,
              relayUseTls,
              relayPublicUseTls,
            } = resolveBootstrapRelaySettings(config);
            logListening(boundListenTarget);

            wsServer = new VoiceAssistantWebSocketServer(
              httpServer,
              logger,
              serverId,
              agentManager,
              agentStorage,
              downloadTokenStore,
              config.paseoHome,
              daemonConfigStore,
              mcpBaseUrl,
              {
                getAllowedOrigins: () => allowedOrigins,
                getHostnames: () => configuredHostnames,
                daemonStatusRpc: dependencies.serverFeatureOverrides?.daemonStatusRpc,
                relayConfig: dependencies.serverFeatureOverrides?.relayConfig,
                lockedHost,
                recoveredDatabase,
                restartRecovery: restartRecoveryNotice,
                webAccess,
                computerUse,
                agentPreviewActivity: {
                  native: agentPreview,
                  browser: botsLiveBrowser.activity,
                  listServices: (workspaceId) => privatePreviewScripts.list(workspaceId),
                },
                messageReactions,
                hostMemory,
                chatArtifacts: chatArtifacts.service,
                authenticatedRoutes: () => ({
                  authenticatedLanOffer: ownerLanOffer(),
                  authenticatedOverlayOffer: ownerOverlay.offer(),
                }),
                peerRuntime: createPeerRuntime({ paseoHome: config.paseoHome }),
                // The local preview endpoints and the sample session own their upgrade paths.
                excludedUpgradePaths: previewTestSecretFile
                  ? [...LOCAL_PREVIEW_UPGRADE_PATHS, PREVIEW_TEST_SESSION_PATH]
                  : [...LOCAL_PREVIEW_UPGRADE_PATHS],
                startPaused: true,
                workspaceFileObserver,
                languageServices,
                projectConfigStore,
              },
              workspaceAutoName,
              workspaceRuntimeStore,
              daemonAuth,
              speechService,
              terminalManager,
              {
                finalTimeoutMs: config.dictationFinalTimeoutMs,
              },
              daemonVersion,
              (intent) => {
                try {
                  config.onLifecycleIntent?.(intent);
                } catch (error) {
                  logger.error({ err: error, intent }, "Failed to handle daemon lifecycle intent");
                }
              },
              projectRegistry,
              workspaceRegistry,
              scheduleService,
              checkoutDiffManager,
              serviceProxy,
              scriptRuntimeStore,
              handleBranchChange,
              () => (boundListenTarget?.type === "tcp" ? boundListenTarget.port : null),
              () => (boundListenTarget?.type === "tcp" ? boundListenTarget.host : null),
              (workspaceId, scriptName) =>
                scriptHealthMonitor.getHealthForScript(workspaceId, scriptName),
              workspaceGitService,
              github,
              config.pushNotificationSender,
              providerSnapshotManager,
              {
                listen: formatListenTarget(boundListenTarget ?? listenTarget),
                getListenStatus: listeners.refreshStatus,
                isTailscaleEndpoint: listeners.isTailscaleEndpoint,
                setTailscaleEnabled: (enabled, localEndpoint, confirmed) =>
                  daemonConfigStore.setTailscaleEnabled(enabled, localEndpoint, confirmed),
                worktreesRoot: config.worktreesRoot,
                get appBaseUrl() {
                  return appBaseUrl;
                },
                desktopManaged: config.desktopManaged === true,
                issueOwnerEnrollment: (approval) => {
                  webAccess.requireInvitationRelay();
                  const issued = remoteOwner.access.approve(approval);
                  return {
                    kind: OWNER_V1_EMIT,
                    code: issued.code,
                    permissions: issued.permissions,
                  };
                },
                relayControl,
                getRelayConfig: () => ({
                  ...(relayRuntime?.getConfig() ?? {
                    enabled: daemonConfigStore.get().relay?.enabled ?? relayEnabled,
                    endpoint: relayEndpoint,
                    publicEndpoint: relayPublicEndpoint,
                    useTls: relayUseTls,
                    publicUseTls: relayPublicUseTls,
                  }),
                  requireProtectedSecurity:
                    daemonConfigStore.get().relay?.requireProtectedSecurity !== false,
                }),
              },
              serviceProxyPublicBaseUrl,
              browserToolsBroker,
              hubRelationships,
              workspaceSetupRuntime,
              pluginRuntime,
              orchestrationSkills,
              workspaceLabelService,
              workspaceArchiveOperations,
              config.pushNotifications,
              tunnelManager,
              agentMessageQueueStore,
              voipRing,
              workOnThisComputerBroker,
              mcpServer,
              workspaceArchiveFactory,
              projectIconStore,
            );
            if (previewTestSecretFile)
              closePreviewTestSession = await mountPreviewTestSession({
                server: httpServer,
                home: config.paseoHome,
                secretFile: previewTestSecretFile,
                projects: projectRegistry,
                workspaces: workspaceRegistry,
                mockCatalog: async () => {
                  const mock = initialAgentManagerState.clients.mock;
                  if (!mock) throw new Error("PREVIEW_TEST_MOCK_UNAVAILABLE");
                  return mock.fetchCatalog({ scope: "global", force: false });
                },
                agent: async (id) => {
                  const live = agentManager.getAgent(id);
                  if (live && live.config.provider !== "mock") return null;
                  return agentStorage.get(id);
                },
                // The plugin switch does not stop Amble's own add-ons, so the fixture session is
                // refused while any installed add-on is configured to run.
                pluginsEnabled: () =>
                  Object.values(daemonConfigStore.get().plugins ?? {}).some(
                    (source) => source.enabled !== false,
                  ),
                attach: (socket, admission) =>
                  wsServer!.attachExternalSocket(socket, undefined, admission),
                revoke: (id) => wsServer?.updatePrincipalPermissions(id, []),
                logger,
              });
            wsServer.setAmbleRouting(ambleRouting.service);
            wsServer.setCredentialPool(credentialPool.service);
            wsServer.setCloudCheckpoints(cloudCheckpoints);
            wsServer.setCloudRuntimeAdmission(cloudAdmission);
            wsServer.setCloudComputerId(cloudRuntimeConfig?.computerId ?? null);
            wsServer.setHarnessExperiments(harnessExperiments);
            wsServer.setSlackAgent(slackAgentService);
            wsServer.setBotNotifyLevels((agentId) => botsRuntime.agentNotifyLevel(agentId));
            wsServer.setSkillProposals(skillAuthoring.service);
            wsServer.setChannelAgent(channelAgentService);
            wsServer.setA2A(a2aService);
            wsServer.setExternalBots(externalBotsService);
            await channelAgentService?.start();
            void senderSchedules.resume();
            await a2aService?.start();
            await externalBotsService?.start();
            await slackAgentService?.start();
            wsServer.setBotPages(botsPagesHost);
            wsServer.setBotCapabilities(
              extendBotsSessionServices(botsCapabilities, {
                agUi: agUiHost,
                ...eventTriggerCapability(scheduleWebhooks, scheduleService),
              }),
            );
            wsServer.setLocalPublish(localPublish);
            if (workspaceManagement) wsServer.setWorkspaceManagement(workspaceManagement);
            wsServer.setMcpOauth(mcpOauth);
            wsServer.setConnectors(connectors);
            wsServer.setSpeechSettings(
              createSpeechSettingsService({
                store: daemonConfigStore,
                speech: speechService,
                paseoHome: config.paseoHome,
                logger,
              }),
            );
            wsServer.setProviderInstallation(providerInstallation);
            wsServer.setConnectedCliAgents(
              new ConnectedCliAgentService({
                paseoHome: config.paseoHome,
                workspaceRegistry,
                projectRegistry,
                agentManager,
                agentStorage,
                terminalManager,
                daemonConfigStore,
                providerInstallation,
              }),
            );
            wsServer.setWorkspaceShare(workspaceShare);
            wsServer.setTeamMemberOwner(teamAccess.owner);
            wsServer.setMediaRelay(mediaRelay);
            wsServer.setPairedDeviceManagement(
              createPairedDeviceManagement({
                serverId,
                access: remoteOwner.access,
                ownerLan: ownerLanSettings,
                previewLan: previewComposition.previewLanSettings,
                preview: privatePreview,
                projects: async () =>
                  (await projectRegistry.list())
                    .filter((project) => !project.archivedAt)
                    .map((project) => ({
                      projectId: project.projectId,
                      title: project.customName ?? project.displayName,
                    })),
                targets: previewComposition.listViewerAppTargets,
                streamSources: async () => daemonConfigStore.get().remoteDesktop?.streamApps ?? [],
                ownerOffer: buildInvitationOffer,
                previewOffer: previewComposition.currentPreviewOffer,
                pin: () => {
                  if (!ownerLan?.available()) throw new Error("OWNER_LAN_UNAVAILABLE");
                  return {
                    kind: OWNER_LAN_EMIT,
                    serverId,
                    daemonPublicKeyB64: daemonKeyPair.publicKeyB64,
                    endpoint: ownerLan.endpoint,
                  };
                },
              }),
            );
            const renderedPreviewEngine = new RenderedPreviewEngineBridge();
            previewRtcSessions = new PreviewRtcSessions(
              { serverId, daemonPublicKeyB64: daemonKeyPair.publicKeyB64 },
              () => wsServer?.refreshServerInfo(),
            );
            previewComposition.attachNativeMedia({
              rtc: previewRtcSessions,
              relayAllowed: () => privatePreview.entitlement.allows() && mediaRelay.isConfigured(),
              getTurnServers: () => mediaRelay.getTurnServers(),
            });
            wsServer.setPreviewRtc({
              sessions: previewRtcSessions,
              relayAllowed: () => mediaRelay.isConfigured(),
              relayConfigured: () => mediaRelay.isConfigured(),
              getTurnServers: () => mediaRelay.getTurnServers(),
              rendered: renderedPreviewEngine,
              authenticationAvailable: () => renderedPreviewEngine.supportsAuthentication(),
              available: () => true,
              isConfiguredService: async (target) => {
                const workspace = await workspaceRegistry.get(target.workspaceId);
                return Boolean(workspace && !workspace.archivedAt);
              },
            });
            wsServer.setStreamRelay({
              streamControlPlane,
              streamEngineRegistry,
              wholeDesktop: wholeDesktopService,
              remoteAccessTime,
              getHostTier: () => privatePreview.entitlement.tier(),
            });
            wsServer.setManagedVoice(managedVoice);
            if (managerHost) wsServer.setManagerHost(managerHost.control);
            if (managerPeer) wsServer.setManagerPeerHost(managerPeer.management);
            wsServer.setNativePreview(previewComposition.nativePreviews.factory);
            wsServer.setAppIdle(appIdle.registry);
            wsServer.setNativeDevelopment(previewComposition.nativeDevelopment);
            wsServer.setViewerApps(previewComposition.viewerApps);
            wsServer.setPreviewAccessManagement(previewComposition.accessManagement);
            wsServer.setPreviewOverlayDirect(() => previewComposition.previewOverlayAvailable());
            closeLocalPreviews = previewComposition.mountLocalPreviews(httpServer, {
              rtc: previewRtcSessions,
            });
            wsServer.setConnectedBuild(connectedBuild);
            wsServer.setSemanticSearch(semanticSearch);
            wsServer.setAgentHistoryCache(agentHistoryCache);
            wsServer.setIntegrationContext(integrationContextService);
            wsServer.setEngineeringSourceObservation(engineeringSourceFiles);
            providerSnapshotManager.installations.useManagedCopies(
              providerInstallation.managedCopies(),
            );
            providerInstallation.startAutomaticUpdates({
              config: daemonConfigStore,
              installations: providerSnapshotManager.installations,
              reportStatus: (status) =>
                daemonConfigStore.reportAutomaticProviderUpdateStatus(status),
              onInstalled: (provider) =>
                providerSnapshotManager.refreshSettingsSnapshot({ providers: [provider] }),
              hasRunningSessionsForProvider: (provider) =>
                hasLiveSessionsForProvider(
                  agentManager.listAgents({ includeInternal: true }),
                  daemonConfigStore.get().providers,
                  provider,
                ),
              onError: (code) =>
                logger.warn({ code }, "Automatic provider CLI update could not finish"),
            });
            wsServer.setOwnerAccountTransfer(new OwnerAccountTransferHost());
            // Wake-on-LAN online sync: the host issues a grant only while it is
            // signed in, and only for devices the owner opted in (default off,
            // persisted on the paired principal). The client sends the packet.
            wsServer.setHostWake(
              createHostWake({
                policy: {
                  allowed: (deviceId) =>
                    remoteOwner.access.wakeAllowed(
                      deviceId,
                      daemonConfigStore.get().features?.remoteAccess,
                    ),
                },
                hostAccount: { signedIn: () => accountHostBinding.currentBinding() !== null },
              }),
            );
            wsServer.setRevalidatePrincipal((principalId) =>
              remoteOwner.access.requirePrincipal(principalId),
            );
            wsServer.setHostAccountPrincipalCheck((principalId) => {
              const owner = accountAccessStore?.ownerAccountId();
              return !!owner && remoteOwner.access.allowsAccountOwner(principalId, owner);
            });
            pluginRuntime.bindPaseoSessionHost(wsServer);
            connectAgentMessageLifecycle(wsServer.agentMessages, wsServer.agentQueue, (agentId) =>
              wsServer?.evictAgentNotificationState(agentId),
            );
            // Queues are restored before anything can prompt an agent or observe it as finished.
            await wsServer.restorePreLoadSends();
            await wsServer.agentMessages.start({
              waitForResume: (agentId) =>
                restartRecovery.waitForResume(agentId, new AbortController().signal),
            });
            // Provider discovery and restored agents depend on the plugin providers. Start the
            // plugin load after the listener accepts clients, then wait so a client that connects
            // after start sees the shipped catalogue complete.
            // PR watches are restored before subscriptions evaluate whether targets have settled.
            await changeRequestWatches.start();
            await agentSubscriptions.start();
            await mcpServer.start().catch((error) => {
              logger.error({ err: error }, "MCP Server failed to start");
            });
            await listeners.apply(config.listen);
            wsServer.beginAcceptingConnections();
            await startPluginsInBackground({
              start: () => pluginRuntime.start(),
              afterLoad: () => {
                stopTrustedPluginUpdates = startTrustedPluginUpdates({
                  apply: () => pluginRuntime.applyTrustedUpdates(),
                  logger,
                });
                providerSnapshotManager.settlePluginProviders();
                restartRecovery.resumePending();
              },
              logger,
            });
            logger.info({ elapsed: elapsed() }, "Plugins loaded");
            // Composition has installed Bot admission, the wake observer and the Chords schedule
            // guard. Scheduled runs open agents, so dispatch also waits for plugin startup.
            await scheduleService.start();
            void proactiveNudges
              .start()
              .catch((err: unknown) => logger.warn({ err }, "Could not send held nudges"));
            // Bind failures are surfaced in owner-LAN state instead of a silent
            // `active: false`. EACCES/EPERM/EADDRINUSE most often mean a host
            // firewall or another process is holding the port.
            const reportOwnerLanStartFailure = (error: unknown) => {
              const cause = (error as NodeJS.ErrnoException | undefined)?.code;
              const blocked = cause === "EACCES" || cause === "EPERM" || cause === "EADDRINUSE";
              ownerLanSettings.markUnavailable(
                blocked ? "OWNER_LAN_FIREWALL" : "OWNER_LAN_UNAVAILABLE",
              );
              logger.warn(
                { code: "OWNER_LAN_UNAVAILABLE", cause },
                blocked
                  ? "Owner LAN listener is blocked. Allow Amble through the operating system firewall on the local network."
                  : "Selected owner LAN listener is unavailable",
              );
            };
            // Reopen the LAN door after sleep or a network change (owner-lan-rearm.ts).
            const bindOwnerLan = async (): Promise<boolean> => {
              try {
                ownerLan =
                  (await ownerLanSettings.start((selection) =>
                    startOwnerLanListener({
                      selection,
                      keyPair: daemonKeyPair.keyPair,
                      requests: directPairingRequests,
                      pairing: { access: remoteOwner.access, serverId },
                      allowsGuestProof: (proof) => workspaceShare.allowsLanProof(proof, serverId),
                      onClose: () => {
                        stopLanDiscovery();
                        stopLanDiscovery = () => {};
                        ownerLan = undefined;
                        ownerLanRearm.schedule();
                      },
                      accept: (socket) => {
                        if (!ownerLanSettings.selection()) {
                          socket.close(4003, "OWNER_LAN_UNAVAILABLE");
                          return;
                        }
                        remoteOwner.attach(
                          socket,
                          (admission) =>
                            wsServer!.attachExternalSocket(socket, undefined, {
                              ...admission,
                              attestedRoute: "lan",
                            }),
                          () => socket.close(4003, "OWNER_ADMISSION_DENIED"),
                          // The device that paired over the LAN asks this door for its preview
                          // offer (LAN first, ADR-0153); without it a Free LAN phone is always denied.
                          previewComposition.currentPreviewOffer,
                          ownerRelayOffer,
                          { overlayOffer: ownerOverlay.readyOffer },
                        );
                      },
                    }),
                  )) ?? undefined;
                if (ownerLan) {
                  stopLanDiscovery = advertiseAmble({
                    enabled: readAmbleEnv(process.env, "LAN_DISCOVERY") !== "0",
                    address: ownerLan.endpoint.address,
                    port: ownerLan.endpoint.port,
                    name: () => getHostName(),
                    onError: () => logger.warn("LAN discovery advertiser unavailable"),
                  });
                }
              } catch (error) {
                reportOwnerLanStartFailure(error);
              }
              return ownerLan !== undefined;
            };
            ownerLanRearm = createOwnerLanRearm({
              selection: () => ownerLanSettings.selection(),
              start: bindOwnerLan,
              onRearmed: () => logger.info("Owner LAN listener reopened"),
            });
            if (!(await bindOwnerLan())) ownerLanRearm.schedule();
            // The owner-LAN direct preview listener is the first candidate in the owner offer.
            // It starts only when a LAN preview selection exists; failure keeps overlay/relay.
            try {
              lanPreviewDirect =
                (await previewComposition.previewLanSettings.start((selection) =>
                  startDirectPreviewListener(
                    selection,
                    daemonKeyPair.keyPair,
                    privatePreview,
                    "lan",
                    undefined,
                    // Only while the control door is open: preview never admits a browser
                    // that could not already reach this computer directly.
                    (origin, protocols) =>
                      ownerLan?.available() === true &&
                      allowsPairedBrowser(origin, protocols, {
                        access: remoteOwner.access,
                        serverId,
                      }),
                  ),
                )) ?? undefined;
              lanPreviewEndpoint = lanPreviewDirect?.endpoint;
              lanPreviewAvailable = lanPreviewDirect !== undefined;
            } catch (error) {
              lanPreviewAvailable = false;
              logger.warn(
                {
                  code: "PREVIEW_LAN_UNAVAILABLE",
                  cause: (error as NodeJS.ErrnoException | undefined)?.code,
                },
                "Owner LAN preview listener is unavailable",
              );
            }
            // Overlay reconnect is owner opt-in and off by default (owner-overlay-host.ts).
            await ownerOverlay.start({
              listen: openOwnerOverlayDoor({
                keyPair: daemonKeyPair.keyPair,
                requests: directPairingRequests,
                remoteOwner,
                attachSession: (socket, admission) =>
                  wsServer!.attachExternalSocket(socket, undefined, {
                    ...admission,
                    attestedRoute: "overlay",
                  }),
                previewOffer: previewComposition.currentPreviewOffer,
                relayOffer: ownerRelayOffer,
                overlayOffer: ownerOverlay.readyOffer,
              }),
              preview: (selection, policy) =>
                startDirectPreviewListener(
                  selection,
                  daemonKeyPair.keyPair,
                  privatePreview,
                  "overlay",
                  policy,
                ),
              changed: () => wsServer?.refreshServerInfo(),
            });
            const relaySecurityLogger = logger.child({ module: "relay-security" });
            relayRuntime = createRelayRuntime({
              config: {
                // Host-owned Web Access gate AND the mutable relay config.
                enabled: webAccess.relayAllowed(),
                endpoint: relayEndpoint,
                publicEndpoint: relayPublicEndpoint,
                useTls: relayUseTls,
                publicUseTls: relayPublicUseTls,
              },
              logger,
              identitySecretKey: daemonKeyPair.keyPair.secretKey,
              attachSocket: (ws, metadata) =>
                admitSecuredRelaySocket(
                  ws,
                  {
                    daemonKeyPair: daemonKeyPair.keyPair,
                    logger: relaySecurityLogger,
                    requireProtectedMode: () =>
                      daemonConfigStore.get().relay?.requireProtectedSecurity !== false,
                    onOlderPeerRefused: () => wsServer?.noteOlderRelayDeviceRefused(),
                  },
                  async (secured) => {
                    if (!wsServer) throw new Error("WebSocket server is not ready");
                    // The relay is untrusted and the channel only proves the daemon. A relayed
                    // device must still enroll or present its credential: no principal, no
                    // session. Release v0.1.11 gated this door the same way.
                    remoteOwner.attach(
                      secured.socket,
                      (admission) =>
                        wsServer!.attachExternalSocket(
                          secured.socket,
                          {
                            ...metadata,
                            transport: "relay",
                            securityMode: secured.securityMode,
                          },
                          admission,
                        ),
                      (socket, raw) => privatePreview.attach(socket, raw),
                      previewComposition.currentPreviewOffer,
                      ownerRelayOffer,
                      { overlayOffer: ownerOverlay.readyOffer },
                    );
                  },
                ),
              serverId,
              clients: {
                count: () => wsServer?.countRelayClients() ?? 0,
                disconnect: () => wsServer?.disconnectRelayClients(),
              },
            });
            // Registered before "relay.enabled", so a change of both never dials the old relay.
            daemonConfigStore.onFieldChange("relay", () => {
              const relay = daemonConfigStore.get().relay;
              const current = relayRuntime?.getConfig();
              if (!current) return;
              relayRuntime?.reconfigure({
                endpoint: relay?.endpoint ?? current.endpoint,
                publicEndpoint: relay?.publicEndpoint ?? current.publicEndpoint,
                useTls: relay?.useTls ?? current.useTls,
                publicUseTls: relay?.publicUseTls ?? current.publicUseTls,
              });
            });
            daemonConfigStore.onFieldChange("relay.enabled", () => {
              webAccess.apply();
            });
            await hubRelationships.start();
          };

          logAndResolve().then(resolve, reject);
        };
        if (sharedEndpoint) {
          onListening();
          return;
        }
        httpServer.once("error", onError);
        httpServer.once("listening", onListening);

        if (listenTarget.type === "tcp") {
          httpServer.listen(listenTarget.port, listenTarget.host);
        } else {
          httpServer.listen(listenTarget.path);
        }
      });

      // Desktop-managed TCP daemons additionally expose owner pairing routes
      // on local IPC (see startDesktopOwnerIpcListener). The primary TCP
      // listen is preserved for the WebSocket API, agent MCP and CLI.
      ownerIpcListener = await startDesktopOwnerIpcListener({
        requestListener: app,
        paseoHome: config.paseoHome,
        desktopManaged: config.desktopManaged === true,
        listenTarget,
        logger,
      });
      if (ownerIpcListener && previewRtcSessions) {
        closeOwnerLocalPreviews = previewComposition.mountLocalPreviews(ownerIpcListener.server, {
          rtc: previewRtcSessions,
        });
      }

      desktopLoopback = await startDesktopLoopback({
        target: httpServer,
        port: loopbackPort,
        logger,
      });

      // Start speech service after listening so synchronous Sherpa native
      // model loading doesn't block the server from accepting connections.
      speechService.start();
      cloudRuntime?.start();
      await cloudProjectSync?.start().catch((error) => {
        logger.warn({ err: error }, "Cloud project sync did not start");
      });
      scriptHealthMonitor.start();
      await managerHost?.restore();
      multitaskTaskQueue?.start();
      void agentRestartRecovery
        .start()
        .catch(() =>
          logger.warn(
            { code: "AGENT_RESTART_RECOVERY_FAILED" },
            "Agent restart recovery unavailable",
          ),
        );
      // Every existing enrolled Bots agent gets the default hourly schedule once. The sidecar
      // marker means a schedule the owner deleted or paused is never recreated. Never blocks startup.
      void startAlwaysOnBackfill({
        directory: path.join(config.paseoHome, "bot", "schedule-guard"),
        scheduleService,
        listAgents: () => agentStorage.listAll(),
        isEnrolled: (agentId) => botsRuntime.isBotAgent(agentId),
        chosen: (dotId) => botsRunSchedules.chosen(dotId),
        assertRuntimeRunning: () => botsRuntime.assertOwnerRunning("owner"),
        log: (entry, message) => logger.info(entry, message),
      }).then(
        (result) => logger.info({ ...result }, "Bots always-on backfill settled"),
        (error) => logger.warn({ err: error }, "Bots always-on backfill failed"),
      );
    } catch (error) {
      multitaskTaskQueue?.stop();
      agentRestartRecovery.stop();
      runEvidenceAdmission.dispose();
      hostFolderAccess.close();
      await proactiveNudges.stop();
      await disposeWorkspaceReconciliation();
      await scheduleService.stop().catch(() => undefined);
      agentMcpTokens.clear();
      await ownerListener?.close().catch(() => undefined);
      ownerListener = null;
      unsubscribeInstanceSecrets();
      unsubscribePluginProviders();
      unsubscribeServiceTunnelStatus();
      await mcpServer.stop().catch(() => undefined);
      await tunnelManager.closeAll().catch(() => undefined);
      unsubscribeObservedUsage();
      stopTrustedPluginUpdates();
      await pluginRuntime.stopAllPlugins().catch(() => undefined);
      publicLinks.dispose();
      await serviceProxy.stopStandalone().catch(() => undefined);
      unsubscribeRunningAgentInvalidation();
      runningAgentCwdById.clear();
      await agentProviderRuntime.shutdown().catch(() => undefined);
      imageInput.close();
      await listeners.stop();
      await loopbackAgentEndpoint?.stop().catch(() => undefined);
      if (mainStarted) {
        httpServer.closeAllConnections();
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
      await wsServer?.agentMessages.close().catch(() => undefined);
      projectConfigStore.dispose();
      workspaceFileObserver.dispose();
      languageServices.dispose();
      try {
        await timeline.close();
        await closeTranscriptIndex(config.paseoHome);
        database.close();
      } finally {
        await releaseProcessLauncher().catch(() => undefined);
      }
      throw error;
    }
  };

  async function stopAgentIngress() {
    agentMcpTokens.clear();
    // Stop tracking plugin provider registrations before anything tears plugins
    // down, so plugin shutdown cannot withdraw a provider from under an agent
    // that is still open. Plugins themselves are stopped once every session
    // they serve has been closed, further down.
    unsubscribeInstanceSecrets();
    unsubscribePluginProviders();
    unsubscribeObservedUsage();
    unsubscribeRunningAgentInvalidation();
    runningAgentCwdById.clear();
    unsubscribeServiceTunnelStatus();
    // Stop outside apps before agents close, so no tool call starts work mid-shutdown.
    await mcpServer
      .stop()
      .catch((error) => logger.warn({ err: error }, "Failed to stop MCP Server"));
    await hubRelationships.stop();
    workOnThisComputerBroker.close();
    // Starts no more Git work from here on; the pass under way is awaited below.
    void disposeWorkspaceReconciliation();
    managerShutdownRequested = true;
    multitaskTaskQueue?.stop();
    agentRestartRecovery.stop();
    hostAccountRefresher?.close();
    scriptHealthMonitor.stop();
    unsubscribeIdleRuntimeCleanup();
    await idleRuntimeCleanup.close();
    // Freeze both ingress and registration before taking the agent closure snapshot.
    closePreviewTestSession?.();
    closeLocalPreviews?.();
    closeOwnerLocalPreviews?.();
    streamRelayHost?.close();
    remoteAccessTime.close();
    wholeDesktop?.agentDesktop?.revokeAll();
    wholeDesktop?.close();
    wsServer?.prepareForShutdown();
  }

  async function closeCloudRuntime() {
    await cloudRuntime?.close();
    await cloudProjectSync?.close();
    await cloudCheckpoints?.close();
    releaseCloudTerminalGuard();
  }

  async function closeServiceRuntimes() {
    scheduleWebhooks?.close();
    await channelAgentService?.dispose();
    await a2aService?.dispose();
    await externalBotsService?.dispose();
    await slackAgentService?.dispose();
    await workspaceManagement?.dispose();
    await harnessExperiments.dispose();
    runEvidenceAdmission.dispose();
    hostFolderAccess.close();
    await semanticSearch.service.dispose();
    await engineeringSourceFiles.close();
    await providerInstallation.close();
    managedVoice.close();
    await speechService.stop();
    await proactiveNudges.stop();
    await scheduleService.stop().catch(() => undefined);
    await relayRuntime?.stop().catch(() => undefined);
    ownerLanRearm.dispose();
    stopLanDiscovery();
    stopLanDiscovery = () => {};
    await ownerLan?.close().catch(() => undefined);
    ownerLan = undefined;
    await ownerOverlay.close();
    await stopDesktopOwnerIpcListener(ownerIpcListener).catch(() => undefined);
    ownerIpcListener = null;
    await desktopLoopback?.close().catch(() => undefined);
    desktopLoopback = null;
    remoteOwner.close();
    previewRtcSessions?.closeAll();
    lanPreviewEndpoint = undefined;
    lanPreviewAvailable = false;
    await lanPreviewDirect?.close().catch(() => undefined);
    lanPreviewDirect = undefined;
    disconnectAgentPreview();
    await agentPreview.dispose().catch(() => undefined);
    await previewComposition.dispose().catch(() => undefined);
    await listeners.stop();
    if (wsServer) {
      await wsServer.close();
    }
    pairings.close();
    forgeResolver.dispose();
    publicLinks.dispose();
    await serviceProxy.stopStandalone();
    await loopbackAgentEndpoint?.stop();
  }

  const stop = async (options?: {
    keepTerminals?: boolean;
    keepAgents?: boolean;
    chatDrainTimeoutMs?: number;
  }) => {
    try {
      clearInterval(mcpOauthTimer);
      if (browserHostAnnounceTimer) clearTimeout(browserHostAnnounceTimer);
      mcpOauth.dispose();
      autoRestart.dispose();
      credentialPool.runtime.dispose();
      const keepTerminals = options?.keepTerminals === true && config.terminalSurvival !== false;
      let terminalShutdownError: unknown = null;
      await stopAgentIngress();
      // Refuse new bot messages (with a notice), wait a bounded time for admitted turns, then
      // cut the rest short with an "interrupted, send again" notice; /stop stays honored.
      await drainChatAgents(
        { "channel-agent": channelAgentService, "slack-agent": slackAgentService },
        {
          timeoutMs: options?.chatDrainTimeoutMs ?? chatDrainTimeoutMs(),
          graceMs: chatDrainGraceMs(),
          log: logger,
        },
      );
      await closeCloudRuntime();
      await changeRequestWatches.close();
      await agentSubscriptions.close();
      // Queued messages stay saved. Only a dispatch already in flight is given time to commit.
      await withTimeout({
        promise: wsServer?.agentMessages.close() ?? Promise.resolve(),
        timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
        label: "finish agent message dispatches",
      }).catch((error) =>
        logger.warn({ err: error }, "Agent message dispatches did not finish before shutdown"),
      );
      contextHandoff?.close();
      finishedSubagentCleanup.close();
      await withTimeout({
        promise: finishedSubagentCleanup.settled(),
        timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
        label: "finish subagent cleanup",
      }).catch((error) => logger.warn({ err: error }, "Subagent cleanup did not finish"));
      agentManager.prepareForShutdown();
      await restartRecovery.captureRunningAgents();
      await closeAllAgents(logger, agentManager, (agent) =>
        Boolean(
          options?.keepAgents &&
          // Only what restart recovery will reopen; anything else would be ended on startup.
          !agent.internal &&
          agent.persistence?.sessionId &&
          agentProcesses.release(agent.id),
        ),
      );
      await managerPeer?.close();
      await managerHost?.dispose();
      multitaskTaskQueue?.dispose();
      await withTimeout({
        promise: pluginRuntime.drainEvents(),
        timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
        label: "drain plugin lifecycle events",
      }).catch((error) => logger.warn({ err: error }, "Plugin lifecycle events did not finish"));
      let shutdownFlushTimedOut = false;
      await withTimeout({
        promise: agentManager.flushForShutdown(),
        timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
        label: "flush agent shutdown tasks",
      }).catch((error) => {
        shutdownFlushTimedOut = true;
        logger.warn({ err: error }, "Agent shutdown tasks did not finish before provider shutdown");
      });
      detachAgentStoragePersistence();
      await agentStorage.flush().catch(() => undefined);
      memoryReview.close();
      await agentHistoryCacheRuntime
        .dispose()
        .catch(() =>
          logger.warn(
            { code: "AGENT_HISTORY_CACHE_UNAVAILABLE" },
            "Temporary chat snapshot could not finish saving",
          ),
        );
      await agentProviderRuntime.shutdown();
      imageInput.close();
      if (shutdownFlushTimedOut) {
        await withTimeout({
          promise: agentManager.flushForShutdown(),
          timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
          label: "flush agent shutdown tasks after provider shutdown",
        }).catch((error) =>
          logger.warn(
            { err: error },
            "Agent shutdown tasks did not finish after provider shutdown",
          ),
        );
        await agentStorage.flush().catch(() => undefined);
      }
      await withTimeout({
        promise: tunnelManager.closeAll(),
        timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
        label: "close active tunnels",
      }).catch((error) => logger.warn({ err: error }, "Failed to close active tunnels"));
      await pluginRuntime.stopAllPlugins();
      try {
        if (keepTerminals) {
          await terminalManager.detach();
          logger.info("Terminals left running for the next daemon");
        } else {
          await terminalManager.closeTerminals();
        }
      } catch (error) {
        // Finish the rest of the shutdown, then report it: the supervisor and `daemon stop`
        // retry the cleanup from the record the reaper kept.
        terminalShutdownError = error;
        logger.error({ err: error }, "Terminal shutdown failed");
      }
      agentTerminals.clear();
      windowsConsoleHostSweep.dispose();
      appIdle.dispose();
      scriptRuntimeStore.dispose();
      teamAccess.close();
      workspaceShare.close();
      disposeBotsParity();
      await chatArtifacts.dispose().catch(() => undefined);
      await headlessBrowserHost.dispose().catch(() => undefined);
      botsRuntime.dispose();
      await localPublish.dispose().catch(() => undefined);
      await mediaRelay.close(null).catch(() => undefined);
      unsubscribeHarnessProjects();
      unsubscribeContextHandoffConfig();
      unsubscribeContextHandoffWorkspaces();
      unsubscribeContextHandoffProjects();
      await closeServiceRuntimes();
      // Force-drop remaining sockets so httpServer.close() resolves promptly.
      // We've already closed wsServer (which sent ws-layer close frames) and
      // stopped every other service, so anything still attached is a TCP
      // socket whose higher-level shutdown hasn't fully released it (e.g.
      // upgraded WS sockets in the closing handshake, or HTTP keep-alive
      // sockets in CLOSE_WAIT). closeIdleConnections() does not catch
      // upgraded sockets, so we use closeAllConnections() here.
      httpServer.closeAllConnections();
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
      // Clean up socket files
      if (listenTarget.type === "socket") {
        await rm(listenTarget.path, { force: true });
      }
      await ownerListener?.close();
      ownerListener = null;
      if (terminalShutdownError) {
        throw terminalShutdownError;
      }
    } finally {
      // A failed shutdown step must not leave paseo.db open for the next daemon.
      await ownerListener?.close().catch(() => undefined);
      ownerListener = null;
      projectConfigStore.dispose();
      workspaceFileObserver.dispose();
      languageServices.dispose();
      await disposeWorkspaceReconciliation();
      try {
        await timeline.close();
        await closeTranscriptIndex(config.paseoHome);
        database.close();
      } finally {
        await releaseProcessLauncher().catch(() => undefined);
      }
    }
  };

  return {
    config,
    agentManager,
    agentStorage,
    terminalManager,
    tunnelManager,
    scriptRuntimeStore,
    serviceProxy,
    browserToolsBroker,
    attachPluginSocket: (pluginId, socket) => {
      if (!wsServer) throw new Error("Daemon is not accepting plugin sessions");
      return wsServer.attachPluginSocket(pluginId, socket);
    },
    start,
    stop,
    getListenTarget: () => boundListenTarget,
    getOwnerEndpoint: () => ownerListener?.endpoint,
    getServerId: () => serverId,
  };
}

/**
 * Closing an agent asks its provider to close the session and waits for the
 * answer. A provider that never answers must not hold the daemon open, so a
 * close that outlives this deadline is abandoned; `agentProviderRuntime`
 * shutdown runs next and rejects the request that was still pending.
 */
const AGENT_CLOSE_TIMEOUT_MS = 5_000;

async function closeAllAgents(
  logger: Logger,
  agentManager: AgentManager,
  leaveRunning: (agent: ManagedAgent) => boolean,
): Promise<void> {
  const agents = agentManager
    .listAgents({ includeInternal: true })
    .filter((agent) => !leaveRunning(agent));
  await Promise.all(
    agents.map(async (agent) => {
      try {
        await withTimeout({
          promise: agentManager.closeAgent(agent.id),
          timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
          label: `close agent ${agent.id}`,
        });
      } catch (err) {
        logger.error({ err, agentId: agent.id }, "Failed to close agent");
      }
    }),
  );
}

export function connectIdleRuntimeCleanupConfig(
  store: DaemonConfigStore,
  cleanup: Pick<ReturnType<typeof createIdleRuntimeCleanup>, "setEnabled">,
): () => void {
  cleanup.setEnabled(store.get().idleRuntimeCleanup !== false);
  return store.onFieldChange("idleRuntimeCleanup", (value) => cleanup.setEnabled(value !== false));
}
