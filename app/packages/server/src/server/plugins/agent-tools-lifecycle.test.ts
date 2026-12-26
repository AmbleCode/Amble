import { expect, test, vi } from "vitest";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { PluginRuntime } from "./runtime.js";
import { PluginService } from "./index.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

test("native runtime invocation requires an advertised action and exact live generation", async () => {
  const plugin = {
    id: "editor",
    agentToolGeneration: "one",
    agentTools: [
      {
        method: "edit",
        title: "Edit",
        description: "Edit a clip",
        inputSchema: {},
      },
    ],
  };
  const plugins = new Map<string, unknown>([["editor", plugin]]);
  const invoke = vi.fn(async () => ({ revision: "two" }));
  const runtime = Object.assign(Object.create(PluginRuntime.prototype) as PluginRuntime, {
    plugins,
    invoke,
  });
  expect(runtime.getAgentTools()).toEqual([
    { id: "editor", generation: "one", actions: plugin.agentTools },
  ]);
  await expect(runtime.invokeAgentTool("editor", "private_rpc", "one", {})).rejects.toThrow(
    "EXTENSION_TOOL_UNAVAILABLE",
  );
  await expect(runtime.invokeAgentTool("editor", "edit", "old", {})).rejects.toThrow(
    "EXTENSION_TOOL_UNAVAILABLE",
  );
  expect(invoke).not.toHaveBeenCalled();
  expect(await runtime.invokeAgentTool("editor", "edit", "one", {})).toEqual({ revision: "two" });
  invoke.mockImplementation(async () => {
    plugins.delete("editor");
    return { revision: "stale" };
  });
  await expect(runtime.invokeAgentTool("editor", "edit", "one", {})).rejects.toThrow(
    "EXTENSION_TOOL_CHANGED",
  );
});

test("service lists additive contribution kinds for loaded plugins", async () => {
  const service = Object.assign(Object.create(PluginService.prototype) as PluginService, {
    configStore: {
      get: () => ({
        pluginsEnabled: true,
        plugins: {
          editor: { path: "/tmp/editor" },
          appearance: { path: "/tmp/appearance" },
          provider: { path: "/tmp/provider" },
        },
      }),
    },
    runtime: {
      catalog: () => [
        { id: "editor", clientBundle: "editor.js" },
        { id: "appearance", clientBundle: "appearance.js" },
        { id: "provider", clientBundle: "" },
      ],
      getAgentTools: () => [
        {
          id: "editor",
          generation: "one",
          actions: [{ method: "edit", title: "Edit", description: "Edit", inputSchema: {} }],
        },
      ],
    },
    managedSources: undefined,
    dependencies: {},
    errors: new Map(),
  });
  const items = await service.listPlugins();
  expect(items.find((item) => item.id === "editor")).toMatchObject({
    kinds: ["tool", "interface"],
    agentToolCount: 1,
  });
  expect(items.find((item) => item.id === "appearance")?.kinds).toEqual(["interface"]);
  expect(items.find((item) => item.id === "provider")).not.toHaveProperty("kinds");
});

test("service reports categories only from readable valid manifests, independently of contributions", async () => {
  const root = await createTempDir("amble-plugin-categories-", { cleanup: "manual" });
  try {
    const manifests = {
      addon: JSON.stringify({ id: "addon", category: "addon" }),
      plugin: JSON.stringify({ id: "plugin", category: "plugin" }),
      undeclared: JSON.stringify({ id: "undeclared" }),
      invalid: JSON.stringify({ id: "invalid", category: "extension" }),
      malformed: "{",
    };
    const plugins: Record<string, { path: string; enabled?: boolean }> = {
      missing: { path: path.join(root, "missing") },
    };
    for (const [id, manifest] of Object.entries(manifests)) {
      const directory = path.join(root, id);
      await mkdir(directory);
      await writeFile(path.join(directory, "paseo-plugin.json"), manifest);
      plugins[id] = { path: directory, enabled: id !== "addon" };
    }
    const service = Object.assign(Object.create(PluginService.prototype) as PluginService, {
      configStore: { get: () => ({ pluginsEnabled: true, plugins }) },
      runtime: {
        catalog: () => [
          { id: "undeclared", clientBundle: "editor.js" },
          { id: "missing", clientBundle: "editor.js" },
        ],
        getAgentTools: () =>
          ["undeclared", "missing"].map((id) => ({
            id,
            generation: "one",
            actions: [{ method: "edit", title: "Edit", description: "Edit", inputSchema: {} }],
          })),
      },
      managedSources: undefined,
      dependencies: {},
      errors: new Map(),
    });
    const items = await service.listPlugins();
    expect(items.find((item) => item.id === "addon")).toMatchObject({
      category: "addon",
      status: "disabled",
    });
    for (const id of ["plugin", "undeclared"]) {
      expect(items.find((item) => item.id === id)).toMatchObject({ category: "plugin" });
    }
    for (const id of ["missing", "invalid", "malformed"]) {
      expect(items.find((item) => item.id === id)).not.toHaveProperty("category");
    }
    expect(items.filter((item) => item.category === "addon").map((item) => item.id)).toEqual([
      "addon",
    ]);
    expect(items.find((item) => item.id === "missing")).toMatchObject({
      kinds: ["tool", "interface"],
      agentToolCount: 1,
    });
    await rm(path.join(root, "addon", "paseo-plugin.json"));
    expect((await service.listPlugins()).find((item) => item.id === "addon")).not.toHaveProperty(
      "category",
    );
  } finally {
    await removeTempDir(root);
  }
});

