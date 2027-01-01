import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { SessionInboundMessage } from "@getpaseo/protocol/messages";

const promptMocks = vi.hoisted(() => ({
  sendPromptToAgent: vi.fn(async () => ({
    disposition: "turn_started",
    started: Promise.resolve(),
  })),
  createAgentCommand: vi.fn(async () => ({
    snapshot: { id: "created-manager", provider: "codex", cwd: "/tmp/manager" },
    liveSnapshot: { id: "created-manager", provider: "codex", cwd: "/tmp/manager" },
    initialPromptStarted: true,
  })),
}));

vi.mock("./agent/agent-prompt.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./agent/agent-prompt.js")>()),
  sendPromptToAgent: promptMocks.sendPromptToAgent,
}));

vi.mock("./agent/create-agent/create.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./agent/create-agent/create.js")>()),
  createAgentCommand: promptMocks.createAgentCommand,
}));

import { Session } from "./session.js";
import { AgentManager } from "./agent/agent-manager.js";
import { AgentStorage } from "./agent/agent-storage.js";
import { createAgentMessageDelivery } from "./agent/agent-messages/index.js";
import { createTestAgentClients } from "./test-utils/fake-agent-client.js";
import { createTestLogger } from "../test-utils/test-logger.js";
import { TaskQueueService, TaskQueueStore } from "./agent/multitask-team/index.js";
import {
  createLocalManagerHost,
  prepareSharedQueueManagerPrompt,
  type LocalManagerPorts,
} from "../features/manager-suite/manager-host/index.js";
import { createManagerToolCatalog } from "../features/manager-suite/manager/index.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

type SendAgentMessageRequest = Extract<
  SessionInboundMessage,
  { type: "send_agent_message_request" }
>;
type CreateAgentRequest = Extract<SessionInboundMessage, { type: "create_agent_request" }>;

const tempDirs: string[] = [];

afterEach(async () => {
  promptMocks.sendPromptToAgent.mockClear();
  promptMocks.createAgentCommand.mockClear();
  for (const dir of tempDirs.splice(0)) {
    await removeTempDir(dir);
  }
});

