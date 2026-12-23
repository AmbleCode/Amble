import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import {
  BotsConnectionsService,
  BotsConnectionsError,
  FileBotsConnectionsPersistence,
  FileBotsAccessPolicyPersistence,
  withBotsHostActions,
  type BotsHostActions,
  type BotsConnectionToolPort,
  type BotsConnectionsPorts,
} from "../connections/index.js";
import type { BotsPagesService } from "../pages/index.js";
import type { BotsAgentScope } from "../pages-host/index.js";

export interface BotsConnectionsHostPorts {
  prelaunchMcpQualified?: BotsConnectionsPorts["prelaunchMcpQualified"];
  monitorContext?: BotsConnectionsPorts["monitorContext"];
  planRefuses?: BotsConnectionsPorts["planRefuses"];
  /** Signed-in services' write actions; each call is Owner-only (ADR-0439). */
  hostActions?: BotsHostActions;
  agentCeiling?: BotsConnectionsPorts["agentCeiling"];
  directory: string;
  pages: Pick<BotsPagesService, "execute">;
  authorizeAgent(agentId: string): Promise<boolean>;
  agentScope(agentId: string): Promise<BotsAgentScope | null>;
  registrySnapshot(): { revision: string; servers: Record<string, McpServerConfig> };
  nativeMcpSuppressed(agentId: string): Promise<boolean>;
  cancelAgentRun(agentId: string): Promise<void>;
  audit?: BotsConnectionsPorts["audit"];
  standing?: BotsConnectionsPorts["standing"];
  reviewer?: BotsConnectionsPorts["reviewer"];
}

/** Host-only composition: no URL, credential, workspace or caller identity comes from tool arguments. */
export function createBotsConnectionsHost(ports: BotsConnectionsHostPorts) {
  const getBinding = async (ownerId: string, agentId: string) => {
    if (ownerId !== "owner" || !(await ports.authorizeAgent(agentId))) return null;
    const scope = await ports.agentScope(agentId);
    if (!scope?.active || scope.foreignExecution || scope.agentId !== agentId || !scope.workspaceId)
      return null;
    const result = await ports.pages.execute(
      { ownerId, actor: "owner", authorize: () => ports.authorizeAgent(agentId) },
      { action: "list_bindings" },
    );
    const stillAuthorized = await ports.authorizeAgent(agentId);
    const current = await ports.agentScope(agentId);
    if (
      current?.active &&
      (current.agentId !== agentId ||
        current.principalId !== scope.principalId ||
        current.workspaceId !== scope.workspaceId)
    )
      throw new BotsConnectionsError("BOT_CONNECTIONS_CHANGED");
    if (!stillAuthorized || !current?.active || current.foreignExecution) return null;
    // Unavailable/invalid page lookup must never be interpreted as authoritative revocation.
    if (result.type !== "bindings") throw new BotsConnectionsError("BOT_CONNECTIONS_UNAVAILABLE");
    const binding = result.bindings.find((row) => row.agentId === agentId);
    return binding
      ? {
          agentId,
          dotId: binding.dotId,
          workspaceId: scope.workspaceId,
          revision: binding.revision,
          spaceIds: [...binding.spaceIds],
        }
      : null;
  };
  const connectionPorts: BotsConnectionsPorts = {
    prelaunchMcpQualified: ports.prelaunchMcpQualified,
    monitorContext: ports.monitorContext,
    planRefuses: ports.planRefuses,
    agentCeiling: ports.agentCeiling,
    persistence: new FileBotsConnectionsPersistence(ports.directory),
    // A sibling directory: a previous-release host ignores it and still reads its own state.
    accessPolicy: new FileBotsAccessPolicyPersistence(`${ports.directory}-access`),
    registrySnapshot: ports.registrySnapshot,
    authorizeAgent: ports.authorizeAgent,
    getBinding,
    nativeMcpSuppressed: ports.nativeMcpSuppressed,
    cancelAgentRun: ports.cancelAgentRun,
    audit: ports.audit,
    standing: ports.standing,
    reviewer: ports.reviewer,
  };
  const service = new BotsConnectionsService(
    ports.hostActions ? withBotsHostActions(connectionPorts, ports.hostActions) : connectionPorts,
  );
  const tools: BotsConnectionToolPort = {
    service,
    resolveAccess: async (agentId) =>
      (await ports.authorizeAgent(agentId))
        ? {
            ownerId: "owner",
            callerId: agentId,
            actor: "agent",
            agentId,
            authorize: () => ports.authorizeAgent(agentId),
          }
        : null,
  };
  return { service, tools, getBinding };
}
