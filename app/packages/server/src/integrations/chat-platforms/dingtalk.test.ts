import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { expect, it } from "vitest";
import { createDingTalkTransport } from "./dingtalk.js";
import type { MinimalWebSocket } from "./extra-common.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const credentials = {
  platform: "dingtalk" as const,
  clientId: "dingapp123",
  clientSecret: "ding_client_secret",
};
const WEBHOOK = "https://oapi.dingtalk.com/robot/sendBySession?session=abc";
const NOW = 1_700_000_000_000;
const dir = mkdtempSync(path.join(os.tmpdir(), "amble-chat-"));
const pause = (signal: AbortSignal, ms: number) =>
  delay(Math.min(ms, 20), undefined, { signal }).catch(() => undefined);

class FakeSocket implements MinimalWebSocket {
  static last: FakeSocket;
  sent: string[] = [];
  private listeners: Record<string, ((event: never) => void)[]> = {};
  constructor(readonly url: string) {
    FakeSocket.last = this;
    queueMicrotask(() => this.emit("open", {}));
  }
  addEventListener(type: string, listener: (event: never) => void) {
    (this.listeners[type] ??= []).push(listener);
  }
  emit(type: string, event: unknown) {
    for (const listener of this.listeners[type] ?? []) listener(event as never);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.emit("close", {});
  }
  frame(value: unknown) {
    this.emit("message", { data: JSON.stringify(value) });
  }
  callback(data: Record<string, unknown>, id = "frame1") {
    this.frame({
      type: "CALLBACK",
      headers: { topic: "/v1.0/im/bot/messages/get", messageId: id },
      data: JSON.stringify(data),
    });
  }
}
const message = (extra: Record<string, unknown> = {}) => ({
  conversationId: "cid-dm",
  conversationType: "1",
  senderStaffId: "staff-alice",
  msgId: "msg1",
  msgtype: "text",
  text: { content: " hello " },
  sessionWebhook: WEBHOOK,
  sessionWebhookExpiredTime: NOW + 60_000,
  createAt: NOW,
  ...extra,
});

async function ready(patch = {}, gateway?: () => Response) {
  const sink = collector();
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const transport = createDingTalkTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["staff-alice"],
        allowedChannelIds: ["cid-group"],
        ...patch,
      }),
      directory: dir,
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    {
      now: () => NOW,
      WebSocket: FakeSocket,
      sleep: pause,
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, body: JSON.parse(init.body as string) });
        if (url.includes("/gateway/connections/open"))
          return (
            gateway?.() ??
            json({ endpoint: "wss://wss-open-connection.dingtalk.com:443/connect", ticket: "tk" })
          );
        return json({ errcode: 0 });
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  await until(() => !!FakeSocket.last && transport.status().state === "online");
  return { transport, sink, calls };
}

it("opens the stream with the app credentials, acknowledges frames and delivers a listed sender", async () => {
  const { transport, sink, calls } = await ready();
  expect(calls[0]!.body).toMatchObject({
    clientId: "dingapp123",
    clientSecret: "ding_client_secret",
    subscriptions: [{ type: "CALLBACK", topic: "/v1.0/im/bot/messages/get" }],
  });
  expect(FakeSocket.last.url).toBe("wss://wss-open-connection.dingtalk.com/connect?ticket=tk");
  FakeSocket.last.frame({
    type: "SYSTEM",
    headers: { topic: "ping", messageId: "p1" },
    data: "{}",
  });
  expect(JSON.parse(FakeSocket.last.sent[0]!)).toMatchObject({
    code: 200,
    headers: { messageId: "p1" },
  });
  FakeSocket.last.callback(message({ senderStaffId: "staff-mallory", msgId: "x" }), "f0");
  FakeSocket.last.callback(message({ msgtype: "picture", msgId: "y" }), "f0b");
  FakeSocket.last.callback(message(), "f1");
  await until(() => sink.deliveries.length === 1);
  // Every callback frame was acknowledged, delivered or not.
  expect(FakeSocket.last.sent.filter((frame) => frame.includes('"messageId":"f')).length).toBe(3);
  expect(sink.deliveries[0]!.message).toMatchObject({
    platform: "dingtalk",
    eventId: "msg1",
    userId: "staff-alice",
    channelId: "cid-dm",
    text: "hello",
    chatKind: "dm",
  });
  await sink.deliveries[0]!.reply("done @all", new AbortController().signal);
  const sent = calls.find((call) => call.url === WEBHOOK)!;
  expect(sent.body).toEqual({
    msgtype: "markdown",
    markdown: { title: "Amble", text: "done @​all" },
  });
  expect(JSON.stringify(transport.status())).not.toContain("ding_client");
  await transport.stop();
  expect(transport.status().state).toBe("disabled");
});

