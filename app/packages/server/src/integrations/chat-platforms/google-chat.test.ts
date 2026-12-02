import { createSign, generateKeyPairSync } from "node:crypto";
import { expect, it } from "vitest";
import { createGoogleChatTransport } from "./google-chat.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const signer = generateKeyPairSync("rsa", { modulusLength: 2048 });
const service = generateKeyPairSync("rsa", { modulusLength: 2048 });
const privateKey = service.privateKey.export({ type: "pkcs8", format: "pem" }) as string;
const credentials = {
  platform: "google-chat" as const,
  projectNumber: "1234567890",
  serviceAccountEmail: "bot@proj.iam.gserviceaccount.com",
  privateKey,
};
const url = "https://channel-agent.invalid/api/channel-agent/bot-1";
const b = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
function token(claims: Record<string, unknown>) {
  const head = b({ alg: "RS256", kid: "k1" });
  const body = b({
    iss: "chat@system.gserviceaccount.com",
    aud: "1234567890",
    exp: Math.floor(Date.now() / 1000) + 600,
    ...claims,
  });
  const sig = createSign("RSA-SHA256")
    .update(`${head}.${body}`)
    .sign(signer.privateKey)
    .toString("base64url");
  return `Bearer ${head}.${body}.${sig}`;
}
const event = (sender: string, space = "spaces/room", type = "HUMAN") =>
  JSON.stringify({
    type: "MESSAGE",
    message: {
      name: "spaces/room/messages/m1",
      text: "@Amble hi",
      argumentText: " hi",
      createTime: "2026-01-01T00:00:00Z",
      sender: { name: sender, type },
      space: { name: space },
      thread: { name: "spaces/room/threads/t1" },
    },
  });

async function ready() {
  const sink = collector();
  const calls: { url: string; init: RequestInit }[] = [];
  const jwk = signer.publicKey.export({ format: "jwk" });
  const fetchImpl = (async (u: string, init: RequestInit) => {
    calls.push({ url: u, init });
    if (u.includes("/jwk/")) return json({ keys: [{ ...jwk, kid: "k1" }] });
    if (u.includes("oauth2")) return json({ access_token: "ya29.secret", expires_in: 3600 });
    return json({});
  }) as unknown as typeof fetch;
  const transport = createGoogleChatTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["users/1"],
        allowedChannelIds: ["spaces/room"],
        publicWebhookUrl: url,
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    { fetch: fetchImpl },
  );
  await transport.start();
  return { transport, sink, calls };
}
const post = (body: string, authorization?: string) =>
  new Request(url, { method: "POST", body, headers: authorization ? { authorization } : {} });

it("rejects missing, forged, wrong-audience and expired tokens before parsing", async () => {
  const { transport, sink } = await ready();
  const body = "{{{ not json";
  expect((await transport.handleWebhook!(post(body))).status).toBe(401);
  expect((await transport.handleWebhook!(post(body, token({ aud: "999" })))).status).toBe(401);
  expect(
    (await transport.handleWebhook!(post(body, token({ iss: "evil@example.com" })))).status,
  ).toBe(401);
  expect((await transport.handleWebhook!(post(body, token({ exp: 1 })))).status).toBe(401);
  const genuine = token({});
  const forged = `${genuine.slice(0, -4)}${genuine.endsWith("AAAA") ? "BBBB" : "AAAA"}`;
  expect((await transport.handleWebhook!(post(body, forged))).status).toBe(401);
  expect(sink.deliveries).toHaveLength(0);
});

it("delivers an allowed human and replies with a service-account token", async () => {
  const { transport, sink, calls } = await ready();
  const auth = token({});
  expect((await transport.handleWebhook!(post(event("users/2"), auth))).status).toBe(200);
  expect(
    (await transport.handleWebhook!(post(event("users/1", "spaces/other"), auth))).status,
  ).toBe(200);
  expect(
    (await transport.handleWebhook!(post(event("users/1", "spaces/room", "BOT"), auth))).status,
  ).toBe(200);
  expect(sink.deliveries).toHaveLength(0);
  expect((await transport.handleWebhook!(post(event("users/1"), auth))).status).toBe(200);
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    platform: "google-chat",
    userId: "users/1",
    channelId: "spaces/room",
    text: "hi",
  });
  await sink.deliveries[0]!.reply("done", new AbortController().signal);
  const reply = calls.find((c) =>
    c.url.startsWith("https://chat.googleapis.com/v1/spaces/room/messages"),
  )!;
  expect((reply.init.headers as Record<string, string>).authorization).toBe("Bearer ya29.secret");
  expect(JSON.parse(reply.init.body as string)).toEqual({
    text: "done",
    thread: { name: "spaces/room/threads/t1" },
  });
  expect(JSON.stringify(transport.status())).not.toContain("PRIVATE");
});

it("reports a malformed service-account key with a fixed code", async () => {
  const bad = `-----BEGIN PRIVATE KEY-----\n${"A".repeat(120)}\n-----END PRIVATE KEY-----`;
  const transport = createGoogleChatTransport(
    {
      connection: connection({
        credentials: { ...credentials, privateKey: bad },
        publicWebhookUrl: url,
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: async () => undefined,
    },
    {},
  );
  await transport.start();
  expect(transport.status()).toEqual({
    state: "failed",
    diagnosticCode: "CHANNEL_GOOGLE_CHAT_KEY_INVALID",
  });
});
