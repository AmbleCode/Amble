import { afterEach, expect, it, vi } from "vitest";
import express from "express";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Chat, Message, Thread } from "chat";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { createChatPlatformTransportFactory, splitReply } from "./index.js";
import { createChannelAgentWebhookRoutes } from "../../features/chat-agents/channel-agent-http/index.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) removeTempDirSync(directory);
});
const config: ChannelAgentConnectionConfig = {
  connectionId: "bot-1",
  platform: "telegram",
  provider: "claude",
  mode: "chat",
  projectId: null,
  allowedUserIds: ["user"],
  allowedChannelIds: ["channel"],
  enabled: true,
  credentials: { platform: "telegram", botToken: "123:synthetic" },
};
function fixture(connection = config, webhook = "", lifetime = new AbortController()) {
  let receive!: (thread: Thread, message: Message, context?: unknown) => Promise<void>;
  let slash!: (event: { raw: unknown }) => Promise<void>;
  let sdkConfig: ConstructorParameters<typeof Chat>[0];
  let adapterConfig: Record<string, unknown>;
  const onMessage = vi.fn(async (_delivery) => undefined);
  const handleWebhook = vi.fn(async (_request: Request) => new Response(null, { status: 202 }));
  const verify = vi.fn(async () => ({ serviceUrl: "https://smba.trafficmanager.net/amer" }));
  const adapter = {
    name: connection.platform === "microsoft-teams" ? "teams" : connection.platform,
    decodeThreadId: () => ({
      chatId: "channel",
      channelId: "channel",
      guildId: "guild",
      conversationId: "channel",
      serviceUrl: "https://smba.trafficmanager.net/amer/",
    }),
    handleWebhook,
    encodeThreadId: (value: unknown) => JSON.stringify(value),
    postChannelMessage: vi.fn(async (_threadId: string, _message: unknown) => undefined),
    parseMessage: (raw: unknown) => raw as Message,
    startGatewayListener: vi.fn(async (options, _duration, signal: AbortSignal) => {
      options.waitUntil(
        new Promise<void>((resolve) =>
          signal.addEventListener("abort", () => resolve(), { once: true }),
        ),
      );
      return new Response("listening");
    }),
  };
  const constructor = vi.fn((value) => {
    adapterConfig = value;
    return adapter;
  });
  const chat = {
    onNewMention: (handler) => {
      receive = handler;
    },
    onSubscribedMessage: () => undefined,
    onDirectMessage: () => undefined,
    onSlashCommand: (name: string, handler: typeof slash) => {
      if (name === "/stop") slash = handler;
    },
    onAction: () => undefined,
    thread: () => thread,
    initialize: vi.fn(async () => undefined),
    shutdown: vi.fn(async () => undefined),
  };
  const directory = createTempDirSync("amble-platform-fixture-", { cleanup: "manual" });
  directories.push(directory);
  const fetchWebhook = vi.fn(async () => Response.json({ ok: true, result: { url: webhook } }));
  const transport = createChatPlatformTransportFactory({
    telegram: constructor as never,
    discord: constructor as never,
    teams: constructor as never,
    verifyTeamsToken: verify,
    fetch: fetchWebhook as typeof fetch,
    createChat: (value) => {
      sdkConfig = value;
      return chat as unknown as Chat;
    },
  })({ connection, directory, signal: lifetime.signal, onMessage });
  const message = {
    id: "event",
    text: "hello",
    author: { userId: "user", isMe: false, isBot: false, isSystem: false },
    metadata: { dateSent: new Date() },
    raw: {},
  } as unknown as Message;
  const thread = {
    id: "thread",
    post: vi.fn(async () => undefined),
    subscribe: vi.fn(async () => undefined),
  } as unknown as Thread;
  return {
    transport,
    lifetime,
    adapter,
    createAdapter: constructor,
    fetchWebhook,
    chat,
    onMessage,
    verify,
    handleWebhook,
    thread,
    message,
    receive: (value = message, context?: unknown) => receive(thread, value, context),
    slash: (value: unknown) => slash({ raw: value }),
    sdkConfig: () => sdkConfig!,
    adapterConfig: () => adapterConfig!,
  };
}
it("explicitly polls without deleting hooks or pending messages and retains host concurrency ownership", async () => {
  const f = fixture();
  await f.transport.start();
  expect(f.adapterConfig()).toMatchObject({
    mode: "polling",
    longPolling: { deleteWebhook: false, dropPendingUpdates: false },
    apiUrl: "https://api.telegram.org",
  });
  expect(f.sdkConfig().concurrency).toBe("concurrent");
  expect(f.sdkConfig().dedupeTtlMs).toBe(0);
  expect(f.transport.status().state).toBe("online");
  await f.receive();
  expect(f.onMessage).toHaveBeenCalledOnce();
  await f.transport.stop();
});
it("preserves an existing Telegram webhook and reports setup instead of connection success", async () => {
  const f = fixture(config, "https://existing.example/webhook");
  await f.transport.start();
  expect(f.transport.status()).toEqual({
    state: "setup_required",
    diagnosticCode: "CHANNEL_TELEGRAM_WEBHOOK_PRESENT",
  });
  expect(f.chat.initialize).not.toHaveBeenCalled();
  await f.transport.stop();
});
it("does not construct a Telegram adapter when stopped during webhook discovery", async () => {
  const f = fixture();
  let entered!: () => void, release!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.fetchWebhook.mockImplementationOnce(async () => {
    entered();
    await held;
    return Response.json({ ok: true, result: { url: "" } });
  });
  const pending = f.transport.start();
  await started;
  await f.transport.stop();
  release();
  await pending;
  expect(f.createAdapter).not.toHaveBeenCalled();
  expect(f.chat.initialize).not.toHaveBeenCalled();
});
it("denies other senders and bot loops before host dispatch and suppresses replies after disposal", async () => {
  const f = fixture();
  await f.transport.start();
  await f.receive({ ...f.message, author: { ...f.message.author, userId: "other" } } as Message);
  await f.receive({ ...f.message, author: { ...f.message.author, isBot: true } } as Message);
  expect(f.onMessage).not.toHaveBeenCalled();
  await f.receive();
  const delivery = f.onMessage.mock.calls[0]![0];
  await delivery.reply("A".repeat(3500), new AbortController().signal);
  expect(
    vi
      .mocked(f.thread.post)
      .mock.calls.map(([message]) => (message as { raw: string }).raw)
      .join(""),
  ).toBe("A".repeat(3500));
  await f.transport.stop();
  await expect(delivery.reply("late", new AbortController().signal)).rejects.toThrow(
    "CHANNEL_GRANT_REVOKED",
  );
});
it("uses direct Discord Gateway and waits for actual readiness, neutralizing mass and user mentions", async () => {
  const f = fixture({
    ...config,
    platform: "discord",
    credentials: { platform: "discord", applicationId: "app", botToken: "synthetic" },
  });
  await f.transport.start();
  expect(f.transport.status().state).toBe("starting");
  expect(f.adapter.startGatewayListener.mock.calls[0]).toHaveLength(3);
  f.adapterConfig().logger.info("Discord Gateway connected");
  expect(f.transport.status().state).toBe("online");
  await f.receive();
  await f.onMessage.mock.calls[0]![0].reply("@everyone <@123> @here", new AbortController().signal);
  expect(f.thread.post).toHaveBeenCalledWith({ raw: "@\u200beveryone <@\u200b123> @\u200bhere" });
  await f.transport.stop();
});
const teams: ChannelAgentConnectionConfig = {
  ...config,
  platform: "microsoft-teams",
  credentials: {
    platform: "microsoft-teams",
    appId: "d2719ba8-bd60-49d4-8095-1721f384cb28",
    tenantId: "1d23567c-4543-4922-9de7-31b61bc63013",
    appPassword: "synthetic",
  },
  publicWebhookUrl: "https://bot.example/api/channel-agent/bot-1",
};
function request(body: string, signal?: AbortSignal) {
  return new Request("https://bot.example/api/channel-agent/bot-1", {
    method: "POST",
    headers: { authorization: "Bearer synthetic" },
    body,
    signal,
  });
}
it("authenticates Teams before body parsing and retains native SDK JWT checks", async () => {
  const f = fixture(teams);
  await f.transport.start();
  expect(f.adapterConfig()).toMatchObject({
    appTenantId: teams.credentials.platform === "microsoft-teams" ? teams.credentials.tenantId : "",
    appType: "SingleTenant",
  });
  expect(f.adapterConfig()).not.toHaveProperty("webhookVerifier");
  f.verify.mockRejectedValueOnce(new Error("bad token"));
  expect((await f.transport.handleWebhook!(request("not json"))).status).toBe(401);
  expect(f.handleWebhook).not.toHaveBeenCalled();
  const activity = {
    channelId: "msteams",
    channelData: { tenant: { id: "1d23567c-4543-4922-9de7-31b61bc63013" } },
    serviceUrl: "https://smba.trafficmanager.net/amer/",
  };
  expect(
    (
      await f.transport.handleWebhook!(
        request(JSON.stringify({ ...activity, serviceUrl: "https://evil.example/" })),
      )
    ).status,
  ).toBe(401);
  expect(
    (
      await f.transport.handleWebhook!(
        request(JSON.stringify({ ...activity, channelData: { tenant: { id: "other" } } })),
      )
    ).status,
  ).toBe(403);
  expect((await f.transport.handleWebhook!(request(JSON.stringify(activity)))).status).toBe(202);
  expect(f.handleWebhook).toHaveBeenCalledOnce();
  const dispatched = f.handleWebhook.mock.calls[0]![0];
  expect(dispatched.signal.aborted).toBe(false);
  await f.transport.stop();
  expect(dispatched.signal.aborted).toBe(true);
});
it.each(["stop", "replacement", "request-abort"])(
  "denies Teams SDK dispatch after %s while JWT verification is held",
  async (change) => {
    const f = fixture(teams);
    await f.transport.start();
    let entered!: () => void, release!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    f.verify.mockImplementationOnce(async () => {
      entered();
      await held;
      return { serviceUrl: "https://smba.trafficmanager.net/amer" };
    });
    const timeout = new AbortController();
    const incoming = request(
      JSON.stringify({
        channelId: "msteams",
        channelData: { tenant: { id: "1d23567c-4543-4922-9de7-31b61bc63013" } },
        serviceUrl: "https://smba.trafficmanager.net/amer/",
      }),
      timeout.signal,
    );
    const pending = f.transport.handleWebhook!(incoming);
    await started;
    if (change === "stop") await f.transport.stop();
    if (change === "replacement") f.lifetime.abort();
    if (change === "request-abort") timeout.abort();
    release();
    expect((await pending).status).toBe(401);
    expect(f.handleWebhook).not.toHaveBeenCalled();
    expect(f.onMessage).not.toHaveBeenCalled();
    await f.transport.stop();
  },
);
it("the real HTTP deadline prevents late Teams SDK dispatch after held JWT verification", async () => {
  const f = fixture(teams);
  await f.transport.start();
  let entered!: () => void, release!: () => void, finished!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const completed = new Promise<void>((resolve) => {
    finished = resolve;
  });
  f.verify.mockImplementationOnce(async () => {
    entered();
    await held;
    return { serviceUrl: "https://smba.trafficmanager.net/amer" };
  });
  const app = express();
  app.use(
    "/api/channel-agent",
    createChannelAgentWebhookRoutes(
      () => ({
        async handleWebhook(_id, incoming) {
          try {
            return await f.transport.handleWebhook!(incoming);
          } finally {
            finished();
          }
        },
      }),
      50,
    ),
  );
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const result = fetch(
      `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/channel-agent/bot-1`,
      {
        method: "POST",
        headers: { authorization: "Bearer synthetic" },
        body: JSON.stringify({
          channelId: "msteams",
          channelData: { tenant: { id: "1d23567c-4543-4922-9de7-31b61bc63013" } },
          serviceUrl: "https://smba.trafficmanager.net/amer/",
        }),
      },
    );
    await started;
    expect((await result).status).toBe(408);
    release();
    await completed;
    expect(f.handleWebhook).not.toHaveBeenCalled();
    expect(f.onMessage).not.toHaveBeenCalled();
  } finally {
    release();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await f.transport.stop();
  }
});
it("cancels a stalled Teams body on transport replacement before native SDK dispatch", async () => {
  const f = fixture(teams);
  await f.transport.start();
  let entered!: () => void;
  const reading = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const body = new ReadableStream<Uint8Array>(
    {
      pull() {
        entered();
      },
    },
    { highWaterMark: 0 },
  );
  const incoming = new Request("https://bot.example/api/channel-agent/bot-1", {
    method: "POST",
    headers: { authorization: "Bearer synthetic" },
    body,
    duplex: "half",
  } as RequestInit);
  const pending = f.transport.handleWebhook!(incoming);
  await reading;
  f.lifetime.abort();
  expect((await pending).status).toBe(401);
  expect(f.handleWebhook).not.toHaveBeenCalled();
  await f.transport.stop();
});
it("preserves long replies without breaking Unicode pairs or native limits", () => {
  const text = "🙂".repeat(4000);
  const chunks = splitReply(text);
  expect(chunks.join("")).toBe(text);
  expect(chunks.every((part) => part.length <= 1500 && !part.endsWith("\ud83d"))).toBe(true);
});
it("routes native Telegram /stop commands through the same exact sender and channel admission", async () => {
  const f = fixture();
  await f.transport.start();
  await f.slash({ ...f.message, text: "/stop@ActualBot" });
  expect(f.onMessage).toHaveBeenCalledWith(
    expect.objectContaining({
      message: expect.objectContaining({ text: "/stop", userId: "user", channelId: "channel" }),
    }),
  );
  await f.transport.stop();
});
it("does not confuse SDK context or DM channel arguments with inbound text", async () => {
  const f = fixture();
  await f.transport.start();
  await f.receive(f.message, { isSubscribed: true });
  expect(f.onMessage).toHaveBeenCalledWith(
    expect.objectContaining({ message: expect.objectContaining({ text: "hello" }) }),
  );
  await f.transport.stop();
});

