import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import {
  buildProviderRegistry,
  derivedAdapterSettings,
  type RegisteredProviderDefinition,
} from "./provider-registry.js";

const logger = pino({ level: "silent" });

function derivedPlugin(resolve: () => Promise<never>): RegisteredProviderDefinition {
  return {
    id: "plugin-gateway",
    label: "Plugin gateway",
    description: "d",
    defaultModeId: null,
    modes: [],
    supportsExactMcpPreapproval: true,
    createClient: () => {
      throw new Error("a derived provider never uses its own connection client");
    },
    derive: { from: "codex", resolve },
  };
}

describe("a provider that moved to a plugin", () => {
  it("keeps a visible entry that cannot start a session while the owner is absent", async () => {
    const registry = buildProviderRegistry(logger, {
      movedProviders: [{ providerId: "moved-gateway", label: "Gateway" }],
    });
    const entry = registry["moved-gateway"]!;
    expect(entry).toMatchObject({ id: "moved-gateway", label: "Gateway", enabled: true });
    const client = entry.createClient(logger);
    expect(client.isInstalled?.()).toBe(false);
    expect(await client.isAvailable()).toBe(false);
    expect((await client.getDiagnostic?.())?.diagnostic).toContain("Install it");
    await expect(client.createSession({ provider: "moved-gateway", cwd: "/p" })).rejects.toThrow(
      "Gateway is now a plugin",
    );
  });

  it("lets the owner's definition replace the placeholder", () => {
    const registry = buildProviderRegistry(logger, {
      movedProviders: [{ providerId: "plugin-gateway", label: "Gateway" }],
      pluginProviders: {
        "plugin-gateway": derivedPlugin(async () => Promise.reject(new Error("x"))),
      },
    });
    expect(registry["plugin-gateway"]!.label).toBe("Plugin gateway");
    expect(registry["plugin-gateway"]!.derivedFromProviderId).toBe("codex");
  });

  it("builds a plugin provider on the adapter's modes and option contract", async () => {
    const resolve = vi.fn(async () => {
      throw new Error("plugin offline");
    });
    const registry = buildProviderRegistry(logger, {
      pluginProviders: { "plugin-gateway": derivedPlugin(resolve) },
    });
    const entry = registry["plugin-gateway"]!;
    expect(entry.modes).toEqual(registry.codex!.modes);
    expect(entry.defaultModeId).toBe(registry.codex!.defaultModeId);
    const client = entry.createClient(logger);
    expect(await client.isAvailable()).toBe(false);
    expect(resolve).toHaveBeenCalled();
    await client.shutdown?.();
  });

  it("runs the adapter with the derived environment, not the plugin's saved configuration", () => {
    const saved = {
      command: { mode: "append" as const, argv: ["--extra"] },
      env: { GATEWAY_SELECTED_MODELS: '["a"]', GATEWAY_MODE: "external" },
      disallowedTools: ["Bash"],
    };
    const derived = { OPENAI_BASE_URL: "http://127.0.0.1:1/v1", OPENAI_API_KEY: "key" };
    const settings = derivedAdapterSettings(saved, derived);
    expect(settings?.env).toEqual(derived);
    expect(settings?.command).toEqual(saved.command);
    expect(settings?.disallowedTools).toEqual(["Bash"]);
    expect(derivedAdapterSettings(undefined, derived)).toEqual({
      command: undefined,
      env: derived,
      disallowedTools: undefined,
    });
  });

  it("drops a derived provider whose adapter is not registered instead of failing the registry", () => {
    const registry = buildProviderRegistry(logger, {
      pluginProviders: {
        "plugin-gateway": {
          ...derivedPlugin(async () => Promise.reject(new Error("x"))),
          derive: {
            from: "missing" as "codex",
            resolve: async () => Promise.reject(new Error("x")),
          },
        },
      },
    });
    expect(registry["plugin-gateway"]).toBeUndefined();
  });
});
