/**
 * Archived agents: the agents a workspace closed, synced from its host so they can be opened
 * again. Integration points: the Command Center Archived tab (`createArchivedAgentSource`) and
 * Command Center holding the open workspace's head (`useHoldArchivedAgentHead`).
 */
export type { ArchivedAgent } from "./internal/fetch";
export { useHoldArchivedAgentHead } from "./internal/head";
export { useCanListArchivedAgents, type WorkspaceRef } from "./internal/use-archived-agents";
export { openArchivedAgent, openArchivedAgentInTab } from "./internal/open";
export { createArchivedAgentSource, type ArchivedAgentScope } from "./internal/source";
