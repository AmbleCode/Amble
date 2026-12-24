import { beforeEach, expect, test, vi } from "vitest";
import { createTestLogger } from "../../../../test-utils/test-logger.js";

const fixture = vi.hoisted(() => {
  const state = {
    version: vi.fn(),
    legacyOptions: [] as unknown[],
    v2Options: [] as Record<string, unknown>[],
    setupCalls: [] as string[],
    warmed: [] as string[],
    setup: {
      check: vi.fn(
        async (): Promise<{ auth: "required" | "authenticated" }> => ({
          auth: "required",
        }),
      ),
      login: vi.fn(async () => ({ auth: "authenticated" as const })),
      cancel: vi.fn(async () => {}),
    },
  };
  class Client {
    readonly capabilities = { supportsStreaming: true };
    constructor(private readonly generation: string) {}
    async isAvailable() {
      return true;
    }
    async checkInstallation() {
      return true;
    }
    async getDiagnostic() {
      return { diagnostic: "configured storage" };
    }
    async warm() {
      state.warmed.push(this.generation);
    }
    createNativeAccountSetup() {
      state.setupCalls.push(this.generation);
      return state.setup;
    }
    async fetchCatalog() {
      return {
        models: [{ provider: "opencode", id: this.generation, label: this.generation }],
        modes: [],
      };
    }
    async shutdown() {}
  }
  class Legacy extends Client {
    constructor(_logger: unknown, _settings: unknown, options: unknown) {
      super("v1");
      state.legacyOptions.push(options);
    }
  }
  class V2 extends Client {
    constructor(options: Record<string, unknown>) {
      super("v2");
      state.v2Options.push(options);
    }
  }
  return { state, Legacy, V2 };
});

vi.mock("../../../../utils/spawn.js", async (original) => ({
  ...(await original<typeof import("../../../../utils/spawn.js")>()),
  execCommand: fixture.state.version,
}));
vi.mock("../opencode-agent.js", () => ({
  OpenCodeAgentClient: fixture.Legacy,
  resolveOpenCodeCreateConfig: (input: unknown) => input,
  isOpenCodeCreateConfigUnattended: () => false,
}));
vi.mock("./v2/agent.js", () => ({ OpenCodeV2AgentClient: fixture.V2 }));

import { OpenCodeRuntimeClient } from "./runtime-client.js";

beforeEach(() => {
  fixture.state.version.mockReset().mockResolvedValue({ stdout: "opencode v2.1.2", stderr: "" });
  fixture.state.legacyOptions.length = 0;
  fixture.state.v2Options.length = 0;
  fixture.state.setupCalls.length = 0;
  fixture.state.warmed.length = 0;
  fixture.state.setup.check.mockReset().mockResolvedValue({ auth: "required" });
  fixture.state.setup.login.mockClear();
  fixture.state.setup.cancel.mockClear();
});

test("v2 selection forwards the configured environment and all injected safety owners", async () => {
  const settings = {
    command: { mode: "replace" as const, argv: ["configured-opencode", "prefix"] },
    env: { XDG_DATA_HOME: "/amble/v2-data" },
  };
  const deps = {
    inspectLocalModel: vi.fn(),
    continuationResolver: vi.fn(),
    snapshotLinker: vi.fn(),
    decorateV2ServerEnv: vi.fn(),
  };
  const client = new OpenCodeRuntimeClient(createTestLogger(), settings, deps as never);
  try {
    expect((await client.fetchCatalog({ scope: "global", force: false })).models[0]?.id).toBe("v2");
    expect(fixture.state.v2Options).toEqual([expect.objectContaining({ ...deps, settings })]);
    expect(fixture.state.version).toHaveBeenCalledWith(
      "configured-opencode",
      ["prefix", "--version"],
      expect.objectContaining({ envOverlay: expect.objectContaining(settings.env) }),
    );
    await client.warm();
    expect(fixture.state.warmed).toEqual(["v2"]);
  } finally {
    await client.shutdown();
  }
});

test("v1 commands keep their adapter and native setup owner", async () => {
  fixture.state.version.mockResolvedValue({ stdout: "1.18.30", stderr: "" });
  const client = new OpenCodeRuntimeClient(createTestLogger());
  try {
    expect((await client.fetchCatalog({ scope: "global", force: false })).models[0]?.id).toBe("v1");
    await client.createNativeAccountSetup({ service: "openai", openUrl: vi.fn() })!.check();
    expect(fixture.state.setupCalls).toEqual(["v1"]);
    expect(fixture.state.v2Options).toEqual([]);
  } finally {
    await client.shutdown();
  }
});

