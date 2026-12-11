import { createNodeExec } from "../../browser-access/password-managers/index.js";
import { ApiKeyApprovals, type ApiKeyPromptManager } from "./approvals.js";
import { createSecretsManager } from "./bws.js";
import { ApiKeys } from "./service.js";
import { createApiKeyStore } from "./store.js";

export { ApiKeys } from "./service.js";
export { ApiKeyApprovals } from "./approvals.js";
export { registerApiKeyTools } from "./tool.js";
export { handleApiKeysRequest, type ApiKeysSessionContext } from "./session-handler.js";

/** The host's API keys with their approval cards. */
export function createKeyBroker(options: { home: string; manager: ApiKeyPromptManager }) {
  const approvals = new ApiKeyApprovals(options.manager);
  const keys = new ApiKeys({
    store: createApiKeyStore(options.home),
    secrets: createSecretsManager(createNodeExec()),
    approve: (request) => approvals.ask(request),
  });
  return { keys, approvals };
}
