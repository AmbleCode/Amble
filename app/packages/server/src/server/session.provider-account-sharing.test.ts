import { writeFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { Session } from "./session.js";
import type { SessionOptions } from "./session.js";
import { AgentManager } from "./agent/agent-manager.js";
import { AgentStorage } from "./agent/agent-storage.js";
import { createTestAgentClient } from "./test-utils/fake-agent-client.js";
import { OWNER_PERMISSIONS } from "./authorization/index.js";
import {
  asDownloadTokenStore,
  asPushNotifications,
  asScheduleService,
  asCheckoutDiffManager,
  asGitHubService,
  asWorkspaceGitService,
  asDaemonConfigStore,
  createAgentMessageDeliveryStub,
  createMessageReceiptsStub,
  createTestCreationService,
} from "./test-utils/session-stubs.js";
import { SessionAuthorization } from "./authorization/index.js";
import { SessionDelivery } from "./session/owned-subscriptions/index.js";
import {
  ProviderCatalogSession,
  type ProviderCatalogSessionHost,
} from "./session/provider/provider-catalog-session.js";
import { ProviderSnapshotManager } from "./agent/provider-snapshot-manager.js";
import type { AgentClient } from "./agent/agent-sdk-types.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "./messages.js";
import { createTestLogger } from "../test-utils/test-logger.js";
import { copilotAccountEnv } from "./agent/providers/copilot/index.js";
import { piAccountEnvironment } from "./agent/providers/pi/index.js";
import * as promptOperations from "./agent/agent-prompt.js";
import { createTestAgentMessages } from "./test-utils/agent-messages.js";
import { SharedPendingQueue } from "../features/queueing/shared-queue/index.js";
import {
  modelLendingEligibility,
  ModelLendingStore,
  ModelLendingService,
  ModelLendingDailyCounter,
} from "../features/models/model-lending/index.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

afterEach(() => vi.unstubAllEnvs());

function fixture() {
  // Never let an ambient provider credential change the synthetic account's identity.
  for (const key of [
    "OPENAI_API_KEY",
    "CODEX_API_KEY",
    "CODEX_ACCESS_TOKEN",
    "OPENAI_BASE_URL",
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "CLAUDE_CODE_OAUTH_TOKEN",
    "ANTHROPIC_BASE_URL",
    "CLAUDE_CODE_USE_BEDROCK",
    "CLAUDE_CODE_USE_VERTEX",
    "CLAUDE_CODE_USE_FOUNDRY",
    "CLAUDE_CODE_API_KEY_HELPER",
    "CLAUDE_CODE_ANTHROPIC_PROFILE",
    "CLAUDE_CODE_OAUTH_TOKEN_FILE",
    "CLAUDE_CODE_OAUTH_TOKEN_FD",
    "ANTHROPIC_API_KEY_FD",
    "CLAUDE_CODE_PROJECT_DIR_NAME",
  ])
    vi.stubEnv(key, "");
  const root = createTempDirSync("amble-provider-sharing-", { cleanup: "manual" });
  const ids = [
    "codex",
    "claude",
    "renamed-codex",
    "renamed-claude",
    "ordinary",
    "code-plan",
    "commercial-codex",
    "moonshot",
  ];
  const clients = Object.fromEntries(
    ids.map((provider) => [
      provider,
      {
        provider,
        isAvailable: async () => true,
        fetchCatalog: vi.fn(async () => ({ models: [{ provider, id: "model", label: "Model" }] })),
        createSession: vi.fn(async () => ({
          run: async () => ({ finalText: '{"text":"synthetic answer","toolCalls":[]}' }),
          subscribe: () => () => {},
          interrupt: async () => {},
          close: async () => {},
        })),
      } as unknown as AgentClient,
    ]),
  );
  const providers = new ProviderSnapshotManager({
    logger: createTestLogger(),
    extraClients: clients,
    providerOverrides: {
      codex: { enabled: true },
      claude: { enabled: true },
      "renamed-codex": { extends: "codex", label: "Work account A", enabled: true },
      "renamed-claude": { extends: "claude", label: "Work account B", enabled: true },
      ordinary: { extends: "opencode", label: "Ordinary API", enabled: true },
      "code-plan": {
        extends: "opencode",
        label: "Opaque subscription",
        enabled: true,
        params: {
          ambleDirectKey: true,
          ambleDirectKeyProvider: "opencode-provider-kimi-code-plan-global",
        },
      },
      "commercial-codex": {
        extends: "codex",
        label: "Commercial API",
        enabled: true,
        params: { ambleDirectKey: true, ambleDirectKeyProvider: "codex" },
        env: { OPENAI_API_KEY: "synthetic-commercial-key" },
      },
      moonshot: {
        extends: "opencode",
        label: "General Moonshot API",
        enabled: true,
        params: { ambleDirectKey: true, ambleDirectKeyProvider: "opencode-provider-moonshotai" },
      },
    },
  });
  const grantFile = path.join(root, "model-lending.json");
  const originalGrant = JSON.stringify({
    version: 1,
    grant: ids.map((provider) => ({ provider })),
    limits: {},
  });
  writeFileSync(grantFile, originalGrant);
  const lending = new ModelLendingService(
    new ModelLendingStore(root, [], false, () =>
      modelLendingEligibility(providers.getAgentManagerProviderState().providerDefinitions),
    ),
    new ModelLendingDailyCounter(root),
    () => [{ principalId: "dev", label: "Developer" }],
  );
  const messages: SessionOutboundMessage[] = [];
  const source = {};
  const delivery = new SessionDelivery((_source, message) => messages.push(message));
  delivery.attach(source, true);
  const store = {
    get: () => ({
      providers: {},
      features: { remoteAccess: { models: { enabled: true, minimumRole: "developer" } } },
    }),
    patch: vi.fn(),
  };
  const principal = {
    permissions: ["daemon.manage", "workspace.write"],
    developer: undefined as { projectIds: readonly string[] } | undefined,
  };
  let current: typeof principal | undefined = principal;
  const shell = Object.assign(Object.create(Session.prototype) as Session, {
    authorization: new SessionAuthorization(["daemon.manage", "workspace.write"]),
    providerSnapshotManager: providers,
    isRemote: true,
    principalId: "owner",
    revalidatePrincipal: () => current,
    delivery,
    daemonConfigStore: store,
    crossHostToolAccess: { allows: () => true },
    harnessExperimentSession: { isResponse: () => false },
  });
  const remote = shell["createRemoteModelsSession"](
    store as never,
    { principalId: "owner", modelLending: lending } as never,
    providers,
  );
  const dispatch = (message: SessionInboundMessage) =>
    delivery.request(source, message, async () => {
      await remote.dispatch(message, source);
    });
  return {
    root,
    providers,
    clients,
    lending,
    messages,
    shell,
    remote,
    dispatch,
    source,
    delivery,
    store,
    setCurrent: (value: typeof current) => {
      current = value;
    },
    principal,
    async close() {
      await delivery.close();
      providers.destroy();
      expect(readFileSync(grantFile, "utf8")).toBe(originalGrant);
      removeTempDirSync(root);
    },
  };
}

test("source discovery and isolation conceal native accounts without Owner access while preserving local and ordinary providers", async () => {
  const f = fixture();
  try {
    const localBefore = f.providers.getSnapshot().records.map(({ entry }) => entry.provider);
    for (const provider of ["codex", "claude", "renamed-codex", "renamed-claude"]) {
      expect(f.providers.remoteModelSourceProviders()).not.toContain(provider);
      expect(f.providers.remoteModelSourceIsolation(provider)).toBeNull();
      expect(f.providers.remoteModelSourceProviders({ owner: true })).toContain(provider);
    }
    expect(f.providers.remoteModelSourceProviders({ owner: true })).not.toContain("code-plan");
    expect(f.providers.remoteModelSourceIsolation("code-plan", { owner: true })).toBeNull();
    expect(f.providers.remoteModelSourceProviders()).toContain("ordinary");
    expect(f.providers.remoteModelSourceIsolation("ordinary")).toBe("opencode");
    expect(f.providers.getSnapshot().records.map(({ entry }) => entry.provider)).toEqual(
      localBefore,
    );
    expect(localBefore).toEqual(
      expect.arrayContaining(["codex", "claude", "renamed-codex", "renamed-claude"]),
    );
  } finally {
    await f.close();
  }
});

test("current Owner and local sessions retain account discovery and synthetic authorized use", async () => {
  const f = fixture();
  try {
    await f.dispatch({ type: "remote.models.get.request", requestId: "owner-discovery" });
    expect(f.messages.at(-1)).toMatchObject({
      type: "remote.models.get.response",
      payload: {
        sourceProviders: expect.arrayContaining([
          "codex",
          "claude",
          "renamed-codex",
          "renamed-claude",
          "ordinary",
        ]),
      },
    });
    await f.dispatch({
      type: "remote.models.complete.request",
      requestId: "owner-complete",
      provider: "renamed-claude",
      model: "model",
      input: { messages: [{ role: "user", content: "test" }] },
    });
    await vi.waitFor(() =>
      expect(f.messages).toContainEqual(
        expect.objectContaining({
          type: "remote.models.completed",
          payload: expect.objectContaining({
            result: { value: { text: "synthetic answer", toolCalls: [] } },
          }),
        }),
      ),
    );
    Object.assign(f.shell, {
      isRemote: false,
      principalId: undefined,
      revalidatePrincipal: undefined,
    });
    await f.dispatch({ type: "remote.models.get.request", requestId: "local-discovery" });
    expect(f.messages.at(-1)).toMatchObject({
      type: "remote.models.get.response",
      payload: { sourceProviders: expect.arrayContaining(["codex", "claude"]) },
    });
  } finally {
    await f.close();
  }
});

test("revocation during awaited catalog prevents native allocation and suppresses account output", async () => {
  const f = fixture();
  let release: (() => void) | undefined;
  try {
    vi.mocked(f.clients["renamed-claude"].fetchCatalog).mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return { models: [{ provider: "renamed-claude", id: "model", label: "Model" }], modes: [] };
    });
    await f.dispatch({
      type: "remote.models.complete.request",
      requestId: "pending",
      provider: "renamed-claude",
      model: "model",
      input: { messages: [{ role: "user", content: "test" }] },
    });
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    f.setCurrent(undefined);
    release!();
    await vi.waitFor(() =>
      expect(f.messages).toContainEqual(
        expect.objectContaining({
          type: "remote.models.completed",
          payload: expect.objectContaining({ result: { error: "REMOTE_MODEL_DENIED" } }),
        }),
      ),
    );
    expect(f.clients["renamed-claude"].createSession).not.toHaveBeenCalled();
    expect(JSON.stringify(f.messages)).not.toContain("synthetic answer");
  } finally {
    release?.();
    await f.close();
  }
});

