// Amble-owned agent runtime RPCs for the daemon client.
// DaemonClient extends this class.
import { assertHostAnswered } from "./host-answered.js";
import {
  ManagerInputSchema,
  ManagerResultSchema,
  type ManagerInput,
  type ManagerResult,
} from "@getpaseo/protocol/manager";
import {
  ManagerPeerManagementInputSchema,
  ManagerPeerManagementResultSchema,
  type ManagerPeerManagementInput,
  type ManagerPeerManagementResult,
} from "@getpaseo/protocol/manager-peer-management";
import type { BotLiveVoice } from "@getpaseo/protocol/bot-live-voice";
import type { UsageResetAvailability, UsageResetOutcome } from "@getpaseo/protocol/usage-resets";
import type {
  AgentSkillCatalogDetail,
  AgentSkillCatalogItem,
  AgentSkillSelection,
  PluginListItem,
} from "@getpaseo/protocol/messages";
import {
  SessionInboundMessageSchema,
  type ServerInfoStatusPayload,
} from "@getpaseo/protocol/messages";
import type {
  AgentResolveUsageReportPayload,
  CancelScheduleRunOptions,
  ScheduleCancelRunPayload,
  SetVoiceModePayload,
} from "../../daemon-client.js";
import { AgentProviderContinuationError } from "./agent-errors.js";
import { AmbleClientChatExtrasRpc } from "./rpc-chat-extras.js";

// COMPAT(usageAgentScope): added with ADR-0058, remove after 2027-04-30. The
// protocol beta is assigned at integration; beta.107 is claimed by a branch
// still in flight.
// Without it a host ignores agentId and answers with every report, so a client must
// keep resolving the report id itself. See ADR-0058.
export function supportsUsageAgentScope(features: ServerInfoStatusPayload["features"]): boolean {
  return features?.usageAgentScope === true;
}

export abstract class AmbleClientRpc extends AmbleClientChatExtrasRpc {
  registerPushToken(
    token: string,
    preferences?: import("@getpaseo/protocol/notification-preferences").NotificationPreferences,
    delivery?: {
      notificationMode?: import("@getpaseo/protocol/agent-attention-notification").NotificationMode;
      workspaceNotificationMutes?: import("@getpaseo/protocol/workspace-notifications").WorkspaceNotificationMutes;
      appBadge?: import("@getpaseo/protocol/app-badge").PushAppBadge;
    },
  ): void {
    this.sendSessionMessage({
      type: "register_push_token",
      token,
      ...(preferences !== undefined ? { preferences } : {}),
      notificationMode: delivery?.notificationMode,
      workspaceNotificationMutes: delivery?.workspaceNotificationMutes,
      ...(delivery?.appBadge ? { appBadge: delivery.appBadge } : {}),
    });
  }

  /** Manager mutations retain the caller's request identity across uncertain retries. */
  async manager(input: ManagerInput, requestId?: string): Promise<ManagerResult> {
    if (this.lastServerInfoMessage?.features?.manager?.version !== 1) {
      return {
        ok: false,
        code: "MANAGER_UNAVAILABLE",
        message: "Manager is unavailable on this computer.",
        uncertain: false,
      };
    }
    const payload = await this.sendNamespacedCorrelatedSessionRequest<"manager.response">({
      requestId,
      message: { type: "manager.request", input: ManagerInputSchema.parse(input) },
    });
    return ManagerResultSchema.parse(payload.result);
  }

  /** Native pairing/enrollment administration. Host authority remains mandatory. */
  async managerPeer(
    input: ManagerPeerManagementInput,
    requestId?: string,
  ): Promise<ManagerPeerManagementResult> {
    if (this.lastServerInfoMessage?.features?.managerPeer?.version !== 1)
      return { kind: "denied", code: "MANAGER_PEER_UNAVAILABLE" };
    const payload = await this.sendNamespacedCorrelatedSessionRequest<"manager.peer.response">({
      requestId,
      message: {
        type: "manager.peer.request",
        input: ManagerPeerManagementInputSchema.parse(input),
      },
    });
    return ManagerPeerManagementResultSchema.parse(payload.result);
  }

