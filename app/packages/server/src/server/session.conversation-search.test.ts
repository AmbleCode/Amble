import pino from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";
import { Session, type SessionOptions } from "./session.js";
import { buildStoredAgentPayload } from "./agent/agent-projections.js";
import type { StoredAgentRecord } from "./agent/agent-storage.js";
import type { AgentHistoryCache } from "../features/agent-tools/agent-history-cache/index.js";
import type { SessionOutboundMessage } from "./messages.js";
import { OWNER_PERMISSIONS } from "./authorization/index.js";
import {
  createPersistedProjectRecord,
  createPersistedWorkspaceRecord,
} from "./workspace-registry.js";
import { createWorkspaceRuntimeStore } from "./workspace-runtime-store/index.js";
import { createStub } from "./test-utils/class-mocks.js";
import {
  asAgentManager,
  asAgentStorage,
  asCheckoutDiffManager,
  asDaemonConfigStore,
  asDownloadTokenStore,
  asPushNotifications,
  asScheduleService,
  createMessageReceiptsStub,
  createAgentMessageDeliveryStub,
  createProviderSnapshotManagerStub,
  createTestCreationService,
  asSessionInternals,
} from "./test-utils/session-stubs.js";
import { createNoopWorkspaceGitService } from "./test-utils/workspace-git-service-stub.js";

const sessions: Session[] = [];
afterEach(async () => {
  await Promise.all(sessions.splice(0).map((s) => s.cleanup()));
});

function fixture(options: Partial<SessionOptions> = {}) {
  const project = createPersistedProjectRecord({
    projectId: "project-a",
    rootPath: process.cwd(),
    kind: "non_git",
    displayName: "Approved",
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
  });
  const workspace = createPersistedWorkspaceRecord({
    workspaceId: "workspace-a",
    projectId: project.projectId,
    cwd: process.cwd(),
    kind: "directory",
    displayName: "Main",
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  });
  const record: StoredAgentRecord = {
    id: "conversation-a",
    provider: "codex",
    cwd: process.cwd(),
    workspaceId: workspace.workspaceId,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    title: "Unrelated title",
    lastStatus: "idle",
    labels: {},
    config: null,
    persistence: { provider: "codex", sessionId: "thread-a" },
  };
  const read = vi.fn(async () => ({
    cachedAt: "2026-10-16T00:00:00Z",
    snapshot: {
      epoch: "one",
      direction: "tail" as const,
      reset: false,
      staleCursor: false,
      gap: false,
      window: { minSeq: 0, maxSeq: 0, nextSeq: 1 },
      hasOlder: true,
      hasNewer: false,
      startSeq: 0,
      endSeq: 0,
      rows: [
        {
          seq: 0,
          timestamp: "2026-10-16T00:00:00Z",
          item: { type: "user_message" as const, text: "The visible needle is saved here." },
          seqStart: 0,
          seqEnd: 0,
          sourceSeqRanges: [{ startSeq: 0, endSeq: 0 }],
          collapsed: [],
        },
      ],
    },
  }));
  const cache: AgentHistoryCache = {
    read,
    capture: () => () => true,
    put: async () => {},
    delete: async () => {},
    prune: async () => {},
    flush: async () => {},
    dispose: async () => {},
  };
  const messages: SessionOutboundMessage[] = [];
  const getRecord = vi.fn(async () => record);
  const session = new Session({
    clientId: "history-client",
    permissions: OWNER_PERMISSIONS,
    onMessage: (msg) => messages.push(msg),
    onMessageToSource: (_source, msg) => messages.push(msg),
    logger: pino({ level: "silent" }),
    paseoHome: "isolated-history-test",
    agentHistoryCache: cache,
    messageReceipts: createMessageReceiptsStub(),
    creationService: createTestCreationService(),
    downloadTokenStore: asDownloadTokenStore(),
    pushNotifications: asPushNotifications(),
    agentManager: asAgentManager({
      subscribe: () => () => {},
      listAgents: () => [],
      listProviderSubagentActivity: () => [],
      getAgent: () => null,
      getRegisteredProviderIds: () => ["codex"],
    }),
    agentStorage: asAgentStorage({ get: getRecord, list: async () => [record] }),
    projectRegistry: createStub<SessionOptions["projectRegistry"]>({
      get: async () => project,
      list: async () => [project],
      subscribeToMutations: () => () => {},
    }),
    workspaceRegistry: createStub<SessionOptions["workspaceRegistry"]>({
      get: async () => workspace,
      list: async () => [workspace],
      subscribeToMutations: () => () => {},
    }),
    workspaceRuntimeStore: createWorkspaceRuntimeStore(),
    scheduleService: asScheduleService(),
    checkoutDiffManager: asCheckoutDiffManager({ scheduleRefreshForCwd: vi.fn() }),
    workspaceGitService: createNoopWorkspaceGitService(),
    github: createStub<SessionOptions["github"]>({}),
    daemonConfigStore: asDaemonConfigStore({
      get: () => ({ providers: {} }),
      onChange: () => () => {},
    }),
    agentMessages: createAgentMessageDeliveryStub(),
    providerSnapshotManager: createProviderSnapshotManagerStub().manager,
    stt: null,
    tts: null,
    terminalManager: null,
    ...options,
  });
  sessions.push(session);
  // Supply the already-authorized directory/placement snapshot, while keeping
  // the actual per-agent record/project admission, cache and wire path intact.
  const internals = asSessionInternals<{
    listAgentPayloads(): Promise<unknown[]>;
    buildProjectPlacementForWorkspaceId(id: string): Promise<unknown>;
    authorizeHistoryAgent(id: string, admitted?: (projectId: string) => void): Promise<boolean>;
  }>(session);
  internals.listAgentPayloads = async () => [
    buildStoredAgentPayload(record, ["codex"], (_provider, own) => own ?? {}),
  ];
  internals.buildProjectPlacementForWorkspaceId = async () => ({
    projectId: project.projectId,
    projectName: "Approved",
    projectRootPath: process.cwd(),
    workspaceId: workspace.workspaceId,
    workspaceName: "Main",
    cwd: process.cwd(),
    checkout: { currentBranch: "main" },
  });
  return { session, messages, read, getRecord, record, internals };
}