test("Owner cannot infer through a guessed or stale Kimi Code route; its local catalog stays intact", async () => {
  const f = fixture();
  try {
    await f.dispatch({
      type: "remote.models.complete.request",
      requestId: "saved-kimi-route",
      provider: "code-plan",
      model: "model",
      input: { messages: [{ role: "user", content: "test" }] },
    });
    await vi.waitFor(() =>
      expect(f.messages).toContainEqual(
        expect.objectContaining({
          type: "remote.models.completed",
          payload: expect.objectContaining({ result: { error: "REMOTE_MODEL_DENIED" } }),
        }),
      ),
    );
    expect(f.clients["code-plan"].fetchCatalog).not.toHaveBeenCalled();
    expect(f.clients["code-plan"].createSession).not.toHaveBeenCalled();
    expect(f.shell["allowsRemoteProvider"]("code-plan")).toBe(false);
    Object.assign(f.shell, { isRemote: false });
    expect(f.shell["allowsRemoteProvider"]("code-plan")).toBe(true);
    expect(
      f.providers.getSnapshot().records.some(({ entry }) => entry.provider === "code-plan"),
    ).toBe(true);
  } finally {
    await f.close();
  }
});

test("Owner Kimi create and foreground/goal guards deny current or newly selected code-plan providers", async () => {
  const f = fixture();
  try {
    let provider = "ordinary";
    Object.assign(f.shell, {
      agentManager: {
        getAgent: () => ({ config: { provider }, workspaceId: "workspace" }),
        isRemoteModelProvider: () => false,
      },
      hubExecutionController: null,
      captureScreeningConsent: () => undefined,
      captureScreeningOrigin: () => undefined,
    });
    await expect(f.shell["assertRemoteCreateAdmission"]("code-plan", "workspace")).rejects.toThrow(
      "REMOTE_MODEL_DENIED",
    );
    await expect(
      f.shell["assertRemoteCreateAdmission"]("ordinary", "workspace"),
    ).resolves.toBeUndefined();
    const creation = f.shell["createSessionAgentAuthority"]("code-plan", "workspace");
    expect(() => creation.assertCanRun()).toThrow("REMOTE_MODEL_DENIED");
    f.shell["assertAgentProviderAllowed"]("queued-agent");
    f.shell["assertAgentTurnSessionAuthority"]("foreground-agent");
    provider = "code-plan";
    expect(() => f.shell["assertAgentProviderAllowed"]("queued-agent")).toThrow(
      "REMOTE_MODEL_DENIED",
    );
    expect(() => f.shell["assertAgentTurnSessionAuthority"]("foreground-agent")).toThrow(
      "REMOTE_MODEL_DENIED",
    );
    const goal = f.shell["goalTurnAdmission"]("goal-agent", "workspace");
    expect(() => goal.assertCanRun?.()).toThrow("REMOTE_MODEL_DENIED");
    Object.assign(f.shell, { isRemote: false });
    expect(() => creation.assertCanRun()).not.toThrow();
    expect(() => f.shell["assertAgentProviderAllowed"]("local-agent")).not.toThrow();
  } finally {
    await f.close();
  }
});

