/**
 * The host step between a Bot chat started in the app and its first prompt, through a real session
 * and agent manager: the create request's `song` field connects the new conversation to the Owner's
 * Bot connections, or no prompt is sent.
 */
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { SongCreationIntent } from "@getpaseo/protocol/song-creation";
import { Session, type SessionOptions } from "../../../../server/session.js";
import { OWNER_PERMISSIONS } from "../../../../server/authorization/index.js";
import { AgentManager } from "../../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../../server/agent/agent-storage.js";
import type {
  AgentClient,
  AgentSession,
  AgentSessionConfig,
  AgentStreamEvent,
} from "../../../../server/agent/agent-sdk-types.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
} from "../../../../server/workspace-registry.js";
import { createNoopWorkspaceGitService } from "../../../../server/test-utils/workspace-git-service-stub.js";
import {
  asCheckoutDiffManager,
  asDaemonConfigStore,
  asDownloadTokenStore,
  asPushNotifications,
  asScheduleService,
  asSessionLogger,
  createAgentMessageDeliveryStub,
  createMessageReceiptsStub,
  createProviderSnapshotManagerStub,
  createTestCreationService,
} from "../../../../server/test-utils/session-stubs.js";
import { createWorkspaceRuntimeStore } from "../../../../server/workspace-runtime-store/index.js";
import type { BotsSessionServices } from "../session/index.js";
import { createBotsThreadStampReader } from "../knowledge-host/index.js";
import { createBotsCreationStep } from "./index.js";

const CAPABILITIES = {
  supportsStreaming: false,
  supportsSessionPersistence: true,
  supportsDynamicModes: false,
  supportsMcpServers: false,
  supportsReasoningStream: false,
  supportsToolInvocations: false,
} as const;
const AGENT = "00000000-0000-4000-8000-000000000b07";

const intent: SongCreationIntent = {
  draftId: "draft-one",
  dotId: "dot-one",
  spaceIds: ["space-one"],
  defaultSpaceId: "space-one",
  pageMode: "read",
  managedConnections: true,
  policy: { research: false, memory: false, learning: false, skillDelivery: false },
};

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

