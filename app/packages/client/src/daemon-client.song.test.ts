import { expect, test, vi } from "vitest";
import { DaemonClient } from "./daemon-client.js";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { SongResponsibilitiesRequest } from "@getpaseo/protocol/song-responsibilities";

const song = {
  draftId: "draft",
  dotId: "dot",
  spaceIds: ["space"],
  defaultSpaceId: "space",
  pageMode: "read" as const,
  policy: { research: false, memory: false, learning: false, skillDelivery: false },
  managedConnections: false,
};
function fixture() {
  const socket = vi.fn();
  const client = new DaemonClient({
    url: "ws://127.0.0.1:1/ws",
    clientId: "song-old-peer",
    webSocketFactory: socket,
  });
  return { client, socket };
}

test.each([undefined, false])(
  "old host songBotSync=%s opens no transport and preserves local fallback",
  async (songBotSync) => {
    const { client, socket } = fixture();
    const send = vi.fn();
    Object.assign(client, {
      sendNamespacedCorrelatedSessionRequest: send,
      lastServerInfoMessage: { features: { songBotSync } },
    });
    await expect(client.songBots({ action: "get" })).rejects.toThrow("SONG_BOTS_UNAVAILABLE");
    expect(send).not.toHaveBeenCalled();
    expect(socket).not.toHaveBeenCalled();
  },
);

test.each([undefined, false])(
  "a host without songBotLook never receives a look action (songBotLook=%s)",
  async (songBotLook) => {
    const { client, socket } = fixture();
    const send = vi.fn();
    Object.assign(client, {
      sendNamespacedCorrelatedSessionRequest: send,
      lastServerInfoMessage: { features: { songBotSync: true, songBotLook } },
    });
    await expect(client.songBots({ action: "look" })).rejects.toThrow("SONG_BOTS_UNAVAILABLE");
    await expect(client.songBots({ action: "set_look", look: "orb" })).rejects.toThrow(
      "SONG_BOTS_UNAVAILABLE",
    );
    expect(send).not.toHaveBeenCalled();
    expect(socket).not.toHaveBeenCalled();
  },
);

test("the computer look rides the existing Bots pair and keeps its exact value", async () => {
  const { client } = fixture();
  const send = vi
    .fn()
    .mockResolvedValueOnce({ result: { type: "look", look: null }, error: null })
    .mockResolvedValueOnce({ result: { type: "look", look: "a-later-look" }, error: null });
  Object.assign(client, {
    sendNamespacedCorrelatedSessionRequest: send,
    lastServerInfoMessage: { features: { songBotSync: true, songBotLook: true } },
  });
  await expect(client.songBots({ action: "look" })).resolves.toEqual({
    type: "look",
    look: null,
  });
  await expect(client.songBots({ action: "set_look", look: "a-later-look" })).resolves.toEqual({
    type: "look",
    look: "a-later-look",
  });
  expect(send).toHaveBeenNthCalledWith(1, {
    message: { type: "song.bots.request", request: { action: "look" } },
    timeout: 30000,
  });
  expect(send).toHaveBeenNthCalledWith(2, {
    message: { type: "song.bots.request", request: { action: "set_look", look: "a-later-look" } },
    timeout: 30000,
  });
});

test("Music sync preserves typed conflict without replaying an edit", async () => {
  const { client } = fixture();
  const document = { version: 1 as const, bots: [], spaces: [], projects: [], chats: [] };
  const send = vi.fn(async () => ({ result: { type: "conflict", generation: 7 }, error: null }));
  Object.assign(client, {
    sendNamespacedCorrelatedSessionRequest: send,
    lastServerInfoMessage: { features: { songBotSync: true } },
  });
  await expect(
    client.songBots({ action: "save", expectedGeneration: 6, document }),
  ).resolves.toEqual({ type: "conflict", generation: 7 });
  expect(send).toHaveBeenCalledExactlyOnceWith({
    message: {
      type: "song.bots.request",
      request: { action: "save", expectedGeneration: 6, document },
    },
    timeout: 30000,
  });
});

