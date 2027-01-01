import { setTimeout as delay } from "node:timers/promises";
import { expect, it } from "vitest";
import { createWeComTransport } from "./wecom.js";
import type { MinimalWebSocket } from "./extra-common.js";
import { collector, connection, until } from "./extra-test-support.js";
import { createTempDirSync } from "../../test-utils/temp-dir.js";

const credentials = { platform: "wecom" as const, botId: "bot123", secret: "wecom_secret" };
const dir = createTempDirSync("amble-chat-", { cleanup: "manual" });
const pause = (signal: AbortSignal, ms: number) =>
  delay(Math.min(ms, 5), undefined, { signal }).catch(() => undefined);

class FakeSocket implements MinimalWebSocket {
  static all: FakeSocket[] = [];
  static accept = true;
  sent: { cmd: string; headers: { req_id: string }; body?: Record<string, unknown> }[] = [];
  private listeners: Record<string, ((event: never) => void)[]> = {};
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
    queueMicrotask(() => this.emit("open", {}));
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
    queueMicrotask(() =>
      this.frame({ headers: frame.headers, errcode: FakeSocket.accept ? 0 : 40_001 }),
    );
  }
  close() {
    this.emit("close", {});
  }
  frame(value: unknown) {
    this.emit("message", { data: JSON.stringify(value) });
  }
  message(extra: Record<string, unknown> = {}) {
    this.frame({
      cmd: "aibot_msg_callback",
      headers: { req_id: "r1" },
      body: {
        msgid: "m1",
        aibotid: "bot123",
        chattype: "single",
        from: { userid: "alice" },
        msgtype: "text",
        text: { content: " hello " },
        ...extra,
      },
    });
  }
}

async function ready(patch = {}, extra = {}) {
  FakeSocket.all = [];
  FakeSocket.accept = true;
  const sink = collector();
  const transport = createWeComTransport(
    {
      connection: connection({ credentials, ...patch }),
      directory: dir,
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      ...extra,
    },
    { WebSocket: FakeSocket, sleep: pause },
  );
  await transport.start();
  await until(() => transport.status().state === "online");
  return { transport, sink, socket: FakeSocket.all[0]! };
}

it("subscribes, delivers a listed sender and pushes the reply to the chat", async () => {
  const { transport, sink, socket } = await ready();
  expect(socket.url).toBe("wss://openws.work.weixin.qq.com");
  expect(socket.sent[0]).toMatchObject({
    cmd: "aibot_subscribe",
    body: { bot_id: "bot123", secret: "wecom_secret" },
  });
  socket.message({ msgid: "x", from: { userid: "mallory" } });
  socket.message();
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    platform: "wecom",
    channelId: "alice",
    userId: "alice",
    text: "hello",
    chatKind: "dm",
  });
  await sink.deliveries[0]!.reply("done @all", new AbortController().signal);
  expect(socket.sent.at(-1)).toMatchObject({
    cmd: "aibot_send_msg",
    body: { chatid: "alice", msgtype: "markdown", markdown: { content: "done @\u200ball" } },
  });
  FakeSocket.accept = false;
  await expect(sink.deliveries[0]!.reply("x", new AbortController().signal)).rejects.toThrow(
    "CHANNEL_WECOM_REPLY_FAILED",
  );
  await transport.stop();
});

it("takes a group message only from a listed group and drops the mention", async () => {
  const { transport, sink, socket } = await ready();
  const group = { chattype: "group", text: { content: "@Amble status" } };
  socket.message({ ...group, msgid: "g1", chatid: "other" });
  socket.message({ ...group, msgid: "g2", chatid: "room" });
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({ eventId: "g2", text: "status" });
  await transport.stop();
});

it("pairs an unknown direct sender without reading the text", async () => {
  const seen: unknown[] = [];
  const { transport, sink, socket } = await ready(
    { allowedUserIds: [], allowedChannelIds: [], dmPolicy: "pairing" },
    {
      pairing: {
        request: async (sender: unknown) => (seen.push(sender), "Pairing code: ABCD1234"),
      },
    },
  );
  socket.message({ from: { userid: "newcomer" }, text: { content: "PRIVATE" } });
  await until(() => socket.sent.some((frame) => frame.cmd === "aibot_send_msg"));
  expect(JSON.stringify([seen, socket.sent.slice(1)])).not.toContain("PRIVATE");
  expect(sink.deliveries).toHaveLength(0);
  await transport.stop();
});

it("stays off after another connection takes the bot over", async () => {
  const { transport, socket } = await ready();
  socket.frame({
    cmd: "aibot_event_callback",
    body: { event: { eventtype: "disconnected_event" } },
  });
  await delay(30);
  expect(transport.status().diagnosticCode).toBe("CHANNEL_WECOM_REPLACED");
  expect(FakeSocket.all).toHaveLength(1);
  await transport.stop();
});

it("gives up on refused credentials with a fixed code", async () => {
  FakeSocket.all = [];
  FakeSocket.accept = false;
  const transport = createWeComTransport(
    {
      connection: connection({ credentials }),
      directory: dir,
      signal: new AbortController().signal,
      onMessage: collector().onMessage,
    },
    { WebSocket: FakeSocket, sleep: pause },
  );
  await transport.start();
  await until(() => FakeSocket.all.length === 3);
  await delay(30);
  expect(FakeSocket.all).toHaveLength(3);
  expect(transport.status()).toEqual({
    state: "failed",
    diagnosticCode: "CHANNEL_WECOM_AUTH_FAILED",
  });
  await transport.stop();
});