test("actual shared queue send installs an Owner recheck for delayed execution and preserves rejected entries", async () => {
  const f = fixture();
  const queue = new SharedPendingQueue();
  let provider = "ordinary";
  let delayed: (() => void) | undefined;
  const send = vi
    .spyOn(promptOperations, "sendPromptToAgent")
    .mockImplementation(async (params) => {
      delayed = params.runOptions?.assertCanRun;
      return { disposition: "steered" };
    });
  try {
    Object.assign(f.shell, {
      sharedQueue: queue,
      agentManager: {
        getAgent: () => ({ provider, config: { provider }, workspaceId: "workspace" }),
        isRemoteModelProvider: () => false,
      },
      agentStorage: {},
      sessionLogger: createTestLogger(),
      admitLockedHostPrompt: () => {},
      // Follows the fixture principal, so a non-owner sender would still be blocked.
      isRoutingEntryOwner: () => f.shell["principalId"] === "owner",
      prepareManagerHumanPrompt: async () => undefined,
      prepareAgentMessage: async () => {},
      imageValidationSignal: () => f.delivery.requestSignal,
      messageReceipts: {
        send: async ({ send: dispatch }: { send(): Promise<void> }) => dispatch(),
      },
      emit: (message: SessionOutboundMessage) => f.messages.push(message),
    });
    const publish = (id = "pending") =>
      queue.publish({
        sourceId: "phone",
        sourceLabel: "Phone",
        agentId: "queued-agent",
        workspaceId: "workspace",
        agentLabel: "Saved chat",
        items: [{ id, text: "continue", attachmentCount: 0 }],
      });
    const request = {
      type: "shared.queue.send.request" as const,
      requestId: "queue",
      sourceId: "phone",
      agentId: "queued-agent",
      itemId: "pending",
      expectedText: "continue",
    };
    const dispatch = async () => {
      const entry = queue.snapshot().entries.find((e) => e.id === request.itemId);
      if (!entry) throw new Error("missing entry");
      try {
        await f.delivery.request(f.source, request, () =>
          f.shell["sendSharedQueueEntry"]({
            entry,
            prompt: "continue",
            activeTurnBehavior: "interrupt",
            signal: f.delivery.requestSignal,
          } as never),
        );
      } catch (error) {
        f.messages.push({ type: "rpc_error", payload: { error: String(error) } } as never);
      }
    };
    publish();
    await dispatch();
    expect(send).toHaveBeenCalledOnce();
    expect(delayed).toBeTypeOf("function");
    expect(() => delayed!()).not.toThrow();
    provider = "code-plan";
    expect(() => delayed!()).toThrow("REMOTE_MODEL_DENIED");
    publish("denied");
    request.itemId = "denied";
    await dispatch();
    expect(send).toHaveBeenCalledOnce();
    expect(queue.snapshot().entries).toHaveLength(1);
    expect(f.messages.at(-1)).toMatchObject({ type: "rpc_error" });
    Object.assign(f.shell, { isRemote: false });
    expect(() => delayed!()).not.toThrow();
  } finally {
    send.mockRestore();
    queue.close();
    await f.close();
  }
});

function catalogFor(
  f: ReturnType<typeof fixture>,
  overrides: Partial<ProviderCatalogSessionHost> = {},
) {
  const host: ProviderCatalogSessionHost = {
    emit: (message) => f.messages.push(message),
    isProviderVisibleToClient: () => true,
    supportsCustomModeIcons: () => true,
    supportsCompactProviderSnapshots: () => false,
    supportsProviderSnapshotReferences: () => false,
    authorizeProviderSetup: () => true,
    authorizeProviderCatalog: (provider) => f.shell["allowsRemoteProvider"](provider),
    publishSnapshot: (project) => {
      const message = project();
      if (message) f.messages.push(message);
    },
    listProviderAvailability: async () =>
      ["ordinary", "code-plan", "renamed-claude"].map((provider) => ({
        provider,
        available: true,
        error: null,
      })),
    getProviderAvailability: vi.fn(async (provider) => ({
      provider,
      available: true,
      error: null,
    })),
    listDraftFeatures: vi.fn(async () => []),
    ...overrides,
  };
  const catalog = new ProviderCatalogSession({
    host,
    providerSnapshotManager: f.providers,
    logger: createTestLogger(),
  });
  return { catalog, host };
}

test("remote Owner provider lists, exact model/mode/features and refresh exclude Kimi before discovery; local lists preserve it", async () => {
  const f = fixture();
  const { catalog, host } = catalogFor(f);
  try {
    const warm = vi.spyOn(f.providers, "warmUpSnapshotForCwd");
    await catalog.handleGetProvidersSnapshotRequest({
      type: "get_providers_snapshot_request",
      requestId: "owner-list",
    });
    const snapshot = f.messages.at(-1);
    expect(snapshot).toMatchObject({
      type: "get_providers_snapshot_response",
      payload: {
        entries: expect.arrayContaining([
          expect.objectContaining({ provider: "renamed-claude" }),
          expect.objectContaining({ provider: "ordinary" }),
        ]),
      },
    });
    expect(JSON.stringify(snapshot)).not.toContain("code-plan");
    await catalog.handleListAvailableProvidersRequest({
      type: "list_available_providers_request",
      requestId: "available",
    });
    expect(f.messages.at(-1)).toMatchObject({
      payload: {
        providers: expect.arrayContaining([
          expect.objectContaining({ provider: "ordinary" }),
          expect.objectContaining({ provider: "renamed-claude" }),
        ]),
      },
    });
    expect(JSON.stringify(f.messages.at(-1))).not.toContain("code-plan");
    expect(host.getProviderAvailability).not.toHaveBeenCalledWith("code-plan");
    vi.mocked(host.getProviderAvailability).mockClear();
    await catalog.handleListProviderModelsRequest({
      type: "list_provider_models_request",
      requestId: "guessed-models",
      provider: "code-plan",
    });
    await catalog.handleListProviderModesRequest({
      type: "list_provider_modes_request",
      requestId: "guessed-modes",
      provider: "code-plan",
    });
    await catalog.handleListProviderFeaturesRequest({
      type: "list_provider_features_request",
      requestId: "guessed-features",
      draftConfig: { provider: "code-plan", cwd: f.root },
    });
    await catalog.handleGetProviderAvailabilityRequest({
      type: "get_provider_availability_request",
      requestId: "guessed-availability",
      provider: "code-plan",
    });
    expect(warm).not.toHaveBeenCalled();
    expect(host.getProviderAvailability).not.toHaveBeenCalled();
    expect(host.listDraftFeatures).not.toHaveBeenCalled();
    const refresh = vi.spyOn(f.providers, "refreshSettingsSnapshot").mockResolvedValue();
    await catalog.handleRefreshProvidersSnapshotRequest({
      type: "refresh_providers_snapshot_request",
      requestId: "refresh",
    });
    expect(refresh).toHaveBeenCalledWith({ providers: expect.not.arrayContaining(["code-plan"]) });
    Object.assign(f.shell, { isRemote: false });
    await catalog.handleGetProvidersSnapshotRequest({
      type: "get_providers_snapshot_request",
      requestId: "local-list",
    });
    expect(JSON.stringify(f.messages.at(-1))).toContain("code-plan");
  } finally {
    catalog.dispose();
    await f.close();
  }
});

