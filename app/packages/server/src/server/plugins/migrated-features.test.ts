import { writeFile } from "node:fs/promises";
import path from "node:path";
import pino from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DaemonConfigStore } from "../daemon-config-store.js";
import { PluginService } from "./index.js";
import {
  MIGRATED_FEATURES,
  featureForLegacyMessage,
  featureForProvider,
  featuresOwnedBy,
  type MigratedFeature,
} from "./migrated-features.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const feature: MigratedFeature = {
  id: "gateway",
  pluginId: "gateway-owner",
  label: "Gateway",
  providerIds: ["omp"],
  legacyMessages: { "legacy.example.request": "legacy.example.response" },
  legacyAccess: { permissions: ["daemon.manage"], allowDeveloper: false },
};

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

async function plugin(id: string, source: string): Promise<string> {
  const directory = await createTempDir("migrated-plugin-", { cleanup: "manual" });
  roots.push(directory);
  await writeFile(path.join(directory, "amble-plugin.json"), JSON.stringify({ id }));
  await writeFile(path.join(directory, "index.server.ts"), source);
  return directory;
}

async function service(
  migratedFeatures: readonly MigratedFeature[],
  versions = { product: "0.4.0", foundation: "0.4.0" },
): Promise<PluginService> {
  const home = await createTempDir("migrated-home-", { cleanup: "manual" });
  roots.push(home);
  const store = new DaemonConfigStore(home, {
    mcp: { injectIntoAgents: true },
    browserTools: { enabled: false },
    providers: {},
    metadataGeneration: { providers: [] },
    autoArchiveAfterMerge: false,
    enableTerminalAgentHooks: false,
    appendSystemPrompt: "",
    pluginsEnabled: true,
    plugins: {},
  });
  const created = new PluginService(pino({ level: "silent" }), store, versions.product, {
    foundationVersion: versions.foundation,
    settingsDirectory: path.join(home, "plugin-settings"),
    migratedFeatures,
  });
  created.bindAmbleSessionHost({
    async attachPluginSocket(_pluginId, socket) {
      const closed = new Promise<void>((resolve) => socket.once("close", resolve));
      socket.on("message", (data) => {
        if (typeof data !== "string" || JSON.parse(data).type !== "hello") return;
        socket.send(
          JSON.stringify({
            type: "session",
            message: {
              type: "status",
              payload: {
                status: "server_info",
                serverId: "migrated-test",
                hostname: "migrated-test",
                version: "0.4.0",
                features: {},
              },
            },
          }),
        );
      });
      return { closed };
    },
  });
  await created.start();
  return created;
}

const providerSnippet = `server.registerProvider(createDerivedProvider({
    id: "omp",
    label: "Oh My Pi",
    derive: {
      from: "codex",
      async resolve() {
        return {
          status: "ready",
          env: { OPENAI_BASE_URL: "http://127.0.0.1:1/v1", OPENAI_API_KEY: "key" },
          models: [{ id: "auto", label: "auto", isDefault: true }],
          cacheKey: "k1",
        };
      },
    },
  }));`;
const legacySnippet = `server.handleLegacyMessage("legacy.example.request", async (input) => ({
    heard: input.requestId,
    owned: server.host?.ownedFeatures,
  }));`;
const pluginSource = (
  ...body: string[]
) => `import { createDerivedProvider } from "@amble/plugin/server/provider";
export default function contribute(server) {
  ${body.join(" ")}
  return () => {};
}`;
const ownerSource = pluginSource(providerSnippet, legacySnippet);

describe("the migrated-features table", () => {
  it("carries no feature since OmniRoute was removed", () => {
    expect(MIGRATED_FEATURES).toEqual([]);
  });

  it("finds a feature by owner, provider id and request type", () => {
    expect(featuresOwnedBy([feature], "gateway-owner")).toEqual([feature]);
    expect(featuresOwnedBy([feature], "someone-else")).toEqual([]);
    expect(featureForProvider([feature], "omp")).toBe(feature);
    expect(featureForProvider([feature], "codex")).toBeUndefined();
    expect(featureForLegacyMessage([feature], "legacy.example.request")).toBe(feature);
    expect(featureForLegacyMessage([feature], "toString")).toBeUndefined();
  });
});