it("takes a group message only when the group is listed and the bot is mentioned", async () => {
  const { transport, sink } = await ready();
  const group = { conversationType: "2", conversationId: "cid-group" };
  FakeSocket.last.callback(message({ ...group, msgId: "g1" }), "g1");
  FakeSocket.last.callback(
    message({ ...group, conversationId: "cid-other", isInAtList: true, msgId: "g2" }),
    "g2",
  );
  FakeSocket.last.callback(message({ ...group, isInAtList: true, msgId: "g3" }), "g3");
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    eventId: "g3",
    channelId: "cid-group",
    chatKind: "group",
  });
  await transport.stop();
});

it("refuses a session webhook that is not a DingTalk address or has expired", async () => {
  const { transport, sink, calls } = await ready();
  FakeSocket.last.callback(
    message({ sessionWebhook: "https://evil.example/hook", msgId: "e1" }),
    "e1",
  );
  FakeSocket.last.callback(message({ sessionWebhookExpiredTime: NOW - 1, msgId: "e2" }), "e2");
  await until(() => sink.deliveries.length === 2);
  await expect(sink.deliveries[0]!.reply("x", new AbortController().signal)).rejects.toMatchObject({
    code: "CHANNEL_DINGTALK_REPLY_FAILED",
  });
  await expect(sink.deliveries[1]!.reply("x", new AbortController().signal)).rejects.toMatchObject({
    code: "CHANNEL_DINGTALK_REPLY_FAILED",
  });
  expect(calls.some((call) => call.url.includes("evil.example"))).toBe(false);
  await transport.stop();
});

it("pairs an unknown direct sender through the session webhook and reads nothing of the text", async () => {
  const sink = collector();
  const calls: string[] = [];
  const transport = createDingTalkTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: [],
        allowedChannelIds: [],
        dmPolicy: "pairing",
      }),
      directory: dir,
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      pairing: { request: async () => "Pairing code: ABCD1234" },
    },
    {
      now: () => NOW,
      WebSocket: FakeSocket,
      sleep: pause,
      fetch: (async (url: string, init: RequestInit) => {
        calls.push(`${url} ${init.body}`);
        return url.includes("/gateway/")
          ? json({ endpoint: "wss://x.dingtalk.com/c", ticket: "tk" })
          : json({ errcode: 0 });
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  await until(() => !!FakeSocket.last && transport.status().state === "online");
  FakeSocket.last.callback(message({ senderStaffId: "staff-new", text: { content: "PRIVATE" } }));
  await until(() => calls.some((call) => call.startsWith(WEBHOOK)));
  expect(calls.find((call) => call.startsWith(WEBHOOK))).toContain("Pairing code: ABCD1234");
  expect(calls.join("\n")).not.toContain("PRIVATE");
  expect(sink.deliveries).toHaveLength(0);
  await transport.stop();
});

it("fails with a fixed code and no secret when the credentials are rejected", async () => {
  const sink = collector();
  const transport = createDingTalkTransport(
    {
      connection: connection({ credentials }),
      directory: dir,
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    {
      WebSocket: FakeSocket,
      sleep: pause,
      fetch: (async () =>
        json({ message: "ding_client_secret wrong" }, 401)) as unknown as typeof fetch,
    },
  );
  await transport.start();
  await until(() => transport.status().state === "failed");
  expect(transport.status()).toEqual({
    state: "failed",
    diagnosticCode: "CHANNEL_DINGTALK_AUTH_FAILED",
  });
  await transport.stop();
});

it("refuses a stream endpoint outside dingtalk.com", async () => {
  const sink = collector();
  const transport = createDingTalkTransport(
    {
      connection: connection({ credentials }),
      directory: dir,
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    {
      WebSocket: FakeSocket,
      sleep: pause,
      fetch: (async () =>
        json({ endpoint: "wss://evil.example/c", ticket: "tk" })) as unknown as typeof fetch,
    },
  );
  await transport.start();
  await until(() => transport.status().diagnosticCode === "CHANNEL_DINGTALK_STREAM_FAILED");
  await transport.stop();
});

it("answers the person who asked for a restart through a stored webhook that is still valid", async () => {
  const { transport, sink, calls } = await ready();
  FakeSocket.last.callback(message({ sessionWebhookExpiredTime: NOW + 7_200_000 }), "n1");
  await until(() => sink.deliveries.length === 1);
  await transport.notify!(
    { channelId: "cid-dm" },
    "Amble restarted and is back online.",
    new AbortController().signal,
  );
  expect(calls.findLast((call) => call.url === WEBHOOK)!.body).toMatchObject({
    markdown: { text: "Amble restarted and is back online." },
  });
  // A chat that never wrote, or whose webhook is inside the safety margin, cannot be told.
  await expect(
    transport.notify!({ channelId: "cid-never" }, "hi", new AbortController().signal),
  ).rejects.toThrow("CHANNEL_DINGTALK_REPLY_FAILED");
  FakeSocket.last.callback(
    message({ msgId: "short", sessionWebhookExpiredTime: NOW + 60_000 }),
    "n2",
  );
  await until(() => sink.deliveries.length === 2);
  await expect(
    transport.notify!({ channelId: "cid-dm" }, "hi", new AbortController().signal),
  ).rejects.toThrow("CHANNEL_DINGTALK_REPLY_FAILED");
  await transport.stop();
});