  /** Source-host admission only. Older V1 hosts retain their existing behavior. */
  async checkCrossHostToolAccess(): Promise<void> {
    if (this.lastServerInfoMessage?.features?.crossHostToolAccess !== true) return;
    const result = await this.sendCorrelatedSessionRequest({
      message: { type: "cross.host.tools.access.request" },
      responseType: "cross.host.tools.access.response",
    });
    if (!result.allowed) throw new Error("CROSS_HOST_PAID_REQUIRED");
  }

  /** Frees an idle chat's provider runtime; the saved conversation resumes on the next prompt. */
  async unloadAgent(agentId: string): Promise<{ unloaded: boolean }> {
    const payload = await this.sendNamespacedCorrelatedSessionRequest<"agent.unload.response">({
      message: { type: "agent.unload.request", agentId },
    });
    if (!payload.accepted) {
      throw new Error(payload.error ?? "unloadAgent rejected");
    }
    return { unloaded: payload.unloaded };
  }

  /**
   * Continues this chat on another provider: same agent ID, timeline, title and workspace, new
   * native session seeded from the timeline. The history is sent to the target provider, so the
   * caller must have the person's consent for that provider first. A host that does not
   * advertise `server_info.features.providerContinuation` rejects before anything is sent.
   */
  async continueAgentOnProvider(
    agentId: string,
    target: { provider: string; model?: string },
  ): Promise<{ provider: string }> {
    // COMPAT(providerContinuation): added in Amble v0.2.x staging; retain through 2027-11-06
    // and while supported older hosts omit server_info.features.providerContinuation.
    assertHostAnswered(this.getLastServerInfoMessage());
    if (this.getLastServerInfoMessage()?.features?.providerContinuation !== true) {
      throw new AgentProviderContinuationError(
        "PROVIDER_CONTINUATION_UNAVAILABLE: Update the host to continue a chat on another provider.",
        "PROVIDER_CONTINUATION_UNAVAILABLE",
      );
    }
    const payload =
      await this.sendNamespacedCorrelatedSessionRequest<"agent.provider.continue.response">({
        message: {
          type: "agent.provider.continue.request",
          agentId,
          provider: target.provider,
          ...(target.model ? { model: target.model } : {}),
        },
      });
    if (!payload.accepted) {
      throw new AgentProviderContinuationError(
        payload.error ?? "continueAgentOnProvider rejected",
        payload.code,
      );
    }
    return { provider: payload.provider ?? target.provider };
  }

  async previewRewindAgent(agentId: string, messageId: string, mode: "files" | "both") {
    if (this.getLastServerInfoMessage()?.features?.safeRewindPreview !== true) {
      throw new Error(
        "REWIND_PREVIEW_UNSUPPORTED: Nothing was restored. Update Amble on the connected computer to restore files, or restore the conversation only.",
      );
    }
    const requestId = this.createRequestId();
    const message = SessionInboundMessageSchema.parse({
      type: "agent.rewind.preview.request",
      requestId,
      agentId,
      messageId,
      mode,
    });
    const payload = await this.sendRequest({
      requestId,
      message,
      options: { skipQueue: true },
      select: (msg) =>
        msg.type === "agent.rewind.preview.response" && msg.payload.requestId === requestId
          ? msg.payload
          : null,
    });
    if (!payload.preview) throw new Error(payload.error ?? "REWIND_PREVIEW_UNAVAILABLE");
    return payload.preview;
  }