describe("fork-next History Session integration", () => {
  test("matches names only and reads no saved messages", async () => {
    const f = fixture();
    for (const [requestId, search] of [
      ["said", "needle"],
      ["named", "unrelated"],
    ]) {
      await f.session.handleMessage({ type: "fetch_agent_history_request", requestId, search });
    }
    expect(f.read).not.toHaveBeenCalled();
    const replies = f.messages.filter((msg) => msg.type === "fetch_agent_history_response");
    expect(replies).toMatchObject([
      { payload: { requestId: "said", entries: [] } },
      { payload: { requestId: "named", entries: [{ agent: { id: f.record.id } }] } },
    ]);
    expect(replies[1]).not.toHaveProperty("payload.contentSearch");
    expect(replies[1]).not.toHaveProperty("payload.entries.0.contentMatch");
  });
  test("does not read a transcript before workspace admission", async () => {
    const f = fixture({ permissions: ["daemon.read"] });
    await f.session.handleMessage({
      type: "fetch_agent_history_request",
      requestId: "denied",
      search: "needle",
    });
    expect(f.read).not.toHaveBeenCalled();
    expect(f.getRecord).not.toHaveBeenCalled();
    expect(f.messages.some((msg) => msg.type === "fetch_agent_history_response")).toBe(false);
  });
  test("suppresses a response after permission revocation during the search", async () => {
    const f = fixture();
    f.getRecord.mockImplementationOnce(async () => {
      f.session.setPermissions([]);
      return f.record;
    });
    await f.session.handleMessage({
      type: "fetch_agent_history_request",
      requestId: "revoked",
      search: "unrelated",
    });
    expect(f.messages.some((msg) => msg.type === "fetch_agent_history_response")).toBe(false);
  });
  // The two Developer project-grant cases are not carried: the Developer access level is not
  // part of Amble. A remote Owner's live read grant is the authority that remains.
  test("requires the current remote Owner read grant, rechecked per result", async () => {
    let permissions = ["workspace.read", "workspace.write"];
    const f = fixture({
      principalId: "owner-device",
      isRemote: true,
      permissions: ["workspace.read", "workspace.write"],
      revalidatePrincipal: () => ({ permissions }),
    });
    expect(await f.internals.authorizeHistoryAgent(f.record.id)).toBe(true);
    permissions = ["workspace.write"];
    expect(await f.internals.authorizeHistoryAgent(f.record.id)).toBe(false);
  });
});
