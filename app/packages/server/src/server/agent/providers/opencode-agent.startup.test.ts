import { afterEach, expect, test, vi } from "vitest";
import path from "node:path";
import { tmpdir } from "node:os";
import { OpenCodeAgentClient } from "./opencode-agent.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { openCodeAccountEnv } from "./opencode/index.js";
import type { AgentSession, AgentSessionConfig } from "../agent-sdk-types.js";
import type { OpenCodeBridge } from "./opencode/bridge.js";
import {
  TestOpenCodeHarness,
  TestOpenCodeClient,
} from "./opencode/test-utils/test-opencode-harness.js";

const config: AgentSessionConfig = {
  provider: "opencode",
  cwd: path.join(tmpdir(), "startup-project"),
  model: "openai/test",
  modeId: "build",
};
const launch = {
  agentId: "startup-agent",
  env: { AMBLE_AGENT_ID: "startup-agent", AMBLE_AGENT_CWD: config.cwd },
};
const sessions: AgentSession[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(sessions.splice(0).map((session) => session.close()));
});

function sdk() {
  const client = new TestOpenCodeClient();
  client.appAgentsResponse = {
    data: [{ name: "build", mode: "primary", model: { providerID: "openai", modelID: "test" } }],
  };
  client.providerListResponse = {
    data: {
      connected: ["openai"],
      all: [
        {
          id: "openai",
          name: "OpenAI",
          source: "api",
          options: {},
          models: { test: { id: "test", name: "Test", limit: { context: 1000, output: 100 } } },
        },
      ],
    },
  };
  return client;
}

function fixture(
  settings?: ConstructorParameters<typeof OpenCodeAgentClient>[1],
  withBridge = true,
) {
  const runtime = new TestOpenCodeHarness();
  const bindSession = vi.fn(
    (_binding: { sessionId: string; env: Record<string, string> }) => () => {},
  );
  const client = new OpenCodeAgentClient(createTestLogger(), settings, {
    serverManager: runtime,
    createClient: runtime.createClient,
    resolveCatalogRevision: async () => "known-fixture-revision",
    ...(withBridge ? { bridge: { bindSession } as unknown as OpenCodeBridge } : {}),
  });
  return { runtime, client, bindSession };
}

test("creation uses exact-generation catalog context without awaiting a second provider read", async () => {
  const f = fixture();
  const catalog = sdk();
  const native = sdk();
  native.providerListImplementation = () => new Promise(() => {});
  f.runtime.enqueueClient(catalog);
  f.runtime.enqueueClient(native);
  await f.client.fetchCatalog({ scope: "workspace", cwd: config.cwd, force: false });
  sessions.push(await f.client.createSession(config, launch));
  expect(catalog.calls.providerList).toHaveLength(1);
  expect(native.calls.sessionCreate).toHaveLength(1);
  expect(native.calls.providerList).toHaveLength(0);
});

test("a new generation at the same URL and a different directory require their own metadata", async () => {
  const f = fixture();
  f.runtime.enqueueClient(sdk());
  await f.client.fetchCatalog({ scope: "workspace", cwd: config.cwd, force: false });
  const originalAcquire = f.runtime.acquireCurrent.bind(f.runtime);
  const events = { ready: async () => {}, subscribe: () => () => {} };
  f.runtime.acquireCurrent = async () => ({ ...(await originalAcquire()), events });
  for (const cwd of [config.cwd, path.join(tmpdir(), "other-startup-project")]) {
    const native = sdk();
    f.runtime.enqueueClient(native);
    sessions.push(await f.client.createSession({ ...config, cwd }, launch));
    expect(native.calls.providerList).toHaveLength(1);
  }
});

test("a failed catalog cannot leave cached context on its generation", async () => {
  const f = fixture();
  f.runtime.enqueueClient(sdk());
  await f.client.fetchCatalog({ scope: "workspace", cwd: config.cwd, force: false });
  const failed = sdk();
  failed.providerListResponse = { error: "unavailable" };
  f.runtime.enqueueClient(failed);
  await expect(
    f.client.fetchCatalog({ scope: "workspace", cwd: config.cwd, force: true }),
  ).rejects.toThrow();
  const native = sdk();
  f.runtime.enqueueClient(native);
  sessions.push(await f.client.createSession(config, launch));
  expect(native.calls.providerList).toHaveLength(1);
});

test("cold context metadata times out, aborts its request and keeps the native session usable", async () => {
  vi.useFakeTimers();
  const f = fixture();
  const native = sdk();
  let signal: AbortSignal | undefined;
  native.providerListImplementation = (_parameters, options) =>
    new Promise((_resolve, reject) => {
      signal = (options as { signal: AbortSignal }).signal;
      signal.addEventListener("abort", () => reject(signal!.reason), { once: true });
    });
  f.runtime.enqueueClient(native);
  const pending = f.client.createSession(config, launch);
  await vi.advanceTimersByTimeAsync(5000);
  const session = await pending;
  sessions.push(session);
  expect(signal?.aborted).toBe(true);
  expect((await session.getRuntimeInfo()).model).toBe(config.model);
  expect(native.calls.sessionDelete).toHaveLength(0);
  const retry = sdk();
  f.runtime.enqueueClient(retry);
  sessions.push(await f.client.createSession(config, launch));
  expect(retry.calls.providerList).toHaveLength(1);
});

