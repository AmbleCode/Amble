import { setTimeout as delay } from "node:timers/promises";
import { expect, it } from "vitest";
import { createQqTransport } from "./qq.js";
import type { MinimalWebSocket } from "./extra-common.js";
import { collector, connection, json, until } from "./extra-test-support.js";
import { createTempDirSync } from "../../test-utils/temp-dir.js";

const credentials = { platform: "qq" as const, appId: "10001", appSecret: "qq_secret" };
const dir = createTempDirSync("amble-chat-", { cleanup: "manual" });
const pause = (signal: AbortSignal, ms: number) =>
  delay(Math.min(ms, 5), undefined, { signal }).catch(() => undefined);

class FakeSocket implements MinimalWebSocket {
  static all: FakeSocket[] = [];
  sent: { op: number; d: Record<string, unknown> }[] = [];
  private listeners: Record<string, ((event: never) => void)[]> = {};
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
    queueMicrotask(() => this.frame({ op: 10, d: { heartbeat_interval: 45_000 } }));
  }
  addEventListener(type: string, listener: (event: never) => void) {
    (this.listeners[type] ??= []).push(listener);
  }
  emit(type: string, event: unknown) {
    for (const listener of this.listeners[type] ?? []) listener(event as never);
  }
  send(data: string) {
    const frame = JSON.parse(data);
    this.sent.push(frame);
    if (frame.op === 2)
      queueMicrotask(() => this.frame({ op: 0, s: 1, t: "READY", d: { session_id: "s1" } }));
    if (frame.op === 6) queueMicrotask(() => this.frame({ op: 0, t: "RESUMED", d: {} }));
  }
  close() {}
  frame(value: unknown) {
    this.emit("message", { data: JSON.stringify(value) });
  }
  dm(id: string, userId = "alice", content = " hello ") {
    this.frame({
      op: 0,
      s: 2,
      t: "C2C_MESSAGE_CREATE",
      d: { id, content, author: { user_openid: userId } },
    });
  }
}

async function ready(patch = {}, extra = {}, clock = { at: 1_700_000_000_000 }) {
  FakeSocket.all = [];
  const sink = collector();
  const calls: { url: string; headers: unknown; body?: Record<string, unknown> }[] = [];
  const transport = createQqTransport(
    {
      connection: connection({ credentials, ...patch }),
      directory: dir,
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      ...extra,
    },
    {
      now: () => clock.at,
      WebSocket: FakeSocket,
      sleep: pause,
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({
          url,
          headers: init.headers,
          body: init.body ? JSON.parse(init.body as string) : undefined,
        });
        if (url.endsWith("getAppAccessToken"))
          return json({ access_token: "at", expires_in: "7200" });
        if (url.endsWith("/gateway")) return json({ url: "wss://api.sgroup.qq.com/websocket" });
        return json({ id: "sent" });
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  await until(() => transport.status().state === "online");
  const sends = () => calls.filter((call) => call.url.endsWith("/messages"));
  return { transport, sink, calls, sends, clock, socket: FakeSocket.all[0]! };
}
const signal = () => new AbortController().signal;

it("identifies, delivers a listed sender and replies to that message", async () => {
  const { transport, sink, calls, sends, socket } = await ready();
  expect(calls[0]!.body).toEqual({ appId: "10001", clientSecret: "qq_secret" });
  expect(socket.sent[0]).toMatchObject({ op: 2, d: { token: "QQBot at", intents: 1 << 25 } });
  socket.dm("x", "mallory");
  socket.dm("m1");
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    platform: "qq",
    channelId: "alice",
    text: "hello",
    chatKind: "dm",
  });
  await sink.deliveries[0]!.reply("done", signal());
  expect(sends()[0]).toMatchObject({
    url: "https://api.sgroup.qq.com/v2/users/alice/messages",
    headers: { authorization: "QQBot at" },
    body: { content: "done", msg_type: 0, msg_id: "m1" },
  });
  await transport.stop();
});

it("takes group mentions only from a listed group", async () => {
  const { transport, sink, sends, socket } = await ready();
  const group = (id: string, openid: string) =>
    socket.frame({
      op: 0,
      t: "GROUP_AT_MESSAGE_CREATE",
      d: { id, group_openid: openid, content: " status", author: { member_openid: "alice" } },
    });
  group("g1", "other");
  group("g2", "room");
  await until(() => sink.deliveries.length === 1);
  await sink.deliveries[0]!.reply("ok", signal());
  expect(sends()[0]!.url).toBe("https://api.sgroup.qq.com/v2/groups/room/messages");
  await transport.stop();
});

it("cuts a long answer at the reply limit and uses a newer message once one is spent", async () => {
  const { transport, sink, sends, socket, clock } = await ready();
  socket.dm("m1");
  await until(() => sink.deliveries.length === 1);
  await sink.deliveries[0]!.reply("a".repeat(3_800 * 6), signal());
  expect(sends()).toHaveLength(4);
  expect(sends()[3]!.body!.content).toBe("The rest of this answer is in Amble.");
  socket.dm("m2");
  await until(() => sink.deliveries.length === 2);
  await sink.deliveries[0]!.reply("later", signal());
  expect(sends().at(-1)!.body!.msg_id).toBe("m2");
  clock.at += 61 * 60_000;
  await sink.deliveries[0]!.reply("expired", signal());
  expect(sends().at(-1)!.body).not.toHaveProperty("msg_id");
  await transport.stop();
});

it("pairs an unknown direct sender without reading the text", async () => {
  const { transport, sink, calls, sends, socket } = await ready(
    { allowedUserIds: [], allowedChannelIds: [], dmPolicy: "pairing" },
    { pairing: { request: async () => "Pairing code: ABCD1234" } },
  );
  socket.dm("m1", "newcomer", "PRIVATE");
  await until(() => sends().length === 1);
  expect(JSON.stringify(calls)).not.toContain("PRIVATE");
  expect(sink.deliveries).toHaveLength(0);
  await transport.stop();
});

it("resumes after a requested reconnect and stops when QQ denies the intents", async () => {
  const { transport, socket } = await ready();
  socket.frame({ op: 7 });
  await until(() => !!FakeSocket.all[1]?.sent.length);
  expect(FakeSocket.all[1]!.sent[0]).toMatchObject({ op: 6, d: { session_id: "s1", seq: 1 } });
  FakeSocket.all[1]!.emit("close", { code: 4914 });
  await delay(30);
  expect(FakeSocket.all).toHaveLength(2);
  expect(transport.status().diagnosticCode).toBe("CHANNEL_QQ_INTENTS_DENIED");
  await transport.stop();
});

it("fails with a fixed code when no token is issued", async () => {
  const transport = createQqTransport(
    {
      connection: connection({ credentials }),
      directory: dir,
      signal: signal(),
      onMessage: collector().onMessage,
    },
    {
      WebSocket: FakeSocket,
      sleep: pause,
      fetch: (async () => json({ message: "qq_secret wrong" })) as unknown as typeof fetch,
    },
  );
  await transport.start();
  await until(() => transport.status().state === "failed");
  expect(transport.status()).toEqual({
    state: "failed",
    diagnosticCode: "CHANNEL_QQ_AUTH_FAILED",
  });
  await transport.stop();
});