async function fixture(
  options: {
    creation?: boolean;
    failAt?: "reserve" | "admit";
    readStamp?: boolean;
  } = {},
) {
  const root = mkdtempSync(path.join(tmpdir(), "amble-bot-creation-"));
  roots.push(root);
  const project = path.join(root, "project");
  mkdirSync(project, { recursive: true });
  const events: string[] = [];
  const provider: AgentClient = {
    provider: "codex",
    capabilities: CAPABILITIES,
    async createSession(config: AgentSessionConfig): Promise<AgentSession> {
      events.push("provider-session");
      return {
        provider: "codex",
        id: "bot-session",
        capabilities: CAPABILITIES,
        run: async () => ({ sessionId: "bot-session", finalText: "", timeline: [] }),
        startTurn: async () => {
          events.push("first-prompt");
          return { turnId: "turn-1" };
        },
        subscribe: () => () => {},
        async *streamHistory(): AsyncGenerator<AgentStreamEvent> {},
        getRuntimeInfo: async () => ({
          provider: "codex",
          sessionId: "bot-session",
          model: config.model ?? null,
          modeId: config.modeId ?? null,
        }),
        getAvailableModes: async () => [],
        getCurrentMode: async () => null,
        setMode: async () => {},
        getPendingPermissions: () => [],
        respondToPermission: async () => {},
        describePersistence: () => ({ provider: "codex", sessionId: "bot-session" }),
        interrupt: async () => {},
        close: async () => {},
      };
    },
    resumeSession: async () => {
      throw new Error("unused");
    },
    fetchCatalog: async () => ({
      models: [{ provider: "codex", id: "gpt-test", label: "GPT Test", isDefault: true }],
      modes: [],
    }),
    isAvailable: async () => true,
  };
  const logger = {
    child: () => logger,
    trace: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
  const agentStorage = new AgentStorage(path.join(root, "agents"), asSessionLogger(logger));
  const agentManager = new AgentManager({
    clients: { codex: provider },
    registry: agentStorage,
    logger: asSessionLogger(logger),
    idFactory: () => AGENT,
  });
  const projectRegistry = new FileBackedProjectRegistry(
    path.join(root, "projects.json"),
    asSessionLogger(logger),
  );
  const workspaceRegistry = new FileBackedWorkspaceRegistry(
    path.join(root, "workspaces.json"),
    asSessionLogger(logger),
  );
  const now = "2026-11-29T00:00:00.000Z";
  await projectRegistry.upsert(
    createPersistedProjectRecord({
      projectId: "project-one",
      rootPath: project,
      kind: "non_git",
      displayName: "project",
      createdAt: now,
      updatedAt: now,
    }),
  );
  await workspaceRegistry.upsert(
    createPersistedWorkspaceRecord({
      workspaceId: "workspace-one",
      projectId: "project-one",
      cwd: project,
      kind: "directory",
      displayName: "project",
      createdAt: now,
      updatedAt: now,
    }),
  );
  const reserve = vi.fn(
    async (..._args: Parameters<NonNullable<BotsSessionServices["creation"]>["reserve"]>) => {
      events.push("reserve");
      if (options.failAt === "reserve") throw new Error("SONG_CONNECTIONS_DENIED");
    },
  );
  const readThreadStamp = createBotsThreadStampReader({
    agents: agentManager,
    saved: {
      getCommittedSnapshot: async () => {
        throw new Error("no saved history in this test");
      },
    },
  });
  const stamps: { epoch: string; sequence: number }[] = [];
  const admit = vi.fn(
    async (...args: Parameters<NonNullable<BotsSessionServices["creation"]>["admit"]>) => {
      events.push("admit");
      if (options.readStamp) stamps.push(await readThreadStamp(args[1].agentId));
      if (options.failAt === "admit") throw new Error("SONG_CREATION_DENIED");
    },
  );
  const emitted: SessionOutboundMessage[] = [];
  const session = new Session({
    workspaceRuntimeStore: createWorkspaceRuntimeStore(),
    messageReceipts: createMessageReceiptsStub(),
    agentMessages: createAgentMessageDeliveryStub(),
    creationService: createTestCreationService(),
    clientId: "test-client",
    serverId: "test-server",
    permissions: OWNER_PERMISSIONS,
    appVersion: null,
    onMessage: (message: SessionOutboundMessage) => emitted.push(message),
    logger: asSessionLogger(logger),
    downloadTokenStore: asDownloadTokenStore(),
    pushNotifications: asPushNotifications(),
    paseoHome: path.join(root, "home"),
    agentManager,
    agentStorage,
    projectRegistry,
    workspaceRegistry,
    scheduleService: asScheduleService(),
    checkoutDiffManager: asCheckoutDiffManager({
      subscribe: async () => ({
        initial: { cwd: project, files: [], error: null },
        unsubscribe: () => {},
      }),
      scheduleRefreshForCwd: () => {},
      onWorkspaceStateMayHaveChanged: () => {},
      invalidateForge: () => {},
      getMetrics: () => ({
        checkoutDiffTargetCount: 0,
        checkoutDiffSubscriptionCount: 0,
        checkoutDiffWatcherCount: 0,
        checkoutDiffFallbackRefreshTargetCount: 0,
      }),
      dispose: () => {},
    }),
    workspaceGitService: createNoopWorkspaceGitService(),
    daemonConfigStore: asDaemonConfigStore({
      get: () => ({ mcp: { injectIntoAgents: false }, providers: {} }),
      onChange: () => () => {},
    }),
    mcpBaseUrl: null,
    stt: null,
    tts: null,
    providerSnapshotManager: createProviderSnapshotManagerStub().manager,
    terminalManager: null,
    songPages: { service: {} as never, authorizeAgent: async () => true },
    songCapabilities: (options.creation === false
      ? {}
      : { creation: { reserve, admit } }) as BotsSessionServices,
  } as unknown as SessionOptions);
  const create = (extra: Record<string, unknown> = {}) =>
    session.handleMessage({
      type: "create_agent_request",
      requestId: "create-bot-chat",
      workspaceId: "workspace-one",
      config: { provider: "codex", cwd: project },
      initialPrompt: "Check my calendar",
      attachments: [],
      labels: {},
      ...extra,
    } as never);
  const status = () => {
    const message = emitted.find((entry) => entry.type === "status");
    return message?.type === "status" ? message.payload : undefined;
  };
  return { events, reserve, admit, create, status, agentManager, agentStorage, stamps };
}

describe("a Bot chat started in the app", () => {
  test("is reserved before it exists and connected before its first prompt", async () => {
    const f = await fixture();
    await f.create({ song: intent });
    await vi.waitFor(() => expect(f.events).toContain("first-prompt"));
    expect(f.status()).toMatchObject({ status: "agent_created" });
    expect(f.events).toEqual(["reserve", "provider-session", "admit", "first-prompt"]);
    const created = f.agentManager.listAgents()[0]!.id;
    const target = { agentId: created, workspaceId: "workspace-one", dotId: "dot-one" };
    expect(f.reserve.mock.calls[0]?.[1]).toEqual(target);
    expect(f.admit.mock.calls[0]?.slice(1, 3)).toEqual([target, intent]);
    expect(f.admit.mock.calls[0]?.[0]).toMatchObject({ ownerId: "owner", actor: "owner" });
    const access = f.reserve.mock.calls[0]![0];
    await expect(access.authorizePreparedWorkspace(target)).resolves.toBe(true);
    await expect(access.authorizePreparedWorkspace({ ...target, dotId: "another" })).resolves.toBe(
      false,
    );
  });

  test("reads a fresh history when connected on a host that does not save timelines", async () => {
    const f = await fixture({ readStamp: true });
    await f.create({ song: intent });
    await vi.waitFor(() => expect(f.events).toContain("first-prompt"));
    expect(f.status()).toMatchObject({ status: "agent_created" });
    expect(f.stamps).toEqual([{ epoch: expect.any(String), sequence: 0 }]);
  });

  test("without Bot connections is admitted but never reserved for them", async () => {
    const f = await fixture();
    await f.create({ song: { ...intent, managedConnections: false } });
    await vi.waitFor(() => expect(f.events).toContain("first-prompt"));
    expect(f.reserve).not.toHaveBeenCalled();
    expect(f.events).toEqual(["provider-session", "admit", "first-prompt"]);
  });

  test("sends no prompt and leaves no usable chat when the host cannot connect it", async () => {
    const f = await fixture({ failAt: "admit" });
    await f.create({ song: intent });
    expect(f.status()).toMatchObject({ status: "agent_create_failed" });
    expect(f.events).not.toContain("first-prompt");
    expect(f.agentManager.listAgents()).toEqual([]);
    const stored = await f.agentStorage.listAll();
    expect(stored.map((record) => !!record.archivedAt)).toEqual([true]);
  });

  test("starts no agent when it cannot be reserved", async () => {
    const f = await fixture({ failAt: "reserve" });
    await f.create({ song: intent });
    expect(f.status()).toMatchObject({ status: "agent_create_failed" });
    expect(f.events).toEqual(["reserve"]);
    expect(f.agentManager.listAgents()).toEqual([]);
  });

  test.each([
    ["a host that cannot connect Bot chats", { creation: false }, {}],
    ["a request made by an agent", {}, { callerAgentId: "caller" }],
    ["another computer's worker", {}, { crossHostOrchestration: true }],
    ["a Manager task", {}, { taskMode: "manager" }],
    ["a request naming its own agent id", {}, { agentId: "00000000-0000-4000-8000-0000000000c1" }],
    [
      "a request that cuts a worktree",
      {},
      { worktree: { mode: "branch-off", newBranch: "bot-branch" } },
    ],
  ])("is refused, never made an ordinary chat, for %s", async (_name, options, extra) => {
    const f = await fixture(options);
    await f.create({ song: intent, ...extra });
    expect(f.status()).toMatchObject({ status: "agent_create_failed" });
    expect(f.events).toEqual([]);
    expect(f.agentManager.listAgents()).toEqual([]);
  });

  test("leaves an ordinary chat alone", async () => {
    const f = await fixture();
    await f.create();
    await vi.waitFor(() => expect(f.events).toContain("first-prompt"));
    expect(f.reserve).not.toHaveBeenCalled();
    expect(f.admit).not.toHaveBeenCalled();
  });
});

describe("a Bot chat that cannot be connected or archived", () => {
  test("keeps the connecting error and records the chat that stayed", async () => {
    const error = vi.fn();
    const stuck = new Error("disk full");
    const plan = createBotsCreationStep({
      services: () => ({
        reserve: async () => {},
        admit: async () => {
          throw new Error("SONG_CREATION_CONNECT_FAILED");
        },
      }),
      allowed: () => true,
      access: () => ({}) as never,
      callerId: () => "local-owner",
      signal: () => new AbortController().signal,
      workspaceReady: async () => true,
      discard: async () => {
        throw stuck;
      },
      logger: { error },
    }).plan({ song: intent }, undefined, "workspace-one")!;
    await expect(plan.admit(plan.agentId)).rejects.toThrow("SONG_CREATION_CONNECT_FAILED");
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0]?.[0]).toEqual({
      err: stuck,
      agentId: plan.agentId,
      code: "SONG_CREATION_ARCHIVE_FAILED",
    });
  });
});

