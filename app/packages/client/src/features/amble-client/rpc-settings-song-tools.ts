import { assertHostAnswered } from "./host-answered.js";
import type {
  SkillProposalsOperation,
  SkillProposalsResult,
} from "@getpaseo/protocol/skill-proposals";
import { createConnectedBuildClient } from "../../connected-build.js";
import type { DangerousCommandMode } from "@getpaseo/protocol/dangerous-commands";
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
import {
  SongKnowledgeAnyRequestSchema,
  SongKnowledgeResultSchema,
  type SongKnowledgeAnyRequest,
  type SongKnowledgeResult,
} from "@getpaseo/protocol/song-knowledge";
import {
  SongRuntimeRequestSchema,
  SongRuntimeResultSchema,
  type SongRuntimeRequest,
  type SongRuntimeResult,
} from "@getpaseo/protocol/song-runtime";
import {
  SongResearchRequestSchema,
  SongResearchResultSchema,
  type SongResearchRequest,
  type SongResearchResult,
} from "@getpaseo/protocol/song-research";
import {
  SongLearningRequestSchema,
  SongLearningResultSchema,
  type SongLearningRequest,
  type SongLearningResult,
} from "@getpaseo/protocol/song-learning";
import {
  SongSlackToolsRequestSchema,
  SongSlackToolsResultSchema,
  type SongSlackToolsRequest,
  type SongSlackToolsResult,
} from "@getpaseo/protocol/song-slack-tools";
import {
  SongComputerHostBrowserStatusSchema,
  SongComputerPolicyRequestSchema,
  SongComputerPolicyResultSchema,
  SongComputerAutoReviewRequestSchema,
  SongComputerAutoReviewResultSchema,
  SongComputerLegacyAutoReviewResultSchema,
  type SongComputerAutoReviewRequest,
  type SongComputerAutoReviewResult,
  type SongComputerLegacyAutoReviewResult,
  SongComputerRequestSchema,
  SongComputerStatusSchema,
  type SongComputerHostBrowserStatus,
  type SongComputerPolicyRequest,
  type SongComputerPolicyResult,
  type SongComputerRequest,
  type SongComputerStatus,
} from "@getpaseo/protocol/song-computer";
import {
  downgradeLiveBrowserRequest,
  SongLiveBrowserRequestSchema,
  SongLiveBrowserResultSchema,
  type SongLiveBrowserRequest,
  type SongLiveBrowserResult,
} from "@getpaseo/protocol/song-live-browser";
import { botDesktopTimeoutMs } from "./bot-desktop-timeout.js";
import {
  SongBotDesktopRequestSchema,
  SongBotDesktopResultSchema,
  type SongBotDesktopRequest,
  type SongBotDesktopResult,
} from "@getpaseo/protocol/song-bot-desktop";
import {
  SongOwnerApprovalsRequestSchema,
  SongOwnerApprovalsResultSchema,
  type SongOwnerApprovalsRequest,
  type SongOwnerApprovalsResult,
} from "@getpaseo/protocol/song-owner-approvals";
import {
  SongWorkflowsRequestSchema,
  SongWorkflowsResultSchema,
  type SongWorkflowsRequest,
  type SongWorkflowsResult,
} from "@getpaseo/protocol/song-workflows";
import {
  SongConnectionsRequestSchema,
  SongConnectionsResultSchema,
  SongBotAccessRequestSchema,
  SongBotAccessResultSchema,
  type SongBotAccessRequest,
  type SongBotAccessResult,
  type SongConnectionsRequest,
  type SongConnectionsResult,
} from "@getpaseo/protocol/song-connections";
import {
  SongSpecialistsRequestSchema,
  SongAccountSpecialistsRequestSchema,
  SongAccountSpecialistsResultSchema,
  SongSpecialistsResultSchema,
  type SongSpecialistsRequest,
  type SongSpecialistsResult,
} from "@getpaseo/protocol/song-specialists";
import {
  SongPagesRequestSchema,
  SongPagesResultSchema,
  type SongPagesRequest,
  type SongPagesResult,
} from "@getpaseo/protocol/song-pages";
import type {
  ChatShareCreateResponseMessage,
  ChatShareListResponseMessage,
  ChatShareRevokeResponseMessage,
} from "@getpaseo/protocol/messages";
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
 * The feature a Bots action needs beyond Bot sync, if any. COMPAT(songBotLook): an older host has no
 * computer look, so the app keeps its device cache. COMPAT(songChatCreation): it has no saved Bot run
 * schedules either.
 */
