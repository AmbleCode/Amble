import type { Logger } from "pino";
import type { CrossHostAgentResult } from "@getpaseo/protocol/cross-host-agent-bridge";
import type { AgentOwner } from "../../../server/agent/agent-owner.js";
import { createCrossHostToolAccess } from "../cross-host-tools/index.js";
import { CrossHostAgentBridge } from "./bridge.js";
import { createCrossHostAgentCallerAuthority } from "./caller-authority.js";
import { createCrossHostAgentOwnerRoutes } from "./owner-routes.js";

export const CROSS_HOST_CHILD_LABEL_PREFIX = "amble.cross-host.child.";

interface CompositionDependencies {
  serverId: string;
  logger: Pick<Logger, "info">;
  agent(agentId: string): { workspaceId?: string; owner?: AgentOwner } | null;
  requirePrincipal(principalId: string): { permissions: readonly string[] };
  hostTier(): string | null | undefined;
  ownersChat(agentId: string): Promise<boolean>;
  /** Merges one label into the source chat; existing labels are preserved. */
  setLabels(agentId: string, labels: Record<string, string>): Promise<void>;
}

/**
 * Builds the one broker per daemon. The agent tool catalog calls `bridge.requestAgent`,
 * and the desktop's local-IPC responder reaches the same instance through `ownerRoutes`.
 * Authority comes only from host-managed agent provenance and live pairing records.
 */
export function createCrossHostAgentComposition(dependencies: CompositionDependencies) {
  const rememberChild = async (callerAgentId: string, result: CrossHostAgentResult) => {
    if (!result.agentId) return;
    await dependencies.setLabels(callerAgentId, {
      [CROSS_HOST_CHILD_LABEL_PREFIX + result.requestId]: JSON.stringify({
        serverId: result.serverId,
        agentId: result.agentId,
      }),
    });
  };
  const bridge = new CrossHostAgentBridge(
    dependencies.logger,
    createCrossHostAgentCallerAuthority({
      serverId: dependencies.serverId,
      agent: dependencies.agent,
      requirePrincipal: dependencies.requirePrincipal,
      ownersChat: dependencies.ownersChat,
    }),
    createCrossHostToolAccess(dependencies.hostTier),
    rememberChild,
    dependencies.serverId,
  );
  return { bridge, ownerRoutes: createCrossHostAgentOwnerRoutes(bridge) };
}