test("catalog rechecks current sharing policy after model warmup instead of returning a newly restricted cached selection", async () => {
  const f = fixture();
  const { catalog } = catalogFor(f);
  let release: (() => void) | undefined;
  try {
    Object.assign(f.shell, { isRemote: false });
    let ready = false;
    const snapshot = f.providers.getSnapshot();
    vi.spyOn(f.providers, "getSnapshot").mockImplementation(() => ({
      ...snapshot,
      // oxlint-disable-next-line oxc/no-map-spread -- Preserve the real snapshot while changing one fixture record.
      records: snapshot.records.map((record) =>
        record.entry.provider === "code-plan"
          ? {
              ...record,
              entry: {
                ...record.entry,
                status: ready ? "ready" : "loading",
                models: [{ provider: "code-plan", id: "private-model", label: "Private model" }],
              },
            }
          : record,
      ),
    }));
    vi.spyOn(f.providers, "warmUpSnapshotForCwd").mockImplementation(async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      ready = true;
    });
    const pending = catalog.handleListProviderModelsRequest({
      type: "list_provider_models_request",
      requestId: "pending-models",
      provider: "code-plan",
    });
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    Object.assign(f.shell, { isRemote: true });
    release!();
    await pending;
    expect(JSON.stringify(f.messages)).not.toContain("private-model");
    expect(f.messages.at(-1)).toMatchObject({
      type: "list_provider_models_response",
      payload: { error: expect.any(String) },
    });
  } finally {
    release?.();
    catalog.dispose();
    await f.close();
  }
});

test("remote availability never uses aggregate discovery while default local availability retains it", async () => {
  const f = fixture();
  const aggregate = vi.fn(async () => [{ provider: "code-plan", available: true, error: null }]);
  const remote = catalogFor(f, { listProviderAvailability: aggregate });
  const local = catalogFor(f, {
    authorizeProviderCatalog: undefined,
    listProviderAvailability: aggregate,
  });
  try {
    await remote.catalog.handleListAvailableProvidersRequest({
      type: "list_available_providers_request",
      requestId: "remote-cold",
    });
    expect(aggregate).not.toHaveBeenCalled();
    expect(remote.host.getProviderAvailability).not.toHaveBeenCalledWith("code-plan");
    await local.catalog.handleListAvailableProvidersRequest({
      type: "list_available_providers_request",
      requestId: "local-cold",
    });
    expect(aggregate).toHaveBeenCalledOnce();
    expect(f.messages.at(-1)).toMatchObject({
      payload: { providers: [{ provider: "code-plan" }] },
    });
  } finally {
    remote.catalog.dispose();
    local.catalog.dispose();
    await f.close();
  }
});

test("catalog drops a personal account after live Owner revocation during warmup", async () => {
  const f = fixture();
  const { catalog } = catalogFor(f);
  let release: (() => void) | undefined;
  try {
    const snapshot = f.providers.getSnapshot();
    vi.spyOn(f.providers, "getSnapshot").mockReturnValue({
      ...snapshot,
      // oxlint-disable-next-line oxc/no-map-spread -- Preserve the real snapshot while changing one fixture record.
      records: snapshot.records.map((record) =>
        record.entry.provider === "renamed-claude"
          ? {
              ...record,
              entry: {
                ...record.entry,
                status: "loading",
                models: [{ provider: "renamed-claude", id: "private-model", label: "Private" }],
              },
            }
          : record,
      ),
    });
    vi.spyOn(f.providers, "warmUpSnapshotForCwd").mockImplementation(async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    });
    const pending = catalog.handleListProviderModelsRequest({
      type: "list_provider_models_request",
      requestId: "revoked",
      provider: "renamed-claude",
    });
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    f.setCurrent(undefined);
    release!();
    await pending;
    expect(JSON.stringify(f.messages)).not.toContain("private-model");
    expect(f.messages.at(-1)).toMatchObject({ payload: { error: expect.any(String) } });
  } finally {
    release?.();
    catalog.dispose();
    await f.close();
  }
});

test("default Copilot and managed Pi service aliases use canonical account metadata; API/custom auth remains separate", () => {
  const root = createTempDirSync("amble-native-sharing-", { cleanup: "manual" });
  const native = {
    ambleCliAccount: true,
    ambleCliAccountVerified: true,
    ambleCliAccountService: "github-copilot",
  };
  const providers = new ProviderSnapshotManager({
    logger: createTestLogger(),
    providerOverrides: {
      copilot: { enabled: true, env: copilotAccountEnv(root) },
      "api-copilot": {
        extends: "copilot",
        label: "Explicit API",
        enabled: true,
        env: { ...copilotAccountEnv(root), COPILOT_PROVIDER_API_KEY: "synthetic-api-key" },
      },
      "cli-account-pi": {
        extends: "pi",
        label: "Managed profile",
        enabled: true,
        params: native,
        env: {
          ...piAccountEnvironment(root, "github-copilot"),
          AMBLE_NATIVE_ACCOUNT_VERIFIED: "1",
        },
      },
      "unknown-pi": { extends: "pi", label: "Unclassified profile", enabled: true },
    },
  });
  try {
    const definitions = providers.getAgentManagerProviderState().providerDefinitions;
    expect(definitions.copilot).toMatchObject({ cliAccountSource: "copilot" });
    expect(definitions["cli-account-pi"]).toMatchObject({
      cliAccountSource: "pi",
      cliAccountService: "github-copilot",
    });
    expect(definitions["api-copilot"]?.cliAccountSource).toBeUndefined();
    expect(definitions["unknown-pi"]?.cliAccountSource).toBeUndefined();
    const eligible = new Map(
      modelLendingEligibility(definitions).map((entry) => [entry.provider, entry.allowed]),
    );
    expect(eligible.get("copilot")).toBe(false);
    expect(eligible.get("cli-account-pi")).toBe(false);
    expect(eligible.get("api-copilot")).toBe(true);
    expect(eligible.get("unknown-pi")).toBe(true);
  } finally {
    providers.destroy();
    removeTempDirSync(root);
  }
});

