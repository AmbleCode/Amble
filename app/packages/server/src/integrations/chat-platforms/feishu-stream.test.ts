import { setTimeout as delay } from "node:timers/promises";
import { expect, it } from "vitest";
import { createFeishuTransport } from "./feishu.js";
import { decodeFrame, encodeFrame, type FeishuFrame, type FeishuHeader } from "./feishu-stream.js";
import type { MinimalWebSocket } from "./extra-common.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const credentials = {
  platform: "feishu" as const,
  appId: "cli_app123",
  appSecret: "feishu_app_secret",
  region: "feishu" as const,
  connectionMode: "websocket" as const,
};
const NOW = 1_700_000_000_000;
const pause = (signal: AbortSignal, ms: number) =>
  delay(Math.min(ms, 20), undefined, { signal }).catch(() => undefined);

class FakeSocket implements MinimalWebSocket {
  static last: FakeSocket;
  static opened = 0;
  sent: Uint8Array[] = [];
  private listeners: Record<string, ((event: never) => void)[]> = {};
  constructor(readonly url: string) {
    FakeSocket.last = this;
    FakeSocket.opened += 1;
    queueMicrotask(() => this.emit("open", {}));
  }
  addEventListener(type: string, listener: (event: never) => void) {
    (this.listeners[type] ??= []).push(listener);
  }
  emit(type: string, event: unknown) {
    for (const listener of this.listeners[type] ?? []) listener(event as never);
  }
  send(data: string | Uint8Array) {
    if (typeof data === "string") throw new Error("binary frames only");
    this.sent.push(data);
  }
  close() {
    this.emit("close", {});
  }
  frame(frame: FeishuFrame) {
    const bytes = encodeFrame(frame);
    this.emit("message", {
      data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    });
  }
}
const headers = (pairs: Record<string, string>): FeishuHeader[] =>
  Object.entries(pairs).map(([key, value]) => ({ key, value }));
const payloadOf = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const eventFrame = (body: unknown, extra: Record<string, string> = {}, seq = 7n): FeishuFrame => ({
  seqId: seq,
  logId: 123456789012n,
  service: 5,
  method: 1,
  headers: headers({
    type: "event",
    message_id: "m1",
    sum: "1",
    seq: "0",
    trace_id: "t",
    ...extra,
  }),
  payload: payloadOf(body),
});
const message = (patch: { app_id?: string; open_id?: string; text?: string } = {}) => ({
  schema: "2.0",
  header: {
    event_id: "ev1",
    event_type: "im.message.receive_v1",
    create_time: String(NOW),
    app_id: patch.app_id ?? credentials.appId,
  },
  event: {
    sender: { sender_type: "user", sender_id: { open_id: patch.open_id ?? "ou_alice" } },
    message: {
      message_id: "om_1",
      chat_id: "oc_dm",
      chat_type: "p2p",
      message_type: "text",
      content: JSON.stringify({ text: patch.text ?? "hello" }),
    },
  },
});

async function ready(endpoint?: () => Response) {
  const sink = collector();
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const transport = createFeishuTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["ou_alice"],
        allowedChannelIds: ["oc_group"],
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    {
      now: () => NOW,
      WebSocket: FakeSocket,
      sleep: pause,
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, body: JSON.parse(init.body as string) });
        return (
          endpoint?.() ??
          json({
            code: 0,
            data: {
              URL: "wss://msg-frontier.feishu.cn/ws/v2?device_id=d1&service_id=5",
              ClientConfig: { PingInterval: 120, ReconnectCount: -1, ReconnectInterval: 120 },
            },
          })
        );
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  return { transport, sink, calls };
}

it("round-trips the frame codec, including a large sequence id", () => {
  const frame = eventFrame({ a: 1 }, {}, 2n ** 40n + 3n);
  const decoded = decodeFrame(encodeFrame(frame));
  expect(decoded).toEqual(frame);
  expect(() => decodeFrame(Uint8Array.from([0x0a, 0xff, 0xff]))).toThrow();
});

