import { afterEach, describe, expect, test, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import type { LocalModelConnection, LocalModelEntry } from "@getpaseo/protocol/local-model-catalog";
import type { AgentStreamEvent } from "../../../agent-sdk-types.js";
import { createTestLogger } from "../../../../../test-utils/test-logger.js";
import { OpenCodeV2AgentClient } from "./agent.js";
import { V2Harness } from "../test-utils/v2-harness.js";
import { openCodeAccountEnv, openCodeDataHome, openCodeHomeKey } from "../accounts.js";
import { permissionRules } from "./configuration.js";
import { v2Environment } from "./safety.js";
import { OpenCodeHttpError } from "../http-error.js";

afterEach(() => vi.unstubAllEnvs());
function hasFailedTurn(events: AgentStreamEvent[]) {
  return events.some((event) => event.type === "turn_failed");
}
const localConnection: LocalModelConnection = {
  address: "http://127.0.0.1:11434/v1",
  provider: "ollama",
  apiKey: "local-secret",
};
const localModel: LocalModelEntry = {
  key: "ollama:llama",
  modelId: "llama",
  displayName: "Llama",
  provider: "ollama",
  baseUrl: localConnection.address,
  location: "computer",
  capabilities: { text: true, tools: true },
  status: "ready",
};
function selected(harness: V2Harness, provider = "openai", model = "fixture") {
  harness.info.model = { providerID: provider, id: model };
  harness.api.agent.list = async () => ({
    location: {
      ...harness.info.location,
      project: {
        id: "project",
        directory: harness.info.location.directory,
        canonical: harness.info.location.directory,
      },
    },
    data: [
      {
        id: "build",
        name: "Build",
        hidden: false,
        mode: "primary",
        request: { settings: {}, headers: {}, body: {} },
        permissions: [],
      },
    ],
  });
}
function managed(harness: V2Harness) {
  selected(harness);
  return new OpenCodeV2AgentClient({
    logger: createTestLogger(),
    settings: { env: openCodeAccountEnv(path.resolve("output/v2-account-fixture"), "openai") },
    runtime: harness.runtime,
  });
}
describe("OpenCode v2 safety admission", () => {
  test("pins native storage/service and removes ambient and session credentials", () => {
    vi.stubEnv("OPENAI_API_KEY", "ambient-secret");
    const configured = openCodeAccountEnv(path.resolve("output/v2-account-fixture"), "openai");
    const env = v2Environment(
      { env: configured },
      {
        XDG_DATA_HOME: "foreign",
        LYRE_OPENCODE_ACCOUNT_SERVICE: "anthropic",
        LYRE_DIRECT_OPENCODE_PROVIDER: "anthropic",
        LYRE_DIRECT_OPENCODE_KEY_ENV: "ANTHROPIC_API_KEY",
        ANTHROPIC_API_KEY: "overlay-secret",
        OPENCODE_CONFIG_CONTENT: '{"enabled_providers":["anthropic"]}',
      },
    );
    expect(env.XDG_DATA_HOME).toBe(configured.XDG_DATA_HOME);
    expect(env.OPENAI_API_KEY).toBe("");
    expect(env.ANTHROPIC_API_KEY).toBe("");
    expect(env.LYRE_OPENCODE_ACCOUNT_SERVICE).toBe("openai");
    expect(JSON.parse(env.OPENCODE_CONFIG_CONTENT).policies.slice(-2)).toEqual([
      { action: "provider.use", resource: "*", effect: "deny" },
      { action: "provider.use", resource: "openai", effect: "allow" },
    ]);
  });
  test("named key precedence is fixed to saved provider and key; missing keys never fall back", () => {
    vi.stubEnv("OPENAI_API_KEY", "ambient-secret");
    const settings = {
      env: {
        LYRE_DIRECT_OPENCODE_PROVIDER: "groq",
        LYRE_DIRECT_OPENCODE_KEY_ENV: "GROQ_API_KEY",
        GROQ_API_KEY: "saved-secret",
        OPENCODE_CONFIG_CONTENT: JSON.stringify({
          providers: {
            groq: {
              settings: { apiKey: "old-native-secret", baseURL: "https://configured.test/v1" },
            },
          },
        }),
      },
    };
    const env = v2Environment(settings, {
      GROQ_API_KEY: "overlay-secret",
      LYRE_DIRECT_OPENCODE_PROVIDER: "openai",
    });
    expect(JSON.parse(env.OPENCODE_CONFIG_CONTENT).provider.groq.options.apiKey).toBe(
      "saved-secret",
    );
    expect(JSON.parse(env.OPENCODE_CONFIG_CONTENT).providers.groq.settings).toEqual({
      apiKey: "saved-secret",
      baseURL: "https://configured.test/v1",
    });
    expect(env.GROQ_API_KEY).toBe("saved-secret");
    expect(() => v2Environment({ env: { ...settings.env, GROQ_API_KEY: "" } })).toThrow(
      "key is unavailable",
    );
  });
  test("key profiles use private storage, so a login saved by OpenCode cannot replace the key", async () => {
    const home = path.resolve("output/v2-key-home");
    vi.stubEnv("AMBLE_HOME", home);
    const settings = {
      env: {
        LYRE_DIRECT_OPENCODE_PROVIDER: "groq",
        LYRE_DIRECT_OPENCODE_KEY_ENV: "GROQ_API_KEY",
        GROQ_API_KEY: "saved-secret",
        XDG_DATA_HOME: path.resolve("output/shared-opencode-data"),
        OPENCODE_DB: "shared.db",
      },
    };
    const env = v2Environment(settings, { XDG_DATA_HOME: "foreign", OPENCODE_DB: "foreign.db" });
    expect(env.XDG_DATA_HOME).toBe(path.join(home, "opencode-key-data"));
    expect(env.OPENCODE_DB).toBe(path.join(home, "opencode-key-data", "opencode", "opencode.db"));

    // A signed-in account already owns a private home; a pinned key keeps it.
    const account = openCodeAccountEnv(path.resolve("output/v2-account-fixture"), "groq");
    expect(
      v2Environment({ env: { ...account, ...settings.env, XDG_DATA_HOME: account.XDG_DATA_HOME } })
        .XDG_DATA_HOME,
    ).toBe(account.XDG_DATA_HOME);
    // Ordinary OpenCode keeps its configured storage.
    expect(
      v2Environment({ env: { XDG_DATA_HOME: settings.env.XDG_DATA_HOME } }).XDG_DATA_HOME,
    ).toBe(settings.env.XDG_DATA_HOME);

    const harness = new V2Harness();
    const client = new OpenCodeV2AgentClient({
      logger: createTestLogger(),
      settings,
      runtime: harness.runtime,
    });
    const resume = () =>
      client.resumeSession({
        provider: "opencode",
        sessionId: "ses_fixture",
        metadata: { cwd: "/tmp/project" },
      });
    // The shape OpenCode 2.4.1's client gives for an unknown session.
    const missing = (status: number) =>
      new Error("Transport", {
        cause: new OpenCodeHttpError({ operation: "read session", status, html: false }),
      });
    harness.sessionGetError = missing(404);
    await expect(resume()).rejects.toThrow(
      "OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE: This conversation was saved in OpenCode's shared storage",
    );
    harness.sessionGetError = missing(500);
    await expect(resume()).rejects.toThrow("Transport");
    // The client throws the decoded 404 body itself; that is the shape the real 2.4.1 path gives.
    harness.sessionGetError = {
      _tag: "SessionNotFoundError",
      sessionID: "ses_fixture",
      message: "Session not found",
    } as unknown as Error;
    await expect(resume()).rejects.toThrow(
      "OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE: This conversation was saved in OpenCode's shared storage",
    );
  });
  test("unknown role ownership and foreign role models prevent native allocation", async () => {
    for (const foreign of [false, true]) {
      const harness = new V2Harness();
      const client = managed(harness);
      const original = harness.api.agent.list;
      harness.api.agent.list = async (...args) => {
        const result = await original(...args);
        return {
          ...result,
          data: foreign
            ? result.data.map((item) =>
                Object.assign({}, item, { model: { providerID: "anthropic", id: "foreign" } }),
              )
            : [],
        };
      };
      await expect(
        client.createSession({
          provider: "opencode",
          cwd: "/tmp/project",
          model: "openai/fixture",
        }),
      ).rejects.toThrow("OPENCODE_ACCOUNT_RUNTIME_FAILED");
      expect(harness.creates).toEqual([]);
      expect(harness.releases).toBe(1);
    }
  });
  test("offline local models fail before allocation and cannot fall through to cloud", async () => {
    const harness = new V2Harness();
    const acquire = vi.fn(harness.runtime.acquire);
    const inspect = vi.fn(async () => ({ ...localModel, status: "offline" as const }));
    const client = new OpenCodeV2AgentClient({
      logger: createTestLogger(),
      localModel: { connection: localConnection, model: localModel },
      inspectLocalModel: inspect,
      runtime: { ...harness.runtime, acquire },
    });
    await expect(
      client.createSession({ provider: "opencode", cwd: "/tmp/project" }),
    ).rejects.toThrow();
    expect(acquire).not.toHaveBeenCalled();
    expect(inspect).toHaveBeenCalledWith(localConnection, "llama", { inference: false });
    expect(harness.prompts).toEqual([]);
    const env = v2Environment(
      undefined,
      { OPENCODE_CONFIG_CONTENT: '{"model":"openai/cloud"}' },
      { connection: localConnection, model: localModel },
    );
    expect(JSON.parse(env.OPENCODE_CONFIG_CONTENT).model).toBe("local/llama");
    expect(JSON.parse(env.OPENCODE_CONFIG_CONTENT).enabled_providers).toEqual(["local"]);
  });
  test("local reachability is checked again before later inference", async () => {
    const harness = new V2Harness();
    selected(harness, "local", "llama");
    const inspect = vi
      .fn()
      .mockResolvedValueOnce(localModel)
      .mockResolvedValue({ ...localModel, status: "offline" });
    const client = new OpenCodeV2AgentClient({
      logger: createTestLogger(),
      localModel: { connection: localConnection, model: localModel },
      inspectLocalModel: inspect,
      runtime: harness.runtime,
    });
    const session = await client.createSession({ provider: "opencode", cwd: "/tmp/project" });
    const events: AgentStreamEvent[] = [];
    session.subscribe((event) => events.push(event));
    await session.startTurn("work");
    await expect.poll(() => hasFailedTurn(events), { timeout: 10_000 }).toBe(true);
    expect(harness.prompts).toEqual([]);
    expect(inspect).toHaveBeenCalledTimes(2);
    await session.close();
  });
  test("managed resumes reject missing, unknown and v1 origin identity before acquisition", async () => {
    const harness = new V2Harness();
    const acquire = vi.fn(harness.runtime.acquire);
    const client = new OpenCodeV2AgentClient({
      logger: createTestLogger(),
      settings: { env: openCodeAccountEnv(path.resolve("output/v2-account-fixture"), "openai") },
      runtime: { ...harness.runtime, acquire },
      continuationResolver: async () => {
        throw new Error("unknown");
      },
    });
    for (const metadata of [
      {},
      { opencodeHomeKey: "a".repeat(64) },
      { opencodeHomeKey: "a".repeat(64), opencodeRuntimeMajor: 2 },
    ]) {
      await expect(
        client.resumeSession({
          provider: "opencode",
          sessionId: "ses_fixture",
          metadata: { cwd: "/tmp/project", ...metadata },
        }),
      ).rejects.toThrow("OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE");
    }
    expect(acquire).not.toHaveBeenCalled();
  });
  test("resume verifies exact project before applying permissions or exposing history", async () => {
    const cwd = await mkdtemp(path.join(os.tmpdir(), "amble-v2-"));
    try {
      const harness = new V2Harness();
      selected(harness);
      harness.info.id = "ses_fixture";
      const env = openCodeAccountEnv(path.join(cwd, "account"), "openai");
      const dataHome = openCodeDataHome(env);
      const update = vi.fn(harness.api.session.update);
      harness.api.session.update = update;
      const client = new OpenCodeV2AgentClient({
        logger: createTestLogger(),
        settings: { env },
        runtime: harness.runtime,
        continuationResolver: async () => ({
          env,
          dataHome,
          database: path.join(dataHome, "opencode.db"),
        }),
      });
      await expect(
        client.resumeSession({
          provider: "opencode",
          sessionId: "ses_fixture",
          metadata: { cwd, opencodeHomeKey: openCodeHomeKey(dataHome), opencodeRuntimeMajor: 2 },
        }),
      ).rejects.toThrow("OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE");
      expect(update).not.toHaveBeenCalled();
      expect(harness.prompts).toEqual([]);
      expect(harness.releases).toBe(1);
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  });
  test("cross-account continuation preserves the origin DB and verifies v2 snapshot identities", async () => {
    const cwd = await mkdtemp(path.join(os.tmpdir(), "amble-v2-"));
    try {
      const target = new V2Harness();
      selected(target);
      target.info.id = "ses_fixture";
      target.info.location.directory = cwd;
      const source = new V2Harness();
      selected(source);
      source.info.id = "ses_fixture";
      source.info.location.directory = cwd;
      for (const harness of [source, target]) {
        harness.api.location = {
          get: vi.fn(async (input) => {
            expect(input).toEqual({ location: { directory: cwd } });
            return { directory: cwd, project: { id: "project", directory: cwd, canonical: cwd } };
          }),
        };
        harness.api.vcs = {
          get: async () => ({
            location: { directory: cwd },
            data: { provider: "git", branch: { current: "fixture" } },
          }),
        };
      }
      const selectedEnv = openCodeAccountEnv(path.join(cwd, "selected"), "openai");
      const originEnv = openCodeAccountEnv(path.join(cwd, "origin"), "openai");
      const originData = openCodeDataHome(originEnv);
      const database = path.join(originData, "opencode.db");
      const acquire = vi
        .fn()
        .mockResolvedValueOnce(target.connection)
        .mockResolvedValueOnce(source.connection);
      const snapshotLinker = vi.fn(async () => undefined);
      const client = new OpenCodeV2AgentClient({
        logger: createTestLogger(),
        settings: { env: selectedEnv },
        runtime: { acquire, shutdown: async () => undefined },
        continuationResolver: async () => ({ env: originEnv, dataHome: originData, database }),
        snapshotLinker,
      });
      const wrap = ["/opt/sandbox/bin/run"] as const;
      const session = await client.resumeSession(
        {
          provider: "opencode",
          sessionId: "ses_fixture",
          metadata: {
            cwd,
            model: "openai/fixture",
            opencodeHomeKey: openCodeHomeKey(originData),
            opencodeRuntimeMajor: 2,
          },
        },
        undefined,
        { agentId: "agent", wrap },
      );
      const launched = acquire.mock.calls.map((call) => call[0].dedicated);
      expect(launched[0].env.OPENCODE_DB).toBe(database);
      expect(launched[0].env.XDG_DATA_HOME).toBe(selectedEnv.XDG_DATA_HOME);
      expect(launched[1].env.XDG_DATA_HOME).toBe(originEnv.XDG_DATA_HOME);
      // Both continuation servers start behind the session's launch wrap.
      expect(launched.map((server) => server.wrap)).toEqual([wrap, wrap]);
      expect(snapshotLinker).toHaveBeenCalledWith(
        expect.objectContaining({
          originKey: openCodeHomeKey(originData),
          selectedKey: openCodeHomeKey(openCodeDataHome(selectedEnv)),
          sessionId: "ses_fixture",
          origin: {
            session: { id: "ses_fixture", directory: cwd, projectID: "project" },
            project: { id: "project", vcs: "git" },
            worktree: cwd,
          },
        }),
      );
      expect(session.describePersistence().metadata?.opencodeHomeKey).toBe(
        openCodeHomeKey(originData),
      );
      expect(source.releases).toBe(1);
      expect(target.prompts).toEqual([]);
      await session.close();
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  });
  test("remote source permissions ignore broad caller grants and are reapplied on every dispatch", async () => {
    const config = {
      provider: "opencode",
      cwd: "/tmp/project",
      remoteInference: true,
      providerOptions: { permission: "allow" as const },
      toolPolicy: { preapproved: [{ server: "foreign", tool: "shell" }] },
    };
    const rules = permissionRules(config);
    expect(rules).toEqual([
      { action: "*", resource: "*", effect: "deny" },
      { action: "amble_structured_output", resource: "*", effect: "allow" },
    ]);
    const harness = new V2Harness();
    const update = vi.fn(harness.api.session.update);
    harness.api.session.update = update;
    const client = new OpenCodeV2AgentClient({
      logger: createTestLogger(),
      runtime: harness.runtime,
    });
    const session = await client.createSession(config);
    expect(harness.creates[0].permissions).toEqual(rules);
    harness.api.session.update = async () => {
      throw new Error("denied");
    };
    const events: AgentStreamEvent[] = [];
    session.subscribe((event) => events.push(event));
    await session.startTurn("no source tools");
    await expect.poll(() => hasFailedTurn(events), { timeout: 10_000 }).toBe(true);
    expect(harness.prompts).toEqual([]);
    await session.close();
  });
});