test("mixed saved computer models cannot be restored to managed/native catalogs by replacement-model wrappers", async () => {
  const refs = [
    { sourceServerId: "source", provider: "opaque-code-plan", model: "private-model" },
    { sourceServerId: "source", provider: "ordinary", model: "allowed-model" },
  ];
  const overrides = {
    "remote-computer": {
      extends: "remote" as const,
      label: "Source",
      enabled: true,
      remoteModels: refs,
    },
    "remote-computer-native": {
      extends: "remote" as const,
      label: "Source native",
      enabled: true,
      remoteModels: refs,
      params: { ambleRemoteExecutor: "opencode" },
    },
  };
  const before = JSON.stringify(overrides);
  const providers = new ProviderSnapshotManager({
    logger: createTestLogger(),
    providerOverrides: overrides,
    remoteContextAuthority: {
      authorize: async () => {},
      authorizeNativeOwner: async () => {},
    } as never,
  });
  const route = providers.remoteModels.register(
    "source",
    [{ provider: "ordinary", model: "allowed-model" }],
    { isAuthorized: () => true, send: () => {}, cancel: () => {} },
  );
  try {
    const state = providers.getAgentManagerProviderState();
    for (const id of Object.keys(overrides)) {
      const catalog = await state.clients[id]!.fetchCatalog({ scope: "global", force: false });
      expect(catalog.models.map((model) => model.id)).toEqual(["allowed-model"]);
    }
    await providers.refreshSettingsSnapshot({ providers: ["remote-computer"] });
    const catalogEntry = providers
      .getSnapshot()
      .records.find(({ entry }) => entry.provider === "remote-computer")!.entry;
    expect(catalogEntry.models?.map((model) => model.id)).toEqual(["allowed-model"]);
    expect(JSON.stringify(overrides)).toBe(before);
    route.dispose();
    await expect(
      state.clients["remote-computer"]!.fetchCatalog({ scope: "global", force: false }),
    ).rejects.toThrow();
  } finally {
    route.dispose();
    providers.destroy();
  }
});

async function nativeFixture(remote = true) {
  const f = fixture();
  const logger = createTestLogger();
  const storage = new AgentStorage(path.join(f.root, "agents"), logger);
  const clients = Object.fromEntries(
    Object.keys(f.clients).map((provider) => [provider, createTestAgentClient(provider)]),
  );
  const opens = Object.fromEntries(
    Object.entries(clients).map(([provider, client]) => [
      provider,
      {
        createSession: client.createSession.bind(client),
        create: vi.spyOn(client, "createSession"),
        resume: vi.spyOn(client, "resumeSession"),
      },
    ]),
  );
  let beforeOpen: (() => Promise<void>) | undefined;
  const agentMessages = createAgentMessageDeliveryStub();
  const manager = new AgentManager({
    clients,
    registry: storage,
    logger,
    providerDefinitions: f.providers.getAgentManagerProviderState().providerDefinitions,
    // Plugins run `agent.open.before` here: the await that host admission must come after.
    pluginSessions: {
      openSession: async (request) => {
        await beforeOpen?.();
        return { ...request, tools: [], mcpServerOwners: {} };
      },
      sessionLaunched: () => {},
      sessionLaunchFailed: () => {},
      refreshSession: async () => ({ stale: false }),
      sessionTools: () => [],
      closeSession: () => {},
      callTool: async () => ({ isError: true, text: "No plugin tools" }),
    },
  });
  const session = new Session({
    clientId: "synthetic-client",
    principalId: remote ? "owner" : undefined,
    isRemote: remote,
    permissions: OWNER_PERMISSIONS,
    revalidatePrincipal: (id) => f.shell["revalidatePrincipal"]?.(id),
    onMessage: (message) => f.messages.push(message),
    onBinaryMessage: () => {},
    logger,
    ambleHome: f.root,
    agentManager: manager,
    agentStorage: storage,
    providerSnapshotManager: f.providers,
    daemonConfigStore: asDaemonConfigStore({ ...f.store, onChange: () => () => {} }),
    projectRegistry: {
      get: async () => ({ id: "project", rootPath: f.root }),
      list: async () => [],
    },
    workspaceRegistry: {
      get: async () => ({ workspaceId: "workspace", projectId: "project", cwd: f.root }),
      list: async () => [],
    },
    agentMessages,
    messageReceipts: createMessageReceiptsStub(),
    creationService: createTestCreationService(),
    downloadTokenStore: asDownloadTokenStore(),
    pushNotifications: asPushNotifications(),
    scheduleService: asScheduleService(),
    checkoutDiffManager: asCheckoutDiffManager({ scheduleRefreshForCwd: () => {} }),
    github: asGitHubService({}),
    workspaceGitService: asWorkspaceGitService({}),
    stt: null,
    tts: null,
    terminalManager: null,
  } as unknown as SessionOptions);
  const seed = async (provider: string) => {
    const id = randomUUID(),
      now = new Date().toISOString();
    await storage.upsert({
      id,
      provider,
      cwd: f.root,
      title: "Saved chat",
      config: { model: "test-model" },
      workspaceId: "workspace",
      labels: {},
      persistence: null,
      createdAt: now,
      updatedAt: now,
      lastStatus: "idle",
    });
    return id;
  };
  return {
    ...f,
    storage,
    manager,
    session,
    agentMessages,
    nativeClients: clients,
    opens,
    seed,
    beforeOpen: (hook: (() => Promise<void>) | undefined) => {
      beforeOpen = hook;
    },
    async close() {
      beforeOpen = undefined;
      await session.cleanup();
      for (const agent of manager.listAgents()) await manager.closeAgent(agent.id).catch(() => {});
      await manager.flush();
      await storage.flush();
      await f.close();
    },
  };
}

test.each(["code-plan", "renamed-claude"])(
  "inbound cold send and config deny %s before native initialization and retain saved history/Stop",
  async (provider) => {
    const f = await nativeFixture();
    try {
      if (provider === "renamed-claude")
        f.setCurrent({ permissions: ["workspace.read", "workspace.write"], developer: undefined });
      const id = await f.seed(provider);
      if (provider === "code-plan") {
        await f.session.handleMessage({
          type: "create_agent_request",
          requestId: "denied-create",
          workspaceId: "workspace",
          config: { provider, cwd: f.root },
        });
        await vi.waitFor(() =>
          expect(f.messages).toContainEqual(
            expect.objectContaining({
              type: "status",
              payload: expect.objectContaining({
                status: "agent_create_failed",
                error: expect.stringContaining("REMOTE_MODEL_DENIED"),
              }),
            }),
          ),
        );
      }
      await f.session.handleMessage({
        type: "send_agent_message_request",
        requestId: "cold-send",
        agentId: id,
        text: "continue",
        messageId: "cold-message",
      });
      expect(f.messages).toContainEqual(
        expect.objectContaining({
          type: "send_agent_message_response",
          payload: expect.objectContaining({
            accepted: false,
            error: expect.stringContaining("REMOTE_MODEL_DENIED"),
          }),
        }),
      );
      await f.session.handleMessage({
        type: "agent.config.apply.request",
        requestId: "cold-config",
        agentId: id,
        config: { modelId: "test-model" },
      });
      expect(f.messages.at(-1)).toMatchObject({
        type: "agent.config.apply.response",
        payload: { accepted: false, error: expect.stringContaining("REMOTE_MODEL_DENIED") },
      });
      expect(f.opens[provider].create).not.toHaveBeenCalled();
      expect(f.opens[provider].resume).not.toHaveBeenCalled();
      await f.session.handleMessage({
        type: "agent.timeline.list_prompts.request",
        requestId: "history",
        agentId: id,
      });
      expect(f.messages.at(-1)).toMatchObject({
        type: "agent.timeline.list_prompts.response",
        payload: { error: null },
      });
      await f.session.handleMessage({ type: "cancel_agent_request", agentId: id });
      expect(f.opens[provider].create).not.toHaveBeenCalled();
      expect(f.opens[provider].resume).not.toHaveBeenCalled();
      expect(await f.storage.get(id)).toMatchObject({
        id,
        provider,
        title: "Saved chat",
        workspaceId: "workspace",
      });
    } finally {
      await f.close();
    }
  },
);