describe("a plugin that owns a migrated feature", () => {
  it("registers the reserved provider id and answers the plugin round trip", async () => {
    const host = await service([feature]);
    try {
      await host.installDirectory({ path: await plugin("gateway-owner", ownerSource) });
      const [registration] = host.getProviderRegistrations();
      expect(registration).toMatchObject({ id: "omp", derive: { from: "codex" } });
      expect(await registration!.derive!.resolve()).toMatchObject({
        status: "ready",
        env: { OPENAI_API_KEY: "key" },
        cacheKey: "k1",
      });
    } finally {
      await host.stopAllPlugins();
    }
  });

  it("routes a previous-release request to the owner and back to the install state", async () => {
    const host = await service([feature]);
    try {
      // No owner yet: the person is told to install the plugin.
      expect(host.routeLegacyMessage("legacy.example.request")).toEqual({
        kind: "moved",
        featureLabel: "Gateway",
        pluginId: "gateway-owner",
        access: feature.legacyAccess,
      });
      expect(host.routeLegacyMessage("aigateway.probe.request")).toBeUndefined();

      await host.installDirectory({ path: await plugin("gateway-owner", ownerSource) });
      const route = host.routeLegacyMessage("legacy.example.request");
      expect(route).toMatchObject({ kind: "delegate", responseType: "legacy.example.response" });
      expect(
        await (route as { invoke(input: unknown): Promise<unknown> }).invoke({
          requestId: "r1",
        }),
      ).toEqual({ heard: "r1", owned: ["gateway"] });

      await host.disablePlugin("gateway-owner");
      expect(host.routeLegacyMessage("legacy.example.request")?.kind).toBe("moved");
    } finally {
      await host.stopAllPlugins();
    }
  });
});

describe("telling subscribers the answered requests changed", () => {
  it("notifies when the owner starts and stops answering, even without a provider", async () => {
    const host = await service([feature]);
    const heard = vi.fn();
    host.subscribeProviderRegistrations(heard);
    try {
      await host.installDirectory({
        path: await plugin("gateway-owner", pluginSource(legacySnippet)),
      });
      expect(host.getProviderRegistrations()).toEqual([]);
      expect(heard).toHaveBeenCalledTimes(1);
      expect(host.routeLegacyMessage("legacy.example.request")?.kind).toBe("delegate");

      await host.disablePlugin("gateway-owner");
      expect(heard).toHaveBeenCalledTimes(2);
      expect(host.routeLegacyMessage("legacy.example.request")?.kind).toBe("moved");
    } finally {
      await host.stopAllPlugins();
    }
  });

  it("stays quiet for a plugin that answers nothing and registers no provider", async () => {
    const host = await service([feature]);
    const heard = vi.fn();
    host.subscribeProviderRegistrations(heard);
    try {
      await host.installDirectory({ path: await plugin("quiet", pluginSource()) });
      await host.disablePlugin("quiet");
      expect(heard).not.toHaveBeenCalled();
    } finally {
      await host.stopAllPlugins();
    }
  });
});

describe("a plugin that does not own the feature", () => {
  it("cannot take a built-in provider id", async () => {
    const host = await service([feature]);
    try {
      await expect(
        host.installDirectory({
          path: await plugin("intruder", pluginSource(providerSnippet)),
        }),
      ).rejects.toThrow(/cannot register builtin provider ID "omp"/u);
      expect(host.getProviderRegistrations()).toEqual([]);
    } finally {
      await host.stopAllPlugins();
    }
  });

  it("cannot take a built-in provider id when no feature has migrated", async () => {
    const host = await service([]);
    try {
      await expect(
        host.installDirectory({
          path: await plugin("gateway-owner", pluginSource(providerSnippet)),
        }),
      ).rejects.toThrow(/cannot register builtin provider ID/u);
    } finally {
      await host.stopAllPlugins();
    }
  });

  it("cannot answer another feature's request type", async () => {
    const host = await service([feature]);
    try {
      await expect(
        host.installDirectory({
          path: await plugin(
            "intruder",
            `export default function contribute(server) {
  server.handleLegacyMessage("legacy.example.request", async () => ({}));
  return () => {};
}`,
          ),
        }),
      ).rejects.toThrow(/cannot answer request type/u);
      expect(host.routeLegacyMessage("legacy.example.request")?.kind).toBe("moved");
    } finally {
      await host.stopAllPlugins();
    }
  });

  it("cannot register a derivation on an adapter the host does not offer", async () => {
    const host = await service([feature]);
    try {
      await expect(
        host.installDirectory({
          path: await plugin(
            "gateway-owner",
            `export default function contribute(server) {
  server.registerProvider({
    id: "omp", label: "x", connect: async () => { throw new Error("no"); },
    derive: { from: "claude", resolve: async () => ({ status: "unavailable", reason: "no" }) },
  });
  return () => {};
}`,
          ),
        }),
      ).rejects.toThrow(/Invalid derivation/u);
    } finally {
      await host.stopAllPlugins();
    }
  });
});
