import type {
  AgentManagerContext,
  AgentPersistenceHandle,
  AgentSessionConfig,
} from "../../../server/agent/agent-sdk-types.js";
import { managerDigest } from "./digest.js";
import { ManagerError } from "./errors.js";

/** Pure lifecycle inputs from an admitted host record. No wire field or label can invoke a transition. */
function nextContextKey(
  existing: string | undefined,
  enabled: boolean,
  contextKey: string | undefined,
): string {
  return enabled
    ? (contextKey ?? existing ?? "manager-default")
    : (existing ?? contextKey ?? "manager-default");
}
export function managerContextTransition(
  agent: {
    config: AgentSessionConfig;
    persistence: AgentPersistenceHandle | null;
    managerContext?: AgentManagerContext;
  },
  enabled: boolean,
  contextKey?: string,
) {
  const prior = agent.config.managerCoordinator === true;
  const key = nextContextKey(agent.config.managerContextKey, enabled, contextKey);
  if (!key || key.length > 256) throw new ManagerError("MANAGER_INVALID_REQUEST");
  const same =
    prior === enabled &&
    (!enabled ||
      (agent.config.managerContextKey === key && agent.managerContext?.state === "ready"));
  const predecessors = [...(agent.managerContext?.predecessors ?? [])];
  if (
    !same &&
    prior &&
    agent.persistence &&
    !predecessors.some((handle) => managerDigest(handle) === managerDigest(agent.persistence))
  )
    predecessors.push(agent.persistence);
  const context: AgentManagerContext = {
    key,
    state: same ? "ready" : "preparing",
    ordinary: prior ? (agent.managerContext?.ordinary ?? null) : agent.persistence,
    predecessors,
  };
  let resume: AgentPersistenceHandle | null = null;
  if (same) resume = agent.persistence;
  else if (!enabled) resume = context.ordinary;
  return { key, same, context, resume };
}

export function assertManagerResumeContext(
  record: {
    config?: { managerCoordinator?: boolean; managerContextKey?: string } | null;
    managerContext?: AgentManagerContext;
    persistence?: AgentPersistenceHandle | null;
  } | null,
  handle: AgentPersistenceHandle,
): void {
  if (!record?.config?.managerCoordinator) return;
  if (
    !record.managerContext ||
    record.managerContext.state !== "ready" ||
    record.managerContext.key !== record.config.managerContextKey ||
    record.persistence?.provider !== handle.provider ||
    record.persistence.sessionId !== handle.sessionId ||
    record.persistence.nativeHandle !== handle.nativeHandle
  )
    throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
}
