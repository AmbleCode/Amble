import type { TeamMemberAccessCommand } from "@getpaseo/protocol/team-member";
import type { BotDocument } from "@getpaseo/protocol/bots";
import { assertHostAnswered } from "./host-answered.js";
import type { AgentProtections } from "@getpaseo/protocol/agent-protections";
import type {
  SkillProposalsOperation,
  SkillProposalsResult,
} from "@getpaseo/protocol/skill-proposals";
import { createConnectedBuildClient } from "../../connected-build.js";
import type { DangerousCommandMode } from "@getpaseo/protocol/dangerous-commands";
import type { PreapprovedOperation } from "@getpaseo/protocol/preapproved-chats";
import type { ToolApprovalRulesOperation } from "@getpaseo/protocol/tool-approval-rules";
import type { SandboxToolsSettings } from "@getpaseo/protocol/sandbox-tools";
import { createNativeArtifactExportClient } from "../../native-artifact-export.js";
import { createNativeBuildReadinessClient } from "../../native-build-readiness.js";
import {
  CloudCheckpointHostRequestSchema,
  type CloudCheckpointHostRequest,
} from "@getpaseo/protocol/cloud-workspace-checkpoints";
import {
  CloudCheckpointSessionResponseSchema,
  type CloudCheckpointSessionResult,
} from "@getpaseo/protocol/messages";
import type { SidebarSyncEntries } from "@getpaseo/protocol/sidebar-sync";
import type {
  SetupImportRequest,
  SetupImportPreview,
  SetupImportResult,
} from "@getpaseo/protocol/setup-import";
import type { AgentSetupScanResult, AgentSetupSource } from "@getpaseo/protocol/agent-setup-import";
import {
  BotKnowledgeAnyRequestSchema,
  BotKnowledgeResultSchema,
  type BotKnowledgeAnyRequest,
  type BotKnowledgeResult,
} from "@getpaseo/protocol/bot-knowledge";
import {
  BotRuntimeRequestSchema,
  BotRuntimeResultSchema,
  BotPauseRequestSchema,
  BotPausesSchema,
  BotNotifyRequestSchema,
  BotNotifyLevelsSchema,
  type BotNotifyRequest,
  type BotNotifyLevels,
  type BotPauseRequest,
  type BotPauses,
  type BotRuntimeRequest,
  type BotRuntimeResult,
} from "@getpaseo/protocol/bot-runtime";
import {
  BotResearchRequestSchema,
  BotResearchResultSchema,
  type BotResearchRequest,
  type BotResearchResult,
} from "@getpaseo/protocol/bot-research";
import {
  BotLearningRequestSchema,
  BotLearningResultSchema,
  type BotLearningRequest,
  type BotLearningResult,
} from "@getpaseo/protocol/bot-learning";
import {
  BotSlackToolsRequestSchema,
  BotSlackToolsResultSchema,
  type BotSlackToolsRequest,
  type BotSlackToolsResult,
} from "@getpaseo/protocol/bot-slack-tools";
import {
  BotComputerHostBrowserStatusSchema,
  BotComputerPolicyRequestSchema,
  BotComputerPolicyResultSchema,
  BotComputerAutoReviewRequestSchema,
  BotComputerAutoReviewResultSchema,
  BotComputerLegacyAutoReviewResultSchema,
  BotComputerEraseRequestSchema,
  BotComputerEraseResultSchema,
  BotComputerBrowserLogRequestSchema,
  BotComputerBrowserLogSchema,
  BotComputerSignInsRequestSchema,
  BotComputerSignInsSchema,
  type BotComputerSignIns,
  type BotComputerSignInsRequest,
  type BotComputerBrowserLog,
  type BotComputerBrowserLogRequest,
  type BotComputerEraseResult,
  type BotComputerAutoReviewRequest,
  type BotComputerAutoReviewResult,
  type BotComputerLegacyAutoReviewResult,
  BotComputerRequestSchema,
  BotComputerStatusSchema,
  type BotComputerHostBrowserStatus,
  type BotComputerPolicyRequest,
  type BotComputerPolicyResult,
  type BotComputerRequest,
  type BotComputerStatus,
} from "@getpaseo/protocol/bot-computer";
import {
  downgradeLiveBrowserRequest,
  BotLiveBrowserRequestSchema,
  BotLiveBrowserResultSchema,
  type BotLiveBrowserRequest,
  type BotLiveBrowserResult,
} from "@getpaseo/protocol/bot-live-browser";
import { botDesktopTimeoutMs } from "./bot-desktop-timeout.js";
import {
  BotDesktopRequestSchema,
  BotDesktopResultSchema,
  type BotDesktopRequest,
  type BotDesktopResult,
} from "@getpaseo/protocol/bot-desktop";
import {
  BotOwnerApprovalsRequestSchema,
  BotOwnerApprovalsResultSchema,
  type BotOwnerApprovalsRequest,
  type BotOwnerApprovalsResult,
} from "@getpaseo/protocol/bot-owner-approvals";
import {
  BotWorkflowsRequestSchema,
  BotWorkflowsResultSchema,
  type BotWorkflowsRequest,
  type BotWorkflowsResult,
} from "@getpaseo/protocol/bot-workflows";
import {
  BotConnectionsRequestSchema,
  BotConnectionsResultSchema,
  BotAccessRequestSchema,
  BotAccessResultSchema,
  BotAskKindsResultSchema,
  type BotAccessRequest,
  type BotAccessResult,
  type BotAskKindsResult,
  type BotConnectionsRequest,
  type BotConnectionsResult,
} from "@getpaseo/protocol/bot-connections";
import {
  BotSpecialistsRequestSchema,
  BotAccountSpecialistsRequestSchema,
  BotAccountSpecialistsResultSchema,
  BotSpecialistsResultSchema,
  type BotSpecialistsRequest,
  type BotSpecialistsResult,
} from "@getpaseo/protocol/bot-specialists";
import {
  BotPagesRequestSchema,
  BotPagesResultSchema,
  type BotPagesRequest,
  type BotPagesResult,
} from "@getpaseo/protocol/bot-pages";
import type { ProviderInstallSnapshot } from "@getpaseo/protocol/provider-install";
import type { TaskBudgetLimits, TaskBudgetSnapshot } from "@getpaseo/protocol/task-budgets";
import { SkillEffectivenessInputSchema } from "@getpaseo/protocol/skill-effectiveness";
import { AgentEngineeringInputSchema } from "@getpaseo/protocol/agent-engineering";
import {
  engineeringReplyMatches,
  skillReplyMatches,
} from "../../features/agent-engineering-replies/index.js";
import { SessionInboundMessageSchema, type ActiveTurnBehavior } from "@getpaseo/protocol/messages";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { AgentProvider } from "@getpaseo/protocol/agent-types";
import {
  GitToolsRemoteTagProtectionSchema,
  GitToolsRemoteTagDeletionSchema,
} from "@getpaseo/protocol/git-tools";
import { GitToolsQuerySchema } from "@getpaseo/protocol/git-tools";
import {
  HarnessExperimentSetInputSchema,
  HarnessExperimentSnapshotSchema,
  HarnessExperimentSelectionSnapshotSchema,
  HarnessExperimentSelectionSetInputSchema,
  type HarnessExperimentSetInput,
  type HarnessExperimentSnapshot,
  type HarnessExperimentSelectionSnapshot,
  type HarnessExperimentSelectionSetInput,
} from "@getpaseo/protocol/harness-experiments";
import type { McpAppDeclaration, McpAppDocument } from "@getpaseo/protocol/mcp-apps";
import type {
  ToolDiagnosticReview,
  ToolDiagnosticReport,
  ToolDiagnosticSchemaDocument,
  NativeMcpReport,
} from "@getpaseo/protocol/tool-connection-diagnostics";
import type {
  EventResponsibilityScope,
  EventResponsibilitySnapshot,
  EventResponsibilityClaim,
  EventWorkflowAction,
} from "@getpaseo/protocol/event-responsibilities";
import type { ConnectedCliAgent } from "@getpaseo/protocol/connected-cli-agents";
import type { AgentSkillCatalogItem } from "@getpaseo/protocol/messages";
import type { CorrelatedResponsePayload, SendMessageOptions } from "../../daemon-client.js";

import { AmbleClientStreamsGitRpc } from "./rpc-streams-git-publish.js";

/**
 * The feature a Bots action needs beyond Bot sync, if any. COMPAT(botLook): an older host has no
 * computer look, so the app keeps its device cache. COMPAT(botChatCreation): it has no saved Bot run
 * schedules either.
 */
function botsActionFeature(action: string) {
  if (action === "look" || action === "set_look") return "botLook" as const;
  if (action === "run_schedule" || action === "set_run_schedule") return "botChatCreation" as const;
  if (action === "capability_defaults" || action === "set_capability_defaults")
    return "botCapabilityDefaults" as const;
  return null;
}

export abstract class AmbleClientSettingsBotRpc extends AmbleClientStreamsGitRpc {
  /** Reads the host's record of one creation without subscribing to it or resubmitting it. */
  async fetchCreation(
    kind: import("@getpaseo/protocol/messages").CreationSnapshot["kind"],
    idempotencyKey: string,
  ): Promise<import("@getpaseo/protocol/messages").CreationSnapshot | null> {
    const payload = await this.sendCorrelatedSessionRequest({
      message: { type: "creation.subscribe.request", kind, idempotencyKey, subscribe: false },
      responseType: "creation.subscribe.response",
    });
    if (payload.error) throw new Error(payload.error);
    return payload.snapshot;
  }