function createSendRequestSession(
  options: {
    managerCoordinator?: boolean;
    running?: boolean;
    isRemote?: boolean;
    principalId?: string;
    allowsWorkspaceWrite?: boolean;
    allowsDaemonManage?: boolean;
    remoteGuard?: () => void;
    prepareTurn?: ReturnType<typeof vi.fn>;
  } = {},
) {
  const signal = new AbortController().signal;
  const replies: unknown[] = [];
  const remoteGuard = options.remoteGuard ?? vi.fn();
  const prepareTurn = options.prepareTurn ?? vi.fn(async () => ({ assertCurrent: vi.fn() }));
  const managerHost = {
    support: () => ({
      coordinatorSupported: true,
      backgroundSupported: true,
      remoteSupported: false,
      supportedProviders: ["codex"],
      reasons: [],
    }),
    request: vi.fn(),
    prepareTurn,
  };
  const context = {
    delivery: { requestSignal: signal },
    isCleanedUp: false,
    isRemote: options.isRemote ?? false,
    principalId: options.principalId ?? "owner",
    monthlySpendRefusal: async () => null,
    imageValidationSignal: () => signal,
    resolveAgentIdentifier: async () => ({ ok: true, agentId: "manager-1" }),
    noteBrowserRequester: vi.fn(),
    noteMessageSteering: vi.fn(async () => {}),
    ownerMessage: () => ({}),
    admitLockedHostPrompt: vi.fn(),
    assertRemoteMessageAllowed: async () => {},
    // Only this computer's own local owner may use saved routing modes; a paired device may not.
    isRoutingEntryOwner: () => !options.isRemote && (options.principalId ?? "owner") === "owner",
    assertAgentProviderAllowed: vi.fn(),
    remoteTurnRunOptions: () =>
      options.isRemote
        ? { assertCanRun: remoteGuard, restartPrincipalId: options.principalId ?? "device-1" }
        : {},
    remoteProviderInitializationAdmission: () => undefined,
    prepareAgentMessage: vi.fn(async () => {}),
    allowsAppAction: () => true,
    authorization: {
      allowsPermission: (permission: string) => {
        if (permission === "workspace.write") return options.allowsWorkspaceWrite ?? true;
        if (permission === "daemon.manage") return options.allowsDaemonManage ?? true;
        return true;
      },
      allowsInbound: () => true,
    },
    // The fixture sender is this computer's own owner, not a paired device.
    assertRemotePromptAllowed: async () => {},
    assertDeviceMaySpeakInto: async () => {},
    localOwnerRequest: Reflect.get(Session.prototype, "localOwnerRequest"),
    managerHost,
    managerHostContext() {
      return this;
    },
    resolveHarnessExperiment: async () => undefined,
    goalTurnAdmission: () => ({}),
    agentManager: {
      getAgent: () => ({
        provider: "codex",
        workspaceId: "ws-1",
        config: { managerCoordinator: options.managerCoordinator ?? false },
      }),
      isManagerCoordinator: () => options.managerCoordinator ?? false,
      hasInFlightRun: () => options.running ?? false,
      isRemoteModelProvider: () => false,
    },
    agentStorage: {
      get: async () => ({
        id: "manager-1",
        provider: "codex",
        config: { managerCoordinator: options.managerCoordinator ?? false },
      }),
    },
    messageReceipts: {
      send: vi.fn(
        async ({ send }: { send(beforeDispatch: () => Promise<void>): Promise<void> }) => {
          await send(async () => {});
        },
      ),
    },
    // Under the agent limit, so a person's message starts at once.
    agentMessages: { mustWaitForSlot: () => false },
    sessionLogger: { info: vi.fn(), trace: vi.fn(), warn: vi.fn(), error: vi.fn() },
    handleAgentRunError: vi.fn(),
    emit: (message: unknown) => replies.push(message),
  };

  return {
    context,
    replies,
    prepareTurn,
    remoteGuard,
    sendRequest: (overrides: Partial<SendAgentMessageRequest> = {}) =>
      (
        Session.prototype as unknown as {
          handleSendAgentMessageRequest(msg: SendAgentMessageRequest): Promise<void>;
        }
      ).handleSendAgentMessageRequest.call(context, {
        type: "send_agent_message_request",
        requestId: "req-1",
        agentId: "manager-1",
        text: "Coordinate this task",
        messageId: "msg-1",
        ...overrides,
      }),
    sendSpoken: (agentId = "manager-1", messageId = "spoken-1", taskMode?: "manager" | "agent") =>
      (
        Session.prototype as unknown as {
          handleSendAgentMessage(
            agentId: string,
            text: string,
            messageId?: string,
            images?: undefined,
            attachments?: undefined,
            runOptions?: { taskMode?: "manager" | "agent" },
          ): Promise<{ ok: boolean; error?: string }>;
        }
      ).handleSendAgentMessage.call(
        context,
        agentId,
        "Coordinate this task",
        messageId,
        undefined,
        undefined,
        taskMode ? { taskMode } : undefined,
      ),
    sendSharedQueue: (taskMode?: "manager" | "agent") =>
      (
        Session.prototype as unknown as {
          sendSharedQueueEntry(input: {
            entry: {
              id: string;
              sourceId: string;
              agentId: string;
              text: string;
              taskMode?: "manager" | "agent";
            };
            prompt: string;
            activeTurnBehavior: "interrupt" | "steer";
            signal: AbortSignal;
          }): Promise<void>;
        }
      ).sendSharedQueueEntry.call(context, {
        entry: {
          id: "q-1",
          sourceId: "src-1",
          agentId: "manager-1",
          text: "Queued manager task",
          ...(taskMode ? { taskMode } : {}),
        },
        prompt: "Queued manager task",
        activeTurnBehavior: "interrupt",
        signal,
      }),
  };
}

