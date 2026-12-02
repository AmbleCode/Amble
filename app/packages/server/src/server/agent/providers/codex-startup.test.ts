import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { afterEach, expect, test, vi } from "vitest";
import type { AgentSessionConfig } from "../agent-sdk-types.js";
import { asInternals } from "../../test-utils/class-mocks.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { CodexAppServerAgentClient, CodexAppServerAgentSession } from "./codex-app-server-agent.js";
import { CodexAppServerClient } from "./codex/app-server-transport.js";
import { createFakeCodexAppServer } from "./codex/test-utils/fake-app-server.js";

const config: AgentSessionConfig = {
  provider: "codex",
  cwd: "/workspace",
  model: "gpt-5.4",
  thinkingOptionId: "medium",
};
afterEach(() => vi.useRealTimers());

test("startup metadata reads proceed independently after initialization", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const app = createFakeCodexAppServer({
    "config/read": async () => {
      await gate;
      return { config: {} };
    },
  });
  const session = new CodexAppServerAgentSession(
    { ...config },
    null,
    createTestLogger(),
    async () => app.child,
  );
  const connecting = session.connect();
  try {
    await app.waitForRequest("config/read");
    await vi.waitFor(
      () => {
        expect(app.requests().map((r) => r.method)).toContain("collaborationMode/list");
        expect(app.requests().map((r) => r.method)).toContain("skills/list");
      },
      { timeout: 200 },
    );
  } finally {
    release();
    await connecting;
    await session.close();
  }
});

test.each([
  "initialize",
  "config/read",
  "collaborationMode/list",
  "skills/list",
  "model/list",
  "thread/loaded/list",
])("%s has a bounded setup deadline without shortening unrelated requests", async (method) => {
  vi.useFakeTimers();
  const never = () => new Promise(() => {});
  const app = createFakeCodexAppServer({ [method]: never, "long-running-operation": never });
  const client = new CodexAppServerClient(app.child, createTestLogger());
  const result = client.request(method, {}).then(
    () => "unexpected",
    (error: Error) => error.message,
  );
  let otherSettled = false;
  const other = client.request("long-running-operation", {}).catch(() => {
    otherSettled = true;
  });
  try {
    await vi.advanceTimersByTimeAsync(30_001);
    expect(await Promise.race([result, Promise.resolve("still pending")])).toContain("timed out");
    expect(otherSettled).toBe(false);
  } finally {
    await client.dispose();
    await other;
  }
});

test("failed initialization disposes the process without creating or sending a thread", async () => {
  vi.useFakeTimers();
  const app = createFakeCodexAppServer({ initialize: () => new Promise(() => {}) });
  const kill = vi.spyOn(app.child, "kill");
  const session = new CodexAppServerAgentSession(
    { ...config },
    null,
    createTestLogger(),
    async () => app.child,
  );
  const result = session.connect().then(
    () => "unexpected",
    (error: Error) => error.message,
  );
  try {
    await vi.advanceTimersByTimeAsync(30_001);
    expect(await Promise.race([result, Promise.resolve("still pending")])).toContain(
      "Timed out initializing Codex app-server",
    );
    expect(kill).toHaveBeenCalled();
    expect(
      app.requests().some((r) => r.method === "thread/start" || r.method === "turn/start"),
    ).toBe(false);
  } finally {
    await session.close();
  }
});

test.each([true, false])(
  "resume explicitly selects a replacement key provider only for custom profiles: %s",
  async (custom) => {
    const app = createFakeCodexAppServer({ "thread/read": () => ({ thread: { turns: [] } }) });
    const session = new CodexAppServerAgentSession(
      { ...config },
      { sessionId: "existing-thread" },
      createTestLogger(),
      async () => app.child,
      custom
        ? {
            customCodexConfig: {
              model_provider: "secondary-key",
              model_providers: { "secondary-key": { name: "Secondary" } },
            },
          }
        : {},
    );
    try {
      await session.connect();
      const resume = app.requests().find((r) => r.method === "thread/resume")!;
      expect(resume.params).toMatchObject({ threadId: "existing-thread" });
      if (custom) expect(resume.params).toMatchObject({ modelProvider: "secondary-key" });
      else expect(resume.params).not.toHaveProperty("modelProvider");
    } finally {
      await session.close();
    }
  },
);

test("draft features share one lightweight probe and retain per-draft values", async () => {
  const app = createFakeCodexAppServer({
    "collaborationMode/list": () => ({ data: [{ name: "Plan" }] }),
  });
  const kill = vi.spyOn(app.child, "kill");
  const provider = new CodexAppServerAgentClient(createTestLogger());
  const internals = asInternals<{ spawnAppServer: () => Promise<ChildProcessWithoutNullStreams> }>(
    provider,
  );
  const spawn = vi.fn(async () => app.child);
  internals.spawnAppServer = spawn;
  const create = vi.spyOn(provider, "createSession");
  // Draft metadata uses the public contract without creating a provider session.
  const client: import("../agent-sdk-types.js").AgentClient = provider;
  expect(client.listFeatures).toBeTypeOf("function");
  const [first, second] = await Promise.all([
    client.listFeatures!({
      ...config,
      featureValues: { service_tier: "fast", fast_mode: true, plan_mode: true },
    }),
    client.listFeatures!({ ...config, model: "unsupported-model" }),
  ]);
  expect(first).toEqual([expect.objectContaining({ id: "plan_mode", value: true })]);
  expect(second).toEqual([expect.objectContaining({ id: "plan_mode", value: false })]);
  expect(await client.listFeatures!({ ...config })).toEqual([
    expect.objectContaining({ id: "plan_mode", value: false }),
  ]);
  expect(spawn).toHaveBeenCalledTimes(1);
  expect(create).not.toHaveBeenCalled();
  expect(app.requests().map((r) => r.method)).toEqual([
    "initialize",
    "initialized",
    "collaborationMode/list",
  ]);
  expect(kill).toHaveBeenCalledWith("SIGTERM");
});

