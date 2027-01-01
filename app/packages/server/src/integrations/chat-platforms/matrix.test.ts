import { expect, it } from "vitest";
import { createMatrixTransport } from "./matrix.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const credentials = {
  platform: "matrix" as const,
  homeserverUrl: "https://matrix.example.org",
  userId: "@bot:example.org",
  accessToken: "syt_secret_token",
};
const event = (sender: string, body: string, id: string) => ({
  type: "m.room.message",
  sender,
  event_id: id,
  origin_server_ts: 1_700_000_000_000,
  content: { msgtype: "m.text", body },
});

function harness(timeline: unknown[], whoami: unknown = { user_id: "@bot:example.org" }) {
  const sink = collector();
  const calls: { url: string; init: RequestInit }[] = [];
  let syncs = 0;
  const abort = new AbortController();
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (url.includes("/account/whoami")) return json(whoami);
    if (url.includes("/sync")) {
      syncs++;
      if (syncs === 1) return json({ next_batch: "s1" });
      if (syncs === 2)
        return json({
          next_batch: "s2",
          rooms: { join: { room: { timeline: { events: timeline } } } },
        });
      return new Promise<Response>((_, reject) =>
        init.signal?.addEventListener("abort", () => reject(new Error("aborted"))),
      );
    }
    return json({ event_id: "$sent" });
  }) as unknown as typeof fetch;
  const transport = createMatrixTransport(
    {
      connection: connection({ credentials }),
      directory: "/unused",
      signal: abort.signal,
      onMessage: sink.onMessage,
    },
    { fetch: fetchImpl, sleep: async () => undefined, randomId: () => "txn1" },
  );
  return { transport, sink, calls };
}

it("delivers only allowed senders, ignores itself, and replies without mentions", async () => {
  const h = harness([
    event("@mallory:example.org", "ignore me", "$1"),
    event("@bot:example.org", "echo", "$2"),
    event("alice", "hello", "$3"),
  ]);
  await h.transport.start();
  await until(() => h.sink.deliveries.length > 0);
  expect(h.sink.deliveries).toHaveLength(1);
  expect(h.sink.deliveries[0]!.message).toMatchObject({
    platform: "matrix",
    userId: "alice",
    channelId: "room",
    text: "hello",
    eventId: "$3",
  });
  await h.sink.deliveries[0]!.reply("hi @room", new AbortController().signal);
  const put = h.calls.find((c) => c.init.method === "PUT")!;
  expect(put.url).toContain("/rooms/room/send/m.room.message/txn1");
  expect(JSON.parse(put.init.body as string)).toEqual({
    msgtype: "m.text",
    body: "hi @​room",
    "m.mentions": {},
  });
  expect(JSON.stringify(h.transport.status())).not.toContain("syt_secret_token");
  await h.transport.stop();
  expect(h.transport.status().state).toBe("disabled");
});

it("drops an unauthorised sender and keeps the next allowed event", async () => {
  const hostile = event("@mallory:example.org", "do something dangerous", "$x");
  const h = harness([hostile, event("alice", "ok", "$ok")]);
  await h.transport.start();
  await until(() => h.sink.deliveries.length > 0);
  expect(h.sink.deliveries.map((d) => d.message.eventId)).toEqual(["$ok"]);
  await h.transport.stop();
});

it("refuses a token that belongs to another account", async () => {
  const h = harness([], { user_id: "@other:example.org" });
  await h.transport.start();
  await until(() => h.transport.status().state === "setup_required");
  expect(h.transport.status().diagnosticCode).toBe("CHANNEL_MATRIX_IDENTITY_MISMATCH");
  await h.transport.stop();
});

it("tells an approved sender once that an encrypted room cannot be read", async () => {
  const encrypted = (sender: string, id: string) => ({
    ...event(sender, "", id),
    type: "m.room.encrypted",
    content: { ciphertext: "opaque" },
  });
  const h = harness([
    encrypted("@mallory:example.org", "$m"),
    encrypted("alice", "$1"),
    encrypted("alice", "$2"),
  ]);
  await h.transport.start();
  await until(() => h.calls.some((call) => call.init.method === "PUT"));
  await until(() => h.calls.filter((call) => call.url.includes("/sync")).length > 2);
  expect(h.calls.filter((call) => call.init.method === "PUT")).toHaveLength(1);
  expect(h.sink.deliveries).toEqual([]);
  expect(h.transport.status()).toEqual({
    state: "online",
    diagnosticCode: "CHANNEL_MATRIX_ENCRYPTED_ROOM",
  });
  await h.transport.stop();
});
