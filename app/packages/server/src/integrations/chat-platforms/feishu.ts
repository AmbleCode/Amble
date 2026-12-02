import { createDecipheriv, createHash, timingSafeEqual } from "node:crypto";
import { readPlatformText } from "./body.js";
import {
  PlatformFailure,
  checkAccess,
  createLifecycle,
  defaultDelay,
  defuseMentions,
  record,
  requestJson,
  splitPlain,
  text,
  type ExtraPlatformFactory,
  type MinimalWebSocket,
} from "./extra-common.js";
import { runFeishuSession } from "./feishu-stream.js";
import { fetchInboundImage } from "./inbound-image.js";

const HOSTS = { feishu: "https://open.feishu.cn", lark: "https://open.larksuite.com" } as const;
/** A signed request older (or newer) than this is a replay or a clock fault. */
const FRESH_MS = 5 * 60_000;
const REPLY = "CHANNEL_FEISHU_REPLY_FAILED";

const equal = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/** Feishu's AES-256-CBC event body: key is SHA-256 of the Encrypt Key, IV the first 16 bytes. */
export function decryptFeishu(encrypted: string, encryptKey: string): string {
  const data = Buffer.from(encrypted, "base64");
  if (data.length < 32 || data.length % 16 !== 0) throw new Error("CHANNEL_FEISHU_BODY_INVALID");
  const decipher = createDecipheriv(
    "aes-256-cbc",
    createHash("sha256").update(encryptKey).digest(),
    data.subarray(0, 16),
  );
  return Buffer.concat([decipher.update(data.subarray(16)), decipher.final()]).toString("utf8");
}
/** `X-Lark-Signature`: hex SHA-256 over timestamp, nonce, Encrypt Key and the raw body. */
export function feishuSignature(
  timestamp: string,
  nonce: string,
  encryptKey: string,
  raw: string,
): string {
  return createHash("sha256").update(`${timestamp}${nonce}${encryptKey}${raw}`).digest("hex");
}

/**
 * Feishu / Lark event callbacks (ADR-0216), webhook mode. Portions Copyright (c) 2025 Nous
 * Research (MIT).
 * The `X-Lark-Signature` over timestamp, nonce, Encrypt Key and the raw body is checked
 * (with a five minute freshness window) BEFORE the body is decrypted or parsed; the verification
 * token inside the event is a second factor. The Encrypt Key is required (a
 * token alone does not suffice), encrypted bodies are decrypted, and only listed or
 * paired people reach the agent.
 */
