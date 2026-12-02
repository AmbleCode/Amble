import type { LocalPublishManager } from "../local-publish/index.js";
import type { OwnerPublishConfig, StoreReleaseEnvironment } from "../store-submission/index.js";
import type { AgentPublishAccess } from "./contracts.js";
import { createAgentPublishOperations } from "./inspection.js";
import { createAgentPublishService } from "./service.js";
import type { AgentPublishToolPort } from "./tools.js";

/** Bootstrap composes its existing publishing environment/authority; no global locator. */
export function createAgentPublishHostPort(options: {
  environment: StoreReleaseEnvironment;
  localPublish?: Pick<LocalPublishManager, "manage">;
  readOwnerScripts?(cwd: string): Promise<OwnerPublishConfig>;
  resolveAccess(agentId: string): Promise<AgentPublishAccess | null>;
}): AgentPublishToolPort {
  return {
    service: createAgentPublishService({ operations: createAgentPublishOperations(options) }),
    resolveAccess: options.resolveAccess,
  };
}
