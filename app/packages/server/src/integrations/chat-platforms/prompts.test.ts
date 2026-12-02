import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Chat, Message, Thread } from "chat";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { ChannelPromptBroker } from "../../features/chat-agents/channel-prompts/index.js";
import type { ChannelDelivery } from "../../features/chat-agents/channel-agent/index.js";
import { createChatPlatformTransportFactory } from "./index.js";
import { createDiscordInteractionHook, createDiscordPromptSurface } from "./discord-prompts.js";

const CODE = "731942";
const directories: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

const config: ChannelAgentConnectionConfig = {
  connectionId: "bot-1",
  platform: "telegram",
  provider: "claude",
  mode: "project",
  projectId: "p1",
  allowedUserIds: ["user", "user2"],
  allowedChannelIds: ["channel"],
  enabled: true,
  credentials: { platform: "telegram", botToken: "123:synthetic" },
};

function telegramFixture(options: { failDelete?: boolean } = {}) {
  let handleMessage!: (thread: Thread, message: Message) => Promise<void>;
  let handleAction!: (event: unknown) => Promise<void>;
  let adapterConfig: { logger: Record<string, (...args: unknown[]) => void> } | undefined;
  const bot: Array<{ method: string; body: Record<string, unknown> }> = [];
  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const method = String(url).split("/").pop()!;
    if (method === "getWebhookInfo") return Response.json({ ok: true, result: { url: "" } });
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    bot.push({ method, body });
    if (method === "deleteMessage" && options.failDelete)
      return Response.json({ ok: false }, { status: 400 });
    return Response.json({ ok: true, result: { message_id: 500 + bot.length } });
  });
  const adapter = {
    name: "telegram",
    decodeThreadId: () => ({ chatId: "channel" }),
    parseMessage: (raw: unknown) => raw as Message,
  };
  const chat = {
    onNewMention: (handler: typeof handleMessage) => {
      handleMessage = handler;
    },
    onSubscribedMessage: () => undefined,
    onDirectMessage: () => undefined,
    onSlashCommand: () => undefined,
    onAction: (_ids: string[], handler: typeof handleAction) => {
      handleAction = handler;
    },
    thread: () => thread,
    initialize: vi.fn(async () => undefined),
    shutdown: vi.fn(async () => undefined),
  };
  const prompts = new ChannelPromptBroker();
  const onMessage = vi.fn(async (_delivery: ChannelDelivery) => undefined);
  const directory = mkdtempSync(path.join(os.tmpdir(), "amble-prompts-"));
  directories.push(directory);
  const transport = createChatPlatformTransportFactory({
    telegram: ((value: typeof adapterConfig) => {
      adapterConfig = value;
      return adapter;
    }) as never,
    fetch: fetchMock as unknown as typeof fetch,
    createChat: () => chat as unknown as Chat,
  })({
    connection: config,
    directory,
    signal: new AbortController().signal,
    onMessage,
    prompts,
  });
  const posts: string[] = [];
  const thread = {
    id: "thread",
    post: vi.fn(async (message: { raw: string }) => {
      posts.push(message.raw);
    }),
    subscribe: vi.fn(async () => undefined),
  } as unknown as Thread;
  const message = (userId: string, text: string, messageId = 77, replyTo?: number) =>
    ({
      id: `e${messageId}`,
      text,
      author: { userId, isMe: false, isBot: false, isSystem: false },
      metadata: { dateSent: new Date() },
      raw: {
        message_id: messageId,
        ...(replyTo ? { reply_to_message: { message_id: replyTo } } : {}),
      },
    }) as unknown as Message;
  return {
    transport,
    prompts,
    onMessage,
    bot,
    posts,
    thread,
    message,
    adapterConfig: () => adapterConfig!,
    send: (userId: string, text: string, id?: number, replyTo?: number) =>
      handleMessage(thread, message(userId, text, id, replyTo)),
    act: (event: unknown) => handleAction(event),
  };
}

