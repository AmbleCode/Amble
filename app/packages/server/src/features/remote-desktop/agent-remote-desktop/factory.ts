import { randomUUID } from "node:crypto";
import type { Logger } from "pino";
import { isOwnerPrincipal } from "../../pairing/owner-connection-authority/index.js";
import { AgentRemoteDesktopService, type AgentCaller } from "./service.js";

/** The slice of the stream engine registry this feature uses. */
export interface AgentDesktopEngine {
  nativeSnapshotAvailable(): boolean;
  listDesktopScreens(): readonly { id: string; label: string }[];
  snapshot(
    sourceId: string,
    size: { maxWidth: number; maxHeight: number; quality: number },
  ): ReturnType<import("../stream-relay/index.js").StreamEngineRegistry["snapshot"]>;
  nativeAgentInputAvailable(): boolean;
  agentInput(
    sourceId: string,
    events: Parameters<import("../stream-relay/index.js").StreamEngineRegistry["agentInput"]>[1],
  ): ReturnType<import("../stream-relay/index.js").StreamEngineRegistry["agentInput"]>;
}

/**
 * Builds the host's agent view and control service (ADR-0158, ADR-0165). Audit goes to the daemon log by event name and
 * ids only; image content is never passed to it. Desktop viewing is Owner-role-based on this host, so the policy
 * check is true here and the Owner check lives in the service and the connection boundary.
 */
export function createAgentRemoteDesktopService(deps: {
  engine: AgentDesktopEngine;
  planAllows(): boolean;
  /** The host-owned agent control switch, read live. */
  controlEnabled(): boolean;
  logger: Logger;
  inputBlocked?(): boolean;
  noteInput?(): void;
}): AgentRemoteDesktopService {
  const log = deps.logger.child({ module: "agent-remote-desktop" });
  return new AgentRemoteDesktopService({
    nowMs: () => Date.now(),
    newId: () => randomUUID(),
    featureAvailable: () => deps.engine.nativeSnapshotAvailable(),
    planAllows: deps.planAllows,
    controlEnabled: deps.controlEnabled,
    ...(deps.inputBlocked ? { inputBlocked: () => deps.inputBlocked?.() === true } : {}),
    ...(deps.noteInput ? { noteInput: () => deps.noteInput?.() } : {}),
    controlAvailable: () => deps.engine.nativeAgentInputAvailable(),
    sendInput: (screenId, events) => deps.engine.agentInput(screenId, events),
    desktopAccessAllowed: () => true,
    listScreens: () =>
      deps.engine.listDesktopScreens().map((screen) => ({ id: screen.id, name: screen.label })),
    capture: (request) =>
      deps.engine.snapshot(request.sourceId, {
        maxWidth: request.maxWidth,
        maxHeight: request.maxHeight,
        quality: request.quality,
      }),
    audit: (entry) => log.info(entry, "agent remote desktop"),
  });
}

/**
 * Proves who a calling agent is, from the host's own records and never from tool arguments (ADR-0158). The agent
 * must exist on this host, be the host owner's own (no stored owner) or owned by a paired device whose credential is still live and Owner-level, and not be
 * Bots-managed. A revoked or downgraded owner, or a lookup failure, is no caller.
 */
export function createAgentCallerResolver(deps: {
  getAgent(agentId: string): { owner?: { kind: string; principalId?: string } | null } | null;
  requirePrincipal(principalId: string): { permissions: readonly string[]; developer?: object };
  isBotManaged(agentId: string): Promise<boolean>;
}): (agentId: string) => Promise<AgentCaller | null> {
  return async (agentId) => {
    try {
      const agent = deps.getAgent(agentId);
      if (!agent) return null;
      const owner = agent.owner;
      // No stored owner is a managed local agent (the host owner's own); a daemon-owned agent is not Owner-level here.
      const ownerLevel = !owner
        ? true
        : owner.kind === "device" && typeof owner.principalId === "string"
          ? isOwnerPrincipal(deps.requirePrincipal(owner.principalId))
          : false;
      return { agentId, ownerLevel, hostRun: true, botManaged: await deps.isBotManaged(agentId) };
    } catch {
      return null;
    }
  };
}
