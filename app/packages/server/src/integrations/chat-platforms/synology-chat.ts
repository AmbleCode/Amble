import { createHash, timingSafeEqual } from "node:crypto";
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

const MAX_TEXT = 2_000;

function equal(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

function fields(raw: string, contentType: string): Record<string, unknown> {
  if (contentType.includes("application/json")) return record(JSON.parse(raw));
  return Object.fromEntries(new URLSearchParams(raw).entries()) as Record<string, unknown>;
}

function tokenOf(request: Request, values: Record<string, unknown> | undefined): string {
  const body = values?.token;
  if (typeof body === "string" && body) return body;
  const query = new URL(request.url).searchParams.get("token");
  if (query) return query;
  for (const header of ["x-synology-token", "x-webhook-token", "x-openclaw-token"]) {
    const value = request.headers.get(header);
    if (value) return value;
  }
  const authorization = request.headers.get("authorization") ?? "";
  return authorization.toLowerCase().startsWith("bearer ") ? authorization.slice(7).trim() : "";
}

/**
 * Synology Chat webhook pair on the shared channel-agent contract.
 *
 * Inbound is a Synology outgoing webhook (`token`, `user_id`, `text`; form or JSON). The token is
 * compared in constant time before any other field is read; when it arrives only in the body the
 * script has to decode the form/JSON to find it, and nothing else is used until it matches. Replies
 * go to the owner's incoming webhook URL. Direct messages only: Synology Chat has no bot-initiated
 * conversation, no group bot and no join event.
 */
export const createSynologyChatTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "synology-chat") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "synology-chat" }> = rawCredentials;
  const fetchImpl = deps.fetch ?? fetch;
  const life = createLifecycle(options);
  let started = false;

  async function sendText(userId: string, value: string, sendSignal: AbortSignal) {
    if (!/^[0-9]{1,20}$/u.test(userId)) throw new Error("CHANNEL_SYNOLOGY_RECIPIENT_INVALID");
    for (const part of splitPlain(value, MAX_TEXT)) {
      if (life.closed || sendSignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      const payload = JSON.stringify({ text: part, user_ids: [Number(userId)] });
      await requestJson(
        fetchImpl,
        credentials.incomingUrl,
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ payload }).toString(),
        },
        AbortSignal.any([life.signal, sendSignal]),
        "CHANNEL_SYNOLOGY_SEND_FAILED",
      );
    }
  }

  function handlePayload(values: Record<string, unknown>, raw: string) {
    const userId = text(values.user_id, 32);
    const body = text(values.text, 32_000);
    if (!userId || !body?.trim()) return;
    // Synology Chat is direct messages only, so the person is also the chat.
    const verdict = checkAccess({ ...config, allowedChannelIds: [userId] }, userId, userId, "dm");
    if (verdict === "pair") {
      life.pair({ userId, channelId: userId }, (reply) => sendText(userId, reply, life.signal));
      return;
    }
    if (verdict !== "admit") {
      life.ignored({ userId, channelId: userId }, "dm");
      return;
    }
    const postId =
      typeof values.post_id === "string" || typeof values.post_id === "number"
        ? String(values.post_id)
        : "";
    life.setState("online");
    life.deliver({
      message: {
        eventId: postId
          ? `synology:${postId}`
          : `synology:${createHash("sha256").update(raw).digest("hex")}`,
        platform: "synology-chat",
        workspaceId: "synology-chat",
        channelId: userId,
        threadId: `synology:${userId}`,
        userId,
        text: body,
        occurredAt: new Date().toISOString(),
        chatKind: "dm",
      },
      reply: (reply, replySignal) => sendText(userId, reply, replySignal),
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
        life.setState("setup_required", "CHANNEL_SYNOLOGY_CALLBACK_REQUIRED");
        return;
      }
      life.setState("setup_required", "CHANNEL_SYNOLOGY_AWAITING_CALLBACK");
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
        const headerToken = tokenOf(request, undefined);
        // A body-only token is the usual Synology form: decode just enough to read it, compare it
        // before using any other field, and never read message text until it matches.
        let values: Record<string, unknown> | undefined;
        if (!headerToken) values = fields(raw, request.headers.get("content-type") ?? "");
        const token = headerToken || tokenOf(request, values);
        if (!token || !equal(credentials.token, token)) {
          options.onDiagnostic?.("CHANNEL_SYNOLOGY_TOKEN_INVALID");
          return new Response(null, { status: 401 });
        }
        values ??= fields(raw, request.headers.get("content-type") ?? "");
        handlePayload(values, raw);
        return new Response(null, { status: 204 });
      } catch {
        return new Response(null, { status: 400 });
      }
    },
  };
};