/** Stands in for channel-agent: registers the author-bound turn from the delivery's surface. */
async function openTurn(f: ReturnType<typeof telegramFixture>, consume = async () => true) {
  await f.send("user", "log in please", 1);
  const delivery = f.onMessage.mock.calls.at(-1)![0];
  const end = f.prompts.beginTurn({
    agentId: "agent-1",
    platform: "telegram",
    userId: "user",
    channelId: "channel",
    surface: delivery.prompts!,
  });
  const consumed = vi.fn(consume);
  const status = f.prompts.requestCode({ agentId: "agent-1", label: "Code", consume: consumed });
  await vi.waitFor(() => expect(f.bot.some((call) => call.method === "sendMessage")).toBe(true));
  // Let the surface record the card's message id from the Bot API answer.
  await new Promise((resolve) => setTimeout(resolve, 20));
  const index = f.bot.findIndex((call) => call.method === "sendMessage");
  // The fixture answers a send with message id 500 + the number of Bot API calls so far.
  const cardId = 500 + index + 1;
  return { end, status, consumed, cardId };
}

describe("Telegram one-time code prompts", () => {
  it("sends a ForceReply prompt only on an author-bound turn", async () => {
    const f = telegramFixture();
    await f.transport.start();
    const { end, status } = await openTurn(f);
    const sent = f.bot.find((call) => call.method === "sendMessage")!;
    expect(sent.body).toMatchObject({
      chat_id: "channel",
      reply_markup: { force_reply: true, selective: true },
    });
    end();
    expect(await status).toBe("cancelled");
    await f.transport.stop();
  });

  it("takes the next message from the author as the code: deleted, consumed, never delivered", async () => {
    const f = telegramFixture();
    await f.transport.start();
    const { status, consumed, cardId } = await openTurn(f);
    const before = f.onMessage.mock.calls.length;
    await f.send("user", CODE, 88, cardId);
    expect(await status).toBe("submitted");
    expect(consumed).toHaveBeenCalledExactlyOnceWith(CODE);
    // Not given to the host (so not batched, not receipted, not shown to the agent).
    expect(f.onMessage.mock.calls.length).toBe(before);
    expect(
      f.bot.filter((call) => call.method === "deleteMessage").map((c) => c.body.message_id),
    ).toContain(88);
    expect(JSON.stringify([f.bot, f.posts])).not.toContain(CODE);
    await f.transport.stop();
  });

  it("author mismatch: another allowlisted person's message is not taken as the code", async () => {
    const f = telegramFixture();
    await f.transport.start();
    const { end, consumed } = await openTurn(f);
    const before = f.onMessage.mock.calls.length;
    await f.send("user2", CODE, 90);
    expect(consumed).not.toHaveBeenCalled();
    expect(f.bot.some((call) => call.method === "deleteMessage")).toBe(false);
    expect(f.onMessage.mock.calls.length).toBe(before + 1);
    end();
    await f.transport.stop();
  });

  it("authorises before parsing: a sender outside the allowlist is dropped untouched", async () => {
    const f = telegramFixture();
    await f.transport.start();
    const { end, consumed } = await openTurn(f);
    const before = f.onMessage.mock.calls.length;
    await f.send("stranger", CODE, 91);
    expect(consumed).not.toHaveBeenCalled();
    expect(f.onMessage.mock.calls.length).toBe(before);
    expect(f.bot.some((call) => call.method === "deleteMessage")).toBe(false);
    end();
    await f.transport.stop();
  });

  it("tells the author to delete the message when deletion fails, still without echoing it", async () => {
    const f = telegramFixture({ failDelete: true });
    await f.transport.start();
    const { status, cardId } = await openTurn(f);
    await f.send("user", CODE, 92, cardId);
    await status;
    expect(f.posts.join("\n")).toContain("delete it yourself");
    expect(JSON.stringify([f.bot, f.posts])).not.toContain(CODE);
    await f.transport.stop();
  });

  it("in a group a message that is not a reply to the card is not taken as the code", async () => {
    const f = telegramFixture();
    await f.transport.start();
    const { end, consumed } = await openTurn(f);
    const before = f.onMessage.mock.calls.length;
    await f.send("user", "just chatting", 94);
    expect(consumed).not.toHaveBeenCalled();
    expect(f.bot.some((call) => call.method === "deleteMessage")).toBe(false);
    expect(f.onMessage.mock.calls.length).toBe(before + 1);
    end();
    await f.transport.stop();
  });

  it("a reply to a finished card is deleted and answered, never given to the agent", async () => {
    const f = telegramFixture();
    await f.transport.start();
    const { end, status, consumed, cardId } = await openTurn(f);
    end();
    expect(await status).toBe("cancelled");
    const before = f.onMessage.mock.calls.length;
    await f.send("user", CODE, 95, cardId);
    expect(consumed).not.toHaveBeenCalled();
    expect(f.onMessage.mock.calls.length).toBe(before);
    expect(
      f.bot.filter((call) => call.method === "deleteMessage").map((c) => c.body.message_id),
    ).toContain(95);
    expect(f.posts.join(" ")).toContain("has ended");
    expect(JSON.stringify([f.bot, f.posts])).not.toContain(CODE);
    await f.transport.stop();
  });

  it("in a group the code card replies to the author's message so the ForceReply box is theirs", async () => {
    const f = telegramFixture();
    await f.transport.start();
    const { end } = await openTurn(f);
    const sent = f.bot.find((call) => call.method === "sendMessage")!;
    expect(sent.body).toMatchObject({ reply_parameters: { message_id: 1 } });
    end();
    await f.transport.stop();
  });

  it("a stop word is not swallowed as a code", async () => {
    const f = telegramFixture();
    await f.transport.start();
    const { end } = await openTurn(f);
    const before = f.onMessage.mock.calls.length;
    await f.send("user", "stop", 93);
    expect(f.onMessage.mock.calls.length).toBe(before + 1);
    end();
    await f.transport.stop();
  });

  it("after the request ended, a late submit reaches nothing", async () => {
    const f = telegramFixture();
    await f.transport.start();
    const { end, consumed } = await openTurn(f);
    const token = f.prompts.liveCodeTokenFor({
      platform: "telegram",
      channelId: "channel",
      userId: "user",
    })!;
    end();
    expect(
      await f.prompts.submitCode({ token, platform: "telegram", userId: "user", code: CODE }),
    ).toBe("ended");
    expect(consumed).not.toHaveBeenCalled();
    await f.transport.stop();
  });

  it("log filters: no log level, however raised, lets the code or the update out", async () => {
    const sink = {
      log: vi.spyOn(console, "log").mockImplementation(() => undefined),
      debug: vi.spyOn(console, "debug").mockImplementation(() => undefined),
      info: vi.spyOn(console, "info").mockImplementation(() => undefined),
      warn: vi.spyOn(console, "warn").mockImplementation(() => undefined),
      error: vi.spyOn(console, "error").mockImplementation(() => undefined),
    };
    const stdout = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const f = telegramFixture();
    await f.transport.start();
    const logger = f.adapterConfig().logger;
    const child = (logger.child as unknown as (name: string) => typeof logger)("telegram");
    for (const target of [logger, child])
      for (const level of ["debug", "info", "warn", "error"] as const)
        target[level](`Telegram update ${CODE}`, { text: CODE, raw: { message: { text: CODE } } });
    expect(JSON.stringify(f.transport.status())).not.toContain(CODE);
    for (const spy of Object.values(sink))
      expect(JSON.stringify(spy.mock.calls)).not.toContain(CODE);
    expect(JSON.stringify(stdout.mock.calls)).not.toContain(CODE);
    await f.transport.stop();
  });
});

