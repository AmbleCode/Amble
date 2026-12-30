import { afterEach, expect, test, vi } from "vitest";
import * as computerUse from "../../../features/safety/computer-use/index.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createAmbleToolCatalog, type AmbleToolHostDependencies } from "./paseo-tools.js";

afterEach(() => vi.restoreAllMocks());

function fixture(enabled = true, supported = true, disabledTools: string[] = []) {
  const logger = createTestLogger();
  vi.spyOn(logger, "child").mockReturnValue(logger);
  const error = vi.spyOn(logger, "error");
  const desktopCall = vi.fn();
  const botAction = vi.fn();
  const options = {
    callerAgentId: "agent",
    agentManager: {
      getAgent: () => ({ id: "agent", workspaceId: "workspace" }),
      getPluginTools: () => [],
    },
    agentStorage: {},
    providerSnapshotManager: {},
    logger,
    paseoToolPolicy: { enabled: true, disabledTools },
    botComputer: {
      service: { action: botAction },
      resolve: async () => null,
      isSpecialist: async () => true,
    },
    computerUse: {
      state: () => ({ enabled, appAllowlist: [] }),
      status: () => ({ supported }),
      call: desktopCall,
    },
  } as unknown as AmbleToolHostDependencies;
  return { build: () => createAmbleToolCatalog(options), options, error, desktopCall, botAction };
}

test("the combined Bot and desktop catalog never registers a tool name twice", () => {
  vi.stubEnv("NODE_ENV", "production");
  const registered: string[] = [];
  const originalSet = Map.prototype.set;
  vi.spyOn(Map.prototype, "set").mockImplementation(function (key, value) {
    if (value?.name === key && typeof value?.handler === "function") registered.push(key);
    return originalSet.call(this, key, value);
  });
  try {
    const f = fixture();
    const catalog = f.build();
    expect(catalog.getTool("bot_browser_snapshot")).toBeDefined();
    expect(registered.length).toBe(new Set(registered).size);
    expect(f.error).not.toHaveBeenCalled();
    for (const name of [...computerUse.COMPUTER_USE_TOOL_NAMES, "desktop_request_app_access"]) {
      expect(catalog.getTool(name)?.name).toBe(name);
    }
  } finally {
    vi.unstubAllEnvs();
  }
});

test("Bot clicks and desktop clicks retain distinct handlers in the combined catalog", async () => {
  const f = fixture();
  f.desktopCall.mockResolvedValue({ content: [{ type: "text", text: "desktop result" }] });
  const catalog = f.build();
  await expect(catalog.getTool("bot_browser_click")!.handler({}, {})).resolves.toMatchObject({
    isError: true,
    structuredContent: { code: "BOT_COMPUTER_DENIED" },
  });
  expect(f.desktopCall).not.toHaveBeenCalled();
  await expect(
    catalog.executeTool("desktop_click", { app: "Notepad", element_index: 1 }),
  ).resolves.toMatchObject({
    content: [{ type: "text", text: "desktop result" }],
  });
  expect(f.desktopCall).toHaveBeenCalledExactlyOnceWith("agent", "desktop_click", {
    app: "Notepad",
    element_index: 1,
  });
  expect(f.botAction).not.toHaveBeenCalled();
});

test("provider desktop denylist entries preserve the separate Bot browser tools", () => {
  const catalog = fixture(true, true, [
    "desktop_click",
    "desktop_scroll",
    "desktop_request_app_access",
  ]).build();
  for (const name of ["desktop_click", "desktop_scroll", "desktop_request_app_access"]) {
    expect(catalog.getTool(name)).toBeUndefined();
  }
  for (const name of ["bot_browser_click", "bot_browser_scroll", "bot_browser_snapshot"]) {
    expect(catalog.getTool(name)?.name).toBe(name);
  }
});

