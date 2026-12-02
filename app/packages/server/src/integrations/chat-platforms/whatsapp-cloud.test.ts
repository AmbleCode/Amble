import { createHmac } from "node:crypto";
import { expect, it } from "vitest";
import { createWhatsAppCloudTransport } from "./whatsapp-cloud.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const credentials = {
  platform: "whatsapp-cloud" as const,
  phoneNumberId: "123456789",
  accessToken: "wa_access",
  appSecret: "wa_app_secret",
  verifyToken: "wa_verify",
};
const url = "https://channel-agent.invalid/api/channel-agent/bot-1";
const payload = (from: string, body = "hello", phone = "123456789") =>
  JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: phone },
              messages: [
                { from, id: "wamid.1", timestamp: "1700000000", type: "text", text: { body } },
              ],
            },
          },
        ],
      },
    ],
  });
const sign = (body: string) =>
  `sha256=${createHmac("sha256", credentials.appSecret).update(body).digest("hex")}`;

async function ready() {
  const sink = collector();
  const calls: { url: string; init: RequestInit }[] = [];
  const transport = createWhatsAppCloudTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["15551234567"],
        allowedChannelIds: ["123456789"],
        publicWebhookUrl: url,
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    {
      fetch: (async (u: string, init: RequestInit) => {
        calls.push({ url: u, init });
        return json({});
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  return { transport, sink, calls };
}
const post = (body: string, signature?: string) =>
  new Request(url, {
    method: "POST",
    body,
    headers: signature ? { "x-hub-signature-256": signature } : {},
  });

it("answers the verification handshake only with the verify token", async () => {
  const { transport } = await ready();
  const ok = await transport.handleWebhook!(
    new Request(`${url}?hub.mode=subscribe&hub.verify_token=wa_verify&hub.challenge=abc123`),
  );
  expect([ok.status, await ok.text()]).toEqual([200, "abc123"]);
  const bad = await transport.handleWebhook!(
    new Request(`${url}?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=abc123`),
  );
  expect(bad.status).toBe(403);
});

it("rejects unsigned or badly signed callbacks before parsing", async () => {
  const { transport, sink } = await ready();
  expect((await transport.handleWebhook!(post(payload("15551234567")))).status).toBe(401);
  expect((await transport.handleWebhook!(post(payload("15551234567"), sign("other")))).status).toBe(
    401,
  );
  // Not JSON: a bad signature must answer 401, never a parse error.
  expect((await transport.handleWebhook!(post("{{{", `sha256=${"0".repeat(64)}`))).status).toBe(
    401,
  );
  expect(sink.deliveries).toHaveLength(0);
});

it("delivers allowed senders, drops others, and replies through the Graph API", async () => {
  const { transport, sink, calls } = await ready();
  const stranger = payload("15559999999");
  expect((await transport.handleWebhook!(post(stranger, sign(stranger)))).status).toBe(200);
  const wrongNumber = payload("15551234567", "hi", "999999999");
  expect((await transport.handleWebhook!(post(wrongNumber, sign(wrongNumber)))).status).toBe(200);
  expect(sink.deliveries).toHaveLength(0);
  const good = payload("15551234567");
  expect((await transport.handleWebhook!(post(good, sign(good)))).status).toBe(200);
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    platform: "whatsapp-cloud",
    userId: "15551234567",
    channelId: "123456789",
    text: "hello",
  });
  await sink.deliveries[0]!.reply("done", new AbortController().signal);
  expect(calls[0]!.url).toBe("https://graph.facebook.com/v21.0/123456789/messages");
  expect(JSON.parse(calls[0]!.init.body as string).to).toBe("15551234567");
  expect(JSON.stringify(transport.status())).not.toContain("wa_");
});
