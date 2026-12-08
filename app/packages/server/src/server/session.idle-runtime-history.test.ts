import pino from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";
import { Session, type SessionOptions } from "./session.js";
import { OWNER_PERMISSIONS } from "./authorization/index.js";
import type { SessionOutboundMessage } from "./messages.js";
import type { ManagedAgent } from "./agent/agent-manager.js";
import type { StoredAgentRecord } from "./agent/agent-storage.js";
import { createStub, asInternals } from "./test-utils/class-mocks.js";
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

function request(agentId: string, requestId = "prompt-index-request") {
  return { type: "agent.timeline.list_prompts.request" as const, agentId, requestId };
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

describe("idle runtime history routes", () => {
  test.each([
    "handleFetchAgentTimelineRequest",
    "handleAgentTimelineSearchRequest",
    "handleAgentTimelineListPromptsRequest",
    "handleAgentForkContextRequest",
    "handleListCommandsRequest",
    "handleProviderSubagentListRequest",
    "handleProviderSubagentTimelineRequest",
  ])("%s loads history without admitting interactive activity", async (handler) => {
    const h = createHarness({ record: record() });
    const internals = asInternals<Record<string, (msg: object) => Promise<void>>>(h.session);
    await internals[handler]!({
      agentId,
      parentAgentId: agentId,
      subagentId: "child",
      requestId: handler,
      query: "saved",
    });
    expect(h.resumeAgent).toHaveBeenCalledTimes(1);
    expect(h.resumeAgent.mock.calls[0]?.[4]).toEqual({ purpose: "history" });
    expect(h.noteAgentActivity).not.toHaveBeenCalled();
    expect(h.ensureAgentInteractive).not.toHaveBeenCalled();
  });

  test("clearing attention updates the stored record without loading the agent or interactive activity", async () => {
    // AgentManager.clearAgentAttention writes the stored record directly (upstream 0.15.3 intake), so
    // clearing a badge never loads a conversation.
    const h = createHarness({ record: record() });
    await asInternals<{ handleClearAgentAttention(id: string): Promise<void> }>(
      h.session,
    ).handleClearAgentAttention(agentId);
    expect(h.resumeAgent).not.toHaveBeenCalled();
    expect(h.noteAgentActivity).not.toHaveBeenCalled();
    expect(h.ensureAgentInteractive).not.toHaveBeenCalled();
  });

  test("history requests retain authorization before loading", async () => {
    const h = createHarness({ permissions: [], record: record() });
    await h.session.handleMessage(request(agentId));
    expect(h.resumeAgent).not.toHaveBeenCalled();
    expect(h.getRecord).not.toHaveBeenCalled();
  });
  // Not carried: "a real prompt preparation promotes history while further browsing remains
  // read-only". Amble's automatic idle-runtime release (ensureAgentInteractive and the activity
  // clock that promotes a history-only chat) is not ported: the runtime-cleanup collector owns
  // automatic release (features/DECISIONS-agent-manager.md), so there is no promotion to assert.

  test("no-handle timeline fetch returns stored empty history without provider resume", async () => {
    const h = createHarness({ record: { ...record(), persistence: null } });
    await asInternals<{ handleFetchAgentTimelineRequest(msg: object): Promise<void> }>(
      h.session,
    ).handleFetchAgentTimelineRequest({ agentId, requestId: "empty-history" });
    expect(h.loadStoredAgentHistory).toHaveBeenCalledWith(agentId);
    expect(h.resumeAgent).not.toHaveBeenCalled();
    expect(h.ensureAgentInteractive).not.toHaveBeenCalled();
    expect(h.noteAgentActivity).not.toHaveBeenCalled();
    expect(h.messages).toContainEqual(
      expect.objectContaining({
        type: "fetch_agent_timeline_response",
        payload: expect.objectContaining({ error: null, entries: [] }),
      }),
    );
  });
});
