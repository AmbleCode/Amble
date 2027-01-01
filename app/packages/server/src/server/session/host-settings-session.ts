import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import { handleAgentProtectionsRequest } from "../../features/safety/agent-protections/index.js";
import { handleSandboxToolsRequest } from "../../features/safety/sandbox-tools/settings.js";
import { handleDangerousCommandPolicyRequest } from "../../features/safety/dangerous-commands/index.js";
import { handleToolApprovalRulesRequest } from "../../features/safety/tool-approval-rules/index.js";
import {
  applyMcpRegistryWrite,
  summarizeMcpRegistry,
} from "../../features/mcp/mcp-servers/index.js";
import {
  listIntegrationConnections,
  removeIntegrationConnection,
  saveIntegrationConnection,
} from "../../features/connections/integration-context/index.js";
import { CONNECTIONS_PLAN_REQUIRED } from "../../features/connections/plan/index.js";
import type { McpOauthService, McpOauthStatus } from "../../features/mcp/mcp-oauth/index.js";
import {
  ConnectorsError,
  connectorToolsCode,
  type ConnectorsService,
} from "../../features/connections/connectors/index.js";
import type {
  ConnectorAccountSummary,
  ConnectorAgentApp,
  ConnectorToolSummary,
} from "@getpaseo/protocol/connectors";
import { CONNECTOR_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import type { DaemonConfigStore } from "../daemon-config-store.js";
import type { SpeechSettingsService } from "../speech/speech-settings-service.js";

type HostSettingsMessage = Extract<
  SessionInboundMessage,
  {
    type:
      | "mcp.registry.list.request"
      | "mcp.registry.set.request"
      | "mcp.oauth.manage.request"
      | "connectors.catalog.request"
      | "connectors.account.request"
      | "connectors.composio.request"
      | "connectors.agent_apps.list.request"
      | "connectors.tools.list.request"
      | "connectors.availability.request"
      | "integrations.connection.list.request"
      | "integrations.connection.save.request"
      | "integrations.connection.remove.request"
      | "notifications.ntfy.get.request"
      | "notifications.ntfy.update.request"
      | "dangerous.commands.get_policy.request"
      | "dangerous.commands.set_policy.request"
      | "approval.rules.request"
      | "sandbox.tools.get.request"
      | "sandbox.tools.set.request"
      | "agent.protections.get.request"
      | "agent.protections.set.request"
      | "speech.settings.get.request"
      | "speech.settings.update.request"
      | "speech.local_models.list.request"
      | "speech.local_models.download.request"
      | "speech.local_models.delete.request"
      | "speech.synthesize.request"
      | "speech.watch_runtime.status.request"
      | "speech.watch_runtime.install.request"
      | "speech.watch_runtime.remove.request";
  }
>;

export interface HostSettingsSessionOptions {
  paseoHome: string;
  /** Whether the plan lets this computer connect a new app. */
  connectionsIncluded?: () => boolean;
  daemonConfigStore: Pick<DaemonConfigStore, "get" | "patch" | "patchSync">;
  speechSettings?: SpeechSettingsService;
  /** Daemon-wide remote MCP sign-in (ADR-0150). Absent: the feature is not advertised. */
  mcpOauth?: McpOauthService;
  /** Owner-only connector catalogue (ADR-0161). Absent: the feature is not advertised. */
  connectors?: ConnectorsService;
  emit(message: SessionOutboundMessage): void;
  /** Live owner authority (computer management); rechecked for every request. */
  canManage(): boolean;
}

/**
 * Host settings that are not agent config: MCP registry, integration connections, speech and the
 * retired ntfy request. Operation authorization already ran; the owner's authority is rechecked
 * here because a revoked principal must not change settings on a still-open socket.
 */
export class HostSettingsSession {
  constructor(private readonly options: HostSettingsSessionOptions) {}

  /** True when this session may read and edit host speech settings and local models. */
  allowsSpeechSettings(): boolean {
    return !!this.options.speechSettings && this.options.canManage();
  }

  static handles(type: string): boolean {
    return HANDLED.has(type);
  }

  // eslint-disable-next-line complexity -- flat dispatch over host-settings message types; every case returns.
  async handle(msg: HostSettingsMessage): Promise<void> {
    switch (msg.type) {
      case "mcp.registry.list.request":
      case "mcp.oauth.manage.request":
        await this.handleMcp(msg);
        return;
      case "mcp.registry.set.request":
        if (this.denied(msg, "MCP server settings require computer management access.")) return;
        this.setMcpRegistry(msg);
        return;
      case "connectors.catalog.request":
      case "connectors.account.request":
      case "connectors.composio.request":
      case "connectors.agent_apps.list.request":
      case "connectors.tools.list.request":
      case "connectors.availability.request":
        if (this.denied(msg, "Connectors require computer management access.")) return;
        await this.handleConnectors(msg);
        return;
      case "integrations.connection.list.request":
      case "integrations.connection.save.request":
      case "integrations.connection.remove.request":
        if (this.denied(msg, "Integration connections require computer management access.")) return;
        this.handleIntegrationConnection(msg);
        return;
      case "notifications.ntfy.get.request":
      case "notifications.ntfy.update.request":
        this.replyRetiredNtfy(msg);
        return;
      case "dangerous.commands.get_policy.request":
      case "dangerous.commands.set_policy.request":
        await this.handleDangerousCommandPolicy(msg);
        return;
      case "approval.rules.request":
        await handleToolApprovalRulesRequest(msg, {
          home: this.options.paseoHome,
          canManage: () => this.options.canManage(),
          emit: this.options.emit,
        });
        return;
      case "sandbox.tools.get.request":
      case "sandbox.tools.set.request":
        await handleSandboxToolsRequest(msg, {
          home: this.options.paseoHome,
          canManage: () => this.options.canManage(),
          emit: this.options.emit,
        });
        return;
      case "agent.protections.get.request":
      case "agent.protections.set.request":
        await handleAgentProtectionsRequest(msg, {
          home: this.options.paseoHome,
          canManage: () => this.options.canManage(),
          emit: this.options.emit,
        });
        return;
      case "speech.settings.get.request":
      case "speech.settings.update.request":
      case "speech.local_models.list.request":
      case "speech.local_models.download.request":
      case "speech.local_models.delete.request":
      case "speech.synthesize.request":
      case "speech.watch_runtime.status.request":
      case "speech.watch_runtime.install.request":
      case "speech.watch_runtime.remove.request":
        await this.handleSpeech(msg);
        return;
    }
  }

  /** COMPAT: parse and authorize for older clients; the delivery feature is retired. */
  private replyRetiredNtfy(
    msg: Extract<HostSettingsMessage, { type: `notifications.ntfy.${string}` }>,
  ) {
    const allowed = this.options.canManage();
    this.options.emit({
      type: "rpc_error",
      payload: {
        requestId: msg.requestId,
        requestType: msg.type,
        code: allowed ? "ntfy_notifications_unavailable" : "permission_denied",
        error: allowed
          ? "ntfy delivery is no longer available in Amble."
          : "Notification settings require computer management access.",
      },
    });
  }

  private denied(msg: { requestId: string; type: string }, error: string): boolean {
    if (this.options.canManage()) return false;
    this.options.emit({
      type: "rpc_error",
      payload: {
        requestId: msg.requestId,
        requestType: msg.type,
        code: "permission_denied",
        error,
      },
    });
    return true;
  }

  private async handleSpeech(
    msg: Extract<HostSettingsMessage, { type: `speech.${string}` }>,
  ): Promise<void> {
    const { speechSettings } = this.options;
    if (!speechSettings || !this.allowsSpeechSettings()) {
      this.options.emit({
        type: "rpc_error",
        payload: {
          requestId: msg.requestId,
          requestType: msg.type,
          code: "permission_denied",
          error: "Voice settings require computer management access.",
        },
      });
      return;
    }
    try {
      this.options.emit(await speechSettings.handle(msg));
    } catch {
      this.options.emit({
        type: "rpc_error",
        payload: {
          requestId: msg.requestId,
          requestType: msg.type,
          code: "invalid_request",
          error: "Voice settings request was not valid.",
        },
      });
    }
  }

  /**
   * Reads or saves the dangerous-command floor mode on this computer. The file's `allowRules` and
   * unknown keys are preserved; an unreadable file or an environment override refuses the write.
   */
  private handleDangerousCommandPolicy(
    msg: Extract<HostSettingsMessage, { type: `dangerous.commands.${string}` }>,
  ): Promise<void> {
    return handleDangerousCommandPolicyRequest(msg, {
      home: this.options.paseoHome,
      canManage: () => this.options.canManage(),
      emit: this.options.emit,
    });
  }

  private handleIntegrationConnection(
    msg: Extract<HostSettingsMessage, { type: `integrations.connection.${string}` }>,
  ): void {
    const { paseoHome, emit } = this.options;
    switch (msg.type) {
      case "integrations.connection.list.request":
        emit({
          type: "integrations.connection.list.response",
          payload: {
            requestId: msg.requestId,
            connections: listIntegrationConnections(
              paseoHome,
              msg.includeAdditionalProviders === true,
              msg.acceptedProviders,
            ),
          },
        });
        return;
      case "integrations.connection.save.request":
        if (this.options.connectionsIncluded?.() === false)
          throw new Error(CONNECTIONS_PLAN_REQUIRED);
        emit({
          type: "integrations.connection.save.response",
          payload: {
            requestId: msg.requestId,
            connection: saveIntegrationConnection({
              paseoHome,
              provider: msg.provider,
              token: msg.token,
            }),
          },
        });
        return;
      case "integrations.connection.remove.request":
        emit({
          type: "integrations.connection.remove.response",
          payload: {
            requestId: msg.requestId,
            connection: removeIntegrationConnection({ paseoHome, provider: msg.provider }),
          },
        });
        return;
    }
  }

  private async handleMcp(
    msg: Extract<
      HostSettingsMessage,
      { type: "mcp.registry.list.request" | "mcp.oauth.manage.request" }
    >,
  ): Promise<void> {
    if (msg.type === "mcp.oauth.manage.request") {
      if (this.denied(msg, "MCP sign-in requires computer management access.")) return;
      await this.manageOauth(msg);
      return;
    }
    if (this.denied(msg, "MCP server settings require computer management access.")) return;
    const registry = this.options.daemonConfigStore.get().mcp?.servers ?? {};
    const oauth = await this.oauthStates(registry);
    this.options.emit({
      type: "mcp.registry.list.response",
      payload: {
        requestId: msg.requestId,
        servers: summarizeMcpRegistry(registry).servers,
        ...(oauth ? { oauth } : {}),
      },
    });
  }

  private async oauthStates(
    registry: Record<string, { type: string; url?: string }>,
  ): Promise<Record<string, McpOauthStatus["state"]> | undefined> {
    const { mcpOauth } = this.options;
    if (!mcpOauth) return undefined;
    const states: Record<string, McpOauthStatus["state"]> = {};
    for (const [name, server] of Object.entries(registry)) {
      if (server.type !== "http" && server.type !== "sse") continue;
      // The saved URL makes a token issued for an earlier URL read as needs sign-in.
      states[name] = (
        await mcpOauth.status(name, server.url).catch(() => ({ state: "failed" as const }))
      ).state;
    }
    return states;
  }

  private async manageOauth(
    msg: Extract<HostSettingsMessage, { type: "mcp.oauth.manage.request" }>,
  ): Promise<void> {
    const { emit, mcpOauth, daemonConfigStore } = this.options;
    const reply = (status: McpOauthStatus) =>
      emit({
        type: "mcp.oauth.manage.response",
        payload: {
          requestId: msg.requestId,
          name: msg.name,
          state: status.state,
          ...(status.state === "connected" && status.expiresAt
            ? { expiresAt: status.expiresAt }
            : {}),
          ...(status.state === "connected" && status.scope ? { scope: status.scope } : {}),
          ...(status.state === "failed" ? { errorCode: status.code } : {}),
        },
      });
    if (!mcpOauth) return reply({ state: "failed", code: "MCP_OAUTH_UNAVAILABLE" });
    // The URL comes from the saved registry entry, never from the request.
    const server = daemonConfigStore.get().mcp?.servers?.[msg.name];
    const remote = server && (server.type === "http" || server.type === "sse") ? server : null;
    try {
      if (msg.action === "disconnect") {
        await mcpOauth.disconnect(msg.name);
        return reply({ state: "disconnected" });
      }
      if (!remote) return reply({ state: "failed", code: "MCP_OAUTH_NOT_REMOTE" });
      if (msg.action === "status") return reply(await mcpOauth.status(msg.name, remote.url));
      return reply(
        await mcpOauth.start({
          name: msg.name,
          serverUrl: remote.url,
          ...(msg.scope ? { scope: msg.scope } : {}),
          ...(msg.allowPrivateAddress ? { allowPrivateAddress: true } : {}),
          ...(msg.clientId
            ? {
                client: {
                  clientId: msg.clientId,
                  ...(msg.clientSecret ? { clientSecret: msg.clientSecret } : {}),
                },
              }
            : {}),
        }),
      );
    } catch {
      return reply({ state: "failed", code: "MCP_OAUTH_UNAVAILABLE" });
    }
  }

  private async handleConnectors(
    msg: Extract<HostSettingsMessage, { type: `connectors.${string}` }>,
  ): Promise<void> {
    switch (msg.type) {
      case "connectors.catalog.request":
        await this.handleConnectorsCatalog(msg);
        return;
      case "connectors.account.request":
        await this.handleConnectorsAccount(msg);
        return;
      case "connectors.composio.request":
        this.refuseRemovedBroker(msg);
        return;
      case "connectors.agent_apps.list.request":
        await this.handleConnectorsAgentApps(msg);
        return;
      case "connectors.tools.list.request":
        await this.handleConnectorsTools(msg);
        return;
      case "connectors.availability.request":
        await this.handleConnectorsAvailability(msg);
        return;
    }
  }

  /** Owner-only per-agent connector availability switch (launch + runtime enforcement). */
  private async handleConnectorsAvailability(
    msg: Extract<HostSettingsMessage, { type: "connectors.availability.request" }>,
  ): Promise<void> {
    const { emit, connectors } = this.options;
    const reply = (payload: {
      enforceable: boolean;
      reason?: "unsupported_provider" | "withheld" | "unknown_agent";
      disabledConnectorIds: string[];
      fileState: "missing" | "ok" | "unreadable";
      diagnostic?: string;
    }) =>
      emit({
        type: "connectors.availability.response",
        payload: {
          requestId: msg.requestId,
          agentId: msg.agentId,
          ...payload,
        },
      });
    if (!connectors) {
      return reply({
        enforceable: false,
        reason: "unknown_agent",
        disabledConnectorIds: [],
        fileState: "missing",
        diagnostic: CONNECTOR_DIAGNOSTIC_CODES.UNAVAILABLE,
      });
    }
    try {
      const result =
        msg.operation.op === "get"
          ? await connectors.agentAvailability(msg.agentId)
          : await connectors.setAgentAvailability(
              msg.agentId,
              msg.operation.connectorId,
              msg.operation.enabled,
            );
      if (!this.options.canManage()) {
        return reply({
          enforceable: false,
          reason: "unknown_agent",
          disabledConnectorIds: [],
          fileState: result.fileState,
          diagnostic: CONNECTOR_DIAGNOSTIC_CODES.DENIED,
        });
      }
      reply({
        enforceable: result.enforceable,
        ...(result.reason ? { reason: result.reason } : {}),
        disabledConnectorIds: result.disabledConnectorIds,
        fileState: result.fileState,
        ...(result.diagnostic ? { diagnostic: result.diagnostic } : {}),
      });
    } catch (error) {
      reply({
        enforceable: false,
        reason: "unknown_agent",
        disabledConnectorIds: [],
        fileState: "missing",
        diagnostic: this.connectorCode(error),
      });
    }
  }

  /** The tools one connected app's server reports (ADR-0334). Owner-only; listing only. */
  private async handleConnectorsTools(
    msg: Extract<HostSettingsMessage, { type: "connectors.tools.list.request" }>,
  ): Promise<void> {
    const { emit, connectors } = this.options;
    const reply = (
      result: { tools: ConnectorToolSummary[]; partial: boolean },
      diagnostic?: string,
    ) =>
      emit({
        type: "connectors.tools.list.response",
        payload: {
          requestId: msg.requestId,
          connectorId: msg.connectorId,
          tools: result.tools,
          partial: result.partial,
          ...(diagnostic ? { diagnostic } : {}),
        },
      });
    const none = { tools: [], partial: false };
    if (!connectors) return reply(none, CONNECTOR_DIAGNOSTIC_CODES.UNAVAILABLE);
    try {
      const result = await connectors.tools(msg.connectorId, msg.accountId);
      // Authority is rechecked after the network read: a revoked Owner gets no list.
      if (!this.options.canManage()) return reply(none, CONNECTOR_DIAGNOSTIC_CODES.DENIED);
      reply(result);
    } catch (error) {
      reply(none, error instanceof ConnectorsError ? error.code : connectorToolsCode(error));
    }
  }

  /** Connected apps for one agent's running conversation (ADR-0333). Owner-only, read-only. */
  private async handleConnectorsAgentApps(
    msg: Extract<HostSettingsMessage, { type: "connectors.agent_apps.list.request" }>,
  ): Promise<void> {
    const { emit, connectors } = this.options;
    const reply = (apps: ConnectorAgentApp[], diagnostic?: string) =>
      emit({
        type: "connectors.agent_apps.list.response",
        payload: {
          requestId: msg.requestId,
          agentId: msg.agentId,
          apps,
          ...(diagnostic ? { diagnostic } : {}),
        },
      });
    if (!connectors) return reply([], CONNECTOR_DIAGNOSTIC_CODES.UNAVAILABLE);
    try {
      const apps = await connectors.agentApps(msg.agentId);
      // Authority is rechecked after the await: a revoked Owner gets no app list.
      if (!this.options.canManage()) return reply([], CONNECTOR_DIAGNOSTIC_CODES.DENIED);
      reply(apps.slice(0, 1000));
    } catch (error) {
      reply([], this.connectorCode(error));
    }
  }

  private async handleConnectorsCatalog(
    msg: Extract<HostSettingsMessage, { type: "connectors.catalog.request" }>,
  ): Promise<void> {
    const { emit, connectors } = this.options;
    if (!connectors) {
      emit({
        type: "connectors.catalog.response",
        payload: {
          requestId: msg.requestId,
          connectors: [],
          composioAvailable: false,
          diagnostic: CONNECTOR_DIAGNOSTIC_CODES.UNAVAILABLE,
        },
      });
      return;
    }
    try {
      emit({
        type: "connectors.catalog.response",
        payload: {
          requestId: msg.requestId,
          // COMPAT(connectorsExtended): an earlier client refuses more than 200 entries.
          connectors: (await connectors.catalog()).slice(0, msg.extended ? 1000 : 200),
          composioAvailable: false,
        },
      });
    } catch (error) {
      emit({
        type: "connectors.catalog.response",
        payload: {
          requestId: msg.requestId,
          connectors: [],
          composioAvailable: false,
          diagnostic: this.connectorCode(error),
        },
      });
    }
  }

  private async handleConnectorsAccount(
    msg: Extract<HostSettingsMessage, { type: "connectors.account.request" }>,
  ): Promise<void> {
    const { emit, connectors } = this.options;
    const reply = (result: {
      account: ConnectorAccountSummary;
      ok: boolean;
      diagnostic?: string;
    }) =>
      emit({
        type: "connectors.account.response",
        payload: {
          requestId: msg.requestId,
          connectorId: msg.connectorId,
          ok: result.ok,
          account: result.account,
          ...(result.diagnostic ? { diagnostic: result.diagnostic } : {}),
        },
      });
    if (!connectors) {
      reply({
        account: this.failedConnector(msg.connectorId),
        ok: false,
        diagnostic: CONNECTOR_DIAGNOSTIC_CODES.UNAVAILABLE,
      });
      return;
    }
    try {
      if (msg.action === "connect") {
        reply(
          await connectors.connect({
            connectorId: msg.connectorId,
            ...(msg.key ? { key: msg.key } : {}),
            ...(msg.clientId
              ? {
                  clientId: msg.clientId,
                  ...(msg.clientSecret ? { clientSecret: msg.clientSecret } : {}),
                }
              : {}),
            ...(msg.callbackPort !== undefined ? { callbackPort: msg.callbackPort } : {}),
            ...(msg.reuseClient ? { reuseClient: true } : {}),
            ...(msg.deviceSignIn ? { deviceSignIn: true } : {}),
            ...(msg.accountId ? { accountId: msg.accountId } : {}),
            ...(msg.accountLabel ? { accountLabel: msg.accountLabel } : {}),
            ...(msg.addAccount ? { addAccount: true } : {}),
          }),
        );
        return;
      }
      if (msg.action === "test") {
        reply(await connectors.test(msg.connectorId, msg.accountId));
        return;
      }
      if (msg.action === "refresh") {
        reply(await connectors.refresh(msg.connectorId, msg.accountId));
        return;
      }
      if (msg.action === "disconnect") {
        reply(await connectors.disconnect(msg.connectorId, msg.accountId));
        return;
      }
      reply(await connectors.delete(msg.connectorId, msg.accountId));
    } catch (error) {
      reply({
        account: this.failedConnector(msg.connectorId),
        ok: false,
        diagnostic: this.connectorCode(error),
      });
    }
  }

  /**
   * COMPAT(connectorsComposio): the brokered add-on was removed on 2026-11-26. An earlier
   * 0.2.2 candidate client may still send its request, so answer it truthfully until 2027-11-26.
   */
  private refuseRemovedBroker(
    msg: Extract<HostSettingsMessage, { type: "connectors.composio.request" }>,
  ): void {
    this.options.emit({
      type: "connectors.composio.response",
      payload: {
        requestId: msg.requestId,
        ok: false,
        status: {
          enabled: false,
          keySaved: false,
          baseUrl: "https://backend.composio.dev",
          disclosureVersion: "unavailable",
          disclosure: "Amble no longer includes the Composio add-on.",
        },
        diagnostic: CONNECTOR_DIAGNOSTIC_CODES.COMPOSIO_UNAVAILABLE,
      },
    });
  }

  private connectorCode(error: unknown): string {
    return error instanceof ConnectorsError
      ? error.code
      : CONNECTOR_DIAGNOSTIC_CODES.STORE_UNAVAILABLE;
  }

  private failedConnector(connectorId: string): ConnectorAccountSummary {
    return {
      connectorId,
      state: "failed",
      verified: false,
      keySaved: false,
      managedServer: false,
    };
  }

  private setMcpRegistry(
    msg: Extract<HostSettingsMessage, { type: "mcp.registry.set.request" }>,
  ): void {
    const { emit, daemonConfigStore } = this.options;
    let result: ReturnType<typeof applyMcpRegistryWrite>;
    try {
      result = applyMcpRegistryWrite({
        current: daemonConfigStore.get().mcp?.servers ?? {},
        write: { servers: msg.servers, removeServers: msg.removeServers },
        // The feature resolves masks before the store writes; only the masked summary crosses the wire.
        // Synchronous: the reply, diagnostics and launch comparison read the registry in this tick.
        persist: (write) => void daemonConfigStore.patchSync({ mcp: { ...write } }),
      });
    } catch {
      emit({
        type: "mcp.registry.set.response",
        payload: {
          requestId: msg.requestId,
          ok: false,
          servers: [],
          errorCode: "INVALID_CONFIG",
          diagnostic: "Could not save MCP server settings.",
        },
      });
      return;
    }
    if (!result.ok) {
      emit({
        type: "mcp.registry.set.response",
        payload: {
          requestId: msg.requestId,
          ok: false,
          servers: [],
          errorCode: result.code,
          errorName: result.name,
        },
      });
      return;
    }
    emit({
      type: "mcp.registry.set.response",
      payload: { requestId: msg.requestId, ok: true, servers: result.snapshot.servers },
    });
  }
}

const HANDLED: ReadonlySet<string> = new Set([
  "mcp.registry.list.request",
  "mcp.registry.set.request",
  "mcp.oauth.manage.request",
  "connectors.catalog.request",
  "connectors.account.request",
  "connectors.composio.request",
  "connectors.agent_apps.list.request",
  "connectors.tools.list.request",
  "integrations.connection.list.request",
  "integrations.connection.save.request",
  "integrations.connection.remove.request",
  "notifications.ntfy.get.request",
  "notifications.ntfy.update.request",
  "dangerous.commands.get_policy.request",
  "dangerous.commands.set_policy.request",
  "approval.rules.request",
  "sandbox.tools.get.request",
  "sandbox.tools.set.request",
  "agent.protections.get.request",
  "agent.protections.set.request",
  "speech.settings.get.request",
  "speech.settings.update.request",
  "speech.local_models.list.request",
  "speech.local_models.download.request",
  "speech.local_models.delete.request",
  "speech.synthesize.request",
  "speech.watch_runtime.status.request",
  "speech.watch_runtime.install.request",
  "speech.watch_runtime.remove.request",
]);