test("a timed-out version check never starts the v1 API against an unknown binary", async () => {
  fixture.state.version.mockRejectedValueOnce(
    Object.assign(new Error("timeout"), { killed: true, signal: "SIGTERM" }),
  );
  const client = new OpenCodeRuntimeClient(createTestLogger());
  try {
    await expect(client.fetchCatalog({ scope: "global", force: false })).rejects.toThrow(
      "OPENCODE_VERSION_UNVERIFIED",
    );
    expect(fixture.state.v2Options).toEqual([]);
    expect((await client.fetchCatalog({ scope: "global", force: false })).models[0]?.id).toBe("v2");
    expect(fixture.state.version).toHaveBeenCalledTimes(2);
  } finally {
    await client.shutdown();
  }
});

test("native setup cancellation retires a late authenticated result", async () => {
  let complete!: (value: { auth: "authenticated" }) => void;
  fixture.state.setup.check.mockImplementation(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const client = new OpenCodeRuntimeClient(createTestLogger());
  const setup = client.createNativeAccountSetup({ service: "openai", openUrl: vi.fn() })!;
  try {
    const checking = setup.check();
    const rejected = expect(checking).rejects.toThrow("PROVIDER_SETUP_CLOSED");
    await vi.waitFor(() => expect(fixture.state.setup.check).toHaveBeenCalledOnce());
    await setup.cancel();
    complete({ auth: "authenticated" });
    await rejected;
    expect(fixture.state.setupCalls).toEqual(["v2"]);
    expect(fixture.state.setup.cancel).toHaveBeenCalledOnce();
  } finally {
    await client.shutdown();
  }
});

test("cancelling during version selection never creates a native login owner", async () => {
  let complete!: (value: { stdout: string; stderr: string }) => void;
  fixture.state.version.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  const client = new OpenCodeRuntimeClient(createTestLogger());
  const setup = client.createNativeAccountSetup({ service: "openai", openUrl: vi.fn() })!;
  try {
    const checking = setup.check();
    const rejected = expect(checking).rejects.toThrow("PROVIDER_SETUP_CLOSED");
    await vi.waitFor(() => expect(fixture.state.version).toHaveBeenCalledOnce());
    await setup.cancel();
    complete({ stdout: "2.1.2", stderr: "" });
    await rejected;
    expect(fixture.state.setupCalls).toEqual([]);
  } finally {
    await client.shutdown();
  }
});

test("the production registry selects v2 for the configured v2 command", async () => {
  const { buildProviderRegistry } = await import("../../provider-registry.js");
  const registry = buildProviderRegistry(createTestLogger(), {
    providerOverrides: { opencode: { enabled: true, command: ["managed-opencode"] } },
  });
  const client = registry.opencode!.createClient(createTestLogger());
  try {
    expect((await client.fetchCatalog({ scope: "global", force: false })).models[0]?.id).toBe("v2");
  } finally {
    await client.shutdown?.();
  }
});

test("borrowed inference retains the managed CLI/storage while replacing account configuration", async () => {
  const { borrowedOpenCodeRuntime } = await import("./borrowed-runtime.js");
  const command = { mode: "replace" as const, argv: ["managed-v2-opencode"] };
  const borrowed = {
    OPENCODE_CONFIG_CONTENT: "borrowed-provider",
    AMBLE_REMOTE_INFERENCE_KEY: "route",
  };
  const settings = borrowedOpenCodeRuntime(
    {
      command,
      env: {
        PATH: "private-node",
        XDG_DATA_HOME: "v2-history",
        OPENCODE_DB: "chosen-db",
        OPENAI_API_KEY: "unrelated-secret",
        AMBLE_OPENCODE_ACCOUNT_HOME: "account-home",
        OPENCODE_CONFIG_CONTENT: "unrelated-profile",
      },
    },
    borrowed,
  );
  expect(settings).toEqual({
    command,
    env: {
      PATH: "private-node",
      XDG_DATA_HOME: "v2-history",
      OPENCODE_DB: "chosen-db",
      ...borrowed,
    },
  });
  const client = new OpenCodeRuntimeClient(createTestLogger(), settings);
  try {
    await client.fetchCatalog({ scope: "global", force: false });
    expect(fixture.state.v2Options[0]?.settings).toEqual(settings);
    expect(fixture.state.version).toHaveBeenCalledWith(
      "managed-v2-opencode",
      ["--version"],
      expect.objectContaining({ envOverlay: expect.objectContaining(settings.env) }),
    );
  } finally {
    await client.shutdown();
  }
});

test("v2 diagnostics keep authentication unverified and avoid the legacy auth command", async () => {
  const client = new OpenCodeRuntimeClient(createTestLogger());
  try {
    const { diagnostic } = await client.getDiagnostic();
    expect(diagnostic).toContain("Auth: Not checked. Check account setup on this host.");
    expect(fixture.state.version.mock.calls.every((call) => !call[1]?.includes("auth"))).toBe(true);
  } finally {
    await client.shutdown();
  }
});
