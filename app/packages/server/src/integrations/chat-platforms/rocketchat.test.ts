import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { expect, it } from "vitest";
import { createRocketChatTransport } from "./rocketchat.js";
import type { MinimalWebSocket } from "./extra-common.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const credentials = {
  platform: "rocketchat" as const,
  serverUrl: "https://chat.example.org",
  userId: "botid",
  authToken: "rc_auth_secret",
};
const NOW = 1_700_000_000_000;
/** A realtime socket that never opens, so the transport uses its REST poll. */
class BrokenSocket implements MinimalWebSocket {
  constructor(readonly url: string) {
    queueMicrotask(() => this.listeners.error?.forEach((listener) => listener({})));
  }
  private listeners: Record<string, ((event: never) => void)[]> = {};
  addEventListener(type: string, listener: (event: never) => void) {
    (this.listeners[type] ??= []).push(listener);
  }
  send() {}
  close() {}
}
const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();
const message = (id: string, user: string, extra: Record<string, unknown> = {}) => ({
  _id: id,
  rid: "room1",
  msg: "hello",
  ts: at(1_000),
  _updatedAt: at(1_000),
  u: { _id: user, username: user },
  mentions: [],
  ...extra,
});

interface Call {
  method: string;
  path: string;
  headers: Record<string, string>;
  query: URLSearchParams;
  body?: Record<string, unknown>;
}
function server(options: { rooms?: Record<string, unknown>[]; status?: number } = {}) {
  const calls: Call[] = [];
  const pending: Record<string, Record<string, unknown>[]> = {};
  const rooms = options.rooms ?? [{ rid: "dm1", t: "d" }];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const parsed = new URL(url);
    calls.push({
      method: init.method ?? "GET",
      path: parsed.pathname,
      headers: init.headers as Record<string, string>,
      query: parsed.searchParams,
      ...(init.body ? { body: JSON.parse(init.body as string) } : {}),
    });
    if (options.status) return json({ error: "rc_auth_secret leaked" }, options.status);
    if (parsed.pathname.endsWith("/me")) return json({ _id: "botid", username: "amble" });
    if (parsed.pathname.endsWith("/subscriptions.get")) return json({ update: rooms });
    if (parsed.pathname.endsWith("/chat.syncMessages")) {
      const room = parsed.searchParams.get("roomId")!;
      const updated = pending[room] ?? [];
      pending[room] = [];
      return json({ result: { updated, deleted: [] } });
    }
    return json({ success: true });
  }) as unknown as typeof fetch;
  return { calls, pending, fetchImpl };
}

async function start(fake: ReturnType<typeof server>, patch = {}) {
  const sink = collector();
  const transport = createRocketChatTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["alice"],
        allowedChannelIds: ["room1"],
        ...patch,
      }),
      directory: mkdtempSync(path.join(os.tmpdir(), "amble-rc-")),
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    {
      fetch: fake.fetchImpl,
      WebSocket: BrokenSocket,
      now: () => NOW,
      sleep: (signal, ms) => delay(Math.min(ms, 5), undefined, { signal }).catch(() => undefined),
    },
  );
  await transport.start();
  return { transport, sink };
}

it("authenticates with the bot's id and token and delivers a listed person's direct message", async () => {
  const fake = server();
  const h = await start(fake);
  await until(() => h.transport.status().state === "online");
  fake.pending.dm1 = [
    message("m0", "mallory", { rid: "dm1" }),
    message("m1", "botid", { rid: "dm1" }),
    message("m2", "alice", { rid: "dm1", t: "uj" }),
    message("m3", "alice", { rid: "dm1", ts: at(-5_000) }),
    message("m4", "alice", { rid: "dm1" }),
  ];
  await until(() => h.sink.deliveries.length === 1);
  expect(fake.calls[0]!.headers).toMatchObject({
    "x-user-id": "botid",
    "x-auth-token": "rc_auth_secret",
  });
  expect(h.sink.deliveries[0]!.message).toMatchObject({
    platform: "rocketchat",
    eventId: "m4",
    userId: "alice",
    channelId: "dm1",
    text: "hello",
    chatKind: "dm",
  });
  await h.sink.deliveries[0]!.reply("done @all", new AbortController().signal);
  const sent = fake.calls.find((call) => call.path.endsWith("/chat.postMessage"))!;
  expect(sent.body).toEqual({ roomId: "dm1", text: "done @​all" });
  // An edit of the same message later is not a new message.
  fake.pending.dm1 = [message("m4", "alice", { rid: "dm1", _updatedAt: at(9_000) })];
  await until(() => fake.pending.dm1!.length === 0);
  await delay(20);
  expect(h.sink.deliveries).toHaveLength(1);
  expect(JSON.stringify(h.transport.status())).not.toContain("rc_auth");
  await h.transport.stop();
  expect(h.transport.status().state).toBe("disabled");
});