function songBotsActionFeature(action: string) {
  if (action === "look" || action === "set_look") return "songBotLook" as const;
  if (action === "run_schedule" || action === "set_run_schedule")
    return "songChatCreation" as const;
  return null;
}

export abstract class AmbleClientSettingsSongRpc extends AmbleClientStreamsGitRpc {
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

  async nativeReview(input: {
    agentId: string;
    workspaceId: string;
    cwd: string;
    action: "inspect" | "start";
    token?: string;
    target?: import("@getpaseo/protocol/native-review").NativeReviewTarget;
  }) {
    if (this.getLastServerInfoMessage()?.features?.nativeReview !== true)
      throw new Error("NATIVE_REVIEW_HOST_UNSUPPORTED");
    const requestId = this.createRequestId();
    return this.sendRequest({
      requestId,
      message: SessionInboundMessageSchema.parse({
        type: "agent.native_review.request",
        requestId,
        ...input,
      }),
      options: { skipQueue: true },
      select: (message) =>
        message.type === "agent.native_review.response" && message.payload.requestId === requestId
          ? message.payload
          : null,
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

  async exchangeSidebarSync(
    changes: SidebarSyncEntries,
    seed?: SidebarSyncEntries,
  ): Promise<CorrelatedResponsePayload<"sidebar.sync.exchange.response">> {
    if (this.getLastServerInfoMessage()?.features?.sidebarSync !== true)
      throw new Error("SIDEBAR_SYNC_UNAVAILABLE");
    return this.sendNamespacedCorrelatedSessionRequest<"sidebar.sync.exchange.response">({
      message: { type: "sidebar.sync.exchange.request", changes, ...(seed ? { seed } : {}) },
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

  protected requireSiteLoginsSupport(): void {
    // COMPAT(siteLogins): added in v0.1.11; retain through 2027-10-31.
    if (this.getLastServerInfoMessage()?.features?.siteLogins !== true) {
      throw new Error("SITE_LOGINS_UNAVAILABLE: Update the host to manage saved sign-ins.");
    }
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

  async songBots(
    request: import("@getpaseo/protocol/song-bots").SongBotsRequest,
  ): Promise<import("@getpaseo/protocol/song-bots").SongBotsResult> {
    // COMPAT(songBotSync): absent/false hosts keep device-local Music through 2027-10-31.
    if (this.getLastServerInfoMessage()?.features?.songBotSync !== true)
      throw new Error("SONG_BOTS_UNAVAILABLE");
    const {
      SongBotsRequestSchema,
      SongBotsResultSchema,
      downgradeHostBrowserSources,
      downgradeMascots,
    } = await import("@getpaseo/protocol/song-bots");
    const features = this.getLastServerInfoMessage()?.features;
    // An older host refuses these actions, so they are never sent to one.
    const needed = songBotsActionFeature(request.action);
    if (needed && features?.[needed] !== true) throw new Error("SONG_BOTS_UNAVAILABLE");
    // COMPAT(songHostBrowser): a host without the flag would reject the whole document.
    // COMPAT(songPetLibrary): likewise for a bot carrying `mascot`.
    let document = request.action === "save" ? request.document : null;
    if (document && features?.songHostBrowser !== true)
      document = downgradeHostBrowserSources(document);
    if (document && features?.songPetLibrary !== true) document = downgradeMascots(document);
    const outbound = request.action === "save" && document ? { ...request, document } : request;
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.bots.response">({
      message: { type: "song.bots.request", request: SongBotsRequestSchema.parse(outbound) },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return SongBotsResultSchema.parse(response.result);
  }

  async songPets(
    request: import("@getpaseo/protocol/song-pets").SongPetsRequest,
  ): Promise<import("@getpaseo/protocol/song-pets").SongPetsResult> {
    // COMPAT(songPetLibrary): absent/false hosts keep imported pets on the importing device.
    if (this.getLastServerInfoMessage()?.features?.songPetLibrary !== true)
      throw new Error("SONG_PETS_UNAVAILABLE");
    const { SongPetsRequestSchema, SongPetsResultSchema } =
      await import("@getpaseo/protocol/song-pets");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.pets.response">({
      message: { type: "song.pets.request", request: SongPetsRequestSchema.parse(request) },
      timeout: 60000,
    });
    if (response.error) throw new Error(response.error);
    return SongPetsResultSchema.parse(response.result);
  }

  async songTracking(
    request: import("@getpaseo/protocol/song-tracking").SongTrackingRequest,
  ): Promise<import("@getpaseo/protocol/song-tracking").SongTrackingResult> {
    // COMPAT(songTracking, ADR-0179): absent/false hosts keep no page Trackings.
    if (this.getLastServerInfoMessage()?.features?.songTracking !== true)
      throw new Error("SONG_TRACKING_UNAVAILABLE");
    const { SongTrackingRequestSchema, SongTrackingResultsSchema } =
      await import("@getpaseo/protocol/song-tracking");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.tracking.response">({
      message: {
        type: "song.tracking.request",
        request: SongTrackingRequestSchema.parse(request),
      },
      timeout: 60000,
    });
    if (response.error) throw new Error(response.error);
    if (!response.result) throw new Error("SONG_TRACKING_UNAVAILABLE");
    return SongTrackingResultsSchema.parse(response.result);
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

  async songRoomTranscript(
    request: import("@getpaseo/protocol/song-room-transcript").SongRoomTranscriptRequest,
  ): Promise<import("@getpaseo/protocol/song-room-transcript").SongRoomTranscriptResult> {
    // COMPAT(songRoomTranscript, ADR-0186): absent/false hosts keep no room transcript to read.
    if (this.getLastServerInfoMessage()?.features?.songRoomTranscript !== true)
      throw new Error("SONG_ROOM_TRANSCRIPT_UNAVAILABLE");
    const { SongRoomTranscriptRequestSchema, SongRoomTranscriptResultSchema } =
      await import("@getpaseo/protocol/song-room-transcript");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"song.room-transcript.response">({
        message: {
          type: "song.room-transcript.request",
          request: SongRoomTranscriptRequestSchema.parse(request),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    if (!response.result) throw new Error("SONG_ROOM_TRANSCRIPT_UNAVAILABLE");
    return SongRoomTranscriptResultSchema.parse(response.result);
  }

  async eventTriggers(
    request: import("@getpaseo/protocol/event-triggers").EventTriggersRequest,
  ): Promise<import("@getpaseo/protocol/event-triggers").EventTriggersResult> {
    // COMPAT(eventTriggers, ADR-0184): absent/false hosts keep no event triggers to manage; the
    // trigger picker keeps its hand-off to Tasks there. Nothing is sent.
    if (this.getLastServerInfoMessage()?.features?.eventTriggers !== true)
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

  async songRunAudit(
    request: import("@getpaseo/protocol/song-run-audit").SongRunAuditRequest,
  ): Promise<import("@getpaseo/protocol/song-run-audit").SongRunAuditResult> {
    // COMPAT(songRunAudit): hosts without the flag keep no readable run audit.
    if (this.getLastServerInfoMessage()?.features?.songRunAudit !== true)
      throw new Error("SONG_RUN_AUDIT_UNAVAILABLE");
    // COMPAT(botRunAuditAsk, ADR-0348): an older host would reject the question as invalid.
    const asking = request.action === "ask" || request.action === "ask_models";
    if (asking && this.getLastServerInfoMessage()?.features?.botRunAuditAsk !== true)
      throw new Error("SONG_RUN_AUDIT_UNAVAILABLE");
    const { SongRunAuditRequestSchema, SongRunAuditResultSchema } =
      await import("@getpaseo/protocol/song-run-audit");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.run-audit.response">({
      message: {
        type: "song.run-audit.request",
        request: SongRunAuditRequestSchema.parse(request),
      },
      // A question waits for a model; the host gives up first, after a minute.
      timeout: request.action === "ask" ? 90000 : 30000,
    });
    if (response.error) throw new Error(response.error);
    return SongRunAuditResultSchema.parse(response.result);
  }

  async songRunReflection(
    request: import("@getpaseo/protocol/song-run-reflection").SongRunReflectionRequest,
  ): Promise<import("@getpaseo/protocol/song-run-reflection").SongRunReflectionResult> {
    // COMPAT(songRunReflection): hosts without the flag have no reflection setting to read or write.
    if (this.getLastServerInfoMessage()?.features?.songRunReflection !== true)
      throw new Error("SONG_RUN_REFLECTION_UNAVAILABLE");
    const { SongRunReflectionRequestSchema, SongRunReflectionResultSchema } =
      await import("@getpaseo/protocol/song-run-reflection");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"song.run-reflection.response">({
        message: {
          type: "song.run-reflection.request",
          request: SongRunReflectionRequestSchema.parse(request),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    return SongRunReflectionResultSchema.parse(response.result);
  }

  async songBotCheckpoints(
    request: import("@getpaseo/protocol/song-bot-checkpoints").BotCheckpointsRequest,
  ): Promise<import("@getpaseo/protocol/song-bot-checkpoints").BotCheckpointsResult> {
    // COMPAT(botCheckpoints, ADR-0319): absent hosts keep no Bot file checkpoints.
    if (this.getLastServerInfoMessage()?.features?.songBotCheckpoints !== true)
      throw new Error("SONG_BOT_CHECKPOINTS_UNAVAILABLE");
    const { BotCheckpointsRequestSchema, BotCheckpointsResultSchema } =
      await import("@getpaseo/protocol/song-bot-checkpoints");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"song.bot-checkpoints.response">({
        message: {
          type: "song.bot-checkpoints.request",
          request: BotCheckpointsRequestSchema.parse(request),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    return BotCheckpointsResultSchema.parse(response.result);
  }

  async songBotMemorySource(
    request: import("@getpaseo/protocol/song-bot-memory-source").SongBotMemorySourceRequest,
  ): Promise<import("@getpaseo/protocol/song-bot-memory-source").SongBotMemorySourceResult> {
    // COMPAT(botMemorySource, ADR-0349): absent hosts keep no memory from apps.
    if (this.getLastServerInfoMessage()?.features?.botMemorySource !== true)
      throw new Error("SONG_MEMORY_SOURCE_UNAVAILABLE");
    const { SongBotMemorySourceRequestSchema, SongBotMemorySourceResultSchema } =
      await import("@getpaseo/protocol/song-bot-memory-source");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"song.bot-memory-source.response">({
        message: {
          type: "song.bot-memory-source.request",
          request: SongBotMemorySourceRequestSchema.parse(request),
        },
        // Saving and Read now wait for the app; the host gives up after 30 seconds per read.
        timeout: 75000,
      });
    if (response.error) throw new Error(response.error);
    return SongBotMemorySourceResultSchema.parse(response.result);
  }

  async songBotCurator(
    request: import("@getpaseo/protocol/song-bot-curator").BotCuratorRequest,
  ): Promise<import("@getpaseo/protocol/song-bot-curator").BotCuratorResult> {
    // COMPAT(botCurator, ADR-0319): absent hosts offer no Bot skill curator.
    if (this.getLastServerInfoMessage()?.features?.songBotCurator !== true)
      throw new Error("SONG_BOT_CURATOR_UNAVAILABLE");
    const { BotCuratorRequestSchema, BotCuratorResultSchema } =
      await import("@getpaseo/protocol/song-bot-curator");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.bot-curator.response">(
      {
        message: {
          type: "song.bot-curator.request",
          request: BotCuratorRequestSchema.parse(request),
        },
        timeout: 30000,
      },
    );
    if (response.error) throw new Error(response.error);
    return BotCuratorResultSchema.parse(response.result);
  }

  async songBotImport(
    request: import("@getpaseo/protocol/song-bot-import").BotImportRequest,
  ): Promise<import("@getpaseo/protocol/song-bot-import").BotImportResult> {
    // COMPAT(songBotImport, ADR-0319): absent hosts cannot preview a Bot package.
    if (this.getLastServerInfoMessage()?.features?.songBotImport !== true)
      throw new Error("SONG_BOT_IMPORT_UNAVAILABLE");
    const { BotImportRequestSchema, BotImportResultSchema } =
      await import("@getpaseo/protocol/song-bot-import");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.bot-import.response">({
      message: {
        type: "song.bot-import.request",
        request: BotImportRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return BotImportResultSchema.parse(response.result);
  }

  async songPages(request: SongPagesRequest): Promise<SongPagesResult> {
    if (this.getLastServerInfoMessage()?.features?.songPages !== true)
      throw new Error("SONG_PAGES_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.pages.response">({
      message: { type: "song.pages.request", request: SongPagesRequestSchema.parse(request) },
      timeout: 30000,
    });
    return SongPagesResultSchema.parse(response.result);
  }

  async songSpecialists(request: SongSpecialistsRequest): Promise<SongSpecialistsResult> {
    if (this.getLastServerInfoMessage()?.features?.songSpecialists !== true)
      throw new Error("SONG_SPECIALISTS_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.specialists.response">(
      {
        message: {
          type: "song.specialists.request",
          request: SongSpecialistsRequestSchema.parse(request),
        },
        timeout: 30000,
      },
    );
    if (response.error) throw new Error(response.error);
    return SongSpecialistsResultSchema.parse(response.result);
  }

  async songAccountSpecialists(userId: string, request: SongSpecialistsRequest) {
    if (this.getLastServerInfoMessage()?.features?.songAccountSpecialists !== true)
      throw new Error("SONG_SPECIALISTS_UNAVAILABLE");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"song.account-specialists.response">({
        message: {
          type: "song.account-specialists.request",
          ...SongAccountSpecialistsRequestSchema.parse({ userId, request }),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    const result = SongAccountSpecialistsResultSchema.parse(response.result);
    if (result.userId !== userId) throw new Error("SONG_SPECIALISTS_DENIED");
    return result;
  }

  async songKnowledge(request: SongKnowledgeAnyRequest): Promise<SongKnowledgeResult> {
    if (this.getLastServerInfoMessage()?.features?.songKnowledge !== true)
      throw new Error("SONG_KNOWLEDGE_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.knowledge.response">({
      message: {
        type: "song.knowledge.request",
        request: SongKnowledgeAnyRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return SongKnowledgeResultSchema.parse(response.result);
  }

  async songResponsibilities(
    request: import("@getpaseo/protocol/song-responsibilities").SongResponsibilitiesRequest,
  ): Promise<import("@getpaseo/protocol/song-responsibilities").SongResponsibilitiesResult> {
    if (this.getLastServerInfoMessage()?.features?.songResponsibilities !== true)
      throw new Error("SONG_RESPONSIBILITY_UNSUPPORTED");
    if (
      (request.action === "create" || request.action === "edit") &&
      request.sourceRule &&
      this.getLastServerInfoMessage()?.features?.songSourceRules !== true
    )
      throw new Error("SONG_RESPONSIBILITY_UNSUPPORTED");
    const { SongResponsibilitiesRequestSchema, SongResponsibilitiesResultSchema } =
      await import("@getpaseo/protocol/song-responsibilities");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"song.responsibilities.response">({
        message: {
          type: "song.responsibilities.request",
          request: SongResponsibilitiesRequestSchema.parse(request),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    return SongResponsibilitiesResultSchema.parse(response.result);
  }

  async songRuntime(request: SongRuntimeRequest): Promise<SongRuntimeResult> {
    if (this.getLastServerInfoMessage()?.features?.songRuntime !== true)
      throw new Error("SONG_RUNTIME_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.runtime.response">({
      message: { type: "song.runtime.request", request: SongRuntimeRequestSchema.parse(request) },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return SongRuntimeResultSchema.parse(response.result);
  }

  async songResearch(request: SongResearchRequest): Promise<SongResearchResult> {
    if (this.getLastServerInfoMessage()?.features?.songResearch !== true)
      throw new Error("SONG_RESEARCH_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.research.response">({
      message: { type: "song.research.request", request: SongResearchRequestSchema.parse(request) },
      timeout: request.action === "run" ? 210000 : 30000,
    });
    if (response.error) throw new Error(response.error);
    return SongResearchResultSchema.parse(response.result);
  }

  async songLearning(request: SongLearningRequest): Promise<SongLearningResult> {
    if (this.getLastServerInfoMessage()?.features?.songLearning !== true)
      throw new Error("SONG_LEARNING_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.learning.response">({
      message: { type: "song.learning.request", request: SongLearningRequestSchema.parse(request) },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return SongLearningResultSchema.parse(response.result);
  }

  async songSlackTools(request: SongSlackToolsRequest): Promise<SongSlackToolsResult> {
    if (this.getLastServerInfoMessage()?.features?.songSlackTools !== true)
      throw new Error("SONG_SLACK_TOOLS_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.slack-tools.response">(
      {
        message: {
          type: "song.slack-tools.request",
          request: SongSlackToolsRequestSchema.parse(request),
        },
        timeout: 30000,
      },
    );
    if (response.error) throw new Error(response.error);
    return SongSlackToolsResultSchema.parse(response.result);
  }

  async songComputer(request: SongComputerRequest): Promise<SongComputerStatus> {
    if (this.getLastServerInfoMessage()?.features?.songComputerActions !== true)
      throw new Error("SONG_COMPUTER_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.computer.response">({
      message: { type: "song.computer.request", request: SongComputerRequestSchema.parse(request) },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return SongComputerStatusSchema.parse(response.result);
  }

  /**
   * COMPAT(songComputerPolicy, ADR-0173): the Owner's computer rules, on the existing computer request.
   * An older host answers a policy action with its own "unknown request" failure, which rejects here.
   */
  async songComputerPolicy(request: SongComputerPolicyRequest): Promise<SongComputerPolicyResult> {
    if (this.getLastServerInfoMessage()?.features?.songComputerActions !== true)
      throw new Error("SONG_COMPUTER_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.computer.response">({
      message: {
        type: "song.computer.request",
        request: SongComputerPolicyRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    return SongComputerPolicyResultSchema.parse(response.result);
  }

  /**
   * COMPAT(songComputerAutoReview, ADR-0338): the Owner's auto-review setting on the existing computer request.
   * A previous-release host may answer `autoreview_read` with the old result shape; that parses here and the
   * control stays hidden. A host that does not know an action answers with its own failure, which rejects.
   */
  async songComputerAutoReview(
    request: SongComputerAutoReviewRequest,
  ): Promise<SongComputerAutoReviewResult | SongComputerLegacyAutoReviewResult> {
    if (this.getLastServerInfoMessage()?.features?.songComputerActions !== true)
      throw new Error("SONG_COMPUTER_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.computer.response">({
      message: {
        type: "song.computer.request",
        request: SongComputerAutoReviewRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    if (response.error) throw new Error(response.error);
    const current = SongComputerAutoReviewResultSchema.safeParse(response.result);
    if (current.success) return current.data;
    return SongComputerLegacyAutoReviewResultSchema.parse(response.result);
  }

  async songHostBrowserStatus(
    target: Omit<Extract<SongComputerRequest, { action: "host_browser_status" }>, "action">,
  ): Promise<SongComputerHostBrowserStatus> {
    if (this.getLastServerInfoMessage()?.features?.songHostBrowser !== true)
      throw new Error("SONG_COMPUTER_HOST_BROWSER_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.computer.response">({
      message: {
        type: "song.computer.request",
        request: SongComputerRequestSchema.parse({ ...target, action: "host_browser_status" }),
      },
      timeout: 60000,
    });
    if (response.error) throw new Error(response.error);
    return SongComputerHostBrowserStatusSchema.parse(response.result);
  }

  async songGrantHostBrowser(
    target: Omit<Extract<SongComputerRequest, { action: "grant_host_browser" }>, "action">,
  ): Promise<SongComputerStatus> {
    if (this.getLastServerInfoMessage()?.features?.songHostBrowser !== true)
      throw new Error("SONG_COMPUTER_HOST_BROWSER_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.computer.response">({
      message: {
        type: "song.computer.request",
        request: SongComputerRequestSchema.parse({ ...target, action: "grant_host_browser" }),
      },
      timeout: 60000,
    });
    if (response.error) throw new Error(response.error);
    return SongComputerStatusSchema.parse(response.result);
  }

  async songLiveBrowser(request: SongLiveBrowserRequest): Promise<SongLiveBrowserResult> {
    if (this.getLastServerInfoMessage()?.features?.songLiveBrowser !== true)
      throw new Error("SONG_LIVE_UNAVAILABLE");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"song.live-browser.response">({
        message: {
          type: "song.live-browser.request",
          // COMPAT(botLiveBrowserGeneration): a host without it rejects `expectedGeneration`.
          request: SongLiveBrowserRequestSchema.parse(
            this.getLastServerInfoMessage()?.features?.botLiveBrowserGeneration === true
              ? request
              : downgradeLiveBrowserRequest(request),
          ),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    return SongLiveBrowserResultSchema.parse(response.result);
  }

  // COMPAT(botCloudDesktop): sent only to hosts advertising features.botCloudDesktop.
  async songBotDesktop(request: SongBotDesktopRequest): Promise<SongBotDesktopResult> {
    if (this.getLastServerInfoMessage()?.features?.botCloudDesktop !== true)
      throw new Error("SONG_BOT_DESKTOP_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.bot-desktop.response">(
      {
        message: {
          type: "song.bot-desktop.request",
          request: SongBotDesktopRequestSchema.parse(request),
        },
        timeout: botDesktopTimeoutMs(request.action),
      },
    );
    if (response.error) throw new Error(response.error);
    return SongBotDesktopResultSchema.parse(response.result);
  }

  async songOwnerApprovals(request: SongOwnerApprovalsRequest): Promise<SongOwnerApprovalsResult> {
    if (this.getLastServerInfoMessage()?.features?.songOwnerApprovals !== true)
      throw new Error("SONG_OWNER_APPROVAL_UNAVAILABLE");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"song.owner-approvals.response">({
        message: {
          type: "song.owner-approvals.request",
          request: SongOwnerApprovalsRequestSchema.parse(request),
        },
        timeout: 30000,
      });
    if (response.error) throw new Error(response.error);
    return SongOwnerApprovalsResultSchema.parse(response.result);
  }

  async songWorkflows(request: SongWorkflowsRequest): Promise<SongWorkflowsResult> {
    if (this.getLastServerInfoMessage()?.features?.songWorkflows !== true)
      throw new Error("SONG_WORKFLOW_UNAVAILABLE");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.workflows.response">({
      message: {
        type: "song.workflows.request",
        request: SongWorkflowsRequestSchema.parse(request),
      },
      timeout: 30000,
    });
    return SongWorkflowsResultSchema.parse(response.result);
  }

  async songConnections(request: SongConnectionsRequest): Promise<SongConnectionsResult> {
    if (this.getLastServerInfoMessage()?.features?.songConnections !== true)
      throw new Error("SONG_CONNECTIONS_UNAVAILABLE");
    if (
      (["capture_monitor_source", "set_resource", "prepare_resource"].includes(request.action) ||
        (request.action === "prepare_action" && request.effectSequence !== undefined)) &&
      this.getLastServerInfoMessage()?.features?.songConnectionsV2 !== true
    )
      throw new Error("SONG_CONNECTIONS_UNSUPPORTED");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.connections.response">(
      {
        message: {
          type: "song.connections.request",
          request: SongConnectionsRequestSchema.parse(request),
        },
        timeout: 65000,
      },
    );
    if (response.error) throw new Error(response.error);
    return SongConnectionsResultSchema.parse(response.result);
  }

  /** COMPAT(songBotAccess, ADR-0360): computer-wide Bot settings on the connections request. */
  async songBotAccess(request: SongBotAccessRequest): Promise<SongBotAccessResult> {
    if (this.getLastServerInfoMessage()?.features?.songBotAccess !== true)
      throw new Error("SONG_CONNECTIONS_UNSUPPORTED");
    const response = await this.sendNamespacedCorrelatedSessionRequest<"song.connections.response">(
      {
        message: {
          type: "song.connections.request",
          request: SongBotAccessRequestSchema.parse(request),
        },
        timeout: 30000,
      },
    );
    if (response.error) throw new Error(response.error);
    return SongBotAccessResultSchema.parse(response.result);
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

  async getDependencyAlerts(input: {
    workspaceId: string;
    cwd: string;
  }): Promise<import("@getpaseo/protocol/dependency-alerts").DependencyAlertsSnapshot> {
    if (this.getLastServerInfoMessage()?.features?.dependencyAlerts !== true)
      throw new Error("DEPENDENCY_ALERTS_UNAVAILABLE");
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.dependency_alerts.response">({
        message: { type: "workspace.dependency_alerts.request", ...input },
        timeout: 30000,
      });
    if (response.workspaceId !== input.workspaceId || response.cwd !== input.cwd)
      throw new Error("DEPENDENCY_ALERTS_SCOPE_CHANGED");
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
  async listConnectorTools(connectorId: string) {
    // COMPAT(connectorTools): remove after 2027-11-26.
    if (this.getLastServerInfoMessage()?.features?.connectorTools !== true)
      throw new Error("CONNECTOR_UNAVAILABLE");
    return this.sendNamespacedCorrelatedSessionRequest<"connectors.tools.list.response">({
      message: { type: "connectors.tools.list.request", connectorId },
      timeout: 20000,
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

  async setupProvider(provider: AgentProvider, action: "check" | "login" | "cancel") {
    return this.sendCorrelatedSessionRequest({
      message: { type: "provider_setup_request", provider, action },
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

  /**
   * Chat sharing. The host keeps only a digest of each code, so the code is returned once,
   * by `createChatShare`. Reading is the `read_shared_chat` agent tool, not a client call.
   */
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

  async createChatShare(
    agentId: string,
    options: { ttlMinutes?: number; hosted?: boolean; requestId?: string } = {},
  ): Promise<ChatShareCreateResponseMessage["payload"]> {
    this.assertChatShare();
    const requestId = this.createRequestId(options.requestId);
    const message = SessionInboundMessageSchema.parse({
      type: "chat.share.create.request",
      agentId,
      requestId,
      ...(options.ttlMinutes === undefined ? {} : { ttlMinutes: options.ttlMinutes }),
      ...(options.hosted === true ? { hosted: true } : {}),
    });
    const payload = await this.sendRequest({
      requestId,
      message,
      timeout: 15000,
      options: { skipQueue: true },
      select: (msg) =>
        msg.type === "chat.share.create.response" && msg.payload.requestId === requestId
          ? msg.payload
          : null,
    });
    if (payload.error) throw new Error(payload.error);
    return payload;
  }

  async listChatShares(agentId: string): Promise<ChatShareListResponseMessage["payload"]> {
    this.assertChatShare();
    const requestId = this.createRequestId();
    const message = SessionInboundMessageSchema.parse({
      type: "chat.share.list_shares.request",
      agentId,
      requestId,
    });
    const payload = await this.sendRequest({
      requestId,
      message,
      timeout: 15000,
      options: { skipQueue: true },
      select: (msg) =>
        msg.type === "chat.share.list_shares.response" && msg.payload.requestId === requestId
          ? msg.payload
          : null,
    });
    if (payload.error) throw new Error(payload.error);
    return payload;
  }

  async revokeChatShare(
    agentId: string,
    shareId: string,
  ): Promise<ChatShareRevokeResponseMessage["payload"]> {
    this.assertChatShare();
    const requestId = this.createRequestId();
    const message = SessionInboundMessageSchema.parse({
      type: "chat.share.revoke.request",
      agentId,
      shareId,
      requestId,
    });
    const payload = await this.sendRequest({
      requestId,
      message,
      timeout: 15000,
      options: { skipQueue: true },
      select: (msg) =>
        msg.type === "chat.share.revoke.response" && msg.payload.requestId === requestId
          ? msg.payload
          : null,
    });
    if (payload.error) throw new Error(payload.error);
    return payload;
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

  /** `acceptedRisk` says the Owner accepted the warning; no link is made without it. */
  async createWorkspaceShare(agentId: string, acceptedRisk: boolean) {
    this.assertWorkspaceShare();
    const payload =
      await this.sendNamespacedCorrelatedSessionRequest<"workspace.share.create.response">({
        message: { type: "workspace.share.create.request", agentId, acceptedRisk },
        timeout: 30000,
      });
    if (payload.error) throw new Error(payload.error);
    return payload;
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

  protected assertChatShare(): void {
    if (this.lastServerInfoMessage?.features?.chatShare !== true)
      throw new Error("CHAT_SHARE_UNAVAILABLE");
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
