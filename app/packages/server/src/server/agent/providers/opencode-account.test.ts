import { afterEach, describe, expect, test, vi } from "vitest";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Writable } from "node:stream";
import pino from "pino";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { OpenCodeAgentClient } from "./opencode-agent.js";
import {
  TestOpenCodeHarness,
  TestOpenCodeClient,
} from "./opencode/test-utils/test-opencode-harness.js";
import {
  createOpenCodeContinuationResolver,
  openCodeAccountEnv,
  openCodeDataHome,
  openCodeHomeKey,
} from "./opencode/index.js";
import type { AgentLaunchContext, AgentStreamEvent } from "../agent-sdk-types.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) removeTempDirSync(root);
});
function fixture() {
  const root = realpathSync(createTempDirSync("oca-", { cleanup: "manual" }));
  roots.push(root);
  const cwd = path.join(root, "project");
  mkdirSync(cwd);
  const original = openCodeAccountEnv(
    path.join(root, "cli-account-11111111-1111-4111-8111-111111111111"),
    "openai",
  );
  const selected = openCodeAccountEnv(
    path.join(root, "cli-account-22222222-2222-4222-8222-222222222222"),
    "openai",
  );
  for (const env of [original, selected]) {
    mkdirSync(openCodeDataHome(env), { recursive: true });
    writeFileSync(path.join(openCodeDataHome(env), "opencode.db"), "isolated database fixture");
  }
  const homeKey = openCodeHomeKey(openCodeDataHome(original));
  const handle = {
    provider: "opencode" as const,
    sessionId: "ses_fixture",
    nativeHandle: "ses_fixture",
    metadata: { cwd, opencodeHomeKey: homeKey },
  };
  const resolver = createOpenCodeContinuationResolver(
    () => [{ env: original }, { env: selected }],
    { managedAccountRoot: root },
  );
  const runtime = new TestOpenCodeHarness();
  const native = new TestOpenCodeClient();
  native.appAgentsResponse = {
    data: [{ name: "build", mode: "primary", permission: [], options: {} }],
  };
  runtime.enqueueClient(native);
  native.sessionGetResponse = {
    data: { id: handle.sessionId, directory: cwd, projectID: "fixtureproject" },
  };
  native.sessionCreateResponse = native.sessionGetResponse;
  native.sessionMessagesResponse = {
    data: [
      {
        info: {
          role: "user",
          id: "msg_fixture",
          sessionID: handle.sessionId,
          time: { created: 1 },
        },
        parts: [
          {
            id: "prt_fixture",
            type: "text",
            text: "retained native message",
            messageID: "msg_fixture",
            sessionID: handle.sessionId,
          },
        ],
      },
    ],
  };
  const revert = vi.fn().mockResolvedValue({});
  const createClient = (options: { baseUrl: string; directory: string }) => {
    const client = native.asSdkClient();
    runtime.clientCreations.push(options);
    Object.assign(client.session, { revert });
    Object.assign(client, {
      project: { current: async () => ({ data: { id: "fixtureproject", vcs: "git" } }) },
      path: { get: async () => ({ data: { directory: cwd, worktree: cwd } }) },
    });
    return client;
  };
  return {
    root,
    cwd,
    original,
    selected,
    handle,
    homeKey,
    resolver,
    runtime,
    native,
    createClient,
    revert,
  };
}
async function history(session: { streamHistory(): AsyncGenerator<AgentStreamEvent> }) {
  const result: AgentStreamEvent[] = [];
  for await (const event of session.streamHistory()) result.push(event);
  return result;
}
const isFailedTurn = (event: AgentStreamEvent) => event.type === "turn_failed";

