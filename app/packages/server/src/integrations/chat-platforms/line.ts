import { createHmac, timingSafeEqual } from "node:crypto";
import { readPlatformText } from "./body.js";
import { fetchInboundImage } from "./inbound-image.js";
import {
  checkAccess,
  createLifecycle,
  record,
  requestJson,
  splitPlain,
  stripMarkdown,
  survivesStripMarkdown,
  text,
  type ExtraPlatformFactory,
} from "./extra-common.js";

const API = "https://api.line.me/v2/bot/message";
const BUBBLE = 4_500;
const MAX_PER_CALL = 5;
/** A reply token is single use and short lived; after this the push API is used instead. */
const REPLY_TOKEN_MS = 50_000;

const equal = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};
const list = (value: unknown, max: number): unknown[] =>
  Array.isArray(value) ? value.slice(0, max) : [];

/**
 * LINE Messaging API webhook (ADR-0212). Portions Copyright (c) 2025 Nous Research
 * (MIT). The
 * `X-Line-Signature` HMAC-SHA256 (channel secret) over the raw body is verified BEFORE the JSON is
 * parsed. Departures: only listed or paired users reach the agent (no open mode), a group message
 * must mention the bot, and media is not read.
 */
export const createLineTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "line") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "line" }> = rawCredentials;
  const fetchImpl = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const life = createLifecycle(options, { shows: survivesStripMarkdown });
  let started = false;
  const ok = () => new Response(null, { status: 200 });

  const call = (path: "reply" | "push", body: Record<string, unknown>, replySignal: AbortSignal) =>
    requestJson(
      fetchImpl,
      `${API}/${path}`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${credentials.channelAccessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      },
      AbortSignal.any([life.signal, replySignal]),
      "CHANNEL_LINE_REPLY_FAILED",
    );
  /**
   * Up to five bubbles per call. The reply token (single use, free) goes first while it is fresh and
   * the push API carries the rest and any answer whose token was spent or rejected.
   */
  async function sendText(
    to: string,
    value: string,
    replySignal: AbortSignal,
    token?: { value: string; expires: number },
  ) {
    const bubbles = splitPlain(stripMarkdown(value), BUBBLE).map((part) => ({
      type: "text",
      text: part,
    }));
    let offset = 0;
    if (token && now() < token.expires) {
      const first = bubbles.slice(0, MAX_PER_CALL);
      try {
        await call("reply", { replyToken: token.value, messages: first }, replySignal);
        offset = first.length;
      } catch {
        // A spent or expired token falls through to push.
      }
      token.expires = 0;
    }
    for (; offset < bubbles.length; offset += MAX_PER_CALL) {
      if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      await call(
        "push",
        { to, messages: bubbles.slice(offset, offset + MAX_PER_CALL) },
        replySignal,
      );
    }
  }

  /**
   * A picture in a direct chat (ADR-0241), fetched from LINE's content API by message id. Groups
   * send no mention with a picture, so a group picture is never for the bot. A picture LINE does not
   * host itself (an external provider) is ignored.
   */
  function handleImage(
    event: Record<string, unknown>,
    message: Record<string, unknown>,
    context: {
      kind: "dm" | "group";
      userId: string;
      chat: string;
      token: { value: string; expires: number } | undefined;
    },
  ) {
    const id = text(message.id, 32);
    const at = Number(event.timestamp);
    if (
      context.kind !== "dm" ||
      !id ||
      !/^[0-9]{1,32}$/u.test(id) ||
      record(message.contentProvider).type !== "line" ||
      !Number.isFinite(at)
    )
      return;
    void deliverImage(context, id, event, at);
  }

  async function deliverImage(
    context: {
      kind: "dm" | "group";
      userId: string;
      chat: string;
      token: { value: string; expires: number } | undefined;
    },
    id: string,
    event: Record<string, unknown>,
    at: number,
  ) {
    const image = await fetchInboundImage({
      fetchImpl,
      url: `https://api-data.line.me/v2/bot/message/${id}/content`,
      host: "api-data.line.me",
      headers: { authorization: `Bearer ${credentials.channelAccessToken}` },
      signal: life.signal,
    });
    if (!image) return options.onDiagnostic?.("CHANNEL_MEDIA_REJECTED");
    life.setState("online");
    life.deliver({
      message: {
        eventId: text(event.webhookEventId, 128) ?? id,
        platform: "line",
        workspaceId: "line",
        channelId: context.chat,
        threadId: `line:${context.chat}`,
        userId: context.userId,
        text: "[image]",
        occurredAt: new Date(at).toISOString(),
        chatKind: context.kind,
        images: [image],
      },
      reply: (reply, replySignal) => sendText(context.chat, reply, replySignal, context.token),
    });
  }

  function lineSource(source: Record<string, unknown>) {
    const kind = ({ user: "dm", group: "group", room: "group" } as Record<string, "dm" | "group">)[
      String(source.type)
    ];
    const userId = source.userId;
    const chat = kind === "dm" ? userId : (kind && (source.groupId ?? source.roomId)) || undefined;
    if (!kind || typeof userId !== "string" || typeof chat !== "string") return undefined;
    return { kind, userId, chat };
  }

  function handleEvent(event: Record<string, unknown>) {
    if (event.type !== "message") return;
    const source = lineSource(record(event.source));
    if (!source) return;
    const { kind, userId, chat } = source;
    // A direct message's chat is the person, so listing the person is enough.
    const verdict = checkAccess(
      kind === "dm" ? { ...config, allowedChannelIds: [chat] } : config,
      userId,
      chat,
      kind,
    );
    const replyToken = text(event.replyToken, 128);
    const token = replyToken ? { value: replyToken, expires: now() + REPLY_TOKEN_MS } : undefined;
    if (verdict === "pair") {
      life.pair({ userId, channelId: chat }, (reply) => sendText(chat, reply, life.signal, token));
      return;
    }
    if (verdict !== "admit") {
      life.ignored({ userId, channelId: chat }, kind);
      return;
    }
    const message = record(event.message);
    if (message.type === "image") return handleImage(event, message, { kind, userId, chat, token });
    if (message.type !== "text") return;
    // Groups send every line to the bot; only one that mentions it is for the agent.
    if (
      kind === "group" &&
      !list(record(message.mention).mentionees, 20).some((entry) => record(entry).isSelf === true)
    )
      return;
    const id = text(event.webhookEventId, 128) ?? text(message.id, 128);
    const body = text(message.text, 5_000);
    const at = Number(event.timestamp);
    if (!id || !body?.trim() || !Number.isFinite(at)) return;
    life.setState("online");
    life.deliver({
      message: {
        eventId: id,
        platform: "line",
        workspaceId: "line",
        channelId: chat,
        threadId: `line:${chat}`,
        userId,
        text: body,
        occurredAt: new Date(at).toISOString(),
        chatKind: kind,
      },
      reply: (reply, replySignal) => sendText(chat, reply, replySignal, token),
    });
  }

  return {
    status: life.status,
    async notify(target, message, notifySignal) {
      await sendText(target.channelId, message, notifySignal);
    },
    async start() {
      if (started || life.closed) return;
      started = true;
      if (
        !config.publicWebhookUrl ||
        new URL(config.publicWebhookUrl).pathname !== `/api/channel-agent/${config.connectionId}`
      ) {
        life.setState("setup_required", "CHANNEL_LINE_CALLBACK_REQUIRED");
        return;
      }
      life.setState("setup_required", "CHANNEL_LINE_AWAITING_CALLBACK");
    },
    async stop() {
      await life.close();
    },
    async handleWebhook(request) {
      if (life.closed || !started) return new Response(null, { status: 404 });
      if (request.method !== "POST") return new Response(null, { status: 405 });
      try {
        const raw = await readPlatformText(
          new Response(request.body),
          AbortSignal.any([life.signal, request.signal]),
        );
        // Authenticate LINE BEFORE parsing the body.
        const expected = createHmac("sha256", credentials.channelSecret)
          .update(raw)
          .digest("base64");
        if (!equal(request.headers.get("x-line-signature") ?? "", expected)) {
          options.onDiagnostic?.("CHANNEL_LINE_SIGNATURE_INVALID");
          return new Response(null, { status: 401 });
        }
        const payload = record(JSON.parse(raw));
        for (const event of list(payload.events, 50)) handleEvent(record(event));
        return ok();
      } catch {
        return new Response(null, { status: 400 });
      }
    },
  };
};