describe("Telegram approval cards", () => {
  async function approvalTurn(f: ReturnType<typeof telegramFixture>) {
    await f.send("user", "do it", 1);
    const delivery = f.onMessage.mock.calls.at(-1)![0];
    f.prompts.beginTurn({
      agentId: "agent-1",
      platform: "telegram",
      userId: "user",
      channelId: "channel",
      surface: delivery.prompts!,
    });
    const status = f.prompts.requestApproval({ agentId: "agent-1", title: "Run", detail: "ls" });
    await vi.waitFor(() =>
      expect(f.bot.some((call) => JSON.stringify(call.body).includes("inline_keyboard"))).toBe(
        true,
      ),
    );
    const keyboard = f.bot.find((call) => call.method === "sendMessage" && call.body.reply_markup)!
      .body.reply_markup as { inline_keyboard: Array<Array<{ callback_data: string }>> };
    const data = keyboard.inline_keyboard[0]!.map((button) => button.callback_data);
    const decoded = data.map(
      (entry) => JSON.parse(entry.slice("chat:".length)) as { a: string; v: string },
    );
    return { status, approve: decoded[0]!, deny: decoded[1]! };
  }
  const click = (user: string, action: { a: string; v: string }) => ({
    user: { userId: user, isBot: false },
    actionId: action.a,
    value: action.v,
    threadId: "thread",
  });

  it("only the author can approve; the callback fits Telegram's 64 byte limit", async () => {
    const f = telegramFixture();
    await f.transport.start();
    const { status, approve } = await approvalTurn(f);
    const sent = f.bot.find((c) => c.method === "sendMessage" && c.body.reply_markup)!;
    for (const row of (
      sent.body.reply_markup as { inline_keyboard: Array<Array<{ callback_data: string }>> }
    ).inline_keyboard)
      for (const button of row)
        expect(Buffer.byteLength(button.callback_data)).toBeLessThanOrEqual(64);
    await f.act(click("user2", approve));
    expect(f.prompts.isLive(approve.v)).toBe(true);
    expect(f.posts).toEqual([]);
    await f.act(click("stranger", approve));
    expect(f.prompts.isLive(approve.v)).toBe(true);
    await f.act(click("user", approve));
    expect(await status).toBe("approved");
    await f.transport.stop();
  });

  it("a card from before a restart is refused and nothing is approved", async () => {
    const f = telegramFixture();
    await f.transport.start();
    // Token minted by a previous process: this broker has never heard of it.
    await f.act(click("user", { a: "amble-ok", v: "AAAAAAAAAAAAAAAAAAAAAA" }));
    const notices = f.bot.filter((call) => call.method === "sendMessage");
    expect(JSON.stringify(notices)).toContain("from before Amble restarted");
    await f.transport.stop();
  });

  it("a second click after settling is refused", async () => {
    const f = telegramFixture();
    await f.transport.start();
    const { status, approve, deny } = await approvalTurn(f);
    await f.act(click("user", deny));
    expect(await status).toBe("denied");
    await f.act(click("user", approve));
    expect(
      f.bot.filter(
        (call) => call.method === "sendMessage" && String(call.body.text).includes("ended"),
      ),
    ).toHaveLength(1);
    await f.transport.stop();
  });
});