test.each(["ordinary", "commercial-codex", "moonshot"])(
  "inbound config initializes allowed %s without Account access",
  async (provider) => {
    const f = await nativeFixture();
    try {
      f.setCurrent({ permissions: ["workspace.read", "workspace.write"], developer: undefined });
      const id = await f.seed(provider);
      await f.session.handleMessage({
        type: "agent.config.apply.request",
        requestId: "permitted-config",
        agentId: id,
        config: { modelId: "test-model" },
      });
      expect(f.messages.at(-1)).toMatchObject({
        type: "agent.config.apply.response",
        payload: { accepted: true },
      });
      expect(f.opens[provider].create).toHaveBeenCalledOnce();
    } finally {
      await f.close();
    }
  },
);

test("inbound local Kimi config retains native initialization", async () => {
  const f = await nativeFixture(false);
  try {
    const id = await f.seed("code-plan");
    await f.session.handleMessage({
      type: "agent.config.apply.request",
      requestId: "local-config",
      agentId: id,
      config: { modelId: "test-model" },
    });
    expect(f.messages.at(-1)).toMatchObject({
      type: "agent.config.apply.response",
      payload: { accepted: true },
    });
    expect(f.opens["code-plan"].create).toHaveBeenCalledOnce();
  } finally {
    await f.close();
  }
});

test("inbound cold config rechecks reclassification after plugin await before allocating a native provider", async () => {
  const f = await nativeFixture();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const entered = vi.fn();
  try {
    const id = await f.seed("ordinary");
    f.beforeOpen(async () => {
      entered();
      await gate;
    });
    const request = f.session.handleMessage({
      type: "agent.config.apply.request",
      requestId: "changed-policy",
      agentId: id,
      config: { modelId: "test-model" },
    });
    await vi.waitFor(() => expect(entered).toHaveBeenCalled());
    const state = f.providers.getAgentManagerProviderState();
    vi.spyOn(f.providers, "getAgentManagerProviderState").mockReturnValue({
      ...state,
      providerDefinitions: {
        ...state.providerDefinitions,
        ordinary: { ...state.providerDefinitions.ordinary!, directKeySource: "kimi-coding" },
      },
    });
    release();
    await request;
    expect(f.messages.at(-1)).toMatchObject({
      type: "agent.config.apply.response",
      payload: { accepted: false, error: expect.stringContaining("REMOTE_MODEL_DENIED") },
    });
    expect(f.opens.ordinary.create).not.toHaveBeenCalled();
  } finally {
    release();
    await f.close();
  }
});

test("inbound direct resume denies Owner Kimi before native resume", async () => {
  const f = await nativeFixture();
  try {
    const original = await f.manager.createAgent(
      { provider: "code-plan", cwd: f.root },
      undefined,
      { workspaceId: "workspace" },
    );
    const handle = original.persistence!;
    await f.manager.closeAgent(original.id);
    await f.storage.flush();
    f.opens["code-plan"].create.mockClear();
    f.opens["code-plan"].resume.mockClear();
    await f.session.handleMessage({
      type: "resume_agent_request",
      requestId: "direct-resume",
      handle,
    });
    expect(f.messages).toContainEqual(
      expect.objectContaining({
        type: "rpc_error",
        payload: expect.objectContaining({ error: expect.stringContaining("REMOTE_MODEL_DENIED") }),
      }),
    );
    expect(f.opens["code-plan"].create).not.toHaveBeenCalled();
    expect(f.opens["code-plan"].resume).not.toHaveBeenCalled();
    expect(await f.storage.get(original.id)).toMatchObject({
      provider: "code-plan",
      persistence: handle,
    });
  } finally {
    await f.close();
  }
});

test("inbound stale removed profile cannot initialize from a retained manager client; known unknown-auth profiles remain usable", async () => {
  const f = await nativeFixture();
  try {
    const id = await f.seed("renamed-claude");
    const state = f.providers.getAgentManagerProviderState();
    const { "renamed-claude": _removed, ...definitions } = state.providerDefinitions;
    vi.spyOn(f.providers, "getAgentManagerProviderState").mockReturnValue({
      ...state,
      providerDefinitions: definitions,
    });
    await f.session.handleMessage({
      type: "agent.config.apply.request",
      requestId: "removed-profile",
      agentId: id,
      config: { modelId: "test-model" },
    });
    expect(f.messages.at(-1)).toMatchObject({
      type: "agent.config.apply.response",
      payload: { accepted: false, error: expect.stringContaining("REMOTE_MODEL_DENIED") },
    });
    expect(f.opens["renamed-claude"].create).not.toHaveBeenCalled();
    expect(f.session["allowsRemoteProvider"]("ordinary")).toBe(true);
    expect(await f.storage.get(id)).toMatchObject({ id, provider: "renamed-claude" });
  } finally {
    await f.close();
  }
});

test("manual account switch rechecks revoked Owner after awaited preparation without allocating its replacement", async () => {
  const f = await nativeFixture();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const entered = vi.fn();
  try {
    const original = await f.manager.createAgent(
      { provider: "commercial-codex", cwd: f.root, model: "test-model" },
      undefined,
      { workspaceId: "workspace" },
    );
    await f.manager.setLabels(original.id, {
      "amble.keys.selection": JSON.stringify({
        "connections:codex": ["commercial-codex", "renamed-codex"],
      }),
    });
    f.beforeOpen(async () => {
      entered();
      await gate;
    });
    const request = f.session.handleMessage({
      type: "agent.config.apply.request",
      requestId: "switch-account",
      agentId: original.id,
      config: { providerId: "renamed-codex", modelId: "test-model" },
    });
    await vi.waitFor(() => expect(entered).toHaveBeenCalled());
    f.setCurrent({ permissions: ["workspace.read", "workspace.write"], developer: undefined });
    release();
    await request;
    expect(f.messages.at(-1)).toMatchObject({
      type: "agent.config.apply.response",
      payload: { accepted: false, error: expect.stringContaining("REMOTE_MODEL_DENIED") },
    });
    expect(f.opens["renamed-codex"].create).not.toHaveBeenCalled();
    expect(f.opens["renamed-codex"].resume).not.toHaveBeenCalled();
    expect(await f.storage.get(original.id)).toMatchObject({
      id: original.id,
      labels: { "amble.keys.selection": expect.stringContaining("commercial-codex") },
    });
  } finally {
    release();
    await f.close();
  }
});

