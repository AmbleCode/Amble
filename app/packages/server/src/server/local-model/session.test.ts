import { expect, test, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MutableDaemonConfigSchema } from "@getpaseo/protocol/messages";
import { DaemonConfigStore } from "../daemon-config-store.js";
import * as hostDistribution from "../../features/host-presence/host-distribution/index.js";
import type pino from "pino";
import type { LocalModelRecommendationResult } from "@getpaseo/protocol/local-model-recommendation";
import type { SessionOutboundMessage } from "../messages.js";
import type { LocalModelEnvironment } from "../../features/models/local-model/index.js";
import { LocalModelSession } from "./session.js";
import type { ExistingOllamaModels } from "../../features/models/local-model/index.js";
import {
  buildLocalModelProfile,
  localModelProviderId,
} from "../../features/models/local-model/index.js";

test.each([
  "https://openrouter.ai/api/v1",
  "https://ai-gateway.vercel.sh/v1",
  "https://router.huggingface.co/v1",
])(
  "Store local add/Test cannot send to withheld gateway %s or rewrite its saved profile",
  async (baseUrl) => {
    const home = await mkdtemp(join(tmpdir(), "amble-store-router-session-"));
    const edition = vi
      .spyOn(hostDistribution, "resolveHostDistribution")
      .mockReturnValue({ edition: "mac-app-store-host", resourcesPath: null });
    const fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetcher);
    const openRecipientScope = vi.fn(async () => ({
      signal: new AbortController().signal,
      assertActive: async () => undefined,
      close() {},
    }));
    const connection = {
      address: baseUrl,
      provider: "openai" as const,
      apiKey: "saved-private-key",
    };
    const model = {
      key: "fixture",
      modelId: "fixture",
      displayName: "Fixture",
      provider: "openai" as const,
      baseUrl,
      location: "network" as const,
      capabilities: { text: true },
      status: "ready" as const,
    };
    const providerId = localModelProviderId(model);
    const store = new DaemonConfigStore(
      home,
      MutableDaemonConfigSchema.parse({
        mcp: { enabled: true, injectIntoAgents: true },
        providers: { [providerId]: buildLocalModelProfile(connection, model) },
      }),
    );
    const before = structuredClone(store.get().providers);
    const messages: SessionOutboundMessage[] = [];
    const session = new LocalModelSession({
      host: { emit: (message) => messages.push(message) },
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as pino.Logger,
      configStore: store,
      storeInProcessRuntime: { openRecipientScope },
    });
    try {
      await session.handleCatalogRequest({
        type: "localmodel.catalog.request",
        operation: "add",
        connection,
        modelId: "fixture",
        requestId: "add",
      });
      await session.handleCatalogRequest({
        type: "localmodel.catalog.request",
        operation: "test",
        providerId,
        requestId: "test",
      });
      expect(fetcher).not.toHaveBeenCalled();
      expect(openRecipientScope).not.toHaveBeenCalled();
      expect(messages).toHaveLength(2);
      expect(store.get().providers).toEqual(before);
      expect(JSON.stringify(messages)).not.toContain("saved-private-key");
    } finally {
      session.revoke();
      vi.unstubAllGlobals();
      edition.mockRestore();
      await rm(home, { recursive: true, force: true });
    }
  },
);

test("Store local model add and Test use the in-process runtime and exact recipient scopes without a CLI", async () => {
  const home = await mkdtemp(join(tmpdir(), "amble-store-model-session-"));
  const edition = vi
    .spyOn(hostDistribution, "resolveHostDistribution")
    .mockReturnValue({ edition: "mac-app-store-host", resourcesPath: null });
  const close = vi.fn();
  const openRecipientScope = vi.fn(async () => ({
    signal: new AbortController().signal,
    assertActive: async () => undefined,
    close,
  }));
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    const path = new URL(String(input)).pathname;
    if (path === "/api/tags")
      return Response.json({ models: [{ name: "fixture", model: "fixture" }] });
    if (path === "/v1/models") return Response.json({ data: [{ id: "fixture" }] });
    if (path === "/api/show")
      return Response.json({
        capabilities: ["completion", "tools"],
        model_info: { "llama.context_length": 8192 },
      });
    if (path === "/v1/chat/completions")
      return Response.json({ choices: [{ message: { content: "OK" } }] });
    return Response.json({}, { status: 404 });
  });
  vi.stubGlobal("fetch", fetcher);
  const store = new DaemonConfigStore(
    home,
    MutableDaemonConfigSchema.parse({
      mcp: { enabled: true, injectIntoAgents: true },
      providers: {},
    }),
  );
  const messages: SessionOutboundMessage[] = [];
  const session = new LocalModelSession({
    host: { emit: (message) => messages.push(message) },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as pino.Logger,
    configStore: store,
    storeInProcessRuntime: { openRecipientScope },
  });
  try {
    await session.handleCatalogRequest({
      type: "localmodel.catalog.request",
      operation: "add",
      connection: { address: "http://127.0.0.1:11434", provider: "ollama" },
      modelId: "fixture",
      requestId: "add",
    });
    expect(messages[0]).toMatchObject({
      type: "localmodel.catalog.response",
      payload: { models: [{ status: "ready", inferenceModelId: "local/fixture" }] },
    });
    const savedId = Object.keys(store.get().providers)[0]!;
    await session.handleCatalogRequest({
      type: "localmodel.catalog.request",
      operation: "test",
      providerId: savedId,
      requestId: "test",
    });
    expect(messages[1]).toMatchObject({
      payload: { models: [{ status: "ready", validation: "inference" }] },
    });
    expect(openRecipientScope).toHaveBeenCalledWith(
      {
        purpose: "completion",
        provider: savedId,
        model: "local/fixture",
        baseUrl: "http://127.0.0.1:11434/v1",
      },
      expect.any(AbortSignal),
    );
    expect(openRecipientScope).toHaveBeenCalledWith(
      {
        purpose: "catalog",
        provider: "local-model-catalog",
        model: "*",
        baseUrl: "http://127.0.0.1:11434/v1",
      },
      expect.any(AbortSignal),
    );
    expect(close).toHaveBeenCalledTimes(openRecipientScope.mock.calls.length);
    expect(fetcher.mock.calls.every(([, init]) => init?.redirect === "error")).toBe(true);
    const count = fetcher.mock.calls.length;
    session.revoke();
    await session.handleCatalogRequest({
      type: "localmodel.catalog.request",
      operation: "test",
      providerId: savedId,
      requestId: "revoked",
    });
    expect(fetcher).toHaveBeenCalledTimes(count);
  } finally {
    session.revoke();
    vi.unstubAllGlobals();
    edition.mockRestore();
    await rm(home, { recursive: true, force: true });
  }
});

