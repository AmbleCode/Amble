import type { AmbleExtensionApi } from "../../vscode/src/connection-api";

/** Refuse an older installed Studio rather than falling back to a second credential store. */
export function requireAmbleApi(value: unknown): AmbleExtensionApi {
  if (!value || typeof value !== "object") throw new Error("AMBLE_AGENTS_STUDIO_UPDATE_REQUIRED");
  const api = value as Partial<AmbleExtensionApi>;
  if (
    api.version !== 1 ||
    typeof api.createAgentSession !== "function" ||
    typeof api.open !== "function" ||
    typeof api.registerAgentExplorer !== "function" ||
    !Array.isArray(api.capabilities) ||
    ![
      "opaque-host-scope-v1",
      "independent-agent-sessions-v1",
      "agent-model-snapshot-v1",
      "provider-catalog-v1",
    ].every((capability) => api.capabilities!.includes(capability)) ||
    !api.connection ||
    typeof api.connection.current !== "function" ||
    typeof api.connection.choose !== "function" ||
    typeof api.connection.disconnect !== "function" ||
    typeof api.connection.subscribe !== "function"
  )
    throw new Error("AMBLE_AGENTS_STUDIO_UPDATE_REQUIRED");
  const selected = api.connection.current();
  if (
    selected.selected &&
    (typeof selected.scopeKey !== "string" || !/^[a-f0-9]{64}$/.test(selected.scopeKey))
  )
    throw new Error("AMBLE_AGENTS_STUDIO_UPDATE_REQUIRED");
  return api as AmbleExtensionApi;
}
