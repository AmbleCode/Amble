export {
  AgentRemoteDesktopService,
  DEFAULT_AGENT_REMOTE_DESKTOP_LIMITS,
  UNTRUSTED_SCREEN_NOTICE,
} from "./service.js";
export {
  AgentDesktopControl,
  AGENT_CONTROL_ON_PHYSICAL_SCREENS,
  DEFAULT_AGENT_CONTROL_LIMITS,
} from "./control.js";
export type { AgentControlDependencies, AgentControlLimits } from "./control.js";
export { createAgentCallerResolver, createAgentRemoteDesktopService } from "./factory.js";
export type { AgentDesktopEngine } from "./factory.js";
export { handleAgentDesktopRequest } from "./wire.js";
export type {
  ActiveAgentSession,
  AgentCaller,
  AgentRemoteDesktopAudit,
  AgentRemoteDesktopCode,
  AgentRemoteDesktopDependencies,
  AgentRemoteDesktopFailure,
  AgentRemoteDesktopLimits,
  AgentRemoteDesktopScreen,
  DecideResult,
  DecidingPrincipal,
  RequestResult,
  SnapshotRequest,
  SnapshotResult,
  StatusResult,
} from "./service.js";
export { createAgentRemoteDesktopToolBindings, AGENT_REMOTE_DESKTOP_TOOL_NAMES } from "./tools.js";
export type {
  AgentDesktopPeerClient,
  AgentRemoteDesktopPeers,
  AgentRemoteDesktopToolBinding,
} from "./tools.js";
