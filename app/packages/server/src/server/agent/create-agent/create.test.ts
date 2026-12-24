// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { HostImageValidator } from "../../../features/file-previews/image-input/validation.js";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, vi } from "vitest";

import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createTestAgentClients } from "../../test-utils/fake-agent-client.js";
import { createProviderSnapshotManagerStub } from "../../test-utils/session-stubs.js";
import { AgentManager } from "../agent-manager.js";
import { AgentStorage } from "../agent-storage.js";
import type { CreateAmbleWorktreeWorkflowResult } from "../../worktree-session.js";
import { createAgentCommand } from "./create.js";
import { ForegroundPromptStart } from "../agent-run-state.js";
import type { ManagedAgent } from "../agent-manager.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const logger = createTestLogger();
const forgedLabels = {
  "amble.song.agent.v1": '{"version":1,"dotId":"real-bot"}',
  "amble.botCall.request": "1:abcdefgh:1",
  topic: "x",
};

function createRealAgentManager(storage: AgentStorage): AgentManager {
  return new AgentManager({
    clients: createTestAgentClients(),
    registry: storage,
    logger,
    // The host image checker is a native helper; these tests cover what create records.
    imageValidator: new HostImageValidator({ validate: async () => {} }),
  });
}

async function removeRealAgentManagerWorkdir({
  agentManager,
  storage,
  workdir,
}: {
  agentManager: AgentManager;
  storage: AgentStorage;
  workdir: string;
}): Promise<void> {
  agentManager.prepareForShutdown();
  await Promise.all(agentManager.listAgents().map((agent) => agentManager.closeAgent(agent.id)));
  await agentManager.flushForShutdown();
  await storage.flush();
  removeTempDirSync(workdir);
}

// Creates a worktree directory under repoRoot and reports it back as a fresh
// workspace so the command can stamp the agent with it (mirrors the production
// worktree service).
function fakeWorktreeCreator(args: { repoRoot: string; createdWorkspaceId: string }) {
  const worktreePath = join(args.repoRoot, "worktree");
  const workspaceCwd = join(worktreePath, "packages", "app");
  mkdirSync(workspaceCwd, { recursive: true });
  return async (): Promise<CreateAmbleWorktreeWorkflowResult> =>
    ({
      worktree: { worktreePath },
      intent: {},
      workspace: { workspaceId: args.createdWorkspaceId, cwd: workspaceCwd },
      repoRoot: args.repoRoot,
      created: true,
    }) as unknown as CreateAmbleWorktreeWorkflowResult;
}

test("session create forwards clientMessageId to the initial prompt run options", async () => {
  const snapshot = {
    id: "agent-1",
    provider: "codex",
    cwd: "/tmp/amble-create-test",
    runtimeInfo: null,
  } as ManagedAgent;
  const streamAgent = vi.fn(() => (async function* noop() {})());
  const dependencies: Parameters<typeof createAgentCommand>[0] = {
    agentManager: {
      createAgent: vi.fn(async () => snapshot),
      getAgent: vi.fn(() => snapshot),
      tryRunOutOfBand: vi.fn(() => false),
      hasInFlightRun: vi.fn(() => false),
      reloadStalePluginSession: async () => {},
      streamAgent,
      waitForAgentRunStart: vi.fn(async () => undefined),
    } as unknown as Parameters<typeof createAgentCommand>[0]["agentManager"],
    agentStorage: {} as Parameters<typeof createAgentCommand>[0]["agentStorage"],
    logger: createTestLogger(),
    providerSnapshotManager: createProviderSnapshotManagerStub().manager,
  };

  await createAgentCommand(dependencies, {
    kind: "session",
    config: { provider: "codex", cwd: "/tmp/amble-create-test" },
    workspaceId: "ws-create-test",
    initialPrompt: "hello from create",
    clientMessageId: "msg-create-1",
    labels: {},
    provisionalTitle: null,
    firstAgentContext: { attachments: [] },
  });

  expect(streamAgent).toHaveBeenCalledWith(
    "agent-1",
    "hello from create",
    { clientMessageId: "msg-create-1", goalUserRequest: true },
    expect.any(ForegroundPromptStart),
  );
});

