import { expect, test, vi } from "vitest";
import { BotWorkflowsResultSchema } from "@getpaseo/protocol/bot-workflows";
import type { BotSlackToolGrant } from "@getpaseo/protocol/bot-slack-tools";
import { BotsWorkflowsService } from "./service.js";
import {
  MAX_BOT_SLACK_ENROLLMENTS,
  BotsWorkflowsStateSchema,
  type BotsSlackRetirement,
  type BotsWorkflowsState,
  type BotsWorkflowsPorts,
  type BotsSlackToolGrantPorts,
} from "./contracts.js";
import type {
  SlackAgentConnectionConfig,
  SlackConversation,
  SlackExecution,
  SlackInboundJob,
} from "../../../chat-agents/slack-agent/index.js";
import { slackPrivatePrincipal } from "../../../chat-agents/slack-agent/index.js";

const connection: SlackAgentConnectionConfig = {
  connectionId: "connection",
  connectionToken: "a".repeat(40),
  installationId: "install",
  teamId: "TEAM",
  userId: "USER",
  accountId: "12345678-1234-4234-8234-123456789abc",
  endpoint: "https://abcdefghijklmnopqrst.supabase.co/functions/v1/amble-slack",
  provider: "claude",
  chatEnabled: true,
  channels: [{ channelId: "CHAN", projectId: null }],
  enabled: true,
};
const job: SlackInboundJob = {
  id: "job",
  installationId: "install",
  teamId: "TEAM",
  userId: "USER",
  channelId: "CHAN",
  threadTs: "123.456",
  messageTs: "123.456",
  mode: "chat",
  projectId: null,
  text: "Hello",
  operation: "message",
  expiresAt: "2099-01-01T00:00:00.000Z",
};
const owner = { ownerId: "owner", authorize: async () => true };
const toolGrant: BotSlackToolGrant = {
  model: "claude-sonnet-4-6",
  spaceIds: ["space"],
  defaultSpaceId: "space",
  pageMode: "read",
  policy: { research: true, memory: false, learning: false, skillDelivery: false },
  connectedApps: false,
};
function toolFixture() {
  const f = fixture();
  const ports: BotsSlackToolGrantPorts = {
    models: vi.fn(async () => [{ id: toolGrant.model, label: "Sonnet" }]),
    validate: vi.fn(async () => {}),
    prepare: vi.fn(async () => {}),
    admit: vi.fn(async () => {}),
    authorize: vi.fn(async () => true),
    invalidateAgent: vi.fn(),
  };
  f.service.setToolGrantPorts(ports);
  const request = {
    action: "bind" as const,
    connectionId: "connection",
    channelId: "CHAN",
    specialist: { dotId: "dot", name: "Writer", instructions: "Be concise." },
    grant: toolGrant,
    expectedRevision: 0,
  };
  vi.mocked(f.base.create).mockImplementation(async (config, incoming, creationKey, signal) => {
    const input = {
      connection: config,
      job: incoming,
      creationKey,
      signal,
      principalId: slackPrivatePrincipal(config),
      target: { agentId: "agent", workspaceId: "workspace" },
    };
    expect(await f.service.prepareToolChat(input)).toEqual({ model: toolGrant.model });
    await f.service.admitToolChat(input);
    return input.target;
  });
  return { ...f, ports, request };
}

test("channel tool RPC denies before parse/read and does not extend older strict replies", async () => {
  const f = toolFixture();
  await expect(
    f.service.executeTools({ ...owner, authorize: async () => false }, {}),
  ).rejects.toThrow("BOT_WORKFLOWS_DENIED");
  expect(f.persistence.load).not.toHaveBeenCalled();
  await f.service.executeTools(owner, f.request);
  const legacy = await f.service.execute(owner, { action: "list_slack" });
  expect(BotWorkflowsResultSchema.safeParse(legacy).success).toBe(true);
  expect(legacy.bindings[0]).not.toHaveProperty("toolGrant");
  expect(
    (
      await f.service.executeTools(owner, {
        action: "inspect",
        connectionId: "connection",
        channelId: "CHAN",
      })
    ).grant,
  ).toEqual(toolGrant);
});

test("reviewed tools bind only an exact reserved future private thread and frozen model", async () => {
  const f = toolFixture();
  await f.service.executeTools(owner, f.request);
  const input = {
    connection,
    job,
    creationKey: "unreserved",
    signal: new AbortController().signal,
    principalId: slackPrivatePrincipal(connection),
    target: { agentId: "web-agent", workspaceId: "workspace" },
  };
  await expect(f.service.prepareToolChat(input)).rejects.toThrow("BOT_SLACK_TOOLS_DENIED");
  const execution = f.service.wrapSlackExecution(f.base);
  const target = await execution.create(connection, job, "thread", input.signal);
  expect(f.ports.prepare).toHaveBeenCalledOnce();
  expect(f.ports.admit).toHaveBeenCalledOnce();
  expect(await f.service.getToolTarget(target.agentId)).toMatchObject({
    grant: toolGrant,
    prepared: false,
    target: { principalId: slackPrivatePrincipal(connection), creationId: expect.any(String) },
  });
  expect(await f.service.authorizeToolChat(connection, job, target)).toBe(true);
  expect(await f.service.authorizeToolChat({ ...connection, userId: "OTHER" }, job, target)).toBe(
    false,
  );
  expect(await f.service.getToolTarget("never-managed")).toBeNull();
});

