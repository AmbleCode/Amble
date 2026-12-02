import { expect, it } from "vitest";
import { createZulipTransport } from "./zulip.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const credentials = {
  platform: "zulip" as const,
  serverUrl: "https://zulip.example.org",
  email: "bot-bot@zulip.example.org",
  apiKey: "zulip_api_secret",
};
const AUTH = `Basic ${Buffer.from(`${credentials.email}:${credentials.apiKey}`).toString("base64")}`;

interface Call {
  method: string;
  url: string;
  auth: string;
  body: URLSearchParams;
}
const message = (extra: Record<string, unknown>) => ({
  id: 100,
  type: "private",
  sender_id: 7,
  content: "hello",
  timestamp: 1_700_000_000,
  display_recipient: [{ id: 7 }, { id: 1 }],
  ...extra,
});

/** A scripted Zulip: register once, hand out the queued event batches, then hold the long poll. */
function server(batches: Record<string, unknown>[][], options: { status?: number } = {}) {
  const calls: Call[] = [];
  const queue = [...batches];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const parsed = new URL(url);
    calls.push({
      method: init.method ?? "GET",
      url: `${parsed.origin}${parsed.pathname}`,
      auth: (init.headers as Record<string, string>).authorization!,
      body: new URLSearchParams(
        init.method === "POST" ? (init.body as string) : parsed.searchParams.toString(),
      ),
    });
    if (options.status) return json({ msg: "zulip_api_secret leaked" }, options.status);
    if (parsed.pathname.endsWith("/users/me")) return json({ user_id: 1, full_name: "Amble Bot" });
    if (parsed.pathname.endsWith("/register")) return json({ queue_id: "q1", last_event_id: -1 });
    if (parsed.pathname.endsWith("/events")) {
      const next = queue.shift();
      if (next) return json({ events: next });
      return new Promise<Response>((_resolve, reject) =>
        init.signal?.addEventListener("abort", () => reject(new Error("aborted"))),
      );
    }
    return json({ result: "success" });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}
const event = (id: number, msg: Record<string, unknown>, flags: string[] = []) => ({
  id,
  type: "message",
  message: msg,
  flags,
});

async function start(batches: Record<string, unknown>[][], patch = {}) {
  const sink = collector();
  const fake = server(batches);
  const transport = createZulipTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["7"],
        allowedChannelIds: ["42"],
        ...patch,
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    { fetch: fake.fetchImpl, sleep: async () => undefined },
  );
  await transport.start();
  return { transport, sink, ...fake };
}

it("registers a queue with the bot's credentials and delivers a listed person's direct message", async () => {
  const h = await start([
    [
      event(0, message({ sender_id: 9, content: "STRANGER" })),
      event(1, message({ sender_id: 1, content: "own echo" })),
      event(
        2,
        message({ display_recipient: [{ id: 7 }, { id: 8 }, { id: 1 }], content: "group dm" }),
      ),
      event(3, message({ id: 101 })),
    ],
  ]);
  await until(() => h.sink.deliveries.length === 1);
  expect(h.transport.status().state).toBe("online");
  expect(h.calls.every((call) => call.auth === AUTH)).toBe(true);
  expect(h.calls.find((call) => call.url.endsWith("/register"))!.body.get("apply_markdown")).toBe(
    "false",
  );
  expect(h.sink.deliveries[0]!.message).toMatchObject({
    platform: "zulip",
    eventId: "101",
    userId: "7",
    channelId: "7",
    text: "hello",
    chatKind: "dm",
  });
  await h.sink.deliveries[0]!.reply("done @**all**", new AbortController().signal);
  const sent = h.calls.find((call) => call.url.endsWith("/messages"))!;
  expect(Object.fromEntries(sent.body)).toEqual({
    type: "private",
    to: "[7]",
    content: "done @​**all**",
  });
  // The next poll resumes after the last event id seen.
  await until(() => h.calls.filter((call) => call.url.endsWith("/events")).length >= 2);
  expect(h.calls.filter((call) => call.url.endsWith("/events"))[1]!.body.get("last_event_id")).toBe(
    "3",
  );
  expect(JSON.stringify(h.transport.status())).not.toContain("zulip_api");
  await h.transport.stop();
  expect(h.transport.status().state).toBe("disabled");
});

it("answers in a listed stream only when mentioned, and replies in the same topic", async () => {
  const stream = (id: number, extra: Record<string, unknown> = {}) =>
    message({
      id,
      type: "stream",
      stream_id: 42,
      subject: "planning",
      content: "@**Amble Bot** what next",
      display_recipient: "general",
      ...extra,
    });
  const h = await start([
    [
      event(1, stream(200)),
      event(2, stream(201, { stream_id: 43 }), ["mentioned"]),
      event(3, stream(202, { sender_id: 9 }), ["mentioned"]),
      event(4, stream(203), ["mentioned"]),
    ],
  ]);
  await until(() => h.sink.deliveries.length === 1);
  expect(h.sink.deliveries[0]!.message).toMatchObject({
    eventId: "203",
    channelId: "42",
    text: "what next",
    threadId: "zulip:42:planning",
    chatKind: "group",
  });
  await h.sink.deliveries[0]!.reply("ok", new AbortController().signal);
  expect(Object.fromEntries(h.calls.find((call) => call.url.endsWith("/messages"))!.body)).toEqual({
    type: "stream",
    to: "42",
    topic: "planning",
    content: "ok",
  });
  await h.transport.stop();
});

it("pairs an unknown direct sender and reads nothing of their text", async () => {
  const sink = collector();
  const fake = server([[event(1, message({ sender_id: 55, content: "PRIVATE" }))]]);
  const transport = createZulipTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: [],
        allowedChannelIds: [],
        dmPolicy: "pairing",
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      pairing: { request: async () => "Pairing code: ABCD1234" },
    },
    { fetch: fake.fetchImpl, sleep: async () => undefined },
  );
  await transport.start();
  await until(() => fake.calls.some((call) => call.url.endsWith("/messages")));
  const sent = fake.calls.find((call) => call.url.endsWith("/messages"))!;
  expect(sent.body.get("to")).toBe("[55]");
  expect(sent.body.get("content")).toBe("Pairing code: ABCD1234");
  expect(sink.deliveries).toHaveLength(0);
  await transport.stop();
});

it("fails with a fixed code and no secret when the key is rejected", async () => {
  const fake = server([], { status: 401 });
  const transport = createZulipTransport(
    {
      connection: connection({ credentials }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: async () => undefined,
    },
    { fetch: fake.fetchImpl, sleep: async () => undefined },
  );
  await transport.start();
  await until(() => transport.status().state === "failed");
  expect(transport.status()).toEqual({
    state: "failed",
    diagnosticCode: "CHANNEL_ZULIP_AUTH_FAILED",
  });
  await transport.stop();
});