test("session create forwards reasoningSummary to the initial prompt run options", async () => {
  const snapshot = {
    id: "agent-1",
    provider: "codex",
    cwd: "/tmp/amble-create-test",
    runtimeInfo: null,
  } as ManagedAgent;
  const streamAgent = vi.fn(() => (async function* noop() {})());
  const dependencies: Parameters<typeof createAgentCommand>[0] = {
    agentManager: {
      createAgent: vi.fn(async () => snapshot),
      getAgent: vi.fn(() => snapshot),
      tryRunOutOfBand: vi.fn(() => false),
      hasInFlightRun: vi.fn(() => false),
      reloadStalePluginSession: async () => {},
      streamAgent,
      waitForAgentRunStart: vi.fn(async () => undefined),
    } as unknown as Parameters<typeof createAgentCommand>[0]["agentManager"],
    agentStorage: {} as Parameters<typeof createAgentCommand>[0]["agentStorage"],
    logger: createTestLogger(),
    providerSnapshotManager: createProviderSnapshotManagerStub().manager,
  };

  await createAgentCommand(dependencies, {
    kind: "session",
    config: { provider: "codex", cwd: "/tmp/amble-create-test" },
    workspaceId: "ws-create-test",
    initialPrompt: "hello from create",
    reasoningSummary: "none",
    labels: {},
    provisionalTitle: null,
    firstAgentContext: { attachments: [] },
  });

  expect(streamAgent).toHaveBeenCalledWith(
    "agent-1",
    "hello from create",
    { reasoningSummary: "none", goalUserRequest: true, clientMessageId: expect.any(String) },
    expect.any(ForegroundPromptStart),
  );
});

test("session create logs the first prompt under the id it records when the client sent none", async () => {
  const snapshot = {
    id: "agent-1",
    provider: "codex",
    cwd: "/tmp/amble-create-test",
    runtimeInfo: null,
  } as ManagedAgent;
  const streamAgent = vi.fn(() => (async function* noop() {})());
  const baseLogger = createTestLogger();
  const childBindings: Array<Record<string, unknown>> = [];
  const spyLogger = {
    ...baseLogger,
    child: (bindings: Record<string, unknown>) => {
      childBindings.push(bindings);
      return baseLogger.child(bindings);
    },
  } as typeof baseLogger;
  const dependencies: Parameters<typeof createAgentCommand>[0] = {
    agentManager: {
      createAgent: vi.fn(async () => snapshot),
      getAgent: vi.fn(() => snapshot),
      tryRunOutOfBand: vi.fn(() => false),
      hasInFlightRun: vi.fn(() => false),
      reloadStalePluginSession: async () => {},
      streamAgent,
      waitForAgentRunStart: vi.fn(async () => undefined),
    } as unknown as Parameters<typeof createAgentCommand>[0]["agentManager"],
    agentStorage: {} as Parameters<typeof createAgentCommand>[0]["agentStorage"],
    logger: spyLogger,
    providerSnapshotManager: createProviderSnapshotManagerStub().manager,
  };

  await createAgentCommand(dependencies, {
    kind: "session",
    config: { provider: "codex", cwd: "/tmp/amble-create-test" },
    workspaceId: "ws-create-test",
    initialPrompt: "hello from create",
    labels: {},
    provisionalTitle: null,
    firstAgentContext: { attachments: [] },
  });

  const recordedId = (
    streamAgent.mock.calls[0] as unknown as [string, unknown, { clientMessageId: string }]
  )[2].clientMessageId;
  expect(recordedId).toEqual(expect.any(String));
  expect(childBindings).toContainEqual({ clientMessageId: recordedId });
});

test("session create validates the requested mode against the provider's modes", async () => {
  const snapshot = {
    id: "agent-1",
    provider: "opencode",
    cwd: "/tmp/amble-create-test",
    runtimeInfo: null,
  } as ManagedAgent;
  const createAgent = vi.fn(async () => snapshot);
  const stub = createProviderSnapshotManagerStub();
  stub.resolveCreateConfig.mockRejectedValue(
    new Error("Invalid mode 'plan' for provider 'opencode'. Available modes: build, myplan"),
  );
  const dependencies: Parameters<typeof createAgentCommand>[0] = {
    agentManager: {
      createAgent,
    } as unknown as Parameters<typeof createAgentCommand>[0]["agentManager"],
    agentStorage: {} as Parameters<typeof createAgentCommand>[0]["agentStorage"],
    logger: createTestLogger(),
    providerSnapshotManager: stub.manager,
  };

  await expect(
    createAgentCommand(dependencies, {
      kind: "session",
      config: { provider: "opencode", cwd: "/tmp/amble-create-test", modeId: "plan" },
      workspaceId: "ws-create-test",
      labels: {},
      provisionalTitle: null,
      firstAgentContext: { attachments: [] },
    }),
  ).rejects.toThrow("Invalid mode 'plan'");

  expect(stub.resolveCreateConfig).toHaveBeenCalledWith(
    expect.objectContaining({
      provider: "opencode",
      cwd: "/tmp/amble-create-test",
      requestedMode: "plan",
    }),
  );
  expect(createAgent).not.toHaveBeenCalled();
});

