import { randomUUID } from "node:crypto";
import type { Logger } from "pino";
import { isOwnerPrincipal } from "../../pairing/owner-connection-authority/index.js";
import { AgentDesktopControl, type AgentControlDependencies } from "./control.js";
import { AgentRemoteDesktopService, type AgentCaller } from "./service.js";

/** The slice of the stream engine registry this feature uses. */
export interface AgentDesktopEngine {
  nativeSnapshotAvailable(): boolean;
  listDesktopScreens(): readonly {
    id: string;
    label: string;
    width: number;
    height: number;
    kind?: "virtual";
  }[];
  /** ADR-0165. Absent on engines that cannot inject input for an agent. */
  agentInputAvailable?(): boolean;
  agentInput?: AgentControlDependencies["send"];
  onAgentInputHeld?(listener: (sourceId: string, stop: boolean) => void): void;
  snapshot(
    sourceId: string,
    size: { maxWidth: number; maxHeight: number; quality: number },
  ): ReturnType<import("../stream-relay/index.js").StreamEngineRegistry["snapshot"]>;
}

/**
 * Builds the host's agent viewing service (ADR-0158, view scope). Audit goes to the daemon log by event name and
 * ids only; image content is never passed to it. Desktop viewing is Owner-role-based on this host, so the policy
 * check is true here and the Owner check lives in the service and the connection boundary.
 */
export function createAgentRemoteDesktopService(deps: {
  engine: AgentDesktopEngine;
  planAllows(): boolean;
  logger: Logger;
  /** The owner's off-by-default control switch (ADR-0165). Absent: no control at all. */
  controlEnabled?(): boolean;
}): AgentRemoteDesktopService {
  const log = deps.logger.child({ module: "agent-remote-desktop" });
  let control: AgentDesktopControl | null = null;
  const service = new AgentRemoteDesktopService({
    nowMs: () => Date.now(),
    newId: () => randomUUID(),
    featureAvailable: () => deps.engine.nativeSnapshotAvailable(),
    planAllows: deps.planAllows,
    desktopAccessAllowed: () => true,
    listScreens: () =>
      deps.engine.listDesktopScreens().map((screen) => ({ id: screen.id, name: screen.label })),
    capture: (request) =>
      deps.engine.snapshot(request.sourceId, {
        maxWidth: request.maxWidth,
        maxHeight: request.maxHeight,
        quality: request.quality,
      }),
    audit: (entry) => {
      log.info(entry, "agent remote desktop");
      if (entry.event === "ended") control?.viewEnded(entry.sessionId);
    },
  });
  const { engine, controlEnabled } = deps;
  const send = engine.agentInput?.bind(engine);
  if (controlEnabled && send) {
    control = new AgentDesktopControl(service, {
      nowMs: () => Date.now(),
      newId: () => randomUUID(),
      platform: process.platform,
      enabled: controlEnabled,
      inputAvailable: () => engine.agentInputAvailable?.() ?? false,
      planAllows: deps.planAllows,
      listScreens: () => engine.listDesktopScreens(),
      send,
      audit: (entry) => log.info(entry, "agent remote desktop"),
    });
    service.control = control;
    engine.onAgentInputHeld?.((screenId, stop) => {
      if (stop) control?.stopFromComputer();
      else control?.humanInput(screenId);
    });
  }
  return service;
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