  async setVoiceMode(
    enabled: boolean,
    agentId?: string,
    voice?: BotLiveVoice,
  ): Promise<SetVoiceModePayload> {
    const requestId = this.createRequestId();
    // Only a host that advertises the feature is sent the field; any other speaks its own voice.
    const sendVoice =
      voice !== undefined && this.lastServerInfoMessage?.features?.botLiveVoice === true;
    const message = SessionInboundMessageSchema.parse({
      type: "set_voice_mode",
      enabled,
      ...(agentId ? { agentId } : {}),
      ...(sendVoice ? { voice } : {}),
      requestId,
    });
    const response = await this.sendRequest({
      requestId,
      message,
      select: (msg) => {
        if (msg.type !== "set_voice_mode_response") {
          return null;
        }
        if (msg.payload.requestId !== requestId) {
          return null;
        }
        return msg.payload;
      },
    });
    if (!response.accepted) {
      const codeSuffix =
        typeof response.reasonCode === "string" && response.reasonCode.trim().length > 0
          ? ` (${response.reasonCode})`
          : "";
      throw new Error((response.error ?? "Failed to set voice mode") + codeSuffix);
    }
    return response;
  }

  async readUsageReset(options: {
    reportId: string;
  }): Promise<{ availability: UsageResetAvailability }> {
    return this.sendNamespacedCorrelatedSessionRequest({
      message: { type: "usage.reset.read.request", ...options },
      timeout: 60_000,
    });
  }

  async consumeUsageReset(options: {
    reportId: string;
    idempotencyKey: string;
  }): Promise<{ outcome: UsageResetOutcome }> {
    return this.sendNamespacedCorrelatedSessionRequest({
      message: { type: "usage.reset.consume.request", ...options },
      timeout: 90_000,
    });
  }

  // COMPAT(agentResolveUsageReport): shipped in 0.9.7-beta.55, remove after 2027-04-30.
  // Reached only through getAgentUsageReport on a host without usageAgentScope.
  async resolveAgentUsageReport(options: {
    agentId: string;
    requestId?: string;
  }): Promise<AgentResolveUsageReportPayload> {
    return this.sendNamespacedCorrelatedSessionRequest({
      requestId: options.requestId,
      message: { type: "agent.resolve_usage_report.request", agentId: options.agentId },
    });
  }

  async readAgentSkillCatalogEntry(
    id: string,
    projectId?: string,
  ): Promise<AgentSkillCatalogDetail | null> {
    const requestId = this.createRequestId();
    const response = await this.sendCorrelatedSessionRequest({
      message: {
        type: "agent.skills.catalog.read.request",
        requestId,
        id,
        ...(projectId ? { projectId } : {}),
      },
      responseType: "agent.skills.catalog.read.response",
    });
    return response.detail;
  }

  async saveAgentSkillCatalogEntry(
    id: string,
    content: string,
    expectedRevision: string,
    projectId?: string,
  ): Promise<{ status: "saved" | "conflict"; detail: AgentSkillCatalogDetail | null }> {
    const requestId = this.createRequestId();
    return this.sendCorrelatedSessionRequest({
      message: {
        type: "agent.skills.catalog.save.request",
        requestId,
        id,
        content,
        expectedRevision,
        ...(projectId ? { projectId } : {}),
      },
      responseType: "agent.skills.catalog.save.response",
    });
  }

  async listAgentSkillLibrary(): Promise<AgentSkillCatalogItem[]> {
    const requestId = this.createRequestId();
    const response = await this.sendCorrelatedSessionRequest({
      message: { type: "agent.skills.catalog.list.request", requestId, includeLibrary: true },
      responseType: "agent.skills.catalog.list.response",
    });
    return response.items;
  }

  async installAgentSkillLibraryEntry(
    id: string,
  ): Promise<{ status: "installed" | "conflict"; detail: AgentSkillCatalogDetail | null }> {
    const requestId = this.createRequestId();
    return this.sendCorrelatedSessionRequest({
      message: { type: "agent.skills.catalog.install.request", requestId, id },
      responseType: "agent.skills.catalog.install.response",
    });
  }

  async installAllAgentSkillLibrary(): Promise<{
    installed: number;
    added: number;
    conflicts: string[];
  }> {
    const requestId = this.createRequestId();
    return this.sendCorrelatedSessionRequest({
      message: { type: "agent.skills.catalog.install_all.request", requestId },
      responseType: "agent.skills.catalog.install_all.response",
    });
  }

