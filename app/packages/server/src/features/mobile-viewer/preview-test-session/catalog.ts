import { getAgentProviderDefinition } from "@getpaseo/protocol/provider-manifest";
import type { SessionOutboundMessage } from "../../../server/messages.js";
import type { ProviderCatalog } from "../../../server/agent/agent-sdk-types.js";

/** Uses only the injected built-in Mock catalog; never reads the host's account catalog. */
export function createFixtureCatalog(catalog: ProviderCatalog) {
  const definition = getAgentProviderDefinition("mock");
  const slow = getAgentProviderDefinition("mock-slow");
  const models = catalog.models.filter(
    (model) => model.provider === "mock" && model.isSelectable !== false,
  );
  const modelIds = new Set(models.map((model) => model.id));
  const entries = [
    {
      provider: "mock",
      source: "builtin" as const,
      enabled: true,
      status: "ready" as const,
      label: definition.label,
      description: definition.description,
      models,
      modes: catalog.modes,
      defaultModeId: definition.defaultModeId,
    },
    {
      provider: "mock-slow",
      source: "builtin" as const,
      enabled: false,
      status: "unavailable" as const,
      label: slow.label,
      description: slow.description,
      models: [],
      modes: slow.modes,
      defaultModeId: slow.defaultModeId,
      error:
        "Catalog-timeout diagnostic only; this built-in provider does not support conversations.",
    },
  ];
  const requests = new Set([
    "get_providers_snapshot_request",
    "refresh_providers_snapshot_request",
    "list_provider_models_request",
    "list_provider_modes_request",
    "list_available_providers_request",
    "get_provider_availability_request",
  ]);
  return {
    modelIds,
    reply(input: Record<string, unknown>): SessionOutboundMessage | null {
      if (!requests.has(String(input.type))) return null;
      const requestId = String(input.requestId);
      const generatedAt = new Date().toISOString();
      const entry = entries.find((row) => row.provider === input.provider);
      if (
        (input.provider !== undefined && !entry) ||
        (Array.isArray(input.providers) &&
          input.providers.some((id) => id !== "mock" && id !== "mock-slow"))
      )
        return {
          type: "rpc_error",
          payload: {
            requestId,
            requestType: String(input.type),
            code: "PREVIEW_TEST_SCOPE",
            error: "Only built-in Mock providers are available in this sample connection.",
          },
        };
      switch (input.type) {
        case "get_providers_snapshot_request":
          return {
            type: "get_providers_snapshot_response",
            payload: {
              requestId,
              generatedAt,
              entries,
              ...(typeof input.cwd === "string" ? { cwd: input.cwd } : {}),
            },
          };
        case "refresh_providers_snapshot_request":
          return {
            type: "refresh_providers_snapshot_response",
            payload: { requestId, acknowledged: true },
          };
        case "list_available_providers_request":
          return {
            type: "list_available_providers_response",
            payload: {
              requestId,
              fetchedAt: generatedAt,
              providers: entries.map((row) => ({ provider: row.provider, available: row.enabled })),
            },
          };
        case "get_provider_availability_request":
          return {
            type: "get_provider_availability_response",
            payload: { requestId, provider: entry!.provider, available: entry!.enabled },
          };
        case "list_provider_models_request":
          return {
            type: "list_provider_models_response",
            payload: {
              requestId,
              provider: entry!.provider,
              models: entry!.models,
              fetchedAt: generatedAt,
              error: entry!.error ?? null,
            },
          };
        case "list_provider_modes_request":
          return {
            type: "list_provider_modes_response",
            payload: {
              requestId,
              provider: entry!.provider,
              modes: entry!.modes,
              fetchedAt: generatedAt,
              error: entry!.error ?? null,
            },
          };
        default:
          return null;
      }
    },
  };
}
