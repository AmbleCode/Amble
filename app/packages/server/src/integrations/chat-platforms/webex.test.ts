import { createHmac } from "node:crypto";
import { expect, it } from "vitest";
import { createWebexTransport } from "./webex.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const credentials = {
  platform: "webex" as const,
  botToken: "webex_bot_token",
  webhookSecret: "webex_hook_secret",
};
const url = "https://channel-agent.example/api/channel-agent/bot-1";
const ROOM = "Y2lzY29zcGFyazovL3Jvb20vMQ";
const MSG = "Y2lzY29zcGFyazovL21lc3NhZ2UvMQ";
const sign = (body: string, secret = credentials.webhookSecret) =>
  createHmac("sha1", secret).update(body).digest("hex");
const hook = (data: Record<string, unknown> = {}) =>
  JSON.stringify({
    resource: "messages",
    event: "created",
    data: {
      id: MSG,
      roomId: ROOM,
      roomType: "direct",
      personId: "person-alice",
      personEmail: "Alice@Example.org",
      created: "2026-11-26T10:00:00.000Z",
      ...data,
    },
  });
const post = (body: string, signature?: string) =>
  new Request("https://channel-agent.invalid/api/channel-agent/bot-1", {
    method: "POST",
    body,
    headers: signature ? { "x-spark-signature": signature } : {},
  });

async function ready(patch = {}, message: Record<string, unknown> = {}) {
  const sink = collector();
  const diagnostics: string[] = [];
  const calls: { url: string; method: string; body?: Record<string, unknown> }[] = [];
  const transport = createWebexTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["alice@example.org"],
        allowedChannelIds: [],
        publicWebhookUrl: url,
        ...patch,
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      onDiagnostic: (code: string) => diagnostics.push(code),
    },
    {
      fetch: (async (u: string, init: RequestInit) => {
        calls.push({
          url: u,
          method: init.method ?? "GET",
          ...(init.body ? { body: JSON.parse(init.body as string) } : {}),
        });
        if (u.endsWith("/people/me")) return json({ id: "bot-person", displayName: "Amble Bot" });
        if (u.includes("/messages/") && init.method === "GET")
          return json({
            id: MSG,
            roomId: ROOM,
            personEmail: "alice@example.org",
            text: "hello",
            ...message,
          });
        return json({});
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  return { transport, sink, calls, diagnostics };
}

it("rejects unsigned and wrongly signed callbacks before parsing", async () => {
  const { transport, calls, diagnostics } = await ready();
  expect((await transport.handleWebhook!(post(hook()))).status).toBe(401);
  expect((await transport.handleWebhook!(post(hook(), sign(hook(), "other")))).status).toBe(401);
  expect((await transport.handleWebhook!(post("{{{", "00"))).status).toBe(401);
  expect(diagnostics).toContain("CHANNEL_WEBEX_SIGNATURE_INVALID");
  expect((await transport.handleWebhook!(post("{{{", sign("{{{")))).status).toBe(400);
  expect(calls).toHaveLength(0);
});

it("fetches the text only for a listed sender, then delivers and replies in the room", async () => {
  const { transport, sink, calls } = await ready();
  const stranger = hook({ personEmail: "mallory@example.org" });
  expect((await transport.handleWebhook!(post(stranger, sign(stranger)))).status).toBe(200);
  const own = hook({ personId: "bot-person" });
  await transport.handleWebhook!(post(own, sign(own)));
  await until(() => calls.some((call) => call.url.endsWith("/people/me")));
  // Neither the stranger's text nor the bot's own message was requested.
  expect(calls.filter((call) => call.url.includes("/messages/"))).toHaveLength(0);
  expect(sink.deliveries).toHaveLength(0);
  const good = hook();
  expect((await transport.handleWebhook!(post(good, sign(good)))).status).toBe(200);
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    platform: "webex",
    eventId: MSG,
    channelId: ROOM,
    userId: "Alice@Example.org",
    text: "hello",
    chatKind: "dm",
  });
  await sink.deliveries[0]!.reply("done @all", new AbortController().signal);
  const sent = calls.find((call) => call.method === "POST")!;
  expect(sent.url).toBe("https://webexapis.com/v1/messages");
  expect(sent.body).toEqual({ roomId: ROOM, markdown: "done @​all" });
});

it("drops a fetched message that does not match the webhook", async () => {
  const { transport, sink, calls } = await ready({}, { personEmail: "mallory@example.org" });
  const good = hook();
  await transport.handleWebhook!(post(good, sign(good)));
  await until(() => calls.some((call) => call.url.includes(`/messages/${MSG}`)));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(sink.deliveries).toHaveLength(0);
});

it("handles a group mention: strips the bot's name and replies in the thread", async () => {
  const { transport, sink, calls } = await ready(
    { allowedChannelIds: [ROOM] },
    { text: "Amble Bot summarise this" },
  );
  const body = hook({ roomType: "group" });
  await transport.handleWebhook!(post(body, sign(body)));
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({ text: "summarise this", chatKind: "group" });
  await sink.deliveries[0]!.reply("ok", new AbortController().signal);
  expect(calls.find((call) => call.method === "POST")!.body).toMatchObject({ parentId: MSG });
  const other = hook({ roomType: "group", roomId: "Y2lzY29zcGFyazovL3Jvb20vOQ" });
  await transport.handleWebhook!(post(other, sign(other)));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(sink.deliveries).toHaveLength(1);
});

it("pairs an unknown direct sender without fetching their text, and keeps the token private", async () => {
  const sink = collector();
  const calls: string[] = [];
  const transport = createWebexTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: [],
        allowedChannelIds: [],
        publicWebhookUrl: url,
        dmPolicy: "pairing",
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      pairing: { request: async () => "Pairing code: ABCD1234" },
    },
    {
      fetch: (async (u: string, init: RequestInit) => {
        calls.push(`${init.method} ${u}`);
        return json({});
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  const body = hook({ personEmail: "new@example.org" });
  await transport.handleWebhook!(post(body, sign(body)));
  await until(() => calls.length === 1);
  expect(calls[0]).toBe("POST https://webexapis.com/v1/messages");
  expect(JSON.stringify(transport.status())).not.toContain("webex_");
  await transport.stop();
  expect((await transport.handleWebhook!(post(body, sign(body)))).status).toBe(404);
});