test("Music sync propagates a sanitized Owner denial", async () => {
  const { client } = fixture();
  const send = vi.fn(async () => ({ result: null, error: "SONG_BOTS_DENIED" }));
  Object.assign(client, {
    sendNamespacedCorrelatedSessionRequest: send,
    lastServerInfoMessage: { features: { songBotSync: true } },
  });
  await expect(client.songBots({ action: "list" })).rejects.toThrow("SONG_BOTS_DENIED");
  expect(send).toHaveBeenCalledOnce();
});

function responsibilityCreate(): Extract<SongResponsibilitiesRequest, { action: "create" }> {
  return {
    action: "create",
    requestId: "1",
    target: {
      serverId: "host",
      workspaceId: "workspace",
      dotId: "dot",
      agentId: "11111111-1111-4111-8111-111111111111",
    },
    expectedProvider: "claude",
    expectedModel: "reviewed-model",
    name: "Reviewed snapshots",
    objective: "Report changed snapshots",
    updateCriteria: "Actual content change",
    sourceCeiling: [],
    nextWakeAt: "2026-10-22T20:01:00Z",
    budget: { maxWakes: 3, expiresAt: "2026-10-23T10:00:00Z" },
  };
}

test.each(["create", "edit"] as const)(
  "a peer without source rules receives no %s policy request",
  async (action) => {
    const { client, socket } = fixture();
    const send = vi.fn();
    Object.assign(client, {
      sendNamespacedCorrelatedSessionRequest: send,
      lastServerInfoMessage: { features: { songResponsibilities: true } },
    });
    const {
      action: _create,
      target: _target,
      nextWakeAt: _wake,
      ...fields
    } = responsibilityCreate();
    const sourceRule = {
      mode: "scheduled-source-change" as const,
      comparisonVersion: 1 as const,
      everyMs: 60_000,
      maxUnchangedEveryMs: 240_000,
      maxCheckMs: 60_000,
    };
    const request: SongResponsibilitiesRequest =
      action === "create"
        ? { ...responsibilityCreate(), sourceRule }
        : { ...fields, action: "edit", id: "rule", expectedRevision: 1, sourceRule };
    await expect(client.songResponsibilities(request)).rejects.toThrow(
      "SONG_RESPONSIBILITY_UNSUPPORTED",
    );
    expect(send).not.toHaveBeenCalled();
    expect(socket).not.toHaveBeenCalled();
  },
);

