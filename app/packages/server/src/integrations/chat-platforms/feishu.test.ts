import { createCipheriv, createHash } from "node:crypto";
import { expect, it } from "vitest";
import { createFeishuTransport, feishuSignature } from "./feishu.js";
import { collector, connection, json, until } from "./extra-test-support.js";

const credentials = {
  platform: "feishu" as const,
  appId: "cli_app123",
  appSecret: "feishu_app_secret",
  verificationToken: "verify_token_1",
  encryptKey: "feishu_encrypt_key",
  region: "feishu" as const,
};
const url = "https://channel-agent.example/api/channel-agent/bot-1";
const NOW = 1_700_000_000_000;
const url2 = "https://channel-agent.invalid/api/channel-agent/bot-1";

function encrypt(plain: string): string {
  const iv = Buffer.alloc(16, 7);
  const cipher = createCipheriv(
    "aes-256-cbc",
    createHash("sha256").update(credentials.encryptKey).digest(),
    iv,
  );
  return Buffer.concat([iv, cipher.update(plain, "utf8"), cipher.final()]).toString("base64");
}
function event(
  patch: {
    chat_type?: string;
    mentions?: unknown[];
    content?: string;
    sender_type?: string;
    open_id?: string;
    chat_id?: string;
    token?: string;
    app_id?: string;
  } = {},
) {
  return {
    schema: "2.0",
    header: {
      event_id: "ev1",
      event_type: "im.message.receive_v1",
      create_time: String(NOW),
      token: patch.token ?? credentials.verificationToken,
      app_id: patch.app_id ?? credentials.appId,
    },
    event: {
      sender: {
        sender_type: patch.sender_type ?? "user",
        sender_id: { open_id: patch.open_id ?? "ou_alice" },
      },
      message: {
        message_id: "om_1",
        chat_id: patch.chat_id ?? "oc_dm",
        chat_type: patch.chat_type ?? "p2p",
        message_type: "text",
        content: patch.content ?? JSON.stringify({ text: "hello" }),
        mentions: patch.mentions ?? [],
      },
    },
  };
}
function post(raw: string, sign = true, headers: Record<string, string> = {}) {
  const timestamp = String(NOW / 1000);
  return new Request(url2, {
    method: "POST",
    body: raw,
    headers: sign
      ? {
          "x-lark-request-timestamp": timestamp,
          "x-lark-request-nonce": "nonce1",
          "x-lark-signature": feishuSignature(timestamp, "nonce1", credentials.encryptKey, raw),
          ...headers,
        }
      : headers,
  });
}
const send = (
  transport: ReturnType<typeof createFeishuTransport>,
  body: unknown,
  encrypted = true,
) => {
  const plain = JSON.stringify(body);
  return transport.handleWebhook!(
    post(encrypted ? JSON.stringify({ encrypt: encrypt(plain) }) : plain),
  );
};

