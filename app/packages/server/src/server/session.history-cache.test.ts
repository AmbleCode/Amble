import pino from "pino";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FetchAgentTimelineResponseMessageSchema } from "@getpaseo/protocol/messages";
import { validateWSOutboundMessage } from "@getpaseo/protocol/validation/ws-outbound";
import {
  createAgentHistoryCache,
  resolveAgentHistoryCacheIdentity,
} from "../features/agent-tools/agent-history-cache/index.js";
import { Session, type SessionOptions } from "./session.js";
import { OWNER_PERMISSIONS } from "./authorization/index.js";
import type { SessionOutboundMessage } from "./messages.js";
import type { ManagedAgent } from "./agent/agent-manager.js";
import type { StoredAgentRecord } from "./agent/agent-storage.js";
import { createStub } from "./test-utils/class-mocks.js";
import {
  asAgentManager,
  asAgentStorage,
  asCheckoutDiffManager,
  asDaemonConfigStore,
  asDownloadTokenStore,
  asPushNotifications,
  asScheduleService,
  createAgentMessageDeliveryStub,
  createMessageReceiptsStub,
  createProviderSnapshotManagerStub,
  createTestCreationService,
} from "./test-utils/session-stubs.js";
import { createNoopWorkspaceGitService } from "./test-utils/workspace-git-service-stub.js";

const sessions: Session[] = [];

function stubAgent(id: string): ManagedAgent {
  return {
    id,
    provider: "codex",
    cwd: "/approved-project",
    capabilities: {
      supportsStreaming: true,
      supportsSessionPersistence: true,
      supportsDynamicModes: true,
      supportsMcpServers: true,
      supportsReasoningStream: true,
      supportsToolInvocations: true,
    },
    config: { provider: "codex", cwd: "/approved-project" },
    createdAt: new Date("2026-09-30T00:00:00.000Z"),
    updatedAt: new Date("2026-09-30T00:00:00.000Z"),
    availableModes: [],
    currentModeId: null,
    pendingPermissions: new Map(),
    bufferedPermissionResolutions: new Map(),
    inFlightPermissionResponses: new Set(),
    pendingReplacement: false,
    persistence: null,
    historyPrimed: true,
    lastUserMessageAt: null,
    activeTurnId: null,
    activeTurnStartedAt: null,
    attention: { requiresAttention: false },
    foregroundTurnWaiters: new Set(),
    finalizedForegroundTurnIds: new Set(),
    unsubscribeSession: null,
    labels: {},
    lifecycle: "closed",
    session: null,
    activeForegroundTurnId: null,
  };
}

afterEach(async () => {
  await Promise.all(sessions.splice(0).map((session) => session.cleanup()));
});

