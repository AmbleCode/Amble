const testEligibility = () =>
  ["codex", "opencode", "claude", "local-first", "local-second"].map((provider) => ({
    provider,
    allowed: true,
    reason: "Fake policy for grant and limit tests",
  }));
import { describe, expect, test, vi } from "vitest";
import {
  RemoteModelsSession,
  crossHostLocalWorkerEnv,
  remoteLocalModelInferenceConfig,
  remoteLocalModelLaunchEnv,
  remoteModelFailureCode,
} from "./session.js";
import { buildLocalModelProfile } from "../local-model/index.js";
import { RemoteModelBroker, RemoteModelError } from "./broker.js";
import { SourceInferenceError } from "./source.js";
import { remoteProviderId } from "./settings.js";
import { SessionDelivery } from "../../../server/session/owned-subscriptions/index.js";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../../server/messages.js";
import type { RemoteModelInput, RemoteModelOutput } from "@amble/protocol/remote-models";
import type { MutableDaemonConfigPatch } from "../../../server/daemon-config-store.js";
import {
  ModelLendingStore,
  ModelLendingDailyCounter,
  ModelLendingService,
  ModelLendingHistory,
} from "../model-lending/index.js";
import { rmSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const ref = { sourceServerId: "source", provider: "opencode", model: "deepseek" };
const input: RemoteModelInput = { messages: [{ role: "user", content: "test" }] };
function setup(
  permissions: readonly ("daemon.manage" | "workspace.write")[] = ["daemon.manage"],
  lending?: ModelLendingService,
  ownerPrincipalId?: string,
  limitCapable = false,
) {
  let borrowingAllowed = true;
  const messages: { source: object; message: SessionOutboundMessage }[] = [];
  const sourceFailures: { code: string; stage: string }[] = [];
  const owner = {},
    other = {};
  const auth = new SessionAuthorization(permissions);
  const broker = new RemoteModelBroker<RemoteModelInput, RemoteModelOutput>();
  const delivery = new SessionDelivery(
    (source, message) => messages.push({ source, message }),
    undefined,
    undefined,
    undefined,
  );
  delivery.attach(owner, true);
  delivery.attach(other, true);
  let config = {
    providers: { [remoteProviderId(ref.sourceServerId)]: { extends: "remote", remoteModel: ref } },
  };
  const sourceClients: Record<string, unknown> = {};
  const providers = {
    remoteModels: broker,
    remoteModelSourceProviders: (_options?: { owner?: boolean }) => ["opencode"],
    remoteModelSourceIsolation: (_provider?: string, _options?: { owner?: boolean }) => "opencode",
    remoteModelSourceOpenAiKey: (): string | null => null,
    getAgentManagerProviderState: () => ({ clients: sourceClients }),
  };
  const feature = new RemoteModelsSession({
    delivery,
    providers: providers as never,
    store: {
      get: () => config,
      patch: (patch: MutableDaemonConfigPatch) => {
        config.providers = { ...config.providers, ...patch.providers };
        for (const id of patch.removeProviders) delete config.providers[id];
        return config;
      },
    } as never,
    authorizedSource: () =>
      auth.allowsPermission("daemon.manage") || auth.allowsPermission("workspace.write"),
    authorizedExecution: () => auth.allowsPermission("daemon.manage"),
    authorizedBorrowing: () => borrowingAllowed,
    lending,
    ownerPrincipalId,
    supportsLimitReached: () => limitCapable,
    emit: (message) => {
      delivery.reply(message);
    },
    reportSourceFailure: (failure) => sourceFailures.push(failure),
  });
  const dispatch = async (message: SessionInboundMessage, socket = owner) => {
    return delivery.request(socket, message, async () => {
      await feature.dispatch(message, socket);
    });
  };
  const register = () =>
    dispatch({
      type: "remote.models.register.request",
      requestId: "register",
      sourceServerId: ref.sourceServerId,
      models: [{ provider: ref.provider, model: ref.model }],
    });
  return {
    setBorrowingAllowed: (value: boolean) => {
      borrowingAllowed = value;
    },
    messages,
    sourceFailures,
    owner,
    other,
    auth,
    broker,
    providers,
    sourceClients,
    delivery,
    feature,
    dispatch,
    register,
    config: () => config,
  };
}

function lendingFixture(
  principalLabel?: (principalId: string) => string | undefined,
  eligibility = testEligibility,
) {
  const root = createTempDirSync("amble-source-lending-", { cleanup: "manual" });
  const store = new ModelLendingStore(root, [], false, eligibility);
  const warnings: string[] = [];
  const history = new ModelLendingHistory(root, (code) => warnings.push(code));
  const service = new ModelLendingService(
    store,
    new ModelLendingDailyCounter(root),
    () => [
      { principalId: "developer", label: "Dev" },
      { principalId: "other", label: "Other" },
    ],
    history,
    principalLabel,
  );
  return {
    service,
    history,
    warnings,
    root,
    dispose: () => removeTempDirSync(root),
  };
}

function completedMessages(session: ReturnType<typeof setup>) {
  return session.messages
    .filter(({ message }) => message.type === "remote.models.completed")
    .map(({ message }) => message);
}

function completedValues(session: ReturnType<typeof setup>) {
  return completedMessages(session).filter(
    (message) => message.type === "remote.models.completed" && "value" in message.payload.result,
  );
}

describe("remote models host authorization and ownership", () => {
  test.each([
    { provider: "codex", api: false },
    { provider: "claude", api: false },
    { provider: "codex", api: true },
  ] as const)(
    "Owner uses $provider without a lending grant (API: $api)",
    async ({ provider, api }) => {
      const fixture = lendingFixture(undefined, () => [
        { provider, allowed: false, reason: "Account access" },
      ]);
      const s = setup(["daemon.manage"], fixture.service);
      const createSession = vi.fn(async () => ({
        run: async () => ({ finalText: '{"text":"owner answer","toolCalls":[]}' }),
        subscribe: () => () => {},
        interrupt: async () => {},
        close: async () => {},
      }));
      s.providers.remoteModelSourceProviders = ({ owner } = {}) => (owner ? [provider] : []);
      s.providers.remoteModelSourceIsolation = () => provider;
      s.providers.remoteModelSourceOpenAiKey = () => (api ? "private-test-key" : null);
      const fetcher = vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              output_text: '{"text":"owner answer","toolCalls":[]}',
            }),
            { status: 200 },
          ),
      );
      if (api) vi.stubGlobal("fetch", fetcher);
      s.sourceClients[provider] = {
        provider,
        fetchCatalog: async () => ({
          models: [{ provider, id: "account-model", label: "Account model" }],
        }),
        createSession,
      };
      try {
        await s.dispatch({ type: "remote.models.get.request", requestId: "discover-owner" });
        expect(s.messages.at(-1)?.message).toMatchObject({
          type: "remote.models.get.response",
          payload: { sourceProviders: [provider] },
        });
        await s.dispatch({
          type: "remote.models.complete.request",
          requestId: "complete-owner",
          provider,
          model: "account-model",
          input,
        });
        await vi.waitFor(() => expect(completedValues(s)).toHaveLength(1));
        if (api) {
          expect(createSession).not.toHaveBeenCalled();
          expect(fetcher).toHaveBeenCalledOnce();
          expect(JSON.stringify(s.messages)).not.toContain("private-test-key");
        } else {
          expect(createSession).toHaveBeenCalledWith(
            expect.objectContaining({ provider, remoteInference: true, mcpServers: {} }),
            undefined,
            { persistSession: false },
          );
        }
        expect(completedValues(s)[0]).toMatchObject({
          payload: { result: { value: { text: "owner answer" } } },
        });
      } finally {
        if (api) vi.unstubAllGlobals();
        await s.delivery.close();
        fixture.dispose();
      }
    },
  );

  test.each(["before-start", "during-turn"] as const)(
    "Codex Owner narrowing %s denies source use and late output",
    async (when) => {
      const s = setup();
      let finish: (() => void) | undefined;
      const run = vi.fn(async () => {
        if (when === "during-turn")
          await new Promise<void>((resolve) => {
            finish = resolve;
          });
        return { finalText: '{"text":"late private answer","toolCalls":[]}' };
      });
      const createSession = vi.fn(async () => ({
        run,
        subscribe: () => () => {},
        interrupt: async () => {},
        close: async () => {},
      }));
      s.providers.remoteModelSourceProviders = ({ owner } = {}) => (owner ? ["codex"] : []);
      s.providers.remoteModelSourceIsolation = () => "codex";
      s.sourceClients.codex = {
        provider: "codex",
        fetchCatalog: async () => ({ models: [{ provider: "codex", id: "account-model" }] }),
        createSession,
      };
      try {
        if (when === "before-start") s.auth.replacePermissions(["workspace.write"]);
        await s.dispatch({
          type: "remote.models.complete.request",
          requestId: "narrow-owner",
          provider: "codex",
          model: "account-model",
          input,
        });
        if (when === "during-turn") {
          await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
          s.auth.replacePermissions(["workspace.write"]);
          finish!();
        }
        await vi.waitFor(() => expect(completedMessages(s)).toHaveLength(1));
        expect(completedMessages(s)[0]).toMatchObject({
          payload: { result: { error: "REMOTE_MODEL_DENIED" } },
        });
        expect(JSON.stringify(s.messages)).not.toContain("late private answer");
        if (when === "before-start") expect(createSession).not.toHaveBeenCalled();
      } finally {
        finish?.();
        await s.delivery.close();
      }
    },
  );

  test("caps a local model only in the runtime source profile", () => {
    const model = {
      key: "ollama:qwen",
      modelId: "qwen3-coder:30b",
      displayName: "Qwen 3 Coder 30B",
      provider: "ollama" as const,
      baseUrl: "http://127.0.0.1:11434/v1",
      location: "computer" as const,
      capabilities: { text: true },
      status: "available" as const,
      contextLength: 262144,
    };
    const saved = buildLocalModelProfile({ address: model.baseUrl, apiKey: "private-key" }, model);
    const store = { get: () => ({ providers: { "local-qwen": saved } }) } as never;
    const before = JSON.stringify(saved);
    const env = remoteLocalModelLaunchEnv(store, "local-qwen");
    const config = JSON.parse(env!.OPENCODE_CONFIG_CONTENT);
    expect(config.provider.local.models[model.modelId].limit).toEqual({
      context: 8192,
      output: 2048,
    });
    expect(remoteLocalModelInferenceConfig(store, "local-qwen")).toEqual({
      isolation: "openai-compatible",
      localModel: {
        baseUrl: model.baseUrl,
        modelId: model.modelId,
        provider: "ollama",
        apiKey: "private-key",
        contextLength: 8192,
      },
    });
    const workerEnv = crossHostLocalWorkerEnv(
      store,
      "local-qwen",
      { OPENCODE_CONFIG_CONTENT: "caller-supplied", OTHER: "kept" },
      true,
    );
    expect(
      JSON.parse(workerEnv!.OPENCODE_CONFIG_CONTENT).provider.local.models[model.modelId].limit
        .context,
    ).toBe(8192);
    expect(workerEnv!.OTHER).toBe("kept");
    expect(crossHostLocalWorkerEnv(store, "local-qwen", { OTHER: "ordinary" }, false)).toEqual({
      OTHER: "ordinary",
    });
    expect(JSON.stringify(saved)).toBe(before);
    const tuned = {
      ...saved,
      env: {
        ...saved.env,
        AMBLE_LOCAL_MODEL_TEMPERATURE: "0",
        AMBLE_LOCAL_MODEL_MAX_OUTPUT_TOKENS: "1024",
      },
    };
    const tunedStore = { get: () => ({ providers: { "local-qwen": tuned } }) } as never;
    expect(remoteLocalModelInferenceConfig(tunedStore, "local-qwen")?.localModel).toMatchObject({
      temperature: 0,
      maxOutputTokens: 1024,
    });
    for (const invalid of ["", "Infinity", "0", "1.5", "32769"]) {
      tuned.env.AMBLE_LOCAL_MODEL_MAX_OUTPUT_TOKENS = invalid;
      expect(() => remoteLocalModelInferenceConfig(tunedStore, "local-qwen")).toThrow(
        "SOURCE_DENIED",
      );
    }
    tuned.env.AMBLE_LOCAL_MODEL_MAX_OUTPUT_TOKENS = "1024";
    for (const invalid of ["", "NaN", "-1", "2.1"]) {
      tuned.env.AMBLE_LOCAL_MODEL_TEMPERATURE = invalid;
      expect(() => remoteLocalModelInferenceConfig(tunedStore, "local-qwen")).toThrow(
        "SOURCE_DENIED",
      );
    }
    expect(remoteLocalModelLaunchEnv(store, "missing")).toBeUndefined();
    const cloudStore = {
      get: () => ({ providers: { cloud: { extends: "opencode", env: { CLOUD_KEY: "kept" } } } }),
    } as never;
    expect(remoteLocalModelLaunchEnv(cloudStore, "cloud")).toBeUndefined();
    expect(remoteLocalModelInferenceConfig(cloudStore, "cloud")).toBeNull();
    expect(crossHostLocalWorkerEnv(cloudStore, "cloud", { OTHER: "cloud" }, true)).toEqual({
      OTHER: "cloud",
    });
    const smaller = buildLocalModelProfile({ address: model.baseUrl, contextLength: 4096 }, model);
    const smallStore = { get: () => ({ providers: { "local-qwen": smaller } }) } as never;
    const smallConfig = JSON.parse(
      remoteLocalModelLaunchEnv(smallStore, "local-qwen")!.OPENCODE_CONFIG_CONTENT,
    );
    expect(smallConfig.provider.local.models[model.modelId].limit.context).toBe(4096);
  });
  test("a saved local model completes directly without an OpenCode session", async () => {
    const model = {
      key: "ollama:qwen",
      modelId: "qwen",
      displayName: "Qwen",
      provider: "ollama" as const,
      baseUrl: "http://127.0.0.1:11434/v1",
      location: "computer" as const,
      capabilities: { text: true },
      status: "available" as const,
    };
    const profile = buildLocalModelProfile(
      { address: model.baseUrl, apiKey: "private-key" },
      model,
    );
    const createSession = vi.fn();
    const fetcher = vi.fn(
      async () =>
        new Response(
          `data: ${JSON.stringify({
            choices: [{ delta: { content: '{"text":"ok","toolCalls":[]}' } }],
          })}\n\ndata: [DONE]\n\n`,
        ),
    );
    vi.stubGlobal("fetch", fetcher);
    const messages: SessionOutboundMessage[] = [];
    const owner = {};
    const delivery = new SessionDelivery((_source, message) => messages.push(message));
    delivery.attach(owner, true);
    const feature = new RemoteModelsSession({
      delivery,
      providers: {
        remoteModelSourceProviders: () => ["local-qwen"],
        remoteModelSourceIsolation: () => "opencode",
        remoteModelSourceOpenAiKey: () => undefined,
        getAgentManagerProviderState: () => ({
          clients: {
            "local-qwen": {
              provider: "local-qwen",
              createSession,
              fetchCatalog: async () => ({
                models: [{ provider: "local-qwen", id: "local/qwen", label: "Qwen" }],
              }),
            },
          },
        }),
      } as never,
      store: { get: () => ({ providers: { "local-qwen": profile } }) } as never,
      authorizedSource: () => true,
      authorizedExecution: () => true,
      supportsLimitReached: () => true,
      emit: (message) => delivery.reply(message),
    });
    try {
      const message = {
        type: "remote.models.complete.request" as const,
        requestId: "local-request",
        provider: "local-qwen",
        model: "local/qwen",
        input: { messages: [{ role: "user" as const, content: "hello" }] },
      };
      await delivery.request(owner, message, async () => {
        await feature.dispatch(message, owner);
      });
      const hasCompleted = () => messages.some((entry) => entry.type === "remote.models.completed");
      await vi.waitFor(() => expect(hasCompleted()).toBe(true));
      expect(messages.find((entry) => entry.type === "remote.models.completed")).toMatchObject({
        payload: { result: { value: { text: "ok", toolCalls: [] } } },
      });
      expect(createSession).not.toHaveBeenCalled();
      expect(fetcher).toHaveBeenCalledOnce();
      expect(JSON.stringify(messages)).not.toContain("private-key");
    } finally {
      await delivery.close();
      vi.unstubAllGlobals();
    }
  });
  test("preserves known failure codes without exposing provider error text", () => {
    expect(remoteModelFailureCode(new RemoteModelError("REMOTE_MODEL_BUSY"))).toBe(
      "REMOTE_MODEL_BUSY",
    );
    expect(remoteModelFailureCode(new SourceInferenceError("SOURCE_DENIED"))).toBe(
      "REMOTE_MODEL_DENIED",
    );
    expect(remoteModelFailureCode(new SourceInferenceError("SOURCE_CANCELED"))).toBe(
      "REMOTE_MODEL_CANCELED",
    );
    expect(remoteModelFailureCode(new SourceInferenceError("SOURCE_FAILED"))).toBe(
      "REMOTE_MODEL_FAILED",
    );
    expect(remoteModelFailureCode({ code: "REMOTE_MODEL_DENIED", message: "secret-token" })).toBe(
      "REMOTE_MODEL_FAILED",
    );
    expect(remoteModelFailureCode(new Error("secret-token"))).toBe("REMOTE_MODEL_FAILED");
  });
  test("registration denial returns the typed code for the original request", async () => {
    const s = setup();
    await s.dispatch({
      type: "remote.models.register.request",
      requestId: "denied-request",
      sourceServerId: "unselected",
      models: [{ provider: ref.provider, model: ref.model }],
    });
    expect(s.messages.at(-1)?.message).toMatchObject({
      type: "rpc_error",
      payload: {
        requestId: "denied-request",
        code: "REMOTE_MODEL_DENIED",
        error:
          "Access to this shared model was denied. Check model sharing on the source computer.",
      },
    });
    await s.delivery.close();
  });
  test("shares source request diagnostics without credentials", async () => {
    const s = setup();
    s.sourceClients.opencode = {
      provider: "opencode",
      fetchCatalog: async () => ({
        models: [{ provider: "opencode", id: "deepseek", label: "Model" }],
      }),
      createSession: async () => ({
        subscribe: () => () => {},
        run: async () => {
          throw new Error("You've hit your limit · resets 4am\ntoken=secret");
        },
        close: async () => {},
        interrupt: async () => {},
      }),
    };
    try {
      await s.dispatch({
        type: "remote.models.complete.request",
        requestId: "details",
        provider: "opencode",
        model: "deepseek",
        input,
      });
      await vi.waitFor(() =>
        expect(s.messages).toContainEqual(
          expect.objectContaining({
            message: expect.objectContaining({ type: "remote.models.completed" }),
          }),
        ),
      );
      const completed = s.messages.find(
        ({ message }) => message.type === "remote.models.completed",
      )!.message;
      expect(completed).toMatchObject({
        payload: {
          result: { error: "REMOTE_MODEL_FAILED" },
          failure: { message: "You've hit your limit · resets 4am\ntoken=[redacted]" },
        },
      });
      expect(JSON.stringify(completed)).not.toContain("secret");
    } finally {
      await s.delivery.close();
    }
  });

  test("only the owning route can deliver provider diagnostics into a failed turn", async () => {
    const s = setup();
    try {
      await s.register();
      const pending = s.broker.bind(ref).complete(input);
      const failed = expect(pending).rejects.toThrow("Provider limit reached\n\nHTTP 429");
      const execute = s.messages.find(({ message }) => message.type === "remote.models.execute")!
        .message as Extract<SessionOutboundMessage, { type: "remote.models.execute" }>;
      const reply = {
        type: "remote.models.reply" as const,
        subscriptionId: execute.payload.subscriptionId,
        requestId: execute.payload.completionId,
        result: { error: "REMOTE_MODEL_FAILED" as const },
        failure: { message: "Provider limit reached", diagnostic: "HTTP 429" },
      };
      await s.dispatch({ ...reply, failure: { message: "wrong connection" } }, s.other);
      await s.dispatch(reply);
      await failed;
    } finally {
      await s.delivery.close();
    }
  });

  test("owner source ignores the lending grant and limits", async () => {
    const fixture = lendingFixture();
    fixture.service.set({ grant: [], defaultLimits: { concurrent: 1, perDay: 1 }, limits: {} });
    const s = setup(["daemon.manage"], fixture.service);
    await s.dispatch({ type: "remote.models.get.request", requestId: "owner-get" });
    expect(s.messages.at(-1)?.message).toMatchObject({
      type: "remote.models.get.response",
      payload: { sourceProviders: ["opencode"] },
    });
    await s.dispatch({
      type: "remote.models.complete.request",
      requestId: "owner-complete",
      provider: "opencode",
      model: "deepseek",
      input,
    });
    expect(
      s.messages.some(({ message }) => message.type === "remote.models.complete.response"),
    ).toBe(true);
    await s.delivery.close();
    fixture.dispose();
  });
  test("remote Owner activity captures the pairing label at request admission", async () => {
    let label = "Owner laptop";
    const fixture = lendingFixture((principalId) =>
      principalId === "remote-owner" ? label : undefined,
    );
    const session = setup(["daemon.manage"], fixture.service, "remote-owner");
    session.sourceClients.opencode = {
      provider: "opencode",
      fetchCatalog: () => new Promise(() => {}),
    };
    label = "Renamed owner laptop";
    await session.dispatch({
      type: "remote.models.complete.request",
      requestId: "owner-label",
      provider: "opencode",
      model: "deepseek",
      input,
    });
    expect(fixture.service.activity().active).toMatchObject([
      { principalId: "owner", principalLabel: "Renamed owner laptop" },
    ]);
    session.feature.revoke();
    await vi.waitFor(() => expect(fixture.service.activity().active).toHaveLength(0));
    await fixture.history.flush();
    expect(fixture.service.activity().history[0]).toMatchObject({
      principalId: "owner",
      principalLabel: "Renamed owner laptop",
    });
    await session.delivery.close();
    fixture.dispose();
  });
  test("revocation removes an active request and records cancellation", async () => {
    const fixture = lendingFixture();
    fixture.service.set({ grant: [{ provider: "opencode" }], limits: {} });
    const session = setup(["daemon.manage"], fixture.service);
    session.sourceClients.opencode = {
      provider: "opencode",
      fetchCatalog: () => new Promise(() => {}),
    };
    await session.dispatch({
      type: "remote.models.complete.request",
      requestId: "revoked",
      provider: "opencode",
      model: "deepseek",
      input,
    });
    expect(fixture.service.activity().active).toHaveLength(1);
    session.feature.revoke();
    await vi.waitFor(() => expect(fixture.service.activity().active).toHaveLength(0));
    await fixture.history.flush();
    expect(fixture.service.activity().history[0]).toMatchObject({
      requestId: "revoked",
      outcome: "REMOTE_MODEL_CANCELED",
    });
    await session.delivery.close();
    fixture.dispose();
  });
  test("completed inference records provider-reported usage and disconnect clears activity", async () => {
    const fixture = lendingFixture();
    fixture.service.set({ grant: [{ provider: "opencode" }], limits: {} });
    const session = setup(["daemon.manage"], fixture.service);
    session.sourceClients.opencode = {
      provider: "opencode",
      fetchCatalog: async () => ({
        models: [{ provider: "opencode", id: "deepseek", label: "DeepSeek" }],
      }),
    };
    Object.assign(session.providers, {
      remoteModelSourceIsolation: () => "openai-api",
      remoteModelSourceOpenAiKey: () => "private",
    });
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            output_text: JSON.stringify({ text: "done" }),
            usage: { input_tokens: 7 },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", fetcher);
    try {
      await session.dispatch({
        type: "remote.models.complete.request",
        requestId: "successful",
        provider: "opencode",
        model: "deepseek",
        input,
      });
      await vi.waitFor(() =>
        expect(completedValues(session)).toMatchObject([
          { payload: { result: { value: { text: "done" } } } },
        ]),
      );
      await vi.waitFor(() => expect(fixture.service.activity().active).toHaveLength(0));
      await fixture.history.flush();
      expect(fixture.service.activity().history[0]).toMatchObject({
        outcome: "completed",
        inputTokens: 7,
      });
      expect(fixture.service.activity().history[0]).not.toHaveProperty("outputTokens");
      rmSync(path.join(fixture.root, "model-lending-history.json"));
      mkdirSync(path.join(fixture.root, "model-lending-history.json"));
      await session.dispatch({
        type: "remote.models.complete.request",
        requestId: "history-write-fails",
        provider: "opencode",
        model: "deepseek",
        input,
      });
      await vi.waitFor(() => expect(completedValues(session)).toHaveLength(2));
      await fixture.history.flush();
      expect(fixture.warnings).toContain("MODEL_LENDING_HISTORY_WRITE_FAILED");
    } finally {
      vi.unstubAllGlobals();
    }
    session.sourceClients.opencode = {
      provider: "opencode",
      fetchCatalog: () => new Promise(() => {}),
    };
    await session.dispatch({
      type: "remote.models.complete.request",
      requestId: "disconnect",
      provider: "opencode",
      model: "deepseek",
      input,
    });
    expect(fixture.service.activity().active).toHaveLength(1);
    await session.delivery.close();
    await vi.waitFor(() => expect(fixture.service.activity().active).toHaveLength(0));
    await fixture.history.flush();
    expect(fixture.service.activity().history[0]).toMatchObject({
      requestId: "disconnect",
      outcome: "REMOTE_MODEL_CANCELED",
    });
    fixture.dispose();
  });
  test("revoking execution routes preserves a source completion already in flight", async () => {
    const s = setup();
    await s.register();
    let rejectCatalog: (reason: Error) => void = () => {};
    s.sourceClients.opencode = {
      provider: "opencode",
      fetchCatalog: () =>
        new Promise((_, reject) => {
          rejectCatalog = reject;
        }),
    };
    await s.dispatch({
      type: "remote.models.complete.request",
      requestId: "borrow",
      provider: "opencode",
      model: "deepseek",
      input,
    });
    expect(s.delivery.subscriptionIds(s.owner, "remote-model-source")).toHaveLength(1);
    s.auth.replacePermissions(["workspace.write"]);
    s.feature.revokeRoutes();
    await vi.waitFor(() => expect(s.broker.isAvailable(ref)).toBe(false));
    expect(s.delivery.subscriptionIds(s.owner, "remote-model-source")).toHaveLength(1);
    rejectCatalog(new Error("catalog unavailable"));
    const completed = () =>
      s.messages.find(({ message }) => message.type === "remote.models.completed");
    await vi.waitFor(() => expect(completed()).toBeDefined());
    await s.delivery.close();
  });
  test("source admission denial reaches the requesting socket with a safe code", async () => {
    const s = setup();
    await s.dispatch({
      type: "remote.models.complete.request",
      requestId: "source-request",
      provider: "opencode",
      model: "deepseek",
      input,
    });
    const hasCompleted = () =>
      s.messages.some(({ message }) => message.type === "remote.models.completed");
    await vi.waitFor(() => expect(hasCompleted()).toBe(true));
    expect(s.sourceFailures).toEqual([{ code: "REMOTE_MODEL_DENIED", stage: "admission" }]);
    const response = s.messages.find(
      ({ message }) => message.type === "remote.models.complete.response",
    );
    const completed = s.messages.find(({ message }) => message.type === "remote.models.completed");
    expect(completed?.source).toBe(s.owner);
    if (response?.message.type !== "remote.models.complete.response")
      throw Error("missing response");
    expect(completed?.message).toMatchObject({
      type: "remote.models.completed",
      payload: {
        subscriptionId: response.message.payload.subscriptionId,
        result: { error: "REMOTE_MODEL_DENIED" },
      },
    });
    await s.delivery.close();
  });
  test("app-only grants cannot reach model data; source-write grants cannot save selections", () => {
    for (const permissions of [[], ["workspace.read"]] as const) {
      const auth = new SessionAuthorization(permissions);
      for (const type of [
        "remote.models.get.request",
        "remote.models.set.request",
        "remote.models.register.request",
        "remote.models.complete.request",
        "remote.models.reply",
      ])
        expect(auth.allowsInbound({ type } as SessionInboundMessage)).toBe(false);
      for (const type of [
        "remote.models.execute",
        "remote.models.completed",
        "remote.models.get.response",
      ])
        expect(auth.allowsOutbound({ type } as SessionOutboundMessage)).toBe(false);
    }
    const sourceWrite = new SessionAuthorization(["workspace.read", "workspace.write"]);
    expect(
      sourceWrite.allowsInbound({ type: "remote.models.set.request" } as SessionInboundMessage),
    ).toBe(false);
    expect(
      sourceWrite.allowsInbound({
        type: "remote.models.complete.request",
      } as SessionInboundMessage),
    ).toBe(true);
  });
  test("routes requests only to registering socket and ignores forged cross-socket replies", async () => {
    const s = setup();
    await s.register();
    const pending = s.broker.bind(ref).complete(input);
    const event = s.messages.find((entry) => entry.message.type === "remote.models.execute")!;
    expect(event.source).toBe(s.owner);
    if (event.message.type !== "remote.models.execute") throw Error("missing event");
    const { subscriptionId, completionId } = event.message.payload;
    await s.dispatch(
      {
        type: "remote.models.reply",
        subscriptionId,
        requestId: completionId,
        result: { value: { text: "forged" } },
      },
      s.other,
    );
    await s.dispatch({
      type: "remote.models.reply",
      subscriptionId,
      requestId: completionId,
      result: { value: { text: "trusted" } },
    });
    await expect(pending).resolves.toEqual({ text: "trusted" });
    await s.delivery.close();
  });
  test("disconnect cancels pending inference and never moves an existing binding", async () => {
    const s = setup();
    await s.register();
    const binding = s.broker.bind(ref);
    const pending = binding.complete(input);
    const rejected = expect(pending).rejects.toMatchObject({ code: "REMOTE_MODEL_OFFLINE" });
    await s.delivery.detach(s.owner);
    await rejected;
    expect(binding.signal.aborted).toBe(true);
    await s.delivery.close();
  });
  test("revocation denies in-flight completion and retires admitted route", async () => {
    const s = setup();
    await s.register();
    const pending = s.broker.bind(ref).complete(input);
    const rejected = expect(pending).rejects.toMatchObject({ code: "REMOTE_MODEL_OFFLINE" });
    s.auth.replacePermissions([]);
    s.feature.revoke();
    await rejected;
    expect(s.broker.isAvailable(ref)).toBe(false);
    await s.delivery.close();
  });
  test("unselected routes are rejected and removing selection retires active routes", async () => {
    const s = setup();
    await s.dispatch({
      type: "remote.models.register.request",
      requestId: "bad",
      sourceServerId: "unselected",
      models: [{ provider: ref.provider, model: ref.model }],
    });
    expect(s.messages.at(-1)?.message.type).toBe("rpc_error");
    await s.register();
    const binding = s.broker.bind(ref);
    await s.dispatch({ type: "remote.models.set.request", requestId: "remove", selections: [] });
    expect(binding.signal.aborted).toBe(true);
    await s.delivery.close();
  });
  test("groups one computer's selected models into one provider named by its label", async () => {
    const s = setup();
    await s.dispatch({
      type: "remote.models.set.request",
      requestId: "group",
      selections: [
        { sourceServerId: "macbook", provider: "opencode", model: "deepseek" },
        { sourceServerId: "macbook", provider: "ollama", model: "qwen" },
        { sourceServerId: "desktop", provider: "opencode", model: "gpt" },
      ],
      sourceLabels: { macbook: "Jon's MacBook" },
    });
    const providers = s.config().providers as Record<string, Record<string, unknown>>;
    expect(Object.keys(providers).sort()).toEqual(
      [
        remoteProviderId("desktop"),
        remoteProviderId("macbook"),
        `${remoteProviderId("desktop")}-opencode`,
        `${remoteProviderId("macbook")}-opencode`,
      ].sort(),
    );
    expect(providers[remoteProviderId("macbook")]).toMatchObject({
      extends: "remote",
      label: "Jon's MacBook",
      remoteModels: [
        { sourceServerId: "macbook", provider: "opencode", model: "deepseek" },
        { sourceServerId: "macbook", provider: "ollama", model: "qwen" },
      ],
    });
    expect(providers[remoteProviderId("desktop")]).toMatchObject({
      label: "desktop",
      remoteModels: [{ sourceServerId: "desktop", provider: "opencode", model: "gpt" }],
    });
    expect(providers[`${remoteProviderId("macbook")}-opencode`]).toMatchObject({
      label: "Jon's MacBook · OpenCode",
      params: { ambleRemoteExecutor: "opencode" },
    });
  });
  test("saves distinct picker IDs for duplicate source model names", async () => {
    const s = setup();
    await s.dispatch({
      type: "remote.models.set.request",
      requestId: "duplicate-models",
      selections: [
        { sourceServerId: "macbook", provider: "opencode", model: "shared" },
        { sourceServerId: "macbook", provider: "ollama", model: "shared" },
      ],
    });
    const provider = (s.config().providers as Record<string, Record<string, unknown>>)[
      remoteProviderId("macbook")
    ];
    expect(provider?.models).toMatchObject([
      { id: "shared", label: "shared · opencode" },
      { id: expect.stringContaining("remote:"), label: "shared · ollama" },
    ]);
  });
});

