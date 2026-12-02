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
  type ApprovalCard,
  type ExtraPlatformFactory,
} from "./extra-common.js";

const GRAPH = "https://graph.facebook.com/v21.0";
const equal = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};
const list = (value: unknown, max: number): unknown[] =>
  Array.isArray(value) ? value.slice(0, max) : [];

/**
 * WhatsApp Business Cloud API webhook. The X-Hub-Signature-256 HMAC (app secret)
 * over the raw body is verified BEFORE the JSON is parsed; the sender number and
 * business phone number id are checked before any message text is read.
 */
export const createWhatsAppCloudTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "whatsapp-cloud") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "whatsapp-cloud" }> =
    rawCredentials;
  const fetchImpl = deps.fetch ?? fetch;
  const life = createLifecycle(options);
  let started = false;
  const ok = () => new Response(null, { status: 200 });

  interface Inbound {
    id: string;
    from: string;
    body: string;
    sent: number;
    /** A native button tap: an unknown reference is a stale tap, never chat text. */
    native?: boolean;
  }
  /** Authorises the sender before any text or button id is read. */
  function parseInbound(message: Record<string, unknown>, phone: unknown): Inbound | undefined {
    const verdict = checkAccess(config, message.from, phone, "dm");
    if (verdict === "pair") {
      const target = message.from as string;
      life.pair({ userId: target, channelId: String(phone) }, (reply) =>
        send(target, { type: "text", text: { body: reply, preview_url: false } }, life.signal),
      );
      return undefined;
    }
    if (verdict !== "admit") {
      life.ignored({ userId: message.from, channelId: phone }, "dm");
      return undefined;
    }
    const id = text(message.id, 256);
    const sent = Number(message.timestamp);
    if (!id || !Number.isFinite(sent)) return undefined;
    const from = message.from as string;
    if (message.type === "interactive") {
      // An approval button tap: the id carries only a reference and a choice, never free text.
      const tap = /^appr:([A-Za-z0-9_-]{8}):(approve|deny)$/u.exec(
        text(record(record(message.interactive).button_reply).id, 64) ?? "",
      );
      return tap ? { id, from, body: `${tap[2]} ${tap[1]}`, sent, native: true } : undefined;
    }
    if (message.type !== "text") return undefined;
    const body = text(record(message.text).body, 4_096);
    return body?.trim() ? { id, from, body, sent } : undefined;
  }
  /** Sender and business number are authorised before the text is read. */
  function* inboundMessages(payload: Record<string, unknown>): Generator<Inbound> {
    for (const entry of list(payload.entry, 20)) {
      for (const change of list(record(entry).changes, 20)) {
        const value = record(record(change).value);
        const phone = record(value.metadata).phone_number_id;
        if (phone !== credentials.phoneNumberId) continue;
        for (const item of list(value.messages, 50)) {
          const inbound = parseInbound(record(item), phone);
          if (inbound) yield inbound;
        }
      }
    }
  }
  const send = (from: string, payload: Record<string, unknown>, replySignal: AbortSignal) =>
    requestJson(
      fetchImpl,
      `${GRAPH}/${credentials.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${credentials.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ messaging_product: "whatsapp", to: from, ...payload }),
      },
      AbortSignal.any([life.signal, replySignal]),
      "CHANNEL_WHATSAPP_REPLY_FAILED",
    );
  /** Approve / Deny reply buttons (a three button cap leaves no room for session or always, which stay typed). */
  const presentApproval =
    (from: string, replySignal: AbortSignal) =>
    async (card: ApprovalCard): Promise<void> => {
      const typed = [
        ...(!card.denyOnly && card.scopes.includes("session")
          ? [`"approve session ${card.reference}"`]
          : []),
        ...(!card.denyOnly && card.scopes.includes("always")
          ? [`"approve always ${card.reference}"`]
          : []),
      ];
      const lines = [
        `*${card.title}*`,
        card.detail || "The agent is asking to continue.",
        ...(card.denyOnly
          ? ["Too long to show in full, so it can only be denied here. Open Amble to review it."]
          : []),
        ...(typed.length ? [`To approve more widely, reply ${typed.join(" or ")}.`] : []),
      ];
      const body = defuseMentions(lines.join("\n\n"));
      const button = (choice: "approve" | "deny", title: string) => ({
        type: "reply",
        reply: { id: `appr:${card.reference}:${choice}`, title },
      });
      await send(
        from,
        {
          type: "interactive",
          interactive: {
            type: "button",
            body: { text: body.length > 1_024 ? `${body.slice(0, 1_021)}...` : body },
            action: {
              buttons: [
                ...(card.denyOnly ? [] : [button("approve", "Approve")]),
                button("deny", "Deny"),
              ],
            },
          },
        },
        replySignal,
      );
    };
  function deliver({ id, from, body, sent, native }: Inbound) {
    life.setState("online");
    const presentSignal = life.signal;
    life.deliver(
      {
        message: {
          eventId: id,
          platform: "whatsapp-cloud",
          workspaceId: credentials.phoneNumberId,
          channelId: credentials.phoneNumberId,
          threadId: `whatsapp-cloud:${credentials.phoneNumberId}:${from}`,
          userId: from,
          text: body,
          occurredAt: new Date(sent * 1000).toISOString(),
          chatKind: "dm",
        },
        reply: async (reply, replySignal) => {
          for (const part of splitPlain(defuseMentions(reply), 3_500)) {
            if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
            await send(
              from,
              { type: "text", text: { body: part, preview_url: false } },
              replySignal,
            );
          }
        },
      },
      { present: presentApproval(from, presentSignal), strict: native === true },
    );
  }

  return {
    status: life.status,
    async notify(target, message, notifySignal) {
      if (!target.userId) throw new Error("CHANNEL_NOTIFY_UNSUPPORTED");
      for (const part of splitPlain(defuseMentions(message), 3_500)) {
        if (life.closed || notifySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
        await send(
          target.userId,
          { type: "text", text: { body: part, preview_url: false } },
          notifySignal,
        );
      }
    },
    async start() {
      if (started || life.closed) return;
      started = true;
      if (
        !config.publicWebhookUrl ||
        new URL(config.publicWebhookUrl).pathname !== `/api/channel-agent/${config.connectionId}`
      ) {
        life.setState("setup_required", "CHANNEL_WHATSAPP_CALLBACK_REQUIRED");
        return;
      }
      life.setState("setup_required", "CHANNEL_WHATSAPP_AWAITING_CALLBACK");
    },
    async stop() {
      await life.close();
    },
    async handleWebhook(request) {
      if (life.closed || !started) return new Response(null, { status: 404 });
      try {
        if (request.method === "GET") {
          const query = new URL(request.url).searchParams;
          const challenge = query.get("hub.challenge") ?? "";
          if (
            query.get("hub.mode") === "subscribe" &&
            equal(query.get("hub.verify_token") ?? "", credentials.verifyToken) &&
            /^[A-Za-z0-9_-]{1,256}$/u.test(challenge)
          )
            return new Response(challenge, {
              status: 200,
              headers: { "content-type": "text/plain" },
            });
          return new Response(null, { status: 403 });
        }
        if (request.method !== "POST") return new Response(null, { status: 405 });
        const callbackSignal = AbortSignal.any([life.signal, request.signal]);
        const raw = await readPlatformText(new Response(request.body), callbackSignal);
        const signature = /^sha256=([0-9a-f]{64})$/u.exec(
          request.headers.get("x-hub-signature-256") ?? "",
        );
        // Authenticate Meta BEFORE parsing the body.
        const expected = createHmac("sha256", credentials.appSecret).update(raw).digest("hex");
        if (!signature || !equal(signature[1]!, expected))
          return new Response(null, { status: 401 });
        const payload = record(JSON.parse(raw));
        if (payload.object !== "whatsapp_business_account") return ok();
        for (const inbound of inboundMessages(payload)) deliver(inbound);
        return ok();
      } catch {
        return new Response(null, { status: 400 });
      }
    },
  };
};