test("session create applies the resolved mode from the provider create config", async () => {
  const snapshot = {
    id: "agent-1",
    provider: "opencode",
    cwd: "/tmp/amble-create-test",
    runtimeInfo: null,
  } as ManagedAgent;
  const createAgent = vi.fn(async () => snapshot);
  const stub = createProviderSnapshotManagerStub();
  stub.resolveCreateConfig.mockResolvedValue({
    modeId: "build",
    providerOptions: { auto_accept: true },
  });
  const dependencies: Parameters<typeof createAgentCommand>[0] = {
    agentManager: {
      createAgent,
      getAgent: vi.fn(() => snapshot),
    } as unknown as Parameters<typeof createAgentCommand>[0]["agentManager"],
    agentStorage: {} as Parameters<typeof createAgentCommand>[0]["agentStorage"],
    logger: createTestLogger(),
    providerSnapshotManager: stub.manager,
  };

  await createAgentCommand(dependencies, {
    kind: "session",
    config: { provider: "opencode", cwd: "/tmp/amble-create-test", modeId: "build" },
    workspaceId: "ws-create-test",
    labels: {},
    provisionalTitle: null,
    firstAgentContext: { attachments: [] },
  });

  expect(createAgent).toHaveBeenCalledWith(
    expect.objectContaining({
      modeId: "build",
      providerOptions: { auto_accept: true },
    }),
    undefined,
    expect.anything(),
  );
});

test("remote session create activates option-carried Full for a floor provider", async () => {
  const snapshot = {
    id: "agent-opencode",
    provider: "opencode",
    cwd: "/tmp/amble-create-test",
    runtimeInfo: null,
  } as ManagedAgent;
  const createAgent = vi.fn(async () => snapshot);
  const stub = createProviderSnapshotManagerStub();
  stub.supportsUnattendedCommandFloor.mockReturnValue(true);
  stub.classifyMode.mockReturnValue({
    provider: "opencode",
    explicitModeId: "build",
    modeId: "build",
    isUnattended: true,
    rank: 4,
  });
  const modes = [
    { id: "build", label: "Build", permissionTier: "moderate" as const },
    { id: "plan", label: "Plan", permissionTier: "planning" as const },
  ];
  stub.resolveCreateConfig.mockImplementation(async (input) => ({
    modeId: input.selectMode?.(modes) ?? input.requestedMode,
    providerOptions: input.unattended ? { auto_accept: true } : input.providerOptions,
  }));
  const dependencies: Parameters<typeof createAgentCommand>[0] = {
    workerPermissionLevel: "full",
    agentManager: {
      createAgent,
      getAgent: vi.fn(() => snapshot),
      effectiveOptionsFor: (_provider: string, options: object) => options ?? {},
    } as unknown as Parameters<typeof createAgentCommand>[0]["agentManager"],
    agentStorage: {} as Parameters<typeof createAgentCommand>[0]["agentStorage"],
    logger: createTestLogger(),
    providerSnapshotManager: stub.manager,
  };

  await createAgentCommand(dependencies, {
    kind: "session",
    crossHostOrchestration: true,
    config: { provider: "opencode", cwd: "/tmp/amble-create-test", modeId: "build" },
    workspaceId: "ws-create-test",
    labels: {},
    provisionalTitle: null,
    firstAgentContext: { attachments: [] },
  });

  expect(stub.resolveCreateConfig).toHaveBeenCalledWith(
    expect.objectContaining({ provider: "opencode", unattended: true }),
  );
  expect(createAgent).toHaveBeenCalledWith(
    expect.objectContaining({
      modeId: "build",
      providerOptions: { auto_accept: true },
    }),
    undefined,
    expect.anything(),
  );
});

test("mcp create accepts provider-only internal input and leaves model undefined", async () => {
  const snapshot = {
    id: "agent-1",
    provider: "claude",
    cwd: "/tmp/amble-create-test",
    runtimeInfo: null,
  } as ManagedAgent;
  const createAgent = vi.fn(async () => snapshot);
  const dependencies: Parameters<typeof createAgentCommand>[0] = {
    agentManager: {
      createAgent,
      getAgent: vi.fn(() => snapshot),
    } as unknown as Parameters<typeof createAgentCommand>[0]["agentManager"],
    agentStorage: {} as Parameters<typeof createAgentCommand>[0]["agentStorage"],
    logger: createTestLogger(),
    providerSnapshotManager: {
      resolveCreateConfig: vi.fn(async (input) => {
        expect(input.provider).toBe("claude");
        return {};
      }),
    } as Parameters<typeof createAgentCommand>[0]["providerSnapshotManager"],
  };

  await createAgentCommand(dependencies, {
    kind: "mcp",
    provider: "claude",
    cwd: "/tmp/amble-create-test",
    workspaceId: "ws-create-test",
    title: "provider default",
    initialPrompt: "hello",
    subscribe: false,
  });

  expect(createAgent).toHaveBeenCalledWith(
    expect.objectContaining({
      provider: "claude",
      model: undefined,
    }),
    undefined,
    expect.objectContaining({
      workspaceId: "ws-create-test",
    }),
  );
});

