import { createHmac } from "node:crypto";
import { expect, it } from "vitest";
import { createLineTransport } from "./line.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const credentials = {
  platform: "line" as const,
  channelSecret: "line_channel_secret",
  channelAccessToken: "line_access_token",
};
const url = "https://channel-agent.example/api/channel-agent/bot-1";
const sign = (body: string, secret = credentials.channelSecret) =>
  createHmac("sha256", secret).update(body).digest("base64");
const event = (source: Record<string, unknown>, message: Record<string, unknown>, id = "evt1") => ({
  type: "message",
  webhookEventId: id,
  timestamp: 1_700_000_000_000,
  replyToken: "tok1",
  source,
  message: { id: "m1", type: "text", text: "hello", ...message },
});
const post = (body: string, signature?: string) =>
  new Request("https://channel-agent.invalid/api/channel-agent/bot-1", {
    method: "POST",
    body,
    headers: signature ? { "x-line-signature": signature } : {},
  });
const send = (transport: ReturnType<typeof createLineTransport>, ...events: unknown[]) => {
  const body = JSON.stringify({ destination: "Ubot", events });
  return transport.handleWebhook!(post(body, sign(body)));
};

async function ready(patch = {}, fetchImpl?: typeof fetch) {
  const sink = collector();
  const diagnostics: string[] = [];
  const calls: { url: string; body: Record<string, unknown>; auth: string }[] = [];
  const transport = createLineTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["Ualice"],
        allowedChannelIds: ["Cgroup"],
        publicWebhookUrl: url,
        ...patch,
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      onDiagnostic: (code: string) => diagnostics.push(code),
    },
    {
      now: () => 1_700_000_000_000,
      fetch:
        fetchImpl ??
        ((async (u: string, init: RequestInit) => {
          calls.push({
            url: u,
            body: JSON.parse(init.body as string),
            auth: (init.headers as Record<string, string>).authorization!,
          });
          return json({});
        }) as unknown as typeof fetch),
    },
  );
  await transport.start();
  return { transport, sink, calls, diagnostics };
}

it("rejects unsigned and wrongly signed callbacks before parsing", async () => {
  const { transport, sink, diagnostics } = await ready();
  expect((await transport.handleWebhook!(post("{{{"))).status).toBe(401);
  expect((await transport.handleWebhook!(post("{{{", sign("{{{", "other")))).status).toBe(401);
  expect(diagnostics).toContain("CHANNEL_LINE_SIGNATURE_INVALID");
  expect(sink.deliveries).toHaveLength(0);
  // A correctly signed non-JSON body is a bad request, not a crash.
  expect((await transport.handleWebhook!(post("{{{", sign("{{{")))).status).toBe(400);
  // The console's verify button sends no events.
  expect((await send(transport)).status).toBe(200);
});

it("delivers a listed user's direct message and replies with the token, then pushes", async () => {
  const { transport, sink, calls } = await ready();
  await send(transport, event({ type: "user", userId: "Umallory" }, {}, "e0"));
  expect(sink.deliveries).toHaveLength(0);
  expect((await send(transport, event({ type: "user", userId: "Ualice" }, {}))).status).toBe(200);
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    platform: "line",
    eventId: "evt1",
    channelId: "Ualice",
    userId: "Ualice",
    chatKind: "dm",
  });
  await sink.deliveries[0]!.reply("**ok**", new AbortController().signal);
  expect(calls[0]).toMatchObject({
    url: "https://api.line.me/v2/bot/message/reply",
    auth: "Bearer line_access_token",
    body: { replyToken: "tok1", messages: [{ type: "text", text: "ok" }] },
  });
  // The token is single use: the next answer goes through push.
  await sink.deliveries[0]!.reply("again", new AbortController().signal);
  expect(calls[1]).toMatchObject({
    url: "https://api.line.me/v2/bot/message/push",
    body: { to: "Ualice" },
  });
});

it("falls back to push when the reply token is rejected", async () => {
  const urls: string[] = [];
  const { transport, sink } = await ready({}, (async (u: string) => {
    urls.push(u);
    return u.endsWith("/reply") ? json({}, 400) : json({});
  }) as unknown as typeof fetch);
  await send(transport, event({ type: "user", userId: "Ualice" }, {}));
  await until(() => sink.deliveries.length === 1);
  await sink.deliveries[0]!.reply("hi", new AbortController().signal);
  expect(urls.map((entry) => entry.split("/").pop())).toEqual(["reply", "push"]);
});

it("admits a group only when the group and user are listed and the bot is mentioned", async () => {
  const { transport, sink } = await ready();
  const mention = { mention: { mentionees: [{ isSelf: true }] } };
  const group = { type: "group", groupId: "Cgroup", userId: "Ualice" };
  await send(transport, event(group, {}, "g1"));
  await send(transport, event({ ...group, groupId: "Cother" }, mention, "g2"));
  await send(transport, event({ ...group, userId: "Umallory" }, mention, "g3"));
  expect(sink.deliveries).toHaveLength(0);
  await send(transport, event(group, mention, "g4"));
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({ channelId: "Cgroup", chatKind: "group" });
});

it("pairs an unknown direct sender and reads nothing of their text", async () => {
  const sink = collector();
  const calls: string[] = [];
  const transport = createLineTransport(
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
      now: () => 1_700_000_000_000,
      fetch: (async (_u: string, init: RequestInit) => {
        calls.push(init.body as string);
        return json({});
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  await send(transport, event({ type: "user", userId: "Unew" }, { text: "PRIVATE" }));
  await until(() => calls.length === 1);
  expect(calls[0]).toContain("Pairing code: ABCD1234");
  expect(calls[0]).not.toContain("PRIVATE");
  expect(sink.deliveries).toHaveLength(0);
});

it("never puts the credentials in status and stops answering after stop", async () => {
  const { transport } = await ready();
  expect(JSON.stringify(transport.status())).not.toContain("line_");
  await transport.stop();
  expect((await send(transport, event({ type: "user", userId: "Ualice" }, {}))).status).toBe(404);
});
