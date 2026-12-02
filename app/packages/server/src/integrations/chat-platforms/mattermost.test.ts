import { expect, it } from "vitest";
import { createMattermostTransport } from "./mattermost.js";
import type { MinimalWebSocket } from "./extra-common.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const credentials = {
  platform: "mattermost" as const,
  serverUrl: "https://mm.example.org",
  botToken: "mm_secret_token",
};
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
  raw(data: string) {
    this.emit("message", { data });
  }
  push(post: Record<string, unknown>) {
    this.raw(JSON.stringify({ event: "posted", data: { post: JSON.stringify(post) } }));
  }
}
const post = (user: string, message: string, id: string, extra = {}) => ({
  id,
  user_id: user,
  channel_id: "room",
  message,
  type: "",
  create_at: 1_700_000_000_000,
  ...extra,
});

it("authenticates the stream, filters senders, and replies in thread", async () => {
  const sink = collector();
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return url.endsWith("/users/me") ? json({ id: "botid" }) : json({ id: "p" });
  }) as unknown as typeof fetch;
  const transport = createMattermostTransport(
    {
      connection: connection({ credentials }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    { fetch: fetchImpl, WebSocket: FakeSocket, sleep: async () => undefined },
  );
  await transport.start();
  await until(() => !!FakeSocket.last && FakeSocket.last.sent.length > 0);
  expect(FakeSocket.last.url).toBe("wss://mm.example.org/api/v4/websocket");
  expect(JSON.parse(FakeSocket.last.sent[0]!).data.token).toBe("mm_secret_token");
  FakeSocket.last.raw('{"event":"hello"}');
  expect(transport.status().state).toBe("online");
  const hostile = post("mallory", "x", "p0");
  Object.defineProperty(hostile, "message", {
    get() {
      throw new Error("body read");
    },
    enumerable: false,
  });
  // The hostile object serialises without its message; authorisation fails first anyway.
  FakeSocket.last.push(hostile);
  FakeSocket.last.push(post("botid", "echo", "p1"));
  FakeSocket.last.push(post("alice", "system", "p2", { type: "system_join_channel" }));
  FakeSocket.last.push(post("alice", "hi", "p3", { root_id: "root1" }));
  await until(() => sink.deliveries.length > 0);
  expect(sink.deliveries).toHaveLength(1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    eventId: "p3",
    threadId: "mattermost:room:root1",
    text: "hi",
  });
  await sink.deliveries[0]!.reply("@all done", new AbortController().signal);
  const sent = calls.find((c) => c.url.endsWith("/posts"))!;
  expect(JSON.parse(sent.init.body as string)).toEqual({
    channel_id: "room",
    message: "@​all done",
    root_id: "root1",
  });
  expect((sent.init.headers as Record<string, string>).authorization).toBe(
    "Bearer mm_secret_token",
  );
  expect(JSON.stringify(transport.status())).not.toContain("mm_secret");
  await transport.stop();
});

it("fails with a fixed code when the token is rejected", async () => {
  const transport = createMattermostTransport(
    {
      connection: connection({ credentials }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: async () => undefined,
    },
    {
      fetch: (async () =>
        json({ message: "mm_secret_token leaked" }, 401)) as unknown as typeof fetch,
      WebSocket: FakeSocket,
    },
  );
  await transport.start();
  await until(() => transport.status().state === "failed");
  expect(transport.status()).toEqual({
    state: "failed",
    diagnosticCode: "CHANNEL_MATTERMOST_AUTH_FAILED",
  });
  await transport.stop();
});
