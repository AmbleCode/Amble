import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readPlatformText } from "./body.js";
import {
  checkAccess,
  createLifecycle,
  record,
  requestJson,
  splitPlain,
  text,
  type ExtraPlatformFactory,
} from "./extra-common.js";

const MAX_TEXT = 4_000;
const HEX_64 = /^[a-f0-9]{64}$/u;
const RANDOM = /^[A-Za-z0-9+/=_-]{8,128}$/u;

const equalHex = (expected: string, actual: string) => {
  if (!HEX_64.test(actual)) return false;
  const left = Buffer.from(expected, "hex");
  const right = Buffer.from(actual, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
};
const list = (value: unknown, max: number): unknown[] =>
  Array.isArray(value) ? value.slice(0, max) : [];

/**
 * Nextcloud Talk webhook bot (Talk 17.1+, `bots-v1`), on the shared channel-agent contract.
 *
 * Inbound: `X-Nextcloud-Talk-Signature` is HMAC-SHA256 over `X-Nextcloud-Talk-Random` + raw body
 * with the bot's shared secret, checked before the JSON is parsed. Outbound: the same scheme signs
 * the JSON body sent to the bot message endpoint. The Talk payload does not distinguish a direct
 * conversation from a room; `dmRoomTokens` is the owner's explicit list, and every other room is a
 * group. A group message needs a structured Talk mention parameter whose name is `botName` (or a
 * leading `@botName`).
 *
 * Behaviour follows Nextcloud's published bot API.
 * Only listed or paired people reach the agent, a group must mention the bot, and no media
 * is read.
 */
export const createNextcloudTalkTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "nextcloud-talk") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "nextcloud-talk" }> =
    rawCredentials;
  const base = credentials.baseUrl.replace(/\/+$/u, "");
  const fetchImpl = deps.fetch ?? fetch;
  const life = createLifecycle(options);
  const dmRooms = new Set(credentials.dmRoomTokens ?? []);
  let started = false;

  const sign = (body: string) => {
    const random = Buffer.from(
      Array.from({ length: 32 }, () => Math.floor(Math.random() * 256)),
    ).toString("hex");
    const signature = createHmac("sha256", credentials.botSecret)
      .update(`${random}${body}`)
      .digest("hex");
    return { random, signature };
  };

  async function sendText(roomId: string, value: string, sendSignal: AbortSignal) {
    for (const part of splitPlain(value, MAX_TEXT)) {
      if (life.closed || sendSignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      const body = JSON.stringify({
        message: part,
        referenceId: randomBytes(32).toString("hex"),
      });
      const { random, signature } = sign(body);
      await requestJson(
        fetchImpl,
        `${base}/ocs/v2.php/apps/spreed/api/v1/bot/${encodeURIComponent(roomId)}/message`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json",
            "ocs-apirequest": "true",
            "x-nextcloud-talk-bot-random": random,
            "x-nextcloud-talk-bot-signature": signature,
          },
          body,
        },
        AbortSignal.any([life.signal, sendSignal]),
        "CHANNEL_NEXTCLOUD_SEND_FAILED",
      );
    }
  }

  function mentioned(content: Record<string, unknown>, body: string): boolean {
    const name = credentials.botName.trim().toLowerCase();
    const parameters = record(content.parameters);
    return (
      Object.values(parameters).some((value) => {
        const entry = record(value);
        return (
          entry.type === "call" &&
          typeof entry.name === "string" &&
          entry.name.trim().toLowerCase() === name
        );
      }) || body.trim().toLowerCase().startsWith(`@${name}`)
    );
  }

  function handleCreate(payload: Record<string, unknown>) {
    if (payload.type !== "Create") return;
    const actor = record(payload.actor);
    const object = record(payload.object);
    if (object.type !== "Note" || object.name !== "message") return;
    const target = record(payload.target);
    const roomId = text(target.id, 256);
    const actorId = text(actor.id, 256);
    const messageId = text(object.id, 128);
    if (!roomId || !actorId || !messageId) return;
    const separator = actorId.indexOf("/");
    const actorType = separator === -1 ? actorId : actorId.slice(0, separator);
    const userId = separator === -1 ? actorId : actorId.slice(separator + 1);
    if (!userId) return;
    // A bot's own message (or another bot's) is not input; Talk marks bots as `bots/<id>`.
    if (actorType === "bots") return;
    let content: Record<string, unknown> = {};
    try {
      content = record(JSON.parse(typeof object.content === "string" ? object.content : "{}"));
    } catch {
      return;
    }
    const body = text(content.message, 32_000);
    if (!body?.trim()) return;
    const chatKind = dmRooms.has(roomId) ? ("dm" as const) : ("group" as const);
    const verdict = checkAccess(config, userId, roomId, chatKind);
    if (verdict === "pair") {
      life.pair({ userId, channelId: roomId }, (reply) => sendText(roomId, reply, life.signal));
      return;
    }
    if (verdict !== "admit") {
      life.ignored({ userId, channelId: roomId }, chatKind);
      return;
    }
    if (chatKind === "group" && !mentioned(content, body)) return;
    const at = typeof payload.timestamp === "number" ? payload.timestamp * 1_000 : Date.now();
    life.setState("online");
    life.deliver({
      message: {
        eventId: `nextcloud:${messageId}`,
        platform: "nextcloud-talk",
        workspaceId: new URL(base).host,
        channelId: roomId,
        threadId: `nextcloud:${roomId}`,
        userId,
        text: body,
        occurredAt: new Date(at).toISOString(),
        chatKind,
      },
      reply: (reply, replySignal) => sendText(roomId, reply, replySignal),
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
        life.setState("setup_required", "CHANNEL_NEXTCLOUD_CALLBACK_REQUIRED");
        return;
      }
      life.setState("setup_required", "CHANNEL_NEXTCLOUD_AWAITING_CALLBACK");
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
        // Authenticate BEFORE parsing the body.
        const random = request.headers.get("x-nextcloud-talk-random") ?? "";
        const signature = request.headers.get("x-nextcloud-talk-signature") ?? "";
        if (!RANDOM.test(random)) {
          options.onDiagnostic?.("CHANNEL_NEXTCLOUD_SIGNATURE_INVALID");
          return new Response(null, { status: 401 });
        }
        const expected = createHmac("sha256", credentials.botSecret)
          .update(`${random}${raw}`)
          .digest("hex");
        if (!equalHex(expected, signature)) {
          options.onDiagnostic?.("CHANNEL_NEXTCLOUD_SIGNATURE_INVALID");
          return new Response(null, { status: 401 });
        }
        const payload = record(JSON.parse(raw));
        for (const entry of list(payload.events, 20)) handleCreate(record(entry));
        if (list(payload.events, 1).length === 0) handleCreate(payload);
        return new Response(null, { status: 200 });
      } catch {
        return new Response(null, { status: 400 });
      }
    },
  };
};