it("answers in a listed channel only when mentioned and polls only listed rooms", async () => {
  const fake = server({
    rooms: [
      { rid: "room1", t: "c" },
      { rid: "other", t: "c" },
    ],
  });
  const h = await start(fake);
  await until(() => h.transport.status().state === "online");
  fake.pending.room1 = [
    message("g1", "alice", { msg: "no mention" }),
    message("g2", "mallory", { mentions: [{ _id: "botid" }] }),
    message("g3", "alice", { msg: "@amble what now", mentions: [{ _id: "botid" }], tmid: "t9" }),
  ];
  await until(() => h.sink.deliveries.length === 1);
  expect(h.sink.deliveries[0]!.message).toMatchObject({
    eventId: "g3",
    text: "what now",
    chatKind: "group",
    threadId: "rocketchat:room1:t9",
  });
  await h.sink.deliveries[0]!.reply("ok", new AbortController().signal);
  expect(fake.calls.find((call) => call.path.endsWith("/chat.postMessage"))!.body).toEqual({
    roomId: "room1",
    text: "ok",
    tmid: "t9",
  });
  expect(fake.calls.some((call) => call.query.get("roomId") === "other")).toBe(false);
  await h.transport.stop();
});

it("pairs an unknown direct sender and reads nothing of their text", async () => {
  const fake = server();
  const sink = collector();
  const transport = createRocketChatTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: [],
        allowedChannelIds: [],
        dmPolicy: "pairing",
      }),
      directory: mkdtempSync(path.join(os.tmpdir(), "amble-rc-")),
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      pairing: { request: async () => "Pairing code: ABCD1234" },
    },
    {
      fetch: fake.fetchImpl,
      WebSocket: BrokenSocket,
      now: () => NOW,
      sleep: (signal, ms) => delay(Math.min(ms, 5), undefined, { signal }).catch(() => undefined),
    },
  );
  await transport.start();
  await until(() => fake.calls.some((call) => call.path.endsWith("/chat.syncMessages")));
  fake.pending.dm1 = [message("p1", "newcomer", { rid: "dm1", msg: "PRIVATE" })];
  await until(() => fake.calls.some((call) => call.path.endsWith("/chat.postMessage")));
  expect(fake.calls.find((call) => call.path.endsWith("/chat.postMessage"))!.body).toEqual({
    roomId: "dm1",
    text: "Pairing code: ABCD1234",
  });
  expect(sink.deliveries).toHaveLength(0);
  await transport.stop();
});

it("fails with a fixed code and no secret when the token is rejected", async () => {
  const fake = server({ status: 401 });
  const h = await start(fake);
  await until(() => h.transport.status().state === "failed");
  expect(h.transport.status()).toEqual({
    state: "failed",
    diagnosticCode: "CHANNEL_ROCKETCHAT_AUTH_FAILED",
  });
  await h.transport.stop();
});

/** A scripted Rocket.Chat realtime (DDP) server. */
class DdpSocket implements MinimalWebSocket {
  static last: DdpSocket;
  static count = 0;
  sent: Record<string, unknown>[] = [];
  private listeners: Record<string, ((event: never) => void)[]> = {};
  constructor(readonly url: string) {
    DdpSocket.last = this;
    DdpSocket.count += 1;
    queueMicrotask(() => this.emit("open", {}));
  }
  addEventListener(type: string, listener: (event: never) => void) {
    (this.listeners[type] ??= []).push(listener);
  }
  emit(type: string, event: unknown) {
    for (const listener of this.listeners[type] ?? []) listener(event as never);
  }
  say(frame: unknown) {
    this.emit("message", { data: JSON.stringify(frame) });
  }
  send(data: string | Uint8Array) {
    const frame = JSON.parse(String(data)) as Record<string, unknown>;
    this.sent.push(frame);
    if (frame.msg === "connect") this.say({ msg: "connected", session: "s" });
    if (frame.msg === "method") this.say({ msg: "result", id: frame.id, result: { id: "botid" } });
    if (frame.msg === "sub") this.say({ msg: "ready", subs: [frame.id] });
  }
  close() {
    this.emit("close", {});
  }
}
const started = (patch = {}, name = "rc-realtime") => {
  const fake = server({
    rooms: [
      { rid: "dm1", t: "d" },
      { rid: "room1", t: "c" },
    ],
  });
  const sink = collector();
  const directory = mkdtempSync(path.join(os.tmpdir(), name));
  const make = () =>
    createRocketChatTransport(
      {
        connection: connection({
          credentials,
          allowedUserIds: ["alice"],
          allowedChannelIds: ["room1"],
          ...patch,
        }),
        directory,
        signal: new AbortController().signal,
        onMessage: sink.onMessage,
      },
      {
        fetch: fake.fetchImpl,
        WebSocket: DdpSocket,
        now: () => NOW,
        sleep: (signal, ms) => delay(Math.min(ms, 5), undefined, { signal }).catch(() => undefined),
      },
    );
  return { fake, sink, make };
};

