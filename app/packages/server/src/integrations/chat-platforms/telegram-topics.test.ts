import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { expect, it, describe, vi } from "vitest";
import { createChatPlatformTransportFactory } from "./index.js";
import type { ChannelDelivery } from "../../features/chat-agents/channel-agent/index.js";
import {
  TELEGRAM_TOPIC_GONE,
  describesGoneTopic,
  isPrivateTelegramChat,
  senderAllowedHere,
} from "./telegram-topics.js";

describe("telegram topic helpers", () => {
  it("recognises only topic-gone wording", () => {
    expect(describesGoneTopic("Bad Request: message thread not found")).toBe(true);
    expect(describesGoneTopic("Bad Request: TOPIC_DELETED")).toBe(true);
    expect(describesGoneTopic("Too Many Requests: retry after 5")).toBe(false);
    expect(describesGoneTopic(undefined)).toBe(false);
  });
  it("tells private chats from groups", () => {
    expect(isPrivateTelegramChat("42")).toBe(true);
    expect(isPrivateTelegramChat("-1001")).toBe(false);
  });
  it("lets the most specific rule win and only ever narrows", () => {
    const config = {
      senderRules: [
        { channelId: "-1", userIds: ["a", "b"] },
        { channelId: "-1", topicId: "7", userIds: ["a"] },
      ],
    };
    expect(senderAllowedHere(config, "-1", 7, "b")).toBe(false);
    expect(senderAllowedHere(config, "-1", 7, "a")).toBe(true);
    expect(senderAllowedHere(config, "-1", 8, "b")).toBe(true);
    expect(senderAllowedHere(config, "-1", undefined, "c")).toBe(false);
    expect(senderAllowedHere(config, "-2", 7, "c")).toBe(true);
    expect(senderAllowedHere({}, "-1", 7, "c")).toBe(true);
  });
});

interface Update {
  from: number;
  chat: { id: number; type: "private" | "supergroup" };
  thread?: number;
  text: string;
  id: number;
}

/** Runs the real Telegram SDK against a fake Bot API. */
async function run(options: {
  config?: Partial<ChannelAgentConnectionConfig>;
  updates: Update[];
  failSend?: (body: Record<string, unknown>) => string | undefined;
  expectSends: number;
}) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "amble-telegram-topics-"));
  const requests: { method: string; body: Record<string, unknown> }[] = [];
  const delivered: ChannelDelivery["message"][] = [];
  let sent = false;
  const http = vi.fn<typeof fetch>(async (input, init) => {
    const method = new URL(String(input)).pathname.split("/").at(-1)!;
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    requests.push({ method, body });
    let result: unknown;
    if (method === "getWebhookInfo") result = { url: "" };
    else if (method === "getMe")
      result = { id: 999, is_bot: true, first_name: "Amble", username: "fixture_bot" };
    else if (method === "getChat") result = { id: body.chat_id, type: "private" };
    else if (method === "getUpdates" && !sent) {
      sent = true;
      result = options.updates.map((update, index) => ({
        update_id: 100 + index,
        message: {
          message_id: update.id,
          from: { id: update.from, is_bot: false, first_name: "F" },
          chat: update.chat,
          date: Math.floor(Date.now() / 1000),
          text: update.chat.type === "private" ? update.text : `@fixture_bot ${update.text}`,
          ...(update.chat.type === "private"
            ? {}
            : { entities: [{ type: "mention", offset: 0, length: 12 }] }),
          ...(update.thread ? { message_thread_id: update.thread, is_topic_message: true } : {}),
        },
      }));
    } else if (method === "getUpdates") {
      return new Promise<Response>((_resolve, reject) => {
        const abort = () => reject(new DOMException("Aborted", "AbortError"));
        if (init?.signal?.aborted) abort();
        else init?.signal?.addEventListener("abort", abort, { once: true });
      });
    } else if (method === "sendMessage") {
      const failure = options.failSend?.(body);
      if (failure)
        return Response.json({ ok: false, error_code: 400, description: failure }, { status: 400 });
      result = {
        message_id: 900 + requests.length,
        chat: { id: Number(body.chat_id), type: "private" },
        date: 1,
        text: body.text,
      };
    } else throw new Error(`Unexpected Telegram method: ${method}`);
    return Response.json({ ok: true, result });
  });
  vi.stubGlobal("fetch", http);
  const transport = createChatPlatformTransportFactory()({
    directory,
    signal: new AbortController().signal,
    connection: {
      connectionId: "telegram-topics",
      platform: "telegram",
      credentials: { platform: "telegram", botToken: "123:synthetic" },
      provider: "claude",
      mode: "chat",
      projectId: null,
      enabled: true,
      allowedUserIds: ["42", "43"],
      allowedChannelIds: ["42", "-100"],
      ...options.config,
    } as ChannelAgentConnectionConfig,
    onMessage: async (delivery) => {
      delivered.push(delivery.message);
      await delivery.reply(`re ${delivery.message.text}`, new AbortController().signal);
    },
  });
  try {
    await transport.start();
    await vi.waitFor(
      () =>
        expect(requests.filter((r) => r.method === "sendMessage")).toHaveLength(
          options.expectSends,
        ),
      { timeout: 4000 },
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { requests, delivered, sends: requests.filter((r) => r.method === "sendMessage") };
  } finally {
    await transport.stop();
    vi.unstubAllGlobals();
    rmSync(directory, { recursive: true, force: true });
  }
}