test("a changed grant aborts exact owned work and old targets never become ordinary across retirement/restart", async () => {
  const f = toolFixture();
  await f.service.executeTools(owner, f.request);
  await f.service
    .wrapSlackExecution(f.base)
    .create(connection, job, "thread", new AbortController().signal);
  await f.service.executeTools(owner, {
    ...f.request,
    expectedRevision: 1,
    grant: { ...toolGrant, pageMode: "write" },
  });
  expect(f.ports.invalidateAgent).toHaveBeenCalledWith("agent");
  await expect(f.service.getToolTarget("agent")).rejects.toThrow("BOT_SLACK_TOOLS_REVOKED");
  await f.service.execute(owner, {
    action: "retire_slack",
    connectionId: "connection",
    channelId: "CHAN",
    expectedRevision: 2,
  });
  const restored = new BotsWorkflowsService({
    persistence: f.persistence,
    listSlackConnections: f.listSlackConnections,
  });
  await expect(restored.getToolTarget("agent")).rejects.toThrow("BOT_SLACK_TOOLS_RETIRED");
});

test("grant validation/CAS and connection revocation fail closed without provider fallback", async () => {
  const f = toolFixture();
  vi.mocked(f.ports.validate).mockRejectedValueOnce(new Error("BOT_SLACK_TOOLS_MODEL_UNAVAILABLE"));
  await expect(f.service.executeTools(owner, f.request)).rejects.toThrow(
    "BOT_SLACK_TOOLS_MODEL_UNAVAILABLE",
  );
  expect(f.persistence.save).not.toHaveBeenCalled();
  await f.service.executeTools(owner, f.request);
  await expect(f.service.executeTools(owner, f.request)).rejects.toThrow("BOT_WORKFLOWS_CONFLICT");
  await f.service
    .wrapSlackExecution(f.base)
    .create(connection, job, "thread", new AbortController().signal);
  f.listSlackConnections.mockResolvedValueOnce([]);
  await expect(f.service.getToolTarget("agent")).rejects.toThrow("BOT_SLACK_TOOLS_REVOKED");
});

test("native grant signal abort invalidates managed tools synchronously while exact native cancellation is held", async () => {
  const f = toolFixture();
  await f.service.executeTools(owner, f.request);
  const execution = f.service.wrapSlackExecution(f.base);
  const controller = new AbortController();
  const target = await execution.create(connection, job, "thread", controller.signal);
  let finish!: () => void;
  vi.mocked(f.base.run).mockImplementationOnce(async () => {
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
    return { status: "completed", text: "late" };
  });
  vi.mocked(f.base.cancel).mockImplementationOnce(() => new Promise(() => {}));
  const running = execution.run(connection, job, target, controller.signal, () => {});
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  controller.abort();
  expect(f.ports.invalidateAgent).toHaveBeenCalledWith(target.agentId);
  expect(f.base.cancel).toHaveBeenCalledWith(target, job.id);
  finish();
  await expect(running).rejects.toThrow("BOT_WORKFLOWS_SLACK_REVOKED");
  vi.mocked(f.ports.invalidateAgent).mockClear();
  await execution.cancel(target, "stale-job");
  expect(f.ports.invalidateAgent).not.toHaveBeenCalled();
});
const bind = {
  action: "bind_slack" as const,
  connectionId: "connection",
  channelId: "CHAN",
  expectedRevision: 0,
  specialist: { dotId: "dot", name: "Writer", instructions: "Be concise." },
};
function fixture(
  runtime?: BotsWorkflowsPorts["runtime"],
  rooms?: BotsWorkflowsPorts["rooms"],
  classifyReply?: BotsWorkflowsPorts["classifyReply"],
) {
  let disk: BotsWorkflowsState | null = null;
  const retired = new Map<string, BotsSlackRetirement>();
  const persistence = {
    load: vi.fn(async () => structuredClone(disk)),
    save: vi.fn(async (value: BotsWorkflowsState) => {
      disk = structuredClone(value);
    }),
    loadRetirement: vi.fn(async (kind: BotsSlackRetirement["kind"], id: string) =>
      structuredClone(retired.get(`${kind}:${id}`) ?? null),
    ),
    retire: vi.fn(async (record: BotsSlackRetirement) => {
      const key = `${record.kind}:${record.id}`;
      const existing = retired.get(key);
      if (existing && JSON.stringify(existing) !== JSON.stringify(record))
        throw new Error("conflicting immutable retirement");
      retired.set(key, structuredClone(record));
    }),
  };
  const listSlackConnections = vi.fn(async () => {
    const { connectionToken: _token, ...status } = connection;
    return [structuredClone(status)];
  });
  const service = new BotsWorkflowsService({
    persistence,
    listSlackConnections,
    runtime,
    rooms,
    classifyReply,
    now: () => 123,
  });
  const base: SlackExecution = {
    supportsChat: (provider) => provider === "claude",
    authorize: vi.fn(async () => true),
    create: vi.fn(async () => ({ agentId: "agent", workspaceId: "workspace" })),
    run: vi.fn(async () => ({ status: "completed", text: "answer" })),
    cancel: vi.fn(async () => {}),
    steer: vi.fn(async () => "steered"),
  };
  return { service, persistence, listSlackConnections, base, disk: () => disk };
}

