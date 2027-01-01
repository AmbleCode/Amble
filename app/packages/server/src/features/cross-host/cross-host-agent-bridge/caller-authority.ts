import type { CrossHostAgentRequest } from "@getpaseo/protocol/cross-host-agent-bridge";
import type { AgentOwner } from "../../../server/agent/agent-owner.js";
import { localOwnerPrincipal } from "../../../server/authorization/local-owner.js";

export interface CrossHostAgentCaller {
  agentId: string;
  workspaceId: string;
}
export type CrossHostAgentCallerRole = "owner" | "granted";
export type CrossHostAgentCallerAuthority = (
  caller: CrossHostAgentCaller,
  request: CrossHostAgentRequest,
) => Promise<"owner" | null>;

interface Agent {
  workspaceId?: string;
  owner?: AgentOwner;
}
interface Principal {
  permissions: readonly string[];
}

const STARTS_WORK = new Set(["create", "create_workspace", "send", "respond"]);

/** Only host-managed agent provenance and live pairing records supply authority. */
export function createCrossHostAgentCallerAuthority(dependencies: {
  serverId: string;
  agent(agentId: string): Agent | null;
  requirePrincipal(principalId: string): Principal;
  /** Whether nobody but the owner has written into the calling chat. */
  ownersChat(agentId: string): Promise<boolean>;
}): CrossHostAgentCallerAuthority {
  return async (caller, request) => {
    // Another computer cannot see who wrote into this chat, so work starts there only for the owner's.
    if (STARTS_WORK.has(request.operation) && !(await dependencies.ownersChat(caller.agentId)))
      return null;
    const agent = dependencies.agent(caller.agentId);
    if (!agent || agent.workspaceId !== caller.workspaceId) return null;
    if (!agent.owner) return "owner"; // Managed local agents have no device owner.
    if (agent.owner.kind === "daemon")
      return agent.owner.daemonId === dependencies.serverId ? "owner" : null;
    try {
      const principalId = agent.owner.principalId;
      // The host-stamped local owner is not a registered pairing principal, so the
      // registry lookup throws for it. Resolve it first, as session.ts does.
      const resolve = (id: string): Principal =>
        localOwnerPrincipal(id) ?? dependencies.requirePrincipal(id);
      const principal = resolve(principalId);
      const permission = ["inspect", "wait", "discover"].includes(request.operation)
        ? "workspace.read"
        : "workspace.write";
      const required =
        request.operation === "discover" ? [permission, "workspace.write"] : [permission];
      if (!required.every((item) => principal.permissions.includes(item))) return null;
      // Registry reads yield. Recheck identity, current permission and membership.
      const currentAgent = dependencies.agent(caller.agentId);
      const current = resolve(principalId);
      if (
        currentAgent?.workspaceId !== caller.workspaceId ||
        currentAgent.owner?.kind !== "device" ||
        currentAgent.owner.principalId !== principalId ||
        !required.every((item) => current.permissions.includes(item))
      )
        return null;
      return "owner";
    } catch {
      return null;
    }
  };
}
