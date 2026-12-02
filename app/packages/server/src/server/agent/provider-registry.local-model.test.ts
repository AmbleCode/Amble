import { describe, expect, test, vi } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import type { AgentClient } from "./agent-sdk-types.js";
import { buildProviderRegistry } from "./provider-registry.js";

const localModel = {
  key: "ollama:llama3.2",
  modelId: "llama3.2",
  displayName: "Llama 3.2",
  provider: "ollama" as const,
  baseUrl: "http://127.0.0.1:11434",
  location: "computer" as const,
  capabilities: { text: true },
  status: "ready" as const,
};

const localParams = {
  localModel: {
    connection: { address: localModel.baseUrl, provider: "ollama" as const },
    model: localModel,
  },
};

function injectedClient() {
  return {
    provider: "opencode" as const,
    capabilities: {},
    fetchCatalog: vi.fn(async () => ({ models: [], modes: [] })),
    resolveDefaultModeId: vi.fn(async () => "build"),
  } satisfies Partial<AgentClient> as AgentClient;
}

describe("provider registry local model catalog", () => {
  test("delegates saved local profiles to client catalog reachability", async () => {
    const registry = buildProviderRegistry(createTestLogger(), {
      providerOverrides: {
        "local-test": {
          extends: "opencode",
          label: "Local test",
          models: [{ id: "local/llama3.2", label: "Llama 3.2" }],
          params: localParams,
        },
      },
    });
    const client = injectedClient();

    await registry["local-test"].fetchCatalog({ scope: "global", force: false }, client);

    expect(client.fetchCatalog).toHaveBeenCalledTimes(1);
    expect(client.resolveDefaultModeId).not.toHaveBeenCalled();
  });

  test("keeps static replacement profiles on the existing default-mode path", async () => {
    const registry = buildProviderRegistry(createTestLogger(), {
      providerOverrides: {
        "static-test": {
          extends: "opencode",
          label: "Static test",
          models: [{ id: "opencode/model", label: "Model" }],
        },
      },
    });
    const client = injectedClient();

    await registry["static-test"].fetchCatalog({ scope: "global", force: false }, client);

    expect(client.fetchCatalog).not.toHaveBeenCalled();
    expect(client.resolveDefaultModeId).toHaveBeenCalledTimes(1);
  });
});