test.each([false, true])(
  "responsibility transport preserves manual and advertised source-rule requests: rule=%s",
  async (rule) => {
    const { client, socket } = fixture();
    const request = {
      ...responsibilityCreate(),
      ...(rule
        ? {
            sourceRule: {
              mode: "scheduled-source-change" as const,
              comparisonVersion: 1 as const,
              everyMs: 60_000,
              maxUnchangedEveryMs: 240_000,
              maxCheckMs: 60_000,
            },
          }
        : {}),
    };
    const send = vi.fn(async (input: { message: unknown; timeout: number }) => {
      expect(input).toEqual({
        message: { type: "song.responsibilities.request", request },
        timeout: 30_000,
      });
      return { result: { type: "snapshot", records: [], nextRequestId: "2" }, error: null };
    });
    Object.assign(client, {
      sendNamespacedCorrelatedSessionRequest: send,
      lastServerInfoMessage: { features: { songResponsibilities: true, songSourceRules: rule } },
    });
    await expect(client.songResponsibilities(request)).resolves.toEqual({
      type: "snapshot",
      records: [],
      nextRequestId: "2",
    });
    expect(send).toHaveBeenCalledOnce();
    expect(socket).not.toHaveBeenCalled();
  },
);
test("old peers receive no Music service calls and no transport is opened", async () => {
  const { client, socket } = fixture();
  await expect(client.songSpecialists({ action: "list" })).rejects.toThrow(
    "SONG_SPECIALISTS_UNAVAILABLE",
  );
  await expect(
    client.songAccountSpecialists("11111111-1111-4111-8111-111111111111", { action: "list" }),
  ).rejects.toThrow("SONG_SPECIALISTS_UNAVAILABLE");
  await expect(client.songKnowledge({ action: "snapshot", agentId: "agent" })).rejects.toThrow(
    "SONG_KNOWLEDGE_UNAVAILABLE",
  );
  await expect(client.songRuntime({ action: "status" })).rejects.toThrow(
    "SONG_RUNTIME_UNAVAILABLE",
  );
  await expect(
    client.songResearch({
      action: "status",
      serverId: "host",
      agentId: "agent",
      workspaceId: "workspace",
      dotId: "dot",
    }),
  ).rejects.toThrow("SONG_RESEARCH_UNAVAILABLE");
  await expect(
    client.songSlackTools({ action: "inspect", connectionId: "connection", channelId: "C123" }),
  ).rejects.toThrow("SONG_SLACK_TOOLS_UNAVAILABLE");
  await expect(client.songLearning({ action: "status", agentId: "agent" })).rejects.toThrow(
    "SONG_LEARNING_UNAVAILABLE",
  );
  await expect(
    client.songComputer({
      action: "status",
      serverId: "host",
      agentId: "agent",
      workspaceId: "workspace",
      dotId: "dot",
    }),
  ).rejects.toThrow("SONG_COMPUTER_UNAVAILABLE");
  await expect(client.songWorkflows({ action: "list_slack" })).rejects.toThrow(
    "SONG_WORKFLOW_UNAVAILABLE",
  );
  await expect(
    client.songConnections({
      action: "list_history",
      target: { agentId: "agent", workspaceId: "workspace", dotId: "dot" },
    }),
  ).rejects.toThrow("SONG_CONNECTIONS_UNAVAILABLE");
  expect(socket).not.toHaveBeenCalled();
});
test("an older computer is never sent computer-wide Bot settings", async () => {
  const { client, socket } = fixture();
  await expect(client.songBotAccess({ action: "access_read" })).rejects.toThrow(
    "SONG_CONNECTIONS_UNSUPPORTED",
  );
  expect(socket).not.toHaveBeenCalled();
});
test("old peers cannot allocate an agent or workspace while silently dropping reviewed Music grants", async () => {
  const { client, socket } = fixture();
  await expect(
    client.createAgent({ config: { provider: "claude", cwd: "/project" }, song }),
  ).rejects.toThrow("SONG_CREATION_UNAVAILABLE");
  await expect(
    client.createWorkspace({
      source: { kind: "chat" },
      agent: { config: { provider: "claude", cwd: "/project" }, song },
    }),
  ).rejects.toThrow("SONG_CREATION_UNAVAILABLE");
  expect(socket).not.toHaveBeenCalled();
});
test("a host that advertises songCreation but starts an ordinary chat is sent no Bot request", async () => {
  const { client, socket } = fixture();
  const createAgent = vi.fn();
  // What v0.2.2 advertises: the older flag only.
  Object.assign(client, {
    creations: { createAgent },
    lastServerInfoMessage: { features: { songCreation: true } },
  });
  await expect(
    client.createAgent({ config: { provider: "claude", cwd: "/project" }, song }),
  ).rejects.toThrow("SONG_CREATION_UNAVAILABLE");
  await expect(
    client.createWorkspace({
      source: { kind: "chat" },
      agent: { config: { provider: "claude", cwd: "/project" }, song },
    }),
  ).rejects.toThrow("SONG_CREATION_UNAVAILABLE");
  expect(createAgent).not.toHaveBeenCalled();
  expect(socket).not.toHaveBeenCalled();
});
test("a host without songChatCreation is never asked for a Bot run schedule", async () => {
  const { client, socket } = fixture();
  const send = vi.fn();
  Object.assign(client, {
    sendNamespacedCorrelatedSessionRequest: send,
    lastServerInfoMessage: { features: { songBotSync: true, songCreation: true } },
  });
  await expect(client.songBots({ action: "run_schedule", botId: "bot" })).rejects.toThrow(
    "SONG_BOTS_UNAVAILABLE",
  );
  await expect(
    client.songBots({
      action: "set_run_schedule",
      botId: "bot",
      saved: { runSchedule: { type: "off" }, updatedAt: 1 },
    }),
  ).rejects.toThrow("SONG_BOTS_UNAVAILABLE");
  expect(send).not.toHaveBeenCalled();
  expect(socket).not.toHaveBeenCalled();
});
test("advertised Music service calls still validate strict requests before transport", async () => {
  const { client, socket } = fixture();
  vi.spyOn(client, "getLastServerInfoMessage").mockReturnValue({
    features: { songKnowledge: true, songConnections: true, songWorkflows: true },
  } as ReturnType<DaemonClient["getLastServerInfoMessage"]>);
  await expect(client.songKnowledge({ action: "snapshot", agentId: "" })).rejects.toThrow();
  await expect(
    client.songWorkflows({
      action: "bind_slack",
      connectionId: "",
      channelId: "",
      specialist: { dotId: "", name: "", instructions: "" },
      expectedRevision: 0,
    }),
  ).rejects.toThrow();
  expect(socket).not.toHaveBeenCalled();
});