test("session create stamps the requested workspaceId when no worktree setup runs", async () => {
  const workdir = createTempDirSync("create-agent-test-", { cleanup: "manual" });
  const storage = new AgentStorage(join(workdir, "agents"), logger);
  const agentManager = createRealAgentManager(storage);

  try {
    const { snapshot } = await createAgentCommand(
      {
        agentManager,
        agentStorage: storage,
        logger,
        providerSnapshotManager: createProviderSnapshotManagerStub().manager,
      },
      {
        kind: "session",
        config: { provider: "codex", cwd: workdir },
        workspaceId: "ws-source",
        labels: {},
        provisionalTitle: null,
        firstAgentContext: { attachments: [] },
      },
    );

    const stored = await storage.get(snapshot.id);
    expect(stored?.workspaceId).toBe("ws-source");
  } finally {
    await removeRealAgentManagerWorkdir({ agentManager, storage, workdir });
  }
});

test("mcp create stamps the new worktree's workspaceId, not the parent's", async () => {
  const workdir = createTempDirSync("create-agent-test-", { cleanup: "manual" });
  const storage = new AgentStorage(join(workdir, "agents"), logger);
  const agentManager = createRealAgentManager(storage);
  const providerSnapshotManager = createProviderSnapshotManagerStub().manager;

  try {
    const { snapshot: parent } = await createAgentCommand(
      { agentManager, agentStorage: storage, logger, providerSnapshotManager },
      {
        kind: "session",
        config: { provider: "codex", cwd: workdir },
        workspaceId: "ws-parent",
        labels: {},
        provisionalTitle: null,
        firstAgentContext: { attachments: [] },
      },
    );

    const { snapshot: child } = await createAgentCommand(
      {
        agentManager,
        agentStorage: storage,
        logger,
        providerSnapshotManager,
        createAmbleWorktree: fakeWorktreeCreator({
          repoRoot: workdir,
          createdWorkspaceId: "ws-new-worktree",
        }),
      },
      {
        kind: "mcp",
        provider: "codex/gpt-5.4",
        title: "child",
        initialPrompt: "do the thing",
        subscribe: false,
        callerAgentId: parent.id,
        worktree: { worktreeName: "feature", baseBranch: "main" },
      },
    );

    const storedChild = await storage.get(child.id);
    expect(storedChild?.workspaceId).toBe("ws-new-worktree");
    expect(child.cwd).toBe(join(workdir, "worktree", "packages", "app"));
  } finally {
    await removeRealAgentManagerWorkdir({ agentManager, storage, workdir });
  }
});

test("mcp create exposes the created worktree before dispatching the initial prompt", async () => {
  const workdir = createTempDirSync("create-agent-worktree-callback-test-", { cleanup: "manual" });
  const storage = new AgentStorage(join(workdir, "agents"), logger);
  const agentManager = createRealAgentManager(storage);
  const createdWorktree = await fakeWorktreeCreator({
    repoRoot: workdir,
    createdWorkspaceId: "ws-created-worktree",
  })();
  let observed:
    | {
        createdWorktree: CreateAmbleWorktreeWorkflowResult | null;
        lifecycle: ManagedAgent["lifecycle"] | null;
      }
    | undefined;

  try {
    await createAgentCommand(
      {
        agentManager,
        agentStorage: storage,
        logger,
        providerSnapshotManager: {
          async resolveCreateConfig() {
            return {};
          },
        },
        createAmbleWorktree: async () => createdWorktree,
      },
      {
        kind: "mcp",
        provider: "codex",
        cwd: workdir,
        title: "worktree callback",
        initialPrompt: "Say done.",
        subscribe: false,
        worktree: { worktreeName: "feature", baseBranch: "main" },
        onCreated: ({ agentId, createdWorktree: callbackWorktree }) => {
          observed = {
            createdWorktree: callbackWorktree,
            lifecycle: agentManager.getAgent(agentId)?.lifecycle ?? null,
          };
        },
      },
    );

    expect(observed).toEqual({ createdWorktree, lifecycle: "idle" });
  } finally {
    await removeRealAgentManagerWorkdir({ agentManager, storage, workdir });
  }
});

