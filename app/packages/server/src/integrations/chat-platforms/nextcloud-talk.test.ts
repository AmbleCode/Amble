import { createHmac } from "node:crypto";
import { expect, it } from "vitest";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { createNextcloudTalkTransport } from "./nextcloud-talk.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const secret = "0123456789abcdef0123456789abcdef";
const credentials = {
  platform: "nextcloud-talk" as const,
  baseUrl: "https://cloud.example.com",
  botSecret: secret,
  botName: "Amble",
  dmRoomTokens: ["dm-room"],
};
const url = "https://channel-agent.example/api/channel-agent/bot-1";
const body = (over: { id?: string; room?: string; text?: string; mention?: boolean } = {}) =>
  JSON.stringify({
    type: "Create",
    actor: { type: "Person", id: "users/alice" },
    object: {
      type: "Note",
      id: over.id ?? "1567",
      name: "message",
      content: JSON.stringify({
        message: over.text ?? "hello {mention-call1}",
        parameters:
          over.mention === false ? {} : { "mention-call1": { type: "call", name: "Amble" } },
      }),
    },
    target: { type: "Collection", id: over.room ?? "room-1" },
    timestamp: 1_700_000_000,
  });
const post = (value: string, random = "a".repeat(64)) => {
  const signature = createHmac("sha256", secret).update(`${random}${value}`).digest("hex");
  return new Request("https://channel-agent.invalid/api/channel-agent/bot-1", {
    method: "POST",
    body: value,
    headers: {
      "content-type": "application/json",
      "x-nextcloud-talk-signature": signature,
      "x-nextcloud-talk-random": random,
    },
  });
};

function make(
  config: ChannelAgentConnectionConfig,
  options: { fetchImpl?: typeof fetch; pairing?: boolean } = {},
) {
  const sink = collector();
  const diagnostics: string[] = [];
  const pairing: { userId: string; channelId: string }[] = [];
  const calls: { url: string; body: string; headers: Record<string, string> }[] = [];
  const transport = createNextcloudTalkTransport(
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
          calls.push({
            url: input,
            body: init.body as string,
            headers: init.headers as Record<string, string>,
          });
          return json({}, 201);
        }) as unknown as typeof fetch),
    },
  );
  return { transport, sink, diagnostics, pairing, calls };
}

async function ready(patch: Partial<ChannelAgentConnectionConfig> = {}) {
  const made = make(
    connection({
      credentials,
      allowedUserIds: ["alice"],
      allowedChannelIds: ["room-1"],
      publicWebhookUrl: url,
      ...patch,
    }),
  );
  await made.transport.start();
  return made;
}

it("verifies the signature over random plus body before parsing", async () => {
  const { transport, sink, diagnostics } = await ready();
  const signed = post(body());
  const tampered = new Request(signed.url, {
    method: "POST",
    body: `${body()} `,
    headers: signed.headers,
  });
  expect((await transport.handleWebhook!(tampered)).status).toBe(401);
  expect(diagnostics).toContain("CHANNEL_NEXTCLOUD_SIGNATURE_INVALID");
  expect(sink.deliveries).toHaveLength(0);
  expect((await transport.handleWebhook!(post("{{{", "bad"))).status).toBe(401);
});

it("delivers an allowed room message only when the bot is mentioned", async () => {
  const { transport, sink } = await ready();
  await transport.handleWebhook!(post(body({ id: "1", mention: false, text: "hello" })));
  expect(sink.deliveries).toHaveLength(0);
  await transport.handleWebhook!(post(body({ id: "2" })));
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    platform: "nextcloud-talk",
    eventId: "nextcloud:2",
    channelId: "room-1",
    userId: "alice",
    chatKind: "group",
    text: "hello {mention-call1}",
  });
});

it("treats a listed DM room as a direct message and offers pairing", async () => {
  const made = make(
    connection({
      credentials,
      allowedUserIds: ["alice"],
      dmPolicy: "pairing",
      publicWebhookUrl: url,
    }),
    { pairing: true },
  );
  await made.transport.start();
  const payload = JSON.parse(body({ room: "dm-room", text: "hi" }));
  payload.actor.id = "users/new-person";
  await made.transport.handleWebhook!(post(JSON.stringify(payload)));
  await until(() => made.pairing.length === 1);
  expect(made.pairing[0]).toEqual({ userId: "new-person", channelId: "dm-room" });
  expect(made.sink.deliveries).toHaveLength(0);
});

it("signs the outbound bot message with the same secret", async () => {
  const { transport, sink, calls } = await ready();
  await transport.handleWebhook!(post(body()));
  await until(() => sink.deliveries.length === 1);
  await sink.deliveries[0]!.reply("answer", new AbortController().signal);
  expect(calls[0]!.url).toBe(
    "https://cloud.example.com/ocs/v2.php/apps/spreed/api/v1/bot/room-1/message",
  );
  const expected = createHmac("sha256", secret)
    .update(`${calls[0]!.headers["x-nextcloud-talk-bot-random"]}${calls[0]!.body}`)
    .digest("hex");
  expect(calls[0]!.headers["x-nextcloud-talk-bot-signature"]).toBe(expected);
  expect(JSON.parse(calls[0]!.body)).toMatchObject({ message: "answer" });
});

it("requires the connection's callback path before it reports ready", async () => {
  const made = make(
    connection({
      credentials,
      publicWebhookUrl: "https://other.example/wrong",
    }),
  );
  await made.transport.start();
  expect(made.transport.status()).toMatchObject({
    state: "setup_required",
    diagnosticCode: "CHANNEL_NEXTCLOUD_CALLBACK_REQUIRED",
  });
});
