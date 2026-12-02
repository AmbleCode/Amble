import { expect, test, vi } from "vitest";
import type { ProviderSnapshotManager } from "../../../../server/agent/provider-snapshot-manager.js";
import type { DaemonConfigStore } from "../../../../server/daemon-config-store.js";
import { createBotsResearchConfiguration } from "./index.js";
import { createConfiguredSourceWorker } from "../../../models/remote-models/index.js";

function fixture() {
  let config = {
    providers: {},
    mcp: {
      servers: {
        parallel: {
          type: "http",
          url: "https://search.parallel.ai/mcp",
          headers: { Authorization: "Bearer private-secret" },
        },
        other: { type: "http", url: "https://unrelated.example/mcp" },
      },
    },
  };
  let client = { fetchCatalog: vi.fn(async () => ({ models: [] })) };
  const entries = [
    {
      provider: "claude",
      label: "Claude",
      enabled: true,
      status: "ready",
      models: [
        { id: "chosen", label: "Chosen" },
        { id: "hidden", label: "Hidden", isSelectable: false },
      ],
    },
    { provider: "offline", enabled: false, status: "error", models: [{ id: "unavailable" }] },
  ];
  const listProviders = vi.fn(async (_options: unknown) => entries);
  const providers = {
    getAgentManagerProviderState: () => ({ clients: { claude: client } }),
    remoteModelSourceProviders: () => ["claude"],
    listProviders,
    remoteModelSourceIsolation: (_provider: string, options: { owner: boolean }) =>
      options.owner ? "claude" : null,
    remoteModelSourceOpenAiKey: () => null,
  } as unknown as ProviderSnapshotManager;
  const store = { get: () => config } as unknown as Pick<DaemonConfigStore, "get">;
  return {
    host: createBotsResearchConfiguration({ providers, store }),
    providers,
    store,
    listProviders,
    update: () => {
      config = { ...config, providers: { changed: {} } };
    },
    replaceClient: () => {
      client = { fetchCatalog: vi.fn(async () => ({ models: [] })) };
    },
  };
}
test("research lists existing selectable eligible models and registered fixed Parallel sources without credentials", async () => {
  const f = fixture();
  const status = await f.host.configuration();
  expect(status.models).toEqual([
    { provider: "claude", model: "chosen", label: "Claude · Chosen" },
  ]);
  expect(status.searchServers).toEqual([{ name: "parallel" }]);
  expect(JSON.stringify(status)).not.toContain("private-secret");
  expect(f.listProviders).toHaveBeenCalledWith({ cwd: null, providers: ["claude"], wait: true });
});
test("a changed provider configuration during catalog discovery denies the resulting setup", async () => {
  const f = fixture();
  f.listProviders.mockImplementation(async () => {
    f.update();
    return [];
  });
  await expect(f.host.configuration()).rejects.toThrow("SONG_RESEARCH_CHANGED");
});

test("agent topic-search setup lists only configured search names without warming any model catalog", () => {
  const f = fixture();
  const setup = f.host.searchConfiguration();
  expect(setup.searchServers).toEqual([{ name: "parallel" }]);
  expect(f.host.configurationCurrent(setup.revision)).toBe(true);
  expect(f.listProviders).not.toHaveBeenCalled();
  expect(JSON.stringify(setup)).not.toContain("private-secret");
  f.update();
  expect(f.host.configurationCurrent(setup.revision)).toBe(false);
});
test("native client replacement and saved configuration invalidate old source dispatch before a network operation", async () => {
  const f = fixture();
  const before = await f.host.configuration();
  expect(f.host.configurationCurrent(before.revision)).toBe(true);
  f.replaceClient();
  expect(f.host.configurationCurrent(before.revision)).toBe(false);
  await expect(
    f.host
      .search("parallel", before.revision, {
        serverId: "host",
        agentId: "agent",
        dotId: "dot",
        workspaceId: "workspace",
      })
      .call("web_search", {}, () => {}, new AbortController().signal),
  ).rejects.toThrow("SONG_RESEARCH_CHANGED");
  const next = await f.host.configuration();
  f.update();
  expect(f.host.configurationCurrent(next.revision)).toBe(false);
});
test("canonical no-tool source adapter keeps permission denial and Owner-only native admission", () => {
  const f = fixture();
  let owner = true;
  const isolation = vi
    .spyOn(f.providers, "remoteModelSourceIsolation")
    .mockImplementation((_provider, options) => (options?.owner ? "codex" : null));
  const worker = createConfiguredSourceWorker({
    providers: f.providers,
    store: f.store,
    owner: () => owner,
    assertAuthorized: () => {},
  });
  expect(worker.getInferenceConfig("codex")).toEqual({ isolation: "codex", providerOptions: {} });
  owner = false;
  expect(worker.getInferenceConfig("codex")).toBeNull();
  isolation.mockReturnValue("opencode");
  expect(worker.getInferenceConfig("opencode")).toEqual({
    isolation: "opencode",
    providerOptions: { permission: "deny" },
  });
});