test("service gates tools immediately on per-extension disable and rechecks outgoing results", async () => {
  let enabled = true;
  const invokeAgentTool = vi.fn(async () => ({ revision: "two" }));
  const service = Object.assign(Object.create(PluginService.prototype) as PluginService, {
    globalStartsBlocked: false,
    configStore: {
      get: () => ({ plugins: { editor: { enabled } } }),
    },
    runtime: {
      getAgentTools: () => [{ id: "editor", generation: "one", actions: [] }],
      isAgentToolCurrent: (id: string, generation: string) =>
        id === "editor" && generation === "one",
      invokeAgentTool,
    },
  });
  expect(service.isAgentToolCurrent("editor", "one")).toBe(true);
  enabled = false;
  expect(service.getAgentTools()).toEqual([]);
  await expect(service.invokeAgentTool("editor", "edit", "one", {})).rejects.toThrow(
    "EXTENSION_TOOL_UNAVAILABLE",
  );
  expect(invokeAgentTool).not.toHaveBeenCalled();
  enabled = true;
  invokeAgentTool.mockImplementation(async () => {
    enabled = false;
    return { revision: "two" };
  });
  await expect(service.invokeAgentTool("editor", "edit", "one", {})).rejects.toThrow(
    "EXTENSION_TOOL_CHANGED",
  );
  expect(service.getAgentTools()).toEqual([]);
});

function switchService(
  config: {
    pluginsEnabled?: boolean;
    plugins?: Record<string, { enabled?: boolean; path?: string }>;
  },
  blocked: boolean,
) {
  const invoke = vi.fn(async () => "ok");
  const runtimeTools = [{ id: "editor", generation: "one", actions: [] }];
  const service = Object.assign(Object.create(PluginService.prototype) as PluginService, {
    globalStartsBlocked: blocked,
    builtinPluginIds: new Set(["builtin-one"]),
    dependencies: { home: path.resolve("switch-home") },
    configStore: { get: () => config },
    runtime: { invoke, getAgentTools: () => runtimeTools },
  });
  return { service, invoke };
}

test("a missing or on plugin switch never gates installed plugins", async () => {
  for (const pluginsEnabled of [undefined, true]) {
    const { service, invoke } = switchService(
      { pluginsEnabled, plugins: { editor: { enabled: true } } },
      false,
    );
    expect(service.getAgentTools().map((extension) => extension.id)).toEqual(["editor"]);
    expect(await service.invokePluginRpc("editor", "edit", {})).toBe("ok");
    expect(invoke).toHaveBeenCalledTimes(1);
  }
});

test("the plugin switch hides a third-party plugin's tools and keeps an Amble add-on's", () => {
  const toolsFor = (sourcePath: string) =>
    switchService(
      { pluginsEnabled: false, plugins: { editor: { path: sourcePath } } },
      false,
    ).service.getAgentTools();

  expect(toolsFor(path.resolve("checkout", "editor"))).toEqual([]);
  expect(
    toolsFor(path.resolve("switch-home", "addons", "editor-0.2.0-0a1b2c3d")).map(({ id }) => id),
  ).toEqual(["editor"]);
});

test("a per-add-on disable still hides its tools; installed state is untouched", () => {
  const config = { plugins: { editor: { enabled: false }, other: { enabled: true } } };
  const { service } = switchService(config, false);
  expect(service.getAgentTools()).toEqual([]);
  expect(config.plugins).toEqual({ editor: { enabled: false }, other: { enabled: true } });
});

test("installed add-on tools stay hidden before start and after shutdown", () => {
  const { service } = switchService({ plugins: { editor: { enabled: true } } }, true);
  expect(service.getAgentTools()).toEqual([]);
  expect(service.isAgentToolCurrent("editor", "one")).toBe(false);
});
