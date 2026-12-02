import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  TOPIC_FOLLOW_SECONDS,
  createTelegramTopicStore,
  createTopicFollow,
  directMessagesTopicOf,
  telegramSendRoute,
  type TopicFollowInput,
} from "./telegram-topic-routing.js";

const msg = (patch: Partial<TopicFollowInput> & { messageId: number }): TopicFollowInput => ({
  chatId: "100",
  userId: "7",
  sentAt: 1_000,
  createdTopic: false,
  trusted: true,
  ...patch,
});

describe("thread-less opener adoption", () => {
  it("adopts the opener and every chunk within five seconds of the previous one", () => {
    const follow = createTopicFollow();
    expect(follow.admit(msg({ messageId: 1, createdTopic: true, threadId: 55 }))).toBeUndefined();
    expect(follow.admit(msg({ messageId: 2, sentAt: 1_001 }))).toBe("55");
    expect(follow.admit(msg({ messageId: 3, sentAt: 1_001 + TOPIC_FOLLOW_SECONDS }))).toBe("55");
  });
  it("ends the follow on a gap, on a threaded message, and never adopts across chats or people", () => {
    const follow = createTopicFollow();
    follow.admit(msg({ messageId: 1, createdTopic: true, threadId: 55 }));
    expect(follow.admit(msg({ messageId: 2, chatId: "200", sentAt: 1_001 }))).toBeUndefined();
    expect(follow.admit(msg({ messageId: 3, userId: "8", sentAt: 1_001 }))).toBeUndefined();
    expect(follow.admit(msg({ messageId: 4, sentAt: 1_001, threadId: 9 }))).toBeUndefined();
    // The threaded message ended it, so a later thread-less one is root chatter.
    expect(follow.admit(msg({ messageId: 5, sentAt: 1_002 }))).toBeUndefined();
    follow.admit(msg({ messageId: 6, createdTopic: true, threadId: 56, sentAt: 2_000 }));
    expect(
      follow.admit(msg({ messageId: 7, sentAt: 2_000 + TOPIC_FOLLOW_SECONDS + 1 })),
    ).toBeUndefined();
  });
  it("ignores an edit of a message sent before the creation", () => {
    const follow = createTopicFollow();
    follow.admit(msg({ messageId: 1, createdTopic: true, threadId: 55, sentAt: 1_000 }));
    expect(follow.admit(msg({ messageId: 0, sentAt: 990 }))).toBeUndefined();
    expect(follow.admit(msg({ messageId: 2, sentAt: 1_001 }))).toBe("55");
  });
  it("does not record a creation by an untrusted sender, or in a group", () => {
    const follow = createTopicFollow();
    follow.admit(msg({ messageId: 1, createdTopic: true, threadId: 55, trusted: false }));
    expect(follow.admit(msg({ messageId: 2, sentAt: 1_001 }))).toBeUndefined();
    follow.admit(msg({ chatId: "-100", messageId: 3, createdTopic: true, threadId: 5 }));
    expect(follow.admit(msg({ chatId: "-100", messageId: 4, sentAt: 1_001 }))).toBeUndefined();
  });
  it("decides each message once", () => {
    const follow = createTopicFollow();
    follow.admit(msg({ messageId: 1, createdTopic: true, threadId: 55 }));
    expect(follow.admit(msg({ messageId: 2, sentAt: 1_001 }))).toBe("55");
    expect(follow.admit(msg({ messageId: 2, sentAt: 1_001 }))).toBe("55");
  });
});

describe("send routing", () => {
  it("uses the thread when there is one and the native DM topic only in a channel's DM supergroup", () => {
    expect(
      telegramSendRoute({ chatId: "-100123", messageThreadId: 5, directMessagesTopicId: 9 }),
    ).toEqual({
      message_thread_id: 5,
    });
    expect(telegramSendRoute({ chatId: "-100123", directMessagesTopicId: 9 })).toEqual({
      direct_messages_topic_id: 9,
    });
    // A private chat never gets the native id: Telegram would send it to the root silently.
    expect(telegramSendRoute({ chatId: "42", directMessagesTopicId: 9 })).toEqual({});
    expect(telegramSendRoute({ chatId: "42" })).toEqual({});
  });
  it("reads the DM topic from message metadata only", () => {
    expect(directMessagesTopicOf({ direct_messages_topic: { topic_id: 12 } })).toBe(12);
    expect(directMessagesTopicOf({ direct_messages_topic: { topic_id: "12" } })).toBeUndefined();
    expect(directMessagesTopicOf(undefined)).toBeUndefined();
  });
});

describe("forum topic store", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });
  async function make(call: (method: string, params: Record<string, unknown>) => Promise<unknown>) {
    const dir = mkdtempSync(path.join(tmpdir(), "topics-"));
    dirs.push(dir);
    const file = path.join(dir, "topics.json");
    return { file, store: await createTelegramTopicStore({ file, call }) };
  }
  it("creates a topic once, remembers it across a restart, and renames it", async () => {
    const call = vi.fn(async (method: string) =>
      method === "createForumTopic" ? { message_thread_id: 77 } : true,
    );
    const { file, store } = await make(call);
    expect(await store.ensure("42", "  Plans\n")).toEqual({
      ok: true,
      threadId: 77,
      created: true,
    });
    expect(await store.ensure("42", "Plans")).toEqual({ ok: true, threadId: 77, created: false });
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith("createForumTopic", { chat_id: 42, name: "Plans" });
    const again = await createTelegramTopicStore({ file, call });
    expect(again.list("42")).toEqual({ Plans: 77 });
    expect(await again.rename("42", 77, "Roadmap")).toMatchObject({ ok: true });
    expect(call).toHaveBeenLastCalledWith("editForumTopic", {
      chat_id: 42,
      message_thread_id: 77,
      name: "Roadmap",
    });
    expect((await createTelegramTopicStore({ file, call })).list("42")).toEqual({ Roadmap: 77 });
    expect((await createTelegramTopicStore({ file, call })).all()).toEqual([
      { chatId: "42", name: "Roadmap", threadId: 77 },
    ]);
  });
  it("reports fixed codes for the failures Telegram gives", async () => {
    const failing = async (message: string) => {
      const { store } = await make(async () => {
        throw new Error(message);
      });
      return store.ensure("42", "x");
    };
    expect(await failing("Bad Request: TOPIC_NAME_DUPLICATE")).toEqual({
      ok: false,
      code: "CHANNEL_TELEGRAM_TOPIC_EXISTS",
    });
    expect(await failing("Bad Request: chat is not a forum")).toEqual({
      ok: false,
      code: "CHANNEL_TELEGRAM_TOPICS_DISABLED",
    });
    expect(await failing("token 123:abc leaked")).toEqual({
      ok: false,
      code: "CHANNEL_TELEGRAM_TOPIC_FAILED",
    });
    expect(await (await make(async () => ({}))).store.ensure("42", "")).toEqual({
      ok: false,
      code: "CHANNEL_TELEGRAM_TOPIC_INVALID",
    });
  });
  it("forgets a topic Telegram says is gone", async () => {
    const { store } = await make(async () => ({ message_thread_id: 5 }));
    await store.ensure("42", "A");
    store.forget("42", 5);
    expect(store.list("42")).toEqual({});
  });
});