describe("Session Manager prompt admission", () => {
  test("handleSendAgentMessageRequest admits Manager prompts and composes assertCanRun", async () => {
    const turnGuard = vi.fn();
    const prepareTurn = vi.fn(async () => ({ assertCurrent: turnGuard }));
    const { sendRequest, remoteGuard, replies } = createSendRequestSession({
      isRemote: true,
      principalId: "device-1",
      prepareTurn,
    });

    await sendRequest({ taskMode: "manager", messageId: "msg-manager-1" });

    expect(prepareTurn).toHaveBeenCalledWith(
      "manager-1",
      "msg-manager-1",
      true,
      expect.objectContaining({ localOwner: false, principalId: "device-1" }),
    );
    const call = promptMocks.sendPromptToAgent.mock.calls[0]?.[0] as {
      messageId?: string;
      runOptions?: { assertCanRun?: () => void };
    };
    expect(call.messageId).toBe("msg-manager-1");
    // Admission validates once while preparing; the run guard must check again before the turn.
    turnGuard.mockClear();
    call.runOptions?.assertCanRun?.();
    expect(turnGuard).toHaveBeenCalledTimes(1);
    expect(remoteGuard).toHaveBeenCalledTimes(1);
    expect(replies.at(-1)).toMatchObject({
      type: "send_agent_message_response",
      payload: { accepted: true },
    });
  });

  test("a running Manager keeps its admitted turn and still accepts a steer", async () => {
    const prepareTurn = vi.fn(async () => ({ assertCurrent: vi.fn() }));
    const { sendRequest } = createSendRequestSession({
      managerCoordinator: true,
      running: true,
      prepareTurn,
    });

    await sendRequest({ activeTurnBehavior: "steer", messageId: "msg-steer" });

    // The running turn was admitted when it started; a steer must not start a second admission.
    expect(prepareTurn).not.toHaveBeenCalled();
    expect(promptMocks.sendPromptToAgent).toHaveBeenCalledTimes(1);
  });

  test("handleSendAgentMessageRequest keeps coordinator role for untyped prompts and admits mode exit", async () => {
    const prepareTurn = vi.fn(async () => ({ assertCurrent: vi.fn() }));
    const { sendRequest } = createSendRequestSession({
      managerCoordinator: true,
      prepareTurn,
    });

    await sendRequest({ messageId: "msg-untyped" });
    expect(prepareTurn).toHaveBeenLastCalledWith(
      "manager-1",
      "msg-untyped",
      true,
      expect.objectContaining({ localOwner: true }),
    );

    await sendRequest({ messageId: "msg-exit", taskMode: "agent" });
    expect(prepareTurn).toHaveBeenLastCalledWith(
      "manager-1",
      "msg-exit",
      false,
      expect.objectContaining({ localOwner: true }),
    );
  });

  test("createSessionAgent wires prepareInitialTurn and taskMode when creating a Manager agent", async () => {
    const prepareTurn = vi.fn(async () => ({ assertCurrent: vi.fn() }));
    const managerHost = {
      support: () => ({
        coordinatorSupported: true,
        backgroundSupported: true,
        remoteSupported: false,
        supportedProviders: ["codex"],
        reasons: [],
      }),
      request: vi.fn(),
      prepareTurn,
    };
    const context = {
      delivery: { requestSignal: new AbortController().signal },
      isCleanedUp: false,
      isRemote: false,
      principalId: "owner",
      isRoutingEntryOwner: () => true,
      paseoHome: "/tmp/paseo-home",
      worktreesRoot: "/tmp/worktrees",
      monthlySpendRefusal: async () => null,
      imageValidationSignal: () => new AbortController().signal,
      noteBrowserRequester: vi.fn(),
      noteMessageSteering: vi.fn(async () => {}),
      ownerMessage: () => ({}),
      admitLockedHostPrompt: vi.fn(),
      assertRemoteProviderAllowed: vi.fn(),
      createSessionAgentAuthority: () => ({ assertCanRun: vi.fn() }),
      resolveSessionCreateAgentIntent: async ({ request }: { request: CreateAgentRequest }) => ({
        config: request.config,
        intent: { workspaceId: "ws-1", labels: {} },
        background: false,
        createdDirectoryWorkspace: false,
      }),
      validatePublicAgentWorkspaceIntent: vi.fn(),
      workspaceBackgroundIntent: async () => ({}),
      createAgentLifecycleDispatch: {
        createWorktreeForRequest: async () => null,
        registerAutoArchiveIfRequested: vi.fn(),
        cleanupCreatedWorktreeAfterFailedAgentCreate: vi.fn(),
      },
      botsCreation: {
        assertChat: () => {},
        prepare: async () => ({ agentId: undefined, admit: async () => {} }),
      },
      filesystem: { isDirectory: async () => true },
      agentManager: {
        getAgent: () => null,
        isManagerCoordinator: () => false,
      },
      agentStorage: { get: async () => null },
      providerSnapshotManager: {},
      daemonConfigStore: { get: () => ({}) },
      allowsAppAction: () => true,
      authorization: { allowsPermission: () => true, allowsInbound: () => true },
      assertRemotePromptAllowed: async () => {},
      assertDeviceMaySpeakInto: async () => {},
      localOwnerRequest: Reflect.get(Session.prototype, "localOwnerRequest"),
      managerHost,
      managerHostContext() {
        return this;
      },
      agentUpdates: { forwardLiveAgent: async () => {} },
      buildAgentPayload: async (agent: unknown) => agent,
      sessionLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    };

    await (
      Session.prototype as unknown as {
        createSessionAgent(msg: CreateAgentRequest): Promise<unknown>;
      }
    ).createSessionAgent.call(context, {
      type: "create_agent_request",
      requestId: "create-req-1",
      config: { provider: "codex", cwd: "/tmp/project" },
      workspaceId: "ws-1",
      initialPrompt: "Plan project work",
      taskMode: "manager",
    });

    const commandInput = promptMocks.createAgentCommand.mock.calls[0]?.[1] as {
      taskMode?: string;
      clientMessageId?: string;
      prepareInitialTurn?: (agent: { id: string }, messageId: string) => Promise<unknown>;
    };
    expect(commandInput.taskMode).toBe("manager");
    expect(commandInput.clientMessageId).toEqual(expect.any(String));
    expect(typeof commandInput.prepareInitialTurn).toBe("function");

    await commandInput.prepareInitialTurn!(
      { id: "created-manager" },
      commandInput.clientMessageId!,
    );
    expect(prepareTurn).toHaveBeenCalledWith(
      "created-manager",
      commandInput.clientMessageId,
      true,
      expect.objectContaining({ localOwner: true }),
    );
  });

  test("sendSharedQueueEntry and handleSendAgentMessage admit Manager prompts", async () => {
    const turnGuard = vi.fn();
    const prepareTurn = vi.fn(async () => ({ assertCurrent: turnGuard }));
    const { sendSharedQueue, sendSpoken } = createSendRequestSession({
      managerCoordinator: true,
      prepareTurn,
    });

    await sendSharedQueue("manager");
    expect(prepareTurn).toHaveBeenLastCalledWith(
      "manager-1",
      "shared:src-1:q-1",
      true,
      expect.objectContaining({ localOwner: true }),
    );
    const sharedCall = promptMocks.sendPromptToAgent.mock.calls[0]?.[0] as {
      runOptions?: { assertCanRun?: () => void };
    };
    turnGuard.mockClear();
    sharedCall.runOptions?.assertCanRun?.();
    expect(turnGuard).toHaveBeenCalledTimes(1);

    await sendSpoken("manager-1", "spoken-1");
    expect(prepareTurn).toHaveBeenLastCalledWith(
      "manager-1",
      "spoken-1",
      true,
      expect.objectContaining({ localOwner: true }),
    );
  });

  test("shared-queue Manager entries need publisher provenance and admit by its authority", async () => {
    const prepareTurn = vi.fn(async () => ({ assertCurrent: vi.fn() }));
    const managerHost = {
      support: () => ({
        coordinatorSupported: true,
        backgroundSupported: true,
        remoteSupported: false,
        supportedProviders: ["codex"],
        reasons: [],
      }),
      request: vi.fn(),
      prepareTurn,
    };
    const agentManager = {
      getAgent: () => ({ config: { managerCoordinator: true } }),
      isManagerCoordinator: () => true,
    };
    const agentStorage = { get: async () => null };
    const base = {
      agentId: "manager-1",
      messageId: "shared:s-1:q-1",
      taskMode: "manager" as const,
      managerHost,
      agentManager,
      agentStorage,
    };

    // Missing publisher provenance is refused, so the entry stays queued.
    expect(await prepareSharedQueueManagerPrompt({ ...base, notificationSource: undefined })).toBe(
      false,
    );

    // A local Owner publisher admits the Manager turn.
    const owner = await prepareSharedQueueManagerPrompt({
      ...base,
      notificationSource: { principalId: "owner" },
    });
    expect(owner).toMatchObject({ assertCurrent: expect.any(Function) });
    expect(prepareTurn).toHaveBeenCalledWith(
      "manager-1",
      "shared:s-1:q-1",
      true,
      expect.objectContaining({ localOwner: true }),
    );

    // A paired device is admitted without Owner authority and keeps its restart principal.
    const device = await prepareSharedQueueManagerPrompt({
      ...base,
      notificationSource: { principalId: "device-1" },
    });
    expect(device).toMatchObject({
      assertCurrent: expect.any(Function),
      restartPrincipalId: "device-1",
    });
    expect(prepareTurn).toHaveBeenLastCalledWith(
      "manager-1",
      "shared:s-1:q-1",
      true,
      expect.objectContaining({ localOwner: false, principalId: "device-1" }),
    );
  });

  test("end-to-end Manager request admits host anchor turn so Manager tools succeed", async () => {
    const dir = await createTempDir("amble-manager-e2e-", { cleanup: "manual" });
    tempDirs.push(dir);
    const logger = createTestLogger();
    const storage = new AgentStorage(join(dir, "agents"), logger);
    let managerHost!: ReturnType<typeof createLocalManagerHost>;
    let toolResultDuringTurn: unknown;
    let toolErrorDuringTurn: unknown;

    const clients = createTestAgentClients({
      capabilities: {
        supportsStreaming: true,
        supportsSessionPersistence: true,
        supportsDynamicModes: true,
        supportsMcpServers: true,
        supportsNativePaseoTools: true,
        supportsToolInvocations: true,
        supportsManagerCoordinator: true,
      },
      beforeTurnComplete: async () => {
        const anchor = agents.listAgents().find((a) => a.config.managerCoordinator);
        if (!anchor) {
          toolErrorDuringTurn = new Error(
            `No Manager anchor among ${agents
              .listAgents()
              .map((a) => `${a.id}:${String(a.config.managerCoordinator)}`)
              .join(",")}`,
          );
          return;
        }
        try {
          toolResultDuringTurn = await createManagerToolCatalog(
            managerHost.tools,
            anchor.id,
          ).executeTool("manager_discover_context", { requestId: "tool-req-1" });
        } catch (error) {
          toolErrorDuringTurn = error;
        }
      },
    });
    const agents = new AgentManager({
      clients,
      registry: storage,
      logger,
      mcpBaseUrl: "http://127.0.0.1:1/mcp",
    });
    const workspace = {
      workspaceId: "ws-host",
      projectId: "proj-host",
      cwd: dir,
      archivedAt: null,
    };
    const queue = new TaskQueueService(new TaskQueueStore(join(dir, "queue.sqlite")), {
      authorize: async () => ({ key: "k", assertCanRun: () => {} }),
      prepare: async () => {
        throw new Error("unused");
      },
      subscribe: () => () => {},
      warn: () => {},
    });
    const actualCreateAgentCommand = (
      await vi.importActual<typeof import("./agent/create-agent/create.js")>(
        "./agent/create-agent/create.js",
      )
    ).createAgentCommand;
    const actualSendPromptToAgent = (
      await vi.importActual<typeof import("./agent/agent-prompt.js")>("./agent/agent-prompt.js")
    ).sendPromptToAgent;

    const agentMessages = createAgentMessageDelivery({
      dispatch: async () => "turn_started",
      onError: () => {},
    });
    const providerSnapshotManager = {
      resolveCreateConfig: async (request: {
        requestedMode?: string;
        featureValues?: Record<string, unknown>;
      }) => ({
        modeId: request.requestedMode,
        featureValues: request.featureValues,
      }),
    };
    managerHost = createLocalManagerHost({
      hostId: "host-1",
      hostName: () => "Host",
      metadataPath: join(dir, "manager.sqlite"),
      authority: {
        principal: () => ({ permissions: ["daemon.manage", "workspace.read", "workspace.write"] }),
      },
      agents,
      storage,
      queue,
      stage: async (input) => {
        const created = await actualCreateAgentCommand(
          { agentManager: agents, agentStorage: storage, logger, providerSnapshotManager },
          input,
        );
        return { id: created.snapshot.id, workspaceId: created.snapshot.workspaceId };
      },
      projects: {
        get: async () => ({ projectId: "proj-host", displayName: "App", archivedAt: null }),
        subscribeToMutations: () => () => {},
      },
      workspaces: {
        get: async () => workspace,
        listAll: async () => [workspace],
        subscribeToMutations: () => () => {},
      },
      createChat: async () => workspace,
      resources: async () => ({
        resources: [{ provider: "codex", model: "gpt-5.4", modeId: "default" }],
        limits: { maxConcurrentWorkers: null, runningSeconds: null, reportedCostUsd: null },
        incomplete: false,
      }),
      authorizeResource: async () => {},
      support: () => ({
        coordinatorSupported: true,
        backgroundSupported: true,
        remoteSupported: false,
        supportedProviders: ["codex"],
        reasons: [],
      }),
      connectors: {} as LocalManagerPorts["connectors"],
      connectionGeneration: () => undefined,
      checkOutcome: async () => {
        throw new Error("unused");
      },
      assertOutcome: () => {},
    });

    const resolved = await managerHost.control.request(
      { action: "resolve", scope: { kind: "host" } },
      "resolve-1",
      { localOwner: true, assertCurrent: () => {} },
    );
    if (!resolved.ok)
      throw new Error(`Manager resolve failed: ${resolved.code} ${resolved.message}`);
    expect(resolved.ok).toBe(true);

    // Without Session calling prepareManagerPrompt, Manager tools fail with MANAGER_ACCESS_DENIED.
    // With Session calling prepareManagerPrompt, the turn is admitted and tools succeed.
    const signal = new AbortController().signal;
    const replies: unknown[] = [];
    const sessionContext = {
      delivery: { requestSignal: signal },
      isCleanedUp: false,
      isRemote: false,
      principalId: "owner",
      monthlySpendRefusal: async () => null,
      imageValidationSignal: () => signal,
      resolveAgentIdentifier: async () => ({
        ok: true,
        agentId: resolved.snapshot.manager.agentId,
      }),
      noteBrowserRequester: vi.fn(),
      noteMessageSteering: vi.fn(async () => {}),
      ownerMessage: () => ({}),
      admitLockedHostPrompt: vi.fn(),
      assertRemoteMessageAllowed: async () => {},
      // The fixture sender is this computer's owner, so saved routing modes are not blocked.
      isRoutingEntryOwner: () => true,
      remoteTurnRunOptions: () => ({}),
      remoteProviderInitializationAdmission: () => undefined,
      prepareAgentMessage: vi.fn(async () => {}),
      allowsAppAction: () => true,
      authorization: { allowsPermission: () => true, allowsInbound: () => true },
      assertRemotePromptAllowed: async () => {},
      assertDeviceMaySpeakInto: async () => {},
      localOwnerRequest: Reflect.get(Session.prototype, "localOwnerRequest"),
      managerHost: managerHost.control,
      managerHostContext() {
        return this;
      },
      resolveHarnessExperiment: async () => undefined,
      goalTurnAdmission: () => ({}),
      agentManager: agents,
      agentStorage: storage,
      agentMessages,
      messageReceipts: {
        send: async ({ send }: { send(beforeDispatch: () => Promise<void>): Promise<void> }) => {
          await send(async () => {});
        },
      },
      sessionLogger: logger,
      handleAgentRunError: vi.fn(),
      emit: (message: unknown) => replies.push(message),
    };

    // Temporarily swap mocked sendPromptToAgent for the real sendPromptToAgent in this test
    promptMocks.sendPromptToAgent.mockImplementationOnce((params) =>
      actualSendPromptToAgent(params as Parameters<typeof actualSendPromptToAgent>[0]),
    );

    await (
      Session.prototype as unknown as {
        handleSendAgentMessageRequest(msg: SendAgentMessageRequest): Promise<void>;
      }
    ).handleSendAgentMessageRequest.call(sessionContext, {
      type: "send_agent_message_request",
      requestId: "req-e2e-1",
      agentId: resolved.snapshot.manager.agentId,
      text: "Check project status",
      messageId: "msg-e2e-1",
      taskMode: "manager",
    });

    // The provider turn runs after the request is acknowledged; wait for its tool call.
    await vi.waitFor(
      () => {
        if (toolResultDuringTurn === undefined && toolErrorDuringTurn === undefined) {
          throw new Error(`Manager turn has not called a tool yet: ${JSON.stringify(replies)}`);
        }
      },
      { timeout: 20_000, interval: 50 },
    );
    expect(toolErrorDuringTurn).toBeUndefined();
    expect(toolResultDuringTurn).toMatchObject({
      structuredContent: {
        manager: { id: resolved.snapshot.manager.id },
      },
    });

    await managerHost.dispose();
    queue.dispose();
    agents.prepareForShutdown();
    await Promise.all(agents.listAgents().map((agent) => agents.closeAgent(agent.id)));
    await agents.flushForShutdown();
    await storage.flush();
  });
});