test("session create keeps the prompt title after the initial prompt settles", async () => {
  const workdir = createTempDirSync("create-agent-title-test-", { cleanup: "manual" });
  const storage = new AgentStorage(join(workdir, "agents"), logger);
  const agentManager = createRealAgentManager(storage);
  const title = "Implement auth retries with backoff";

  try {
    const { snapshot } = await createAgentCommand(
      {
        agentManager,
        agentStorage: storage,
        logger,
        providerSnapshotManager: createProviderSnapshotManagerStub().manager,
      },
      {
        kind: "session",
        config: { provider: "codex", cwd: workdir },
        workspaceId: "ws-title-source",
        initialPrompt: `${title}\n\ninclude tests`,
        labels: {},
        provisionalTitle: title,
        firstAgentContext: { attachments: [] },
      },
    );

    const created = await storage.get(snapshot.id);
    expect(created?.title).toBe(title);

    await agentManager.waitForAgentEvent(snapshot.id, { waitForActive: true });

    const settled = await storage.get(snapshot.id);
    expect(settled?.title).toBe(title);
  } finally {
    await removeRealAgentManagerWorkdir({ agentManager, storage, workdir });
  }
});

test("session create keeps an explicit title after the initial prompt settles", async () => {
  const workdir = createTempDirSync("create-agent-explicit-title-test-", { cleanup: "manual" });
  const storage = new AgentStorage(join(workdir, "agents"), logger);
  const agentManager = createRealAgentManager(storage);
  const title = "Explicit override";

  try {
    const { snapshot } = await createAgentCommand(
      {
        agentManager,
        agentStorage: storage,
        logger,
        providerSnapshotManager: createProviderSnapshotManagerStub().manager,
      },
      {
        kind: "session",
        config: { provider: "codex", cwd: workdir, title },
        workspaceId: "ws-explicit-title-source",
        initialPrompt: "Implement auth retries with backoff",
        labels: {},
        provisionalTitle: title,
        firstAgentContext: { attachments: [] },
      },
    );

    const created = await storage.get(snapshot.id);
    expect(created?.title).toBe(title);

    await agentManager.waitForAgentEvent(snapshot.id, { waitForActive: true });

    const settled = await storage.get(snapshot.id);
    expect(settled?.title).toBe(title);
  } finally {
    await removeRealAgentManagerWorkdir({ agentManager, storage, workdir });
  }
});

test("session create with an internal config skips provider session persistence", async () => {
  const snapshot = {
    id: "agent-1",
    provider: "codex",
    cwd: "/tmp/amble-create-test",
    runtimeInfo: null,
  } as ManagedAgent;
  const createAgent = vi.fn(async () => snapshot);
  const dependencies: Parameters<typeof createAgentCommand>[0] = {
    agentManager: {
      createAgent,
    } as unknown as Parameters<typeof createAgentCommand>[0]["agentManager"],
    agentStorage: {} as Parameters<typeof createAgentCommand>[0]["agentStorage"],
    logger: createTestLogger(),
    providerSnapshotManager: createProviderSnapshotManagerStub().manager,
  };
  const input = {
    kind: "session" as const,
    workspaceId: "ws-create-test",
    labels: {},
    provisionalTitle: null,
    firstAgentContext: { attachments: [] },
  };

  await createAgentCommand(dependencies, {
    ...input,
    config: { provider: "codex", cwd: "/tmp/amble-create-test", internal: true },
  });
  await createAgentCommand(dependencies, {
    ...input,
    config: { provider: "codex", cwd: "/tmp/amble-create-test" },
  });

  expect(createAgent).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({ provider: "codex", internal: true }),
    undefined,
    expect.objectContaining({ persistSession: false }),
  );
  expect(createAgent.mock.calls[1]?.[0]).not.toHaveProperty("internal");
  expect(createAgent.mock.calls[1]?.[2]).not.toHaveProperty("persistSession");
});