describe("Discord prompts", () => {
  function interaction(over: Record<string, unknown> = {}) {
    const calls: Array<{ kind: string; arg: unknown }> = [];
    const value = {
      user: { id: "user" },
      channelId: "channel",
      customId: "",
      isButton: () => true,
      isModalSubmit: () => false,
      reply: vi.fn(async (arg: unknown) => void calls.push({ kind: "reply", arg })),
      deferReply: vi.fn(async (arg: unknown) => void calls.push({ kind: "defer", arg })),
      editReply: vi.fn(async (arg: unknown) => void calls.push({ kind: "edit", arg })),
      showModal: vi.fn(async (arg: unknown) => void calls.push({ kind: "modal", arg })),
      fields: { getTextInputValue: () => CODE },
      ...over,
    };
    return { value, calls };
  }
  async function open() {
    const prompts = new ChannelPromptBroker();
    const posted: unknown[] = [];
    const deleted: string[] = [];
    const surface = createDiscordPromptSurface({
      thread: {
        post: async (card: unknown) => {
          posted.push(card);
          return { delete: async () => void deleted.push("card") };
        },
      } as never,
    });
    prompts.beginTurn({
      agentId: "agent-1",
      platform: "discord",
      userId: "user",
      channelId: "channel",
      surface,
    });
    const consume = vi.fn(async () => true);
    const status = prompts.requestCode({ agentId: "agent-1", label: "Code", consume });
    await vi.waitFor(() => expect(posted).toHaveLength(1));
    const token = prompts.liveCodeTokenFor({
      platform: "discord",
      channelId: "channel",
      userId: "user",
    })!;
    const hook = createDiscordInteractionHook({
      prompts,
      allowedUserIds: ["user", "user2"],
      allowedChannelIds: ["channel"],
    });
    return { prompts, hook, token, status, consume, posted, deleted };
  }

  it("button opens a modal for the author only; the typed code is consumed and never echoed", async () => {
    const { hook, token, status, consume, deleted } = await open();
    const button = interaction({ customId: `amble-code\n${token}` });
    expect(await hook(button.value as never)).toBe(true);
    expect(button.calls[0]).toMatchObject({ kind: "modal" });
    const modal = interaction({
      customId: `amble-code-modal\n${token}`,
      isButton: () => false,
      isModalSubmit: () => true,
    });
    expect(await hook(modal.value as never)).toBe(true);
    expect(await status).toBe("submitted");
    expect(consume).toHaveBeenCalledExactlyOnceWith(CODE);
    expect(JSON.stringify([button.calls, modal.calls])).not.toContain(CODE);
    expect(modal.calls.map((c) => c.kind)).toEqual(["defer", "edit"]);
    expect(deleted).toEqual(["card"]);
  });

  it("author mismatch: another allowlisted user cannot open the modal or submit", async () => {
    const { hook, token, consume, prompts } = await open();
    const other = interaction({ user: { id: "user2" }, customId: `amble-code\n${token}` });
    await hook(other.value as never);
    expect(other.calls[0]).toMatchObject({ kind: "reply" });
    expect(JSON.stringify(other.calls)).toContain("not yours");
    const forged = interaction({
      user: { id: "user2" },
      customId: `amble-code-modal\n${token}`,
      isButton: () => false,
      isModalSubmit: () => true,
    });
    await hook(forged.value as never);
    expect(consume).not.toHaveBeenCalled();
    expect(prompts.isLive(token)).toBe(true);
  });

  it("the allowlist still applies: unknown users and channels are refused before parsing", async () => {
    const { hook, token, consume } = await open();
    const stranger = interaction({
      user: { id: "stranger" },
      customId: `amble-code-modal\n${token}`,
      isButton: () => false,
      isModalSubmit: () => true,
    });
    const getValue = vi.fn(() => CODE);
    stranger.value.fields = { getTextInputValue: getValue };
    await hook(stranger.value as never);
    expect(getValue).not.toHaveBeenCalled();
    const elsewhere = interaction({ channelId: "other", customId: `amble-code\n${token}` });
    await hook(elsewhere.value as never);
    expect(elsewhere.calls[0]).toMatchObject({ kind: "reply" });
    expect(consume).not.toHaveBeenCalled();
  });

  it("a stale card (ended request or restart) gets a refusal, not a modal", async () => {
    const { hook, token, prompts } = await open();
    prompts.endAgent("agent-1");
    const late = interaction({ customId: `amble-code\n${token}` });
    await hook(late.value as never);
    expect(late.calls[0]).toMatchObject({ kind: "reply" });
    expect(JSON.stringify(late.calls)).toContain("before Amble restarted");
    const restarted = new ChannelPromptBroker();
    const hook2 = createDiscordInteractionHook({
      prompts: restarted,
      allowedUserIds: ["user"],
      allowedChannelIds: ["channel"],
    });
    const old = interaction({ customId: "amble-ok\nOLDTOKEN" });
    await hook2(old.value as never);
    expect(JSON.stringify(old.calls)).toContain("before Amble restarted");
  });

  it("a duplicate modal submit after settling is refused and consume runs once", async () => {
    const { hook, token, consume, status } = await open();
    const submit = () =>
      interaction({
        customId: `amble-code-modal\n${token}`,
        isButton: () => false,
        isModalSubmit: () => true,
      });
    await hook(submit().value as never);
    await status;
    const again = submit();
    await hook(again.value as never);
    expect(consume).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(again.calls)).toContain("ended");
  });

  it("ignores interactions that are not Amble's so the SDK handles them", async () => {
    const { hook } = await open();
    const foreign = interaction({ customId: "something-else\nvalue" });
    expect(await hook(foreign.value as never)).toBe(false);
    expect(foreign.calls).toEqual([]);
  });

  it("approval buttons: author only, and settle once", async () => {
    const prompts = new ChannelPromptBroker();
    const sent: Array<{ token: string }> = [];
    prompts.beginTurn({
      agentId: "agent-1",
      platform: "discord",
      userId: "user",
      channelId: "channel",
      surface: {
        capabilities: { code: false, approval: true },
        sendApprovalPrompt: async (request) => void sent.push(request),
      },
    });
    const status = prompts.requestApproval({ agentId: "agent-1", title: "t", detail: "d" });
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    const hook = createDiscordInteractionHook({
      prompts,
      allowedUserIds: ["user", "user2"],
      allowedChannelIds: ["channel"],
    });
    const token = sent[0]!.token;
    const wrong = interaction({ user: { id: "user2" }, customId: `amble-ok\n${token}` });
    await hook(wrong.value as never);
    expect(JSON.stringify(wrong.calls)).toContain("not yours");
    const right = interaction({ customId: `amble-no\n${token}` });
    await hook(right.value as never);
    expect(await status).toBe("denied");
  });
});