describe("initiating-host borrowing plan", () => {
  test("denies new borrowing while keeping the Free host's lending catalogue available", async () => {
    const s = setup();
    s.setBorrowingAllowed(false);
    await s.register();
    expect(s.messages.at(-1)?.message).toMatchObject({
      type: "rpc_error",
      payload: { code: "REMOTE_MODEL_DENIED" },
    });
    await s.dispatch({ type: "remote.models.get.request", requestId: "catalogue" });
    expect(s.messages.at(-1)?.message).toMatchObject({
      type: "remote.models.get.response",
      payload: { sourceProviders: ["opencode"] },
    });
    s.feature.revoke();
    s.broker.close();
    await s.delivery.close();
  });

  test("retires an existing borrowed route and discards late lender output", async () => {
    const s = setup();
    await s.register();
    const binding = s.broker.bind(ref);
    const response = binding.complete(input).catch((error: unknown) => error);
    s.setBorrowingAllowed(false);
    s.feature.revokeRoutes();
    expect(await response).toBeInstanceOf(RemoteModelError);
    expect(binding.signal.aborted).toBe(true);
    expect(s.broker.isAvailable(ref)).toBe(false);
    s.feature.revoke();
    s.broker.close();
    await s.delivery.close();
  });
});

test("a Free lender still completes source inference when paid-only borrowing is enabled", async () => {
  const s = setup();
  s.setBorrowingAllowed(false);
  s.sourceClients.opencode = {
    provider: "opencode",
    fetchCatalog: async () => ({
      models: [{ provider: "opencode", id: "deepseek", label: "Model" }],
    }),
    createSession: async () => ({
      provider: "opencode",
      id: "scratch",
      capabilities: {
        supportsStreaming: false,
        supportsSessionPersistence: false,
        supportsDynamicModes: false,
        supportsMcpServers: false,
        supportsReasoningStream: false,
        supportsToolInvocations: false,
      },
      run: async () => ({
        sessionId: "scratch",
        finalText: '{"text":"Free worker result","toolCalls":[]}',
        timeline: [],
      }),
      subscribe: () => () => {},
      interrupt: async () => {},
      close: async () => {},
    }),
  };
  try {
    await s.dispatch({
      type: "remote.models.complete.request",
      requestId: "free-lender",
      provider: "opencode",
      model: "deepseek",
      input,
    });
    await vi.waitFor(() =>
      expect(s.messages).toContainEqual(
        expect.objectContaining({
          message: expect.objectContaining({
            type: "remote.models.completed",
            payload: expect.objectContaining({
              result: { value: { text: "Free worker result", toolCalls: [] } },
            }),
          }),
        }),
      ),
    );
  } finally {
    s.feature.revoke();
    s.broker.close();
    await s.delivery.close();
  }
});
