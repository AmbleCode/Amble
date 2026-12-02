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
import { createAddressBook } from "./address-book.js";

const GATEWAY = "https://api.dingtalk.com/v1.0/gateway/connections/open";
const BOT_TOPIC = "/v1.0/im/bot/messages/get";
/** Replies go only to DingTalk's own hosts; the address came out of a message, so it is checked. */
const SESSION_WEBHOOK = /^https:\/\/(?:api|oapi)\.dingtalk\.com\//u;
const REPLY = "CHANNEL_DINGTALK_REPLY_FAILED";
/** A 5 minute safety margin on a stored session webhook. */
const WEBHOOK_MARGIN_MS = 300_000;

/**
 * DingTalk robot over Stream mode (ADR-0217). Portions Copyright (c) 2025 Nous Research
 * (MIT): the app connects out with its
 * client id and secret (no public callback), group messages need an @-mention (`isInAtList`), and
 * replies go to the message's session webhook. The TypeScript speaks the stream
 * protocol directly instead of through DingTalk's SDK. The channel is authenticated by the one-time
 * ticket DingTalk issues for the app's credentials; nothing is read from any other source.
 */
export const createDingTalkTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "dingtalk") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "dingtalk" }> = rawCredentials;
  const fetchImpl = deps.fetch ?? fetch;
  const wait = deps.sleep ?? defaultDelay;
  const now = deps.now ?? Date.now;
  const WebSocketImpl =
    deps.WebSocket ??
    (globalThis as { WebSocket?: new (url: string) => MinimalWebSocket }).WebSocket;
  const life = createLifecycle(options);
  const signal = life.signal;
  // The last session webhook of each admitted chat, kept so the person who asked for a restart can
  // be told it finished (ADR-0240). A webhook outlives a restart only for as long as DingTalk says.
  const webhooks = createAddressBook(options.directory, "dingtalk-webhooks.json");
  let loop: Promise<void> | undefined;
  let running = false;
  let socket: MinimalWebSocket | undefined;

  async function reply(
    webhook: string,
    expires: number,
    value: string,
    replySignal: AbortSignal,
  ): Promise<void> {
    if (!SESSION_WEBHOOK.test(webhook) || (expires > 0 && now() > expires))
      throw new PlatformFailure(REPLY);
    for (const part of splitPlain(defuseMentions(value), 4_000)) {
      if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      const response = await requestJson(
        fetchImpl,
        webhook,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ msgtype: "markdown", markdown: { title: "Amble", text: part } }),
        },
        AbortSignal.any([signal, replySignal]),
        REPLY,
      );
      if (response.errcode !== undefined && response.errcode !== 0)
        throw new PlatformFailure(REPLY);
    }
  }

  function handleMessage(data: Record<string, unknown>) {
    const conversationId = text(data.conversationId, 256);
    const userId = text(data.senderStaffId, 128) ?? text(data.senderId, 256);
    const kind = ({ "1": "dm", "2": "group" } as Record<string, "dm" | "group">)[
      String(data.conversationType)
    ];
    const webhook = text(data.sessionWebhook, 1_024);
    if (!conversationId || !userId || !kind || !webhook) return;
    const expires = Number(data.sessionWebhookExpiredTime);
    const respond = (value: string, replySignal: AbortSignal) =>
      reply(webhook, Number.isFinite(expires) ? expires : 0, value, replySignal);
    // Authorise from metadata before the content is read. A direct chat is the person.
    const verdict = checkAccess(
      kind === "dm" ? { ...config, allowedChannelIds: [conversationId] } : config,
      userId,
      conversationId,
      kind,
    );
    if (verdict === "pair") {
      life.pair({ userId, channelId: conversationId }, (message) => respond(message, life.signal));
      return;
    }
    if (verdict !== "admit") {
      life.ignored({ userId, channelId: conversationId }, kind);
      return;
    }
    void webhooks
      .set(conversationId, `${Number.isFinite(expires) ? expires : 0}|${webhook}`)
      .catch(() => options.onDiagnostic?.("CHANNEL_DINGTALK_ADDRESS_NOT_SAVED"));
    if (data.msgtype !== "text") return;
    if (kind === "group" && data.isInAtList !== true) return;
    const body = text(record(data.text).content, 20_000)?.trim();
    const id = text(data.msgId, 256);
    const created = Number(data.createAt);
    if (!body || !id) return;
    life.setState("online");
    life.deliver({
      message: {
        eventId: id,
        platform: "dingtalk",
        workspaceId: credentials.clientId,
        channelId: conversationId,
        threadId: `dingtalk:${conversationId}`,
        userId,
        text: body,
        occurredAt: new Date(Number.isFinite(created) ? created : now()).toISOString(),
        chatKind: kind,
      },
      reply: respond,
    });
  }

  /** One stream session: ticket, websocket, frames until it closes. */
  async function session(): Promise<void> {
    const ticket = await requestJson(
      fetchImpl,
      GATEWAY,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clientId: credentials.clientId,
          clientSecret: credentials.clientSecret,
          subscriptions: [{ type: "CALLBACK", topic: BOT_TOPIC }],
          ua: "amble",
        }),
      },
      signal,
      "CHANNEL_DINGTALK_REQUEST_FAILED",
    );
    const endpoint = text(ticket.endpoint, 512);
    const ticketValue = text(ticket.ticket, 512);
    if (!endpoint || !ticketValue || !WebSocketImpl)
      throw new PlatformFailure("CHANNEL_DINGTALK_STREAM_FAILED");
    const url = new URL(endpoint);
    if (url.protocol !== "wss:" || !url.hostname.endsWith(".dingtalk.com"))
      throw new PlatformFailure("CHANNEL_DINGTALK_STREAM_FAILED");
    url.searchParams.set("ticket", ticketValue);
    await new Promise<void>((resolve) => {
      const ws = new WebSocketImpl(url.toString());
      socket = ws;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        signal.removeEventListener("abort", finish);
        try {
          ws.close();
        } catch {
          /* already closed */
        }
        resolve();
      };
      signal.addEventListener("abort", finish, { once: true });
      const ack = (messageId: string, data: string) =>
        ws.send(
          JSON.stringify({
            code: 200,
            headers: { contentType: "application/json", messageId },
            message: "OK",
            data,
          }),
        );
      ws.addEventListener("open", () => life.setState("online"));
      ws.addEventListener("message", (event) => {
        if (typeof event.data !== "string" || event.data.length > 262_144) return;
        let frame: Record<string, unknown>;
        try {
          frame = record(JSON.parse(event.data));
        } catch {
          return;
        }
        const headers = record(frame.headers);
        const messageId = text(headers.messageId, 256) ?? "";
        if (frame.type === "SYSTEM") {
          if (headers.topic === "ping")
            ack(messageId, typeof frame.data === "string" ? frame.data : "{}");
          // The server asks for a fresh connection (for example before a restart on its side).
          else if (headers.topic === "disconnect") finish();
          return;
        }
        if (frame.type !== "CALLBACK" || headers.topic !== BOT_TOPIC) return;
        // Acknowledge first so DingTalk does not redeliver while the turn runs.
        ack(messageId, JSON.stringify({ response: null }));
        try {
          handleMessage(record(JSON.parse(String(frame.data))));
        } catch {
          options.onDiagnostic?.("CHANNEL_DINGTALK_MESSAGE_FAILED");
        }
      });
      ws.addEventListener("error", () => life.setState("failed", "CHANNEL_DINGTALK_STREAM_FAILED"));
      ws.addEventListener("close", finish);
    });
  }

  async function run() {
    let backoff = 2_000;
    while (!life.closed) {
      const started = now();
      try {
        await session();
        if (now() - started > 30_000) backoff = 2_000;
      } catch (error) {
        if (life.closed) return;
        if (
          error instanceof PlatformFailure &&
          (error.status === 400 || error.status === 401 || error.status === 403)
        ) {
          life.setState("failed", "CHANNEL_DINGTALK_AUTH_FAILED");
          return;
        }
        life.setState(
          "failed",
          error instanceof PlatformFailure ? error.code : "CHANNEL_DINGTALK_STREAM_FAILED",
        );
      }
      if (life.closed) return;
      if (life.status().state !== "failed") life.setState("starting");
      await wait(signal, backoff);
      backoff = Math.min(backoff * 2, 60_000);
    }
  }

  return {
    status: life.status,
    /**
     * Only through the stored session webhook of a chat that already passed access control, and only
     * while DingTalk says it is valid (with a 5 minute margin). A person who has not written
     * lately has no valid address, and the notice is not sent (CHANNEL_DINGTALK_REPLY_FAILED).
     */
    async notify(target, message, notifySignal) {
      const stored = await webhooks.get(target.channelId);
      const split = stored?.indexOf("|") ?? -1;
      if (!stored || split < 0) throw new PlatformFailure(REPLY);
      const expires = Number(stored.slice(0, split));
      if (!(expires > 0) || now() + WEBHOOK_MARGIN_MS >= expires) throw new PlatformFailure(REPLY);
      await reply(stored.slice(split + 1), expires, message, notifySignal);
    },
    async start() {
      if (running || life.closed) return;
      running = true;
      loop = run().catch(() => life.setState("failed", "CHANNEL_DINGTALK_STREAM_FAILED"));
    },
    async stop() {
      await life.close();
      try {
        socket?.close();
      } catch {
        /* already closed */
      }
      await loop;
    },
  };
};