test.each([
  "remote-denied",
  "local-allowed",
  "changed-after-await",
  "revoked-after-allocation",
] as const)(
  "automatic combined API/account replacement checks its actual target (%s)",
  async (mode) => {
    const f = await nativeFixture(mode !== "local-allowed");
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const entered = vi.fn();
    let allocatedClose: ReturnType<typeof vi.spyOn> | undefined;
    let allocatedTurn: ReturnType<typeof vi.spyOn> | undefined;
    try {
      const original = await f.manager.createAgent(
        { provider: "commercial-codex", cwd: f.root, model: "test-model" },
        undefined,
        { workspaceId: "workspace" },
      );
      await f.manager.setLabels(original.id, {
        "amble.keys.selection": JSON.stringify({
          "connections:codex": ["commercial-codex", "renamed-codex"],
        }),
      });
      await f.manager.setAutoKeyFailover(original.id, true);
      const session = f.manager["requireSessionAgent"](original.id).session;
      // The first limit retries once on the same connection; the second one switches (ADR-0208).
      const limited = vi
        .spyOn(session, "startTurn")
        .mockRejectedValueOnce(new Error("429 rate limit"))
        .mockRejectedValueOnce(new Error("429 rate limit"));
      if (mode === "remote-denied")
        f.setCurrent({ permissions: ["workspace.read", "workspace.write"], developer: undefined });
      if (mode === "changed-after-await")
        f.beforeOpen(async () => {
          entered();
          await gate;
        });
      if (mode === "revoked-after-allocation") {
        const client = f.nativeClients["renamed-codex"];
        const create = f.opens["renamed-codex"].createSession;
        f.opens["renamed-codex"].create.mockImplementation(async (...args) => {
          const allocated = await create.apply(client, args);
          allocatedClose = vi.spyOn(allocated, "close");
          allocatedTurn = vi.spyOn(allocated, "startTurn");
          entered();
          await gate;
          return allocated;
        });
      }
      const registration = vi.spyOn(f.manager, "registerSession" as never);
      const run = f.manager.runAgent(original.id, "synthetic continuation", {
        initializationAdmission: f.session["remoteProviderInitializationAdmission"](),
      });
      const outcome = run.then(
        () => "completed",
        () => "denied",
      );
      if (mode === "changed-after-await") {
        await vi.waitFor(() => expect(entered).toHaveBeenCalled());
        const state = f.providers.getAgentManagerProviderState();
        vi.spyOn(f.providers, "getAgentManagerProviderState").mockReturnValue({
          ...state,
          providerDefinitions: {
            ...state.providerDefinitions,
            "renamed-codex": {
              ...state.providerDefinitions["renamed-codex"]!,
              directKeySource: "kimi-coding",
            },
          },
        });
        release();
      }
      if (mode === "revoked-after-allocation") {
        await vi.waitFor(() => expect(entered).toHaveBeenCalled());
        f.setCurrent({ permissions: ["workspace.read", "workspace.write"], developer: undefined });
        release();
      }
      await outcome;
      expect(limited).toHaveBeenCalledTimes(2);
      if (mode === "local-allowed") {
        expect(
          f.opens["renamed-codex"].create.mock.calls.length +
            f.opens["renamed-codex"].resume.mock.calls.length,
        ).toBeGreaterThan(0);
        expect(f.manager.getAgent(original.id)?.provider).toBe("renamed-codex");
      } else if (mode === "revoked-after-allocation") {
        expect(f.opens["renamed-codex"].create).toHaveBeenCalledOnce();
        expect(allocatedClose).toHaveBeenCalledOnce();
        expect(allocatedTurn).not.toHaveBeenCalled();
        expect(registration).not.toHaveBeenCalled();
      } else {
        expect(f.opens["renamed-codex"].create).not.toHaveBeenCalled();
        expect(f.opens["renamed-codex"].resume).not.toHaveBeenCalled();
        expect(JSON.stringify(await f.manager.getTimeline(original.id))).toContain(
          "AGENT_KEY_FAILOVER_FAILED",
        );
      }
    } finally {
      release();
      await f.close();
    }
  },
);

test("continuing a chat on another provider keeps the remote account-sharing rules", async () => {
  const f = await nativeFixture();
  try {
    const id = await f.seed("ordinary");
    // An ordinary API connection is open to this peer, so the chat moves across services.
    await f.session.handleMessage({
      type: "agent.provider.continue.request",
      requestId: "continue-allowed",
      agentId: id,
      provider: "moonshot",
      model: "test-model",
    });
    expect(f.messages.at(-1)).toMatchObject({
      type: "agent.provider.continue.response",
      payload: { requestId: "continue-allowed", accepted: true, provider: "moonshot" },
    });
    expect(f.manager.getAgent(id)).toMatchObject({ id, provider: "moonshot" });
    expect(f.opens.moonshot.create).toHaveBeenCalledOnce();
    expect(JSON.stringify(await f.manager.getTimeline(id))).toContain("Continued on");

    // A native account is not shared with this peer: refused before any session opens.
    f.setCurrent({ permissions: ["workspace.read", "workspace.write"], developer: undefined });
    await f.session.handleMessage({
      type: "agent.provider.continue.request",
      requestId: "continue-denied",
      agentId: id,
      provider: "renamed-claude",
    });
    expect(f.messages.at(-1)).toMatchObject({
      type: "agent.provider.continue.response",
      payload: { accepted: false, error: expect.stringContaining("REMOTE_MODEL_DENIED") },
    });
    expect(f.opens["renamed-claude"].create).not.toHaveBeenCalled();
    expect(f.manager.getAgent(id)?.provider).toBe("moonshot");
  } finally {
    await f.close();
  }
});

/** A chat this computer already opened, so no remote admission ran for it. */
async function runningChat(f: Awaited<ReturnType<typeof nativeFixture>>, provider: string) {
  const agent = await f.manager.createAgent(
    { provider, cwd: f.root, model: "test-model" },
    undefined,
    { workspaceId: "workspace" },
  );
  const native = f.manager["requireSessionAgent"](agent.id).session;
  // A paired device, whose access the host can withdraw. Local sessions ignore the id.
  Object.assign(f.session, { principalId: "paired-device" });
  return { id: agent.id, turn: vi.spyOn(native, "startTurn") };
}

/** Kimi Code stays on this computer; a personal account needs the sender's Owner access. */
async function restrictedChat(provider: "code-plan" | "renamed-claude") {
  const f = await nativeFixture();
  const chat = await runningChat(f, provider);
  if (provider === "renamed-claude")
    f.setCurrent({ permissions: ["workspace.read", "workspace.write"], developer: undefined });
  return { f, ...chat };
}

const typed = (agentId: string, extra: Record<string, unknown> = {}) =>
  ({
    type: "send_agent_message_request",
    requestId: "typed-send",
    agentId,
    text: "continue",
    messageId: randomUUID(),
    ...extra,
  }) as SessionInboundMessage;

