import type { SandboxToolsConfig } from "./config.js";

export interface SandboxSessionInfo {
  agentId: string;
  /** Stable id of the session this tool call belongs to. Usually the agent id. */
  sessionId: string;
  /** A session a person is driving. Bots, schedules and daemon-started agents are not main. */
  isMain: boolean;
  /** The workspace folder the agent works in on this computer. */
  workspaceDir: string;
}

/** Whether this session's Amble-run tools go into a container. Pure; reads nothing. */
export function shouldSandbox(
  config: Pick<SandboxToolsConfig, "mode" | "enabled">,
  session: Pick<SandboxSessionInfo, "isMain">,
): boolean {
  if (!config.enabled) return false;
  if (config.mode === "all") return true;
  if (config.mode === "non-main") return !session.isMain;
  return false;
}

/** The key one container is shared under: per agent, per session, or one for everything. */
export function sandboxScopeKey(
  config: Pick<SandboxToolsConfig, "scope">,
  session: Pick<SandboxSessionInfo, "agentId" | "sessionId">,
): string {
  if (config.scope === "shared") return "shared";
  if (config.scope === "session") return `session-${session.sessionId}`;
  return `agent-${session.agentId}`;
}