  async workspaceGitToolsRemoteTagProtectionPreview(
    workspaceId: string,
    query: { remote: string; ref: string },
  ) {
    this.assertGitToolsSupported();
    const selected = GitToolsQuerySchema.safeParse({
      ...query,
      kind: "remoteTagProtectionPreview",
    });
    if (!selected.success || selected.data.kind !== "remoteTagProtectionPreview")
      throw new Error("GIT_TOOLS_INVALID_REQUEST");
    const result = await this.readGitToolsExtended(
      workspaceId,
      selected.data,
      "gitToolsRemoteTagProtection",
    );
    const page = GitToolsRemoteTagProtectionSchema.safeParse(result);
    if (
      !page.success ||
      page.data.remote !== selected.data.remote ||
      page.data.ref !== selected.data.ref
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return page.data;
  }

  async workspaceGitToolsRemoteTagDeletionPreview(
    workspaceId: string,
    query: { remote: string; ref: string },
  ) {
    this.assertGitToolsSupported();
    const selected = GitToolsQuerySchema.safeParse({ ...query, kind: "remoteTagDeletionPreview" });
    if (!selected.success || selected.data.kind !== "remoteTagDeletionPreview")
      throw new Error("GIT_TOOLS_INVALID_REQUEST");
    const result = await this.readGitToolsExtended(
      workspaceId,
      selected.data,
      "gitToolsRemoteTagDeletion",
    );
    const page = GitToolsRemoteTagDeletionSchema.safeParse(result);
    if (
      !page.success ||
      page.data.remote !== selected.data.remote ||
      page.data.ref !== selected.data.ref
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return page.data;
  }
  async cloudCheckpoint(
    requestInput: CloudCheckpointHostRequest,
  ): Promise<CloudCheckpointSessionResult> {
    if (this.getLastServerInfoMessage()?.features?.cloudCheckpoints !== true)
      throw new Error("CLOUD_CHECKPOINT_UNAVAILABLE");
    // COMPAT(cloudCheckpointSafeReturn): added 2026-11-07; retain through 2027-11-07.
    if (
      (requestInput.action === "latest" || requestInput.action === "return.sync") &&
      this.getLastServerInfoMessage()?.features?.cloudCheckpointSafeReturn !== true
    )
      throw new Error("CLOUD_CHECKPOINT_UNAVAILABLE");
    // COMPAT(cloudProjectSync): added 2026-11-07; retain through 2027-11-07.
    if (
      (requestInput.action === "sync.status" || requestInput.action === "sync.control") &&
      this.getLastServerInfoMessage()?.features?.cloudProjectSync !== true
    )
      throw new Error("CLOUD_CHECKPOINT_UNAVAILABLE");
    const request = CloudCheckpointHostRequestSchema.parse(requestInput);
    const response = await this.sendNamespacedCorrelatedSessionRequest<"cloud.checkpoint.response">(
      {
        message: { type: "cloud.checkpoint.request", request },
        timeout: 120000,
      },
    );
    const parsed = CloudCheckpointSessionResponseSchema.parse({
      type: "cloud.checkpoint.response",
      payload: response,
    }).payload;
    if (
      parsed.workspaceId !== request.workspaceId ||
      parsed.cloudComputerId !== request.cloudComputerId ||
      parsed.result.action !== request.action
    )
      throw new Error("CLOUD_CHECKPOINT_DENIED");
    if (
      request.action === "return.sync" &&
      parsed.result.action === "return.sync" &&
      (parsed.result.data.departureRevision !== request.input.departureRevision ||
        parsed.result.data.returnRevision !== request.input.returnRevision)
    )
      throw new Error("CLOUD_CHECKPOINT_DENIED");
    return parsed.result;
  }

  sendPreviewRtcViewerMessage(
    message: Extract<
      SessionInboundMessage,
      {
        type:
          | "preview.rtc.open.request"
          | "preview.rtc.signal.request"
          | "preview.rtc.close.request";
      }
    >,
  ): void {
    this.sendSessionMessage(message);
  }

  async getNtfySettings(): Promise<
    import("@getpaseo/protocol/ntfy-notifications").NtfySettingsSnapshot
  > {
    if (this.lastServerInfoMessage?.features?.ntfyNotifications !== true) {
      throw new Error("ntfy_notifications_unavailable");
    }
    return this.sendCorrelatedSessionRequest({
      message: { type: "notifications.ntfy.get.request" },
      responseType: "notifications.ntfy.get.response",
      selectPayload: (payload) => payload.settings,
    });
  }

  async updateNtfySettings(
    settings: import("@getpaseo/protocol/ntfy-notifications").NtfySettingsUpdate,
  ): Promise<import("@getpaseo/protocol/ntfy-notifications").NtfySettingsSnapshot> {
    if (this.lastServerInfoMessage?.features?.ntfyNotifications !== true) {
      throw new Error("ntfy_notifications_unavailable");
    }
    return this.sendCorrelatedSessionRequest({
      message: { type: "notifications.ntfy.update.request", settings },
      responseType: "notifications.ntfy.update.response",
      selectPayload: (payload) => payload.settings,
    });
  }

  protected requireSpeechSettings(): void {
    if (this.lastServerInfoMessage?.features?.speechSettings !== true) {
      throw new Error("speech_settings_unavailable");
    }
  }

  async getSpeechSettings() {
    this.requireSpeechSettings();
    return this.sendNamespacedCorrelatedSessionRequest<"speech.settings.get.response">({
      message: { type: "speech.settings.get.request" },
    });
  }

  async updateSpeechSettings(
    patch: import("@getpaseo/protocol/speech/rpc-schemas").SpeechSettingsPatch,
  ) {
    this.requireSpeechSettings();
    return this.sendNamespacedCorrelatedSessionRequest<"speech.settings.update.response">({
      message: { type: "speech.settings.update.request", patch },
    });
  }

  /** Speaks text with a voice on the host; resolves to base64 audio. */
  async synthesizeSpeech(input: {
    text: string;
    speakerId?: number;
    speed?: number;
    engine?: string;
    voice?: string;
  }) {
    assertHostAnswered(this.lastServerInfoMessage);
    if (this.lastServerInfoMessage?.features?.speechSynthesize !== true) {
      throw new Error("speech_synthesize_unavailable");
    }
    return this.sendNamespacedCorrelatedSessionRequest<"speech.synthesize.response">({
      message: { type: "speech.synthesize.request", ...input },
    });
  }

  private requireWatchLiveRuntime(): void {
    if (this.lastServerInfoMessage?.features?.watchLiveRuntime !== true) {
      throw new Error("watch_live_runtime_unavailable");
    }
  }

  async getWatchLiveRuntime() {
    this.requireWatchLiveRuntime();
    return this.sendNamespacedCorrelatedSessionRequest<"speech.watch_runtime.status.response">({
      message: { type: "speech.watch_runtime.status.request" },
    });
  }

  /** Installs the optional runtime after an explicit owner action. */
  async installWatchLiveRuntime() {
    this.requireWatchLiveRuntime();
    return this.sendNamespacedCorrelatedSessionRequest<"speech.watch_runtime.install.response">({
      message: { type: "speech.watch_runtime.install.request", ownerOptIn: true },
    });
  }

  async removeWatchLiveRuntime() {
    this.requireWatchLiveRuntime();
    return this.sendNamespacedCorrelatedSessionRequest<"speech.watch_runtime.remove.response">({
      message: { type: "speech.watch_runtime.remove.request" },
    });
  }

  async listSpeechLocalModels() {
    this.requireSpeechSettings();
    return this.sendNamespacedCorrelatedSessionRequest<"speech.local_models.list.response">({
      message: { type: "speech.local_models.list.request" },
    });
  }

  async downloadSpeechLocalModel(modelId: string) {
    this.requireSpeechSettings();
    return this.sendNamespacedCorrelatedSessionRequest<"speech.local_models.download.response">({
      message: { type: "speech.local_models.download.request", modelId },
    });
  }

  async deleteSpeechLocalModel(modelId: string) {
    this.requireSpeechSettings();
    return this.sendNamespacedCorrelatedSessionRequest<"speech.local_models.delete.response">({
      message: { type: "speech.local_models.delete.request", modelId },
    });
  }

  async listWorkspaceScriptExecutions(
    workspaceId: string,
    scriptName: string,
    requestId?: string,
  ): Promise<
    Extract<SessionOutboundMessage, { type: "workspace.script.execution.list.response" }>["payload"]
  > {
    return this.sendCorrelatedSessionRequest({
      requestId,
      message: { type: "workspace.script.execution.list.request", workspaceId, scriptName },
      responseType: "workspace.script.execution.list.response",
    });
  }

  async getWorkspaceScriptExecution(
    workspaceId: string,
    scriptName: string,
    executionId: string,
    requestId?: string,
  ): Promise<
    Extract<SessionOutboundMessage, { type: "workspace.script.execution.get.response" }>["payload"]
  > {
    return this.sendCorrelatedSessionRequest({
      requestId,
      message: {
        type: "workspace.script.execution.get.request",
        workspaceId,
        scriptName,
        executionId,
      },
      responseType: "workspace.script.execution.get.response",
    });
  }

  async importFile(input: {
    cwd: string;
    path: string;
    contentBase64: string;
    expectedRevision: string | null;
  }): Promise<CorrelatedResponsePayload<"fs.file.import.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"fs.file.import.response">({
      message: { type: "fs.file.import.request", ...input },
    });
  }

  async exportMarkdownReport(input: {
    cwd: string;
    path: string;
    content: string;
    format: "docx" | "pdf";
  }): Promise<CorrelatedResponsePayload<"fs.report.export.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"fs.report.export.response">({
      message: { type: "fs.report.export.request", ...input },
      // PDF conversion can take minutes.
      timeout: 300_000,
    });
  }

  async exchangeSidebarSync(
    changes: SidebarSyncEntries,
    seed?: SidebarSyncEntries,
    lists?: boolean,
  ): Promise<CorrelatedResponsePayload<"sidebar.sync.exchange.response">> {
    if (this.getLastServerInfoMessage()?.features?.sidebarSync !== true)
      throw new Error("SIDEBAR_SYNC_UNAVAILABLE");
    return this.sendNamespacedCorrelatedSessionRequest<"sidebar.sync.exchange.response">({
      message: {
        type: "sidebar.sync.exchange.request",
        changes,
        ...(seed ? { seed } : {}),
        ...(lists ? { lists: true as const } : {}),
      },
    });
  }

  async listHostApps(): Promise<CorrelatedResponsePayload<"host.apps.list.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"host.apps.list.response">({
      message: { type: "host.apps.list.request" },
    });
  }

  async registerProjectToolApp(
    appId: string,
    projectId: string,
    options?: { applicationOnly?: true },
  ): Promise<{ sourceId: string }> {
    if (this.getLastServerInfoMessage()?.features?.projectToolDiscovery !== true)
      throw new Error("STREAM_UNAVAILABLE");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"project.tools.register.response">({
        message: {
          type: "project.tools.register.request",
          appId,
          projectId,
          ...(options?.applicationOnly ? { applicationOnly: true } : {}),
        },
      });
    return { sourceId: response.sourceId };
  }

  async listSiteLogins(
    requestId?: string,
  ): Promise<CorrelatedResponsePayload<"site_logins.list.response">> {
    this.requireSiteLoginsSupport();
    return this.sendNamespacedCorrelatedSessionRequest<"site_logins.list.response">({
      requestId,
      message: { type: "site_logins.list.request" },
    });
  }

  async forgetSiteLogin(input: {
    origin: string;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"site_logins.forget.response">> {
    this.requireSiteLoginsSupport();
    return this.sendNamespacedCorrelatedSessionRequest<"site_logins.forget.response">({
      requestId: input.requestId,
      message: { type: "site_logins.forget.request", origin: input.origin },
    });
  }

  async listCheckoutVault(): Promise<CorrelatedResponsePayload<"checkout_vault.list.response">> {
    this.requireCheckoutVaultSupport();
    return this.sendNamespacedCorrelatedSessionRequest<"checkout_vault.list.response">({
      message: { type: "checkout_vault.list.request" },
    });
  }

  async forgetCheckoutVaultItem(input: {
    kind: "card" | "address";
    id: string;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"checkout_vault.forget.response">> {
    this.requireCheckoutVaultSupport();
    return this.sendNamespacedCorrelatedSessionRequest<"checkout_vault.forget.response">({
      requestId: input.requestId,
      message: { type: "checkout_vault.forget.request", kind: input.kind, id: input.id },
    });
  }

  async managePasswordManagers(input: {
    action: "status" | "unlock" | "lock" | "set_enabled";
    manager?: "1password" | "bitwarden";
    masterPassword?: string;
    enabled?: boolean;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"password_managers.manage.response">> {
    // COMPAT(passwordManagers): added with ADR-0127; older hosts do not answer.
    if (this.getLastServerInfoMessage()?.features?.passwordManagers !== true) {
      throw new Error("PASSWORD_MANAGERS_UNAVAILABLE: Update the host to use password managers.");
    }
    const { requestId, ...fields } = input;
    return this.sendNamespacedCorrelatedSessionRequest<"password_managers.manage.response">({
      requestId,
      message: { type: "password_managers.manage.request", ...fields },
    });
  }

  async manageApiKeys(
    input: Omit<
      Extract<SessionInboundMessage, { type: "api_keys.manage.request" }>,
      "type" | "requestId"
    > & { requestId?: string },
  ): Promise<CorrelatedResponsePayload<"api_keys.manage.response">> {
    // COMPAT(apiKeys): added with ADR-0425; older hosts do not answer.
    if (this.getLastServerInfoMessage()?.features?.apiKeys !== true) {
      throw new Error("API_KEYS_UNAVAILABLE: Update the host to use API keys.");
    }
    const { requestId, ...fields } = input;
    return this.sendNamespacedCorrelatedSessionRequest<"api_keys.manage.response">({
      requestId,
      message: { type: "api_keys.manage.request", ...fields },
    });
  }

  protected requireSiteLoginsSupport(): void {
    // COMPAT(siteLogins): added in v0.1.11; retain through 2027-10-31.
    if (this.getLastServerInfoMessage()?.features?.siteLogins !== true) {
      throw new Error("SITE_LOGINS_UNAVAILABLE: Update the host to manage saved sign-ins.");
    }
  }

  protected requireCheckoutVaultSupport(): void {
    // COMPAT(checkoutVault): absent on older hosts, which cannot list saved checkout details.
    if (this.getLastServerInfoMessage()?.features?.checkoutVault === true) return;
    throw new Error(
      "CHECKOUT_VAULT_UNAVAILABLE: Update the host to manage saved checkout details.",
    );
  }

  async openPeerConnection(input: {
    peerServerId: string;
    displayName?: Extract<
      SessionInboundMessage,
      { type: "peer.connection.open.request" }
    >["displayName"];
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"peer.connection.open.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"peer.connection.open.response">({
      requestId: input.requestId,
      message: {
        type: "peer.connection.open.request",
        peerServerId: input.peerServerId,
        ...(input.displayName ? { displayName: input.displayName } : {}),
      },
    });
  }

  async acceptPeerConnection(input: {
    peerServerId: string;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"peer.connection.accept.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"peer.connection.accept.response">({
      requestId: input.requestId,
      message: { type: "peer.connection.accept.request", peerServerId: input.peerServerId },
    });
  }

  async declinePeerConnection(input: {
    peerServerId: string;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"peer.connection.decline.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"peer.connection.decline.response">({
      requestId: input.requestId,
      message: { type: "peer.connection.decline.request", peerServerId: input.peerServerId },
    });
  }

  async removePeerConnection(input: {
    peerServerId: string;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"peer.connection.remove.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"peer.connection.remove.response">({
      requestId: input.requestId,
      message: { type: "peer.connection.remove.request", peerServerId: input.peerServerId },
    });
  }

  async listPeerConnections(input?: {
    peerServerId?: string;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"peer.connection.list.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"peer.connection.list.response">({
      requestId: input?.requestId,
      message: {
        type: "peer.connection.list.request",
        ...(input?.peerServerId ? { peerServerId: input.peerServerId } : {}),
      },
    });
  }

  async listPeerAudit(input?: {
    peerServerId?: string;
    limit?: number;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"peer.audit.list.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"peer.audit.list.response">({
      requestId: input?.requestId,
      message: {
        type: "peer.audit.list.request",
        ...(input?.peerServerId ? { peerServerId: input.peerServerId } : {}),
        ...(input?.limit !== undefined ? { limit: input.limit } : {}),
      },
    });
  }

  async checkPeerClaimConflicts(input: {
    repoKey: Extract<
      SessionInboundMessage,
      { type: "peer.claim.check_conflicts.request" }
    >["repoKey"];
    branch: string;
    paths?: string[];
    peerServerId?: string;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"peer.claim.check_conflicts.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"peer.claim.check_conflicts.response">({
      requestId: input.requestId,
      message: {
        type: "peer.claim.check_conflicts.request",
        repoKey: input.repoKey,
        branch: input.branch,
        ...(input.paths ? { paths: input.paths } : {}),
        ...(input.peerServerId ? { peerServerId: input.peerServerId } : {}),
      },
    });
  }

  async publishSharedQueue(
    agentId: string,
    sourceLabel: string,
    items: import("@getpaseo/protocol/shared-queue").PendingQueueItem[],
    sourceId?: string,
    mode?: "merge",
  ) {
    return this.sendCorrelatedSessionRequest({
      message: {
        type: "shared_queue_publish_request",
        agentId,
        sourceLabel,
        items,
        sourceId,
        mode,
      },
      responseType: "shared_queue_response",
    });
  }

  async listSharedQueue() {
    return this.sendCorrelatedSessionRequest({
      message: { type: "shared_queue_list_request" },
      responseType: "shared_queue_response",
    });
  }

  async cancelSharedQueue(sourceId: string, agentId: string, itemId: string) {
    return this.sendCorrelatedSessionRequest({
      message: { type: "shared_queue_cancel_request", sourceId, agentId, itemId },
      responseType: "shared_queue_response",
    });
  }

  async editSharedQueue(input: {
    sourceId: string;
    agentId: string;
    itemId: string;
    expectedText: string;
    text: string;
    holdForEditing?: boolean;
    editorLabel?: string;
  }) {
    if (
      input.holdForEditing !== undefined &&
      this.getLastServerInfoMessage()?.features?.sharedPendingQueueComposerEdit !== true
    )
      throw new Error("SHARED_QUEUE_COMPOSER_EDIT_UNSUPPORTED");
    return this.sendCorrelatedSessionRequest({
      message: { type: "shared_queue_edit_request", ...input },
      responseType: "shared_queue_response",
    });
  }

  async sendSharedQueue(input: {
    sourceId: string;
    agentId: string;
    itemId: string;
    expectedText: string;
    activeTurnBehavior?: ActiveTurnBehavior;
  }) {
    if (
      input.activeTurnBehavior !== undefined &&
      this.getLastServerInfoMessage()?.features?.sharedPendingQueueComposerEdit !== true
    )
      throw new Error("SHARED_QUEUE_COMPOSER_EDIT_UNSUPPORTED");
    return this.sendCorrelatedSessionRequest({
      message: { type: "shared.queue.send.request", ...input },
      responseType: "shared.queue.send.response",
    });
  }

  async stageSharedQueueItem(input: {
    agentId: string;
    itemId: string;
    sourceLabel: string;
    text: string;
    sourceId?: string;
    images?: Array<{ data: string; mimeType: string }>;
    attachments?: SendMessageOptions["attachments"];
  }) {
    return this.sendCorrelatedSessionRequest({
      message: {
        type: "shared_queue_stage_request",
        agentId: input.agentId,
        itemId: input.itemId,
        sourceLabel: input.sourceLabel,
        text: input.text,
        ...(input.sourceId ? { sourceId: input.sourceId } : {}),
        ...(input.images ? { images: input.images } : {}),
        ...(input.attachments ? { attachments: input.attachments } : {}),
      },
      responseType: "shared_queue_stage_response",
    });
  }

  async getSharedQueueImage(input: {
    sourceId: string;
    agentId: string;
    itemId: string;
    imageIndex: number;
  }) {
    return this.sendCorrelatedSessionRequest({
      message: { type: "shared_queue_image_request", ...input },
      responseType: "shared_queue_image_response",
    });
  }

  async getSharedQueueFileToken(input: {
    sourceId: string;
    agentId: string;
    itemId: string;
    attachmentIndex: number;
  }) {
    return this.sendCorrelatedSessionRequest({
      message: { type: "shared_queue_file_request", ...input },
      responseType: "shared_queue_file_response",
    });
  }

  async listTemporaryContainers(options?: { scope?: "running" }) {
    return this.sendNamespacedCorrelatedSessionRequest<"sandbox.container.list.response">({
      message: {
        type: "sandbox.container.list.request",
        ...(options?.scope ? { scope: options.scope } : {}),
      },
      timeout: 30000,
    });
  }

  async createTemporaryContainer(input: { image: string; name?: string; ttlMinutes: number }) {
    return this.sendNamespacedCorrelatedSessionRequest<"sandbox.container.create.response">({
      message: {
        type: "sandbox.container.create.request",
        image: input.image,
        ...(input.name ? { name: input.name } : {}),
        ttlMinutes: input.ttlMinutes,
      },
      timeout: 30 * 60 * 1000,
    });
  }

  async removeTemporaryContainer(input: { containerId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"sandbox.container.remove.response">({
      message: { type: "sandbox.container.remove.request", containerId: input.containerId },
      timeout: 60000,
    });
  }

  async manageContainer(input: {
    containerId: string;
    action: import("@getpaseo/protocol/temporary-containers").ContainerAction;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"sandbox.container.action.response">({
      message: {
        type: "sandbox.container.action.request",
        containerId: input.containerId,
        action: input.action,
      },
      timeout: 60000,
    });
  }

  async useContainerTool(
    input: import("@getpaseo/protocol/temporary-containers").ContainerToolRequest extends infer Request
      ? Request extends unknown
        ? Omit<Request, "type" | "requestId">
        : never
      : never,
  ) {
    return this.sendNamespacedCorrelatedSessionRequest<"sandbox.container.tool.response">({
      message: { type: "sandbox.container.tool.request", ...input },
      timeout: 60000,
    });
  }

  /**
   * The owner's dangerous-command check (ADR-0230). The host reads and writes its own policy file;
   * the client sends only the mode and receives the honest state.
   */
  readonly dangerousCommandPolicy = {
    get: () =>
      this.sendNamespacedCorrelatedSessionRequest<"dangerous.commands.get_policy.response">({
        message: { type: "dangerous.commands.get_policy.request" },
      }),
    set: (mode: DangerousCommandMode) =>
      this.sendNamespacedCorrelatedSessionRequest<"dangerous.commands.set_policy.response">({
        message: { type: "dangerous.commands.set_policy.request", mode },
      }),
  };

  /**
   * One chat's pre-approved-only mode (ADR-0452): read what it skipped, or turn it on or off. The
   * host answers `refused` when the chat's permission mode never asks.
   */
  readonly preapprovedChats = {
    run: (operation: PreapprovedOperation) =>
      this.sendNamespacedCorrelatedSessionRequest<"approval.preapproved.response">({
        message: { type: "approval.preapproved.request", operation },
      }),
  };

  /**
   * The owner's per-tool approval rules (ADR-0452): list, add, remove, dry-run a call, or save a
   * rule from a prompt that already ended. The host reads and writes its own rules file.
   */
  readonly approvalRules = {
    run: (operation: ToolApprovalRulesOperation) =>
      this.sendNamespacedCorrelatedSessionRequest<"approval.rules.response">({
        message: { type: "approval.rules.request", operation },
      }),
  };

  /** The owner's sandboxed agent tools: read the saved settings and engine, or change them. */
  readonly sandboxTools = {
    get: () =>
      this.sendNamespacedCorrelatedSessionRequest<"sandbox.tools.get.response">({
        message: { type: "sandbox.tools.get.request" },
      }),
    set: (settings: SandboxToolsSettings) =>
      this.sendNamespacedCorrelatedSessionRequest<"sandbox.tools.set.response">({
        message: { type: "sandbox.tools.set.request", settings },
      }),
  };

  /** The owner's switches over what agents may do on this computer. */
  readonly agentProtections = {
    get: () =>
      this.sendNamespacedCorrelatedSessionRequest<"agent.protections.get.response">({
        message: { type: "agent.protections.get.request" },
      }),
    set: (changes: Partial<AgentProtections>) =>
      this.sendNamespacedCorrelatedSessionRequest<"agent.protections.set.response">({
        message: { type: "agent.protections.set.request", changes },
      }),
  };

  readonly connectedBuild = createConnectedBuildClient({
    supported: () => this.getLastServerInfoMessage()?.features?.connectedBuild === true,
    liveSupported: () => this.getLastServerInfoMessage()?.features?.connectedBuildLiveSync === true,
    subscribe: (listener) => this.subscribeRawMessages(listener),
    request: (message) =>
      this.sendNamespacedCorrelatedSessionRequest<"connected.build.response">({
        message,
        timeout: 120000,
      }),
  });

  readonly nativeArtifactExport = createNativeArtifactExportClient({
    supported: () =>
      this.getLastServerInfoMessage()?.features?.nativeArtifactExport === true &&
      this.getLastServerInfoMessage()?.features?.fileDownloadTransport === true,
    request: (message) =>
      this.sendNamespacedCorrelatedSessionRequest<"native.artifact.export.response">({
        message,
        timeout: 120000,
      }),
  });

  readonly nativeBuildReadiness = createNativeBuildReadinessClient({
    supported: () => this.getLastServerInfoMessage()?.features?.nativeBuildReadiness === true,
    request: (message) =>
      this.sendNamespacedCorrelatedSessionRequest<
        "native.build.readiness.inspect.response" | "native.build.readiness.cancel.response"
      >({ message, timeout: 120000 }),
  });

  readonly remoteModels = {
    lending: {
      get: () =>
        this.sendNamespacedCorrelatedSessionRequest<"remote.models.lending.get.response">({
          message: { type: "remote.models.lending.get.request" },
        }),
      set: (input: import("@getpaseo/protocol/model-lending").ModelLendingSettings) =>
        this.sendNamespacedCorrelatedSessionRequest<"remote.models.lending.set.response">({
          message: { type: "remote.models.lending.set.request", ...input },
        }),
      activity: (input: { historyCursor?: string; historyLimit?: number } = {}) =>
        this.sendNamespacedCorrelatedSessionRequest<"remote.models.lending.activity.response">({
          message: { type: "remote.models.lending.activity.request", ...input },
        }),
      stop: (principalId: string) =>
        this.sendNamespacedCorrelatedSessionRequest<"remote.models.lending.stop.response">({
          message: { type: "remote.models.lending.stop.request", principalId },
        }),
    },
    // Several settings surfaces and the route bridge read this on every provider or
    // config refresh. Concurrent reads share one request so a refresh storm cannot
    // queue unbounded identical requests (and their responses) in the renderer.
    getSelections: () =>
      this.remoteModelSelectionsFlight.run(() =>
        this.sendNamespacedCorrelatedSessionRequest<"remote.models.get.response">({
          message: { type: "remote.models.get.request" },
        }),
      ),
    setSelections: (input: {
      selections: import("@getpaseo/protocol/remote-models").RemoteModelRef[];
      sourceLabels?: Record<string, string>;
    }) => {
      this.remoteModelSelectionsFlight.reset();
      return this.sendNamespacedCorrelatedSessionRequest<"remote.models.set.response">({
        message: { type: "remote.models.set.request", ...input },
      });
    },
    register: (
      input: { sourceServerId: string; models: { provider: string; model: string }[] },
      options?: { signal?: AbortSignal },
    ) =>
      this.observe(
        "remote.models.register.response",
        { type: "remote.models.register.request", ...input },
        options,
      ),
    complete: (
      input: {
        provider: string;
        model: string;
        input: import("@getpaseo/protocol/remote-models").RemoteModelInput;
      },
      options?: { signal?: AbortSignal },
    ) =>
      this.observe(
        "remote.models.complete.response",
        { type: "remote.models.complete.request", ...input },
        options,
      ),
    reply: (input: {
      subscriptionId: string;
      requestId: string;
      result: import("@getpaseo/protocol/remote-models").RemoteModelResult;
      failure?: import("@getpaseo/protocol/remote-models").RemoteModelFailureDetails;
    }) => this.sendSessionMessageStrict({ type: "remote.models.reply", ...input }),
  };

  /** Work on this computer (#16): offer this desktop app to a paired host and answer requests. */
  readonly crossHostComputer = {
    register: (
      input: { computerId: string; label: string; asksForOthers?: boolean },
      options?: { signal?: AbortSignal },
    ) =>
      this.observe(
        "cross.host.computer.register.response",
        { type: "cross.host.computer.register.request", ...input },
        options,
      ),
    reply: (input: {
      subscriptionId: string;
      operationId: string;
      result: import("@getpaseo/protocol/cross-host-computer").CrossHostComputerResult;
    }) => this.sendSessionMessageStrict({ type: "cross.host.computer.reply", ...input }),
  };

  async localModels(
    input: import("@getpaseo/protocol/local-model-catalog").LocalModelCatalogInput,
  ) {
    return this.sendNamespacedCorrelatedSessionRequest<"localmodel.catalog.response">({
      message: { type: "localmodel.catalog.request", ...input },
      timeout: 150000,
    });
  }

  async ownerAccountTransfer(
    input: import("@getpaseo/protocol/owner-account-transfer").OwnerAccountTransferInput,
  ) {
    return this.sendNamespacedCorrelatedSessionRequest<"owner.accounts.transfer.response">({
      message: { type: "owner.accounts.transfer.request", ...input },
      timeout: 125_000,
    });
  }

  async providerKeys(input: import("@getpaseo/protocol/provider-keys").ProviderKeysInput) {
    return this.sendNamespacedCorrelatedSessionRequest<"provider.keys.response">({
      message: { type: "provider.keys.request", ...input },
      timeout: 15000,
    });
  }

  /** Desktop "Ask about your screen": models that can answer without tools. */
  async screenAskTargets() {
    return this.sendNamespacedCorrelatedSessionRequest<"screen_ask.targets.list.response">({
      message: { type: "screen_ask.targets.list.request" },
      timeout: 60_000,
    });
  }

  async screenAsk(
    input: Omit<import("@getpaseo/protocol/screen-ask").ScreenAskRequest, "type" | "requestId">,
  ) {
    return this.sendNamespacedCorrelatedSessionRequest<"screen_ask.ask.response">({
      message: { type: "screen_ask.ask.request", ...input },
      timeout: 130_000,
    });
  }

  /** Credential pool (ADR-0208). Gate on `server_info.features.credentialPool`. */
  async providerPool(input: import("@getpaseo/protocol/credential-pool").ProviderPoolInput) {
    return this.sendNamespacedCorrelatedSessionRequest<"provider.pool.response">({
      message: { type: "provider.pool.request", ...input },
      timeout: 20000,
    });
  }

  async listMcpRegistry() {
    return this.sendNamespacedCorrelatedSessionRequest<"mcp.registry.list.response">({
      message: { type: "mcp.registry.list.request" },
      timeout: 15000,
    });
  }

  async bots(
    request: import("@getpaseo/protocol/bots").BotsRequest,
  ): Promise<import("@getpaseo/protocol/bots").BotsResult> {
    // COMPAT(botSync): absent/false hosts keep device-local Bot through 2027-10-31.
    if (this.getLastServerInfoMessage()?.features?.botSync !== true)
      throw new Error("BOTS_UNAVAILABLE");
    const {
      BotsRequestSchema,
      BotsResultSchema,
      downgradeHostBrowserSources,
      downgradeMascots,
      downgradeHandoffNotes,
      downgradeCallRules,
    } = await import("@getpaseo/protocol/bots");
    const features = this.getLastServerInfoMessage()?.features;
    // An older host refuses these actions, so they are never sent to one.
    const needed = botsActionFeature(request.action);
    if (needed && features?.[needed] !== true) throw new Error("BOTS_UNAVAILABLE");
    // COMPAT(botHostBrowser): a host without the flag would reject the whole document.
    // COMPAT(botPetLibrary): likewise for a bot carrying `mascot`.
    // COMPAT(botHandoffNote): likewise for a bot carrying the note; it stays on this device.
    let document = request.action === "save" ? request.document : null;
    if (document) {
      const downgrades: Array<[boolean | undefined, (value: BotDocument) => BotDocument]> = [
        [features?.botHostBrowser, downgradeHostBrowserSources],
        [features?.botPetLibrary, downgradeMascots],
        [features?.botHandoffNote, downgradeHandoffNotes],
        [features?.botCallRules, downgradeCallRules],
      ];
      for (const [supported, downgrade] of downgrades)
        if (supported !== true) document = downgrade(document);
    }
    const outbound = request.action === "save" && document ? { ...request, document } : request;
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.bots.response">({
      message: { type: "bot.bots.request", request: BotsRequestSchema.parse(outbound) },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotsResultSchema.parse(response.result);
  }

  async botPets(
    request: import("@getpaseo/protocol/bot-pets").BotPetsRequest,
  ): Promise<import("@getpaseo/protocol/bot-pets").BotPetsResult> {
    // COMPAT(botPetLibrary): absent/false hosts keep imported pets on the importing device.
    if (this.getLastServerInfoMessage()?.features?.botPetLibrary !== true)
      throw new Error("BOT_PETS_UNAVAILABLE");
    const { BotPetsRequestSchema, BotPetsResultSchema } =
      await import("@getpaseo/protocol/bot-pets");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.pets.response">({
      message: { type: "bot.pets.request", request: BotPetsRequestSchema.parse(request) },
      timeout: 60000,
    });
    if (response.error) throw new Error(response.error);
    return BotPetsResultSchema.parse(response.result);
  }

  async botTracking(
    request: import("@getpaseo/protocol/bot-tracking").BotTrackingRequest,
  ): Promise<import("@getpaseo/protocol/bot-tracking").BotTrackingResult> {
    // COMPAT(botTracking, ADR-0179): absent/false hosts keep no page Trackings.
    if (this.getLastServerInfoMessage()?.features?.botTracking !== true)
      throw new Error("BOT_TRACKING_UNAVAILABLE");
    const { BotTrackingRequestSchema, BotTrackingResultsSchema } =
      await import("@getpaseo/protocol/bot-tracking");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.tracking.response">({
      message: {
        type: "bot.tracking.request",
        request: BotTrackingRequestSchema.parse(request),
      },
      timeout: 60000,
    });
    if (response.error) throw new Error(response.error);
    if (!response.result) throw new Error("BOT_TRACKING_UNAVAILABLE");
    return BotTrackingResultsSchema.parse(response.result);
  }

  async agUiProviders(
    request: import("@getpaseo/protocol/ag-ui-providers").AgUiProvidersRequest,
  ): Promise<import("@getpaseo/protocol/ag-ui-providers").AgUiProvidersResult> {
    // COMPAT(agUiProviders, ADR-0183): absent/false hosts keep no AG-UI endpoints to manage.
    if (this.getLastServerInfoMessage()?.features?.agUiProviders !== true)
      throw new Error("AGUI_UNAVAILABLE");
    const { AgUiProvidersRequestSchema, AgUiProvidersResultSchema } =
      await import("@getpaseo/protocol/ag-ui-providers");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"agui.providers.manage.response">({
        message: {
          type: "agui.providers.manage.request",
          request: AgUiProvidersRequestSchema.parse(request),
        },
        // A connection test waits for the endpoint, up to its own short deadline.
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    if (!response.result) throw new Error("AGUI_UNAVAILABLE");
    return AgUiProvidersResultSchema.parse(response.result);
  }

  async botRoomTranscript(
    request: import("@getpaseo/protocol/bot-room-transcript").BotRoomTranscriptRequest,
  ): Promise<import("@getpaseo/protocol/bot-room-transcript").BotRoomTranscriptResult> {
    // COMPAT(botRoomTranscript, ADR-0186): absent/false hosts keep no room transcript to read.
    if (this.getLastServerInfoMessage()?.features?.botRoomTranscript !== true)
      throw new Error("BOT_ROOM_TRANSCRIPT_UNAVAILABLE");
    const { BotRoomTranscriptRequestSchema, BotRoomTranscriptResultSchema } =
      await import("@getpaseo/protocol/bot-room-transcript");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"bot.room-transcript.response">({
        message: {
          type: "bot.room-transcript.request",
          request: BotRoomTranscriptRequestSchema.parse(request),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    if (!response.result) throw new Error("BOT_ROOM_TRANSCRIPT_UNAVAILABLE");
    return BotRoomTranscriptResultSchema.parse(response.result);
  }

  async botRoom(
    request: import("@getpaseo/protocol/bot-room").BotRoomRequest,
  ): Promise<import("@getpaseo/protocol/bot-room").BotRoomResult> {
    // COMPAT(botRoom): absent/false hosts keep no shared room.
    if (this.getLastServerInfoMessage()?.features?.botRoom !== true)
      throw new Error("BOT_ROOM_UNAVAILABLE");
    const { BotRoomRequestSchema, BotRoomResultSchema } =
      await import("@getpaseo/protocol/bot-room");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.room.response">({
      message: {
        type: "bot.room.request",
        request: BotRoomRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    if (!response.result) throw new Error("BOT_ROOM_UNAVAILABLE");
    return BotRoomResultSchema.parse(response.result);
  }

  async botHandoffRecovery(
    request: import("@getpaseo/protocol/bot-handoff-recovery").BotHandoffRecoveryRequest,
  ): Promise<import("@getpaseo/protocol/bot-handoff-recovery").BotHandoffRecoveryResult> {
    // COMPAT(botHandoffRecovery): absent/false hosts keep no Owner handoff recovery view.
    if (this.getLastServerInfoMessage()?.features?.botHandoffRecovery !== true)
      throw new Error("BOT_HANDOFF_RECOVERY_UNAVAILABLE");
    const { BotHandoffRecoveryRequestSchema, BotHandoffRecoveryResultSchema } =
      await import("@getpaseo/protocol/bot-handoff-recovery");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"bot.handoff-recovery.response">({
        message: {
          type: "bot.handoff-recovery.request",
          request: BotHandoffRecoveryRequestSchema.parse(request),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    if (!response.result) throw new Error("BOT_HANDOFF_RECOVERY_UNAVAILABLE");
    return BotHandoffRecoveryResultSchema.parse(response.result);
  }

  async eventTriggers(
    request: import("@getpaseo/protocol/event-triggers").EventTriggersRequest,
  ): Promise<import("@getpaseo/protocol/event-triggers").EventTriggersResult> {
    // COMPAT(eventTriggers, ADR-0184): absent/false hosts keep no event triggers to manage; the
    // trigger picker keeps its hand-off to Tasks there. Nothing is sent.
    if (this.getLastServerInfoMessage()?.features?.eventTriggers !== true)
      throw new Error("EVENT_TRIGGER_UNAVAILABLE");
    // COMPAT(eventTriggerSenders): added in 0.2.6. Never send a sender limit to a host that would
    // not enforce it.
    const limitsSenders =
      (request.action === "create" &&
        request.source.kind === "vendor" &&
        request.source.senders !== undefined) ||
      (request.action === "update" && request.senders !== undefined);
    if (limitsSenders && this.getLastServerInfoMessage()?.features?.eventTriggerSenders !== true)
      throw new Error("EVENT_TRIGGER_UNAVAILABLE");
    const { EventTriggersRequestSchema, EventTriggersResultSchema } =
      await import("@getpaseo/protocol/event-triggers");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"event.triggers.manage.response">({
        message: {
          type: "event.triggers.manage.request",
          request: EventTriggersRequestSchema.parse(request),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    if (!response.result) throw new Error("EVENT_TRIGGER_UNAVAILABLE");
    return EventTriggersResultSchema.parse(response.result);
  }

  async botRunAudit(
    request: import("@getpaseo/protocol/bot-run-audit").BotRunAuditRequest,
  ): Promise<import("@getpaseo/protocol/bot-run-audit").BotRunAuditResult> {
    // COMPAT(botRunAudit): hosts without the flag keep no readable run audit.
    if (this.getLastServerInfoMessage()?.features?.botRunAudit !== true)
      throw new Error("BOT_RUN_AUDIT_UNAVAILABLE");
    // COMPAT(botRunAuditAsk, ADR-0348): an older host would reject the question as invalid.
    const asking = request.action === "ask" || request.action === "ask_models";
    if (asking && this.getLastServerInfoMessage()?.features?.botRunAuditAsk !== true)
      throw new Error("BOT_RUN_AUDIT_UNAVAILABLE");
    const { BotRunAuditRequestSchema, BotRunAuditResultSchema } =
      await import("@getpaseo/protocol/bot-run-audit");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.run-audit.response">({
      message: {
        type: "bot.run-audit.request",
        request: BotRunAuditRequestSchema.parse(request),
      },
      // A question waits for a model; the host gives up first, after a minute.
      timeout: request.action === "ask" ? 90000 : 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotRunAuditResultSchema.parse(response.result);
  }

  async botRunReflection(
    request: import("@getpaseo/protocol/bot-run-reflection").BotRunReflectionRequest,
  ): Promise<import("@getpaseo/protocol/bot-run-reflection").BotRunReflectionResult> {
    // COMPAT(botRunReflection): hosts without the flag have no reflection setting to read or write.
    if (this.getLastServerInfoMessage()?.features?.botRunReflection !== true)
      throw new Error("BOT_RUN_REFLECTION_UNAVAILABLE");
    const { BotRunReflectionRequestSchema, BotRunReflectionResultSchema } =
      await import("@getpaseo/protocol/bot-run-reflection");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"bot.run-reflection.response">({
        message: {
          type: "bot.run-reflection.request",
          request: BotRunReflectionRequestSchema.parse(request),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    return BotRunReflectionResultSchema.parse(response.result);
  }

  async botCorrections(
    request: import("@getpaseo/protocol/bot-corrections").BotCorrectionsRequest,
  ): Promise<import("@getpaseo/protocol/bot-corrections").BotCorrectionsResult> {
    // COMPAT(botCorrections): older hosts have nothing to suggest.
    if (this.getLastServerInfoMessage()?.features?.botCorrections !== true)
      throw new Error("BOT_CORRECTIONS_UNAVAILABLE");
    const { BotCorrectionsRequestSchema, BotCorrectionsResultSchema } =
      await import("@getpaseo/protocol/bot-corrections");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.corrections.response">({
      message: {
        type: "bot.corrections.request",
        request: BotCorrectionsRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotCorrectionsResultSchema.parse(response.result);
  }

  async botSkillCompare(
    request: import("@getpaseo/protocol/bot-skill-compare").BotSkillCompareRequest,
  ): Promise<import("@getpaseo/protocol/bot-skill-compare").BotSkillCompareResult> {
    // COMPAT(botSkillCompare): older hosts cannot try a skill before approval.
    if (this.getLastServerInfoMessage()?.features?.botSkillCompare !== true)
      throw new Error("BOT_SKILL_COMPARE_UNAVAILABLE");
    const { BotSkillCompareRequestSchema, BotSkillCompareResultSchema } =
      await import("@getpaseo/protocol/bot-skill-compare");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"bot.skill-compare.response">({
        message: {
          type: "bot.skill-compare.request",
          request: BotSkillCompareRequestSchema.parse(request),
        },
        // One reply waits on a model; the host gives up first.
        timeout: 120000,
      });
    if (response.error) throw new Error(response.error);
    return BotSkillCompareResultSchema.parse(response.result);
  }

  async botRecentLooks(
    agentIds: string[],
  ): Promise<import("@getpaseo/protocol/bot-proactivity").BotLooks> {
    if (this.getLastServerInfoMessage()?.features?.botRecentLooks !== true)
      throw new Error("BOT_PROACTIVITY_UNAVAILABLE");
    const { BotProactivityRequestSchema, BotLooksSchema } =
      await import("@getpaseo/protocol/bot-proactivity");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.proactivity.response">({
      message: {
        type: "bot.proactivity.request",
        request: BotProactivityRequestSchema.parse({ action: "looks", agentIds }),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotLooksSchema.parse(response.result);
  }

  async botProactivity(
    request: import("@getpaseo/protocol/bot-proactivity").BotProactivityRequest,
  ): Promise<import("@getpaseo/protocol/bot-proactivity").BotProactivitySettings> {
    // Hosts without the flag have no proactivity setting to read or write.
    if (this.getLastServerInfoMessage()?.features?.botProactivity !== true)
      throw new Error("BOT_PROACTIVITY_UNAVAILABLE");
    const { BotProactivityRequestSchema, BotProactivitySettingsSchema } =
      await import("@getpaseo/protocol/bot-proactivity");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.proactivity.response">({
      message: {
        type: "bot.proactivity.request",
        request: BotProactivityRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotProactivitySettingsSchema.parse(response.result);
  }

  async botCheckpoints(
    request: import("@getpaseo/protocol/bot-checkpoints").BotCheckpointsRequest,
  ): Promise<import("@getpaseo/protocol/bot-checkpoints").BotCheckpointsResult> {
    // COMPAT(botCheckpoints, ADR-0319): absent hosts keep no Bot file checkpoints.
    if (this.getLastServerInfoMessage()?.features?.botCheckpoints !== true)
      throw new Error("BOT_CHECKPOINTS_UNAVAILABLE");
    const { BotCheckpointsRequestSchema, BotCheckpointsResultSchema } =
      await import("@getpaseo/protocol/bot-checkpoints");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"bot.bot-checkpoints.response">({
        message: {
          type: "bot.bot-checkpoints.request",
          request: BotCheckpointsRequestSchema.parse(request),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    return BotCheckpointsResultSchema.parse(response.result);
  }

  async botCostHistory(
    request: import("@getpaseo/protocol/bot-cost-history").BotCostHistoryRequest,
  ): Promise<import("@getpaseo/protocol/bot-cost-history").BotCostHistory> {
    // COMPAT(botCostHistory): absent hosts keep no per-Bot cost history.
    if (this.getLastServerInfoMessage()?.features?.botCostHistory !== true)
      throw new Error("BOT_COST_HISTORY_UNAVAILABLE");
    const { BotCostHistoryRequestSchema, BotCostHistorySchema } =
      await import("@getpaseo/protocol/bot-cost-history");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.cost-history.response">(
      {
        message: {
          type: "bot.cost-history.request",
          request: BotCostHistoryRequestSchema.parse(request),
        },
        timeout: 30000,
      },
    );
    if (response.error) throw new Error(response.error);
    return BotCostHistorySchema.parse(response.result);
  }

  async botMemorySource(
    request: import("@getpaseo/protocol/bot-memory-source").BotMemorySourceRequest,
  ): Promise<import("@getpaseo/protocol/bot-memory-source").BotMemorySourceResult> {
    // COMPAT(botMemorySource, ADR-0349): absent hosts keep no memory from apps.
    if (this.getLastServerInfoMessage()?.features?.botMemorySource !== true)
      throw new Error("BOT_MEMORY_SOURCE_UNAVAILABLE");
    const { BotMemorySourceRequestSchema, BotMemorySourceResultSchema } =
      await import("@getpaseo/protocol/bot-memory-source");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"bot.bot-memory-source.response">({
        message: {
          type: "bot.bot-memory-source.request",
          request: BotMemorySourceRequestSchema.parse(request),
        },
        // Saving and Read now wait for the app; the host gives up after 30 seconds per read.
        timeout: 75000,
      });
    if (response.error) throw new Error(response.error);
    return BotMemorySourceResultSchema.parse(response.result);
  }

  async botCurator(
    request: import("@getpaseo/protocol/bot-curator").BotCuratorRequest,
  ): Promise<import("@getpaseo/protocol/bot-curator").BotCuratorResult> {
    // COMPAT(botCurator, ADR-0319): absent hosts offer no Bot skill curator.
    if (this.getLastServerInfoMessage()?.features?.botCurator !== true)
      throw new Error("BOT_CURATOR_UNAVAILABLE");
    const { BotCuratorRequestSchema, BotCuratorResultSchema } =
      await import("@getpaseo/protocol/bot-curator");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.bot-curator.response">({
      message: {
        type: "bot.bot-curator.request",
        request: BotCuratorRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotCuratorResultSchema.parse(response.result);
  }

  async botImport(
    request: import("@getpaseo/protocol/bot-import").BotImportRequest,
  ): Promise<import("@getpaseo/protocol/bot-import").BotImportResult> {
    // COMPAT(botImport, ADR-0319): absent hosts cannot preview a Bot package.
    if (this.getLastServerInfoMessage()?.features?.botImport !== true)
      throw new Error("BOT_IMPORT_UNAVAILABLE");
    const { BotImportRequestSchema, BotImportResultSchema } =
      await import("@getpaseo/protocol/bot-import");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.bot-import.response">({
      message: {
        type: "bot.bot-import.request",
        request: BotImportRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotImportResultSchema.parse(response.result);
  }

  async botPages(request: BotPagesRequest): Promise<BotPagesResult> {
    if (this.getLastServerInfoMessage()?.features?.botPages !== true)
      throw new Error("BOT_PAGES_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.pages.response">({
      message: { type: "bot.pages.request", request: BotPagesRequestSchema.parse(request) },
      timeout: 30000,
    });
    return BotPagesResultSchema.parse(response.result);
  }

  async botSpecialists(request: BotSpecialistsRequest): Promise<BotSpecialistsResult> {
    if (this.getLastServerInfoMessage()?.features?.botSpecialists !== true)
      throw new Error("BOT_SPECIALISTS_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.specialists.response">({
      message: {
        type: "bot.specialists.request",
        request: BotSpecialistsRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotSpecialistsResultSchema.parse(response.result);
  }

  async botAccountSpecialists(userId: string, request: BotSpecialistsRequest) {
    if (this.getLastServerInfoMessage()?.features?.botAccountSpecialists !== true)
      throw new Error("BOT_SPECIALISTS_UNAVAILABLE");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"bot.account-specialists.response">({
        message: {
          type: "bot.account-specialists.request",
          ...BotAccountSpecialistsRequestSchema.parse({ userId, request }),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    const result = BotAccountSpecialistsResultSchema.parse(response.result);
    if (result.userId !== userId) throw new Error("BOT_SPECIALISTS_DENIED");
    return result;
  }

  async botKnowledge(request: BotKnowledgeAnyRequest): Promise<BotKnowledgeResult> {
    if (this.getLastServerInfoMessage()?.features?.botKnowledge !== true)
      throw new Error("BOT_KNOWLEDGE_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.knowledge.response">({
      message: {
        type: "bot.knowledge.request",
        request: BotKnowledgeAnyRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotKnowledgeResultSchema.parse(response.result);
  }

  async botResponsibilities(
    request: import("@getpaseo/protocol/bot-responsibilities").BotResponsibilitiesRequest,
  ): Promise<import("@getpaseo/protocol/bot-responsibilities").BotResponsibilitiesResult> {
    if (this.getLastServerInfoMessage()?.features?.botResponsibilities !== true)
      throw new Error("BOT_RESPONSIBILITY_UNSUPPORTED");
    if (
      (request.action === "create" || request.action === "edit") &&
      request.sourceRule &&
      this.getLastServerInfoMessage()?.features?.botSourceRules !== true
    )
      throw new Error("BOT_RESPONSIBILITY_UNSUPPORTED");
    const { BotResponsibilitiesRequestSchema, BotResponsibilitiesResultSchema } =
      await import("@getpaseo/protocol/bot-responsibilities");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"bot.responsibilities.response">({
        message: {
          type: "bot.responsibilities.request",
          request: BotResponsibilitiesRequestSchema.parse(request),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    return BotResponsibilitiesResultSchema.parse(response.result);
  }

  /** COMPAT(botPause): added in 0.2.10. Lists paused Bots, or pauses or resumes one. */
  async botPauses(request: BotPauseRequest): Promise<BotPauses> {
    if (this.getLastServerInfoMessage()?.features?.botPause !== true)
      throw new Error("BOT_RUNTIME_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.runtime.response">({
      message: { type: "bot.runtime.request", request: BotPauseRequestSchema.parse(request) },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotPausesSchema.parse(response.result);
  }

  async botNotifyLevels(request: BotNotifyRequest): Promise<BotNotifyLevels> {
    if (this.getLastServerInfoMessage()?.features?.botNotifications !== true)
      throw new Error("BOT_RUNTIME_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.runtime.response">({
      message: { type: "bot.runtime.request", request: BotNotifyRequestSchema.parse(request) },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotNotifyLevelsSchema.parse(response.result);
  }

  async botRuntime(request: BotRuntimeRequest): Promise<BotRuntimeResult> {
    if (this.getLastServerInfoMessage()?.features?.botRuntime !== true)
      throw new Error("BOT_RUNTIME_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.runtime.response">({
      message: { type: "bot.runtime.request", request: BotRuntimeRequestSchema.parse(request) },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotRuntimeResultSchema.parse(response.result);
  }

  async botResearch(request: BotResearchRequest): Promise<BotResearchResult> {
    if (this.getLastServerInfoMessage()?.features?.botResearch !== true)
      throw new Error("BOT_RESEARCH_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.research.response">({
      message: { type: "bot.research.request", request: BotResearchRequestSchema.parse(request) },
      timeout: request.action === "run" ? 210000 : 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotResearchResultSchema.parse(response.result);
  }

  async botLearning(request: BotLearningRequest): Promise<BotLearningResult> {
    if (this.getLastServerInfoMessage()?.features?.botLearning !== true)
      throw new Error("BOT_LEARNING_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.learning.response">({
      message: { type: "bot.learning.request", request: BotLearningRequestSchema.parse(request) },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotLearningResultSchema.parse(response.result);
  }

  async botSlackTools(request: BotSlackToolsRequest): Promise<BotSlackToolsResult> {
    if (this.getLastServerInfoMessage()?.features?.botSlackTools !== true)
      throw new Error("BOT_SLACK_TOOLS_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.slack-tools.response">({
      message: {
        type: "bot.slack-tools.request",
        request: BotSlackToolsRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotSlackToolsResultSchema.parse(response.result);
  }

  async botComputer(request: BotComputerRequest): Promise<BotComputerStatus> {
    if (this.getLastServerInfoMessage()?.features?.botComputerActions !== true)
      throw new Error("BOT_COMPUTER_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.computer.response">({
      message: { type: "bot.computer.request", request: BotComputerRequestSchema.parse(request) },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotComputerStatusSchema.parse(response.result);
  }

  /** COMPAT(botComputerBrowserLog): added in 0.2.10. The owner reads a Bot tab's log. */
  async botComputerBrowserLog(
    target: Omit<BotComputerBrowserLogRequest, "action">,
  ): Promise<BotComputerBrowserLog> {
    if (this.getLastServerInfoMessage()?.features?.botComputerBrowserLog !== true)
      throw new Error("BOT_COMPUTER_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.computer.response">({
      message: {
        type: "bot.computer.request",
        request: BotComputerBrowserLogRequestSchema.parse({ ...target, action: "browser_log" }),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotComputerBrowserLogSchema.parse(response.result);
  }

  /** COMPAT(botComputerSignIns): added in 0.2.10. Lists, or signs out of, a Bot browser's sites. */
  async botComputerSignIns(request: BotComputerSignInsRequest): Promise<BotComputerSignIns> {
    if (this.getLastServerInfoMessage()?.features?.botComputerSignIns !== true)
      throw new Error("BOT_COMPUTER_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.computer.response">({
      message: {
        type: "bot.computer.request",
        request: BotComputerSignInsRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotComputerSignInsSchema.parse(response.result);
  }

  /** COMPAT(botComputerErase): added in 0.2.9. The owner erases one Bot's computer on this host. */
  async botComputerErase(target: {
    serverId: string;
    dotId: string;
  }): Promise<BotComputerEraseResult> {
    if (this.getLastServerInfoMessage()?.features?.botComputerErase !== true)
      throw new Error("BOT_COMPUTER_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.computer.response">({
      message: {
        type: "bot.computer.request",
        request: BotComputerEraseRequestSchema.parse({ action: "erase", ...target }),
      },
      // Stopping work and removing a large folder both take a while.
      timeout: 600000,
    });
    if (response.error) throw new Error(response.error);
    return BotComputerEraseResultSchema.parse(response.result);
  }

  /**
   * COMPAT(botComputerPolicy, ADR-0173): the Owner's computer rules, on the existing computer request.
   * An older host answers a policy action with its own "unknown request" failure, which rejects here.
   */
  async botComputerPolicy(request: BotComputerPolicyRequest): Promise<BotComputerPolicyResult> {
    if (this.getLastServerInfoMessage()?.features?.botComputerActions !== true)
      throw new Error("BOT_COMPUTER_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.computer.response">({
      message: {
        type: "bot.computer.request",
        request: BotComputerPolicyRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotComputerPolicyResultSchema.parse(response.result);
  }

  /**
   * COMPAT(botComputerAutoReview, ADR-0338): the Owner's auto-review setting on the existing computer request.
   * A previous-release host may answer `autoreview_read` with the old result shape; that parses here and the
   * control stays hidden. A host that does not know an action answers with its own failure, which rejects.
   */
  async botComputerAutoReview(
    request: BotComputerAutoReviewRequest,
  ): Promise<BotComputerAutoReviewResult | BotComputerLegacyAutoReviewResult> {
    if (this.getLastServerInfoMessage()?.features?.botComputerActions !== true)
      throw new Error("BOT_COMPUTER_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.computer.response">({
      message: {
        type: "bot.computer.request",
        request: BotComputerAutoReviewRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    const current = BotComputerAutoReviewResultSchema.safeParse(response.result);
    if (current.success) return current.data;
    return BotComputerLegacyAutoReviewResultSchema.parse(response.result);
  }

  async botHostBrowserStatus(
    target: Omit<Extract<BotComputerRequest, { action: "host_browser_status" }>, "action">,
  ): Promise<BotComputerHostBrowserStatus> {
    if (this.getLastServerInfoMessage()?.features?.botHostBrowser !== true)
      throw new Error("BOT_COMPUTER_HOST_BROWSER_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.computer.response">({
      message: {
        type: "bot.computer.request",
        request: BotComputerRequestSchema.parse({ ...target, action: "host_browser_status" }),
      },
      timeout: 60000,
    });
    if (response.error) throw new Error(response.error);
    return BotComputerHostBrowserStatusSchema.parse(response.result);
  }

  async botGrantHostBrowser(
    target: Omit<Extract<BotComputerRequest, { action: "grant_host_browser" }>, "action">,
  ): Promise<BotComputerStatus> {
    if (this.getLastServerInfoMessage()?.features?.botHostBrowser !== true)
      throw new Error("BOT_COMPUTER_HOST_BROWSER_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.computer.response">({
      message: {
        type: "bot.computer.request",
        request: BotComputerRequestSchema.parse({ ...target, action: "grant_host_browser" }),
      },
      timeout: 60000,
    });
    if (response.error) throw new Error(response.error);
    return BotComputerStatusSchema.parse(response.result);
  }

  async botLiveBrowser(request: BotLiveBrowserRequest): Promise<BotLiveBrowserResult> {
    // COMPAT(botRemoteTakeover): the computer's switch exists without a running live view, so its
    // two actions need only that feature.
    const takeoverSwitch =
      request.action === "takeover_access" || request.action === "set_takeover_access";
    const feature = takeoverSwitch ? "botRemoteTakeover" : "botLiveBrowser";
    if (this.getLastServerInfoMessage()?.features?.[feature] !== true)
      throw new Error("BOT_LIVE_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.live-browser.response">(
      {
        message: {
          type: "bot.live-browser.request",
          // COMPAT(botLiveBrowserGeneration): a host without it rejects `expectedGeneration`.
          request: BotLiveBrowserRequestSchema.parse(
            this.getLastServerInfoMessage()?.features?.botLiveBrowserGeneration === true
              ? request
              : downgradeLiveBrowserRequest(request),
          ),
        },
        timeout: 30000,
      },
    );
    if (response.error) throw new Error(response.error);
    return BotLiveBrowserResultSchema.parse(response.result);
  }

  // COMPAT(botCloudDesktop): sent only to hosts advertising features.botCloudDesktop.
  async botDesktop(request: BotDesktopRequest): Promise<BotDesktopResult> {
    if (this.getLastServerInfoMessage()?.features?.botCloudDesktop !== true)
      throw new Error("BOT_DESKTOP_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.bot-desktop.response">({
      message: {
        type: "bot.bot-desktop.request",
        request: BotDesktopRequestSchema.parse(request),
      },
      timeout: botDesktopTimeoutMs(request.action),
    });
    if (response.error) throw new Error(response.error);
    return BotDesktopResultSchema.parse(response.result);
  }

  async botOwnerApprovals(request: BotOwnerApprovalsRequest): Promise<BotOwnerApprovalsResult> {
    if (this.getLastServerInfoMessage()?.features?.botOwnerApprovals !== true)
      throw new Error("BOT_OWNER_APPROVAL_UNAVAILABLE");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"bot.owner-approvals.response">({
        message: {
          type: "bot.owner-approvals.request",
          request: BotOwnerApprovalsRequestSchema.parse(request),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    return BotOwnerApprovalsResultSchema.parse(response.result);
  }

  async botWorkflows(request: BotWorkflowsRequest): Promise<BotWorkflowsResult> {
    if (this.getLastServerInfoMessage()?.features?.botWorkflows !== true)
      throw new Error("BOT_WORKFLOW_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.workflows.response">({
      message: {
        type: "bot.workflows.request",
        request: BotWorkflowsRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    return BotWorkflowsResultSchema.parse(response.result);
  }

  async botConnections(request: BotConnectionsRequest): Promise<BotConnectionsResult> {
    if (this.getLastServerInfoMessage()?.features?.botConnections !== true)
      throw new Error("BOT_CONNECTIONS_UNAVAILABLE");
    if (
      (["capture_monitor_source", "set_resource", "prepare_resource"].includes(request.action) ||
        (request.action === "prepare_action" && request.effectSequence !== undefined)) &&
      this.getLastServerInfoMessage()?.features?.botConnectionsV2 !== true
    )
      throw new Error("BOT_CONNECTIONS_UNSUPPORTED");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.connections.response">({
      message: {
        type: "bot.connections.request",
        request: BotConnectionsRequestSchema.parse(request),
      },
      timeout: 65000,
    });
    if (response.error) throw new Error(response.error);
    return BotConnectionsResultSchema.parse(response.result);
  }

  /** COMPAT(botAccess, ADR-0360): computer-wide Bot settings on the connections request. */
  /** COMPAT(botApprovalDefaults, ADR-0444): which kinds of action ask the Owner every time. */
  async botAskKinds(
    request: Extract<BotAccessRequest, { action: "access_read_kinds" | "access_set_kind" }>,
  ): Promise<BotAskKindsResult> {
    if (this.getLastServerInfoMessage()?.features?.botApprovalDefaults !== true)
      throw new Error("BOT_CONNECTIONS_UNSUPPORTED");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.connections.response">({
      message: {
        type: "bot.connections.request",
        request: BotAccessRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotAskKindsResultSchema.parse(response.result);
  }

  async botAccess(request: BotAccessRequest): Promise<BotAccessResult> {
    if (this.getLastServerInfoMessage()?.features?.botAccess !== true)
      throw new Error("BOT_CONNECTIONS_UNSUPPORTED");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"bot.connections.response">({
      message: {
        type: "bot.connections.request",
        request: BotAccessRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotAccessResultSchema.parse(response.result);
  }

  supportsSemanticSearchHybrid(): boolean {
    return this.getLastServerInfoMessage()?.features?.semanticSearchHybrid === true;
  }

  async inspectConfiguration(input: {
    selection: import("@getpaseo/protocol/configuration-preflight").ConfigurationPreflightRequest["selection"];
    draft?: import("@getpaseo/protocol/configuration-preflight").SelectedConfigurationDraft;
    projectId?: string;
  }) {
    if (this.getLastServerInfoMessage()?.features?.configurationPreflight !== true)
      throw new Error("CONFIGURATION_PREFLIGHT_UNAVAILABLE");
    const expected = {
      projectId: input.projectId,
      kind: input.selection.kind,
      id: input.selection.id,
    };
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"host.configuration.preflight.response">({
        message: { type: "host.configuration.preflight.request", ...input },
        timeout: 30000,
      });
    if (
      response.projectId !== expected.projectId ||
      response.selection.id !== expected.id ||
      response.selection.kind !== expected.kind
    )
      throw new Error("CONFIGURATION_PREFLIGHT_REVIEW_CHANGED");
    return response;
  }

  async projectReview(input: {
    workspaceId: string;
    cwd: string;
    input: import("@getpaseo/protocol/project-review").ProjectReviewInput;
  }): Promise<import("@getpaseo/protocol/project-review").ProjectReviewResult> {
    if (this.getLastServerInfoMessage()?.features?.projectReview !== true)
      throw new Error("PROJECT_REVIEW_UNAVAILABLE");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.project_review.response">({
        message: { type: "workspace.project_review.request", ...input },
        timeout: 30000,
      });
    if (response.workspaceId !== input.workspaceId || response.cwd !== input.cwd)
      throw new Error("PROJECT_REVIEW_SCOPE_CHANGED");
    return response.result;
  }

  async executeSemanticSearch(input: {
    agentId: string;
    workspaceId: string;
    cwd: string;
    input: import("@getpaseo/protocol/semantic-search").SemanticSearchInput;
  }): Promise<import("@getpaseo/protocol/semantic-search").SemanticSearchResult> {
    if (this.getLastServerInfoMessage()?.features?.semanticSearch !== true)
      throw new Error("SEMANTIC_SEARCH_UNAVAILABLE");
    if (input.input.action === "search" && input.input.mode && !this.supportsSemanticSearchHybrid())
      throw new Error("SEMANTIC_SEARCH_HYBRID_UNSUPPORTED");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.semantic_search.response">({
        message: { type: "workspace.semantic_search.request", ...input },
        timeout: input.input.action === "index" ? 130000 : 30000,
      });
    if (
      response.agentId !== input.agentId ||
      response.workspaceId !== input.workspaceId ||
      response.cwd !== input.cwd
    )
      throw new Error("SEMANTIC_SEARCH_SCOPE_CHANGED");
    return response.result;
  }

  async refinePrompt(
    input: import("@getpaseo/protocol/prompt-refinement").PromptRefinementInput,
    options?: { signal?: AbortSignal },
  ): Promise<string> {
    if (this.getLastServerInfoMessage()?.features?.promptRefinement !== true)
      throw new Error("PROMPT_REFINEMENT_UNAVAILABLE");
    if (options?.signal?.aborted) throw new Error("PROMPT_REFINEMENT_CANCELLED");
    if (this.connectionState.status !== "connected")
      throw new Error("PROMPT_REFINEMENT_UNAVAILABLE");
    const requestId = this.createRequestId();
    const cancel = () => {
      try {
        this.sendSessionMessageStrict({
          type: "composer.refine.cancel",
          requestId,
          workspaceId: input.workspaceId,
        });
      } catch {
        /* A disconnected session cancels its owned generation on the host. */
      }
    };
    const pending = this.sendNamespacedCorrelatedSessionRequest<"composer.refine.response">({
      requestId,
      message: { type: "composer.refine.request", input },
      timeout: 120000,
    });
    options?.signal?.addEventListener("abort", cancel, { once: true });
    if (options?.signal?.aborted) cancel();
    try {
      const response = await pending;
      return this.readRefinementResponse(input.workspaceId, response, options?.signal);
    } finally {
      options?.signal?.removeEventListener("abort", cancel);
    }
  }

  protected readRefinementResponse(
    workspaceId: string,
    response: Extract<SessionOutboundMessage, { type: "composer.refine.response" }>["payload"],
    signal?: AbortSignal,
  ): string {
    if (signal?.aborted) throw new Error("PROMPT_REFINEMENT_CANCELLED");
    if (response.workspaceId !== workspaceId) throw new Error("PROMPT_REFINEMENT_SCOPE_CHANGED");
    if (response.error || response.text === null)
      throw new Error(response.error ?? "PROMPT_REFINEMENT_UNAVAILABLE");
    return response.text;
  }

  async scanWorkspaceCleanup(
    input: { requestId: string; projectIds?: string[] },
    options?: { timeoutMs?: number },
  ): Promise<import("@getpaseo/protocol/workspace-cleanup").WorkspaceCleanupScanPayload> {
    this.assertWorkspaceCleanup();
    return this.sendRequest({
      requestId: input.requestId,
      message: SessionInboundMessageSchema.parse({
        type: "workspace.cleanup.scan.request",
        ...input,
      }),
      timeout: options?.timeoutMs ?? 120000,
      options: { skipQueue: true },
      select: (reply) =>
        reply.type === "workspace.cleanup.scan.response" &&
        reply.payload.requestId === input.requestId
          ? reply.payload
          : null,
    });
  }

  async removeWorkspaceCleanup(
    input: {
      requestId: string;
      confirm: true;
      selections: { workspaceId: string; fingerprint: string }[];
    },
    options?: { timeoutMs?: number },
  ): Promise<import("@getpaseo/protocol/workspace-cleanup").WorkspaceCleanupRemovePayload> {
    this.assertWorkspaceCleanup();
    return this.sendRequest({
      requestId: input.requestId,
      message: SessionInboundMessageSchema.parse({
        type: "workspace.cleanup.remove.request",
        ...input,
      }),
      timeout: options?.timeoutMs ?? 120000,
      options: { skipQueue: true },
      select: (reply) =>
        reply.type === "workspace.cleanup.remove.response" &&
        reply.payload.requestId === input.requestId
          ? reply.payload
          : null,
    });
  }

  async cancelWorkspaceCleanup(targetRequestId: string): Promise<boolean> {
    this.assertWorkspaceCleanup();
    const requestId = this.createRequestId();
    return this.sendRequest({
      requestId,
      message: SessionInboundMessageSchema.parse({
        type: "workspace.cleanup.cancel.request",
        requestId,
        targetRequestId,
      }),
      timeout: 15000,
      options: { skipQueue: true },
      select: (reply) =>
        reply.type === "workspace.cleanup.cancel.response" &&
        reply.payload.requestId === requestId &&
        reply.payload.targetRequestId === targetRequestId
          ? reply.payload.cancelled
          : null,
    });
  }

  onWorkspaceCleanupProgress(
    listener: (
      message: import("@getpaseo/protocol/workspace-cleanup").WorkspaceCleanupProgressMessage,
    ) => void,
  ): () => void {
    return this.subscribeRawMessages((message) => {
      if (
        message.type === "workspace.cleanup.scan.progress" ||
        message.type === "workspace.cleanup.progress"
      )
        listener(message);
    });
  }

  protected assertWorkspaceCleanup(): void {
    if (this.getLastServerInfoMessage()?.features?.workspaceCleanup !== true)
      throw Object.assign(new Error("Workspace cleanup requires an updated host."), {
        code: "WORKSPACE_CLEANUP_UNAVAILABLE",
      });
  }

  async workspaceBoard(
    request: import("@getpaseo/protocol/workspace-board").WorkspaceBoardRequest,
  ): Promise<import("@getpaseo/protocol/workspace-board").WorkspaceBoardResult> {
    if (this.getLastServerInfoMessage()?.features?.workspaceBoard !== true)
      throw new Error("WORKSPACE_BOARD_UNAVAILABLE");
    return this.sendRequest({
      requestId: request.requestId,
      message: SessionInboundMessageSchema.parse(request),
      timeout: 30000,
      options: { skipQueue: true },
      select: (response) =>
        response.type === "workspace_board_response" &&
        response.payload.requestId === request.requestId
          ? response.payload.result
          : null,
    });
  }

  async artifacts(
    request: import("@getpaseo/protocol/messages").ArtifactsRequestMessage,
  ): Promise<import("@getpaseo/protocol/artifacts").ArtifactsResult> {
    if (this.getLastServerInfoMessage()?.features?.artifacts !== true)
      throw new Error("ARTIFACTS_UNAVAILABLE");
    return this.sendRequest({
      requestId: request.requestId,
      message: SessionInboundMessageSchema.parse(request),
      timeout: 30000,
      options: { skipQueue: true },
      select: (response) =>
        response.type === "artifacts.response" && response.payload.requestId === request.requestId
          ? response.payload.result
          : null,
    });
  }

  async worktreeRelationships(
    request: import("@getpaseo/protocol/worktree-relationships").WorktreeRelationshipsRequest,
  ): Promise<import("@getpaseo/protocol/worktree-relationships").WorktreeRelationshipsResult> {
    if (this.getLastServerInfoMessage()?.features?.worktreeRelationships !== true)
      throw new Error("WORKTREE_RELATIONSHIPS_UNAVAILABLE");
    return this.sendRequest({
      requestId: request.requestId,
      message: SessionInboundMessageSchema.parse(request),
      timeout: 30000,
      options: { skipQueue: true },
      select: (response) =>
        response.type === "worktree_relationships_response" &&
        response.payload.requestId === request.requestId
          ? response.payload
          : null,
    });
  }

  async workspaceEnvironments(
    scope: import("@getpaseo/protocol/workspace-environments").EnvironmentScope,
    command: import("@getpaseo/protocol/workspace-environments").WorkspaceEnvironmentsRequest["command"],
  ): Promise<import("@getpaseo/protocol/workspace-environments").EnvironmentData> {
    if (this.getLastServerInfoMessage()?.features?.workspaceEnvironments !== true) {
      throw Object.assign(new Error("Environment tools require an updated host."), {
        code: "ENVIRONMENT_UNAVAILABLE",
      });
    }
    const requestId = this.createRequestId();
    const message = SessionInboundMessageSchema.parse({
      type: "workspace.environments.request",
      requestId,
      scope,
      command,
    });
    const response = await this.sendRequest({
      requestId,
      message,
      timeout: 30000,
      options: { skipQueue: true },
      select: (reply) =>
        reply.type === "workspace.environments.response" && reply.payload.requestId === requestId
          ? reply.payload
          : null,
    });
    if (!response.ok) {
      throw Object.assign(new Error(response.error.message), { code: response.error.code });
    }
    return response.data;
  }

  async eventResponsibilitySnapshot(
    scope: EventResponsibilityScope,
  ): Promise<EventResponsibilitySnapshot> {
    this.assertEventResponsibilities();
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.event.responsibility.snapshot.response">(
        {
          message: {
            type: "workspace.event.responsibility.snapshot.request",
            scope,
            ...(this.getLastServerInfoMessage()?.features?.eventWorkflows === true
              ? { includeWorkflow: true }
              : {}),
          },
          timeout: 15000,
        },
      );
    return response.snapshot;
  }

  async eventResponsibilitySetEnabled(
    input: EventResponsibilityScope & { enabled: boolean },
  ): Promise<EventResponsibilitySnapshot> {
    this.assertEventResponsibilities();
    const { enabled, ...scope } = input;
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.event.responsibility.enable.response">(
        {
          message: {
            type: "workspace.event.responsibility.enable.request",
            scope,
            enabled,
            ...(this.getLastServerInfoMessage()?.features?.eventWorkflows === true
              ? { includeWorkflow: true }
              : {}),
          },
          timeout: 15000,
        },
      );
    return response.snapshot;
  }

  async eventResponsibilityWorkflow(
    scope: EventResponsibilityScope,
    workflow: EventWorkflowAction,
  ): Promise<EventResponsibilitySnapshot> {
    this.assertEventResponsibilities();
    if (this.getLastServerInfoMessage()?.features?.eventWorkflows !== true) {
      throw new Error("event_workflow_unavailable");
    }
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.event.responsibility.enable.response">(
        {
          message: {
            type: "workspace.event.responsibility.enable.request",
            scope,
            enabled: false,
            workflow,
          },
          timeout: 15000,
        },
      );
    if (
      response.snapshot.scope.projectId !== scope.projectId ||
      response.snapshot.scope.workspaceId !== scope.workspaceId ||
      response.snapshot.scope.scriptName !== scope.scriptName
    ) {
      throw new Error("event_workflow_denied");
    }
    return response.snapshot;
  }

  async eventResponsibilityClaim(
    input: EventResponsibilityScope & { proposalId: string },
  ): Promise<EventResponsibilityClaim> {
    this.assertEventResponsibilities();
    const { proposalId, ...scope } = input;
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.event.responsibility.claim.response">(
        {
          message: { type: "workspace.event.responsibility.claim.request", scope, proposalId },
          timeout: 15000,
        },
      );
    return response.claim;
  }

  protected assertEventResponsibilities(): void {
    if (this.getLastServerInfoMessage()?.features?.eventResponsibilities !== true) {
      throw new Error("event_responsibility_unavailable");
    }
  }

  supportsNativeMcpHealth(): boolean {
    return this.getLastServerInfoMessage()?.features?.nativeMcpHealth === true;
  }

  async nativeToolConnection(
    serverName: string,
    agentId: string,
    action: "status" | "reconnect",
    token?: string,
    signal?: AbortSignal,
  ): Promise<NativeMcpReport> {
    if (!this.supportsNativeMcpHealth()) throw new Error("TOOL_DIAGNOSTICS_UNSUPPORTED");
    const operationId = this.createRequestId();
    return this.toolDiagnosticRead(operationId, signal, () =>
      this.sendNamespacedCorrelatedSessionRequest<"tool.diagnostics.native.response">({
        message: {
          type: "tool.diagnostics.native.request",
          serverName,
          agentId,
          action,
          token,
          operationId,
        },
        timeout: 15000,
      }).then((response) => {
        if (response.report.serverName !== serverName || response.report.agentId !== agentId)
          throw new Error("TOOL_DIAGNOSTICS_CHANGED");
        return response.report;
      }),
    );
  }

  async reviewToolConnection(
    serverName: string,
    agentId?: string,
    signal?: AbortSignal,
  ): Promise<ToolDiagnosticReview> {
    const operationId = this.createRequestId();
    return this.toolDiagnosticRead(operationId, signal, () =>
      this.sendNamespacedCorrelatedSessionRequest<"tool.diagnostics.review.response">({
        message: { type: "tool.diagnostics.review.request", serverName, agentId, operationId },
        timeout: 15000,
      }).then((response) => response.review),
    );
  }

  async testToolConnection(
    serverName: string,
    revision: string,
    signal?: AbortSignal,
  ): Promise<ToolDiagnosticReport> {
    const operationId = this.createRequestId();
    return this.toolDiagnosticRead(operationId, signal, () =>
      this.sendNamespacedCorrelatedSessionRequest<"tool.diagnostics.probe.response">({
        message: {
          type: "tool.diagnostics.probe.request",
          serverName,
          revision,
          reviewed: true,
          operationId,
        },
        timeout: 15000,
      }).then((response) => response.report),
    );
  }

  async readToolSchema(
    serverName: string,
    revision: string,
    probeId: string,
    toolName: string,
    signal?: AbortSignal,
  ): Promise<ToolDiagnosticSchemaDocument> {
    const operationId = this.createRequestId();
    return this.toolDiagnosticRead(operationId, signal, () =>
      this.sendNamespacedCorrelatedSessionRequest<"tool.diagnostics.schema.response">({
        message: {
          type: "tool.diagnostics.schema.request",
          serverName,
          revision,
          probeId,
          toolName,
          operationId,
        },
        timeout: 15000,
      }).then((response) => response.document),
    );
  }

  protected async toolDiagnosticRead<T>(
    operationId: string,
    signal: AbortSignal | undefined,
    read: () => Promise<T>,
  ): Promise<T> {
    if (this.getLastServerInfoMessage()?.features?.toolConnectionDiagnostics !== true) {
      throw new Error("TOOL_DIAGNOSTICS_UNSUPPORTED");
    }
    if (signal?.aborted) throw new Error("TOOL_DIAGNOSTICS_DENIED");
    let abort: (() => void) | undefined;
    const canceled = new Promise<never>((_resolve, reject) => {
      abort = () => {
        void this.sendNamespacedCorrelatedSessionRequest<"tool.diagnostics.cancel.response">({
          message: { type: "tool.diagnostics.cancel.request", operationId },
          timeout: 15000,
        }).catch(() => undefined);
        reject(new Error("TOOL_DIAGNOSTICS_DENIED"));
      };
      signal?.addEventListener("abort", abort, { once: true });
    });
    try {
      return await Promise.race([read(), canceled]);
    } finally {
      if (abort) signal?.removeEventListener("abort", abort);
    }
  }

  async listMcpApps(serverName: string, signal?: AbortSignal): Promise<McpAppDeclaration[]> {
    const operationId = this.createRequestId();
    return this.mcpAppsRead(operationId, signal, () =>
      this.sendNamespacedCorrelatedSessionRequest<"mcp.apps.list.response">({
        message: { type: "mcp.apps.list.request", serverName, operationId },
        timeout: 15000,
      }).then((response) => response.declarations),
    );
  }

  async readMcpApp(
    serverName: string,
    toolName: string,
    resourceUri: string,
    signal?: AbortSignal,
  ): Promise<McpAppDocument> {
    const operationId = this.createRequestId();
    return this.mcpAppsRead(operationId, signal, () =>
      this.sendNamespacedCorrelatedSessionRequest<"mcp.apps.read.response">({
        message: { type: "mcp.apps.read.request", serverName, toolName, resourceUri, operationId },
        timeout: 15000,
      }).then((response) => response.document),
    );
  }

  protected async mcpAppsRead<T>(
    operationId: string,
    signal: AbortSignal | undefined,
    read: () => Promise<T>,
  ): Promise<T> {
    if (this.getLastServerInfoMessage()?.features?.mcpAppsReadOnly !== true) {
      throw new Error("MCP_APPS_UNSUPPORTED");
    }
    if (signal?.aborted) throw new Error("MCP_APPS_DENIED");
    let abort: (() => void) | undefined;
    const canceled = new Promise<never>((_resolve, reject) => {
      abort = () => {
        void this.sendNamespacedCorrelatedSessionRequest<"mcp.apps.cancel.response">({
          message: { type: "mcp.apps.cancel.request", operationId },
          timeout: 15000,
        }).catch(() => undefined);
        reject(new Error("MCP_APPS_DENIED"));
      };
      signal?.addEventListener("abort", abort, { once: true });
    });
    try {
      return await Promise.race([read(), canceled]);
    } finally {
      if (abort) signal?.removeEventListener("abort", abort);
    }
  }

  async manageMcpOauth(
    input: Omit<
      import("@getpaseo/protocol/mcp-registry").McpOauthManageRequest,
      "type" | "requestId"
    >,
  ) {
    // COMPAT(mcpOauth): hosts without the flag ignore this request; remove after 2027-11-17.
    if (this.getLastServerInfoMessage()?.features?.mcpOauth !== true)
      throw new Error("MCP_OAUTH_UNAVAILABLE");
    return this.sendNamespacedCorrelatedSessionRequest<"mcp.oauth.manage.response">({
      message: { type: "mcp.oauth.manage.request", ...input },
      timeout: 30000,
    });
  }

  async setMcpRegistry(input: {
    servers?: import("@getpaseo/protocol/mcp-registry").McpServerRegistry;
    removeServers?: string[];
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"mcp.registry.set.response">({
      message: { type: "mcp.registry.set.request", ...input },
      timeout: 15000,
    });
  }

  /** Owner-only connector catalogue (ADR-0161). Gate on `server_info.features.connectors`. */
  async listConnectors() {
    // COMPAT(connectors): remove after 2027-11-25.
    if (this.getLastServerInfoMessage()?.features?.connectors !== true)
      throw new Error("CONNECTOR_UNAVAILABLE");
    return this.sendNamespacedCorrelatedSessionRequest<"connectors.catalog.response">({
      message: { type: "connectors.catalog.request", extended: true },
      timeout: 15000,
    });
  }

  /**
   * Owner-only: the connected apps and whether one agent's running conversation has each
   * (ADR-0333). Gate on `server_info.features.connectorAgentApps`.
   */
  async listConnectorAgentApps(agentId: string) {
    // COMPAT(connectorAgentApps): remove after 2027-11-26.
    if (this.getLastServerInfoMessage()?.features?.connectorAgentApps !== true)
      throw new Error("CONNECTOR_UNAVAILABLE");
    return this.sendNamespacedCorrelatedSessionRequest<"connectors.agent_apps.list.response">({
      message: { type: "connectors.agent_apps.list.request", agentId },
      timeout: 15000,
    });
  }

  /**
   * Owner-only: the tools one connected app's server reports (ADR-0334). Listing only. Gate on
   * `server_info.features.connectorTools`.
   */
  async listConnectorTools(connectorId: string, accountId?: string) {
    // COMPAT(connectorTools): remove after 2027-11-26.
    if (this.getLastServerInfoMessage()?.features?.connectorTools !== true)
      throw new Error("CONNECTOR_UNAVAILABLE");
    return this.sendNamespacedCorrelatedSessionRequest<"connectors.tools.list.response">({
      message: {
        type: "connectors.tools.list.request",
        connectorId,
        ...(accountId ? { accountId } : {}),
      },
      timeout: 20000,
    });
  }

  /** Owner-only: read which connectors are switched off for one agent. */
  async getConnectorAvailability(agentId: string) {
    if (this.getLastServerInfoMessage()?.features?.connectorAgentAvailability !== true)
      throw new Error("CONNECTOR_UNAVAILABLE");
    return this.sendNamespacedCorrelatedSessionRequest<"connectors.availability.response">({
      message: {
        type: "connectors.availability.request",
        agentId,
        operation: { op: "get" },
      },
      timeout: 15000,
    });
  }

  /** Owner-only: switch one connector on or off for one agent (launch + runtime enforced). */
  async setConnectorAvailability(agentId: string, connectorId: string, enabled: boolean) {
    if (this.getLastServerInfoMessage()?.features?.connectorAgentAvailability !== true)
      throw new Error("CONNECTOR_UNAVAILABLE");
    return this.sendNamespacedCorrelatedSessionRequest<"connectors.availability.response">({
      message: {
        type: "connectors.availability.request",
        agentId,
        operation: { op: "set", connectorId, enabled },
      },
      timeout: 15000,
    });
  }

  /** Owner-only connect/test/refresh/disconnect/delete for one connector. */
  async manageConnector(
    input: Omit<
      import("@getpaseo/protocol/connectors").ConnectorsAccountRequest,
      "type" | "requestId"
    >,
  ) {
    // COMPAT(connectors): remove after 2027-11-25.
    if (this.getLastServerInfoMessage()?.features?.connectors !== true)
      throw new Error("CONNECTOR_UNAVAILABLE");
    return this.sendNamespacedCorrelatedSessionRequest<"connectors.account.response">({
      message: { type: "connectors.account.request", ...input },
      timeout: 180000,
    });
  }

  async managedLocalModel(
    input: import("@getpaseo/protocol/local-model-managed").ManagedLocalModelInput,
  ) {
    return this.sendNamespacedCorrelatedSessionRequest<"localmodel.managed.response">({
      message: { type: "localmodel.managed.request", ...input },
      timeout: 15000,
    });
  }

  async recommendLocalModel(input: { refresh?: boolean } = {}) {
    return this.sendNamespacedCorrelatedSessionRequest<"localmodel.recommendation.response">({
      message: { type: "localmodel.recommendation.request", ...input },
      timeout: 15000,
    });
  }

  async inspectLocalModel(input: { runner: "ollama" | "lmstudio" }) {
    return this.sendNamespacedCorrelatedSessionRequest<"localmodel.inspect.response">({
      message: { type: "localmodel.inspect.request", runner: input.runner },
      timeout: 30000,
    });
  }

  async installLocalModelTool(input: { runner: "ollama" | "lmstudio"; recipeId: "ollama-brew" }) {
    return this.sendNamespacedCorrelatedSessionRequest<"localmodel.install.response">({
      message: {
        type: "localmodel.install.request",
        runner: input.runner,
        recipeId: input.recipeId,
        confirm: true,
      },
      timeout: 10 * 60 * 1000,
    });
  }

  async discoverModelServers(
    input: import("@getpaseo/protocol/model-server-discovery").ModelServerDiscoveryOptions = {},
  ) {
    return this.sendNamespacedCorrelatedSessionRequest<"modelserver.discovery.response">({
      message: { type: "modelserver.discovery.request", options: input },
      timeout: 60000,
    });
  }

  async probeAiGateway(input: { baseUrl: string; apiKey?: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"aigateway.probe.response">({
      message: {
        type: "aigateway.probe.request",
        baseUrl: input.baseUrl,
        ...(input.apiKey?.trim() ? { apiKey: input.apiKey } : {}),
      },
      timeout: 30000,
    });
  }

  async getAmbleRoutingList() {
    return this.sendNamespacedCorrelatedSessionRequest<"lyre.routing.list.get.response">({
      message: { type: "lyre.routing.list.get.request" },
      timeout: 15000,
    });
  }

  async saveAmbleRoutingList(input: {
    list: import("@getpaseo/protocol/amble-routing").AmbleRoutingList;
    expectedRevision?: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"lyre.routing.list.save.response">({
      message: {
        type: "lyre.routing.list.save.request",
        list: input.list,
        ...(input.expectedRevision ? { expectedRevision: input.expectedRevision } : {}),
      },
      timeout: 15000,
    });
  }

  async getAmbleRoutingUsage() {
    return this.sendNamespacedCorrelatedSessionRequest<"lyre.routing.usage.get.response">({
      message: { type: "lyre.routing.usage.get.request" },
      timeout: 15000,
    });
  }

  protected assertSetupImport(): void {
    if (this.getLastServerInfoMessage()?.features?.setupImport !== true) {
      throw new Error("SETUP_IMPORT_UNSUPPORTED");
    }
  }

  protected assertAgentSetupImport(): void {
    if (this.getLastServerInfoMessage()?.features?.agentSetupImport !== true) {
      throw new Error("AGENT_SETUP_UNSUPPORTED");
    }
  }

  /**
   * Read-only plan of memory entries and text-only skills found in this computer's
   * Claude Code, Codex and Cursor folders. Writes stay with the existing Memory and
   * reviewed setup-import owners.
   */
  async scanAgentSetup(sources: readonly AgentSetupSource[]): Promise<AgentSetupScanResult> {
    this.assertAgentSetupImport();
    const requestId = this.createRequestId();
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "agent.setup.scan.request", requestId, sources: [...sources] },
      responseType: "agent.setup.scan.response",
    });
    return { sources: response.sources, notices: response.notices };
  }

  async previewSetupImport(request: SetupImportRequest): Promise<SetupImportPreview> {
    this.assertSetupImport();
    const requestId = this.createRequestId();
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "agent.skills.import.preview.request", requestId, request },
      responseType: "agent.skills.import.preview.response",
    });
    return response.preview;
  }

  async applySetupImport(
    request: SetupImportRequest,
    expectedRevision: string,
    acknowledgeScan?: boolean,
  ): Promise<SetupImportResult> {
    this.assertSetupImport();
    const requestId = this.createRequestId();
    const response = await this.sendCorrelatedSessionRequest({
      message: {
        type: "agent.skills.import.apply.request",
        requestId,
        request,
        expectedRevision,
        ...(acknowledgeScan === true ? { acknowledgeScan: true } : {}),
      },
      responseType: "agent.skills.import.apply.response",
    });
    return response.result;
  }

  /** Owner review of agent-proposed skills: list, review, approve or reject (ADR-0198). */
  async skillProposals(operation: SkillProposalsOperation): Promise<SkillProposalsResult> {
    const requestId = this.createRequestId();
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "agent.skills.proposals.request", requestId, operation },
      responseType: "agent.skills.proposals.response",
    });
    return response.result;
  }

  async searchFiles(
    input: {
      cwd: string;
      query: string;
      mode: "files" | "text";
      matchCase?: boolean;
      wholeWord?: boolean;
      regex?: boolean;
      scope?: string;
      limit?: number;
    },
    requestId?: string,
  ): Promise<CorrelatedResponsePayload<"files.search.response">> {
    const payload = await this.sendNamespacedCorrelatedSessionRequest<"files.search.response">({
      requestId,
      message: { type: "files.search.request", ...input },
    });
    if (payload.error) {
      throw new Error(payload.error);
    }
    return payload;
  }

  async setupProvider(
    provider: AgentProvider,
    action: "check" | "login" | "login-browser" | "login-code" | "submit-code" | "cancel",
    authorizationCode?: string,
  ) {
    return this.sendCorrelatedSessionRequest({
      message: { type: "provider_setup_request", provider, action, authorizationCode },
      responseType: "provider_setup_response",
      // Outlast the host's 120 s provider deadline so its coded error reaches the user.
      timeout: 125000,
    });
  }

  async providerInstallStatus(includeUpdates = false): Promise<ProviderInstallSnapshot> {
    const requestId = this.createRequestId();
    return this.sendCorrelatedSessionRequest({
      message: {
        type: "provider.install.status.request",
        requestId,
        ...(includeUpdates ? { includeUpdates: true } : {}),
      },
      responseType: "provider.install.status.response",
    });
  }

  async providerInstallStart(
    providerId: ProviderInstallSnapshot["recipes"][number]["id"],
    update = false,
    options: { consentCapable?: boolean } = {},
  ): Promise<ProviderInstallSnapshot> {
    const requestId = this.createRequestId();
    return this.sendCorrelatedSessionRequest({
      message: {
        type: "provider.install.start.request",
        requestId,
        providerId,
        ...(update ? { update: true } : {}),
        // Only for hosts advertising `providerInstallConsent`; older hosts reject unknown fields.
        ...(options.consentCapable ? { consentCapable: true } : {}),
      },
      responseType: "provider.install.start.response",
    });
  }

  async providerInstallConsent(
    providerId: ProviderInstallSnapshot["recipes"][number]["id"],
    decision: "allow" | "deny",
  ): Promise<ProviderInstallSnapshot> {
    const requestId = this.createRequestId();
    return this.sendCorrelatedSessionRequest({
      message: { type: "provider.install.consent.request", requestId, providerId, decision },
      responseType: "provider.install.consent.response",
    });
  }

  async providerInstallCancel(
    providerId: ProviderInstallSnapshot["recipes"][number]["id"],
  ): Promise<ProviderInstallSnapshot> {
    const requestId = this.createRequestId();
    return this.sendCorrelatedSessionRequest({
      message: { type: "provider.install.cancel.request", requestId, providerId },
      responseType: "provider.install.cancel.response",
    });
  }

  async listConnectedCliAgents(): Promise<ConnectedCliAgent[]> {
    const requestId = this.createRequestId();
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "cli-agents.list.request", requestId },
      responseType: "cli-agents.list.response",
    });
    return response.entries;
  }

  async connectCliAgent(input: {
    workspaceId: string;
    provider: "claude" | "codex" | "opencode" | "pi";
    providerHandleId: string;
    taskSummary: string;
  }): Promise<ConnectedCliAgent[]> {
    const requestId = this.createRequestId();
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "cli-agents.connect.request", requestId, ...input },
      responseType: "cli-agents.connect.response",
    });
    return response.entries;
  }

  async startCliAgent(
    input: { workspaceId: string; profileId: string; taskSummary: string },
    retryRequestId?: string,
  ): Promise<ConnectedCliAgent[]> {
    const requestId = this.createRequestId(retryRequestId);
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "cli-agents.start.request", requestId, ...input },
      responseType: "cli-agents.start.response",
    });
    return response.entries;
  }

  async attachCliTerminal(input: {
    workspaceId: string;
    terminalId: string;
    taskSummary: string;
  }): Promise<ConnectedCliAgent[]> {
    const requestId = this.createRequestId();
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "cli-agents.attach-terminal.request", requestId, ...input },
      responseType: "cli-agents.attach-terminal.response",
    });
    return response.entries;
  }

  async disconnectCliAgent(id: string): Promise<ConnectedCliAgent[]> {
    const requestId = this.createRequestId();
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "cli-agents.disconnect.request", requestId, id },
      responseType: "cli-agents.disconnect.response",
    });
    return response.entries;
  }

  async listAgentSkillCatalog(includeProjectSkills = false): Promise<AgentSkillCatalogItem[]> {
    const requestId = this.createRequestId();
    const response = await this.sendCorrelatedSessionRequest({
      message: {
        type: "agent.skills.catalog.list.request",
        requestId,
        ...(includeProjectSkills ? { includeProjectSkills: true } : {}),
      },
      responseType: "agent.skills.catalog.list.response",
    });
    return response.items;
  }

  // Invite one device to one chat (ADR-0357). Owner only; the host refuses everyone else.

  async inspectWorkspaceShare(agentId: string) {
    this.assertWorkspaceShare();
    const payload =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.share.inspect.response">({
        message: { type: "workspace.share.inspect.request", agentId },
        timeout: 15000,
      });
    if (payload.error) throw new Error(payload.error);
    return payload;
  }

  /** True when the computer makes view-only links and enforces them. Older ones cannot. */
  supportsWorkspaceShareViewOnly(): boolean {
    return this.getLastServerInfoMessage()?.features?.workspaceShareViewOnly === true;
  }

  /**
   * `acceptedRisk` says the Owner accepted the warning; no link is made without it. `mode` and
   * `durationMs` are requests: the computer enforces the mode and clamps the lifetime.
   */
  async createWorkspaceShare(
    agentId: string,
    acceptedRisk: boolean,
    options: { mode?: "view" | "send"; durationMs?: number } = {},
  ) {
    this.assertWorkspaceShare();
    const wantsView = options.mode === "view";
    // An older computer ignores `mode` and would make a link that can send: never ask it for one.
    if (wantsView && !this.supportsWorkspaceShareViewOnly())
      throw new Error("WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED");
    const payload =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.share.create.response">({
        message: {
          type: "workspace.share.create.request",
          agentId,
          acceptedRisk,
          ...(wantsView ? { mode: "view" as const } : {}),
          ...(options.durationMs !== undefined ? { durationMs: options.durationMs } : {}),
        },
        timeout: 30000,
      });
    if (payload.error) throw new Error(payload.error);
    // Whatever the computer made must be what was asked for; if not, take it back at once.
    if (wantsView && payload.share && payload.share.mode !== "view") {
      await this.revokeWorkspaceShare(payload.share.id).catch(() => undefined);
      throw new Error("WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED");
    }
    return payload;
  }

  /** Owner only: who in a Team may reach this computer. */
  async teamMemberAccess(command: TeamMemberAccessCommand) {
    // COMPAT(teamMemberAccess): added 2026-12-09, remove after 2027-06-09.
    if (this.lastServerInfoMessage?.features?.teamMemberAccess !== true)
      throw new Error("TEAM_ACCESS_UNSUPPORTED");
    const payload =
      await this.sendNamespacedCorrelatedSessionRequest<"team.member_access.response">({
        message: { type: "team.member_access.request", command },
        timeout: 15000,
      });
    if (payload.error || !payload.state)
      throw new Error(payload.error ?? "TEAM_ACCESS_UNAVAILABLE");
    return payload.state;
  }

  async listWorkspaceShares() {
    this.assertWorkspaceShare();
    const payload =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.share.list_shares.response">({
        message: { type: "workspace.share.list_shares.request" },
        timeout: 15000,
      });
    if (payload.error) throw new Error(payload.error);
    return payload.shares;
  }

  async revokeWorkspaceShare(shareId: string) {
    this.assertWorkspaceShare();
    const payload =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.share.revoke.response">({
        message: { type: "workspace.share.revoke.request", shareId },
        timeout: 30000,
      });
    if (payload.error) throw new Error(payload.error);
    return payload.share;
  }

  async renewWorkspaceShare(shareId: string) {
    this.assertWorkspaceShare();
    const payload =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.share.renew.response">({
        message: { type: "workspace.share.renew.request", shareId },
        timeout: 15000,
      });
    if (payload.error) throw new Error(payload.error);
    return payload.share;
  }

  protected assertWorkspaceShare(): void {
    if (this.lastServerInfoMessage?.features?.workspaceShare !== true)
      throw new Error("WORKSPACE_SHARE_UNAVAILABLE");
  }

  // ============================================================================
  // Agent Interaction
  // ============================================================================

  async getProviderAvailability(
    provider: AgentProvider,
  ): Promise<{ provider: AgentProvider; available: boolean; error?: string | null }> {
    return this.sendCorrelatedSessionRequest({
      message: { type: "get_provider_availability_request", provider },
      responseType: "get_provider_availability_response",
      timeout: 5_000,
    });
  }

  async skillEffectiveness(input: {
    projectId: string;
    request: import("@getpaseo/protocol/skill-effectiveness").SkillEffectivenessInput;
  }): Promise<import("@getpaseo/protocol/skill-effectiveness").SkillEffectivenessResult> {
    if (this.getLastServerInfoMessage()?.features?.skillEffectiveness !== true)
      throw new Error("SKILL_EFFECTIVENESS_UNAVAILABLE");
    const projectId = input.projectId;
    const request = SkillEffectivenessInputSchema.parse(input.request);
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"project.skill_effectiveness.response">({
        message: { type: "project.skill_effectiveness.request", projectId, request },
        timeout: request.action === "compare" ? 330000 : 30000,
      });
    if (response.projectId !== projectId) throw new Error("SKILL_EFFECTIVENESS_SCOPE_CHANGED");
    if (!skillReplyMatches(projectId, request, response.result))
      throw new Error("SKILL_EFFECTIVENESS_SCOPE_CHANGED");
    return response.result;
  }

  async agentEngineering(input: {
    workspaceId: string;
    projectId: string;
    agentId: string;
    cwd: string;
    input: import("@getpaseo/protocol/agent-engineering").AgentEngineeringInput;
  }): Promise<import("@getpaseo/protocol/agent-engineering").AgentEngineeringResult> {
    if (this.getLastServerInfoMessage()?.features?.agentEngineering !== true)
      throw new Error("AGENT_ENGINEERING_UNAVAILABLE");
    const expectedComputerId = this.getLastServerInfoMessage()?.serverId;
    const request = AgentEngineeringInputSchema.parse(input.input);
    const expected = {
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      agentId: input.agentId,
      cwd: input.cwd,
      action: request.action,
    };
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.engineering.response">({
        message: { type: "workspace.engineering.request", ...input, input: request },
        timeout: 30000,
      });
    if (
      response.workspaceId !== expected.workspaceId ||
      response.projectId !== expected.projectId ||
      response.agentId !== expected.agentId ||
      response.cwd !== expected.cwd ||
      response.result.action !== expected.action
    )
      throw new Error("AGENT_ENGINEERING_SCOPE_CHANGED");
    const result = response.result;
    if (!engineeringReplyMatches(expected, expectedComputerId, request, result))
      throw new Error("AGENT_ENGINEERING_SCOPE_CHANGED");
    return result;
  }

  async getTaskBudget(agentId: string): Promise<TaskBudgetSnapshot> {
    if (this.getLastServerInfoMessage()?.features?.taskBudgets !== true) {
      throw new Error("task_budget_unavailable");
    }
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"agent.task_budget.get.response">({
        message: { type: "agent.task_budget.get.request", agentId },
        timeout: 15000,
      });
    if (response.agentId !== agentId) throw new Error("task_budget_scope_mismatch");
    return response.snapshot;
  }

  async getHarnessExperiment(projectId: string): Promise<HarnessExperimentSnapshot> {
    if (this.getLastServerInfoMessage()?.features?.harnessExperiments !== true)
      throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE");
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "harness_experiment_get_request", projectId },
      responseType: "harness_experiment_get_response",
      timeout: 15000,
    });
    if (response.snapshot.projectId !== projectId)
      throw new Error("HARNESS_EXPERIMENT_SCOPE_MISMATCH");
    return HarnessExperimentSnapshotSchema.parse(response.snapshot);
  }

  async setHarnessExperiment(
    projectId: string,
    input: HarnessExperimentSetInput,
  ): Promise<HarnessExperimentSnapshot> {
    if (this.getLastServerInfoMessage()?.features?.harnessExperiments !== true)
      throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE");
    const patch = HarnessExperimentSetInputSchema.parse(input);
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "harness_experiment_set_request", projectId, ...patch },
      responseType: "harness_experiment_set_response",
      timeout: 15000,
    });
    if (response.snapshot.projectId !== projectId)
      throw new Error("HARNESS_EXPERIMENT_SCOPE_MISMATCH");
    return HarnessExperimentSnapshotSchema.parse(response.snapshot);
  }

  async getHarnessExperimentSelection(
    projectId: string,
  ): Promise<HarnessExperimentSelectionSnapshot> {
    if (this.getLastServerInfoMessage()?.features?.harnessExperimentSelection !== true)
      throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE");
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "harness_experiment_get_request", projectId, selectionVersion: 2 },
      responseType: "harness_experiment_get_response",
      timeout: 15000,
    });
    const snapshot = HarnessExperimentSelectionSnapshotSchema.parse(response.snapshot);
    if (snapshot.projectId !== projectId) throw new Error("HARNESS_EXPERIMENT_SCOPE_MISMATCH");
    return snapshot;
  }

  async setHarnessExperimentSelection(
    projectId: string,
    input: HarnessExperimentSelectionSetInput,
  ): Promise<HarnessExperimentSelectionSnapshot> {
    if (this.getLastServerInfoMessage()?.features?.harnessExperimentSelection !== true)
      throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE");
    const patch = HarnessExperimentSelectionSetInputSchema.parse(input);
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "harness_experiment_set_request", projectId, selectionVersion: 2, ...patch },
      responseType: "harness_experiment_set_response",
      timeout: 15000,
    });
    const snapshot = HarnessExperimentSelectionSnapshotSchema.parse(response.snapshot);
    if (snapshot.projectId !== projectId) throw new Error("HARNESS_EXPERIMENT_SCOPE_MISMATCH");
    return snapshot;
  }

  async setTaskBudget(agentId: string, limits: TaskBudgetLimits): Promise<TaskBudgetSnapshot> {
    if (this.getLastServerInfoMessage()?.features?.taskBudgets !== true) {
      throw new Error("task_budget_unavailable");
    }
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"agent.task_budget.set.response">({
        message: { type: "agent.task_budget.set.request", agentId, limits },
        timeout: 15000,
      });
    if (response.agentId !== agentId) throw new Error("task_budget_scope_mismatch");
    return response.snapshot;
  }
}
