import { expect, it } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { createSynologyChatTransport } from "./synology-chat.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const token = "0123456789abcdef0123456789abcdef";
const credentials = {
  platform: "synology-chat" as const,
  incomingUrl:
    "https://nas.example.com/webapi/entry.cgi?api=SYNO.Chat.External&method=incoming&version=2&token=abc",
  token,
};
const url = "https://channel-agent.example/api/channel-agent/bot-1";
const form = (values: Record<string, string>) => new URLSearchParams(values).toString();
const post = (values: Record<string, string>, headers: Record<string, string> = {}) =>
  new Request("https://channel-agent.invalid/api/channel-agent/bot-1", {
    method: "POST",
    body: form(values),
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
  });

function make(
  config: ChannelAgentConnectionConfig,
  options: { fetchImpl?: typeof fetch; pairing?: boolean } = {},
) {
  const sink = collector();
  const diagnostics: string[] = [];
  const pairing: { userId: string; channelId: string }[] = [];
  const calls: { url: string; body: string }[] = [];
  const transport = createSynologyChatTransport(
    {
      connection: config,
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      onDiagnostic: (code: string) => diagnostics.push(code),
      ...(options.pairing
        ? {
            pairing: {
              request: async (sender: { userId: string; channelId: string }) => {
                pairing.push(sender);
                return "Your code is ABCDEFGH";
              },
              ignored: () => undefined,
            },
          }
        : {}),
    },
    {
      fetch:
        options.fetchImpl ??
        ((async (input: string, init: RequestInit) => {
          calls.push({ url: input, body: init.body as string });
          return json({}, 200);
        }) as unknown as typeof fetch),
    },
  );
  return { transport, sink, diagnostics, pairing, calls };
}

async function ready(patch: Partial<ChannelAgentConnectionConfig> = {}) {
  const made = make(
    connection({
      credentials,
      allowedUserIds: ["123456"],
      allowedChannelIds: [],
      publicWebhookUrl: url,
      ...patch,
    }),
  );
  await made.transport.start();
  return made;
}

it("compares the token before any field is used", async () => {
  const { transport, sink, diagnostics } = await ready();
  expect(
    (await transport.handleWebhook!(post({ token: "wrong", user_id: "123456", text: "hi" })))
      .status,
  ).toBe(401);
  expect(diagnostics).toContain("CHANNEL_SYNOLOGY_TOKEN_INVALID");
  expect(sink.deliveries).toHaveLength(0);
  expect((await transport.handleWebhook!(post({ user_id: "123456", text: "hi" }))).status).toBe(
    401,
  );
});

it("accepts the token from the body or a documented header", async () => {
  const { transport } = await ready();
  expect(
    (await transport.handleWebhook!(post({ token, user_id: "123456", text: "hi" }))).status,
  ).toBe(204);
  expect(
    (
      await transport.handleWebhook!(
        post({ user_id: "123456", text: "again" }, { "x-synology-token": token }),
      )
    ).status,
  ).toBe(204);
});

it("delivers a listed person's direct message", async () => {
  const { transport, sink } = await ready();
  await transport.handleWebhook!(post({ token, user_id: "999", text: "hello" }));
  expect(sink.deliveries).toHaveLength(0);
  await transport.handleWebhook!(
    post({ token, user_id: "123456", text: "hello", post_id: "post-9" }),
  );
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    platform: "synology-chat",
    eventId: "synology:post-9",
    channelId: "123456",
    userId: "123456",
    chatKind: "dm",
    text: "hello",
  });
});

it("posts a direct message through the incoming webhook", async () => {
  const { transport, sink, calls } = await ready();
  await transport.handleWebhook!(post({ token, user_id: "123456", text: "hello" }));
  await until(() => sink.deliveries.length === 1);
  await sink.deliveries[0]!.reply("answer", new AbortController().signal);
  const payload = JSON.parse(new URLSearchParams(calls[0]!.body).get("payload")!);
  expect(payload).toEqual({ text: "answer", user_ids: [123456] });
});

it("offers pairing to an unknown direct sender", async () => {
  const made = make(
    connection({
      credentials,
      allowedUserIds: ["123456"],
      allowedChannelIds: [],
      dmPolicy: "pairing",
      publicWebhookUrl: url,
    }),
    { pairing: true },
  );
  await made.transport.start();
  await made.transport.handleWebhook!(post({ token, user_id: "777", text: "hi" }));
  await until(() => made.pairing.length === 1);
  expect(made.pairing[0]).toEqual({ userId: "777", channelId: "777" });
  expect(made.sink.deliveries).toHaveLength(0);
});