const group = { id: -100, type: "supergroup" } as const;
const dm = { id: 42, type: "private" } as const;

describe("telegram threads", () => {
  it("keeps one thread per topic and replies inside the topic it came from", async () => {
    const { delivered, sends } = await run({
      updates: [
        { from: 42, chat: dm, thread: 5, text: "one", id: 1 },
        { from: 42, chat: dm, thread: 6, text: "two", id: 2 },
      ],
      expectSends: 2,
    });
    expect(delivered.map((m) => m.threadId)).toEqual(["telegram:42:5", "telegram:42:6"]);
    expect(new Set(delivered.map((m) => m.channelId))).toEqual(new Set(["42"]));
    expect(sends.map((s) => s.body.message_thread_id)).toEqual([5, 6]);
  });

  it("drops a sender who is not approved, in any topic", async () => {
    const { delivered } = await run({
      updates: [
        { from: 99, chat: dm, thread: 5, text: "intruder", id: 1 },
        { from: 42, chat: dm, thread: 5, text: "owner", id: 2 },
      ],
      expectSends: 1,
    });
    expect(delivered.map((m) => m.text)).toEqual(["owner"]);
  });

  it("applies a per-topic sender rule on top of the approved list", async () => {
    const { delivered } = await run({
      config: { senderRules: [{ channelId: "42", topicId: "5", userIds: ["43"] }] },
      updates: [
        { from: 42, chat: dm, thread: 5, text: "blocked here", id: 1 },
        { from: 43, chat: dm, thread: 5, text: "ok here", id: 2 },
        { from: 42, chat: dm, thread: 6, text: "ok elsewhere", id: 3 },
      ],
      expectSends: 2,
    });
    expect(delivered.map((m) => m.text)).toEqual(["ok here", "ok elsewhere"]);
  });

  it("replies to the triggering message when the reply anchor is on", async () => {
    const { sends } = await run({
      config: { replyAnchor: true },
      updates: [{ from: 42, chat: dm, thread: 5, text: "hi", id: 11 }],
      expectSends: 1,
    });
    expect(sends[0]!.body).toMatchObject({
      chat_id: "42",
      message_thread_id: 5,
      reply_parameters: { message_id: 11 },
    });
  });

  it("retries a private reply in the chat root when its topic is gone", async () => {
    const { sends } = await run({
      config: { replyAnchor: true },
      updates: [{ from: 42, chat: { id: 42, type: "private" }, thread: 9, text: "hi", id: 12 }],
      failSend: (body) =>
        body.message_thread_id ? "Bad Request: message thread not found" : undefined,
      expectSends: 2,
    });
    expect(sends[0]!.body.message_thread_id).toBe(9);
    expect(sends[1]!.body).toEqual({ chat_id: "42", text: "re hi" });
  });

  it("does not post a group reply elsewhere when its topic is gone", async () => {
    const { sends } = await run({
      updates: [{ from: 42, chat: group, thread: 9, text: "hi", id: 13 }],
      failSend: () => "Bad Request: message thread not found",
      expectSends: 1,
    });
    expect(sends).toHaveLength(1);
    expect(TELEGRAM_TOPIC_GONE).toBe("CHANNEL_TELEGRAM_TOPIC_GONE");
  });
});