test.each([
  "knowledge",
  "workflows",
  "connections",
  "runtime",
  "learning",
  "computer",
  "research",
  "slack-tools",
  "account-specialists",
] as const)("Music %s uses the real namespace/request correlation selector", async (family) => {
  const { client, socket } = fixture();
  const target = { agentId: "agent", workspaceId: "workspace", dotId: "dot" };
  const result = (() => {
    if (family === "account-specialists")
      return { userId: "11111111-1111-4111-8111-111111111111", canManage: true, records: [] };
    if (family === "slack-tools")
      return { binding: null, grant: null, models: [], available: true, errorCode: null };
    if (family === "research")
      return {
        type: "status",
        target: { ...target, serverId: "host" },
        stamp: {
          bindingRevision: 1,
          pageBindingRevision: 1,
          knowledgeGeneration: 1,
          configurationRevision: "config",
        },
        researchAllowed: true,
        memoryAllowed: false,
        models: [],
        searchServers: [],
      };
    if (family === "runtime")
      return { paused: true, revision: 1, updatedAt: 1, durability: "confirmed", cleanup: [] };
    if (family === "learning")
      return {
        type: "status",
        configuration: {
          dotId: "dot",
          revision: 0,
          learningAgentId: null,
          model: null,
          scheduleId: null,
        },
        skills: [],
        schedule: null,
      };
    if (family === "computer")
      return {
        target: { ...target, serverId: "host" },
        grant: null,
        journal: [],
        browserToolsEnabled: true,
      };
    if (family === "knowledge")
      return {
        type: "snapshot",
        snapshot: {
          generation: 0,
          binding: null,
          latestCapture: null,
          archive: [],
          memories: [],
          proposals: [],
        },
      };
    if (family === "workflows") return { bindings: [] };
    return { type: "binding-recovery", target, cleanup: null };
  })();
  const expectedType = `song.${family}.response`;
  // Stub only transport delivery; namespace construction, strict request parsing and
  // sendCorrelatedRequest's actual response selector remain the production methods.
  const sendRequest = vi.fn(
    async (input: {
      requestId: string;
      message: SessionInboundMessage;
      select(message: SessionOutboundMessage): unknown;
    }) => {
      expect(input.message.type).toBe(`song.${family}.request`);
      expect(
        input.select({
          type: "song.pages.response",
          payload: { requestId: input.requestId, result },
        } as unknown as SessionOutboundMessage),
      ).toBeNull();
      expect(
        input.select({
          type: expectedType,
          payload: { requestId: "another-request", result },
        } as unknown as SessionOutboundMessage),
      ).toBeNull();
      return input.select({
        type: expectedType,
        payload: { requestId: input.requestId, result, error: null },
      } as unknown as SessionOutboundMessage);
    },
  );
  Object.assign(client, {
    createRequestId: () => "exact-request",
    sendRequest,
    lastServerInfoMessage: {
      features: {
        songKnowledge: true,
        songConnections: true,
        songWorkflows: true,
        songRuntime: true,
        songLearning: true,
        songComputerActions: true,
        songResearch: true,
        songSlackTools: true,
        songAccountSpecialists: true,
      },
    },
  });
  const actual = await (() => {
    if (family === "account-specialists")
      return client.songAccountSpecialists("11111111-1111-4111-8111-111111111111", {
        action: "list",
      });
    if (family === "slack-tools")
      return client.songSlackTools({
        action: "inspect",
        connectionId: "connection",
        channelId: "C123",
      });
    if (family === "runtime") return client.songRuntime({ action: "status" });
    if (family === "learning") return client.songLearning({ action: "status", agentId: "agent" });
    if (family === "computer")
      return client.songComputer({ action: "status", ...target, serverId: "host" });
    if (family === "research")
      return client.songResearch({ action: "status", ...target, serverId: "host" });
    if (family === "knowledge")
      return client.songKnowledge({ action: "snapshot", agentId: "agent" });
    if (family === "workflows") return client.songWorkflows({ action: "list_slack" });
    return client.songConnections({ action: "recover_binding", target });
  })();
  expect(actual).toEqual(result);
  expect(sendRequest).toHaveBeenCalledOnce();
  expect(socket).not.toHaveBeenCalled();
});