  async removeAgentSkillCatalogEntry(
    id: string,
    expectedRevision: string,
    projectId?: string,
  ): Promise<{ status: "removed" | "conflict"; detail: AgentSkillCatalogDetail | null }> {
    const requestId = this.createRequestId();
    return this.sendCorrelatedSessionRequest({
      message: {
        type: "agent.skills.catalog.remove.request",
        requestId,
        id,
        expectedRevision,
        ...(projectId ? { projectId } : {}),
      },
      responseType: "agent.skills.catalog.remove.response",
    });
  }

  async discoverCliAgents(workspaceId: string) {
    const requestId = this.createRequestId();
    return this.sendCorrelatedSessionRequest({
      message: { type: "cli-agents.discover.request", requestId, workspaceId },
      responseType: "cli-agents.discover.response",
    });
  }

  async findCliTools(command?: string) {
    const requestId = this.createRequestId();
    const response = await this.sendCorrelatedSessionRequest({
      message: {
        type: "cli-agents.find-tools.request",
        requestId,
        ...(command ? { command } : {}),
      },
      responseType: "cli-agents.find-tools.response",
    });
    return response.tools;
  }

  async importLegacyAgentSkillsSelection(
    selection: AgentSkillSelection,
  ): Promise<{ imported: boolean; selection: AgentSkillSelection }> {
    const requestId = this.createRequestId();
    return this.sendCorrelatedSessionRequest({
      message: { type: "agent.skills.import_legacy_selection.request", requestId, selection },
      responseType: "agent.skills.import_legacy_selection.response",
    });
  }

  /**
   * Ask the host to download, verify, install and enable one official add-on release.
   * The host revalidates the URLs and checksum; the client only names the exact asset.
   */
  async installPluginAddon(input: {
    id: string;
    version: string;
    url: string;
    checksumsUrl: string;
    sha256: string;
  }): Promise<PluginListItem> {
    const requestId = this.createRequestId();
    // COMPAT(pluginAddonDownload): added in v0.2.0; remove after 2027-11-02 once the daemon floor supports it.
    if (this.getLastServerInfoMessage()?.features?.pluginAddonDownload !== true) {
      throw new Error("Update the host to download add-ons from Amble.");
    }
    const payload = await this.sendCorrelatedSessionRequest({
      requestId,
      message: { type: "plugin.addon.install.request", requestId, ...input },
      responseType: "plugin.addon.install.response",
      timeout: 5 * 60 * 1000,
    });
    return payload.plugin;
  }

  /**
   * Request cancellation of this captured run once, on the current connection.
   * "settled" means that run ended; it does not prove interruption caused the end
   * or that its saved schedule row committed. Inspect after an unknown outcome.
   */
  async scheduleCancelRun(options: CancelScheduleRunOptions): Promise<ScheduleCancelRunPayload> {
    const { requestId, scheduleId, runId } = options;
    const transport = this.transport;
    const connection = this.connectionState;
    if (
      !transport ||
      connection.status !== "connected" ||
      this.lastServerInfoMessage?.features?.scheduleRunCancellation !== true
    ) {
      throw new Error("SCHEDULE_RUN_CANCEL_UNAVAILABLE");
    }
    const isCurrent = () =>
      this.transport === transport &&
      this.connectionState === connection &&
      this.lastServerInfoMessage?.features?.scheduleRunCancellation === true;
    const payload = await this.sendCorrelatedSessionRequest({
      requestId,
      message: {
        type: "schedule/cancel-run",
        scheduleId,
        runId,
      },
      responseType: "schedule/cancel-run/response",
      selectPayload: (response) =>
        isCurrent() && response.scheduleId === scheduleId && response.runId === runId
          ? response
          : null,
    });
    if (!isCurrent()) {
      throw new Error("SCHEDULE_RUN_CANCEL_CONNECTION_CHANGED");
    }
    if (payload.error !== null) {
      throw new Error("SCHEDULE_RUN_CANCEL_UNAVAILABLE");
    }
    return payload;
  }
}