describe("OpenCode account conversation lifecycle", () => {
  test.each(["external database", "direct API key", "custom channel"])(
    "unmanaged %s create, close and resume never stamp account origin or consult the injected resolver",
    async (source) => {
      const f = fixture();
      const database = path.join(f.root, "external.db");
      writeFileSync(database, "credential-free external database fixture");
      const env: Record<string, string> = {
        XDG_DATA_HOME: path.join(f.root, "unmanaged-data"),
        OPENCODE_DB: database,
        ...(source === "direct API key"
          ? {
              AMBLE_DIRECT_OPENCODE_PROVIDER: "openai",
              AMBLE_DIRECT_OPENCODE_KEY_ENV: "OPENAI_API_KEY",
              OPENAI_API_KEY: "fixture-direct-key",
              OPENCODE_CONFIG_CONTENT: JSON.stringify({
                provider: { openai: { options: { apiKey: "fixture-direct-key" } } },
              }),
            }
          : {}),
        ...(source === "custom channel" ? { OPENCODE_CHANNEL: "fixture-channel" } : {}),
      };
      const continuationResolver = vi.fn().mockRejectedValue(new Error("must not be called"));
      const client = new OpenCodeAgentClient(
        createTestLogger(),
        { env },
        { serverManager: f.runtime, createClient: f.createClient, continuationResolver },
      );
      const created = await client.createSession({ provider: "opencode", cwd: f.cwd });
      const handle = created.describePersistence()!;
      expect(handle.metadata).not.toHaveProperty("opencodeHomeKey");
      await created.close();
      const reopened = await client.resumeSession(handle);
      try {
        expect(reopened.describePersistence()?.sessionId).toBe(handle.sessionId);
        expect(reopened.describePersistence()?.metadata).not.toHaveProperty("opencodeHomeKey");
        expect(JSON.stringify(await history(reopened))).toContain("retained native message");
        expect(continuationResolver).not.toHaveBeenCalled();
        expect(f.runtime.acquisitions.map((item) => item.kind)).toEqual(["current", "current"]);
        expect(f.native.calls.sessionPromptAsync).toEqual([]);
      } finally {
        await reopened.close();
      }
      expect(f.runtime.acquisitions.every((item) => item.releaseCount === 1)).toBe(true);
    },
  );

  test("an unmanaged client still checks an explicit managed origin on resume", async () => {
    const f = fixture();
    const continuationResolver = vi.fn(f.resolver);
    const client = new OpenCodeAgentClient(
      createTestLogger(),
      { env: { XDG_DATA_HOME: f.original.XDG_DATA_HOME! } },
      { serverManager: f.runtime, createClient: f.createClient, continuationResolver },
    );
    const reopened = await client.resumeSession(f.handle);
    try {
      expect(continuationResolver).toHaveBeenCalledWith({
        homeKey: f.homeKey,
        sessionId: f.handle.sessionId,
        cwd: f.cwd,
      });
      expect(reopened.describePersistence()?.metadata?.opencodeHomeKey).toBe(f.homeKey);
      expect(JSON.stringify(await history(reopened))).toContain("retained native message");
    } finally {
      await reopened.close();
    }
    await expect(
      client.resumeSession({
        ...f.handle,
        metadata: { cwd: f.cwd, opencodeHomeKey: "a".repeat(64) },
      }),
    ).rejects.toThrow("OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE");
    expect(f.native.calls.sessionPromptAsync).toEqual([]);
  });

  test("managed catalog, model overrides and role changes stay in the selected native service", async () => {
    const f = fixture();
    f.native.providerListResponse = {
      data: {
        connected: ["openai", "anthropic"],
        default: {},
        all: [
          {
            id: "openai",
            name: "OpenAI",
            source: "custom",
            models: { fixture: { id: "fixture", name: "Fixture", limit: { context: 1000 } } },
          },
          {
            id: "anthropic",
            name: "Other",
            source: "api",
            models: { other: { id: "other", name: "Other" } },
          },
        ],
      },
    };
    f.native.appAgentsResponse = {
      data: [
        { name: "build", mode: "primary", permission: [], options: {} },
        {
          name: "foreign",
          mode: "primary",
          permission: [],
          options: {},
          model: { providerID: "anthropic", modelID: "other" },
        },
      ],
    };
    const client = new OpenCodeAgentClient(
      createTestLogger(),
      { env: f.original },
      { serverManager: f.runtime, createClient: f.createClient },
    );
    const catalog = await client.fetchCatalog({ scope: "workspace", cwd: f.cwd, force: false });
    expect(catalog.models.map((model) => model.id)).toEqual(["openai/fixture"]);
    expect(catalog.modes.map((mode) => mode.id)).not.toContain("foreign");
    await expect(
      client.createSession({ provider: "opencode", cwd: f.cwd, model: "anthropic/other" }),
    ).rejects.toThrow("OPENCODE_ACCOUNT_SERVICE_MISMATCH");
    expect(f.native.calls.sessionCreate).toEqual([]);
    const session = await client.createSession({
      provider: "opencode",
      cwd: f.cwd,
      model: "openai/fixture",
    });
    try {
      await expect(session.setModel!("anthropic/other")).rejects.toThrow(
        "OPENCODE_ACCOUNT_SERVICE_MISMATCH",
      );
      expect((await session.getRuntimeInfo!()).model).toBe("openai/fixture");
      await expect(session.setMode!("foreign")).rejects.toThrow(
        "OPENCODE_ACCOUNT_SERVICE_MISMATCH",
      );
      expect((await session.getAvailableModes!()).map((mode) => mode.id)).not.toContain("foreign");
      expect(f.native.calls.sessionPromptAsync).toEqual([]);
    } finally {
      await session.close();
    }
  });

  test("managed SDK turn failures preserve quota/auth classification but redact errors and logs", async () => {
    for (const reason of [
      "429 quota exceeded",
      "401 authentication failed",
      "generic native failure",
    ]) {
      const f = fixture();
      const logs: string[] = [];
      const logger = pino(
        { level: "trace" },
        new Writable({
          write(chunk, _encoding, done) {
            logs.push(String(chunk));
            done();
          },
        }),
      );
      const client = new OpenCodeAgentClient(
        logger,
        { env: f.original },
        { serverManager: f.runtime, createClient: f.createClient },
      );
      const session = await client.createSession({ provider: "opencode", cwd: f.cwd });
      const events: AgentStreamEvent[] = [];
      const unsubscribe = session.subscribe((event) => events.push(event));
      try {
        f.native.sessionPromptAsyncResponse = {
          error: { message: `${reason} ${f.root} fixture-secret`, stack: "fixture-private-stack" },
        };
        await session.startTurn("fixture prompt must not enter logs");
        await vi.waitFor(() => expect(events.some(isFailedTurn)).toBe(true));
        const failure = events.find((event) => event.type === "turn_failed")!;
        expect(JSON.stringify(failure)).not.toMatch(/fixture-secret|fixture-private-stack/);
        expect(JSON.stringify(failure)).not.toContain(f.root);
        if (reason.startsWith("429"))
          expect(JSON.stringify(failure)).toContain("quota exceeded (429)");
        if (reason.startsWith("401"))
          expect(JSON.stringify(failure)).toContain("authentication failed (401)");
        expect(logs.join("\n")).not.toMatch(
          /fixture-secret|fixture-private-stack|fixture prompt must/,
        );
        expect(logs.join("\n")).not.toContain(f.root);
      } finally {
        unsubscribe();
        await session.close();
      }
    }
  });
  test("persists source storage, reopens exact native history and retains combined rewind", async () => {
    const f = fixture();
    const client = new OpenCodeAgentClient(
      createTestLogger(),
      { env: f.original },
      { serverManager: f.runtime, createClient: f.createClient, continuationResolver: f.resolver },
    );
    const created = await client.createSession({ provider: "opencode", cwd: f.cwd });
    expect(created.describePersistence()?.metadata?.opencodeHomeKey).toBe(f.homeKey);
    await created.close();
    const reopened = await client.resumeSession(f.handle);
    try {
      expect(reopened.describePersistence()?.sessionId).toBe("ses_fixture");
      expect(JSON.stringify(await history(reopened))).toContain("retained native message");
      expect(f.native.calls.sessionPromptAsync).toEqual([]);
      expect(client.capabilities.supportsRewindBoth).toBe(true);
      await reopened.revertBoth!({ messageId: "msg_fixture" });
      expect(f.revert).toHaveBeenCalledWith({
        sessionID: "ses_fixture",
        directory: f.cwd,
        messageID: "msg_fixture",
      });
    } finally {
      await reopened.close();
    }
  });
  test("source metadata and original account remain recoverable after an unsupported switch", async () => {
    const f = fixture();
    const selected = new OpenCodeAgentClient(
      createTestLogger(),
      { env: f.selected },
      { serverManager: f.runtime, createClient: f.createClient, continuationResolver: f.resolver },
    );
    await expect(selected.resumeSession(f.handle)).rejects.toThrow(
      "OPENCODE_ACCOUNT_SNAPSHOT_STORAGE_UNAVAILABLE",
    );
    expect(f.runtime.acquisitions).toHaveLength(0);
    expect(f.native.calls.sessionUpdate).toEqual([]);
    expect(f.handle.metadata.opencodeHomeKey).toBe(f.homeKey);
    const original = new OpenCodeAgentClient(
      createTestLogger(),
      { env: f.original },
      { serverManager: f.runtime, createClient: f.createClient, continuationResolver: f.resolver },
    );
    const restored = await original.resumeSession(f.handle);
    await restored.close();
    expect(f.native.calls.sessionPromptAsync).toEqual([]);
  });
  test("checked snapshot hook uses selected login with original DB, retains history and reconnects without replay", async () => {
    const f = fixture();
    const snapshotLinker = vi.fn().mockResolvedValue(undefined);
    const client = new OpenCodeAgentClient(
      createTestLogger(),
      { env: f.selected },
      {
        serverManager: f.runtime,
        createClient: f.createClient,
        continuationResolver: f.resolver,
        snapshotLinker,
      },
    );
    const resumed = await client.resumeSession(f.handle);
    try {
      expect(snapshotLinker).toHaveBeenCalledTimes(1);
      expect(f.runtime.acquisitions[0]!.env!.XDG_DATA_HOME).toBe(f.original.XDG_DATA_HOME);
      expect(f.runtime.acquisitions[1]!.env!.XDG_DATA_HOME).toBe(f.selected.XDG_DATA_HOME);
      expect(f.runtime.acquisitions[1]!.env!.OPENCODE_DB).toBe(
        path.join(openCodeDataHome(f.original), "opencode.db"),
      );
      expect(resumed.describePersistence()?.metadata?.opencodeHomeKey).toBe(f.homeKey);
      expect(JSON.stringify(await history(resumed))).toContain("retained native message");
      f.native.emitEvent({ type: "server-exited", error: new Error("fixture server exited") });
      await history(resumed);
      expect(snapshotLinker).toHaveBeenCalledTimes(2);
      expect(f.runtime.acquisitions.at(-1)!.env!.OPENCODE_DB).toBe(
        path.join(openCodeDataHome(f.original), "opencode.db"),
      );
      expect(f.native.calls.sessionPromptAsync).toEqual([]);
    } finally {
      await resumed.close();
    }
    expect(f.runtime.acquisitions.every((acquisition) => acquisition.releaseCount === 1)).toBe(
      true,
    );
  });
  test("unknown origin and mismatched native project/session deny before mutation and redact errors", async () => {
    const f = fixture();
    const client = new OpenCodeAgentClient(
      createTestLogger(),
      { env: f.original },
      { serverManager: f.runtime, createClient: f.createClient, continuationResolver: f.resolver },
    );
    await expect(client.resumeSession({ ...f.handle, metadata: { cwd: f.cwd } })).rejects.toThrow(
      "OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
    await expect(
      client.resumeSession({
        ...f.handle,
        metadata: { cwd: f.cwd, opencodeHomeKey: "a".repeat(64) },
      }),
    ).rejects.toThrow("OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE");
    expect(f.runtime.acquisitions).toHaveLength(0);
    f.native.sessionGetResponse = { data: { id: "ses_other", directory: f.cwd } };
    await expect(client.resumeSession(f.handle)).rejects.toThrow(
      "OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE",
    );
    expect(f.native.calls.sessionUpdate).toEqual([]);
    expect(f.runtime.acquisitions[0]!.releaseCount).toBe(1);
    f.native.sessionGetResponse = { error: { message: `${f.root} fixture-secret` } };
    await expect(client.resumeSession(f.handle)).rejects.not.toThrow(f.root);
    expect(f.native.calls.sessionPromptAsync).toEqual([]);
  });
  test("archive and unarchive use the original known home while the selected account stays isolated", async () => {
    const f = fixture();
    const client = new OpenCodeAgentClient(
      createTestLogger(),
      { env: f.selected },
      { serverManager: f.runtime, createClient: f.createClient, continuationResolver: f.resolver },
    );
    await client.archiveNativeSession(f.handle);
    await client.unarchiveNativeSession(f.handle);
    expect(f.runtime.acquisitions.map((item) => item.env?.XDG_DATA_HOME)).toEqual([
      f.original.XDG_DATA_HOME,
      f.original.XDG_DATA_HOME,
    ]);
    expect(f.native.calls.sessionUpdate).toEqual([
      expect.objectContaining({ time: { archived: expect.any(Number) } }),
      expect.objectContaining({ time: { archived: 0 } }),
    ]);
    expect(f.native.calls.sessionAbort).toEqual([]);
    expect(f.native.calls.sessionPromptAsync).toEqual([]);
  });
  test("account session overlays cannot replace selected auth/data roots", async () => {
    const f = fixture();
    const client = new OpenCodeAgentClient(
      createTestLogger(),
      { env: f.original },
      { serverManager: f.runtime, createClient: f.createClient },
    );
    const session = await client.createSession({ provider: "opencode", cwd: f.cwd }, {
      env: { XDG_DATA_HOME: "wrong", OPENCODE_AUTH_CONTENT: "fixture-only" },
    } as AgentLaunchContext);
    try {
      expect(f.runtime.acquisitions[0]!.env!.XDG_DATA_HOME).toBe(f.original.XDG_DATA_HOME);
      expect(f.runtime.acquisitions[0]!.env!.OPENCODE_AUTH_CONTENT).toBe("");
    } finally {
      await session.close();
    }
  });
  test("adapter service discovery has no account service or native process until selected", async () => {
    const f = fixture();
    const client = new OpenCodeAgentClient(
      createTestLogger(),
      { env: f.original },
      { serverManager: f.runtime, createClient: f.createClient },
    );
    const status = await client.createNativeAccountSetup({})!.check();
    expect(status.auth).toBe("unknown");
    expect(status.accountService).toBeUndefined();
    expect(status.accountServices).toEqual([{ id: "openai", label: "OpenAI (ChatGPT)" }]);
    expect(f.runtime.acquisitions).toHaveLength(0);
    expect(
      client.createNativeAccountSetup({ service: "unreviewed", openUrl: vi.fn() }),
    ).toBeUndefined();
    expect(client.createNativeAccountSetup({ service: "openai" })).toBeUndefined();
    expect(client.createNativeAccountSetup({ service: "openai", openUrl: vi.fn() })).toBeDefined();
  });
});