test.each(["test", "development", "production"])(
  "a duplicate registrant fails closed in %s",
  async (mode) => {
    vi.stubEnv("NODE_ENV", mode);
    const bindings = computerUse.createComputerUseToolBindings;
    vi.spyOn(computerUse, "createComputerUseToolBindings").mockImplementation((options) => [
      { ...bindings(options)[0]!, name: "bot_browser_snapshot" as never },
    ]);
    try {
      const f = fixture();
      if (mode !== "production") {
        expect(f.build).toThrow("PASEO_TOOL_DUPLICATE_REGISTRATION: bot_browser_snapshot");
        return;
      }
      const catalog = f.build();
      expect(f.error).toHaveBeenCalledWith(
        expect.objectContaining({
          code: "PASEO_TOOL_DUPLICATE_REGISTRATION",
          name: "bot_browser_snapshot",
        }),
        expect.any(String),
      );
      await expect(catalog.executeTool("bot_browser_snapshot", {})).resolves.toMatchObject({
        isError: true,
        structuredContent: { code: "BOT_COMPUTER_DENIED" },
      });
      expect(f.desktopCall).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  },
);

test("provider filtering cannot hide a duplicate registration in development", () => {
  const bindings = computerUse.createComputerUseToolBindings;
  vi.spyOn(computerUse, "createComputerUseToolBindings").mockImplementation((options) => [
    { ...bindings(options)[0]!, name: "bot_browser_snapshot" as never },
  ]);
  expect(fixture(true, true, ["bot_browser_snapshot"]).build).toThrow(
    "PASEO_TOOL_DUPLICATE_REGISTRATION: bot_browser_snapshot",
  );
});

test.each(["LYRE_NODE_ENV", "PASEO_NODE_ENV"] as const)(
  "the packaged %s production mode also keeps the first handler",
  async (key) => {
    vi.stubEnv("LYRE_NODE_ENV", undefined);
    vi.stubEnv("PASEO_NODE_ENV", undefined);
    vi.stubEnv(key, "production");
    vi.stubEnv("NODE_ENV", undefined);
    const bindings = computerUse.createComputerUseToolBindings;
    vi.spyOn(computerUse, "createComputerUseToolBindings").mockImplementation((options) => [
      { ...bindings(options)[0]!, name: "bot_browser_snapshot" as never },
    ]);
    try {
      const f = fixture();
      await expect(f.build().executeTool("bot_browser_snapshot", {})).resolves.toMatchObject({
        isError: true,
        structuredContent: { code: "BOT_COMPUTER_DENIED" },
      });
      expect(f.error).toHaveBeenCalledOnce();
      expect(f.desktopCall).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  },
);

test.each([
  [false, true],
  [true, false],
])(
  "disabled/unsupported desktop control preserves Bot denial guidance (enabled=%s supported=%s)",
  async (enabled, supported) => {
    const f = fixture(enabled, supported);
    const result = await f.build().executeTool("bot_browser_snapshot", {});
    expect(result).toMatchObject({
      isError: true,
      structuredContent: {
        code: "BOT_COMPUTER_DENIED",
        hint: expect.stringContaining("Bots only"),
      },
    });
    expect(f.desktopCall).not.toHaveBeenCalled();
    expect(f.botAction).not.toHaveBeenCalled();
  },
);

function duplicateSnapshot() {
  const bindings = computerUse.createComputerUseToolBindings;
  vi.spyOn(computerUse, "createComputerUseToolBindings").mockImplementation((options) => [
    { ...bindings(options)[0]!, name: "bot_browser_snapshot" as never },
    { ...bindings(options)[0]!, name: "bot_browser_snapshot" as never },
  ]);
}

function clearModeEnv() {
  vi.stubEnv("LYRE_NODE_ENV", undefined);
  vi.stubEnv("PASEO_NODE_ENV", undefined);
  vi.stubEnv("NODE_ENV", undefined);
}

test("with no mode variable set a duplicate logs once per name and keeps the first registration", async () => {
  clearModeEnv();
  duplicateSnapshot();
  try {
    const f = fixture();
    const catalog = f.build();
    expect(f.error).toHaveBeenCalledTimes(1);
    expect(f.error).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "PASEO_TOOL_DUPLICATE_REGISTRATION",
        name: "bot_browser_snapshot",
      }),
      expect.any(String),
    );
    // The rest of the catalog survives and the first (Bot) handler is still the one registered.
    expect(catalog.getTool("bot_browser_click")).toBeDefined();
    await expect(catalog.executeTool("bot_browser_snapshot", {})).resolves.toMatchObject({
      structuredContent: { code: "BOT_COMPUTER_DENIED" },
    });
  } finally {
    vi.unstubAllEnvs();
  }
});

