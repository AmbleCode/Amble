import { describe, expect, test } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import type { LocalModelConnection, LocalModelEntry } from "@getpaseo/protocol/local-model-catalog";
import { OpenCodeAgentClient } from "./opencode-agent.js";
import { buildLocalModelProfile } from "../../../features/models/local-model/index.js";
import type { OpenCodeServerManagerLike } from "./opencode/server-manager.js";

const connection: LocalModelConnection = {
  address: "http://127.0.0.1:11434/v1",
  provider: "ollama",
  name: "Ollama",
  apiKey: "sk-secret",
};
const model: LocalModelEntry = {
  key: "ollama:llama3.2",
  modelId: "llama3.2",
  displayName: "Llama 3.2",
  provider: "ollama",
  baseUrl: connection.address,
  location: "computer",
  capabilities: { text: true, tools: true },
  status: "ready",
};

function manager() {
  let acquisitions = 0;
  const value: OpenCodeServerManagerLike & { acquisitions: () => number } = {
    acquisitions: () => acquisitions,
    acquireCurrent: async () => {
      acquisitions++;
      throw new Error("session creation should have been preflighted");
    },
    acquireNew: async () => {
      acquisitions++;
      throw new Error("session creation should have been preflighted");
    },
    acquireDedicated: async () => {
      acquisitions++;
      throw new Error("session creation should have been preflighted");
    },
    acquireExisting: () => null,
    shutdown: async () => undefined,
  };
  return value;
}

describe("OpenCode local model profiles", () => {
  test("named API profiles own separate managers for catalogs and source sessions", () => {
    const create = (key: string) =>
      new OpenCodeAgentClient(createTestLogger(), {
        env: {
          OPENCODE_API_KEY: key,
          LYRE_DIRECT_OPENCODE_PROVIDER: "opencode",
          LYRE_DIRECT_OPENCODE_KEY_ENV: "OPENCODE_API_KEY",
        },
      });
    const first = create("first-named-key");
    const second = create("second-named-key");
    const ordinary = new OpenCodeAgentClient(createTestLogger());
    const owner = (client: OpenCodeAgentClient) =>
      (client as unknown as { serverManager: unknown }).serverManager;
    expect(owner(first)).not.toBe(owner(second));
    expect(owner(first)).not.toBe(owner(ordinary));
    expect(owner(second)).not.toBe(owner(ordinary));
  });

  test("builds one exact OpenAI-compatible model and keeps the key as an env reference", () => {
    const profile = buildLocalModelProfile(connection, model);
    const config = JSON.parse(profile.env?.OPENCODE_CONFIG_CONTENT ?? "{}");
    expect(Object.keys(config.provider)).toEqual(["local"]);
    expect(config.provider.local.npm).toBe("@ai-sdk/openai-compatible");
    expect(Object.keys(config.provider.local.models)).toEqual([model.modelId]);
    expect(config.provider.local.options.apiKey).toBe("{env:LYRE_LOCAL_MODEL_API_KEY}");
    expect(JSON.stringify(config)).not.toContain("sk-secret");
  });

  test("rejects an offline saved model before creating a provider session", async () => {
    const runtime = manager();
    const client = new OpenCodeAgentClient(createTestLogger(), undefined, {
      serverManager: runtime,
      localModel: { connection, model },
      inspectLocalModel: async () => ({ ...model, status: "offline" }),
    });

    await expect(
      client.createSession({ provider: "opencode", cwd: "/workspace/repo" }),
    ).rejects.toThrow();
    expect(runtime.acquisitions()).toBe(0);
  });

  test("catalog returns only the saved local model without cloud discovery", async () => {
    const client = new OpenCodeAgentClient(createTestLogger(), undefined, {
      localModel: { connection, model },
      isOpenCodeAvailable: async () => true,
      inspectLocalModel: async () => ({ ...model, status: "available" }),
    });

    const catalog = await client.fetchCatalog({ scope: "global", force: false });
    expect(catalog.models.map((entry) => entry.id)).toEqual(["local/llama3.2"]);
    expect(catalog.modes.map((mode) => mode.id)).toEqual(["build", "plan"]);
  });

  test("local profiles do not share the process-wide OpenCode manager", () => {
    const first = new OpenCodeAgentClient(createTestLogger(), undefined, {
      localModel: { connection, model },
    });
    const second = new OpenCodeAgentClient(createTestLogger(), undefined, {
      localModel: { connection, model },
    });

    const firstManager = (first as unknown as { serverManager: unknown }).serverManager;
    const secondManager = (second as unknown as { serverManager: unknown }).serverManager;
    expect(firstManager).not.toBe(secondManager);
  });
});