test("initial local-model creation preflights once and a later turn still rechecks reachability", async () => {
  const runtime = new TestOpenCodeHarness();
  const native = sdk();
  runtime.enqueueClient(native);
  const connection = { provider: "ollama", address: "http://127.0.0.1:11434/v1" } as const;
  const model = {
    key: "fixture",
    modelId: "fixture",
    displayName: "Fixture",
    provider: "ollama",
    baseUrl: connection.address,
    location: "computer",
    capabilities: { text: true, tools: true },
    status: "ready",
  } as const;
  const inspect = vi.fn(async () => model);
  const client = new OpenCodeAgentClient(createTestLogger(), undefined, {
    serverManager: runtime,
    createClient: runtime.createClient,
    localModel: { connection, model },
    inspectLocalModel: inspect,
  });
  const session = await client.createSession({ ...config, model: "local/fixture" }, launch);
  sessions.push(session);
  expect(inspect).toHaveBeenCalledTimes(1);
  inspect.mockRejectedValueOnce(new Error("model offline"));
  await expect(session.startTurn("hello")).rejects.toThrow("model offline");
  expect(inspect).toHaveBeenCalledTimes(2);
  expect(native.calls.sessionPromptAsync).toHaveLength(0);
});

test("a saved account reuses only its own server and binds each caller's tools separately", async () => {
  for (const account of ["one", "two"]) {
    const env = openCodeAccountEnv(path.join(tmpdir(), `startup-account-${account}`), "openai");
    const f = fixture({ env });
    for (const id of ["first", "second"]) {
      const native = sdk();
      native.sessionCreateResponse = { data: { id: `session-${account}-${id}` } };
      f.runtime.enqueueClient(native);
      sessions.push(
        await f.client.createSession(config, {
          ...launch,
          env: { ...launch.env, AMBLE_AGENT_ID: id },
        }),
      );
    }
    expect(f.runtime.acquisitions.map((a) => a.kind)).toEqual(["current", "current"]);
    expect(
      f.bindSession.mock.calls.map(([binding]) => ({
        id: binding.sessionId,
        agent: binding.env.AMBLE_AGENT_ID,
      })),
    ).toEqual([
      { id: `session-${account}-first`, agent: "first" },
      { id: `session-${account}-second`, agent: "second" },
    ]);
  }
});

test.each(["custom-env", "mcp", "no-bridge", "account-overlay"])(
  "saved account retains dedicated isolation for %s",
  async (kind) => {
    const env = openCodeAccountEnv(path.join(tmpdir(), "startup-account-one"), "openai");
    const f = fixture({ env }, kind !== "no-bridge");
    f.runtime.enqueueClient(sdk());
    const additionalEnv: Record<string, string> = {};
    if (kind === "custom-env") additionalEnv.CUSTOM_VALUE = "fixture";
    if (kind === "account-overlay") {
      additionalEnv.AMBLE_OPENCODE_ACCOUNT_HOME = "wrong";
      additionalEnv.OPENAI_API_KEY = "fixture-secret";
    }
    sessions.push(
      await f.client.createSession(
        {
          ...config,
          ...(kind === "mcp" ? { mcpServers: { external: { command: "fixture-command" } } } : {}),
        },
        { ...launch, env: { ...launch.env, ...additionalEnv } },
      ),
    );
    expect(f.runtime.acquisitions[0]).toMatchObject({
      kind: "dedicated",
      env: { AMBLE_OPENCODE_ACCOUNT_HOME: env.AMBLE_OPENCODE_ACCOUNT_HOME, OPENAI_API_KEY: "" },
    });
  },
);

test("a warmed account still denies a role belonging to a different service before session allocation", async () => {
  const env = openCodeAccountEnv(path.join(tmpdir(), "startup-account-one"), "openai");
  const f = fixture({ env });
  const native = sdk();
  native.appAgentsResponse = {
    data: [
      {
        name: "build",
        mode: "primary",
        model: { providerID: "anthropic", modelID: "wrong-service" },
      },
    ],
  };
  f.runtime.enqueueClient(native);
  await expect(f.client.createSession(config, launch)).rejects.toThrow(
    "OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE",
  );
  expect(native.calls.sessionCreate).toHaveLength(0);
  expect(f.runtime.acquisitions[0].releaseCount).toBe(1);
});

test("account MCP configuration without a launch environment still gets an isolated process", async () => {
  const env = openCodeAccountEnv(path.join(tmpdir(), "startup-account-one"), "openai");
  const f = fixture({ env });
  f.runtime.enqueueClient(sdk());
  sessions.push(
    await f.client.createSession({
      ...config,
      mcpServers: { external: { command: "fixture-command" } },
    }),
  );
  expect(f.runtime.acquisitions[0]).toMatchObject({
    kind: "dedicated",
    env: { AMBLE_OPENCODE_ACCOUNT_HOME: env.AMBLE_OPENCODE_ACCOUNT_HOME },
  });
});

test("different saved accounts own different server managers before any process is started", () => {
  const clients = ["one", "two"].map(
    (account) =>
      new OpenCodeAgentClient(createTestLogger(), {
        env: openCodeAccountEnv(path.join(tmpdir(), `startup-account-${account}`), "openai"),
      }),
  );
  const manager = (client: OpenCodeAgentClient) =>
    (client as unknown as { serverManager: unknown }).serverManager;
  expect(manager(clients[0])).not.toBe(manager(clients[1]));
});