const recommendation: LocalModelRecommendationResult = {
  generatedAt: "2026-09-20T00:00:00.000Z",
  expiresAt: "2026-09-20T00:05:00.000Z",
  hardware: {
    platform: "darwin",
    arch: "arm64",
    cpuCount: 10,
    totalMemoryBytes: 32 * 1024 ** 3,
    freeMemoryBytes: 16 * 1024 ** 3,
    accelerator: "apple-silicon",
    unifiedMemory: true,
  },
  budget: {
    totalMemoryBytes: 32 * 1024 ** 3,
    freeMemoryBytes: 16 * 1024 ** 3,
    budgetBytes: 8 * 1024 ** 3,
    limitedBy: "total",
    totalShare: 0.25,
    freeShare: 0.6,
  },
  recommendations: [],
  fallback: "remote",
  remoteSuggestion: { providerId: "amble-ai", label: "Amble AI", kind: "managed" },
  catalogVersion: "granite-4.2-2026-09",
  provisional: true,
};

function fakeEnvironment(failCommand?: string): LocalModelEnvironment {
  return {
    async run(command) {
      if (failCommand && command === failCommand) {
        return { ok: false, stdout: "", stderr: `${command} exited 1` };
      }
      if (command === "ollama") {
        return { ok: true, stdout: "NAME ID SIZE\nllama3 abc 4GB\n", stderr: "" };
      }
      return { ok: true, stdout: "ok", stderr: "" };
    },
    hostPlatform: "linux",
  };
}

function harness(failCommand?: string) {
  const messages: SessionOutboundMessage[] = [];
  const logger = { error: vi.fn() } as unknown as pino.Logger;
  const session = new LocalModelSession({
    host: { emit: (message) => messages.push(message) },
    logger,
    environment: fakeEnvironment(failCommand),
  });
  return { session, messages };
}

test("returns the checklist for a runner", async () => {
  const { session, messages } = harness();
  await session.handleInspectRequest({
    type: "localmodel.inspect.request",
    runner: "ollama",
    requestId: "r1",
  });
  const payload = messages[0] as { payload: { status: string; prerequisites: unknown[] } };
  expect(messages[0]).toMatchObject({ type: "localmodel.inspect.response" });
  expect(payload.payload.status).toBe("ready");
  expect(payload.payload.prerequisites).toHaveLength(4);
});

test("a running model server cannot imply agent readiness without a qualified executor", async () => {
  const messages: SessionOutboundMessage[] = [];
  const session = new LocalModelSession({
    host: { emit: (message) => messages.push(message) },
    logger: { error: vi.fn() } as unknown as pino.Logger,
    environment: fakeEnvironment(),
    agentUnavailableReason: "Store executor unavailable.",
  });
  await session.handleInspectRequest({
    type: "localmodel.inspect.request",
    runner: "ollama",
    requestId: "store",
  });
  expect(messages[0]).toMatchObject({
    type: "localmodel.inspect.response",
    payload: {
      status: "blocked",
      prerequisites: expect.arrayContaining([
        expect.objectContaining({
          id: "agent-configured",
          status: "missing",
          detail: "Store executor unavailable.",
          fix: null,
        }),
      ]),
    },
  });
});

