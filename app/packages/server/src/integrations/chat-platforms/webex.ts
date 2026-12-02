import { createHmac, timingSafeEqual } from "node:crypto";
import { readPlatformText } from "./body.js";
import {
  checkAccess,
  createLifecycle,
  defuseMentions,
  record,
  requestJson,
  splitPlain,
  text,
  type ExtraPlatformFactory,
} from "./extra-common.js";

const API = "https://webexapis.com/v1";
const ID = /^[A-Za-z0-9_=-]{8,512}$/u;

const equal = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * Webex bot webhook (ADR-0213). Portions of the structure Copyright (c) 2025 Nous Research
 * (MIT), as in the webhook adapters (WhatsApp Cloud,
 * SMS): signature before parsing, sender and room authorised from metadata before the message
 * text is fetched. The TypeScript is original and written from Webex's public webhook
 * documentation. `X-Spark-Signature` is the hex HMAC-SHA1 of the raw body keyed by the secret
 * given when the webhook was created.
 */
export const createWebexTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "webex") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "webex" }> = rawCredentials;
  const fetchImpl = deps.fetch ?? fetch;
  const life = createLifecycle(options);
  let started = false;
  let me: { id: string; name: string } | undefined;
  const ok = () => new Response(null, { status: 200 });

  const call = (
    path: string,
    init: RequestInit,
    failure: string,
    signal: AbortSignal = life.signal,
  ) =>
    requestJson(
      fetchImpl,
      `${API}${path}`,
      {
        ...init,
        headers: {
          authorization: `Bearer ${credentials.botToken}`,
          "content-type": "application/json",
        },
      },
      AbortSignal.any([life.signal, signal]),
      failure,
    );
  const post = (
    roomId: string,
    markdown: string,
    parentId: string | undefined,
    signal: AbortSignal,
  ) =>
    call(
      "/messages",
      {
        method: "POST",
        body: JSON.stringify({ roomId, markdown, ...(parentId ? { parentId } : {}) }),
      },
      "CHANNEL_WEBEX_REPLY_FAILED",
      signal,
    );
  async function sendText(
    roomId: string,
    value: string,
    parentId: string | undefined,
    signal: AbortSignal,
  ) {
    for (const part of splitPlain(defuseMentions(value), 6_000)) {
      if (life.closed || signal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      await post(roomId, part, parentId, signal);
    }
  }
  async function identity() {
    if (me) return me;
    const body = await call("/people/me", { method: "GET" }, "CHANNEL_WEBEX_REQUEST_FAILED");
    const id = text(body.id, 512);
    if (!id) throw new Error("CHANNEL_WEBEX_REQUEST_FAILED");
    me = { id, name: text(body.displayName, 128) ?? "" };
    return me;
  }

  /** The room, sender and message a webhook names, or undefined when it is malformed. */
  function webhookTarget(data: Record<string, unknown>) {
    const roomId = data.roomId;
    const email = data.personEmail;
    const messageId = data.id;
    if (
      typeof roomId !== "string" ||
      typeof email !== "string" ||
      typeof messageId !== "string" ||
      !ID.test(roomId) ||
      !ID.test(messageId)
    )
      return undefined;
    const kind = ({ direct: "dm", group: "group" } as Record<string, "dm" | "group">)[
      String(data.roomType)
    ];
    return kind ? { roomId, email, messageId, kind } : undefined;
  }

  async function handleEvent(data: Record<string, unknown>) {
    const target = webhookTarget(data);
    if (!target) return;
    const { roomId, email, messageId, kind } = target;
    // Authorise from webhook metadata before the message text is fetched.
    const verdict = checkAccess(
      kind === "dm" ? { ...config, allowedChannelIds: [roomId] } : config,
      email,
      roomId,
      kind,
    );
    if (verdict === "pair") {
      life.pair({ userId: email, channelId: roomId }, (reply) =>
        sendText(roomId, reply, undefined, life.signal),
      );
      return;
    }
    if (verdict !== "admit") {
      life.ignored({ userId: email, channelId: roomId }, kind);
      return;
    }
    const self = await identity();
    if (data.personId === self.id) return;
    const message = await call(
      `/messages/${encodeURIComponent(messageId)}`,
      { method: "GET" },
      "CHANNEL_WEBEX_REQUEST_FAILED",
    );
    // The fetched message must be the one the webhook named, from the same person and room.
    if (
      message.id !== messageId ||
      message.roomId !== roomId ||
      typeof message.personEmail !== "string" ||
      message.personEmail.toLowerCase() !== email.toLowerCase()
    )
      return;
    let body = text(message.text, 7_500)?.trim() ?? "";
    // In a group the bot is addressed by name; drop it from the front.
    if (self.name && body.toLowerCase().startsWith(self.name.toLowerCase()))
      body = body.slice(self.name.length).trim();
    if (!body) return;
    const parent = text(message.parentId, 512) ?? messageId;
    const created = Date.parse(String(data.created));
    life.setState("online");
    life.deliver({
      message: {
        eventId: messageId,
        platform: "webex",
        workspaceId: "webex",
        channelId: roomId,
        threadId: `webex:${roomId}:${kind === "group" ? parent : "dm"}`,
        userId: email,
        text: body,
        occurredAt: new Date(Number.isFinite(created) ? created : Date.now()).toISOString(),
        chatKind: kind,
      },
      reply: (reply, replySignal) =>
        sendText(roomId, reply, kind === "group" ? parent : undefined, replySignal),
    });
  }

  return {
    status: life.status,
    async notify(target, message, notifySignal) {
      await sendText(target.channelId, message, undefined, notifySignal);
    },
    async start() {
      if (started || life.closed) return;
      started = true;
      if (
        !config.publicWebhookUrl ||
        new URL(config.publicWebhookUrl).pathname !== `/api/channel-agent/${config.connectionId}`
      ) {
        life.setState("setup_required", "CHANNEL_WEBEX_CALLBACK_REQUIRED");
        return;
      }
      life.setState("setup_required", "CHANNEL_WEBEX_AWAITING_CALLBACK");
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
        // Authenticate Webex BEFORE parsing the body.
        const expected = createHmac("sha1", credentials.webhookSecret).update(raw).digest("hex");
        if (!equal((request.headers.get("x-spark-signature") ?? "").toLowerCase(), expected)) {
          options.onDiagnostic?.("CHANNEL_WEBEX_SIGNATURE_INVALID");
          return new Response(null, { status: 401 });
        }
        const payload = record(JSON.parse(raw));
        if (payload.resource === "messages" && payload.event === "created") {
          // The text is fetched after the answer, so Webex's retry timer is never held up.
          const task = handleEvent(record(payload.data)).catch(() =>
            options.onDiagnostic?.("CHANNEL_WEBEX_REQUEST_FAILED"),
          );
          void task;
        }
        return ok();
      } catch {
        return new Response(null, { status: 400 });
      }
    },
  };
};