// Restart notices go to the stored home channel; Teams can only address a conversation
// it holds a reference for, learned from a message that passed access control.
it("sends a Teams notice through the conversation reference of an admitted message", async () => {
  const f = fixture({ ...teams, allowedUserIds: ["user"], allowedChannelIds: ["channel"] });
  await f.transport.start();
  const notice = (channelId: string) =>
    f.transport.notify!({ channelId }, "Back online.", AbortSignal.timeout(2_000));
  await expect(notice("channel")).rejects.toThrow("CHANNEL_NOTIFY_UNSUPPORTED");
  await f.receive({
    ...f.message,
    raw: {
      channelData: { tenant: { id: "1d23567c-4543-4922-9de7-31b61bc63013" } },
      conversation: { conversationType: "personal" },
    },
  } as unknown as Message);
  expect(f.onMessage).toHaveBeenCalledOnce();
  await notice("channel");
  expect(f.adapter.postChannelMessage).toHaveBeenCalledWith(
    JSON.stringify({
      conversationId: "channel",
      serviceUrl: "https://smba.trafficmanager.net/amer",
      conversationType: "personal",
    }),
    { raw: "Back online." },
  );
  // A sender who was refused never gives the bot a place to send notices.
  await expect(notice("elsewhere")).rejects.toThrow("CHANNEL_NOTIFY_UNSUPPORTED");
  await f.transport.stop();
});
