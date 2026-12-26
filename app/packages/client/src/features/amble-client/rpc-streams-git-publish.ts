import { assertHostAnswered } from "./host-answered.js";
import { isValidNativeClipboardPng } from "@getpaseo/protocol/native-clipboard-image";
import type { AgentDesktopAction } from "@getpaseo/protocol/whole-desktop";
import {
  isValidNativeClipboardText,
  type DesktopGatewayConfig,
  type DesktopInstructions,
  type StreamDesktopGrant,
  type StreamVirtualDisplaySelection,
} from "@getpaseo/protocol/whole-desktop";
import {
  type FileCheckpointRequest,
  type FileCheckpointResult,
} from "@getpaseo/protocol/file-checkpoints";
import { type FileDownloadCommand } from "@getpaseo/protocol/file-download";
import { type HostWakeGrantResponse } from "@getpaseo/protocol/messages";
import {
  type LocalPublishOperation,
  type LocalPublishResponse,
} from "@getpaseo/protocol/local-publish";
import { type NativeVideoEngineHostMessage } from "@getpaseo/protocol/native-preview-video";
import {
  type PairedDeviceOperation,
  type PairedDeviceResult,
} from "@getpaseo/protocol/paired-devices";
import {
  type PreviewAccessApproval,
  type PreviewAccessInvitation,
  type PreviewAccessRevocation,
  type PreviewAccessState,
  type SharedContentItem,
} from "@getpaseo/protocol/preview-access";
import { type PreviewRtcEngineHostMessage } from "@getpaseo/protocol/preview-rtc";
import { type RenderedPreviewEngineHostMessage } from "@getpaseo/protocol/rendered-preview";
import {
  type StreamEncoder,
  type StreamGrant,
  type StreamInputEvent,
  type StreamSignal,
  type StreamWindowSizeRequest,
  type StreamWindowSizeResult,
} from "@getpaseo/protocol/remote-desktop";
import { type StreamEngineHostMessage } from "@getpaseo/protocol/stream-engine";
import { type ViewerAppOperation, type ViewerAppResponse } from "@getpaseo/protocol/viewer-app";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import {
  GitToolsRemoteProtectionSchema,
  GitToolsRemoteProtectionResultSchema,
  GitToolsRemoteBranchCleanupSchema,
  GitToolsRemoteBranchCleanupResultSchema,
  GitToolsRemoteBranchDeletionSchema,
  GitToolsRemoteBranchDeletionResultSchema,
  GitToolsRemoteTagProtectionResultSchema,
  GitToolsRemoteTagDeletionResultSchema,
} from "@getpaseo/protocol/git-tools";
import {
  GitToolsDiffSchema,
  GitToolsHistoryPageSchema,
  GitToolsBlameSchema,
  GitToolsComparisonPageSchema,
  GitToolsCompareDiffSchema,
  GitToolsCommitFilesSchema,
  GitToolsCommitFileDiffSchema,
  GitToolsQuerySchema,
  GitToolsExecuteRequestSchema,
  GitToolsStashDetailsSchema,
  GitToolsStashFileDiffSchema,
  GitToolsStashRecoveryCandidatesSchema,
  GitToolsStashRecoverySchema,
  GitToolsRefsDetailsSchema,
  GitToolsReflogDetailsSchema,
  GitToolsWorktreesDetailsSchema,
  GitToolsSubmodulesDetailsSchema,
  GitToolsLfsDetailsSchema,
  GitToolsRepositorySettingsSchema,
  GitToolsProjectGitPolicySchema,
  GitToolsMaintenanceSchema,
  GitToolsRemotePublicationSchema,
  GitToolsRemotePublicationResultSchema,
  GitReplayPreviewSchema,
  GitReplayStateSchema,
  GitConflictVersionsSchema,
} from "@getpaseo/protocol/git-tools";
import { IntegrationConnectionProviderSchema } from "@getpaseo/protocol/messages";
import type { FileTransferCommitResponse } from "@getpaseo/protocol/messages";
import type { IntegrationConnectionProvider } from "@getpaseo/protocol/messages";
import type {
  CorrelatedResponsePayload,
  FileDownloadTokenPayload,
  ReadProjectConfigPayload,
  ReadProjectPreviewPlanInput,
} from "../../daemon-client.js";
// The RPC layers extend the lean core and are loaded only through the full client
// entry (`daemon-client.ts`), so the lean client's static graph stays schema-free.
import { DaemonClientCore, DaemonConnectionError } from "../../daemon-client-core.js";

import type { DesktopBitrateJob, DesktopBitrateUpdate } from "./host.js";

export abstract class AmbleClientStreamsGitRpc extends DaemonClientCore {
  async approvePreviewAccess(input: PreviewAccessApproval): Promise<PreviewAccessInvitation> {
    this.requirePreviewAccessManagement();
    return this.sendCorrelatedSessionRequest({
      message: { ...input, type: "preview.access.approve.request" },
      responseType: "preview.access.approve.response",
      selectPayload: ({ code, offer }) => ({ code, offer }),
    });
  }