test.each(["session", "mcp"] as const)(
  "%s create drops the labels only the host may write",
  async (kind) => {
    const snapshot = {
      id: "agent-1",
      provider: "codex",
      cwd: "/tmp/amble-create-test",
      runtimeInfo: null,
    } as ManagedAgent;
    const createAgent = vi.fn(
      async (_config: unknown, _id?: string, _options?: { labels?: Record<string, string> }) =>
        snapshot,
    );
    const dependencies: Parameters<typeof createAgentCommand>[0] = {
      agentManager: {
        createAgent,
        getAgent: vi.fn(() => snapshot),
      } as unknown as Parameters<typeof createAgentCommand>[0]["agentManager"],
      agentStorage: {} as Parameters<typeof createAgentCommand>[0]["agentStorage"],
      logger: createTestLogger(),
      providerSnapshotManager: createProviderSnapshotManagerStub().manager,
    };

    await createAgentCommand(
      dependencies,
      kind === "session"
        ? {
            kind,
            config: { provider: "codex", cwd: "/tmp/amble-create-test" },
            workspaceId: "ws-create-test",
            labels: { ...forgedLabels },
            provisionalTitle: null,
            firstAgentContext: { attachments: [] },
          }
        : {
            kind,
            provider: "codex",
            cwd: "/tmp/amble-create-test",
            workspaceId: "ws-create-test",
            title: "forged",
            labels: { ...forgedLabels, "amble.botCall.request": "handled:abcdefgh" },
            subscribe: false,
          },
    );

    expect(createAgent.mock.calls[0]?.[2]?.labels).toEqual({ topic: "x" });
  },
);

test.each([
  { kind: "session", owner: true, saved: "bypassPermissions", expected: "bypassPermissions" },
  { kind: "session", owner: true, saved: "removed", expected: "default" },
  { kind: "session", owner: true, saved: "removed", offered: [], expected: undefined },
  {
    kind: "session",
    owner: true,
    saved: "removed",
    offered: [{ id: "bypassPermissions" }],
    expected: undefined,
  },
  { kind: "mcp", owner: true, saved: "removed", offered: [], expected: undefined },
  { kind: "mcp", owner: true, saved: "bypassPermissions", expected: "bypassPermissions" },
  { kind: "mcp", owner: true, saved: "removed", expected: "default" },
  {
    kind: "mcp",
    owner: true,
    saved: "bypassPermissions",
    explicit: "default",
    expected: "default",
  },
  { kind: "mcp", saved: "bypassPermissions", expected: undefined },
  {
    kind: "mcp",
    owner: true,
    storedOwner: "verified",
    saved: "bypassPermissions",
    expected: "bypassPermissions",
  },
  {
    kind: "mcp",
    owner: true,
    storedOwner: "revoked",
    saved: "bypassPermissions",
    expected: undefined,
  },
  { kind: "session", childOf: "default", saved: "bypassPermissions", expected: "plan" },
  { kind: "session", childOf: "read-only", saved: "bypassPermissions", expected: "plan" },
  { kind: "mcp", parentMode: "default", saved: "bypassPermissions", expected: "plan" },
  { kind: "mcp", parentMode: "bypassPermissions", saved: "default", expected: "default" },
  { kind: "mcp", ceiling: 3, saved: "bypassPermissions", expected: "default" },
  { kind: "mcp", ceiling: 4, saved: "bypassPermissions", expected: "plan" },
  { kind: "mcp", ceiling: 3, saved: "bypassPermissions", explicit: "plan", expected: "plan" },
  { kind: "mcp", parentMode: "plan", saved: "bypassPermissions", expected: "read-only" },
  { kind: "mcp", parentMode: "read-only", saved: "bypassPermissions", expected: "plan" },
  {
    kind: "mcp",
    parentMode: "plan",
    saved: "bypassPermissions",
    explicit: "bypassPermissions",
    denied: true,
  },
] as const)("routed creation resolves entry mode for %j", async (scenario) => {
  const modes =
    "offered" in scenario
      ? scenario.offered
      : [{ id: "default" }, { id: "plan" }, { id: "read-only" }, { id: "bypassPermissions" }];
  const snapshot = { id: "child", provider: "codex", cwd: process.cwd() } as ManagedAgent;
  const parent = {
    id: "parent",
    provider: "claude",
    cwd: process.cwd(),
    currentModeId:
      "parentMode" in scenario
        ? scenario.parentMode
        : "childOf" in scenario
          ? scenario.childOf
          : undefined,
  } as ManagedAgent;
  const createAgent = vi.fn(async () => snapshot);
  const dependencies: Parameters<typeof createAgentCommand>[0] = {
    agentManager: {
      createAgent,
      getAgent: (id: string) => (id === "parent" ? parent : snapshot),
      getRoutingModeCeiling: () => undefined,
      isOwnerHeld: () => "storedOwner" in scenario && scenario.storedOwner === "verified",
      resolveRoutingStart: () => ({
        providerId: "codex",
        modelId: "saved-model",
        modeId: scenario.saved,
        strategy: "priority",
        enrollment: { entryId: "entry", service: "codex", strategy: "priority" },
      }),
    } as unknown as AgentManager,
    agentStorage: {} as Parameters<typeof createAgentCommand>[0]["agentStorage"],
    logger,
    providerSnapshotManager: {
      async resolveCreateConfig(input) {
        return {
          modeId: input.selectMode ? input.selectMode(modes) : input.requestedMode,
          providerOptions: undefined,
        };
      },
    },
  };
  const creation = createAgentCommand(
    dependencies,
    scenario.kind === "session"
      ? {
          kind: "session",
          routingEntryOwner: "childOf" in scenario ? undefined : scenario.owner,
          ...("childOf" in scenario
            ? { source: { kind: "agent-message" as const, agentId: parent.id } }
            : {}),
          workspaceId: "workspace",
          config: { provider: "amble-routing", cwd: process.cwd() },
          labels: {},
          provisionalTitle: null,
          firstAgentContext: { attachments: [] },
        }
      : {
          kind: "mcp",
          provider: "amble-routing",
          routingEntryOwner: "owner" in scenario ? true : undefined,
          ...("storedOwner" in scenario
            ? { owner: { kind: "device" as const, principalId: "paired" } }
            : {}),
          routingModeCeiling: "ceiling" in scenario ? scenario.ceiling : undefined,
          mode: "explicit" in scenario ? scenario.explicit : undefined,
          callerAgentId: "parentMode" in scenario ? parent.id : undefined,
          workspaceId: "workspace",
          cwd: process.cwd(),
          title: "Routed child",
          subscribe: false,
        },
  );
  if ("denied" in scenario) {
    await expect(creation).rejects.toThrow(/AGENT_MODE_ESCALATION_DENIED/);
    expect(createAgent).not.toHaveBeenCalled();
  } else {
    await creation;
    expect(createAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "codex",
        model: "saved-model",
        modeId: scenario.expected,
      }),
      undefined,
      expect.objectContaining({
        routing: expect.objectContaining({
          entryId: "entry",
          ...("ceiling" in scenario ? { modeCeiling: scenario.ceiling } : {}),
        }),
      }),
    );
  }
});