async function ready(patch = {}) {
  const sink = collector();
  const diagnostics: string[] = [];
  const calls: { url: string; body?: Record<string, unknown>; auth?: string }[] = [];
  const transport = createFeishuTransport(
    {
      connection: connection({
        credentials,
        allowedUserIds: ["ou_alice"],
        allowedChannelIds: ["oc_group"],
        publicWebhookUrl: url,
        ...patch,
      }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
      onDiagnostic: (code: string) => diagnostics.push(code),
    },
    {
      now: () => NOW,
      fetch: (async (u: string, init: RequestInit) => {
        calls.push({
          url: u,
          ...(init.body ? { body: JSON.parse(init.body as string) } : {}),
          auth: (init.headers as Record<string, string>).authorization,
        });
        if (u.endsWith("/tenant_access_token/internal"))
          return json({ code: 0, tenant_access_token: "t-secret", expire: 7200 });
        if (u.endsWith("/bot/v3/info")) return json({ code: 0, bot: { open_id: "ou_bot" } });
        return json({ code: 0 });
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  return { transport, sink, calls, diagnostics };
}

it("rejects unsigned, stale and wrongly signed callbacks before decrypting or parsing", async () => {
  const { transport, sink, diagnostics } = await ready();
  const body = JSON.stringify({ encrypt: encrypt(JSON.stringify(event())) });
  expect((await transport.handleWebhook!(post(body, false))).status).toBe(401);
  expect(
    (await transport.handleWebhook!(post(body, true, { "x-lark-signature": "0".repeat(64) })))
      .status,
  ).toBe(401);
  const stale = new Request(url2, {
    method: "POST",
    body,
    headers: {
      "x-lark-request-timestamp": String(NOW / 1000 - 3_600),
      "x-lark-request-nonce": "n",
      "x-lark-signature": feishuSignature(
        String(NOW / 1000 - 3_600),
        "n",
        credentials.encryptKey,
        body,
      ),
    },
  });
  expect((await transport.handleWebhook!(stale)).status).toBe(401);
  expect((await transport.handleWebhook!(post("{{{", false))).status).toBe(401);
  expect(diagnostics).toContain("CHANNEL_FEISHU_SIGNATURE_INVALID");
  expect(sink.deliveries).toHaveLength(0);
});

it("answers the URL check only with the right token and a clean challenge", async () => {
  const { transport } = await ready();
  const check = (token: string, challenge: string) =>
    transport.handleWebhook!(
      post(JSON.stringify({ type: "url_verification", token, challenge }), false),
    );
  const ok = await check(credentials.verificationToken, "abc-123");
  expect([ok.status, await ok.json()]).toEqual([200, { challenge: "abc-123" }]);
  expect((await check("wrong", "abc-123")).status).toBe(401);
  expect((await check(credentials.verificationToken, "<script>")).status).toBe(400);
});

it("checks the token and app id, then delivers a listed person's direct message and replies", async () => {
  const { transport, sink, calls } = await ready();
  expect((await send(transport, event({ token: "wrong" }))).status).toBe(401);
  await send(transport, event({ app_id: "cli_other" }));
  await send(transport, event({ open_id: "ou_mallory" }));
  await send(transport, event({ sender_type: "app" }));
  expect(sink.deliveries).toHaveLength(0);
  expect((await send(transport, event())).status).toBe(200);
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    platform: "feishu",
    eventId: "ev1",
    userId: "ou_alice",
    channelId: "oc_dm",
    text: "hello",
    chatKind: "dm",
  });
  await sink.deliveries[0]!.reply("done @all", new AbortController().signal);
  const sent = calls.find((call) => call.url.includes("/im/v1/messages"))!;
  expect(sent.url).toBe("https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=chat_id");
  expect(sent.auth).toBe("Bearer t-secret");
  expect(sent.body).toMatchObject({ receive_id: "oc_dm", msg_type: "text" });
  expect(JSON.parse(sent.body!.content as string)).toEqual({ text: "done @​all" });
  // Unencrypted but correctly signed events work too.
  const plain = event();
  plain.header.event_id = "ev2";
  await send(transport, plain, false);
  await until(() => sink.deliveries.length === 2);
  expect(JSON.stringify(transport.status())).not.toContain("feishu_");
});

it("takes a group message only when the group is listed and the bot is mentioned", async () => {
  const { transport, sink } = await ready();
  const group = { chat_type: "group", chat_id: "oc_group" };
  const mention = [{ key: "@_user_1", id: { open_id: "ou_bot" }, name: "Amble" }];
  await send(transport, event({ ...group, content: JSON.stringify({ text: "no mention" }) }));
  await send(transport, event({ chat_type: "group", chat_id: "oc_other", mentions: mention }));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(sink.deliveries).toHaveLength(0);
  await send(
    transport,
    event({
      ...group,
      mentions: mention,
      content: JSON.stringify({ text: "@_user_1 what now" }),
    }),
  );
  await until(() => sink.deliveries.length === 1);
  expect(sink.deliveries[0]!.message).toMatchObject({
    text: "what now",
    channelId: "oc_group",
    chatKind: "group",
  });
});

it("pairs an unknown direct sender without reading their text", async () => {
  const sink = collector();
  const calls: string[] = [];
  const transport = createFeishuTransport(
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
      now: () => NOW,
      fetch: (async (u: string, init: RequestInit) => {
        calls.push(`${u} ${init.body ?? ""}`);
        return u.endsWith("/internal")
          ? json({ code: 0, tenant_access_token: "t", expire: 7200 })
          : json({ code: 0 });
      }) as unknown as typeof fetch,
    },
  );
  await transport.start();
  await send(transport, event({ open_id: "ou_new", content: JSON.stringify({ text: "PRIVATE" }) }));
  await until(() => calls.some((call) => call.includes("/im/v1/messages")));
  expect(calls.find((call) => call.includes("/im/v1/messages"))).toContain("Pairing code");
  expect(calls.join("\n")).not.toContain("PRIVATE");
  expect(sink.deliveries).toHaveLength(0);
  await transport.stop();
  expect((await send(transport, event())).status).toBe(404);
});

it("reports a fixed code when the app secret is refused", async () => {
  const sink = collector();
  const transport = createFeishuTransport(
    {
      connection: connection({ credentials, publicWebhookUrl: url, allowedUserIds: ["ou_alice"] }),
      directory: "/x",
      signal: new AbortController().signal,
      onMessage: sink.onMessage,
    },
    {
      now: () => NOW,
      fetch: (async () =>
        json({ code: 10003, msg: "feishu_app_secret invalid" })) as unknown as typeof fetch,
    },
  );
  await transport.start();
  await send(transport, event());
  await until(() => sink.deliveries.length === 1);
  await expect(sink.deliveries[0]!.reply("hi", new AbortController().signal)).rejects.toMatchObject(
    { code: "CHANNEL_FEISHU_AUTH_FAILED" },
  );
});
