import { expect, it } from "vitest";
import { createSmsTransport, twilioSignature } from "./sms.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const credentials = {
  platform: "sms" as const,
  accountSid: `AC${"a".repeat(32)}`,
  authToken: "twilio_auth_secret",
  phoneNumber: "+15550001111",
};
const url = "https://channel-agent.example/api/channel-agent/bot-1";
const sid = `SM${"b".repeat(32)}`;

function form(patch: Record<string, string> = {}) {
  return new URLSearchParams({
    AccountSid: credentials.accountSid,
    MessageSid: sid,
    From: "+15551234567",
    To: credentials.phoneNumber,
    Body: "hello",
    ...patch,
  });
}
const post = (params: URLSearchParams, signature?: string) =>
  new Request("https://channel-agent.invalid/api/channel-agent/bot-1", {
    method: "POST",
    body: params.toString(),
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      ...(signature ? { "x-twilio-signature": signature } : {}),
    },
  });
const signed = (params: URLSearchParams, signUrl = url) =>
  post(params, twilioSignature(credentials.authToken, signUrl, params));

async function ready(patch = {}) {
  const sink = collector();
  const diagnostics: string[] = [];
  const calls: { url: string; init: RequestInit }[] = [];
  const transport = createSmsTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["+1 (555) 123-4567"],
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
        calls.push({ url: u, init });
        return json({ sid });
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  return { transport, sink, calls, diagnostics };
}

it("needs the public callback and reports a fixed setup code without it", async () => {
  const transport = createSmsTransport(
    {
      connection: connection({ credentials }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: async () => undefined,
    },
    {},
  );
  await transport.start();
  expect(transport.status()).toEqual({
    state: "setup_required",
    diagnosticCode: "CHANNEL_SMS_CALLBACK_REQUIRED",
  });
});

it("rejects unsigned, wrongly signed and wrong-URL callbacks before reading any field", async () => {
  const { transport, sink, diagnostics } = await ready();
  const params = form();
  expect((await transport.handleWebhook!(post(params))).status).toBe(403);
  expect((await transport.handleWebhook!(post(params, "AAAA"))).status).toBe(403);
  expect(
    (
      await transport.handleWebhook!(
        signed(params, "https://other.example/api/channel-agent/bot-1"),
      )
    ).status,
  ).toBe(403);
  // A body changed after signing no longer matches.
  const tampered = new URLSearchParams(params);
  tampered.set("Body", "forged");
  expect(
    (
      await transport.handleWebhook!(
        post(tampered, twilioSignature(credentials.authToken, url, params)),
      )
    ).status,
  ).toBe(403);
  expect(diagnostics).toContain("CHANNEL_SMS_SIGNATURE_INVALID");
  expect(sink.deliveries).toHaveLength(0);
});

it("accepts the default-port variant of the signed URL", async () => {
  const { transport, sink } = await ready();
  const response = await transport.handleWebhook!(
    signed(form(), "https://channel-agent.example:443/api/channel-agent/bot-1"),
  );
  expect(response.status).toBe(200);
  await until(() => sink.deliveries.length === 1);
});

it("delivers a listed number, drops others and other accounts, and replies by REST", async () => {
  const { transport, sink, calls } = await ready();
  await transport.handleWebhook!(signed(form({ From: "+15559999999" })));
  await transport.handleWebhook!(signed(form({ AccountSid: `AC${"c".repeat(32)}` })));
  await transport.handleWebhook!(signed(form({ To: "+15550002222" })));
  await transport.handleWebhook!(signed(form({ From: credentials.phoneNumber })));
  expect(sink.deliveries).toHaveLength(0);
  const ok = await transport.handleWebhook!(signed(form()));
  expect([ok.status, ok.headers.get("content-type")]).toEqual([200, "application/xml"]);
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    platform: "sms",
    eventId: sid,
    userId: "+15551234567",
    text: "hello",
    chatKind: "dm",
  });
  await sink.deliveries[0]!.reply("**done** [x](https://e.example)", new AbortController().signal);
  expect(calls[0]!.url).toBe(
    `https://api.twilio.com/2010-04-01/Accounts/${credentials.accountSid}/Messages.json`,
  );
  const sent = new URLSearchParams(calls[0]!.init.body as string);
  expect(Object.fromEntries(sent)).toEqual({
    From: credentials.phoneNumber,
    To: "+15551234567",
    Body: "done x (https://e.example)",
  });
  expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(
    `Basic ${Buffer.from(`${credentials.accountSid}:${credentials.authToken}`).toString("base64")}`,
  );
  expect(JSON.stringify(transport.status())).not.toContain("twilio_auth_secret");
  await transport.stop();
  expect((await transport.handleWebhook!(signed(form()))).status).toBe(404);
});

it("answers an unknown number with a pairing code to that number only", async () => {
  const sink = collector();
  const calls: { init: RequestInit }[] = [];
  const transport = createSmsTransport(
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
      fetch: (async (_u: string, init: RequestInit) => {
        calls.push({ init });
        return json({});
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  await transport.handleWebhook!(signed(form({ Body: "secret words" })));
  await until(() => calls.length === 1);
  expect(Object.fromEntries(new URLSearchParams(calls[0]!.init.body as string))).toMatchObject({
    To: "+15551234567",
    Body: "Pairing code: ABCD1234",
  });
  expect(sink.deliveries).toHaveLength(0);
});

it("uses a fixed code when Twilio rejects a reply", async () => {
  const sink = collector();
  const transport = createSmsTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["+15551234567"],
        allowedChannelIds: [],
        publicWebhookUrl: url,
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    {
      fetch: (async () =>
        json({ message: "twilio_auth_secret leaked" }, 401)) as unknown as typeof fetch,
    },
  );
  await transport.start();
  await transport.handleWebhook!(signed(form()));
  await until(() => sink.deliveries.length === 1);
  await expect(sink.deliveries[0]!.reply("hi", new AbortController().signal)).rejects.toMatchObject(
    { code: "CHANNEL_SMS_REPLY_FAILED" },
  );
});