test.each([
  { name: "keeps choices the starting connection supports", rejected: [], mode: "plan" },
  {
    name: "drops choices it does not support",
    rejected: ["modeId", "thinkingOptionId"],
    mode: "bypassPermissions",
  },
])("a new routed chat $name", async ({ rejected, mode }) => {
  const snapshot = { id: "child", provider: "codex", cwd: process.cwd() } as ManagedAgent;
  const createAgent = vi.fn(async () => snapshot);
  const dependencies: Parameters<typeof createAgentCommand>[0] = {
    agentManager: {
      createAgent,
      getAgent: () => snapshot,
      getRoutingModeCeiling: () => undefined,
      isOwnerHeld: () => true,
      resolveRoutingStart: () => ({
        providerId: "codex",
        modelId: "saved-model",
        modeId: "bypassPermissions",
        strategy: "priority",
        enrollment: { entryId: "entry", service: "codex", strategy: "priority" },
      }),
    } as unknown as AgentManager,
    agentStorage: {} as Parameters<typeof createAgentCommand>[0]["agentStorage"],
    logger,
    providerSnapshotManager: {
      async resolveCreateConfig(input) {
        return { modeId: input.requestedMode, providerOptions: undefined };
      },
      async listModes() {
        return [{ id: "bypassPermissions", label: "Bypass" }];
      },
      async validateAgentConfiguration() {
        return rejected.map((field) => ({ path: [field], message: "unavailable" }));
      },
    },
  };

  await createAgentCommand(dependencies, {
    kind: "session",
    workspaceId: "workspace",
    config: {
      provider: "amble-routing",
      cwd: process.cwd(),
      modeId: "plan",
      thinkingOptionId: "high",
    },
    labels: {},
    provisionalTitle: null,
    firstAgentContext: { attachments: [] },
  });

  expect(createAgent).toHaveBeenCalledWith(
    expect.objectContaining({
      provider: "codex",
      modeId: mode,
      ...(rejected.length === 0 ? { thinkingOptionId: "high" } : {}),
    }),
    undefined,
    expect.anything(),
  );
});

