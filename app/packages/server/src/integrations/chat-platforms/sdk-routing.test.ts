import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { afterEach, expect, it, vi } from "vitest";
import { Chat, Message, parseMarkdown, type Adapter } from "chat";
import { createChatPlatformTransportFactory } from "./index.js";
const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});
it("passes actual SDK DM routing and allows retry after failed durable host admission", async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "amble-real-sdk-"));
  directories.push(directory);
  let chat!: Chat;
  const adapter = {
    name: "telegram",
    userName: "Amble",
    initialize: async () => undefined,
    isDM: () => true,
    channelIdFromThreadId: () => "channel",
    decodeThreadId: () => ({ chatId: "channel" }),
    fetchThread: async () => ({ id: "telegram:channel", channelId: "channel", isDM: true }),
    fetchChannelInfo: async () => ({ id: "channel", isDM: true }),
  } as unknown as Adapter;
  const admitted = vi
    .fn(async () => undefined)
    .mockRejectedValueOnce(new Error("fixture durable store unavailable"));
  const transport = createChatPlatformTransportFactory({
    telegram: (() => adapter) as never,
    fetch: (async () => Response.json({ ok: true, result: { url: "" } })) as typeof fetch,
    createChat: (options) => {
      chat = new Chat(options);
      return chat;
    },
  })({
    directory,
    signal: new AbortController().signal,
    connection: {
      connectionId: "bot-1",
      platform: "telegram",
      credentials: { platform: "telegram", botToken: "123:synthetic" },
      provider: "claude",
      mode: "chat",
      projectId: null,
      enabled: true,
      allowedUserIds: ["person"],
      allowedChannelIds: ["channel"],
    },
    onMessage: admitted,
  });
  await transport.start();
  expect(transport.status().state).toBe("online");
  const message = () =>
    new Message({
      id: "same-event",
      threadId: "telegram:channel",
      text: "hello",
      formatted: parseMarkdown("hello"),
      raw: {},
      author: {
        userId: "person",
        userName: "Person",
        fullName: "Person",
        isBot: false,
        isMe: false,
      },
      metadata: { dateSent: new Date(), edited: false },
      attachments: [],
    });
  try {
    await expect(chat.processMessage(adapter, "telegram:channel", message())).rejects.toThrow(
      "fixture durable store unavailable",
    );
    await chat.processMessage(adapter, "telegram:channel", message());
    expect(admitted).toHaveBeenCalledTimes(2);
    expect(admitted).toHaveBeenLastCalledWith(
      expect.objectContaining({
        message: expect.objectContaining({ text: "hello", userId: "person", channelId: "channel" }),
      }),
    );
  } finally {
    await transport.stop();
  }
});