test("draft capability cache expires, retries failed reads and stays within its provider client", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const apps = [
    createFakeCodexAppServer({
      "collaborationMode/list": () => {
        return { __jsonRpcError: { code: -32000, message: "temporarily unavailable" } };
      },
    }),
    createFakeCodexAppServer({ "collaborationMode/list": () => ({ data: [{ name: "Plan" }] }) }),
    createFakeCodexAppServer({ "collaborationMode/list": () => ({ data: [] }) }),
  ];
  const provider = new CodexAppServerAgentClient(createTestLogger());
  const kills = apps.map((app) => vi.spyOn(app.child, "kill"));
  let nextApp = 0;
  const spawn = vi.fn(async () => apps[nextApp++]!.child);
  asInternals<{ spawnAppServer: () => Promise<ChildProcessWithoutNullStreams> }>(
    provider,
  ).spawnAppServer = spawn;
  expect(await provider.listFeatures({ ...config })).not.toContainEqual(
    expect.objectContaining({ id: "plan_mode" }),
  );
  expect(await provider.listFeatures({ ...config })).toContainEqual(
    expect.objectContaining({ id: "plan_mode" }),
  );
  expect(spawn).toHaveBeenCalledTimes(2);
  vi.setSystemTime(Date.now() + 30_001);
  expect(await provider.listFeatures({ ...config })).not.toContainEqual(
    expect.objectContaining({ id: "plan_mode" }),
  );
  expect(spawn).toHaveBeenCalledTimes(3);
  for (const kill of kills) expect(kill).toHaveBeenCalledWith("SIGTERM");

  const other = new CodexAppServerAgentClient(createTestLogger());
  const otherApp = createFakeCodexAppServer({
    "collaborationMode/list": () => ({ data: [{ name: "Read only" }] }),
  });
  const otherSpawn = vi.fn(async () => otherApp.child);
  asInternals<{ spawnAppServer: () => Promise<ChildProcessWithoutNullStreams> }>(
    other,
  ).spawnAppServer = otherSpawn;
  expect(await other.listFeatures({ ...config })).toContainEqual(
    expect.objectContaining({ id: "plan_mode" }),
  );
  expect(otherSpawn).toHaveBeenCalledTimes(1);
});

test("explicit RPC deadlines still override the setup default", async () => {
  vi.useFakeTimers();
  const app = createFakeCodexAppServer({ initialize: () => new Promise(() => {}) });
  const client = new CodexAppServerClient(app.child, createTestLogger());
  let settled = false;
  const request = client.request("initialize", {}, 60_000).catch(() => {
    settled = true;
  });
  try {
    await vi.advanceTimersByTimeAsync(30_001);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(settled).toBe(true);
  } finally {
    await client.dispose();
    await request;
  }
});

test("stalled resume ends within its deadline without starting or replaying a turn", async () => {
  vi.useFakeTimers();
  const app = createFakeCodexAppServer({ "thread/resume": () => new Promise(() => {}) });
  const kill = vi.spyOn(app.child, "kill");
  const session = new CodexAppServerAgentSession(
    { ...config },
    { sessionId: "saved-thread" },
    createTestLogger(),
    async () => app.child,
  );
  const result = session.connect().then(
    () => "unexpected",
    (error: Error) => error.message,
  );
  try {
    await vi.advanceTimersByTimeAsync(90_001);
    expect(await Promise.race([result, Promise.resolve("still pending")])).toContain(
      "timed out for thread/resume",
    );
    expect(app.requests().filter((r) => r.method === "thread/resume")).toHaveLength(1);
    expect(app.requests().some((r) => r.method === "turn/start")).toBe(false);
    expect(kill).toHaveBeenCalled();
  } finally {
    await session.close();
  }
});

test.each([true, false])(
  "RPC timings are payload-free and debug-only: %s",
  async (debugEnabled) => {
    const logger = createTestLogger();
    vi.spyOn(logger, "isLevelEnabled").mockReturnValue(debugEnabled);
    const debug = vi.spyOn(logger, "debug");
    const app = createFakeCodexAppServer({
      "config/read": () => ({ secret: "response-secret" }),
      "model/list": () => ({ __jsonRpcError: { message: "error-secret", code: -32000 } }),
    });
    const client = new CodexAppServerClient(app.child, logger, () => ({ agentId: "test-agent" }));
    try {
      await client.request("config/read", { secret: "request-secret" });
      await expect(client.request("model/list", {})).rejects.toThrow("error-secret");
      if (debugEnabled) {
        expect(debug.mock.calls).toEqual([
          [
            {
              agentId: "test-agent",
              method: "config/read",
              durationMs: expect.any(Number),
              outcome: "success",
            },
            "provider.codex.rpc_timing",
          ],
          [
            {
              agentId: "test-agent",
              method: "model/list",
              durationMs: expect.any(Number),
              outcome: "error",
            },
            "provider.codex.rpc_timing",
          ],
        ]);
      } else {
        expect(debug).not.toHaveBeenCalled();
      }
    } finally {
      await client.dispose();
    }
  },
);
