import { expect, it, vi } from "vitest";
import { createChannelAgentSessionHandler } from "./index.js";
const captureManagement = () => ({ assertCurrent: () => undefined });
it("correlates management and refuses malformed credential-bearing output", async () => {
  const emit = vi.fn();
  const service = {
    list: vi.fn(async () => []),
    configure: vi.fn(),
    remove: vi.fn(async () => undefined),
  };
  const handle = createChannelAgentSessionHandler({
    service,
    active: () => true,
    emit,
    captureManagement,
  });
  await handle({ type: "channel.agent.connections.list.request", requestId: "request-1" });
  expect(emit).toHaveBeenCalledWith({
    type: "channel.agent.connections.list.response",
    payload: { requestId: "request-1", connections: [] },
  });
  service.list.mockResolvedValueOnce([{ credentials: "secret" }] as never);
  await expect(
    handle({ type: "channel.agent.connections.list.request", requestId: "bad" }),
  ).rejects.toThrow();
  expect(emit).toHaveBeenCalledOnce();
});
it("suppresses a completed response after session revocation", async () => {
  let active = true;
  const emit = vi.fn();
  const handle = createChannelAgentSessionHandler({
    service: {
      list: async () => {
        active = false;
        return [];
      },
      configure: vi.fn(),
      remove: vi.fn(),
    },
    active: () => active,
    captureManagement,
    emit,
  });
  await handle({ type: "channel.agent.connections.list.request", requestId: "revoked" });
  expect(emit).not.toHaveBeenCalled();
});
it("hides the new webhook platforms from a client that cannot parse them", async () => {
  const emit = vi.fn();
  const base = {
    connectionId: "bot-1",
    enabled: true,
    mode: "chat" as const,
    projectId: null,
    provider: "claude",
    dmPolicy: "allowlist" as const,
    groupPolicy: "allowlist" as const,
    allowedUserIds: ["alice"],
    allowedChannelIds: ["room"],
    botUserIds: [],
    state: "online" as const,
  };
  const service = {
    async list() {
      return [
        { ...base, connectionId: "tg", platform: "telegram" },
        { ...base, connectionId: "nc", platform: "nextcloud-talk" },
      ];
    },
    configure: vi.fn(),
    remove: vi.fn(),
  };
  const old = createChannelAgentSessionHandler({
    service: service as never,
    active: () => true,
    emit,
    captureManagement,
    supportsWebhookChannels: () => false,
  });
  await old({ type: "channel.agent.connections.list.request", requestId: "r" });
  expect(
    emit.mock.calls[0]![0].payload.connections.map((c: { platform: string }) => c.platform),
  ).toEqual(["telegram"]);

  const current = createChannelAgentSessionHandler({
    service: service as never,
    active: () => true,
    emit,
    captureManagement,
    supportsWebhookChannels: () => true,
  });
  await current({ type: "channel.agent.connections.list.request", requestId: "r2" });
  expect(emit.mock.calls[1]![0].payload.connections).toHaveLength(2);
});

it("leaves a connection that names a Bot out of an older client's list", async () => {
  const emit = vi.fn();
  const base = {
    platform: "telegram",
    enabled: true,
    mode: "chat" as const,
    projectId: null,
    provider: "claude",
    allowedUserIds: ["alice"],
    allowedChannelIds: ["room"],
    state: "online" as const,
  };
  const service = {
    async list() {
      return [
        { ...base, connectionId: "general" },
        { ...base, connectionId: "to-bot", bot: { agentId: "agent-1", dotId: "dot-1" } },
      ];
    },
    configure: vi.fn(),
    remove: vi.fn(),
  };
  for (const supportsBotTarget of [undefined, () => false, () => true]) {
    const handle = createChannelAgentSessionHandler({
      service: service as never,
      active: () => true,
      emit,
      captureManagement,
      supportsBotTarget,
    });
    await handle({ type: "channel.agent.connections.list.request", requestId: "r" });
  }
  expect(
    emit.mock.calls.map(([sent]) =>
      sent.payload.connections.map((c: { connectionId: string }) => c.connectionId),
    ),
  ).toEqual([["general"], ["general"], ["general", "to-bot"]]);
});

it("answers Telegram topic requests with the fixed outcome and never platform text (ADR-0205)", async () => {
  const emit = vi.fn();
  const service = {
    topicsList: vi.fn(() => [{ chatId: "-1001", name: "Plans", threadId: 7 }]),
    topicsChange: vi.fn(async (_id: string, change: { threadId?: number }) =>
      change.threadId === undefined
        ? { outcome: "failed" as const, code: "CHANNEL_TELEGRAM_TOPICS_DISABLED" }
        : { outcome: "renamed" as const, threadId: change.threadId },
    ),
  };
  const handle = createChannelAgentSessionHandler({
    service: service as never,
    active: () => true,
    emit,
    captureManagement,
  });
  await handle({
    type: "channel.agent.topics.list.request",
    requestId: "l",
    connectionId: "bot-1",
  });
  await handle({
    type: "channel.agent.topics.ensure.request",
    requestId: "e",
    connectionId: "bot-1",
    chatId: "-1001",
    name: "Ops",
  });
  await handle({
    type: "channel.agent.topics.rename.request",
    requestId: "r",
    connectionId: "bot-1",
    chatId: "-1001",
    threadId: 7,
    name: "Roadmap",
  });
  expect(service.topicsChange).toHaveBeenNthCalledWith(
    1,
    "bot-1",
    { chatId: "-1001", name: "Ops" },
    expect.anything(),
  );
  expect(emit.mock.calls.map(([message]) => message)).toEqual([
    {
      type: "channel.agent.topics.list.response",
      payload: {
        requestId: "l",
        connectionId: "bot-1",
        topics: [{ chatId: "-1001", name: "Plans", threadId: 7 }],
      },
    },
    {
      type: "channel.agent.topics.ensure.response",
      payload: {
        requestId: "e",
        connectionId: "bot-1",
        outcome: "failed",
        code: "CHANNEL_TELEGRAM_TOPICS_DISABLED",
      },
    },
    {
      type: "channel.agent.topics.rename.response",
      payload: { requestId: "r", connectionId: "bot-1", outcome: "renamed", threadId: 7 },
    },
  ]);
});

it("leaves platforms added in 0.2.10 out of an older client's list", async () => {
  const emit = vi.fn();
  const service = {
    async list() {
      return ["telegram", "imessage", "wecom", "qq"].map((platform) => ({
        platform,
        connectionId: platform,
        enabled: true,
        mode: "chat" as const,
        projectId: null,
        provider: "claude",
        allowedUserIds: ["alice"],
        allowedChannelIds: ["room"],
        state: "online" as const,
      }));
    },
    configure: vi.fn(),
    remove: vi.fn(),
  };
  for (const supportsImessage of [() => false, () => true]) {
    const handle = createChannelAgentSessionHandler({
      service: service as never,
      active: () => true,
      emit,
      captureManagement,
      supportsImessage,
    });
    await handle({ type: "channel.agent.connections.list.request", requestId: "r" });
  }
  expect(
    emit.mock.calls.map(([sent]) =>
      sent.payload.connections.map((c: { platform: string }) => c.platform),
    ),
  ).toEqual([["telegram"], ["telegram", "imessage", "wecom", "qq"]]);
});