test("catalog errors never expose provider bodies, credentials, URLs or raw exceptions", async () => {
  const messages: SessionOutboundMessage[] = [];
  const logger = { info: vi.fn(), warn: vi.fn() } as unknown as pino.Logger;
  const session = new LocalModelSession({
    host: { emit: (message) => messages.push(message) },
    logger,
    catalog: {
      execute: async () => {
        throw new Error("Bearer private-token http://secret-server/private-prompt");
      },
    },
  });
  await session.handleCatalogRequest({
    type: "localmodel.catalog.request",
    operation: "discover",
    requestId: "catalog",
  });
  expect(messages).toEqual([
    {
      type: "localmodel.catalog.response",
      payload: {
        requestId: "catalog",
        models: [],
        servers: [],
        diagnostic: {
          code: "LOCAL_MODEL_FAILED",
          message: "We couldn't connect to this model. Try again.",
        },
      },
    },
  ]);
  expect(JSON.stringify(vi.mocked(logger.warn).mock.calls)).not.toContain("private");
});

test("refuses the legacy install request with a compatible response", async () => {
  const { session, messages } = harness();
  await session.handleInstallRequest({
    type: "localmodel.install.request",
    runner: "ollama",
    recipeId: "ollama-brew",
    confirm: true,
    requestId: "r2",
  });
  expect(messages[0]).toMatchObject({
    type: "localmodel.install.response",
    payload: { recipeId: "ollama-brew", status: "failed", requestId: "r2" },
  });
});

test("returns a hardware recommendation and forwards the force-refresh flag", async () => {
  const messages: SessionOutboundMessage[] = [];
  const logger = { info: vi.fn(), warn: vi.fn() } as unknown as pino.Logger;
  const get = vi.fn(() => recommendation);
  const session = new LocalModelSession({
    host: { emit: (message) => messages.push(message) },
    logger,
    recommendation: { get },
  });
  await session.handleRecommendationRequest({
    type: "localmodel.recommendation.request",
    requestId: "r4",
    refresh: true,
  });
  expect(get).toHaveBeenCalledWith(true);
  expect(messages[0]).toEqual({
    type: "localmodel.recommendation.response",
    payload: { ...recommendation, requestId: "r4" },
  });
});

test("recommendation failures carry a diagnostic code and leak nothing", async () => {
  const messages: SessionOutboundMessage[] = [];
  const logger = { info: vi.fn(), warn: vi.fn() } as unknown as pino.Logger;
  const session = new LocalModelSession({
    host: { emit: (message) => messages.push(message) },
    logger,
    recommendation: {
      get: () => {
        throw new Error("Bearer private-token http://secret-server/private");
      },
    },
  });
  await session.handleRecommendationRequest({
    type: "localmodel.recommendation.request",
    requestId: "r5",
  });
  const payload = (messages[0] as { payload: { diagnostic: { code: string } } }).payload;
  expect(payload.diagnostic.code).toBe("LOCAL_MODEL_RECOMMENDATION_FAILED");
  expect(JSON.stringify(messages)).not.toContain("private");
});

test("never reports command output for the removed install recipe", async () => {
  const { session, messages } = harness("brew");
  await session.handleInstallRequest({
    type: "localmodel.install.request",
    runner: "ollama",
    recipeId: "ollama-brew",
    confirm: true,
    requestId: "r3",
  });
  const payload = (messages[0] as { payload: { status: string; message: string } }).payload;
  expect(payload.status).toBe("failed");
  expect(payload.message).toContain("official site");
  expect(payload.message).not.toContain("brew");
});

test("managed model RPC checks confirmation and uses the session owner", async () => {
  const messages: SessionOutboundMessage[] = [];
  const start = vi.fn(() => null);
  const managed = {
    endpoint: async () => "http://127.0.0.1:11434",
    installed: async () => false,
    models: { start, cancel: vi.fn(), get: () => null },
    revoke: vi.fn(),
  } as unknown as ExistingOllamaModels;
  const logger = { info: vi.fn(), warn: vi.fn() } as unknown as pino.Logger;
  const session = new LocalModelSession({
    host: { emit: (message) => messages.push(message) },
    logger,
    managed,
    owner: "session-1",
  });
  await session.handleManagedRequest({
    type: "localmodel.managed.request",
    requestId: "m1",
    operation: "status",
  });
  expect(start).not.toHaveBeenCalled();
  await session.handleManagedRequest({
    type: "localmodel.managed.request",
    requestId: "m2",
    operation: "pull",
    modelId: "granite-4.2-3b-q4-k-m",
  });
  expect(start).not.toHaveBeenCalled();
  expect(messages[1]).toMatchObject({
    type: "localmodel.managed.response",
    payload: { diagnostic: { code: "LOCAL_MODEL_CONFIRMATION_REQUIRED" } },
  });
  await session.handleManagedRequest({
    type: "localmodel.managed.request",
    requestId: "m3",
    operation: "pull",
    modelId: "granite-4.2-3b-q4-k-m",
    confirmedLicense: "Apache-2.0",
    confirmedModelBytes: 2_244_023_965,
  });
  expect(start).toHaveBeenCalledWith(
    expect.objectContaining({ owner: "session-1", confirmedLicense: "Apache-2.0" }),
  );
  session.revoke();
  expect(managed.revoke).toHaveBeenCalledWith("session-1");
});