test.each([
  { level: undefined, local: true, mode: "default" },
  { level: "ask", local: true, mode: "default" },
  { level: "auto", local: true, mode: "auto" },
  { level: "full", local: true, mode: "bypassPermissions" },
  { level: "full", local: false, mode: "default" },
  { level: "full", local: true, floor: false, mode: "auto" },
] as const)(
  "worker startup applies $level with owner turn $local and floor $floor",
  async (scenario) => {
    const provider = "claude";
    const modes = [
      { id: "default", label: "Ask", permissionTier: "safe" },
      { id: "auto", label: "Auto", permissionTier: "moderate" },
      { id: "bypassPermissions", label: "Bypass", permissionTier: "dangerous", isUnattended: true },
    ] as const;
    const turn = {};
    const parent = {
      id: "parent",
      provider,
      cwd: process.cwd(),
      workspaceId: "ws",
      currentModeId: "default",
      config: { provider, cwd: process.cwd() },
      availableModes: modes,
      labels: {},
    } as unknown as ManagedAgent;
    const agents = new Map([[parent.id, parent]]);
    const createAgent = vi.fn(async (config: ManagedAgent["config"]) => {
      const agent = {
        ...parent,
        id: String(agents.size),
        config,
        currentModeId: config.modeId ?? null,
      };
      agents.set(agent.id, agent);
      return agent;
    });
    const stub = createProviderSnapshotManagerStub();
    stub.resolveCreateConfig.mockImplementation(async (input) => ({
      modeId: input.selectMode
        ? input.selectMode(modes)
        : (input.requestedMode ?? input.parent?.currentModeId ?? undefined),
      providerOptions: input.providerOptions,
    }));
    const dependencies: Parameters<typeof createAgentCommand>[0] = {
      agentManager: {
        getAgent: (id: string) => agents.get(id),
        createAgent,
        getLocalOwnerTurn: () => turn,
        effectiveOptionsFor: (_provider: string, options: object) => options ?? {},
      } as unknown as AgentManager,
      agentStorage: {} as AgentStorage,
      logger,
      providerSnapshotManager: {
        resolveCreateConfig: stub.resolveCreateConfig,
        classifyMode: stub.classifyMode,
        supportsUnattendedCommandFloor: () => !("floor" in scenario) || scenario.floor,
      },
      workerPermissionLevel: scenario.level,
      ...(scenario.local ? { ownerWorkerTurn: turn } : {}),
    };
    const command = {
      kind: "mcp",
      provider,
      title: "child",
      subscribe: false,
      callerAgentId: parent.id,
    } as const;
    const child = await createAgentCommand(dependencies, command);
    expect(child.snapshot.config.modeId).toBe(scenario.mode);
    if (scenario.level) {
      // A descendant without an owner turn can retain its allowed level. Explicit
      // agent-supplied mode IDs cannot raise the host's startup level.
      const grandchild = await createAgentCommand(
        { ...dependencies, ownerWorkerTurn: undefined },
        { ...command, callerAgentId: child.snapshot.id, mode: "bypassPermissions" },
      );
      expect(grandchild.snapshot.config.modeId).toBe(scenario.mode);
    } else {
      await expect(
        createAgentCommand(dependencies, {
          ...command,
          mode: "bypassPermissions",
        }),
      ).rejects.toThrow("AGENT_MODE_ESCALATION_DENIED");
    }
    if (scenario.level === "ask") {
      stub.resolveCreateConfig.mockImplementation(async (request) => ({
        modeId: request.selectMode?.([modes[2]]),
        providerOptions: request.providerOptions,
      }));
      await expect(createAgentCommand(dependencies, command)).rejects.toThrow(
        "No compatible orchestration permission mode",
      );
    }
  },
);

test("session create records inline images on the first user message", async () => {
  const workdir = createTempDirSync("create-agent-inline-image-test-", { cleanup: "manual" });
  const storage = new AgentStorage(join(workdir, "agents"), logger);
  const agentManager = createRealAgentManager(storage);
  // Images are checked before the agent starts, so this must be a complete PNG, not its signature.
  const imageBytes = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==",
    "base64",
  );

  try {
    const { snapshot } = await createAgentCommand(
      {
        agentManager,
        agentStorage: storage,
        logger,
        ambleHome: workdir,
        providerSnapshotManager: createProviderSnapshotManagerStub().manager,
      },
      {
        kind: "session",
        config: { provider: "codex", cwd: workdir },
        workspaceId: "ws-inline-image",
        initialPrompt: "What is in this image?",
        images: [{ data: imageBytes.toString("base64"), mimeType: "image/png" }],
        labels: {},
        provisionalTitle: null,
        firstAgentContext: { attachments: [] },
      },
    );

    await vi.waitFor(async () => {
      const firstMessage = (await agentManager.getTimeline(snapshot.id)).find(
        (item) => item.type === "user_message",
      );
      expect(firstMessage?.images).toMatchObject([
        { fileName: "image.png", mimeType: "image/png" },
      ]);
    });
  } finally {
    await removeRealAgentManagerWorkdir({ agentManager, storage, workdir });
  }
});
