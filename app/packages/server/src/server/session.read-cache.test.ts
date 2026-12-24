import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "./messages.js";
import { RequestTimings } from "./request-timings/index.js";
import { Session } from "./session.js";
import { DRAFT_COMMANDS_CACHE_TTL_MS } from "./session/agent-read-cache.js";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const handlers = Session.prototype as unknown as {
  handleListCommandsRequest(message: SessionInboundMessage): Promise<void>;
  handleProviderSubagentListRequest(message: SessionInboundMessage): Promise<void>;
  loadProviderSubagentParent(parentAgentId: string): Promise<void>;
};

const stableConfig = {};
const COMMANDS = [{ name: "help", description: "fixture" }];

function record(overrides: Record<string, unknown> = {}) {
  return {
    id: "agent-1",
    provider: "codex",
    cwd: "/work/a",
    createdAt: "2026-11-07T00:00:00.000Z",
    updatedAt: "2026-11-07T00:00:00.000Z",
    labels: {},
    lastStatus: "closed",
    config: {},
    persistence: { provider: "codex", sessionId: "native-1" },
    ...overrides,
  };
}

function fixture(
  options: { stored?: ReturnType<typeof record> | null; providers?: string[] } = {},
) {
  const emitted: SessionOutboundMessage[] = [];
  let live: Record<string, unknown> | null = null;
  const loaded = {
    id: "agent-1",
    provider: "codex",
    config: { cwd: "/work/a" },
    session: {},
  };
  const agentManager = {
    getAgent: vi.fn(() => live),
    getRegisteredProviderIds: vi.fn(() => options.providers ?? ["codex"]),
    waitForAgentClose: vi.fn(async () => {}),
    resumeAgentFromPersistence: vi.fn(async () => {
      live = loaded;
      return loaded;
    }),
    hydrateTimelineFromProvider: vi.fn(async () => {}),
    createAgent: vi.fn(),
    listAgentCommands: vi.fn(async () => COMMANDS),
    listDraftCommands: vi.fn(async () => COMMANDS),
    listProviderSubagents: vi.fn(() => [] as Array<{ id: string; status: string }>),
    closeAgent: vi.fn(async () => {}),
    // No stored history: reading the parent's children resumes it to import that history.
    hasStoredHistory: vi.fn(async () => false),
  };
  const context = {
    delivery: { requestTimings: new RequestTimings(() => 0) },
    agentManager,
    agentStorage: {
      get: vi.fn(async () => (options.stored === undefined ? record() : options.stored)),
    },
    daemonConfigStore: { get: () => stableConfig },
    sessionLogger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
    emit: (message: SessionOutboundMessage) => emitted.push(message),
    loadProviderSubagentParent(parentAgentId: string) {
      return handlers.loadProviderSubagentParent.call(context, parentAgentId);
    },
  };
  return {
    agentManager,
    context,
    emitted,
    unload: () => {
      live = null;
    },
    listCommands: (extra: object = {}) =>
      handlers.handleListCommandsRequest.call(context, {
        type: "list_commands_request",
        requestId: `r${emitted.length}`,
        agentId: "agent-1",
        ...extra,
      } as never),
    listSubagents: () =>
      handlers.handleProviderSubagentListRequest.call(context, {
        type: "agent.provider_subagents.list.request",
        requestId: `r${emitted.length}`,
        parentAgentId: "agent-1",
      } as never),
  };
}

test("list commands for an unloaded agent resumes once, then answers from the last known list", async () => {
  const f = fixture();
  // Nothing is known yet, so the agent is resumed and its session is asked.
  await f.listCommands();
  expect(f.agentManager.resumeAgentFromPersistence).toHaveBeenCalledTimes(1);
  expect(f.agentManager.listAgentCommands).toHaveBeenCalledTimes(1);

  f.unload();
  await f.listCommands();
  await f.listCommands();
  expect(f.agentManager.resumeAgentFromPersistence).toHaveBeenCalledTimes(1);
  expect(f.agentManager.listAgentCommands).toHaveBeenCalledTimes(1);
  expect(f.emitted.map((message) => message.payload)).toEqual([
    expect.objectContaining({ commands: COMMANDS, error: null }),
    expect.objectContaining({ commands: COMMANDS, error: null }),
    expect.objectContaining({ commands: COMMANDS, error: null }),
  ]);
});

test("the last known commands expire and then the agent is resumed again", async () => {
  const f = fixture();
  await f.listCommands();
  f.unload();
  vi.advanceTimersByTime(10 * 60_000 + 1);
  await f.listCommands();
  expect(f.agentManager.resumeAgentFromPersistence).toHaveBeenCalledTimes(2);
});