function createHarness(
  input: {
    permissions?: SessionOptions["permissions"];
    agent?: ManagedAgent;
    record?: StoredAgentRecord;
    failure?: Error;
    cache?: import("../features/agent-tools/agent-history-cache/index.js").AgentHistoryCache;
  } = {},
) {
  const logger = pino({ level: "silent" });
  vi.spyOn(logger, "child").mockReturnValue(logger);
  const logError = vi.spyOn(logger, "error");
  const logDebug = vi.spyOn(logger, "debug");
  const messages: SessionOutboundMessage[] = [];
  const targetedMessages: Array<{ source: object; message: SessionOutboundMessage }> = [];
  let liveAgent = input.agent ?? null;
  const getAgent = vi.fn(() => liveAgent);
  const getRecord = vi.fn(async () => input.record ?? null);
  const getTimelineRows = vi.fn(async () => {
    if (input.failure) throw input.failure;
    return [];
  });
  const noteAgentActivity = vi.fn();
  const ensureAgentInteractive = vi.fn(async () => liveAgent);
  const resumeAgent = vi.fn(async (..._args: unknown[]) => {
    if (!input.record) throw new Error("Expected a stored agent");
    liveAgent = stubAgent(input.record.id);
    return liveAgent;
  });
  const loadStoredAgentHistory = vi.fn(async () => {
    if (!input.record) throw new Error("Expected a stored agent");
    liveAgent = stubAgent(input.record.id);
    return liveAgent;
  });
  const session = new Session({
    messageReceipts: createMessageReceiptsStub(),
    creationService: createTestCreationService(),
    clientId: "prompt-index-test",
    permissions: input.permissions ?? OWNER_PERMISSIONS,
    agentHistoryCache: input.cache,
    onMessage: (message) => messages.push(message),
    onMessageToSource: (source, message) => targetedMessages.push({ source, message }),
    logger,
    downloadTokenStore: asDownloadTokenStore(),
    pushNotifications: asPushNotifications(),
    paseoHome: "prompt-index-test-home",
    agentManager: asAgentManager({
      subscribe: () => () => {},
      listAgents: () => [],
      getAgent,
      noteAgentActivity,
      ensureAgentInteractive,
      clearAgentAttention: async () => {},
      listProviderSubagents: () => [],
      getProviderSubagent: () => ({ provider: "codex" }),
      fetchProviderSubagentTimeline: () => ({
        epoch: "subepoch",
        rows: [],
        startSeq: null,
        endSeq: null,
        hasOlder: false,
        hasNewer: false,
        reset: false,
        staleCursor: false,
        gap: false,
        window: { minSeq: 0, maxSeq: 0, nextSeq: 0 },
      }),
      waitForAgentClose: async () => {},
      getRegisteredProviderIds: () => ["codex"],
      resumeAgentFromPersistence: resumeAgent,
      loadStoredAgentHistory,
      hydrateTimelineFromProvider: async () => {},
      getTimelineRows,
      fetchTimeline: () => ({
        epoch: "epoch-1",
        rows: [],
        startSeq: null,
        endSeq: null,
        hasOlder: false,
        hasNewer: false,
        reset: false,
        staleCursor: false,
        gap: false,
        window: { minSeq: 0, maxSeq: 0, nextSeq: 0 },
      }),
    }),
    agentStorage: asAgentStorage({ get: getRecord, list: async () => [] }),
    projectRegistry: createStub<SessionOptions["projectRegistry"]>({
      list: async () => [],
      subscribeToMutations: undefined,
    }),
    workspaceRegistry: createStub<SessionOptions["workspaceRegistry"]>({
      list: async () => [],
      subscribeToMutations: undefined,
    }),
    scheduleService: asScheduleService(),
    checkoutDiffManager: asCheckoutDiffManager({}),
    workspaceGitService: createNoopWorkspaceGitService(),
    daemonConfigStore: asDaemonConfigStore({
      get: () => ({ mcp: { injectIntoAgents: false }, providers: {} }),
      onChange: () => () => {},
    }),
    mcpBaseUrl: null,
    stt: null,
    tts: null,
    terminalManager: null,
    agentMessages: createAgentMessageDeliveryStub(),
    providerSnapshotManager: createProviderSnapshotManagerStub().manager,
  });
  sessions.push(session);
  return {
    session,
    messages,
    targetedMessages,
    getAgent,
    getRecord,
    getTimelineRows,
    resumeAgent,
    loadStoredAgentHistory,
    noteAgentActivity,
    ensureAgentInteractive,
    logError,
    logDebug,
  };
}

const agentId = "00000000-0000-4000-8000-000000000701";
function record(): StoredAgentRecord {
  return {
    id: agentId,
    provider: "codex",
    cwd: "/approved-project",
    createdAt: "2026-09-30T00:00:00.000Z",
    updatedAt: "2026-09-30T00:00:00.000Z",
    persistence: { provider: "codex", sessionId: "saved-session" },
    labels: {},
    title: "Saved conversation",
    lastStatus: "closed",
    requiresAttention: true,
    attentionReason: "finished",
    attentionTimestamp: "2026-09-30T00:00:00.000Z",
  };
}

const cachedPage = {
  direction: "tail" as const,
  epoch: "cached-epoch",
  reset: false,
  staleCursor: false,
  gap: false,
  window: { minSeq: 1, maxSeq: 1, nextSeq: 2 },
  startSeq: 1,
  endSeq: 1,
  hasOlder: false,
  hasNewer: false,
  rows: [
    {
      seq: 1,
      seqStart: 1,
      seqEnd: 1,
      sourceSeqRanges: [{ startSeq: 1, endSeq: 1 }],
      collapsed: [] as never[],
      timestamp: "2026-10-07T00:00:00.000Z",
      item: { type: "assistant_message" as const, text: "Saved chat text" },
    },
  ],
};
function cachePorts() {
  return {
    capture: vi.fn(() => () => true),
    read: vi.fn(async () => ({ snapshot: cachedPage, cachedAt: "2026-10-07T00:00:00.000Z" })),
    put: vi.fn(async () => {}),
    delete: vi.fn(async () => {}),
    prune: vi.fn(async () => {}),
    flush: vi.fn(async () => {}),
    dispose: vi.fn(async () => {}),
  };
}
const tailRequest = {
  type: "fetch_agent_timeline_request" as const,
  agentId,
  requestId: "cached-tail",
  direction: "tail" as const,
  preferCached: true,
};
function timelineResponses(h: ReturnType<typeof createHarness>) {
  return [...h.messages, ...h.targetedMessages.map(({ message }) => message)].filter(
    (message) => message.type === "fetch_agent_timeline_response",
  );
}