test("account sharing refuses a reply for a different account", async () => {
  const { client } = fixture();
  Object.assign(client, {
    lastServerInfoMessage: { features: { songAccountSpecialists: true } },
    sendNamespacedCorrelatedSessionRequest: async () => ({
      result: { userId: "22222222-2222-4222-8222-222222222222", canManage: true, records: [] },
      error: null,
    }),
  });
  await expect(
    client.songAccountSpecialists("11111111-1111-4111-8111-111111111111", { action: "list" }),
  ).rejects.toThrow("SONG_SPECIALISTS_DENIED");
});

test.each(["run", "status", "cancel"] as const)(
  "research %s transport gives the host run bound time to finish without extending control calls",
  async (action) => {
    const { client } = fixture();
    const runId = "11111111-1111-4111-8111-111111111111";
    const send = vi.fn(async (input: { timeout: number }) => {
      expect(input.timeout).toBe(action === "run" ? 210000 : 30000);
      throw new Error("transport-observed");
    });
    Object.assign(client, {
      sendNamespacedCorrelatedSessionRequest: send,
      lastServerInfoMessage: { features: { songResearch: true } },
    });
    const target = { serverId: "host", agentId: "agent", workspaceId: "workspace", dotId: "dot" };
    const request = (() => {
      if (action === "run")
        return {
          action,
          ...target,
          runId,
          stamp: {
            bindingRevision: 1,
            pageBindingRevision: 1,
            knowledgeGeneration: 1,
            configurationRevision: "config",
          },
          provider: "claude",
          model: "selected-model",
          searchServer: "parallel",
          input: { topic: "Question", queries: ["Query"], urls: [], includeMemories: false },
        };
      if (action === "cancel") return { action, ...target, runId };
      return { action, ...target };
    })();
    await expect(client.songResearch(request)).rejects.toThrow("transport-observed");
    expect(send).toHaveBeenCalledOnce();
  },
);

test("ordinary creation remains available to an older peer and omits Music intent", async () => {
  const { client, socket } = fixture();
  const createAgent = vi.fn(async (_input: unknown) => ({
    agent: { id: "ordinary-agent" },
    error: null,
  }));
  Object.assign(client, { creations: { createAgent } });
  await expect(
    client.createAgent({ config: { provider: "claude", cwd: "/project" } }),
  ).resolves.toMatchObject({ id: "ordinary-agent" });
  expect(createAgent).toHaveBeenCalledOnce();
  expect(createAgent.mock.calls[0]?.[0]).not.toHaveProperty("song");
  expect(socket).not.toHaveBeenCalled();
});

test("computer rules requests go out on the existing computer request and parse only their own result", async () => {
  const { client, socket } = fixture();
  const target = { serverId: "host", agentId: "agent", workspaceId: "workspace", dotId: "dot" };
  const request = { action: "policy_read" as const, ...target };
  await expect(client.songComputerPolicy(request)).rejects.toThrow("SONG_COMPUTER_UNAVAILABLE");
  const send = vi.fn(async (input: { message: unknown; timeout: number }) => {
    expect(input.message).toEqual({ type: "song.computer.request", request });
    return {
      result: { type: "song_computer_policy", target, outcome: "read", policy: null },
      error: null,
    };
  });
  Object.assign(client, {
    sendNamespacedCorrelatedSessionRequest: send,
    lastServerInfoMessage: { features: { songComputerActions: true } },
  });
  await expect(client.songComputerPolicy(request)).resolves.toMatchObject({ outcome: "read" });
  send.mockResolvedValueOnce({ result: { type: "unknown" }, error: null });
  await expect(client.songComputerPolicy(request)).rejects.toThrow();
  send.mockResolvedValueOnce({ result: null, error: "SONG_COMPUTER_DENIED" });
  await expect(client.songComputerPolicy(request)).rejects.toThrow("SONG_COMPUTER_DENIED");
  expect(socket).not.toHaveBeenCalled();
});