test("authorization precedes parsing and any private store read", async () => {
  const f = fixture();
  await expect(
    f.service.execute({ ...owner, authorize: async () => false }, { invalid: true }),
  ).rejects.toThrow("BOT_WORKFLOWS_DENIED");
  expect(f.persistence.load).not.toHaveBeenCalled();
});

function runtimeFixture() {
  let paused = false;
  const controllers = new Set<AbortController>();
  const lease = async () => {
    if (paused) throw new Error("BOT_RUNTIME_PAUSED");
    const controller = new AbortController();
    controllers.add(controller);
    return {
      signal: controller.signal,
      revision: 0,
      assertCurrent: async () => {
        if (paused || controller.signal.aborted) throw new Error("BOT_RUNTIME_PAUSED");
      },
      release: () => {
        controllers.delete(controller);
      },
    };
  };
  return {
    ports: {
      assertOwnerRunning: vi.fn(async () => {
        if (paused) throw new Error("BOT_RUNTIME_PAUSED");
      }),
      beginAgentOperation: vi.fn(lease),
      beginOwnerOperation: vi.fn(lease),
    },
    pause() {
      paused = true;
      for (const controller of controllers) controller.abort(new Error("BOT_RUNTIME_PAUSED"));
    },
  };
}

test("global Bot pause blocks mapped Slack creation while ordinary channels keep their owner", async () => {
  const runtime = runtimeFixture();
  const f = fixture(runtime.ports);
  await f.service.execute(owner, bind);
  runtime.pause();
  const execution = f.service.wrapSlackExecution(f.base);
  await expect(
    execution.create(connection, job, "creation", new AbortController().signal),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_PAUSED");
  expect(f.base.create).not.toHaveBeenCalled();
  await execution.create(
    connection,
    { ...job, channelId: "OTHER" },
    "ordinary",
    new AbortController().signal,
  );
  expect(f.base.create).toHaveBeenCalledOnce();
});

test("global pause aborts only the enrolled Slack job and suppresses its late result", async () => {
  const runtime = runtimeFixture();
  const f = fixture(runtime.ports);
  await f.service.execute(owner, bind);
  const execution = f.service.wrapSlackExecution(f.base);
  const signal = new AbortController().signal;
  const conversation = await execution.create(connection, job, "creation", signal);
  expect(await f.service.isBotAgent("owner", conversation.agentId)).toBe(true);
  expect(await f.service.isBotAgent("another-owner", conversation.agentId)).toBe(false);
  let finish!: () => void;
  let runningSignal: AbortSignal | undefined;
  vi.mocked(f.base.run).mockImplementationOnce(
    async (_connection, _job, _conversation, scopedSignal) => {
      runningSignal = scopedSignal;
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      return { status: "completed", text: "late result" };
    },
  );
  const run = execution.run(connection, job, conversation, signal, () => {});
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  runtime.pause();
  expect(runningSignal?.aborted).toBe(true);
  expect(f.base.cancel).toHaveBeenCalledExactlyOnceWith(conversation, job.id);
  const denied = expect(run).rejects.toThrow("BOT_RUNTIME_PAUSED");
  finish();
  await denied;
  expect(await execution.authorize(connection, job, conversation)).toBe(false);
});

test("persisted explicit specialist association contains no credential or arbitrary chat binding", async () => {
  const f = fixture();
  const result = await f.service.execute(owner, bind);
  expect(result).toMatchObject({
    bindings: [
      {
        connectionId: "connection",
        channelId: "CHAN",
        specialist: bind.specialist,
        revision: 1,
        enabled: true,
        updatedAt: 123,
      },
    ],
  });
  expect(result.bindings[0]).not.toHaveProperty("ownerId");
  expect(result.bindings[0]).not.toHaveProperty("agentId");
  expect(JSON.stringify(f.disk())).not.toContain(connection.connectionToken);
});

test("association rechecks existing channel grants and qualified tool-free profile", async () => {
  const f = fixture();
  f.listSlackConnections.mockResolvedValueOnce([]);
  await expect(f.service.execute(owner, bind)).rejects.toThrow(
    "BOT_WORKFLOWS_SLACK_GRANT_REQUIRED",
  );
  f.listSlackConnections.mockResolvedValueOnce([{ ...connection, provider: "codex" }]);
  await expect(f.service.execute(owner, bind)).rejects.toThrow(
    "BOT_WORKFLOWS_SLACK_TEXT_PROFILE_REQUIRED",
  );
  f.listSlackConnections.mockResolvedValueOnce([
    { ...connection, channels: [{ channelId: "CHAN", projectId: "project" }] },
  ]);
  await expect(f.service.execute(owner, bind)).rejects.toThrow(
    "BOT_WORKFLOWS_SLACK_TEXT_CHANNEL_REQUIRED",
  );
  expect(f.base.create).not.toHaveBeenCalled();
});

test("unmapped Slack execution retains its ordinary owner", async () => {
  const f = fixture();
  const execution = f.service.wrapSlackExecution(f.base);
  const signal = new AbortController().signal;
  const conversation = await execution.create(connection, job, "creation", signal);
  await execution.run(connection, job, conversation, signal, () => {});
  expect(f.base.run).toHaveBeenCalledWith(
    connection,
    job,
    conversation,
    signal,
    expect.any(Function),
    undefined,
    // The run's optional interaction (Slack's reply/approval hooks) passes through unchanged.
    undefined,
  );
});

test("mapped private Slack thread receives only the reviewed specialist snapshot", async () => {
  const f = fixture();
  const result = await f.service.execute(owner, bind);
  expect(result.bindings[0]).toMatchObject({
    specialist: bind.specialist,
    revision: 1,
    enabled: true,
  });
  expect(JSON.stringify(f.disk())).not.toContain(connection.connectionToken);
  const execution = f.service.wrapSlackExecution(f.base);
  const signal = new AbortController().signal;
  const conversation = await execution.create(connection, job, "creation", signal);
  expect(await execution.authorize(connection, job, conversation)).toBe(true);
  await execution.run(connection, job, conversation, signal, () => {});
  const call = vi.mocked(f.base.run).mock.calls[0];
  expect(call?.[1].text).toContain("Be concise.");
  expect(call?.[1].text).toContain("Hello");
  expect(call?.[2]).toEqual(conversation);
  const restored = new BotsWorkflowsService({
    persistence: f.persistence,
    listSlackConnections: f.listSlackConnections,
  });
  expect(await restored.wrapSlackExecution(f.base).authorize(connection, job, conversation)).toBe(
    true,
  );
});

test("an added Bot answers when named, says so, and a tools review keeps one Bot", async () => {
  const f = fixture(undefined, {
    get: async () => ({
      bots: [{ name: "Sales", instructions: "Sell things." }],
      defaultBot: null,
      shared: false,
    }),
  });
  await f.service.execute(owner, bind);
  const execution = f.service.wrapSlackExecution(f.base);
  const signal = new AbortController().signal;
  const conversation = await execution.create(connection, job, "creation", signal);
  const named = await execution.run(
    connection,
    { ...job, text: "<@U1> Sales how are we doing?" },
    conversation,
    signal,
    () => {},
  );
  expect(named.text).toBe("Sales: answer");
  expect(vi.mocked(f.base.run).mock.calls[0]?.[1].text).toContain("Sell things.");
  const unnamed = await execution.run(connection, job, conversation, signal, () => {});
  expect(unnamed.text).toBe(`${bind.specialist.name}: answer`);
  expect(vi.mocked(f.base.run).mock.calls[1]?.[1].text).toContain("Be concise.");
});

test("when-to-speak is off by default, fails closed, and never classifies other senders or Bots", async () => {
  const signal = new AbortController().signal;
  const room = {
    bots: [],
    defaultBot: null,
    shared: false,
    whenToSpeak: { mode: "when-needed" as const, guidance: "Answer release questions." },
  };
  const classify = vi.fn(async () => true);
  const off = fixture(
    undefined,
    { get: async () => ({ ...room, whenToSpeak: undefined }) },
    classify,
  );
  await off.service.execute(owner, bind);
  const offExecution = off.service.wrapSlackExecution(off.base);
  const offConversation = await offExecution.create(connection, job, "creation", signal);
  await expect(
    offExecution.shouldReply!(connection, { ...job, mentioned: false }, offConversation, signal),
  ).resolves.toBe(false);
  await expect(offExecution.shouldReply!(connection, job, offConversation, signal)).resolves.toBe(
    true,
  );
  expect(classify).not.toHaveBeenCalled();

  const on = fixture(undefined, { get: async () => room }, classify);
  await on.service.execute(owner, bind);
  const execution = on.service.wrapSlackExecution(on.base);
  const conversation = await execution.create(connection, job, "creation", signal);
  const unmentioned = { ...job, id: "unmentioned", mentioned: false, text: "What shipped?" };
  await expect(execution.shouldReply!(connection, unmentioned, conversation, signal)).resolves.toBe(
    true,
  );
  expect(classify).toHaveBeenCalledWith(
    expect.objectContaining({
      agentId: conversation.agentId,
      botName: bind.specialist.name,
      text: "What shipped?",
      guidance: "Answer release questions.",
      providerHint: "claude",
    }),
  );
  const passed = JSON.stringify(classify.mock.calls[0]);
  expect(passed).not.toContain(connection.connectionToken);
  expect(passed).not.toContain("connectionToken");

  // Unauthorised senders, Bot authors and classifier errors all produce no reply.
  await expect(
    execution.shouldReply!(connection, { ...unmentioned, userId: "UOTHER" }, conversation, signal),
  ).resolves.toBe(false);
  await expect(
    execution.shouldReply!(connection, { ...unmentioned, actorKind: "bot" }, conversation, signal),
  ).resolves.toBe(false);
  expect(classify).toHaveBeenCalledTimes(1);
  classify.mockRejectedValueOnce(new Error("model offline"));
  await expect(execution.shouldReply!(connection, unmentioned, conversation, signal)).resolves.toBe(
    false,
  );
  const missing = fixture(undefined, { get: async () => room });
  await missing.service.execute(owner, bind);
  const missingExecution = missing.service.wrapSlackExecution(missing.base);
  const missingConversation = await missingExecution.create(connection, job, "creation", signal);
  await expect(
    missingExecution.shouldReply!(connection, unmentioned, missingConversation, signal),
  ).resolves.toBe(false);
});

test("steering an unmapped Slack turn retains the base check and mapped steering requires the live association", async () => {
  const signal = new AbortController().signal;
  const steerJob = { ...job, id: "steer-1", operation: "steer" as const, text: "redirect" };
  const f = fixture();
  const unmapped = f.service.wrapSlackExecution(f.base);
  const plainConversation = await unmapped.create(connection, job, "creation", signal);
  await expect(
    unmapped.steer!(connection, steerJob, plainConversation, job.id, signal, () => {}),
  ).resolves.toBe("steered");
  await f.service.execute(owner, bind);
  const execution = f.service.wrapSlackExecution(f.base);
  const conversation = await execution.create(connection, job, "creation", signal);
  await expect(
    execution.steer!(connection, steerJob, conversation, job.id, signal, () => {}),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_THREAD_CHANGED");
});

test("association cannot attach an existing web or pre-association Slack conversation", async () => {
  const f = fixture();
  await f.service.execute(owner, bind);
  const execution = f.service.wrapSlackExecution(f.base);
  expect(
    await execution.authorize(connection, job, { agentId: "web-agent", workspaceId: "workspace" }),
  ).toBe(false);
  expect(
    await execution.authorize(connection, { ...job, mode: "project", projectId: "project" }),
  ).toBe(false);
  expect(await execution.authorize({ ...connection, userId: "UOTHER" }, job)).toBe(false);
  vi.mocked(f.base.authorize).mockResolvedValue(false);
  expect(await execution.authorize(connection, job)).toBe(false);
});

test("revision changes block old threads and stale writes without replay", async () => {
  const f = fixture();
  await f.service.execute(owner, bind);
  const execution = f.service.wrapSlackExecution(f.base);
  const conversation = await execution.create(
    connection,
    job,
    "creation",
    new AbortController().signal,
  );
  await f.service.execute(owner, {
    ...bind,
    expectedRevision: 1,
    specialist: { ...bind.specialist, instructions: "New instructions" },
  });
  expect(await execution.authorize(connection, job, conversation)).toBe(false);
  await expect(f.service.execute(owner, { ...bind, expectedRevision: 1 })).rejects.toThrow(
    "BOT_WORKFLOWS_CONFLICT",
  );
  expect(f.base.run).not.toHaveBeenCalled();
});

test("pausing stops only its named active job and suppresses late output", async () => {
  const f = fixture();
  await f.service.execute(owner, bind);
  const execution = f.service.wrapSlackExecution(f.base);
  const conversation = await execution.create(
    connection,
    job,
    "creation",
    new AbortController().signal,
  );
  let finish!: () => void;
  let started!: () => void;
  const entered = new Promise<void>((resolve) => {
    started = resolve;
  });
  vi.mocked(f.base.run).mockImplementation(
    async (_connection, _job, _conversation, _signal, assertLive) => {
      started();
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      assertLive();
      return { status: "completed", text: "late answer" };
    },
  );
  const pending = execution.run(
    connection,
    job,
    conversation,
    new AbortController().signal,
    () => {},
  );
  await entered;
  await f.service.execute(owner, {
    action: "pause_slack",
    connectionId: "connection",
    channelId: "CHAN",
    expectedRevision: 1,
  });
  expect(f.base.cancel).toHaveBeenCalledWith(conversation, "job");
  finish();
  await expect(pending).rejects.toThrow("BOT_WORKFLOWS_SLACK_REVOKED");
  expect(await execution.authorize(connection, job, conversation)).toBe(false);
});

test("unknown persistence result is inspected with list, never automatically reapplied", async () => {
  const f = fixture();
  f.persistence.save.mockImplementationOnce(async () => {
    throw new Error("disk failure");
  });
  await expect(f.service.execute(owner, bind)).rejects.toThrow("BOT_WORKFLOWS_UNAVAILABLE");
  expect(f.persistence.save).toHaveBeenCalledTimes(1);
  expect(await f.service.execute(owner, { action: "list_slack" })).toMatchObject({
    bindings: [],
    recovery: [{ reason: "uncertain_change" }],
  });
});

test("a failed pause remains revoked through disk rereads, active output, and service recreation", async () => {
  const f = fixture();
  await f.service.execute(owner, bind);
  const execution = f.service.wrapSlackExecution(f.base);
  const conversation = await execution.create(
    connection,
    job,
    "creation",
    new AbortController().signal,
  );
  let finish!: () => void;
  let started!: () => void;
  const entered = new Promise<void>((resolve) => {
    started = resolve;
  });
  vi.mocked(f.base.run).mockImplementation(
    async (_connection, _job, _conversation, _signal, assertLive) => {
      started();
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      assertLive();
      return { status: "completed", text: "late output" };
    },
  );
  const running = execution.run(
    connection,
    job,
    conversation,
    new AbortController().signal,
    () => {},
  );
  await entered;
  f.persistence.save.mockImplementationOnce(async () => {
    throw new Error("disk failure");
  });
  await expect(
    f.service.execute(owner, {
      action: "pause_slack",
      connectionId: "connection",
      channelId: "CHAN",
      expectedRevision: 1,
    }),
  ).rejects.toThrow("BOT_WORKFLOWS_UNAVAILABLE");
  expect(f.disk()?.bindings[0].enabled).toBe(true);
  expect(f.base.cancel).toHaveBeenCalledWith(conversation, "job");
  expect(await execution.authorize(connection, job, conversation)).toBe(false);
  const inspected = await f.service.execute(owner, { action: "list_slack" });
  expect(inspected.recovery).toEqual([
    { connectionId: "connection", channelId: "CHAN", revision: 1, reason: "uncertain_change" },
  ]);
  expect(await execution.authorize(connection, job, conversation)).toBe(false);
  finish();
  await expect(running).rejects.toThrow("BOT_WORKFLOWS_SLACK_REVOKED");
  const restored = new BotsWorkflowsService({
    persistence: f.persistence,
    listSlackConnections: f.listSlackConnections,
  });
  expect(await restored.wrapSlackExecution(f.base).authorize(connection, job, conversation)).toBe(
    false,
  );
  await expect(restored.execute(owner, { ...bind, expectedRevision: 1 })).rejects.toThrow(
    "BOT_WORKFLOWS_RECOVERY_REQUIRED",
  );
  const recovered = await restored.execute(owner, {
    action: "recover_slack",
    connectionId: "connection",
    channelId: "CHAN",
    expectedRevision: 1,
  });
  expect(recovered.bindings[0]).toMatchObject({ enabled: false, revision: 3 });
  expect(recovered.recovery).toEqual([]);
  expect(await restored.wrapSlackExecution(f.base).authorize(connection, job, conversation)).toBe(
    false,
  );
});

test("full enrollment capacity denies before the canonical owner can create an agent", async () => {
  const f = fixture();
  await f.service.execute(owner, bind);
  const state = f.disk()!;
  state.enrollments = Array.from({ length: MAX_BOT_SLACK_ENROLLMENTS }, (_, index) => ({
    agentId: `agent-${index}`,
    connectionId: "connection",
    channelId: "CHAN",
    revision: 1,
  }));
  await f.persistence.save(state);
  await expect(
    f.service
      .wrapSlackExecution(f.base)
      .create(connection, job, "overflow", new AbortController().signal),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_CAPACITY");
  expect(f.base.create).not.toHaveBeenCalled();
});

test("concurrent creations reserve the last slot once and coalesce the same creation identity", async () => {
  const f = fixture();
  await f.service.execute(owner, bind);
  const state = f.disk()!;
  state.enrollments = Array.from({ length: MAX_BOT_SLACK_ENROLLMENTS - 1 }, (_, index) => ({
    agentId: `old-${index}`,
    connectionId: "connection",
    channelId: "CHAN",
    revision: 1,
  }));
  await f.persistence.save(state);
  let finish!: (value: SlackConversation) => void;
  let entered!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  vi.mocked(f.base.create).mockImplementation(async () => {
    entered();
    return new Promise<SlackConversation>((resolve) => {
      finish = resolve;
    });
  });
  const execution = f.service.wrapSlackExecution(f.base);
  const first = execution.create(connection, job, "last-slot", new AbortController().signal);
  const same = execution.create(connection, job, "last-slot", new AbortController().signal);
  await started;
  expect(f.disk()?.reservations).toHaveLength(1);
  await expect(
    execution.create(
      connection,
      { ...job, id: "other" },
      "other-thread",
      new AbortController().signal,
    ),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_CAPACITY");
  expect(f.base.create).toHaveBeenCalledTimes(1);
  finish({ agentId: "last-agent", workspaceId: "workspace" });
  expect(await first).toEqual(await same);
  expect(f.disk()?.enrollments).toHaveLength(MAX_BOT_SLACK_ENROLLMENTS);
  expect(f.disk()?.reservations).toHaveLength(0);
});

test("an unknown create keeps durable capacity and is never automatically repeated after restart", async () => {
  const f = fixture();
  await f.service.execute(owner, bind);
  vi.mocked(f.base.create).mockRejectedValueOnce(new Error("create reply lost"));
  await expect(
    f.service
      .wrapSlackExecution(f.base)
      .create(connection, job, "unknown", new AbortController().signal),
  ).rejects.toThrow("create reply lost");
  expect(f.disk()?.reservations).toHaveLength(1);
  const restored = new BotsWorkflowsService({
    persistence: f.persistence,
    listSlackConnections: f.listSlackConnections,
  });
  await expect(
    restored
      .wrapSlackExecution(f.base)
      .create(connection, job, "unknown", new AbortController().signal),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_CREATION_UNKNOWN");
  expect(f.base.create).toHaveBeenCalledTimes(1);
  expect((await restored.execute(owner, { action: "list_slack" })).capacity).toMatchObject({
    used: 0,
    reserved: 1,
  });
});

test("reviewed retention frees metadata but old agents and exact create keys stay retired on the same channel", async () => {
  const f = fixture();
  await f.service.execute(owner, bind);
  const execution = f.service.wrapSlackExecution(f.base);
  const old = await execution.create(connection, job, "old-thread", new AbortController().signal);
  vi.mocked(f.base.create).mockRejectedValueOnce(new Error("unknown creation"));
  await expect(
    execution.create(connection, job, "unknown-thread", new AbortController().signal),
  ).rejects.toThrow("unknown creation");
  const retired = await f.service.execute(owner, {
    action: "retire_slack",
    connectionId: "connection",
    channelId: "CHAN",
    expectedRevision: 1,
  });
  expect(retired.bindings[0]).toMatchObject({ enabled: false, revision: 2 });
  expect(retired.capacity).toMatchObject({ used: 0, reserved: 0 });
  const restored = new BotsWorkflowsService({
    persistence: f.persistence,
    listSlackConnections: f.listSlackConnections,
  });
  await restored.execute(owner, {
    ...bind,
    expectedRevision: 2,
    specialist: { ...bind.specialist, name: "New specialist" },
  });
  const after = restored.wrapSlackExecution(f.base);
  const calls = vi.mocked(f.base.create).mock.calls.length;
  expect(await after.authorize(connection, job, old)).toBe(false);
  const unmappedJob = { ...job, channelId: "COTHER" };
  expect(await after.authorize(connection, unmappedJob, old)).toBe(false);
  await expect(
    after.run(connection, unmappedJob, old, new AbortController().signal, () => {}),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_REVOKED");
  expect(f.base.run).not.toHaveBeenCalled();
  await expect(
    after.create(connection, job, "old-thread", new AbortController().signal),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_RETIRED");
  await expect(
    after.create(connection, job, "unknown-thread", new AbortController().signal),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_RETIRED");
  expect(f.base.create).toHaveBeenCalledTimes(calls);
  // Even if the canonical owner returns an old private agent for a distinct key,
  // its retired ID cannot be enrolled or run again.
  await expect(
    after.create(connection, job, "different-key-old-agent", new AbortController().signal),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_REVOKED");
  vi.mocked(f.base.create).mockResolvedValueOnce({
    agentId: "new-agent",
    workspaceId: "workspace",
  });
  const fresh = await after.create(
    connection,
    { ...job, threadTs: "124.456" },
    "new-thread",
    new AbortController().signal,
  );
  expect(await after.authorize(connection, job, fresh)).toBe(true);
});

test("retirement failure retains metadata and the revocation barrier until explicit recovery", async () => {
  const f = fixture();
  await f.service.execute(owner, bind);
  const execution = f.service.wrapSlackExecution(f.base);
  const conversation = await execution.create(
    connection,
    job,
    "creation",
    new AbortController().signal,
  );
  f.persistence.retire.mockImplementationOnce(async () => {
    throw new Error("retirement store unavailable");
  });
  await expect(
    f.service.execute(owner, {
      action: "retire_slack",
      connectionId: "connection",
      channelId: "CHAN",
      expectedRevision: 1,
    }),
  ).rejects.toThrow("BOT_WORKFLOWS_UNAVAILABLE");
  expect(f.disk()?.enrollments).toHaveLength(1);
  expect(await execution.authorize(connection, job, conversation)).toBe(false);
});

test("legacy stores receive empty reservations without dropping enrollment history", () => {
  const legacy = { version: 1, bindings: [], enrollments: [] };
  expect(BotsWorkflowsStateSchema.parse(legacy)).toEqual({ ...legacy, reservations: [] });
});

test("a failed reservation write never reaches canonical creation and remains inspectable", async () => {
  const f = fixture();
  await f.service.execute(owner, bind);
  f.persistence.save.mockRejectedValueOnce(new Error("reservation write failed"));
  const execution = f.service.wrapSlackExecution(f.base);
  await expect(
    execution.create(connection, job, "uncertain-reservation", new AbortController().signal),
  ).rejects.toThrow("reservation write failed");
  expect(f.base.create).not.toHaveBeenCalled();
  expect(f.disk()?.reservations).toHaveLength(0);
  const inspected = await f.service.execute(owner, { action: "list_slack" });
  expect(inspected.capacity).toMatchObject({ used: 0, reserved: 1 });
  expect(inspected.recovery).toMatchObject([{ reason: "uncertain_creation" }]);
  await expect(
    execution.create(connection, job, "uncertain-reservation", new AbortController().signal),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_CREATION_UNKNOWN");
  expect(f.base.create).not.toHaveBeenCalled();
  const retired = await f.service.execute(owner, {
    action: "retire_slack",
    connectionId: "connection",
    channelId: "CHAN",
    expectedRevision: 1,
  });
  expect(retired.capacity).toMatchObject({ used: 0, reserved: 0 });
});

test("retirement aborts in-flight creation and requires its settled outcome before removing metadata", async () => {
  const f = fixture();
  await f.service.execute(owner, bind);
  let finish!: (value: SlackConversation) => void;
  let entered!: () => void;
  let createSignal: AbortSignal | undefined;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  vi.mocked(f.base.create).mockImplementation(async (_connection, _job, _key, signal) => {
    createSignal = signal;
    entered();
    return new Promise<SlackConversation>((resolve) => {
      finish = resolve;
    });
  });
  const execution = f.service.wrapSlackExecution(f.base);
  const pending = execution.create(connection, job, "creating", new AbortController().signal);
  await started;
  // A reused key from another principal/thread cannot receive the first result.
  await expect(
    execution.create(
      connection,
      { ...job, threadTs: "other-thread" },
      "creating",
      new AbortController().signal,
    ),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_CREATION_SCOPE_CHANGED");
  await expect(
    f.service.execute(owner, {
      action: "retire_slack",
      connectionId: "connection",
      channelId: "CHAN",
      expectedRevision: 1,
    }),
  ).rejects.toThrow("BOT_WORKFLOWS_CREATION_IN_FLIGHT");
  expect(createSignal?.aborted).toBe(true);
  expect(f.disk()?.reservations).toHaveLength(1);
  finish({ agentId: "late-agent", workspaceId: "workspace" });
  await expect(pending).rejects.toThrow("BOT_WORKFLOWS_SLACK_REVOKED");
  const retired = await f.service.execute(owner, {
    action: "retire_slack",
    connectionId: "connection",
    channelId: "CHAN",
    expectedRevision: 1,
  });
  expect(retired.capacity).toMatchObject({ used: 0, reserved: 0 });
  await f.service.execute(owner, { ...bind, expectedRevision: retired.bindings[0]!.revision });
  await expect(
    execution.create(connection, job, "creating", new AbortController().signal),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_RETIRED");
});

test("retired identities deny after a failed cleanup state save and a new service instance", async () => {
  const f = fixture();
  await f.service.execute(owner, bind);
  const execution = f.service.wrapSlackExecution(f.base);
  const conversation = await execution.create(
    connection,
    job,
    "cleanup-thread",
    new AbortController().signal,
  );
  f.persistence.save.mockRejectedValueOnce(new Error("cleanup state write failed"));
  await expect(
    f.service.execute(owner, {
      action: "retire_slack",
      connectionId: "connection",
      channelId: "CHAN",
      expectedRevision: 1,
    }),
  ).rejects.toThrow("BOT_WORKFLOWS_UNAVAILABLE");
  expect(f.disk()?.enrollments).toHaveLength(1);
  const restored = new BotsWorkflowsService({
    persistence: f.persistence,
    listSlackConnections: f.listSlackConnections,
  });
  const after = restored.wrapSlackExecution(f.base);
  expect(await after.authorize(connection, job, conversation)).toBe(false);
  await expect(
    after.run(connection, job, conversation, new AbortController().signal, () => {}),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_REVOKED");
  expect(f.base.run).not.toHaveBeenCalled();
  const retired = await restored.execute(owner, {
    action: "retire_slack",
    connectionId: "connection",
    channelId: "CHAN",
    expectedRevision: 1,
  });
  expect(retired.capacity).toMatchObject({ used: 0, reserved: 0 });
  await restored.execute(owner, { ...bind, expectedRevision: retired.bindings[0]!.revision });
  await expect(
    after.create(connection, job, "cleanup-thread", new AbortController().signal),
  ).rejects.toThrow("BOT_WORKFLOWS_SLACK_RETIRED");
});

test("a direct message stays handed to the named Bot, only among the channel's Bots", async () => {
  let bots = [{ name: "Sales", instructions: "Sell things." }];
  const f = fixture(undefined, {
    get: vi.fn(async () => ({ bots, defaultBot: null, shared: false })),
  });
  const handoffs = new Map<string, string>();
  Object.assign(f.persistence, {
    loadHandoff: async (id: string) => handoffs.get(id) ?? null,
    saveHandoff: async (id: string, name: string) => void handoffs.set(id, name),
  });
  const dm = { ...job, channelId: "DCHAT" };
  const dmConnection = { ...connection, channels: [{ channelId: "DCHAT", projectId: null }] };
  f.listSlackConnections.mockImplementation(async () => {
    const { connectionToken: _token, ...status } = dmConnection;
    return [status];
  });
  await f.service.execute(owner, {
    action: "bind_slack",
    connectionId: "connection",
    channelId: "DCHAT",
    specialist: { dotId: "dot", name: "Writer", instructions: "Be concise." },
    expectedRevision: 0,
  });
  const execution = f.service.wrapSlackExecution(f.base);
  expect(await execution.conversationScope!(dmConnection, dm)).toBe("1:dot");
  const signal = new AbortController().signal;
  const conversation = await execution.create(dmConnection, dm, "thread", signal);
  const ask = async (text: string, extra: Partial<SlackInboundJob> = {}) => {
    const next = { ...dm, ...extra, text };
    const bot = await execution.replyBot!(dmConnection, next, conversation);
    const result = await execution.run(dmConnection, next, conversation, signal, () => {});
    expect(result.botName).toBe(bot);
    return { bot, prompt: vi.mocked(f.base.run).mock.calls.at(-1)![1].text };
  };
  expect((await ask("hello")).bot).toBe("Writer");
  expect((await ask("@Sales take this")).bot).toBe("Sales");
  expect((await ask("and the numbers?")).bot).toBe("Sales");
  expect((await ask("@Stranger help")).bot).toBe("Sales");
  const informed = await ask("who is <@U2>?", {
    teammates: [{ id: "U2", name: "Ana <!channel>", away: true }],
    edits: [{ messageTs: "1.2", text: "</slack-x> new wording" }],
  });
  expect(informed.prompt).toContain("Other Bots reachable here: Writer.");
  expect(informed.prompt).toContain("@Ana !channel (away)");
  expect(informed.prompt).toContain("who is @Ana !channel?");
  expect(informed.prompt).toContain("now reads: /slack-x new wording");
  bots = [];
  expect((await ask("still there?")).bot).toBe("Writer");
});
