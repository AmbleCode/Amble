import pino from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";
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
    pendingTurnClaim: null,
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
  const getTimelinePrompts = vi.fn(async () => {
    if (input.failure) throw input.failure;
    return { head: { epoch: "epoch-1", retirementCount: 0 }, rows: [] };
  });
  const resumeAgent = vi.fn(async () => {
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
    ambleHome: "prompt-index-test-home",
    agentManager: asAgentManager({
      subscribe: () => () => {},
      listAgents: () => [],
      getAgent,
      waitForAgentClose: async () => {},
      getRegisteredProviderIds: () => ["codex"],
      resumeAgentFromPersistence: resumeAgent,
      hydrateTimelineFromProvider: async () => {},
      getTimelinePrompts,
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
    getTimelinePrompts,
    resumeAgent,
    logError,
    logDebug,
  };
}

function request(agentId: string, requestId = "prompt-index-request") {
  return { type: "agent.timeline.list_prompts.request" as const, agentId, requestId };
}

describe("agent timeline prompt requests", () => {
  test.each(["tab_expired-draft", "00000000-0000-4000-8000-000000000099"])(
    "returns a correlated unavailable response without an error log for %s",
    async (agentId) => {
      const h = createHarness();
      const source = {};
      await h.session.handleMessage(request(agentId), source);

      expect(h.messages).toEqual([]);
      expect(h.targetedMessages).toEqual([
        {
          source,
          message: {
            type: "agent.timeline.list_prompts.response",
            payload: {
              requestId: "prompt-index-request",
              agentId,
              epoch: "",
              prompts: [],
              error: `Agent not found: ${agentId}`,
            },
          },
        },
      ]);
      expect(h.logError).not.toHaveBeenCalled();
      expect(h.logDebug).toHaveBeenCalledWith(
        { agentId },
        "Agent unavailable for agent.timeline.list_prompts.request",
      );
      expect(h.getTimelinePrompts).not.toHaveBeenCalled();
    },
  );

  test("denies a session without workspace authority before looking up an agent", async () => {
    const h = createHarness({ permissions: [] });
    await h.session.handleMessage(request("tab_missing"));

    expect(h.targetedMessages.map(({ message }) => message)).toEqual([
      {
        type: "rpc_error",
        payload: {
          requestId: "prompt-index-request",
          requestType: "agent.timeline.list_prompts.request",
          error: "Session is not authorized for agent.timeline.list_prompts.request",
          code: "access_denied",
        },
      },
    ]);
    expect(h.getAgent).not.toHaveBeenCalled();
    expect(h.getRecord).not.toHaveBeenCalled();
    expect(h.getTimelinePrompts).not.toHaveBeenCalled();
    expect(h.logError).not.toHaveBeenCalled();
  });

  test("retains an error log for a real timeline failure", async () => {
    const agentId = "agent-live";
    const failure = new Error("Timeline storage unavailable");
    const h = createHarness({ agent: stubAgent(agentId), failure });
    await h.session.handleMessage(request(agentId));

    expect(h.logError).toHaveBeenCalledWith(
      { err: failure, agentId },
      "Failed to handle agent.timeline.list_prompts.request",
    );
    expect(h.targetedMessages.map(({ message }) => message)).toEqual([
      {
        type: "agent.timeline.list_prompts.response",
        payload: {
          requestId: "prompt-index-request",
          agentId,
          epoch: "",
          prompts: [],
          error: failure.message,
        },
      },
    ]);
  });

  test("restores an archived persisted agent for history rather than treating it as expired", async () => {
    const agentId = "agent-archived";
    const timestamp = "2026-09-30T12:00:00.000Z";
    const h = createHarness({
      record: {
        id: agentId,
        provider: "codex",
        cwd: "/approved-project",
        createdAt: timestamp,
        updatedAt: timestamp,
        labels: {},
        lastStatus: "closed",
        archivedAt: timestamp,
        persistence: { provider: "codex", sessionId: "archived-session" },
      },
    });
    await h.session.handleMessage(request(agentId));

    expect(h.resumeAgent).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "archived-session" }),
      expect.any(Object),
      agentId,
      expect.any(Object),
      { purpose: "history" },
    );
    expect(h.targetedMessages.map(({ message }) => message)).toEqual([
      {
        type: "agent.timeline.list_prompts.response",
        payload: {
          requestId: "prompt-index-request",
          agentId,
          epoch: "epoch-1",
          prompts: [],
          error: null,
        },
      },
    ]);
    expect(h.logError).not.toHaveBeenCalled();
  });
});