it("connects out with the app credentials, acknowledges an event and delivers a listed sender", async () => {
  FakeSocket.opened = 0;
  const { transport, sink, calls } = await ready();
  await until(() => FakeSocket.opened === 1 && transport.status().state === "online");
  expect(calls[0]).toMatchObject({
    url: "https://open.feishu.cn/callback/ws/endpoint",
    body: { AppID: "cli_app123", AppSecret: "feishu_app_secret" },
  });
  // The first frame is the ping on the service id from the URL.
  expect(decodeFrame(FakeSocket.last.sent[0]!)).toMatchObject({
    service: 5,
    method: 0,
    headers: [{ key: "type", value: "ping" }],
  });
  FakeSocket.last.frame(eventFrame(message({ open_id: "ou_mallory" })));
  FakeSocket.last.frame(eventFrame(message({ app_id: "cli_other" })));
  FakeSocket.last.frame(eventFrame(message()));
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    platform: "feishu",
    userId: "ou_alice",
    channelId: "oc_dm",
    text: "hello",
    chatKind: "dm",
  });
  // Every event frame was acknowledged with the same ids, code 200, and a biz_rt header.
  const acks = FakeSocket.last.sent.map(decodeFrame).filter((frame) => frame.method === 1);
  expect(acks).toHaveLength(3);
  expect(JSON.parse(new TextDecoder().decode(acks[0]!.payload))).toEqual({ code: 200 });
  expect(acks[0]!.seqId).toBe(7n);
  expect(acks[0]!.headers.map((header) => header.key)).toContain("biz_rt");
  // No callback exists in this mode.
  expect(
    (await transport.handleWebhook!(new Request("https://x.invalid/", { method: "POST" }))).status,
  ).toBe(404);
  await transport.stop();
  expect(transport.status().state).toBe("disabled");
});

it("rebuilds an event sent in two frames", async () => {
  const { transport, sink } = await ready();
  await until(() => transport.status().state === "online");
  const whole = payloadOf(message({ text: "in two parts" }));
  const half = Math.floor(whole.length / 2);
  const part = (seq: string, bytes: Uint8Array) => ({
    ...eventFrame({}, { message_id: "big", sum: "2", seq }),
    payload: bytes,
  });
  FakeSocket.last.frame(part("1", whole.subarray(half)));
  expect(sink.deliveries).toHaveLength(0);
  FakeSocket.last.frame(part("0", whole.subarray(0, half)));
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message.text).toBe("in two parts");
  await transport.stop();
});

it("refuses an endpoint off the platform's domain and stops on a refused login", async () => {
  FakeSocket.opened = 0;
  const off = await ready(() =>
    json({ code: 0, data: { URL: "wss://evil.example/ws?service_id=5", ClientConfig: {} } }),
  );
  await until(() => off.transport.status().state === "failed");
  expect(off.transport.status().diagnosticCode).toBe("CHANNEL_FEISHU_STREAM_FAILED");
  expect(FakeSocket.opened).toBe(0);
  await off.transport.stop();
  const denied = await ready(() => json({ code: 514, msg: "auth failed" }));
  await until(() => denied.transport.status().state === "failed");
  expect(denied.transport.status()).toEqual({
    state: "failed",
    diagnosticCode: "CHANNEL_FEISHU_AUTH_FAILED",
  });
  expect(JSON.stringify(denied.transport.status())).not.toContain("feishu_app_secret");
  await denied.transport.stop();
});

it("fetches a direct picture from the message-resource API and delivers it with the picture", async () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 9]);
  const fetched: { url: string; auth: string }[] = [];
  const sink = collector();
  const transport = createFeishuTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["ou_alice"],
        allowedChannelIds: ["oc_group"],
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    {
      now: () => NOW,
      WebSocket: FakeSocket,
      sleep: pause,
      fetch: (async (url: string, init: RequestInit) => {
        fetched.push({ url, auth: (init.headers as Record<string, string>)?.authorization ?? "" });
        if (url.endsWith("/callback/ws/endpoint"))
          return json({
            code: 0,
            data: { URL: "wss://msg-frontier.feishu.cn/ws/v2?service_id=5", ClientConfig: {} },
          });
        if (url.endsWith("/tenant_access_token/internal"))
          return json({ code: 0, tenant_access_token: "t-secret", expire: 7200 });
        return new Response(png as BodyInit, { status: 200 });
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  await until(() => transport.status().state === "online");
  const picture = (id: string, chatType: string, content: unknown) => ({
    ...message(),
    header: { ...message().header, event_id: id },
    event: {
      ...message().event,
      message: {
        ...message().event.message,
        message_id: "om_pic",
        chat_type: chatType,
        message_type: "image",
        content: JSON.stringify(content),
      },
    },
  });
  FakeSocket.last.frame(eventFrame(picture("p1", "p2p", { image_key: "img_v3_abc" })));
  // A group picture and a key that is not a plain id are never fetched.
  FakeSocket.last.frame(eventFrame(picture("p2", "group", { image_key: "img_v3_abc" })));
  FakeSocket.last.frame(eventFrame(picture("p3", "p2p", { image_key: "../../x" })));
  await until(() => sink.deliveries.length === 1);
  expect(fetched.filter((call) => call.url.includes("/resources/"))).toEqual([
    {
      url: "https://open.feishu.cn/open-apis/im/v1/messages/om_pic/resources/img_v3_abc?type=image",
      auth: "Bearer t-secret",
    },
  ]);
  expect(sink.deliveries[0]!.message).toMatchObject({
    text: "[image]",
    chatKind: "dm",
    images: [{ mimeType: "image/png", data: Buffer.from(png).toString("base64") }],
  });
  await transport.stop();
});
