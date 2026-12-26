export {
  createServiceConnectionsService,
  type CreateServiceConnectionsOptions,
  type ReadConnectionInput,
  type ServiceConnectionsService,
} from "./service.js";
export { dispatchServiceConnectionMessage } from "./session.js";
export {
  createServiceActionConnections,
  GITHUB_ACTIONS_SERVER,
  type ServiceActionConnections,
} from "./actions/index.js";
export { getAgentConnectionContext, type AgentConnectionContext } from "./agent-context.js";
export {
  registerServiceConnectionTools,
  CONNECTIONS_GET_CONTEXT_TOOL,
  CONNECTIONS_READ_TOOL,
} from "./tools.js";
export {
  registerServiceConnectionToolsInScope,
  type ServiceConnectionToolPort,
  type ServiceConnectionToolAccess,
} from "./tools.js";
export {
  createServiceConnectionToolPort,
  type ServiceConnectionAgentDependencies,
} from "./agent-tools.js";
export { ServiceConnectionError } from "./errors.js";
export { canManageServiceConnections } from "./authority.js";
export type { OAuthClients } from "./oauth/clients.js";