  async configureDesktop(
    config: DesktopGatewayConfig,
    password?: string,
  ): Promise<CorrelatedResponsePayload<"stream.desktop.configure.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"stream.desktop.configure.response">({
      message: {
        type: "stream.desktop.configure.request",
        config,
        ...(password !== undefined ? { password } : {}),
      },
    });
  }

  connectDesktopSession(sessionId: string, transport: string): void {
    this.sendSessionMessageStrict({ type: "stream.desktop.connect.request", sessionId, transport });
  }

  /** Gate on `getDesktopStatus().availability.virtualDisplay?.state === "ready"`. */
  async createVirtualDesktop(
    mode: StreamVirtualDisplaySelection,
  ): Promise<CorrelatedResponsePayload<"stream.desktop.virtual.create.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"stream.desktop.virtual.create.response">({
      message: { type: "stream.desktop.virtual.create.request", mode },
    });
  }

  async fileCheckpoint(
    input: Omit<FileCheckpointRequest, "type" | "requestId">,
  ): Promise<FileCheckpointResult> {
    const payload = await this.sendCorrelatedSessionRequest({
      message: { type: "fs.file.checkpoint.request", ...input },
      responseType: "fs.file.checkpoint.response",
    });
    return payload.result;
  }

  async fileDownload(command: FileDownloadCommand) {
    assertHostAnswered(this.lastServerInfoMessage);
    if (!this.supportsFileDownloads()) throw new Error("DOWNLOAD_HOST_UPDATE_REQUIRED");
    if (
      (command.action === "open" && command.media) ||
      (command.action === "read" && command.length !== undefined)
    ) {
      if (!this.supportsFileMedia()) throw new Error("DOWNLOAD_HOST_UPDATE_REQUIRED");
    }
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "file.download.request", command },
      responseType: "file.download.response",
    });
    return response.result;
  }

  getConnectionRoute() {
    return this.transport?.getConnectionRoute?.();
  }

  /**
   * Whole-desktop availability. Gate on
   * `server_info.features.streamWholeDesktop` before calling: a host that
   * predates the flag has no `stream.desktop.status` handler. The payload is
   * truthful about operator-managed guacd and the host's remote-display server.
   */
  async getDesktopConfig(): Promise<CorrelatedResponsePayload<"stream.desktop.config.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"stream.desktop.config.response">({
      message: { type: "stream.desktop.config.request" },
    });
  }

  async getDesktopStatus(): Promise<CorrelatedResponsePayload<"stream.desktop.status.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"stream.desktop.status.response">({
      message: { type: "stream.desktop.status.request" },
    });
  }

  /** ADR-0158: list, approve, deny or stop agent viewing sessions on this host. Owner connections only. */
  async agentDesktopSessions(
    action: "list" | "approve" | "deny" | "stop",
    sessionId?: string,
  ): Promise<CorrelatedResponsePayload<"stream.desktop.agent.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"stream.desktop.agent.response">({
      message: {
        type: "stream.desktop.agent.request",
        action,
        ...(sessionId ? { sessionId } : {}),
      },
    });
  }

  /** ADR-0158 cross-host: an agent on another computer acts on this host through its Owner route. */
  async agentDesktopAgentCall(params: {
    action:
      | "agent-screens"
      | "agent-request"
      | "agent-status"
      | "agent-snapshot"
      | "agent-end"
      | "agent-input";
    agentId: string;
    peerServerId: string;
    sessionId?: string;
    screenId?: string;
    maxWidth?: number;
    maxHeight?: number;
    input?: AgentDesktopAction;
  }): Promise<CorrelatedResponsePayload<"stream.desktop.agent.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"stream.desktop.agent.response">({
      message: { type: "stream.desktop.agent.request", ...params },
    });
  }

  protected requirePreviewAccessManagement(): void {
    if (this.lastServerInfoMessage?.features?.previewAccessManagement !== true) {
      throw Object.assign(new Error("PREVIEW_ACCESS_UNAVAILABLE"), {
        code: "PREVIEW_ACCESS_UNAVAILABLE",
      });
    }
  }

  /** COMPAT(previewAccessManagement): old peers keep their local IPC sharing path. */
  async getPreviewAccessState(): Promise<PreviewAccessState> {
    this.requirePreviewAccessManagement();
    return this.sendCorrelatedSessionRequest({
      message: { type: "preview.access.state.request" },
      responseType: "preview.access.state.response",
      selectPayload: (payload) => payload.state,
    });
  }

  /** Items add-ons offer for watch-only sharing in one workspace. Creates nothing. */
  async getPreviewSharedContent(workspaceId: string): Promise<SharedContentItem[]> {
    this.requirePreviewAccessManagement();
    // COMPAT(sharedContent): added in v0.2.6; remove after 2027-06-13.
    if (this.lastServerInfoMessage?.features?.sharedContent !== true) return [];
    return this.sendCorrelatedSessionRequest({
      message: { type: "preview.access.content.request", workspaceId },
      responseType: "preview.access.content.response",
      selectPayload: (payload) => payload.items,
    });
  }

  async inspectDesktopRelease(input: { cwd: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.desktop.inspect.response">({
      message: { type: "publish.desktop.inspect.request", cwd: input.cwd },
      timeout: 30000,
    });
  }

  async inspectScreenshotScaffolds(input: { cwd: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.scaffold.inspect.response">({
      message: { type: "publish.scaffold.inspect.request", cwd: input.cwd },
      timeout: 30000,
    });
  }

  async inspectStoreRelease(input: {
    cwd: string;
    allowProjectCode?: true;
    platform: "ios" | "android";
    sourceChoice: Extract<
      SessionInboundMessage,
      { type: "publish.store.inspect.request" }
    >["sourceChoice"];
    branch?: string;
    androidRelease?: import("@getpaseo/protocol/store-submission").AndroidRelease;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.store.inspect.response">({
      message: {
        type: "publish.store.inspect.request",
        ...(input.allowProjectCode === true ? { allowProjectCode: true as const } : {}),
        cwd: input.cwd,
        platform: input.platform,
        sourceChoice: input.sourceChoice,
        ...(input.branch ? { branch: input.branch } : {}),
        ...(input.androidRelease ? { androidRelease: input.androidRelease } : {}),
      },
      timeout: 30000,
    });
  }

  /** ADR-0051: allow Publish to evaluate the exact app.config.js/ts the Owner was shown. */
  async grantStoreProjectCodeConsent(input: { cwd: string; configHash: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.store.project_code.consent.response">(
      {
        message: {
          type: "publish.store.project_code.consent.request",
          cwd: input.cwd,
          configHash: input.configHash,
          confirm: true,
        },
        timeout: 30000,
      },
    );
  }

  async inspectWebRelease(input: { cwd: string; includeCliConnection?: true }) {
    // COMPAT(storePublishWebExtraProviders): added 2026-11-25, remove the gate after 2027-05-25.
    const extended = this.lastServerInfoMessage?.features?.storePublishWebExtraProviders === true;
    return this.sendNamespacedCorrelatedSessionRequest<"publish.web.inspect.response">({
      message: {
        type: "publish.web.inspect.request",
        ...input,
        ...(extended ? { providerCatalog: 2 } : {}),
      },
      timeout: 60000,
    });
  }

  async installStoreTool(input: { cwd: string; recipeId: "fastlane-gem" | "fastlane-brew" }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.store.install.response">({
      message: {
        type: "publish.store.install.request",
        cwd: input.cwd,
        recipeId: input.recipeId,
        confirm: true,
      },
      timeout: 10 * 60 * 1000,
    });
  }

  async installWebTool(input: {
    cwd: string;
    provider: import("@getpaseo/protocol/store-submission").WebProvider;
    recipeId: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.web.install.response">({
      message: {
        type: "publish.web.install.request",
        cwd: input.cwd,
        provider: input.provider,
        recipeId: input.recipeId,
        confirm: true,
      },
      timeout: 30 * 60 * 1000,
    });
  }

  async keepWorkspaceScriptRunning(
    workspaceId: string,
    scriptName: string,
    requestId?: string,
  ): Promise<
    Extract<SessionOutboundMessage, { type: "workspace.script.keep-running.response" }>["payload"]
  > {
    return this.sendCorrelatedSessionRequest({
      requestId,
      message: { type: "workspace.script.keep-running.request", workspaceId, scriptName },
      responseType: "workspace.script.keep-running.response",
    });
  }

  /**
   * Remote-desktop viewer RPCs. Gate on `server_info.features.streamRemoteApp`
   * before calling: an old daemon answers STREAM_UNAVAILABLE for sessions and
   * has no apps to list.
   */
  async launchStreamApp(
    sourceId: string,
    document?: { projectId: string; workspaceId?: string; relativePath?: string },
  ): Promise<CorrelatedResponsePayload<"stream.apps.launch.response">> {
    if (document && this.getLastServerInfoMessage()?.features?.streamAppDocumentLaunch !== true)
      throw new Error("STREAM_UNAVAILABLE");
    return this.sendNamespacedCorrelatedSessionRequest<"stream.apps.launch.response">({
      message: { type: "stream.apps.launch.request", sourceId, ...(document ? { document } : {}) },
    });
  }

  async listPublishScripts(input: { cwd: string }) {
    // COMPAT(storePublishOwnerScripts): added 2026-11-25, remove the gate after 2027-05-25.
    const owner = this.lastServerInfoMessage?.features?.storePublishOwnerScripts === true;
    return this.sendNamespacedCorrelatedSessionRequest<"publish.script.list.response">({
      message: {
        type: "publish.script.list.request",
        cwd: input.cwd,
        ...(owner ? { includeOwnerScripts: true as const } : {}),
      },
      timeout: 30000,
    });
  }

  async listStoreActions(input?: {
    cwd?: string;
    catalogVersion?: 1 | 2;
    allowProjectCode?: true;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.store.actions.list.response">({
      message: {
        type: "publish.store.actions.list.request",
        ...(input?.allowProjectCode === true ? { allowProjectCode: true as const } : {}),
        ...(input?.cwd ? { cwd: input.cwd } : {}),
        ...(input?.catalogVersion ? { catalogVersion: input.catalogVersion } : {}),
      },
      timeout: 30000,
    });
  }

  async connectDeploymentTarget(input: {
    address: string;
    credential: string;
    kind?: import("@getpaseo/protocol/deployment-target").DeploymentTargetKind;
    targetId?: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.target.connect.response">({
      message: {
        type: "deployment.target.connect.request",
        address: input.address,
        credential: input.credential,
        ...(input.kind ? { kind: input.kind } : {}),
        ...(input.targetId ? { targetId: input.targetId } : {}),
      },
      timeout: 30000,
    });
  }

  async signUpDeploymentTarget(input: {
    address: string;
    email: string;
    password: string;
    name: string;
    kind?: import("@getpaseo/protocol/deployment-target").DeploymentTargetKind;
    targetId?: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.target.bootstrap.response">({
      message: {
        type: "deployment.target.signup.request",
        address: input.address,
        email: input.email,
        password: input.password,
        name: input.name,
        ...(input.kind ? { kind: input.kind } : {}),
        ...(input.targetId ? { targetId: input.targetId } : {}),
      },
      timeout: 60 * 1000,
    });
  }

  async signInDeploymentTarget(input: {
    address: string;
    email: string;
    password: string;
    kind?: import("@getpaseo/protocol/deployment-target").DeploymentTargetKind;
    targetId?: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.target.bootstrap.response">({
      message: {
        type: "deployment.target.signin.request",
        address: input.address,
        email: input.email,
        password: input.password,
        ...(input.kind ? { kind: input.kind } : {}),
        ...(input.targetId ? { targetId: input.targetId } : {}),
      },
      timeout: 60 * 1000,
    });
  }

  async deployProject(input: { targetId: string; projectId: string; ref?: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.project.deploy.response">({
      message: {
        type: "deployment.project.deploy.request",
        targetId: input.targetId,
        projectId: input.projectId,
        ...(input.ref ? { ref: input.ref } : {}),
      },
      timeout: 30 * 60 * 1000,
    });
  }

  async inspectDeploymentTarget(input: { targetId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.target.inspect.response">({
      message: { type: "deployment.target.inspect.request", targetId: input.targetId },
      timeout: 30000,
    });
  }

  async listSavedDeploymentTargets() {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.targets.list.response">({
      message: { type: "deployment.targets.list.request" },
      timeout: 30000,
    });
  }

  async listDeploymentProjects(input: { targetId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.projects.list.response">({
      message: { type: "deployment.projects.list.request", targetId: input.targetId },
      timeout: 30000,
    });
  }

  async readDeploymentOverview(input: { targetId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.overview.read.response">({
      message: { type: "deployment.overview.read.request", targetId: input.targetId },
      timeout: 30000,
    });
  }

  async listDeploymentHistory(input: {
    targetId: string;
    serviceKind: "application" | "compose";
    serviceId: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.history.list.response">({
      message: { type: "deployment.history.list.request", ...input },
      timeout: 30000,
    });
  }

  async readDeploymentLogs(input: { targetId: string; deploymentId: string; tail: number }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.logs.read.response">({
      message: { type: "deployment.logs.read.request", ...input },
      timeout: 30000,
    });
  }

  async createDeploymentProject(input: { targetId: string; name: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.project.create.response">({
      message: { type: "deployment.project.create.request", ...input, consent: true },
      timeout: 30000,
    });
  }

  async createDeploymentApplication(input: {
    targetId: string;
    environmentId: string;
    name: string;
    sourceType: "github" | "gitlab" | "bitbucket" | "gitea" | "git" | "docker" | "drop";
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.create.response">({
      message: { type: "deployment.application.create.request", ...input, consent: true },
      timeout: 30000,
    });
  }

  async saveDeploymentApplicationSource(input: {
    targetId: string;
    applicationId: string;
    source: { kind: "git"; url: string; branch: string } | { kind: "docker"; image: string };
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.source.save.response">(
      {
        message: { type: "deployment.application.source.save.request", ...input, consent: true },
        timeout: 30000,
      },
    );
  }

  async inspectDeploymentApplication(input: { targetId: string; applicationId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.inspect.response">({
      message: { type: "deployment.application.inspect.request", ...input },
      timeout: 30000,
    });
  }

  async saveDeploymentApplicationBuild(input: {
    targetId: string;
    applicationId: string;
    build:
      | { kind: "nixpacks" }
      | { kind: "heroku_buildpacks"; version: string }
      | { kind: "paketo_buildpacks" }
      | { kind: "railpack"; version: string }
      | { kind: "dockerfile"; file: string; context: string }
      | { kind: "static"; directory: string; spa: boolean };
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.build.save.response">(
      {
        message: { type: "deployment.application.build.save.request", ...input, consent: true },
        timeout: 30000,
      },
    );
  }

  async listDeploymentApplicationDomains(input: { targetId: string; applicationId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.domains.list.response">(
      {
        message: { type: "deployment.application.domains.list.request", ...input },
        timeout: 30000,
      },
    );
  }

  async createDeploymentApplicationDomain(input: {
    targetId: string;
    applicationId: string;
    host: string;
    path: string;
    port: number;
    https: boolean;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.domain.create.response">(
      {
        message: { type: "deployment.application.domain.create.request", ...input, consent: true },
        timeout: 30000,
      },
    );
  }

  async changeDeploymentApplicationDomain(
    input: { targetId: string; applicationId: string; domainId: string } & (
      | {
          action: "update";
          host: string;
          path: string;
          port: number;
          tls: "keep" | "http" | "letsencrypt";
        }
      | { action: "delete" }
    ),
  ) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.domain.change.response">(
      {
        message: { type: "deployment.application.domain.change.request", ...input, consent: true },
        timeout: 30000,
      },
    );
  }

  async listDeploymentApplicationVariables(input: { targetId: string; applicationId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.variables.list.response">(
      {
        message: { type: "deployment.application.variables.list.request", ...input },
        timeout: 30000,
      },
    );
  }

  async setDeploymentApplicationVariable(input: {
    targetId: string;
    applicationId: string;
    scope: "runtime" | "build-arg" | "build-secret";
    name: string;
    value: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.variable.set.response">(
      {
        message: { type: "deployment.application.variable.set.request", ...input, consent: true },
        timeout: 30000,
      },
    );
  }

  async verifyDeploymentApplicationVariable(input: {
    targetId: string;
    applicationId: string;
    scope: "runtime" | "build-arg" | "build-secret";
    name: string;
    value: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.variable.verify.response">(
      {
        message: { type: "deployment.application.variable.verify.request", ...input },
        timeout: 30000,
      },
    );
  }

  async removeDeploymentTarget(input: { targetId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.target.remove.response">({
      message: { type: "deployment.target.remove.request", targetId: input.targetId },
      timeout: 30000,
    });
  }

  async controlDeploymentApplication(
    input: { targetId: string; applicationId: string } & (
      | { action: "start" | "stop" | "redeploy" }
      | { action: "cancel"; deploymentId: string }
    ),
  ) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.action.response">({
      message: { type: "deployment.application.action.request", ...input, consent: true },
      timeout: 30000,
    });
  }

  async deleteDeploymentApplication(input: {
    targetId: string;
    applicationId: string;
    confirmName: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.delete.response">({
      message: { type: "deployment.application.delete.request", ...input, consent: true },
      timeout: 30000,
    });
  }

  async readDeploymentApplicationRuntimeLogs(input: {
    targetId: string;
    applicationId: string;
    tail: number;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.runtime-logs.response">(
      {
        message: { type: "deployment.application.runtime-logs.request", ...input },
        timeout: 30000,
      },
    );
  }

  async listDeploymentApplicationRollbacks(input: { targetId: string; applicationId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.rollback.list.response">({
      message: { type: "deployment.rollback.list.request", ...input },
      timeout: 30000,
    });
  }

  async applyDeploymentApplicationRollback(input: {
    targetId: string;
    applicationId: string;
    rollbackId: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.rollback.apply.response">({
      message: { type: "deployment.rollback.apply.request", ...input, consent: true },
      timeout: 30000,
    });
  }

  async readDeploymentApplicationMonitoring(input: { targetId: string; applicationId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.monitoring.read.response">(
      {
        message: { type: "deployment.application.monitoring.read.request", ...input },
        timeout: 30000,
      },
    );
  }

  async inspectDeploymentApplicationAdvanced(input: { targetId: string; applicationId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.advanced.read.response">(
      {
        message: { type: "deployment.application.advanced.read.request", ...input },
        timeout: 30000,
      },
    );
  }

  async saveDeploymentApplicationAdvanced(
    input: { targetId: string; applicationId: string } & (
      | { field: "description" | "command" | "memoryLimit" | "cpuLimit"; value: string | null }
      | { field: "replicas"; value: number }
      | { field: "autoDeploy" | "rollbackActive"; value: boolean }
    ),
  ) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.advanced.save.response">(
      {
        message: { type: "deployment.application.advanced.save.request", ...input, consent: true },
        timeout: 30000,
      },
    );
  }

  async listDeploymentConnectedProviders(input: { targetId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.connected.providers.list.response">(
      {
        message: { type: "deployment.connected.providers.list.request", ...input },
        timeout: 30000,
      },
    );
  }

  async listDeploymentConnectedRepositories(input: {
    targetId: string;
    kind: "github" | "gitlab" | "gitea" | "bitbucket";
    providerId: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.connected.repositories.list.response">(
      {
        message: { type: "deployment.connected.repositories.list.request", ...input },
        timeout: 30000,
      },
    );
  }

  async listDeploymentConnectedBranches(input: {
    targetId: string;
    kind: "github" | "gitlab" | "gitea" | "bitbucket";
    providerId: string;
    repositoryKey: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.connected.branches.list.response">(
      { message: { type: "deployment.connected.branches.list.request", ...input }, timeout: 30000 },
    );
  }

  async readDeploymentApplicationQueue(input: { targetId: string; applicationId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.queue.read.response">(
      { message: { type: "deployment.application.queue.read.request", ...input }, timeout: 30000 },
    );
  }

  async listDeploymentApplicationMounts(input: { targetId: string; applicationId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.application.mounts.list.response">(
      { message: { type: "deployment.application.mounts.list.request", ...input }, timeout: 30000 },
    );
  }

  async saveDeploymentConnectedSource(input: {
    targetId: string;
    applicationId: string;
    kind: "github" | "gitlab" | "gitea" | "bitbucket";
    providerId: string;
    repositoryKey: string;
    branch: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"deployment.connected.source.save.response">(
      {
        message: { type: "deployment.connected.source.save.request", ...input, consent: true },
        timeout: 30000,
      },
    );
  }

  async listStreamApps(): Promise<CorrelatedResponsePayload<"stream.apps.list.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"stream.apps.list.response">({
      message: { type: "stream.apps.list.request" },
    });
  }

  /** COMPAT(localPublish): new hosts opt in; existing publishing stays available. */
  async localPublish(
    input: LocalPublishOperation,
    requestId?: string,
  ): Promise<LocalPublishResponse["payload"]> {
    if (this.lastServerInfoMessage?.features?.localPublish !== true) {
      throw Object.assign(new Error("Update the host to publish a build locally."), {
        code: "LOCAL_PUBLISH_UNAVAILABLE",
      });
    }
    return this.sendCorrelatedSessionRequest({
      requestId,
      message: { ...input, type: "publish.local.request" },
      responseType: "publish.local.response",
      selectPayload: (payload) =>
        payload.workspaceId === input.workspaceId &&
        payload.operation === input.operation &&
        payload.snapshot.workspaceId === input.workspaceId
          ? payload
          : null,
    });
  }

  /** Owner-only additive management. Never dispatch to an older peer or replay a write. */
  async managePairedDevices(operation: PairedDeviceOperation): Promise<PairedDeviceResult> {
    if (this.lastServerInfoMessage?.features?.pairedDeviceManagement !== true)
      throw new Error("OWNER_CONNECTION_UNAVAILABLE");
    return this.sendCorrelatedSessionRequest({
      message: { type: "paired.devices.request", operation },
      responseType: "paired.devices.response",
      selectPayload: (payload) => payload.result,
    });
  }

  async openDesktopSession(input: {
    grant: StreamDesktopGrant;
    videoPreference?: import("@getpaseo/protocol/remote-desktop").StreamVideoPreference;
    screenId?: string;
    mode?: "native" | "legacy";
    systemAudio?: boolean;
    /** Only for a host whose availability advertises it. */
    directInput?: true;
    maxWidth?: number;
    maxHeight?: number;
    maxBitrateKbps?: number;
    maxFrameRate?: number;
  }): Promise<CorrelatedResponsePayload<"stream.desktop.open.response">> {
    const transport = this.transport;
    const response =
      await this.sendNamespacedCorrelatedSessionRequest<"stream.desktop.open.response">({
        message: { type: "stream.desktop.open.request", ...input },
      });
    if (
      response.result.status === "opened" &&
      response.result.session.liveBitrateUpdate === true &&
      transport &&
      transport === this.transport
    )
      this.desktopBitrateSessions.set(response.result.session.sessionId, transport);
    return response;
  }

  async openStreamSession(input: {
    sourceId: string;
    grant: StreamGrant;
    requestedEncoder?: StreamEncoder;
    maxWidth?: number;
    maxHeight?: number;
    maxBitrateKbps?: number;
    maxFrameRate?: number;
  }): Promise<CorrelatedResponsePayload<"stream.session.open.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"stream.session.open.response">({
      message: {
        type: "stream.session.open.request",
        sourceId: input.sourceId,
        grant: input.grant,
        ...(input.requestedEncoder !== undefined
          ? { requestedEncoder: input.requestedEncoder }
          : {}),
        ...(input.maxWidth !== undefined ? { maxWidth: input.maxWidth } : {}),
        ...(input.maxHeight !== undefined ? { maxHeight: input.maxHeight } : {}),
        ...(input.maxBitrateKbps !== undefined ? { maxBitrateKbps: input.maxBitrateKbps } : {}),
        ...(input.maxFrameRate !== undefined ? { maxFrameRate: input.maxFrameRate } : {}),
      },
    });
  }

  /** Call only after an explicit user action and session.nativeClipboard === true. */
  async readDesktopClipboard(
    sessionId: string,
    options?: { sync?: boolean; images?: boolean },
  ): Promise<CorrelatedResponsePayload<"stream.desktop.clipboard.read.response">> {
    if (!this.transport || this.connectionState.status !== "connected") {
      throw new DaemonConnectionError("STREAM_UNAVAILABLE");
    }
    return this.sendNamespacedCorrelatedSessionRequest<"stream.desktop.clipboard.read.response">({
      message: {
        type: "stream.desktop.clipboard.read.request",
        sessionId,
        authorized: true,
        ...(options?.sync ? { sync: true, ...(options.images ? { images: true } : {}) } : {}),
      },
    });
  }

  async readProjectPreviewPlan(
    input: ReadProjectPreviewPlanInput,
  ): Promise<ReadProjectConfigPayload> {
    // COMPAT(amblePreviewPlanning): added in Amble foundation staging; retain until the host floor supports planning.
    if (this.lastServerInfoMessage?.features?.amblePreviewPlanning !== true) {
      throw new Error("Update the host to plan an app preview.");
    }
    if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) {
      throw new RangeError("Preview port must be an integer between 1 and 65535");
    }
    return this.sendCorrelatedSessionRequest({
      requestId: input.requestId,
      message: {
        type: "read_project_config_request",
        repoRoot: input.repoRoot,
        previewPort: input.port,
      },
      responseType: "read_project_config_response",
    });
  }

  async removeVirtualDesktop(
    screenId: string,
  ): Promise<CorrelatedResponsePayload<"stream.desktop.virtual.remove.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"stream.desktop.virtual.remove.response">({
      message: { type: "stream.desktop.virtual.remove.request", screenId },
    });
  }

  /** Wake-on-LAN grant for a paired device; the host must be signed in. */
  async requestHostWakeGrant(requestId?: string): Promise<HostWakeGrantResponse["payload"]> {
    return this.sendCorrelatedSessionRequest({
      requestId,
      message: { type: "host.wake.grant.request" },
      responseType: "host.wake.grant.response",
    });
  }

  /** Download token for a chat upload the daemon stores outside any workspace. */
  async requestUploadDownloadToken(
    uploadPath: string,
    requestId?: string,
  ): Promise<FileDownloadTokenPayload> {
    return this.sendCorrelatedSessionRequest({
      requestId,
      message: { type: "file_download_token_request", cwd: "", path: "", uploadPath },
      responseType: "file_download_token_response",
    });
  }

  /** COMPAT(appWindowSize): beta.62; require windowResize until 2027-09-29 and the host floor includes beta.62. */
  async resizeStreamWindow(
    sessionId: string,
    size: StreamWindowSizeRequest,
  ): Promise<StreamWindowSizeResult> {
    const payload =
      await this.sendNamespacedCorrelatedSessionRequest<"stream.session.resize.response">({
        message: { type: "stream.session.resize.request", sessionId, size },
      });
    return payload.result;
  }

  async readIntegrationContext(
    url: string,
  ): Promise<import("@getpaseo/protocol/messages").IntegrationContextReadResult> {
    if (this.lastServerInfoMessage?.features?.integrationsContext !== true)
      throw new Error(
        "CONTEXT_HOST_UNSUPPORTED: Update this computer to read context without an agent.",
      );
    const payload =
      await this.sendNamespacedCorrelatedSessionRequest<"integrations.context.read.response">({
        message: { type: "integrations.context.read.request", url },
      });
    return payload.result;
  }

  async listSlackAgentConnections(): Promise<
    CorrelatedResponsePayload<"slack.agent.connections.list.response">
  > {
    this.assertSlackAgentSupported();
    return this.sendNamespacedCorrelatedSessionRequest<"slack.agent.connections.list.response">({
      message: { type: "slack.agent.connections.list.request" },
    });
  }

  async workspaceGitToolsSnapshot(
    workspaceId: string,
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsSnapshot> {
    this.assertGitToolsSupported();
    const payload = await this.sendNamespacedCorrelatedSessionRequest<"git.tools.read.response">({
      message: { type: "git.tools.read.request", workspaceId, query: { kind: "snapshot" } },
    });
    if (
      payload.workspaceId !== workspaceId ||
      !("workspaceId" in payload.result) ||
      payload.result.workspaceId !== workspaceId ||
      !("files" in payload.result) ||
      !("stagedCount" in payload.result)
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return payload.result;
  }

  async workspaceGitToolsDiff(
    workspaceId: string,
    query: { path: string; side: "staged" | "working" },
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsDiff> {
    this.assertGitToolsSupported();
    const payload = await this.sendNamespacedCorrelatedSessionRequest<"git.tools.read.response">({
      message: { type: "git.tools.read.request", workspaceId, query: { kind: "diff", ...query } },
    });
    const parsed = GitToolsDiffSchema.safeParse(payload.result);
    if (
      payload.workspaceId !== workspaceId ||
      !parsed.success ||
      parsed.data.workspaceId !== workspaceId ||
      parsed.data.path !== query.path ||
      parsed.data.side !== query.side
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }

  async workspaceGitToolsHistory(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "history" }>,
      "kind"
    > = {},
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsHistoryPage> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { kind: "history", ...query },
      "gitToolsHistory",
    );
    const parsed = GitToolsHistoryPageSchema.safeParse(result);
    if (!parsed.success) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsBlame(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "blame" }>,
      "kind"
    >,
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsBlame> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { kind: "blame", ...query },
      "gitToolsBlame",
    );
    const parsed = GitToolsBlameSchema.safeParse(result);
    if (!parsed.success || parsed.data.path !== query.path)
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsCompare(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "compare" }>,
      "kind"
    >,
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsComparisonPage> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { kind: "compare", ...query },
      "gitToolsCompare",
    );
    const parsed = GitToolsComparisonPageSchema.safeParse(result);
    if (!parsed.success) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsCompareDiff(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "compareDiff" }>,
      "kind"
    >,
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsCompareDiff> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { kind: "compareDiff", ...query },
      "gitToolsCompare",
    );
    const parsed = GitToolsCompareDiffSchema.safeParse(result);
    if (
      !parsed.success ||
      parsed.data.path !== query.path ||
      (parsed.data.file && parsed.data.file.path !== query.path)
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsCommitFiles(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "commitFiles" }>,
      "kind"
    >,
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsCommitFiles> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { ...query, kind: "commitFiles" },
      "gitToolsCommitDetails",
    );
    const parsed = GitToolsCommitFilesSchema.safeParse(result);
    if (
      !parsed.success ||
      parsed.data.oid !== query.oid ||
      (query.parent !== undefined && parsed.data.parentIndex !== query.parent)
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsCommitFileDiff(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "commitFileDiff" }>,
      "kind"
    >,
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsCommitFileDiff> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { ...query, kind: "commitFileDiff" },
      "gitToolsCommitDetails",
    );
    const parsed = GitToolsCommitFileDiffSchema.safeParse(result);
    if (
      !parsed.success ||
      parsed.data.oid !== query.oid ||
      parsed.data.path !== query.path ||
      (parsed.data.file && parsed.data.file.path !== query.path) ||
      (query.parent !== undefined && parsed.data.parentIndex !== query.parent)
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsStashDetails(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "stashDetails" }>,
      "kind"
    >,
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsStashDetails> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { ...query, kind: "stashDetails" },
      "gitToolsStashDetails",
    );
    const parsed = GitToolsStashDetailsSchema.safeParse(result);
    if (!parsed.success || parsed.data.oid !== query.oid)
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsStashFileDiff(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "stashFileDiff" }>,
      "kind"
    >,
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsStashFileDiff> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { ...query, kind: "stashFileDiff" },
      "gitToolsStashDetails",
    );
    const parsed = GitToolsStashFileDiffSchema.safeParse(result);
    if (
      !parsed.success ||
      parsed.data.oid !== query.oid ||
      parsed.data.side !== query.side ||
      parsed.data.path !== query.path
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsStashRecoveryCandidates(
    workspaceId: string,
    query: Omit<
      Extract<
        import("@getpaseo/protocol/git-tools").GitToolsQuery,
        { kind: "stashRecoveryCandidates" }
      >,
      "kind"
    > = {},
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsStashRecoveryCandidates> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { ...query, kind: "stashRecoveryCandidates" },
      "gitToolsStashRecoveryCandidates",
    );
    const parsed = GitToolsStashRecoveryCandidatesSchema.safeParse(result);
    if (!parsed.success) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsRefsDetails(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "refsDetails" }>,
      "kind"
    > = {},
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsRefsDetails> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { ...query, kind: "refsDetails" },
      "gitToolsRefsDetails",
    );
    const parsed = GitToolsRefsDetailsSchema.safeParse(result);
    if (
      !parsed.success ||
      (query.base !== undefined &&
        (parsed.data.base.ref !== query.base || parsed.data.base.oid === null))
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsReflogDetails(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "reflogDetails" }>,
      "kind"
    > = {},
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsReflogDetails> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { ...query, kind: "reflogDetails" },
      "gitToolsReflogDetails",
    );
    const parsed = GitToolsReflogDetailsSchema.safeParse(result);
    if (!parsed.success || parsed.data.ref !== (query.ref ?? "HEAD"))
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsRemotePublicationPreview(
    workspaceId: string,
    query: Omit<
      Extract<
        import("@getpaseo/protocol/git-tools").GitToolsQuery,
        { kind: "remotePublicationPreview" }
      >,
      "kind"
    >,
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsRemotePublication> {
    this.assertGitToolsSupported();
    const selection = GitToolsQuerySchema.safeParse({ ...query, kind: "remotePublicationPreview" });
    if (!selection.success || selection.data.kind !== "remotePublicationPreview")
      throw new Error("GIT_TOOLS_INVALID_REQUEST");
    if (selection.data.action === "remoteTagDelete") throw new Error("GIT_TOOLS_UNSUPPORTED");
    const requested = selection.data;
    const result = await this.readGitToolsExtended(
      workspaceId,
      requested,
      requested.action === "tagPublish" &&
        // COMPAT(tagPublicationBroadPreview): beta.134; retire broad fallback after 2027-04-09 and supported-peer acceptance.
        this.lastServerInfoMessage?.features?.gitToolsTagPublication === true
        ? "gitToolsTagPublication"
        : "gitToolsRemotePublication",
    );
    const parsed = GitToolsRemotePublicationSchema.safeParse(result);
    if (
      !parsed.success ||
      parsed.data.action !== requested.action ||
      parsed.data.remote !== requested.remote ||
      parsed.data.ref !== requested.ref
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsProjectGitPolicy(
    workspaceId: string,
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsProjectGitPolicy> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { kind: "projectGitPolicy" },
      "gitToolsProjectGitPolicy",
    );
    const parsed = GitToolsProjectGitPolicySchema.safeParse(result);
    if (!parsed.success) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }

  /** Plan, run, poll or cancel the host's safe repository maintenance. */
  async workspaceGitToolsMaintenance(
    workspaceId: string,
    request: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "maintenance" }>,
      "kind"
    >,
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsMaintenance> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { kind: "maintenance", ...request },
      "gitToolsMaintenance",
    );
    const parsed = GitToolsMaintenanceSchema.safeParse(result);
    if (!parsed.success) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }

  async workspaceGitToolsRemoteBranchCleanupPreview(
    workspaceId: string,
    query: { remote: string; ref: string; baseRef: string },
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsRemoteBranchCleanup> {
    this.assertGitToolsSupported();
    const selected = GitToolsQuerySchema.safeParse({
      ...query,
      kind: "remoteBranchCleanupPreview",
    });
    if (!selected.success || selected.data.kind !== "remoteBranchCleanupPreview")
      throw new Error("GIT_TOOLS_INVALID_REQUEST");
    const result = await this.readGitToolsExtended(
      workspaceId,
      selected.data,
      "gitToolsRemoteBranchCleanup",
    );
    const page = GitToolsRemoteBranchCleanupSchema.safeParse(result);
    if (
      !page.success ||
      page.data.remote !== selected.data.remote ||
      page.data.ref !== selected.data.ref ||
      page.data.baseRef !== selected.data.baseRef
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return page.data;
  }

  async workspaceGitToolsRemoteBranchDeletionPreview(
    workspaceId: string,
    query: { remote: string; ref: string },
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsRemoteBranchDeletion> {
    this.assertGitToolsSupported();
    const selected = GitToolsQuerySchema.safeParse({
      ...query,
      kind: "remoteBranchDeletionPreview",
    });
    if (!selected.success || selected.data.kind !== "remoteBranchDeletionPreview")
      throw new Error("GIT_TOOLS_INVALID_REQUEST");
    const result = await this.readGitToolsExtended(
      workspaceId,
      selected.data,
      "gitToolsRemoteBranchDeletion",
    );
    const page = GitToolsRemoteBranchDeletionSchema.safeParse(result);
    if (
      !page.success ||
      page.data.remote !== selected.data.remote ||
      page.data.ref !== selected.data.ref
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return page.data;
  }

  async workspaceGitToolsRemoteProtectionPreview(
    workspaceId: string,
    query: { remote: string; ref: string },
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsRemoteProtection> {
    this.assertGitToolsSupported();
    const selected = GitToolsQuerySchema.safeParse({ ...query, kind: "remoteProtectionPreview" });
    if (!selected.success || selected.data.kind !== "remoteProtectionPreview")
      throw new Error("GIT_TOOLS_INVALID_REQUEST");
    const result = await this.readGitToolsExtended(
      workspaceId,
      selected.data,
      "gitToolsRemoteProtection",
    );
    const page = GitToolsRemoteProtectionSchema.safeParse(result);
    if (
      !page.success ||
      page.data.remote !== selected.data.remote ||
      page.data.ref !== selected.data.ref
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return page.data;
  }

  async workspaceGitToolsRepositorySettings(
    workspaceId: string,
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsRepositorySettings> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { kind: "repositorySettings" },
      "gitToolsRepositorySettings",
    );
    const parsed = GitToolsRepositorySettingsSchema.safeParse(result);
    if (!parsed.success) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsLfsDetails(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "lfsDetails" }>,
      "kind"
    >,
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsLfsDetails> {
    this.assertGitToolsSupported();
    // Parsing copies the selected paths before the await; the caller may continue editing its draft.
    const selection = GitToolsQuerySchema.safeParse({ ...query, kind: "lfsDetails" });
    if (!selection.success || selection.data.kind !== "lfsDetails")
      throw new Error("GIT_TOOLS_INVALID_REQUEST");
    const paths = selection.data.paths;
    const result = await this.readGitToolsExtended(
      workspaceId,
      selection.data,
      "gitToolsLfsDetails",
    );
    const parsed = GitToolsLfsDetailsSchema.safeParse(result);
    if (
      !parsed.success ||
      parsed.data.rows.length !== paths.length ||
      parsed.data.rows.some((row, index) => row.path !== paths[index])
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsSubmodulesDetails(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "submodulesDetails" }>,
      "kind"
    > = {},
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsSubmodulesDetails> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { ...query, kind: "submodulesDetails" },
      "gitToolsSubmodulesDetails",
    );
    const parsed = GitToolsSubmodulesDetailsSchema.safeParse(result);
    if (!parsed.success) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsWorktreesDetails(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "worktreesDetails" }>,
      "kind"
    > = {},
  ): Promise<import("@getpaseo/protocol/git-tools").GitToolsWorktreesDetails> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { ...query, kind: "worktreesDetails" },
      "gitToolsWorktreesDetails",
    );
    const parsed = GitToolsWorktreesDetailsSchema.safeParse(result);
    if (!parsed.success) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsReplayPreview(
    workspaceId: string,
    query: Omit<
      Extract<import("@getpaseo/protocol/git-tools").GitToolsQuery, { kind: "replayPreview" }>,
      "kind"
    >,
  ): Promise<import("@getpaseo/protocol/git-tools").GitReplayPreview> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { ...query, kind: "replayPreview" },
      "gitToolsReplayPlans",
    );
    const parsed = GitReplayPreviewSchema.safeParse(result);
    if (!parsed.success) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsReplayInspect(
    workspaceId: string,
    query: { planId?: string } = {},
  ): Promise<import("@getpaseo/protocol/git-tools").GitReplayState> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { ...query, kind: "replayInspect" },
      "gitToolsReplayPlans",
    );
    const parsed = GitReplayStateSchema.safeParse(result);
    if (!parsed.success || (query.planId && parsed.data.plan?.planId !== query.planId))
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  async workspaceGitToolsConflictVersions(
    workspaceId: string,
    query: { path: string },
  ): Promise<import("@getpaseo/protocol/git-tools").GitConflictVersions> {
    const result = await this.readGitToolsExtended(
      workspaceId,
      { ...query, kind: "conflictVersions" },
      "gitToolsConflictVersions",
    );
    const parsed = GitConflictVersionsSchema.safeParse(result);
    if (!parsed.success || parsed.data.path !== query.path)
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }
  protected async readGitToolsExtended(
    workspaceId: string,
    query: import("@getpaseo/protocol/git-tools").GitToolsQuery,
    feature:
      | "gitToolsHistory"
      | "gitToolsBlame"
      | "gitToolsCompare"
      | "gitToolsCommitDetails"
      | "gitToolsReplayPlans"
      | "gitToolsConflictVersions"
      | "gitToolsStashDetails"
      | "gitToolsStashRecoveryCandidates"
      | "gitToolsRefsDetails"
      | "gitToolsReflogDetails"
      | "gitToolsWorktreesDetails"
      | "gitToolsSubmodulesDetails"
      | "gitToolsLfsDetails"
      | "gitToolsRepositorySettings"
      | "gitToolsRemotePublication"
      | "gitToolsTagPublication"
      | "gitToolsRemoteProtection"
      | "gitToolsRemoteTagProtection"
      | "gitToolsRemoteTagDeletion"
      | "gitToolsRemoteBranchDeletion"
      | "gitToolsRemoteBranchCleanup"
      | "gitToolsProjectGitPolicy"
      | "gitToolsMaintenance",
  ) {
    this.assertGitToolsSupported();
    if (this.lastServerInfoMessage?.features?.[feature] !== true)
      throw new Error("GIT_TOOLS_HOST_UPDATE_REQUIRED");
    if (
      [
        "stashDetails",
        "stashFileDiff",
        "stashRecoveryCandidates",
        "refsDetails",
        "reflogDetails",
        "worktreesDetails",
        "submodulesDetails",
        "lfsDetails",
        "repositorySettings",
        "remotePublicationPreview",
        "projectGitPolicy",
        "maintenance",
      ].includes(query.kind) &&
      !GitToolsQuerySchema.safeParse(query).success
    )
      throw new Error("GIT_TOOLS_INVALID_REQUEST");
    const payload = await this.sendNamespacedCorrelatedSessionRequest<"git.tools.read.response">({
      message: { type: "git.tools.read.request", workspaceId, query },
    });
    // The maintenance result is scoped by the outer payload and carries no workspaceId of its own.
    if (
      payload.workspaceId !== workspaceId ||
      ("workspaceId" in payload.result && payload.result.workspaceId !== workspaceId)
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return payload.result;
  }
  async workspaceGitToolsExecute(
    workspaceId: string,
    operation: import("@getpaseo/protocol/git-tools").GitToolsOperation,
    guard: { expectedHead: string | null; expectedState: string },
  ): Promise<{
    snapshot: import("@getpaseo/protocol/git-tools").GitToolsSnapshot;
    outcome: "completed" | "conflicts";
    replay?: import("@getpaseo/protocol/git-tools").GitReplayState;
    stashRecovery?: import("@getpaseo/protocol/git-tools").GitToolsStashRecovery;
    submodules?: import("@getpaseo/protocol/git-tools").GitToolsSubmodulesDetails;
    repositorySettings?: import("@getpaseo/protocol/git-tools").GitToolsRepositorySettings;
    projectGitPolicy?: import("@getpaseo/protocol/git-tools").GitToolsProjectGitPolicy;
    remoteProtection?: import("@getpaseo/protocol/git-tools").GitToolsRemoteProtectionResult;
    remoteTagProtection?: import("@getpaseo/protocol/git-tools").GitToolsRemoteTagProtectionResult;
    remoteTagDeletion?: import("@getpaseo/protocol/git-tools").GitToolsRemoteTagDeletionResult;
    remoteBranchCleanup?: import("@getpaseo/protocol/git-tools").GitToolsRemoteBranchCleanupResult;
    remoteBranchDeletion?: import("@getpaseo/protocol/git-tools").GitToolsRemoteBranchDeletionResult;
    remotePublication?: import("@getpaseo/protocol/git-tools").GitToolsRemotePublicationResult;
  }> {
    this.assertGitToolsOperationSupported(operation);
    if (
      [
        "stashRecover",
        "branchTrackingSet",
        "branchTrackingClear",
        "worktreeLock",
        "worktreeUnlock",
        "submoduleCheckout",
        "repositorySettingSet",
        "projectGitPolicySet",
        "remoteProtectionSet",
        "remoteTagProtectionSet",
        "remoteTagDeleteReviewed",
        "tagPublish",
        "remoteBranchDelete",
        "remoteBranchDeleteReviewed",
        "remoteBranchCleanupDelete",
      ].includes(operation.kind)
    ) {
      const request = GitToolsExecuteRequestSchema.safeParse({
        type: "git.tools.execute.request",
        requestId: "stash-recovery-validation",
        workspaceId,
        operation,
        ...guard,
      });
      if (!request.success) throw new Error("GIT_TOOLS_INVALID_REQUEST");
      if (
        [
          "repositorySettingSet",
          "projectGitPolicySet",
          "remoteProtectionSet",
          "remoteTagProtectionSet",
          "remoteTagDeleteReviewed",
          "tagPublish",
          "remoteBranchDelete",
          "remoteBranchDeleteReviewed",
          "remoteBranchCleanupDelete",
        ].includes(operation.kind)
      ) {
        operation = request.data.operation;
        guard = {
          expectedHead: request.data.expectedHead,
          expectedState: request.data.expectedState,
        };
      }
    }
    const payload = await this.sendNamespacedCorrelatedSessionRequest<"git.tools.execute.response">(
      { message: { type: "git.tools.execute.request", workspaceId, operation, ...guard } },
    );
    if (payload.workspaceId !== workspaceId || payload.snapshot.workspaceId !== workspaceId)
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    if (payload.replay) {
      const parsed = GitReplayStateSchema.safeParse(payload.replay);
      if (!parsed.success || parsed.data.workspaceId !== workspaceId)
        throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    }
    if (operation.kind.startsWith("replay") && !payload.replay)
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    if (
      ["branchTrackingSet", "branchTrackingClear", "worktreeLock", "worktreeUnlock"].includes(
        operation.kind,
      ) &&
      (payload.outcome !== "completed" || payload.snapshot.head !== guard.expectedHead)
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    const projectGitPolicy = this.validateProjectGitPolicyResponse(
      workspaceId,
      operation,
      guard.expectedHead,
      payload.snapshot.head,
      payload.outcome,
      payload.projectGitPolicy,
    );
    const remoteProtection = this.validateRemoteProtectionResponse(
      workspaceId,
      operation,
      guard.expectedHead,
      guard.expectedState,
      payload.snapshot,
      payload.outcome,
      payload.remoteProtection,
    );
    const remotePublication = this.validateRemotePublicationResponse(
      workspaceId,
      operation,
      guard.expectedHead,
      payload.snapshot.head,
      payload.outcome,
      payload.remotePublication,
    );
    const repositorySettings = this.validateRepositorySettingsResponse(
      workspaceId,
      operation,
      guard.expectedHead,
      payload.snapshot.head,
      payload.outcome,
      payload.repositorySettings,
    );
    const submodules = this.validateSubmodulesResponse(
      workspaceId,
      operation,
      guard.expectedHead,
      payload.snapshot.head,
      payload.outcome,
      payload.submodules,
    );
    const stashRecovery = this.validateStashRecoveryResponse(
      operation.kind,
      guard.expectedHead,
      payload.snapshot,
      payload.outcome,
      payload.stashRecovery,
    );
    return {
      snapshot: payload.snapshot,
      outcome: payload.outcome,
      ...(payload.replay ? { replay: payload.replay } : {}),
      ...(stashRecovery ? { stashRecovery } : {}),
      ...(submodules ? { submodules } : {}),
      ...(repositorySettings ? { repositorySettings } : {}),
      ...(projectGitPolicy ? { projectGitPolicy } : {}),
      ...this.remoteProtectionProjection(remoteProtection),
      ...this.validateReviewedRemoteBranchDeletion(
        workspaceId,
        operation,
        guard,
        payload.snapshot,
        payload.outcome,
        payload.remoteBranchDeletion,
      ),
      ...this.validateReviewedRemoteBranchCleanup(
        workspaceId,
        operation,
        guard,
        payload.snapshot,
        payload.outcome,
        payload.remoteBranchCleanup,
      ),
      ...(remotePublication ? { remotePublication } : {}),
      ...this.validateRemoteTagResponse(workspaceId, operation, guard, payload),
    };
  }

  protected remoteProtectionProjection(
    remoteProtection:
      | import("@getpaseo/protocol/git-tools").GitToolsRemoteProtectionResult
      | undefined,
  ) {
    return remoteProtection ? { remoteProtection } : {};
  }

  protected assertGitToolsOperationSupported(
    operation: import("@getpaseo/protocol/git-tools").GitToolsOperation,
  ): void {
    this.assertGitToolsSupported();
    if (operation.kind === "remoteTagDelete") throw new Error("GIT_TOOLS_UNSUPPORTED");
    type Family =
      | "gitToolsReplayPlans"
      | "gitToolsReplayRuntime"
      | "gitToolsConflictVersions"
      | "gitToolsLineSelection"
      | "gitToolsDiscard"
      | "gitToolsStashRecovery"
      | "gitToolsBranchTracking"
      | "gitToolsWorktreeLocks"
      | "gitToolsSubmoduleCheckout"
      | "gitToolsRepositorySettingsWrite"
      | "gitToolsRemotePublication"
      | "gitToolsTagPublication"
      | "gitToolsRemoteProtection"
      | "gitToolsRemoteTagProtection"
      | "gitToolsRemoteTagDeletion"
      | "gitToolsRemoteBranchDeletion"
      | "gitToolsRemoteBranchCleanup"
      | "gitToolsProjectGitPolicy";
    const families: Partial<
      Record<import("@getpaseo/protocol/git-tools").GitToolsOperation["kind"], Family>
    > = {
      replayPlanSave: "gitToolsReplayPlans",
      replayDiscard: "gitToolsReplayPlans",
      replayAbort: "gitToolsReplayPlans",
      conflictUseVersion: "gitToolsConflictVersions",
      stageLines: "gitToolsLineSelection",
      unstageLines: "gitToolsLineSelection",
      discardLines: "gitToolsDiscard",
      discardFile: "gitToolsDiscard",
      stashRecover: "gitToolsStashRecovery",
      branchTrackingSet: "gitToolsBranchTracking",
      branchTrackingClear: "gitToolsBranchTracking",
      worktreeLock: "gitToolsWorktreeLocks",
      worktreeUnlock: "gitToolsWorktreeLocks",
      submoduleCheckout: "gitToolsSubmoduleCheckout",
      repositorySettingSet: "gitToolsRepositorySettingsWrite",
      projectGitPolicySet: "gitToolsProjectGitPolicy",
      remoteProtectionSet: "gitToolsRemoteProtection",
      remoteTagProtectionSet: "gitToolsRemoteTagProtection",
      remoteTagDeleteReviewed: "gitToolsRemoteTagDeletion",
      remoteBranchDeleteReviewed: "gitToolsRemoteBranchDeletion",
      remoteBranchCleanupDelete: "gitToolsRemoteBranchCleanup",
      tagPublish:
        // COMPAT(tagPublicationBroadEffect): beta.134; retire broad fallback after 2027-04-09 and supported-peer acceptance.
        this.lastServerInfoMessage?.features?.gitToolsTagPublication === true
          ? "gitToolsTagPublication"
          : "gitToolsRemotePublication",
      remoteBranchDelete: "gitToolsRemotePublication",
    };
    let family = families[operation.kind];
    if (!family && operation.kind.startsWith("replay")) family = "gitToolsReplayRuntime";
    if (family && this.lastServerInfoMessage?.features?.[family] !== true)
      throw new Error("GIT_TOOLS_HOST_UPDATE_REQUIRED");
  }

  protected validateProjectGitPolicyResponse(
    workspaceId: string,
    operation: import("@getpaseo/protocol/git-tools").GitToolsOperation,
    expectedHead: string | null,
    observedHead: string | null,
    outcome: "completed" | "conflicts",
    value: unknown,
  ): import("@getpaseo/protocol/git-tools").GitToolsProjectGitPolicy | undefined {
    if (operation.kind !== "projectGitPolicySet") {
      if (value !== undefined) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
      return undefined;
    }
    const parsed = GitToolsProjectGitPolicySchema.safeParse(value);
    if (
      !parsed.success ||
      parsed.data.workspaceId !== workspaceId ||
      parsed.data.projectId !== operation.projectId ||
      parsed.data.revision === null ||
      parsed.data.revision === operation.expectedRevision ||
      outcome !== "completed" ||
      observedHead !== expectedHead ||
      parsed.data.entries.length !== operation.entries.length ||
      parsed.data.entries.some(
        (entry, index) =>
          entry.ref !== operation.entries[index]?.ref ||
          entry.status !== operation.entries[index]?.status,
      )
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }

  protected validateReviewedRemoteBranchCleanup(
    workspaceId: string,
    operation: import("@getpaseo/protocol/git-tools").GitToolsOperation,
    guard: { expectedHead: string | null; expectedState: string },
    snapshot: import("@getpaseo/protocol/git-tools").GitToolsSnapshot,
    outcome: "completed" | "conflicts",
    value: unknown,
  ): {
    remoteBranchCleanup?: import("@getpaseo/protocol/git-tools").GitToolsRemoteBranchCleanupResult;
  } {
    if (operation.kind !== "remoteBranchCleanupDelete") {
      if (value !== undefined) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
      return {};
    }
    const parsed = GitToolsRemoteBranchCleanupResultSchema.safeParse(value);
    if (
      !parsed.success ||
      outcome !== "completed" ||
      snapshot.head !== guard.expectedHead ||
      snapshot.stateToken !== guard.expectedState ||
      parsed.data.workspaceId !== workspaceId ||
      parsed.data.projectId !== operation.projectId ||
      parsed.data.remote !== operation.remote ||
      parsed.data.ref !== operation.ref ||
      parsed.data.destinationIdentity !== operation.destinationIdentity ||
      parsed.data.selectedRemoteOid !== operation.remoteOid ||
      parsed.data.revision !== operation.policyRevision ||
      parsed.data.baseRef !== operation.baseRef ||
      parsed.data.baseOid !== operation.baseOid
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return { remoteBranchCleanup: parsed.data };
  }

  protected validateReviewedRemoteBranchDeletion(
    workspaceId: string,
    operation: import("@getpaseo/protocol/git-tools").GitToolsOperation,
    guard: { expectedHead: string | null; expectedState: string },
    snapshot: import("@getpaseo/protocol/git-tools").GitToolsSnapshot,
    outcome: "completed" | "conflicts",
    value: unknown,
  ): {
    remoteBranchDeletion?: import("@getpaseo/protocol/git-tools").GitToolsRemoteBranchDeletionResult;
  } {
    if (operation.kind !== "remoteBranchDeleteReviewed") {
      if (value !== undefined) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
      return {};
    }
    const parsed = GitToolsRemoteBranchDeletionResultSchema.safeParse(value);
    if (
      !parsed.success ||
      outcome !== "completed" ||
      snapshot.head !== guard.expectedHead ||
      snapshot.stateToken !== guard.expectedState ||
      parsed.data.workspaceId !== workspaceId ||
      parsed.data.projectId !== operation.projectId ||
      parsed.data.remote !== operation.remote ||
      parsed.data.ref !== operation.ref ||
      parsed.data.destinationIdentity !== operation.destinationIdentity ||
      parsed.data.selectedRemoteOid !== operation.remoteOid ||
      parsed.data.revision !== operation.policyRevision
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return { remoteBranchDeletion: parsed.data };
  }

  protected validateRemoteProtectionResponse(
    workspaceId: string,
    operation: import("@getpaseo/protocol/git-tools").GitToolsOperation,
    expectedHead: string | null,
    expectedState: string,
    snapshot: import("@getpaseo/protocol/git-tools").GitToolsSnapshot,
    outcome: "completed" | "conflicts",
    value: unknown,
  ) {
    if (operation.kind !== "remoteProtectionSet") {
      if (value !== undefined) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
      return undefined;
    }
    const parsed = GitToolsRemoteProtectionResultSchema.safeParse(value);
    if (
      !parsed.success ||
      outcome !== "completed" ||
      snapshot.head !== expectedHead ||
      snapshot.stateToken !== expectedState ||
      parsed.data.workspaceId !== workspaceId ||
      parsed.data.projectId !== operation.projectId ||
      parsed.data.remote !== operation.remote ||
      parsed.data.ref !== operation.ref ||
      parsed.data.destinationIdentity !== operation.destinationIdentity ||
      parsed.data.remoteOid !== operation.remoteOid ||
      parsed.data.status !== operation.status ||
      parsed.data.revision === operation.expectedRevision
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }

  protected validateRemotePublicationResponse(
    workspaceId: string,
    operation: import("@getpaseo/protocol/git-tools").GitToolsOperation,
    expectedHead: string | null,
    observedHead: string | null,
    outcome: "completed" | "conflicts",
    value: unknown,
  ): import("@getpaseo/protocol/git-tools").GitToolsRemotePublicationResult | undefined {
    if (operation.kind !== "tagPublish" && operation.kind !== "remoteBranchDelete") {
      if (value !== undefined) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
      return undefined;
    }
    const parsed = GitToolsRemotePublicationResultSchema.safeParse(value);
    if (
      !parsed.success ||
      parsed.data.workspaceId !== workspaceId ||
      parsed.data.remote !== operation.remote ||
      parsed.data.ref !== operation.ref ||
      parsed.data.action !== operation.kind ||
      outcome !== "completed" ||
      observedHead !== expectedHead
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    if (
      operation.kind === "tagPublish"
        ? parsed.data.localOid !== operation.localOid
        : parsed.data.selectedRemoteOid !== operation.remoteOid
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }

  protected validateRepositorySettingsResponse(
    workspaceId: string,
    operation: import("@getpaseo/protocol/git-tools").GitToolsOperation,
    expectedHead: string | null,
    observedHead: string | null,
    outcome: "completed" | "conflicts",
    value: unknown,
  ): import("@getpaseo/protocol/git-tools").GitToolsRepositorySettings | undefined {
    if (operation.kind !== "repositorySettingSet") {
      if (value !== undefined) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
      return undefined;
    }
    const parsed = GitToolsRepositorySettingsSchema.safeParse(value);
    if (
      !parsed.success ||
      parsed.data.workspaceId !== workspaceId ||
      parsed.data.worktreeStatus === "unavailable" ||
      outcome !== "completed" ||
      observedHead !== expectedHead
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    const selected = parsed.data.rows.find((row) => row.key === operation.key)?.local;
    if (
      !selected ||
      (operation.value === null
        ? selected.status !== "unset"
        : selected.status !== "value" || selected.value !== operation.value)
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }

  protected validateSubmodulesResponse(
    workspaceId: string,
    operation: import("@getpaseo/protocol/git-tools").GitToolsOperation,
    expectedHead: string | null,
    observedHead: string | null,
    outcome: "completed" | "conflicts",
    value: unknown,
  ): import("@getpaseo/protocol/git-tools").GitToolsSubmodulesDetails | undefined {
    if (operation.kind !== "submoduleCheckout") {
      if (value !== undefined) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
      return undefined;
    }
    const parsed = GitToolsSubmodulesDetailsSchema.safeParse(value);
    if (
      !parsed.success ||
      parsed.data.workspaceId !== workspaceId ||
      outcome !== "completed" ||
      observedHead !== expectedHead
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    const selected = parsed.data.rows.find((row) => row.moduleId === operation.moduleId);
    if (
      !selected ||
      selected.checkout !== "present" ||
      selected.dirty !== false ||
      selected.currentOid !== operation.targetOid
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    let selectedTarget = selected.recordedOid;
    if (operation.target === "index") {
      const entry = selected.index[0];
      selectedTarget =
        selected.index.length === 1 && entry?.stage === 0 && entry.mode === "160000"
          ? entry.oid
          : null;
    }
    if (selectedTarget !== operation.targetOid) throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }

  protected validateStashRecoveryResponse(
    kind: import("@getpaseo/protocol/git-tools").GitToolsOperation["kind"],
    expectedHead: string | null,
    snapshot: import("@getpaseo/protocol/git-tools").GitToolsSnapshot,
    outcome: "completed" | "conflicts",
    recovery: unknown,
  ): import("@getpaseo/protocol/git-tools").GitToolsStashRecovery | undefined {
    if (recovery === undefined) {
      if (kind === "stashRecover") throw new Error("GIT_TOOLS_INVALID_RESPONSE");
      return undefined;
    }
    const parsed = GitToolsStashRecoverySchema.safeParse(recovery);
    if (
      !parsed.success ||
      kind !== "stashRecover" ||
      outcome !== "completed" ||
      snapshot.head !== expectedHead
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    const membership = parsed.data.membership;
    const indices = snapshot.stashes
      .filter((stash) => stash.oid === parsed.data.oid)
      .map((stash) => stash.index);
    if (membership.kind === "listed") {
      if (indices.length !== 1 || indices[0] !== membership.index)
        throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    } else if (membership.kind === "ambiguous") {
      if (
        indices.length !== membership.indices.length ||
        !membership.indices.every((index) => indices.includes(index))
      )
        throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    } else throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return parsed.data;
  }

  protected assertGitToolsSupported(): void {
    if (this.lastServerInfoMessage?.features?.gitTools !== true)
      throw new Error("GIT_TOOLS_HOST_UPDATE_REQUIRED");
  }

  async configureSlackAgentConnection(
    connection: import("@getpaseo/protocol/slack-agent").SlackAgentConnectionConfig,
  ): Promise<CorrelatedResponsePayload<"slack.agent.connections.configure.response">> {
    this.assertSlackAgentSupported();
    return this.sendNamespacedCorrelatedSessionRequest<"slack.agent.connections.configure.response">(
      {
        message: { type: "slack.agent.connections.configure.request", connection },
      },
    );
  }

  async removeSlackAgentConnection(connectionId: string): Promise<void> {
    this.assertSlackAgentSupported();
    await this.sendNamespacedCorrelatedSessionRequest<"slack.agent.connections.remove.response">({
      message: { type: "slack.agent.connections.remove.request", connectionId },
    });
  }

  /** Write-only: the tokens are accepted once and never returned. `null` removes them. */
  async setSlackPromptApp(
    connectionId: string,
    app: { botToken: string; appToken: string } | null,
  ): Promise<CorrelatedResponsePayload<"slack.agent.prompt-app.set.response">> {
    this.assertSlackPromptAppSupported();
    return this.sendNamespacedCorrelatedSessionRequest<"slack.agent.prompt-app.set.response">({
      message: { type: "slack.agent.prompt-app.set.request", connectionId, app },
    });
  }

  async listSlackPromptApps(): Promise<
    CorrelatedResponsePayload<"slack.agent.prompt-app.status.response">
  > {
    this.assertSlackPromptAppSupported();
    return this.sendNamespacedCorrelatedSessionRequest<"slack.agent.prompt-app.status.response">({
      message: { type: "slack.agent.prompt-app.status.request" },
    });
  }

  protected assertSlackPromptAppSupported(): void {
    assertHostAnswered(this.lastServerInfoMessage);
    if (this.lastServerInfoMessage?.features?.slackPromptApp !== true)
      throw new Error("SLACK_HOST_UPDATE_REQUIRED");
  }

  protected assertSlackAgentSupported(): void {
    assertHostAnswered(this.lastServerInfoMessage);
    if (this.lastServerInfoMessage?.features?.slackAgent !== true)
      throw new Error("SLACK_HOST_UPDATE_REQUIRED");
  }

  protected assertChannelAgentSupported(): void {
    assertHostAnswered(this.lastServerInfoMessage);
    if (this.lastServerInfoMessage?.features?.channelAgents !== true)
      throw new Error("CHANNEL_HOST_UPDATE_REQUIRED");
  }

  /** True when the host applies DM/group policy, pairing and the bot guard (ADR-0202). */
  supportsChannelAgentAccessPolicy(): boolean {
    return this.lastServerInfoMessage?.features?.channelAgentAccessPolicy === true;
  }

  protected assertChannelAgentAccessPolicySupported(): void {
    if (!this.supportsChannelAgentAccessPolicy()) throw new Error("CHANNEL_HOST_UPDATE_REQUIRED");
  }

  async listChannelAgentConnections(): Promise<
    CorrelatedResponsePayload<"channel.agent.connections.list.response">
  > {
    this.assertChannelAgentSupported();
    return this.sendNamespacedCorrelatedSessionRequest<"channel.agent.connections.list.response">({
      message: { type: "channel.agent.connections.list.request" },
    });
  }

  async configureChannelAgentConnection(
    connection: import("@getpaseo/protocol/channel-agent").ChannelAgentConnectionConfig,
  ): Promise<CorrelatedResponsePayload<"channel.agent.connections.configure.response">> {
    this.assertChannelAgentSupported();
    return this.sendNamespacedCorrelatedSessionRequest<"channel.agent.connections.configure.response">(
      {
        message: { type: "channel.agent.connections.configure.request", connection },
      },
    );
  }

  async removeChannelAgentConnection(connectionId: string): Promise<void> {
    this.assertChannelAgentSupported();
    await this.sendNamespacedCorrelatedSessionRequest<"channel.agent.connections.remove.response">({
      message: { type: "channel.agent.connections.remove.request", connectionId },
    });
  }

  /** Reads (room omitted), removes (null) or replaces the Bots of one chat channel. */
  async channelRoom(input: {
    surface: "slack" | "chat";
    connectionId: string;
    channelId: string;
    room?: import("@getpaseo/protocol/channel-rooms").ChannelRoom | null;
  }): Promise<CorrelatedResponsePayload<"channel.agent.rooms.response">> {
    if (this.lastServerInfoMessage?.features?.channelRooms !== true)
      throw new Error("CHANNEL_HOST_UPDATE_REQUIRED");
    return this.sendNamespacedCorrelatedSessionRequest<"channel.agent.rooms.response">({
      message: { type: "channel.agent.rooms.request", ...input },
    });
  }

  async listChannelPairing(
    connectionId: string,
  ): Promise<CorrelatedResponsePayload<"channel.agent.pairing.list.response">> {
    this.assertChannelAgentAccessPolicySupported();
    return this.sendNamespacedCorrelatedSessionRequest<"channel.agent.pairing.list.response">({
      message: { type: "channel.agent.pairing.list.request", connectionId },
    });
  }

  async approveChannelPairing(
    connectionId: string,
    code: string,
  ): Promise<CorrelatedResponsePayload<"channel.agent.pairing.approve.response">> {
    this.assertChannelAgentAccessPolicySupported();
    return this.sendNamespacedCorrelatedSessionRequest<"channel.agent.pairing.approve.response">({
      message: { type: "channel.agent.pairing.approve.request", connectionId, code },
    });
  }

  async clearChannelPairing(
    connectionId: string,
  ): Promise<CorrelatedResponsePayload<"channel.agent.pairing.clear.response">> {
    this.assertChannelAgentAccessPolicySupported();
    return this.sendNamespacedCorrelatedSessionRequest<"channel.agent.pairing.clear.response">({
      message: { type: "channel.agent.pairing.clear.request", connectionId },
    });
  }

  /** True when a chat connection may name an existing Bot conversation (ADR-0350). */
  supportsChannelBotTarget(): boolean {
    return this.lastServerInfoMessage?.features?.chatBotTarget === true;
  }

  /** True when the host creates and renames Telegram forum topics for the owner (ADR-0205). */
  supportsChannelAgentTelegramTopics(): boolean {
    return this.lastServerInfoMessage?.features?.channelAgentTelegramTopics === true;
  }

  protected assertChannelAgentTelegramTopicsSupported(): void {
    if (!this.supportsChannelAgentTelegramTopics()) throw new Error("CHANNEL_HOST_UPDATE_REQUIRED");
  }

  async listChannelTopics(
    connectionId: string,
  ): Promise<CorrelatedResponsePayload<"channel.agent.topics.list.response">> {
    this.assertChannelAgentTelegramTopicsSupported();
    return this.sendNamespacedCorrelatedSessionRequest<"channel.agent.topics.list.response">({
      message: { type: "channel.agent.topics.list.request", connectionId },
    });
  }

  async ensureChannelTopic(
    connectionId: string,
    chatId: string,
    name: string,
  ): Promise<CorrelatedResponsePayload<"channel.agent.topics.ensure.response">> {
    this.assertChannelAgentTelegramTopicsSupported();
    return this.sendNamespacedCorrelatedSessionRequest<"channel.agent.topics.ensure.response">({
      message: { type: "channel.agent.topics.ensure.request", connectionId, chatId, name },
    });
  }

  async renameChannelTopic(
    connectionId: string,
    chatId: string,
    threadId: number,
    name: string,
  ): Promise<CorrelatedResponsePayload<"channel.agent.topics.rename.response">> {
    this.assertChannelAgentTelegramTopicsSupported();
    return this.sendNamespacedCorrelatedSessionRequest<"channel.agent.topics.rename.response">({
      message: {
        type: "channel.agent.topics.rename.request",
        connectionId,
        chatId,
        threadId,
        name,
      },
    });
  }

  supportsA2A(): boolean {
    return this.lastServerInfoMessage?.features?.a2aChannel === true;
  }

  protected assertA2ASupported(): void {
    if (!this.supportsA2A()) throw new Error("CHANNEL_HOST_UPDATE_REQUIRED");
  }

  supportsExternalBots(): boolean {
    return this.lastServerInfoMessage?.features?.externalBots === true;
  }

  protected assertExternalBotsSupported(): void {
    if (!this.supportsExternalBots()) throw new Error("EXTERNAL_BOTS_UNAVAILABLE");
  }

  async requestExternalBots(
    request: import("@getpaseo/protocol/external-bots").ExternalBotsRequest,
  ): Promise<CorrelatedResponsePayload<"external-bots.response">> {
    this.assertExternalBotsSupported();
    const response = await this.sendNamespacedCorrelatedSessionRequest<"external-bots.response">({
      message: { type: "external-bots.request", request },
    });
    if (response.error) throw new Error(response.error);
    return response;
  }

  async getA2AStatus(): Promise<CorrelatedResponsePayload<"a2a.status.response">> {
    this.assertA2ASupported();
    return this.sendNamespacedCorrelatedSessionRequest<"a2a.status.response">({
      message: { type: "a2a.status.request" },
    });
  }

  async configureA2A(input: {
    enabled: boolean;
    publicWebhookUrl?: string;
  }): Promise<CorrelatedResponsePayload<"a2a.configure.response">> {
    this.assertA2ASupported();
    return this.sendNamespacedCorrelatedSessionRequest<"a2a.configure.response">({
      message: {
        type: "a2a.configure.request",
        enabled: input.enabled,
        ...(input.publicWebhookUrl ? { publicWebhookUrl: input.publicWebhookUrl } : {}),
      },
    });
  }

  async createA2APeer(input: {
    name: string;
    projectId: string | null;
    perMinute: number;
    perDay: number;
  }): Promise<CorrelatedResponsePayload<"a2a.peers.create.response">> {
    this.assertA2ASupported();
    return this.sendNamespacedCorrelatedSessionRequest<"a2a.peers.create.response">({
      message: { type: "a2a.peers.create.request", peer: input },
    });
  }

  async removeA2APeer(peerId: string): Promise<void> {
    this.assertA2ASupported();
    await this.sendNamespacedCorrelatedSessionRequest<"a2a.peers.remove.response">({
      message: { type: "a2a.peers.remove.request", peerId },
    });
  }
  async listIntegrationConnections(
    requestId?: string,
  ): Promise<CorrelatedResponsePayload<"integrations.connection.list.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"integrations.connection.list.response">({
      requestId,
      // Older hosts strip the optional opt-in and return only their existing providers.
      message: {
        type: "integrations.connection.list.request",
        includeAdditionalProviders: true,
        acceptedProviders: [...IntegrationConnectionProviderSchema.options],
      },
    });
  }

  async saveIntegrationConnection(input: {
    provider: IntegrationConnectionProvider;
    token: string;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"integrations.connection.save.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"integrations.connection.save.response">({
      requestId: input.requestId,
      message: {
        type: "integrations.connection.save.request",
        provider: input.provider,
        token: input.token,
      },
    });
  }

  async removeIntegrationConnection(input: {
    provider: IntegrationConnectionProvider;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"integrations.connection.remove.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"integrations.connection.remove.response">({
      requestId: input.requestId,
      message: { type: "integrations.connection.remove.request", provider: input.provider },
    });
  }

  async listServiceConnections(
    requestId?: string,
  ): Promise<CorrelatedResponsePayload<"connections.list.response">> {
    this.requireServiceConnectionsSupport();
    return this.sendNamespacedCorrelatedSessionRequest<"connections.list.response">({
      requestId,
      message: { type: "connections.list.request" },
    });
  }

  async startServiceConnectionOAuth(input: {
    providerId: string;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"connections.oauth.start.response">> {
    this.requireServiceConnectionsSupport();
    return this.sendNamespacedCorrelatedSessionRequest<"connections.oauth.start.response">({
      requestId: input.requestId,
      message: { type: "connections.oauth.start.request", providerId: input.providerId },
    });
  }

  async getServiceConnectionOAuthStatus(input: {
    attemptId: string;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"connections.oauth.status.response">> {
    this.requireServiceConnectionsSupport();
    return this.sendNamespacedCorrelatedSessionRequest<"connections.oauth.status.response">({
      requestId: input.requestId,
      message: { type: "connections.oauth.status.request", attemptId: input.attemptId },
    });
  }

  async disconnectServiceConnection(input: {
    providerId: string;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"connections.oauth.disconnect.response">> {
    this.requireServiceConnectionsSupport();
    return this.sendNamespacedCorrelatedSessionRequest<"connections.oauth.disconnect.response">({
      requestId: input.requestId,
      message: { type: "connections.oauth.disconnect.request", providerId: input.providerId },
    });
  }

  async saveServiceConnectionAccessToken(input: {
    providerId: string;
    accessToken: string;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"connections.oauth.token.save.response">> {
    this.requireServiceConnectionsSupport();
    return this.sendNamespacedCorrelatedSessionRequest<"connections.oauth.token.save.response">({
      requestId: input.requestId,
      message: {
        type: "connections.oauth.token.save.request",
        providerId: input.providerId,
        accessToken: input.accessToken,
      },
    });
  }

  async saveServiceConnectionOAuthClient(input: {
    providerId: string;
    clientId: string;
    clientSecret?: string;
    requestId?: string;
  }): Promise<CorrelatedResponsePayload<"connections.oauth.client.save.response">> {
    this.requireServiceConnectionsSupport();
    return this.sendNamespacedCorrelatedSessionRequest<"connections.oauth.client.save.response">({
      requestId: input.requestId,
      message: {
        type: "connections.oauth.client.save.request",
        providerId: input.providerId,
        clientId: input.clientId,
        ...(input.clientSecret !== undefined ? { clientSecret: input.clientSecret } : {}),
      },
    });
  }

  async revokePreviewAccess(input: PreviewAccessRevocation): Promise<{ ok: true }> {
    this.requirePreviewAccessManagement();
    return this.sendCorrelatedSessionRequest({
      message: { ...input, type: "preview.access.revoke.request" },
      responseType: "preview.access.revoke.response",
      selectPayload: ({ ok }) => ({ ok }),
    });
  }

  async runDesktopRelease(input: {
    cwd: string;
    targets?: import("@getpaseo/protocol/store-submission").DesktopBuildTarget[];
    signing?: import("@getpaseo/protocol/store-submission").DesktopSigningMode;
    destination?: import("@getpaseo/protocol/store-submission").DesktopReleaseDestination;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.desktop.run.response">({
      message: {
        type: "publish.desktop.run.request",
        cwd: input.cwd,
        ...(input.targets ? { targets: input.targets } : {}),
        ...(input.signing ? { signing: input.signing } : {}),
        ...(input.destination ? { destination: input.destination } : {}),
        confirm: true,
      },
      timeout: 60 * 60 * 1000,
    });
  }

  /** Owner only. Create a saved publish script, or replace the one with `scriptId`. */
  async savePublishScript(input: {
    cwd: string;
    scriptId?: string;
    label: string;
    program: string;
    args: string[];
    desktop: boolean;
  }) {
    this.requireOwnerPublishScripts();
    return this.sendNamespacedCorrelatedSessionRequest<"publish.script.save.response">({
      message: { type: "publish.script.save.request", ...input, confirm: true },
      timeout: 60000,
    });
  }

  async deletePublishScript(input: { cwd: string; scriptId: string }) {
    this.requireOwnerPublishScripts();
    return this.sendNamespacedCorrelatedSessionRequest<"publish.script.delete.response">({
      message: { type: "publish.script.delete.request", ...input, confirm: true },
      timeout: 60000,
    });
  }

  async savePublishVersionStep(input: {
    cwd: string;
    mode: "command" | "default" | "unset";
    program?: string;
    args?: string[];
    credentials?: boolean;
  }) {
    this.requireOwnerPublishScripts();
    return this.sendNamespacedCorrelatedSessionRequest<"publish.script.version_step.response">({
      message: { type: "publish.script.version_step.request", ...input, confirm: true },
      timeout: 60000,
    });
  }

  private requireOwnerPublishScripts(): void {
    // COMPAT(storePublishOwnerScripts): added 2026-11-25, remove the gate after 2027-05-25.
    if (this.lastServerInfoMessage?.features?.storePublishOwnerScripts !== true)
      throw new Error("Update Amble on this computer to create publish scripts.");
  }

  async runPublishScript(input: { cwd: string; scriptId: string }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.script.run.response">({
      message: {
        type: "publish.script.run.request",
        cwd: input.cwd,
        scriptId: input.scriptId,
        confirm: true,
      },
      timeout: 30 * 60 * 1000,
    });
  }

  async runStoreAction(input: {
    cwd: string;
    target: import("@getpaseo/protocol/store-submission").StoreTarget;
    actionId: import("@getpaseo/protocol/store-submission").FastlaneActionId;
    parameters?: import("@getpaseo/protocol/store-submission").FastlaneActionParameters;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.store.action.response">({
      message: {
        type: "publish.store.action.request",
        cwd: input.cwd,
        target: input.target,
        actionId: input.actionId,
        ...(input.parameters ? { parameters: input.parameters } : {}),
        confirm: true,
      },
      timeout: 30 * 60 * 1000,
    });
  }

  async runStoreRelease(input: {
    cwd: string;
    platform: "ios" | "android";
    sourceChoice: Extract<
      SessionInboundMessage,
      { type: "publish.store.release.request" }
    >["sourceChoice"];
    branch?: string;
    androidRelease?: import("@getpaseo/protocol/store-submission").AndroidRelease;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.store.release.response">({
      message: {
        type: "publish.store.release.request",
        cwd: input.cwd,
        platform: input.platform,
        sourceChoice: input.sourceChoice,
        ...(input.branch ? { branch: input.branch } : {}),
        ...(input.androidRelease ? { androidRelease: input.androidRelease } : {}),
        confirm: true,
      },
      timeout: 30 * 60 * 1000,
    });
  }

  async runWebRelease(input: {
    cwd: string;
    provider: import("@getpaseo/protocol/store-submission").WebProvider;
    useCliConnection?: true;
  }) {
    if (
      input.useCliConnection &&
      this.lastServerInfoMessage?.features?.storePublishWebConnections !== true
    ) {
      throw new Error("WEB_CLI_ACCOUNT_HOST_UNSUPPORTED");
    }
    return this.sendNamespacedCorrelatedSessionRequest<"publish.web.run.response">({
      message: {
        type: "publish.web.run.request",
        ...input,
        confirm: true,
      },
      timeout: 60 * 60 * 1000,
    });
  }

  async saveStoreAppIdentity(input: {
    cwd: string;
    platform: "ios" | "android";
    identifier: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.store.identity.response">({
      message: {
        type: "publish.store.identity.request",
        cwd: input.cwd,
        platform: input.platform,
        identifier: input.identifier,
      },
      timeout: 30000,
    });
  }

  async saveStoreCredential(input: {
    cwd: string;
    platform: "ios" | "android";
    credential: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.store.credential.response">({
      message: {
        type: "publish.store.credential.request",
        cwd: input.cwd,
        platform: input.platform,
        credential: input.credential,
      },
      timeout: 30000,
    });
  }

  async saveStoreSigningCredential(input: {
    cwd: string;
    kind: import("@getpaseo/protocol/store-submission").StoreSigningCredentialRequest["kind"];
    credential: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.store.signing_credential.response">(
      {
        message: {
          type: "publish.store.signing_credential.request",
          cwd: input.cwd,
          kind: input.kind,
          credential: input.credential,
        },
        timeout: 30000,
      },
    );
  }

  async saveWebToken(input: {
    cwd: string;
    provider: import("@getpaseo/protocol/store-submission").WebProvider;
    token: string;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.web.token.response">({
      message: {
        type: "publish.web.token.request",
        cwd: input.cwd,
        provider: input.provider,
        token: input.token,
      },
      timeout: 30000,
    });
  }

  sendDesktopInput(sessionId: string, instructions: DesktopInstructions): void {
    this.sendSessionMessageStrict({
      type: "stream.desktop.input.request",
      sessionId,
      instructions,
    });
  }

  sendDesktopNativeInput(sessionId: string, event: StreamInputEvent): void {
    this.sendSessionMessageStrict({
      type: "stream.desktop.native-input.request",
      sessionId,
      event,
    });
  }

  sendDesktopSignal(sessionId: string, signal: StreamSignal): void {
    this.sendSessionMessageStrict({ type: "stream.desktop.signal.request", sessionId, signal });
  }

  sendHostLockState(params: { locked: boolean; observedAt?: number }): void {
    this.sendSessionMessage({
      type: "host_lock_state",
      locked: params.locked,
      ...(params.observedAt !== undefined ? { observedAt: params.observedAt } : {}),
    });
  }

  /** Local desktop preview RTC engine, through the authenticated daemon session. */
  sendPreviewRtcEngineMessage(
    message:
      | PreviewRtcEngineHostMessage
      | RenderedPreviewEngineHostMessage
      | NativeVideoEngineHostMessage,
  ): void {
    this.sendSessionMessage(message);
  }

  /**
   * Remote-desktop host-engine bridge. The desktop renderer relays
   * `stream.engine.*` between this authenticated daemon session and the
   * Electron main process, which owns capture and input. The daemon admits the
   * registration only from a local owner session.
   */
  sendStreamEngineMessage(message: StreamEngineHostMessage): void {
    this.sendSessionMessage(message);
  }

  /**
   * Sends one control input event. The host re-checks the session's control
   * grant on every event; a view session is refused server-side. Returns
   * whether the host accepted it.
   */
  async sendStreamInput(sessionId: string, event: StreamInputEvent): Promise<boolean> {
    const payload =
      await this.sendNamespacedCorrelatedSessionRequest<"stream.session.input.response">({
        message: { type: "stream.session.input.request", sessionId, event },
      });
    return payload.result.status === "accepted";
  }

  /** Sends one viewer WebRTC signal. Returns whether the daemon routed it. */
  async sendStreamSignal(sessionId: string, signal: StreamSignal): Promise<boolean> {
    const payload =
      await this.sendNamespacedCorrelatedSessionRequest<"stream.session.signal.response">({
        message: { type: "stream.session.signal.request", sessionId, signal },
      });
    return payload.accepted;
  }

  async setupWebProvider(input: {
    cwd: string;
    provider: import("@getpaseo/protocol/store-submission").WebProvider;
    action: "login" | "link" | "cancel";
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.web.setup.response">({
      message: { type: "publish.web.setup.request", ...input, confirm: true },
      timeout: 30000,
    });
  }

  async stopDesktopSession(
    sessionId: string,
  ): Promise<CorrelatedResponsePayload<"stream.desktop.stop.response">> {
    this.desktopBitrateSessions.delete(sessionId);
    return this.sendNamespacedCorrelatedSessionRequest<"stream.desktop.stop.response">({
      message: { type: "stream.desktop.stop.request", sessionId },
    });
  }

  async stopStreamSession(
    sessionId: string,
  ): Promise<CorrelatedResponsePayload<"stream.session.stop.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"stream.session.stop.response">({
      message: { type: "stream.session.stop.request", sessionId },
    });
  }

  supportsFileDownloads(): boolean {
    return this.lastServerInfoMessage?.features?.fileDownloadTransport === true;
  }

  supportsFileTransfer(): boolean {
    return this.lastServerInfoMessage?.features?.fileTransfer === true;
  }

  async commitFileTransfer(input: {
    uploadId: string;
    fileName: string;
    size: number;
    sha256: string;
    requestId?: string;
  }): Promise<FileTransferCommitResponse["payload"]> {
    if (!this.supportsFileTransfer()) throw new Error("FILE_TRANSFER_HOST_UPDATE_REQUIRED");
    const requestId = input.requestId ?? this.createRequestId();
    return this.sendCorrelatedSessionRequest({
      requestId,
      message: {
        type: "file.transfer.commit.request",
        uploadId: input.uploadId,
        fileName: input.fileName,
        size: input.size,
        sha256: input.sha256,
        requestId,
      },
      responseType: "file.transfer.commit.response",
    });
  }

  supportsFileMedia(): boolean {
    return this.lastServerInfoMessage?.features?.fileMediaTransport === true;
  }

  async requestVideoThumbnail(target: {
    cwd: string;
    path: string;
    uploadPath?: string;
  }): Promise<FileDownloadTokenPayload> {
    if (this.lastServerInfoMessage?.features?.videoThumbnails !== true)
      throw new Error("DOWNLOAD_HOST_UPDATE_REQUIRED");
    return this.sendCorrelatedSessionRequest({
      message: { type: "file_download_token_request", ...target, thumbnail: true },
      responseType: "file_download_token_response",
    });
  }

  /**
   * Hide or show this computer's own screen for the person controlling it. Only meaningful when the
   * host advertised `privacyCurtain`; an older host answers with an error, which callers treat as
   * not offered. `status` reads whether the cover is still up.
   */
  async setDesktopPrivacyCurtain(input: {
    sessionId: string;
    action: "engage" | "release" | "status";
  }): Promise<CorrelatedResponsePayload<"stream.desktop.privacy-curtain.response">> {
    return this.sendNamespacedCorrelatedSessionRequest<"stream.desktop.privacy-curtain.response">({
      message: {
        type: "stream.desktop.privacy-curtain.request",
        sessionId: input.sessionId,
        action: input.action,
      },
    });
  }

  /** A negotiated native session only. Returned effective values are sender ceilings. */
  async updateDesktopBitrate(input: {
    sessionId: string;
    maxBitrateKbps: number | null;
  }): Promise<CorrelatedResponsePayload<"stream.desktop.bitrate.response">> {
    const { sessionId, maxBitrateKbps } = input;
    if (
      maxBitrateKbps !== null &&
      (!Number.isInteger(maxBitrateKbps) || maxBitrateKbps < 1_000 || maxBitrateKbps > 50_000)
    )
      throw new Error("STREAM_UNAVAILABLE");
    const transport = this.transport;
    const fresh = () =>
      Boolean(transport) &&
      this.transport === transport &&
      this.connectionState.status === "connected" &&
      this.desktopBitrateSessions.get(sessionId) === transport;
    if (!fresh()) throw new DaemonConnectionError("STREAM_UNAVAILABLE");
    const current = this.desktopBitrateUpdates.get(sessionId);
    if (!current && this.desktopBitrateUpdates.size >= 8) throw new Error("STREAM_UNAVAILABLE");
    return new Promise((resolve, reject) => {
      const job: DesktopBitrateJob = { maxBitrateKbps, resolve, reject };
      if (current) {
        current.queued?.resolve({
          requestId: "coalesced",
          result: { status: "denied", code: "STREAM_UNAVAILABLE", reason: "busy" },
        });
        current.queued = job;
        return;
      }
      const state: DesktopBitrateUpdate = {};
      this.desktopBitrateUpdates.set(sessionId, state);
      const run = async () => {
        let next: typeof job | undefined = job;
        try {
          while (next) {
            const active = next;
            if (!fresh()) throw new DaemonConnectionError("STREAM_REVOKED");
            try {
              const response =
                await this.sendNamespacedCorrelatedSessionRequest<"stream.desktop.bitrate.response">(
                  {
                    message: {
                      type: "stream.desktop.bitrate.request",
                      sessionId,
                      maxBitrateKbps: active.maxBitrateKbps,
                    },
                  },
                );
              if (!fresh()) throw new DaemonConnectionError("STREAM_REVOKED");
              active.resolve(response);
              if (response.result.status === "denied" && response.result.reason === "unknown") {
                state.queued?.reject(new Error("STREAM_UNAVAILABLE"));
                state.queued = undefined;
              }
            } catch (error) {
              active.reject(error);
              state.queued?.reject(error);
              state.queued = undefined;
            }
            next = state.queued;
            state.queued = undefined;
          }
        } catch (error) {
          next?.reject(error);
          state.queued?.reject(error);
        } finally {
          this.desktopBitrateUpdates.delete(sessionId);
        }
      };
      void run();
    });
  }

  /** Uses the existing authorized list RPC; old hosts omit verification results. */
  async verifyWorkspaceScripts(
    workspaceId: string,
    requestId?: string,
  ): Promise<
    Extract<SessionOutboundMessage, { type: "workspace.script.list.response" }>["payload"]
  > {
    return this.sendCorrelatedSessionRequest({
      requestId,
      message: { type: "workspace.script.list.request", workspaceId, verifyPreview: true },
      responseType: "workspace.script.list.response",
    });
  }

  /** COMPAT(viewerAppSelection): old hosts retain their existing invitation targets. */
  async viewerApp(
    input: ViewerAppOperation,
    requestId?: string,
  ): Promise<ViewerAppResponse["payload"]> {
    if (this.lastServerInfoMessage?.features?.viewerAppSelection !== true)
      throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
    if (
      input.includeBuildVersions &&
      this.lastServerInfoMessage?.features?.viewerAppBuildVersions !== true
    )
      throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
    return this.sendCorrelatedSessionRequest({
      requestId,
      message: { ...input, type: "preview.viewer-app.request" },
      responseType: "preview.viewer-app.response",
      selectPayload: (payload) =>
        payload.workspaceId === input.workspaceId &&
        payload.targets.every((target) => target.workspaceId === input.workspaceId)
          ? payload
          : null,
    });
  }

  async writeDesktopClipboard(
    sessionId: string,
    text: string,
  ): Promise<CorrelatedResponsePayload<"stream.desktop.clipboard.write.response">> {
    return this.writeDesktopClipboardContent(sessionId, { text });
  }

  /** Text or a PNG (base64). `auto` marks automatic sync so the host can rate limit it. */
  async writeDesktopClipboardContent(
    sessionId: string,
    content: { text: string; png?: undefined } | { png: string; text?: undefined },
    options?: { auto?: boolean },
  ): Promise<CorrelatedResponsePayload<"stream.desktop.clipboard.write.response">> {
    if (
      content.text !== undefined
        ? !isValidNativeClipboardText(content.text)
        : !isValidNativeClipboardPng(content.png)
    )
      throw new Error("STREAM_INPUT_DENIED");
    if (!this.transport || this.connectionState.status !== "connected") {
      throw new DaemonConnectionError("STREAM_UNAVAILABLE");
    }
    return this.sendNamespacedCorrelatedSessionRequest<"stream.desktop.clipboard.write.response">({
      message: {
        type: "stream.desktop.clipboard.write.request",
        sessionId,
        authorized: true,
        ...(content.text !== undefined ? { text: content.text } : { png: content.png }),
        ...(options?.auto ? { auto: true } : {}),
      },
    });
  }

  async writeScreenshotScaffold(input: {
    cwd: string;
    scaffoldId: import("@getpaseo/protocol/store-submission").ScreenshotScaffoldId;
  }) {
    return this.sendNamespacedCorrelatedSessionRequest<"publish.scaffold.write.response">({
      message: {
        type: "publish.scaffold.write.request",
        cwd: input.cwd,
        scaffoldId: input.scaffoldId,
        confirm: true,
      },
      timeout: 30000,
    });
  }

  readonly nativePreview = {
    control: (
      input: Omit<
        import("@getpaseo/protocol/native-preview-control").NativePreviewControlRequest,
        "type" | "requestId"
      >,
    ) =>
      this.sendNamespacedCorrelatedSessionRequest<"native.preview.control.response">({
        message: { type: "native.preview.control.request", ...input },
        // A fresh start may inspect first. Give bounded toolchain inspection
        // time to finish without changing the short status/setup RPC deadline.
        timeout: input.action.kind === "inspect" || input.action.kind === "start" ? 120000 : 30000,
      }),
  };

  protected requireServiceConnectionsSupport(): void {
    // COMPAT(serviceConnections): added in v0.1.10; retain through 2027-10-31
    // and while supported older hosts omit server_info.features.serviceConnections.
    if (this.getLastServerInfoMessage()?.features?.serviceConnections !== true) {
      throw new Error("SERVICE_CONNECTIONS_UNAVAILABLE: Update the host to manage Connections.");
    }
  }

  protected remoteTagResponseMatches(
    workspaceId: string,
    operation: Extract<
      import("@getpaseo/protocol/git-tools").GitToolsOperation,
      { kind: "remoteTagProtectionSet" | "remoteTagDeleteReviewed" }
    >,
    guard: { expectedHead: string | null; expectedState: string },
    payload: {
      outcome: "completed" | "conflicts";
      snapshot: import("@getpaseo/protocol/git-tools").GitToolsSnapshot;
    },
    result:
      | import("@getpaseo/protocol/git-tools").GitToolsRemoteTagProtectionResult
      | import("@getpaseo/protocol/git-tools").GitToolsRemoteTagDeletionResult,
  ) {
    return (
      payload.outcome === "completed" &&
      payload.snapshot.head === guard.expectedHead &&
      payload.snapshot.stateToken === guard.expectedState &&
      result.workspaceId === workspaceId &&
      result.projectId === operation.projectId &&
      result.remote === operation.remote &&
      result.ref === operation.ref &&
      result.destinationIdentity === operation.destinationIdentity
    );
  }

  protected validateRemoteTagResponse(
    workspaceId: string,
    operation: import("@getpaseo/protocol/git-tools").GitToolsOperation,
    guard: { expectedHead: string | null; expectedState: string },
    payload: {
      snapshot: import("@getpaseo/protocol/git-tools").GitToolsSnapshot;
      outcome: "completed" | "conflicts";
      remoteTagProtection?: unknown;
      remoteTagDeletion?: unknown;
    },
  ) {
    if (operation.kind !== "remoteTagProtectionSet" && payload.remoteTagProtection !== undefined)
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    if (operation.kind !== "remoteTagDeleteReviewed" && payload.remoteTagDeletion !== undefined)
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    if (operation.kind !== "remoteTagProtectionSet" && operation.kind !== "remoteTagDeleteReviewed")
      return {};
    const parsed =
      operation.kind === "remoteTagProtectionSet"
        ? GitToolsRemoteTagProtectionResultSchema.safeParse(payload.remoteTagProtection)
        : GitToolsRemoteTagDeletionResultSchema.safeParse(payload.remoteTagDeletion);
    if (
      !parsed.success ||
      !this.remoteTagResponseMatches(workspaceId, operation, guard, payload, parsed.data)
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    if (operation.kind === "remoteTagProtectionSet") {
      if (
        parsed.data.purpose !== "remote-tag-protection" ||
        parsed.data.remoteOid !== operation.remoteOid ||
        parsed.data.status !== operation.status ||
        parsed.data.revision === operation.expectedRevision
      )
        throw new Error("GIT_TOOLS_INVALID_RESPONSE");
      return { remoteTagProtection: parsed.data };
    }
    if (
      parsed.data.purpose !== "remote-tag-deletion" ||
      parsed.data.selectedRemoteOid !== operation.remoteOid ||
      parsed.data.revision !== operation.policyRevision
    )
      throw new Error("GIT_TOOLS_INVALID_RESPONSE");
    return { remoteTagDeletion: parsed.data };
  }
}