const refused = {
  type: "send_agent_message_response",
  payload: expect.objectContaining({
    accepted: false,
    error: expect.stringContaining("REMOTE_MODEL_DENIED"),
  }),
};

test.each(["code-plan", "renamed-claude"] as const)(
  "a remote typed message never reaches an already running %s chat",
  async (provider) => {
    const { f, id, turn } = await restrictedChat(provider);
    try {
      await f.session.handleMessage(typed(id));
      expect(f.messages).toContainEqual(expect.objectContaining(refused));
      expect(turn).not.toHaveBeenCalled();
    } finally {
      await f.close();
    }
  },
);

test.each(["code-plan", "renamed-claude"] as const)(
  "naming an agent as the sender does not carry a remote message into a %s chat",
  async (provider) => {
    const { f, id, turn } = await restrictedChat(provider);
    try {
      const enqueue = vi.spyOn(f.agentMessages, "enqueue");
      await f.session.handleMessage(typed(id, { sourceAgentId: randomUUID() }));
      expect(enqueue).not.toHaveBeenCalled();
      expect(f.messages).toContainEqual(expect.objectContaining(refused));
      expect(turn).not.toHaveBeenCalled();
    } finally {
      await f.close();
    }
  },
);

test("an agent-sender message cannot start a saved code-plan chat from another device", async () => {
  const f = await nativeFixture();
  try {
    const id = await f.seed("code-plan");
    // The host's real queue delivers later with no memory of which device asked.
    Object.assign(f.session, {
      agentMessages: createTestAgentMessages({
        agentManager: f.manager,
        agentStorage: f.storage,
        logger: createTestLogger(),
      }),
    });
    await f.session.handleMessage(typed(id, { sourceAgentId: randomUUID() }));
    expect(f.opens["code-plan"].create).not.toHaveBeenCalled();
    expect(f.opens["code-plan"].resume).not.toHaveBeenCalled();
    expect(f.messages).toContainEqual(expect.objectContaining(refused));
  } finally {
    await f.close();
  }
});

test.each(["code-plan", "renamed-claude"] as const)(
  "remote spoken input never reaches an already running %s chat",
  async (provider) => {
    const { f, id, turn } = await restrictedChat(provider);
    try {
      await expect(
        f.session["handleSendAgentMessage"](
          id,
          "spoken",
          undefined,
          undefined,
          undefined,
          {},
          {
            spokenInput: true,
          },
        ),
      ).resolves.toMatchObject({
        ok: false,
        error: expect.stringContaining("REMOTE_MODEL_DENIED"),
      });
      expect(turn).not.toHaveBeenCalled();
    } finally {
      await f.close();
    }
  },
);

test.each(["code-plan", "renamed-claude"] as const)(
  "a remote device that may not message a %s chat cannot stop it either",
  async (provider) => {
    const { f, id } = await restrictedChat(provider);
    try {
      const cancel = vi.spyOn(f.manager, "cancelAgentRun");
      await f.session.handleMessage({
        type: "cancel_agent_request",
        requestId: "stop",
        agentId: id,
      });
      expect(cancel).not.toHaveBeenCalled();
      expect(f.messages.at(-1)).toMatchObject({
        type: "cancel_agent_response",
        payload: { requestId: "stop", error: expect.stringContaining("REMOTE_MODEL_DENIED") },
      });
    } finally {
      await f.close();
    }
  },
);

const review = (cwd: string, agentId: string): SessionInboundMessage => ({
  type: "agent.native_review.request",
  requestId: "review",
  agentId,
  workspaceId: "workspace",
  cwd,
  action: "inspect",
});

test.each(["code-plan", "renamed-claude"] as const)(
  "a remote native review never inspects an already running %s chat",
  async (provider) => {
    const { f, id } = await restrictedChat(provider);
    try {
      const inspect = vi.spyOn(f.manager, "inspectNativeReview");
      await f.session.handleMessage(review(f.root, id));
      expect(inspect).not.toHaveBeenCalled();
      expect(f.messages.at(-1)).toMatchObject({
        type: "agent.native_review.response",
        payload: { supported: false, error: "NATIVE_REVIEW_ACCESS_DENIED" },
      });
    } finally {
      await f.close();
    }
  },
);

test("a locked computer refuses a remote native review before touching the provider", async () => {
  const f = await nativeFixture();
  try {
    const { id } = await runningChat(f, "ordinary");
    const inspect = vi.spyOn(f.manager, "inspectNativeReview");
    Object.assign(f.session, {
      lockedHost: {
        admitRemotePrompt: () => {
          throw Object.assign(new Error("This computer is locked"), { code: "HOST_LOCKED" });
        },
      },
    });
    await f.session.handleMessage(review(f.root, id));
    expect(inspect).not.toHaveBeenCalled();
    Object.assign(f.session, { lockedHost: undefined });
  } finally {
    await f.close();
  }
});

test.each([
  ["a permitted remote Owner", true, "renamed-claude"],
  ["a permitted remote sender on an API connection", true, "ordinary"],
  ["this computer", false, "code-plan"],
] as const)("typed messages from %s still reach the chat", async (_label, remote, provider) => {
  const f = await nativeFixture(remote);
  try {
    const { id, turn } = await runningChat(f, provider);
    if (provider === "ordinary")
      f.setCurrent({ permissions: ["workspace.read", "workspace.write"], developer: undefined });
    await f.session.handleMessage(typed(id));
    await vi.waitFor(() => expect(turn).toHaveBeenCalledOnce());
    expect(f.messages).toContainEqual(
      expect.objectContaining({
        type: "send_agent_message_response",
        payload: expect.objectContaining({ accepted: true }),
      }),
    );
  } finally {
    await f.close();
  }
});

test("a password-connected owner still types into a running account chat", async () => {
  const f = await nativeFixture();
  try {
    const { id, turn } = await runningChat(f, "renamed-claude");
    // The host's own owner credential is not a paired principal, so the live lookup rejects it.
    Object.assign(f.session, { principalId: "owner" });
    f.setCurrent(undefined);
    await f.session.handleMessage(typed(id));
    await vi.waitFor(() => expect(turn).toHaveBeenCalledOnce());
  } finally {
    await f.close();
  }
});

test.each([
  ["lost access", true, 1],
  ["kept access", false, 2],
] as const)(
  "a rate-limited remote message is retried only while its sender has %s",
  async (_label, revoke, attempts) => {
    const f = await nativeFixture();
    try {
      const { id, turn } = await runningChat(f, "commercial-codex");
      await f.manager.setAutoKeyFailover(id, true);
      turn.mockImplementationOnce(async () => {
        if (revoke) f.setCurrent(undefined);
        throw new Error("429 rate limit");
      });
      await f.session.handleMessage(typed(id));
      // The request's account continuation is retired only once no further attempt can start.
      await vi.waitFor(() => expect(turn).toHaveBeenCalled());
      await vi.waitFor(() => expect(f.manager["accountContinuations"].has(id)).toBe(false));
      expect(turn).toHaveBeenCalledTimes(attempts);
    } finally {
      await f.close();
    }
  },
);