test.each([
  {
    name: "archived",
    change: { stored: record({ archivedAt: "2026-11-07T00:00:00.000Z" }) },
    resumes: 1,
    error: "Agent not found: agent-1",
  },
  {
    name: "its working directory changed",
    change: { stored: record({ cwd: "/work/b" }) },
    resumes: 2,
    error: null,
  },
  {
    name: "its provider is no longer registered",
    change: { providers: ["claude"] },
    resumes: 1,
    error: "Agent agent-1 references unavailable provider 'codex'",
  },
] as const)(
  "the last known commands are not used when $name",
  async ({ change, resumes, error }) => {
    const f = fixture();
    await f.listCommands();
    f.unload();
    if ("stored" in change)
      Object.assign(f.context.agentStorage, { get: vi.fn(async () => change.stored) });
    if ("providers" in change)
      f.agentManager.getRegisteredProviderIds.mockReturnValue([...change.providers]);
    await f.listCommands();
    expect(f.agentManager.resumeAgentFromPersistence).toHaveBeenCalledTimes(resumes);
    expect((f.emitted.at(-1)!.payload as { error: string | null }).error).toBe(error);
  },
);

test("a remote-inference agent never gets a remembered command list", async () => {
  const f = fixture({ stored: record({ config: { remoteInference: true } }) });
  await f.listCommands();
  f.unload();
  await f.listCommands();
  expect(f.agentManager.resumeAgentFromPersistence).toHaveBeenCalledTimes(2);
});

test("draft command lists are shared for a minute and failures are not remembered", async () => {
  const f = fixture({ stored: null });
  const draft = { draftConfig: { provider: "codex", cwd: "/work/a", model: "m" } };
  await f.listCommands(draft);
  await f.listCommands(draft);
  expect(f.agentManager.listDraftCommands).toHaveBeenCalledTimes(1);
  await f.listCommands({ draftConfig: { provider: "codex", cwd: "/work/a", model: "other" } });
  expect(f.agentManager.listDraftCommands).toHaveBeenCalledTimes(2);

  vi.advanceTimersByTime(DRAFT_COMMANDS_CACHE_TTL_MS + 1);
  f.agentManager.listDraftCommands.mockRejectedValueOnce(new Error("unavailable"));
  await f.listCommands(draft);
  expect((f.emitted.at(-1)!.payload as { error: string }).error).toBe("unavailable");
  await f.listCommands(draft);
  expect(f.agentManager.listDraftCommands).toHaveBeenCalledTimes(4);
  expect((f.emitted.at(-1)!.payload as { error: unknown }).error).toBeNull();
});

test("a draft command list is rebuilt after the daemon config changes", async () => {
  const f = fixture({ stored: null });
  let config: object = {};
  f.context.daemonConfigStore.get = () => config;
  const draft = { draftConfig: { provider: "codex", cwd: "/work/a", model: "m" } };
  await f.listCommands(draft);
  config = { changed: true };
  await f.listCommands(draft);
  expect(f.agentManager.listDraftCommands).toHaveBeenCalledTimes(2);
});

const FINISHED = [{ id: "child", status: "completed" }];

test("provider subagents of an unloaded parent are answered without resuming it once known", async () => {
  const f = fixture();
  f.agentManager.listProviderSubagents.mockReturnValue(FINISHED);
  await f.listSubagents();
  expect(f.agentManager.resumeAgentFromPersistence).toHaveBeenCalledTimes(1);

  f.unload();
  await f.listSubagents();
  expect(f.agentManager.resumeAgentFromPersistence).toHaveBeenCalledTimes(1);
  expect(f.emitted.at(-1)!.payload).toMatchObject({
    parentAgentId: "agent-1",
    subagents: FINISHED,
    error: null,
  });
});

test("a list with a running subagent is never remembered", async () => {
  const f = fixture();
  f.agentManager.listProviderSubagents.mockReturnValue([{ id: "child", status: "running" }]);
  await f.listSubagents();
  f.unload();
  await f.listSubagents();
  expect(f.agentManager.resumeAgentFromPersistence).toHaveBeenCalledTimes(2);
});

test("an archived parent's children are read from its stored history without resuming it", async () => {
  const f = fixture();
  f.agentManager.listProviderSubagents.mockReturnValue(FINISHED);
  await f.listSubagents();
  expect(f.agentManager.resumeAgentFromPersistence).toHaveBeenCalledTimes(1);
  f.unload();
  Object.assign(f.context.agentStorage, {
    get: vi.fn(async () => record({ archivedAt: "2026-11-07T00:00:00.000Z" })),
  });
  f.agentManager.hasStoredHistory.mockResolvedValue(true);
  await f.listSubagents();
  expect(f.agentManager.resumeAgentFromPersistence).toHaveBeenCalledTimes(1);
  expect(f.emitted.at(-1)!.payload).toMatchObject({
    parentAgentId: "agent-1",
    subagents: FINISHED,
    error: null,
  });
});

test("an unknown parent still reports not found instead of a remembered list", async () => {
  const f = fixture();
  f.agentManager.listProviderSubagents.mockReturnValue(FINISHED);
  await f.listSubagents();
  f.unload();
  Object.assign(f.context.agentStorage, { get: vi.fn(async () => null) });
  await f.listSubagents();
  expect(f.emitted.at(-1)!.payload).toMatchObject({
    subagents: [],
    error: "Agent not found: agent-1",
  });
});