export const createFeishuTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "feishu") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "feishu" }> = rawCredentials;
  const host = HOSTS[credentials.region];
  const fetchImpl = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const life = createLifecycle(options);
  const wait = deps.sleep ?? defaultDelay;
  const websocket = credentials.connectionMode === "websocket";
  const WebSocketImpl =
    deps.WebSocket ??
    (globalThis as { WebSocket?: new (url: string) => MinimalWebSocket }).WebSocket;
  let loop: Promise<void> | undefined;
  let started = false;
  let token: { value: string; expires: number } | undefined;
  let botOpenId: string | undefined;

  async function api(
    path: string,
    body: Record<string, unknown> | undefined,
    signal: AbortSignal,
    authorize: boolean,
  ) {
    const response = await requestJson(
      fetchImpl,
      `${host}${path}`,
      {
        method: body ? "POST" : "GET",
        headers: {
          "content-type": "application/json; charset=utf-8",
          ...(authorize ? { authorization: `Bearer ${await tenantToken(signal)}` } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
      AbortSignal.any([life.signal, signal]),
      REPLY,
    );
    // Feishu answers HTTP 200 with a non-zero `code` for a refused call.
    if (response.code !== 0) throw new PlatformFailure(REPLY);
    return response;
  }
  async function tenantToken(signal: AbortSignal): Promise<string> {
    if (token && token.expires > now()) return token.value;
    // The lifetime counts from the request: a computer that slept while it was in flight must
    // not restart it on waking.
    const requestedAt = now();
    const response = await requestJson(
      fetchImpl,
      `${host}/open-apis/auth/v3/tenant_access_token/internal`,
      {
        method: "POST",
        headers: { "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify({ app_id: credentials.appId, app_secret: credentials.appSecret }),
      },
      AbortSignal.any([life.signal, signal]),
      "CHANNEL_FEISHU_AUTH_FAILED",
    );
    const value = text(response.tenant_access_token, 512);
    const seconds = Number(response.expire);
    if (response.code !== 0 || !value || !Number.isFinite(seconds))
      throw new PlatformFailure("CHANNEL_FEISHU_AUTH_FAILED");
    if (requestedAt + seconds * 1000 <= now())
      throw new PlatformFailure("CHANNEL_FEISHU_AUTH_FAILED");
    token = { value, expires: requestedAt + Math.max(0, seconds - 60) * 1000 };
    return value;
  }
  async function sendText(chatId: string, value: string, signal: AbortSignal) {
    for (const part of splitPlain(defuseMentions(value), 3_500)) {
      if (life.closed || signal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      await api(
        "/open-apis/im/v1/messages?receive_id_type=chat_id",
        { receive_id: chatId, msg_type: "text", content: JSON.stringify({ text: part }) },
        signal,
        true,
      );
    }
  }
  async function botId(signal: AbortSignal): Promise<string> {
    if (botOpenId) return botOpenId;
    const response = await api("/open-apis/bot/v3/info", undefined, signal, true);
    const id = text(record(response.bot).open_id, 128);
    if (!id) throw new PlatformFailure(REPLY);
    botOpenId = id;
    return id;
  }

  /**
   * A picture in a direct chat (ADR-0241), fetched from the message-resource API with the tenant
   * token. The address is the platform host plus two validated ids; nothing in the message is a URL.
   * A group picture carries no mention, so it is never for the bot.
   */
  async function handleImage(input: {
    message: Record<string, unknown>;
    messageId: string;
    chatId: string;
    openId: string;
    eventId: string;
    createdMs: number;
  }) {
    let imageKey: string | undefined;
    try {
      imageKey = text(record(JSON.parse(String(input.message.content))).image_key, 128);
    } catch {
      return;
    }
    const safe = /^[A-Za-z0-9_-]{1,128}$/u;
    if (!imageKey || !safe.test(imageKey) || !safe.test(input.messageId)) return;
    const image = await fetchInboundImage({
      fetchImpl,
      url: `${host}/open-apis/im/v1/messages/${input.messageId}/resources/${imageKey}?type=image`,
      host: new URL(host).hostname,
      headers: { authorization: `Bearer ${await tenantToken(life.signal)}` },
      signal: life.signal,
    });
    if (!image) return options.onDiagnostic?.("CHANNEL_MEDIA_REJECTED");
    life.setState("online");
    life.deliver({
      message: {
        eventId: input.eventId,
        platform: "feishu",
        workspaceId: credentials.appId,
        channelId: input.chatId,
        threadId: `feishu:${input.chatId}`,
        userId: input.openId,
        text: "[image]",
        occurredAt: new Date(input.createdMs).toISOString(),
        chatKind: "dm",
        images: [image],
      },
      reply: (reply, replySignal) => sendText(input.chatId, reply, replySignal),
    });
  }

  async function handleMessage(event: Record<string, unknown>, eventId: string, createdMs: number) {
    const sender = record(event.sender);
    const message = record(event.message);
    const openId = text(record(sender.sender_id).open_id, 128);
    const chatId = text(message.chat_id, 128);
    const messageId = text(message.message_id, 128);
    // Another bot or an app is never agent input.
    if (sender.sender_type !== "user" || !openId || !chatId || !messageId) return;
    const kind = ({ p2p: "dm", group: "group" } as Record<string, "dm" | "group">)[
      String(message.chat_type)
    ];
    if (!kind) return;
    // Authorise from metadata before the content is read. A direct chat is the person.
    const verdict = checkAccess(
      kind === "dm" ? { ...config, allowedChannelIds: [chatId] } : config,
      openId,
      chatId,
      kind,
    );
    if (verdict === "pair") {
      life.pair({ userId: openId, channelId: chatId }, (reply) =>
        sendText(chatId, reply, life.signal),
      );
      return;
    }
    if (verdict !== "admit") {
      life.ignored({ userId: openId, channelId: chatId }, kind);
      return;
    }
    if (message.message_type === "image" && kind === "dm")
      return handleImage({ message, messageId, chatId, openId, eventId, createdMs });
    if (message.message_type !== "text") return;
    const mentions = Array.isArray(message.mentions) ? message.mentions.slice(0, 50) : [];
    if (kind === "group") {
      const self = await botId(life.signal);
      if (!mentions.some((entry) => record(record(entry).id).open_id === self)) return;
    }
    let body = "";
    try {
      body = text(record(JSON.parse(String(message.content))).text, 20_000) ?? "";
    } catch {
      return;
    }
    // Mentions appear as @_user_N placeholders; names are dropped so none can ping or impersonate.
    body = body
      .replaceAll(/@_user_\d+/gu, "")
      .replaceAll(/\s+/gu, " ")
      .trim();
    if (!body) return;
    life.setState("online");
    life.deliver({
      message: {
        eventId,
        platform: "feishu",
        workspaceId: credentials.appId,
        channelId: chatId,
        threadId: `feishu:${chatId}`,
        userId: openId,
        text: body,
        occurredAt: new Date(createdMs).toISOString(),
        chatKind: kind,
      },
      reply: (reply, replySignal) => sendText(chatId, reply, replySignal),
    });
  }

  /** Websocket mode: events arrive on the stream, already authenticated by the connection. */
  function handleStreamEvent(payload: Record<string, unknown>) {
    const header = record(payload.header);
    if (header.event_type !== "im.message.receive_v1" || header.app_id !== credentials.appId)
      return;
    const eventId = text(header.event_id, 128);
    const created = Number(header.create_time);
    if (!eventId) return;
    void handleMessage(
      record(payload.event),
      eventId,
      Number.isFinite(created) ? created : now(),
    ).catch(() => options.onDiagnostic?.(REPLY));
  }

  async function runStream() {
    let backoff = 2_000;
    while (!life.closed) {
      const began = now();
      try {
        await runFeishuSession({
          host,
          region: credentials.region,
          appId: credentials.appId,
          appSecret: credentials.appSecret,
          fetchImpl,
          WebSocketImpl,
          signal: life.signal,
          now,
          onEvent: handleStreamEvent,
          onOnline: () => life.setState("online"),
        });
        if (now() - began > 30_000) backoff = 2_000;
      } catch (error) {
        if (life.closed) return;
        if (error instanceof PlatformFailure && error.code === "CHANNEL_FEISHU_AUTH_FAILED") {
          life.setState("failed", "CHANNEL_FEISHU_AUTH_FAILED");
          return;
        }
        life.setState(
          "failed",
          error instanceof PlatformFailure ? error.code : "CHANNEL_FEISHU_STREAM_FAILED",
        );
      }
      if (life.closed) return;
      if (life.status().state !== "failed") life.setState("starting");
      await wait(life.signal, backoff);
      backoff = Math.min(backoff * 2, 60_000);
    }
  }

  const json = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), {
      status,
      headers: { "content-type": "application/json" },
    });

  /** Whether the request carries a fresh, valid Feishu signature. */
  function isSigned(request: Request, raw: string, encryptKey: string) {
    const timestamp = request.headers.get("x-lark-request-timestamp") ?? "";
    const nonce = request.headers.get("x-lark-request-nonce") ?? "";
    const signature = request.headers.get("x-lark-signature") ?? "";
    const stamp = Number(timestamp) * 1000;
    return (
      timestamp !== "" &&
      nonce !== "" &&
      Number.isFinite(stamp) &&
      Math.abs(now() - stamp) <= FRESH_MS &&
      equal(signature, feishuSignature(timestamp, nonce, encryptKey, raw))
    );
  }
  /**
   * Feishu does not sign the one-off URL check. It is the only unsigned
   * request taken, and only to echo a sanitised challenge after the token matches, so an unsigned
   * body that does not parse or decrypt becomes an empty payload instead of an error.
   */
  function readWebhookPayload(raw: string, encryptKey: string, signed: boolean) {
    let payload: Record<string, unknown> = {};
    try {
      payload = record(JSON.parse(raw));
    } catch (error) {
      if (signed) throw error;
    }
    if (typeof payload.encrypt !== "string") return payload;
    if (signed) return record(JSON.parse(decryptFeishu(payload.encrypt, encryptKey)));
    try {
      return record(JSON.parse(decryptFeishu(payload.encrypt, encryptKey)));
    } catch {
      return {};
    }
  }
  function acceptMessageEvent(header: Record<string, unknown>, payload: Record<string, unknown>) {
    if (header.event_type !== "im.message.receive_v1" || header.app_id !== credentials.appId)
      return;
    const eventId = text(header.event_id, 128);
    const created = Number(header.create_time);
    if (!eventId) return;
    // Feishu retries unless it hears back quickly, so the work continues after the answer.
    void handleMessage(
      record(payload.event),
      eventId,
      Number.isFinite(created) ? created : now(),
    ).catch(() => options.onDiagnostic?.(REPLY));
  }

  return {
    status: life.status,
    async notify(target, message, notifySignal) {
      await sendText(target.channelId, message, notifySignal);
    },
    async start() {
      if (started || life.closed) return;
      started = true;
      if (websocket) {
        loop = runStream().catch(() => life.setState("failed", "CHANNEL_FEISHU_STREAM_FAILED"));
        return;
      }
      if (
        !config.publicWebhookUrl ||
        new URL(config.publicWebhookUrl).pathname !== `/api/channel-agent/${config.connectionId}`
      ) {
        life.setState("setup_required", "CHANNEL_FEISHU_CALLBACK_REQUIRED");
        return;
      }
      life.setState("setup_required", "CHANNEL_FEISHU_AWAITING_CALLBACK");
    },
    async stop() {
      await life.close();
      await loop;
    },
    async handleWebhook(request) {
      // Websocket mode has no callback; a request to it is not for this connection.
      if (websocket || !credentials.encryptKey || !credentials.verificationToken)
        return new Response(null, { status: 404 });
      const { encryptKey, verificationToken } = credentials;
      if (life.closed || !started) return new Response(null, { status: 404 });
      if (request.method !== "POST") return new Response(null, { status: 405 });
      try {
        const raw = await readPlatformText(
          new Response(request.body),
          AbortSignal.any([life.signal, request.signal]),
        );
        // Authenticate Feishu BEFORE the body is decrypted or parsed.
        const signed = isSigned(request, raw, encryptKey);
        const payload = readWebhookPayload(raw, encryptKey, signed);
        const header = record(payload.header);
        // The verification token inside the event is the second factor.
        const given = text(header.token, 512) ?? text(payload.token, 512) ?? "";
        if (!equal(given, verificationToken)) {
          options.onDiagnostic?.(
            signed ? "CHANNEL_FEISHU_TOKEN_INVALID" : "CHANNEL_FEISHU_SIGNATURE_INVALID",
          );
          return new Response(null, { status: 401 });
        }
        if (payload.type === "url_verification") {
          const challenge = text(payload.challenge, 256);
          return challenge && /^[A-Za-z0-9_-]+$/u.test(challenge)
            ? json({ challenge })
            : new Response(null, { status: 400 });
        }
        if (!signed) {
          options.onDiagnostic?.("CHANNEL_FEISHU_SIGNATURE_INVALID");
          return new Response(null, { status: 401 });
        }
        acceptMessageEvent(header, payload);
        return json({ code: 0, msg: "ok" });
      } catch {
        return new Response(null, { status: 400 });
      }
    },
  };
};
