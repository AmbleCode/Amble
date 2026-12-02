import { afterEach, expect, test, vi } from "vitest";
import * as computerUse from "../../../features/safety/computer-use/index.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createPaseoToolCatalog, type PaseoToolHostDependencies } from "./paseo-tools.js";

afterEach(() => vi.restoreAllMocks());

function fixture(enabled = true, supported = true, disabledTools: string[] = []) {
  const logger = createTestLogger();
  vi.spyOn(logger, "child").mockReturnValue(logger);
  const error = vi.spyOn(logger, "error");
  const desktopCall = vi.fn();
  const songAction = vi.fn();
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
    songComputer: {
      service: { action: songAction },
      resolve: async () => null,
      isSpecialist: async () => true,
    },
    computerUse: {
      state: () => ({ enabled, appAllowlist: [] }),
      status: () => ({ supported }),
      call: desktopCall,
    },
  } as unknown as PaseoToolHostDependencies;
  return { build: () => createPaseoToolCatalog(options), options, error, desktopCall, songAction };
}

test("the combined Music and desktop catalog never registers a tool name twice", () => {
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
    expect(catalog.getTool("music_browser_snapshot")).toBeDefined();
    expect(registered.length).toBe(new Set(registered).size);
    expect(f.error).not.toHaveBeenCalled();
    for (const name of [...computerUse.COMPUTER_USE_TOOL_NAMES, "desktop_request_app_access"]) {
      expect(catalog.getTool(name)?.name).toBe(name);
    }
  } finally {
    vi.unstubAllEnvs();
  }
});

test("Music clicks and desktop clicks retain distinct handlers in the combined catalog", async () => {
  const f = fixture();
  f.desktopCall.mockResolvedValue({ content: [{ type: "text", text: "desktop result" }] });
  const catalog = f.build();
  await expect(catalog.getTool("music_browser_click")!.handler({}, {})).resolves.toMatchObject({
    isError: true,
    structuredContent: { code: "SONG_COMPUTER_DENIED" },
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
  expect(f.songAction).not.toHaveBeenCalled();
});

test("provider desktop denylist entries preserve the separate Music browser tools", () => {
  const catalog = fixture(true, true, [
    "desktop_click",
    "desktop_scroll",
    "desktop_request_app_access",
  ]).build();
  for (const name of ["desktop_click", "desktop_scroll", "desktop_request_app_access"]) {
    expect(catalog.getTool(name)).toBeUndefined();
  }
  for (const name of ["music_browser_click", "music_browser_scroll", "music_browser_snapshot"]) {
    expect(catalog.getTool(name)?.name).toBe(name);
  }
});

test.each(["test", "development", "production"])(
  "a duplicate registrant fails closed in %s",
  async (mode) => {
    vi.stubEnv("NODE_ENV", mode);
    const bindings = computerUse.createComputerUseToolBindings;
    vi.spyOn(computerUse, "createComputerUseToolBindings").mockImplementation((options) => [
      { ...bindings(options)[0]!, name: "music_browser_snapshot" as never },
    ]);
    try {
      const f = fixture();
      if (mode !== "production") {
        expect(f.build).toThrow("PASEO_TOOL_DUPLICATE_REGISTRATION: music_browser_snapshot");
        return;
      }
      const catalog = f.build();
      expect(f.error).toHaveBeenCalledWith(
        expect.objectContaining({
          code: "PASEO_TOOL_DUPLICATE_REGISTRATION",
          name: "music_browser_snapshot",
        }),
        expect.any(String),
      );
      await expect(catalog.executeTool("music_browser_snapshot", {})).resolves.toMatchObject({
        isError: true,
        structuredContent: { code: "SONG_COMPUTER_DENIED" },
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
    { ...bindings(options)[0]!, name: "music_browser_snapshot" as never },
  ]);
  expect(fixture(true, true, ["music_browser_snapshot"]).build).toThrow(
    "PASEO_TOOL_DUPLICATE_REGISTRATION: music_browser_snapshot",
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
      { ...bindings(options)[0]!, name: "music_browser_snapshot" as never },
    ]);
    try {
      const f = fixture();
      await expect(f.build().executeTool("music_browser_snapshot", {})).resolves.toMatchObject({
        isError: true,
        structuredContent: { code: "SONG_COMPUTER_DENIED" },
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
  "disabled/unsupported desktop control preserves Music denial guidance (enabled=%s supported=%s)",
  async (enabled, supported) => {
    const f = fixture(enabled, supported);
    const result = await f.build().executeTool("music_browser_snapshot", {});
    expect(result).toMatchObject({
      isError: true,
      structuredContent: {
        code: "SONG_COMPUTER_DENIED",
        hint: expect.stringContaining("Bots only"),
      },
    });
    expect(f.desktopCall).not.toHaveBeenCalled();
    expect(f.songAction).not.toHaveBeenCalled();
  },
);

function duplicateSnapshot() {
  const bindings = computerUse.createComputerUseToolBindings;
  vi.spyOn(computerUse, "createComputerUseToolBindings").mockImplementation((options) => [
    { ...bindings(options)[0]!, name: "music_browser_snapshot" as never },
    { ...bindings(options)[0]!, name: "music_browser_snapshot" as never },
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
        name: "music_browser_snapshot",
      }),
      expect.any(String),
    );
    // The rest of the catalog survives and the first (Music) handler is still the one registered.
    expect(catalog.getTool("music_browser_click")).toBeDefined();
    await expect(catalog.executeTool("music_browser_snapshot", {})).resolves.toMatchObject({
      structuredContent: { code: "SONG_COMPUTER_DENIED" },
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
    expect(() => createPaseoToolCatalog(options)).toThrow("PASEO_TOOL_DUPLICATE_REGISTRATION");
    vi.stubEnv("NODE_ENV", "test");
    expect(() =>
      createPaseoToolCatalog({ ...options, duplicateRegistration: "log" }),
    ).not.toThrow();
  } finally {
    vi.unstubAllEnvs();
  }
});

test.each([
  ["desktop_click", true],
  ["desktop_request_app_access", false],
  ["music_browser_click", true],
  ["music_browser_snapshot", false],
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
  } as unknown as PaseoToolHostDependencies;
  const catalog = createPaseoToolCatalog(options);
  expect(catalog.getTool("fine_tool")).toBeDefined();
  expect(catalog.getTool(name)?.title).not.toBe("t");
  expect(f.error).toHaveBeenCalledWith(
    expect.objectContaining({ code: "PLUGIN_TOOL_RESERVED_NAME", name }),
    expect.any(String),
  );
});