it("takes messages from the realtime socket after logging in with the token and subscribing", async () => {
  DdpSocket.count = 0;
  const { fake, sink, make } = started();
  const transport = make();
  await transport.start();
  await until(() => transport.status().state === "online");
  expect(DdpSocket.last.url).toBe("wss://chat.example.org/websocket");
  expect(DdpSocket.last.sent).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        msg: "method",
        method: "login",
        params: [{ resume: "rc_auth_secret" }],
      }),
      expect.objectContaining({
        msg: "sub",
        name: "stream-room-messages",
        params: ["__my_messages__", false],
      }),
    ]),
  );
  DdpSocket.last.say({ msg: "ping" });
  expect(DdpSocket.last.sent).toContainEqual({ msg: "pong" });
  const live = (extra: Record<string, unknown>) =>
    DdpSocket.last.say({
      msg: "changed",
      collection: "stream-room-messages",
      fields: { eventName: "room", args: [message("l1", "alice", extra)] },
    });
  live({ rid: "dm1" });
  live({ rid: "unlisted", _id: "l2" });
  live({ rid: "dm1", _id: "l3", u: { _id: "mallory" } });
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    eventId: "l1",
    channelId: "dm1",
    chatKind: "dm",
  });
  // No polling request happens for live messages beyond the one catch-up after subscribing.
  expect(fake.calls.filter((call) => call.path.endsWith("/chat.syncMessages"))).toHaveLength(2);
  await transport.stop();
});

it("replays what arrived while Amble was off, from a marker kept across restarts", async () => {
  const { fake, sink, make } = started({}, "rc-replay");
  const first = make();
  await first.start();
  await until(() => first.status().state === "online");
  DdpSocket.last.say({
    msg: "changed",
    collection: "stream-room-messages",
    fields: {
      eventName: "dm1",
      args: [message("a1", "alice", { rid: "dm1", _updatedAt: at(2_000), ts: at(2_000) })],
    },
  });
  await until(() => sink.deliveries.length === 1);
  await first.stop();
  // Off: a message and an edit of an old one arrive while nothing listens.
  const second = make();
  fake.calls.length = 0;
  fake.pending.dm1 = [message("a2", "alice", { rid: "dm1", _updatedAt: at(3_000), ts: at(3_000) })];
  await second.start();
  await until(() => sink.deliveries.length === 2);
  expect(sink.deliveries[1]!.message.eventId).toBe("a2");
  // The catch-up asked from the stored marker, not from the start time.
  const sync = fake.calls.find(
    (call) => call.path.endsWith("/chat.syncMessages") && call.query.get("roomId") === "dm1",
  )!;
  expect(sync.query.get("lastUpdate")).toBe(at(2_000));
  await second.stop();
});

it("falls back to the REST poll when the realtime login is refused", async () => {
  class Refusing extends DdpSocket {
    override send(data: string | Uint8Array) {
      const frame = JSON.parse(String(data)) as Record<string, unknown>;
      if (frame.msg === "method")
        return this.say({ msg: "result", id: frame.id, error: { error: 403 } });
      super.send(data);
    }
  }
  const fake = server();
  const sink = collector();
  const diagnostics: string[] = [];
  const transport = createRocketChatTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["alice"],
        allowedChannelIds: ["room1"],
      }),
      directory: mkdtempSync(path.join(os.tmpdir(), "rc-fallback")),
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      onDiagnostic: (code: string) => diagnostics.push(code),
    },
    {
      fetch: fake.fetchImpl,
      WebSocket: Refusing,
      now: () => NOW,
      sleep: (signal, ms) => delay(Math.min(ms, 5), undefined, { signal }).catch(() => undefined),
    },
  );
  await transport.start();
  await until(() => transport.status().state === "online");
  fake.pending.dm1 = [message("f1", "alice", { rid: "dm1" })];
  await until(() => sink.deliveries.length === 1);
  expect(diagnostics).toContain("CHANNEL_ROCKETCHAT_REALTIME_FAILED");
  await transport.stop();
});