describe("a new workspace whose first chat is a Bot chat", () => {
  const step = (allowed = true) =>
    createBotsCreationStep({
      services: () => ({ reserve: async () => {}, admit: async () => {} }),
      allowed: () => allowed,
      access: () => {
        throw new Error("unused");
      },
      callerId: () => "local-owner",
      signal: () => new AbortController().signal,
      workspaceReady: async () => true,
      discard: async () => {},
      logger: { error: () => {} },
    });
  const chat = { kind: "chat" };

  test("is allowed from the Owner's own new chat", () => {
    expect(() => step().assertWorkspace({ agent: { song: intent }, source: chat })).not.toThrow();
  });

  test.each([
    ["a host that cannot connect Bot chats", false, { agent: { song: intent }, source: chat }],
    ["a worktree", true, { agent: { song: intent }, source: { kind: "worktree" } }],
    ["an agent's request", true, { agent: { song: intent }, callerAgentId: "a", source: chat }],
    ["a chosen agent id", true, { agent: { song: intent, agentId: "x" }, source: chat }],
    [
      "another computer",
      true,
      { agent: { song: intent, crossHostOrchestration: true }, source: chat },
    ],
  ])("is refused before the workspace is made for %s", (_name, allowed, request) => {
    expect(() => step(allowed).assertWorkspace(request)).toThrow("SONG_CREATION_DENIED");
  });

  test("leaves an ordinary workspace alone", () => {
    expect(() =>
      step(false).assertWorkspace({ agent: {}, source: { kind: "worktree" } }),
    ).not.toThrow();
  });
});
