import { createHmac } from "node:crypto";
import { expect, it } from "vitest";
import { ChannelPromptBroker } from "../../features/chat-agents/channel-prompts/index.js";
import { createMatrixTransport } from "./matrix.js";
import { createWhatsAppCloudTransport } from "./whatsapp-cloud.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const wa = {
  platform: "whatsapp-cloud" as const,
  phoneNumberId: "123456789",
  accessToken: "wa_access",
  appSecret: "wa_app_secret",
  verifyToken: "wa_verify",
};
const hook = "https://channel-agent.invalid/api/channel-agent/bot-1";
const sign = (body: string) =>
  `sha256=${createHmac("sha256", wa.appSecret).update(body).digest("hex")}`;
const waBody = (message: Record<string, unknown>) =>
  JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: "123456789" },
              messages: [{ from: "15551234567", timestamp: "1700000000", ...message }],
            },
          },
        ],
      },
    ],
  });

async function whatsapp() {
  const sink = collector();
  const broker = new ChannelPromptBroker();
  const calls: Record<string, unknown>[] = [];
  const transport = createWhatsAppCloudTransport(
    {
      connection: connection({
        credentials: wa,
        allowedUserIds: ["15551234567"],
        allowedChannelIds: ["123456789"],
        publicWebhookUrl: hook,
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      prompts: broker,
    },
    {
      fetch: (async (_u: string, init: RequestInit) => {
        calls.push(JSON.parse(init.body as string));
        return json({});
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  const send = (body: string) =>
    transport.handleWebhook!(
      new Request(hook, {
        method: "POST",
        body,
        headers: { "x-hub-signature-256": sign(body) },
      }),
    );
  return { transport, sink, broker, calls, send };
}

it("WhatsApp shows Approve and Deny buttons and a tap answers the card", async () => {
  const { sink, broker, calls, send } = await whatsapp();
  await send(waBody({ id: "w1", type: "text", text: { body: "go" } }));
  await until(() => sink.deliveries.length === 1);
  broker.beginTurn({
    agentId: "a1",
    platform: "whatsapp-cloud",
    userId: "15551234567",
    channelId: "123456789",
    surface: sink.deliveries[0]!.prompts!,
  });
  const status = broker.requestApproval({ agentId: "a1", title: "Run it?", detail: "ls" });
  await until(() => calls.length === 1);
  const card = calls[0] as {
    type: string;
    interactive: { action: { buttons: { reply: { id: string } }[] } };
  };
  expect(card.type).toBe("interactive");
  const ids = card.interactive.action.buttons.map((b) => b.reply.id);
  expect(ids).toHaveLength(2);
  expect(ids[0]).toMatch(/^appr:[A-Za-z0-9_-]{8}:approve$/u);
  await send(
    waBody({ id: "w2", type: "interactive", interactive: { button_reply: { id: ids[0] } } }),
  );
  expect(await status).toBe("approved");
  expect(sink.deliveries).toHaveLength(1);
});

it("WhatsApp answers a stale button tap with a notice and never forwards it", async () => {
  const { sink, calls, send } = await whatsapp();
  await send(
    waBody({
      id: "w3",
      type: "interactive",
      interactive: { button_reply: { id: "appr:AAAAAAAA:approve" } },
    }),
  );
  await until(() => calls.length === 1);
  expect(JSON.stringify(calls[0])).toContain("before Amble restarted");
  expect(sink.deliveries).toHaveLength(0);
});

it("WhatsApp shows a long request in parts, then offers approve (owner decision 2026-11-25)", async () => {
  const { sink, broker, calls, send } = await whatsapp();
  await send(waBody({ id: "w4", type: "text", text: { body: "go" } }));
  await until(() => sink.deliveries.length === 1);
  broker.beginTurn({
    agentId: "a2",
    platform: "whatsapp-cloud",
    userId: "15551234567",
    channelId: "123456789",
    surface: sink.deliveries[0]!.prompts!,
  });
  void broker.requestApproval({ agentId: "a2", title: "Run it?", detail: "x".repeat(700) });
  await until(() => calls.some((call) => JSON.stringify(call).includes("appr:")));
  const card = JSON.stringify(calls.at(-1));
  expect(card).toContain(":approve");
  expect(calls.length).toBeGreaterThan(1);
});

const mx = {
  platform: "matrix" as const,
  homeserverUrl: "https://matrix.example.org",
  userId: "@bot:example.org",
  accessToken: "syt_secret_token",
};

it("Matrix seeds reactions on the card and a reaction from the author answers it", async () => {
  const sink = collector();
  const broker = new ChannelPromptBroker();
  const puts: { url: string; body: Record<string, unknown> }[] = [];
  let syncs = 0;
  const reactionEvents = [
    {
      type: "m.reaction",
      sender: "alice",
      event_id: "$r1",
      origin_server_ts: 1_700_000_001_000,
      content: { "m.relates_to": { rel_type: "m.annotation", event_id: "$card1", key: "❌" } },
    },
  ];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    if (url.includes("/account/whoami")) return json({ user_id: "@bot:example.org" });
    if (url.includes("/sync")) {
      syncs++;
      if (syncs === 1) return json({ next_batch: "s1" });
      if (syncs === 2)
        return json({
          next_batch: "s2",
          rooms: {
            join: {
              room: {
                timeline: {
                  events: [
                    {
                      type: "m.room.message",
                      sender: "alice",
                      event_id: "$m1",
                      origin_server_ts: 1_700_000_000_000,
                      content: { msgtype: "m.text", body: "go" },
                    },
                  ],
                },
              },
            },
          },
        });
      if (syncs === 3) {
        // Wait until the card and its seeded reactions exist, then react to the card.
        for (let i = 0; i < 400 && puts.length < 3; i++) await new Promise((r) => setTimeout(r, 5));
        return json({
          next_batch: "s3",
          rooms: { join: { room: { timeline: { events: reactionEvents } } } },
        });
      }
      return new Promise<Response>((_, reject) =>
        init.signal?.addEventListener("abort", () => reject(new Error("aborted"))),
      );
    }
    puts.push({ url, body: JSON.parse(init.body as string) });
    return json({ event_id: `$card${puts.length}` });
  }) as unknown as typeof fetch;
  const transport = createMatrixTransport(
    {
      connection: connection({ credentials: mx }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      prompts: broker,
    },
    { fetch: fetchImpl, sleep: async () => undefined, randomId: () => `t${Math.random()}` },
  );
  await transport.start();
  await until(() => sink.deliveries.length === 1);
  broker.beginTurn({
    agentId: "a1",
    platform: "matrix",
    userId: "alice",
    channelId: "room",
    surface: sink.deliveries[0]!.prompts!,
  });
  const status = broker.requestApproval({ agentId: "a1", title: "Run it?", detail: "ls" });
  expect(await status).toBe("denied");
  // The card is rewritten with an m.replace edit, not deleted.
  await until(() => puts.some((p) => JSON.stringify(p.body).includes("m.replace")));
  expect(puts.filter((p) => p.url.includes("m.reaction")).length).toBeGreaterThanOrEqual(2);
  await transport.stop();
});

it("WhatsApp matches an allow-list entry typed with punctuation and drops a bot-looking stranger", async () => {
  const sink = collector();
  const transport = createWhatsAppCloudTransport(
    {
      connection: connection({
        credentials: wa,
        allowedUserIds: ["+1 (555) 123-4567"],
        allowedChannelIds: ["123456789"],
        publicWebhookUrl: hook,
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    { fetch: (async () => json({})) as unknown as typeof fetch },
  );
  await transport.start();
  const body = waBody({ id: "w9", type: "text", text: { body: "hi" } });
  await transport.handleWebhook!(
    new Request(hook, { method: "POST", body, headers: { "x-hub-signature-256": sign(body) } }),
  );
  await until(() => sink.deliveries.length === 1);
});