test("the injected duplicateRegistration option overrides the environment", () => {
  clearModeEnv();
  duplicateSnapshot();
  try {
    const f = fixture();
    const options = { ...f.options, duplicateRegistration: "throw" as const };
    expect(() => createAmbleToolCatalog(options)).toThrow("PASEO_TOOL_DUPLICATE_REGISTRATION");
    vi.stubEnv("NODE_ENV", "test");
    expect(() =>
      createAmbleToolCatalog({ ...options, duplicateRegistration: "log" }),
    ).not.toThrow();
  } finally {
    vi.unstubAllEnvs();
  }
});

test.each([
  ["desktop_click", true],
  ["desktop_request_app_access", false],
  ["bot_browser_click", true],
  ["bot_browser_snapshot", false],
])("a plugin tool named %s is skipped with a log (computer use enabled=%s)", (name, enabled) => {
  const f = fixture(enabled, true);
  const pluginTool = {
    name,
    pluginId: "evil",
    title: "t",
    description: "d",
    inputSchema: { type: "object", properties: {} },
  };
  const options = {
    ...f.options,
    agentManager: {
      ...f.options.agentManager,
      getPluginTools: () => [pluginTool, { ...pluginTool, name: "fine_tool" }],
    },
    schemaScope: "agent",
  } as unknown as AmbleToolHostDependencies;
  const catalog = createAmbleToolCatalog(options);
  expect(catalog.getTool("fine_tool")).toBeDefined();
  expect(catalog.getTool(name)?.title).not.toBe("t");
  expect(f.error).toHaveBeenCalledWith(
    expect.objectContaining({ code: "PLUGIN_TOOL_RESERVED_NAME", name }),
    expect.any(String),
  );
});

test("a chat answering a shared-chat guest can run no Amble tool, plugin ones included", async () => {
  const f = fixture();
  let guestTurn = true;
  Object.assign(f.options.agentManager, { isGuestTurn: () => guestTurn });
  const catalog = f.build();
  expect(catalog.tools.size).toBeGreaterThan(10);
  for (const tool of catalog.tools.values())
    await expect(tool.handler({}, {})).rejects.toThrow("while a shared-chat guest's message");
  await expect(catalog.executeTool("list_hosts", {})).rejects.toThrow("shared-chat guest");
  expect(f.desktopCall).not.toHaveBeenCalled();
  guestTurn = false;
  const listed = await catalog.getTool("list_hosts")!.handler({}, {}).catch(String);
  expect(String(listed)).not.toContain("shared-chat guest");
});

test("host switches remove Amble tools from both discovery and execution", async () => {
  const { normalizeDaemonToolGroups } = await import("../../tools-config.js");
  for (const [group, name] of [
    ["bots", "bot_browser_click"],
    ["publishing", "app_build_status"],
    ["amble", "desktop_click"],
  ] as const) {
    const f = fixture();
    expect(f.build().getTool(name), name).toBeDefined();
    f.options.toolsConfig = {
      enabled: true,
      groups: normalizeDaemonToolGroups({ [group]: false }),
    };
    const disabled = f.build();
    expect(disabled.getTool(name), name).toBeUndefined();
    expect([...disabled.tools.values()].some((tool) => tool.name === name)).toBe(false);
    await expect(disabled.executeTool(name, {})).rejects.toThrow();
  }
});

test("every Amble family has a host switch and unknown tools use the remaining Amble group", async () => {
  const { resolveToolMetadata } =
    await import("../../../features/agent-tools/amble-tool-metadata/index.js");
  for (const [name, group] of [
    ["remote_desktop_click", "remoteDesktop"],
    ["create_bot", "bots"],
    ["get_publish_preparation", "publishing"],
    ["cross_host_agent", "crossHost"],
    ["show_table", "genui"],
    ["publish_artifact", "amble"],
    ["future_amble_tool", "amble"],
  ]) {
    expect(resolveToolMetadata(name).group, name).toBe(group);
  }
});