describe("opt-in host history snapshots", () => {
  test("delivers a cached failed tool through the real wire validators without starting a provider", async () => {
    const directory = await mkdtemp(join(tmpdir(), "amble-session-history-cache-"));
    const cache = createAgentHistoryCache({ directory });
    const savedRecord = record();
    const identity = resolveAgentHistoryCacheIdentity(savedRecord, null)!;
    try {
      await cache.put(agentId, identity, {
        ...cachedPage,
        rows: [
          {
            ...cachedPage.rows[0]!,
            item: {
              type: "tool_call",
              callId: "failed-call",
              name: "shell",
              status: "failed",
              error: "PRIVATE_PROVIDER_ERROR",
              detail: { type: "shell", command: "PRIVATE_COMMAND" },
            },
          },
        ],
      });
      const h = createHarness({ record: savedRecord, cache });
      await h.session.handleMessage(tailRequest);
      const [response] = timelineResponses(h);
      expect(response).toMatchObject({
        payload: {
          cached: true,
          entries: [{ item: { type: "tool_call", status: "failed" } }],
          error: null,
        },
      });
      expect(FetchAgentTimelineResponseMessageSchema.safeParse(response).success).toBe(true);
      expect(validateWSOutboundMessage({ type: "session", message: response }).success).toBe(true);
      expect(JSON.stringify(response)).not.toContain("PRIVATE");
      expect(h.resumeAgent).not.toHaveBeenCalled();
      expect(h.ensureAgentInteractive).not.toHaveBeenCalled();
    } finally {
      await cache.dispose();
      await rm(directory, { recursive: true, force: true });
    }
  });
  test("returns saved display text without waiting for provider loading, then refreshes authoritatively", async () => {
    const cache = cachePorts();
    const h = createHarness({ record: record(), cache });
    await h.session.handleMessage(tailRequest);
    expect(h.resumeAgent).not.toHaveBeenCalled();
    expect(timelineResponses(h)).toMatchObject([
      {
        payload: {
          cached: true,
          startCursor: null,
          endCursor: null,
          entries: [{ item: { text: "Saved chat text" } }],
        },
      },
    ]);
    await h.session.handleMessage({ ...tailRequest, requestId: "fresh-tail", preferCached: false });
    expect(h.resumeAgent).toHaveBeenCalledOnce();
    expect(h.resumeAgent.mock.calls[0]?.[4]).toMatchObject({ purpose: "history" });
    expect(timelineResponses(h)[1]?.payload.cached).toBeUndefined();
  });

  test("older requests never receive stale snapshots", async () => {
    const cache = cachePorts();
    const h = createHarness({ record: record(), cache });
    const { preferCached: _preferCached, ...legacyRequest } = tailRequest;
    await h.session.handleMessage(legacyRequest);
    expect(cache.read).not.toHaveBeenCalled();
    expect(h.resumeAgent).toHaveBeenCalledOnce();
    expect(timelineResponses(h)[0]?.payload.cached).toBeUndefined();
  });

  test("denies unauthorized requests before touching cached transcripts", async () => {
    const cache = cachePorts();
    const h = createHarness({ record: record(), cache, permissions: [] });
    await h.session.handleMessage(tailRequest);
    expect(cache.read).not.toHaveBeenCalled();
    expect(h.getRecord).not.toHaveBeenCalled();
    expect(timelineResponses(h)).toEqual([]);
    expect(h.targetedMessages.map(({ message }) => message)).toMatchObject([
      { type: "rpc_error", payload: { code: "access_denied" } },
    ]);
  });

  test("cache read failure falls back to real provider history", async () => {
    const cache = cachePorts();
    cache.read.mockRejectedValueOnce(new Error("cache unavailable"));
    const h = createHarness({ record: record(), cache });
    await h.session.handleMessage(tailRequest);
    expect(h.resumeAgent).toHaveBeenCalledOnce();
    expect(timelineResponses(h)[0]?.payload.cached).toBeUndefined();
  });

  test("revocation while reading suppresses cached and fresh outgoing history", async () => {
    const cache = cachePorts();
    const h = createHarness({ record: record(), cache });
    cache.read.mockImplementationOnce(async () => {
      h.session.setPermissions([]);
      return { snapshot: cachedPage, cachedAt: "2026-10-07T00:00:00.000Z" };
    });
    await h.session.handleMessage(tailRequest);
    expect(timelineResponses(h)).toEqual([]);
  });

  test("archive retains access to saved snapshots and live timelines bypass them", async () => {
    const cache = cachePorts();
    const archived = createHarness({
      record: { ...record(), archivedAt: "2026-10-07T00:00:00.000Z" },
      cache,
    });
    await archived.session.handleMessage(tailRequest);
    expect(timelineResponses(archived)[0]?.payload.cached).toBe(true);
    const liveCache = cachePorts();
    const live = createHarness({ record: record(), agent: stubAgent(agentId), cache: liveCache });
    await live.session.handleMessage(tailRequest);
    expect(liveCache.read).not.toHaveBeenCalled();
    expect(timelineResponses(live)[0]?.payload.cached).toBeUndefined();
  });
});
