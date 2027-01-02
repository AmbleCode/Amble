import {
  PlatformFailure,
  checkAccess,
  createLifecycle,
  defaultDelay,
  defuseMentions,
  record,
  splitPlain,
  text,
  type ExtraPlatformFactory,
  type MinimalWebSocket,
} from "./extra-common.js";

const ENDPOINT = "wss://openws.work.weixin.qq.com";
const REPLY = "CHANNEL_WECOM_REPLY_FAILED";
const STREAM = "CHANNEL_WECOM_STREAM_FAILED";
const PING_MS = 30_000;
const ACK_MS = 10_000;
/** A markdown message holds 20480 UTF-8 bytes; 6000 characters can never exceed that. */
const CHUNK_CHARS = 6_000;

/**
 * WeCom (企业微信) smart bot over its official long connection: the computer connects out with the
 * bot id and secret, so no public callback is needed. Frame shapes and group mention handling are
 * adapted from paseo-im (MIT, see legal/licenses/paseo-im-10c05df-MIT.txt), checked against
 * Tencent's @wecom/aibot-node-sdk 1.0.7; the SDK itself is not used.
 */
export const createWeComTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "wecom") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "wecom" }> = rawCredentials;
  const wait = deps.sleep ?? defaultDelay;
  const now = deps.now ?? Date.now;
  const newId = deps.randomId ?? (() => crypto.randomUUID());
  const WebSocketImpl =
    deps.WebSocket ??
    (globalThis as { WebSocket?: new (url: string) => MinimalWebSocket }).WebSocket;
  const life = createLifecycle(options);
  const signal = life.signal;
  const acks = new Map<string, (ok: boolean) => void>();
  let loop: Promise<void> | undefined;
  let running = false;
  /** Set only once WeCom accepted the subscription. */
  let live: MinimalWebSocket | undefined;
  /** WeCom refused the credentials, or another connection took this bot over: stop retrying. */
  let fatal = false;

  /** Sends one frame and resolves with whether WeCom accepted it. */
  function request(ws: MinimalWebSocket, cmd: string, body?: unknown): Promise<boolean> {
    const reqId = `${cmd}_${newId()}`;
    let resolve!: (value: boolean) => void;
    const promise = new Promise<boolean>((done) => {
      resolve = done;
    });
    const settle = (ok: boolean) => {
      clearTimeout(timer);
      acks.delete(reqId);
      resolve(ok);
    };
    const timer = setTimeout(settle, ACK_MS, false);
    acks.set(reqId, settle);
    try {
      ws.send(JSON.stringify({ cmd, headers: { req_id: reqId }, ...(body ? { body } : {}) }));
    } catch {
      settle(false);
    }
    return promise;
  }

  /** WeCom accepts a pushed message only for a chat that has already written to the bot. */
  async function send(chatId: string, value: string, sendSignal: AbortSignal): Promise<void> {
    for (const part of splitPlain(defuseMentions(value), CHUNK_CHARS)) {
      if (life.closed || sendSignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      const accepted =
        live &&
        (await request(live, "aibot_send_msg", {
          chatid: chatId,
          msgtype: "markdown",
          markdown: { content: part },
        }));
      if (!accepted) throw new PlatformFailure(REPLY);
    }
  }

  function handleMessage(body: Record<string, unknown>) {
    if (body.aibotid !== undefined && body.aibotid !== credentials.botId) return;
    const userId = text(record(body.from).userid, 256);
    const kind = ({ single: "dm", group: "group" } as Record<string, "dm" | "group">)[
      String(body.chattype)
    ];
    const chatId = kind === "dm" ? userId : text(body.chatid, 256);
    if (!userId || !kind || !chatId) return;
    const respond = (value: string, replySignal: AbortSignal) => send(chatId, value, replySignal);
    // Authorise from metadata before the content is read. A direct chat is the person.
    const verdict = checkAccess(
      kind === "dm" ? { ...config, allowedChannelIds: [chatId] } : config,
      userId,
      chatId,
      kind,
    );
    if (verdict === "pair") {
      life.pair({ userId, channelId: chatId }, (message) => respond(message, life.signal));
      return;
    }
    if (verdict !== "admit") {
      life.ignored({ userId, channelId: chatId }, kind);
      return;
    }
    let content: unknown;
    if (body.msgtype === "text") content = record(body.text).content;
    else if (body.msgtype === "mixed") {
      const items = record(body.mixed).msg_item;
      content = (Array.isArray(items) ? items : [])
        .map((item) => (record(item).msgtype === "text" ? record(record(item).text).content : ""))
        .filter(Boolean)
        .join("\n");
    }
    let value = text(content, 20_000)?.trim();
    // WeCom delivers a group message only when the bot is mentioned, and keeps the mention in it.
    if (kind === "group") value = value?.replace(/^@\S+(?:\s+|$)/u, "");
    const id = text(body.msgid, 256);
    if (!value || !id) return;
    const created = Number(body.create_time) * 1_000;
    life.deliver({
      message: {
        eventId: id,
        platform: "wecom",
        workspaceId: credentials.botId,
        channelId: chatId,
        threadId: `wecom:${chatId}`,
        userId,
        text: value,
        occurredAt: new Date(created > 0 ? created : now()).toISOString(),
        chatKind: kind,
      },
      reply: respond,
    });
  }

  /** One long connection: subscribe, then frames and pings until it closes. */
  async function session(): Promise<void> {
    if (!WebSocketImpl) throw new PlatformFailure(STREAM);
    let resolve!: (value: void) => void;
    const promise = new Promise<void>((done) => {
      resolve = done;
    });
    const ws = new WebSocketImpl(ENDPOINT);
    let done = false;
    let ping: ReturnType<typeof setInterval> | undefined;
    let unanswered = 0;
    const finish = () => {
      if (done) return;
      done = true;
      clearInterval(ping);
      live = undefined;
      for (const settle of acks.values()) settle(false);
      signal.removeEventListener("abort", finish);
      try {
        ws.close();
      } catch {
        /* already closed */
      }
      resolve();
    };
    signal.addEventListener("abort", finish, { once: true });
    const subscribe = async () => {
      const accepted = await request(ws, "aibot_subscribe", {
        bot_id: credentials.botId,
        secret: credentials.secret,
      });
      if (done) return;
      if (!accepted) {
        life.setState("failed", "CHANNEL_WECOM_AUTH_FAILED");
        finish();
        return;
      }
      live = ws;
      life.setState("online");
      ping = setInterval(() => {
        if (++unanswered > 2) return finish();
        void request(ws, "ping").then((ok) => {
          if (ok) unanswered = 0;
          return ok;
        });
      }, PING_MS);
      ping.unref?.();
    };
    ws.addEventListener("open", () => void subscribe());
    ws.addEventListener("message", (event) => {
      if (typeof event.data !== "string" || event.data.length > 262_144) return;
      let frame: Record<string, unknown>;
      try {
        frame = record(JSON.parse(event.data));
      } catch {
        return;
      }
      const body = record(frame.body);
      if (frame.cmd === "aibot_msg_callback") {
        if (!live) return;
        try {
          handleMessage(body);
        } catch {
          options.onDiagnostic?.("CHANNEL_WECOM_MESSAGE_FAILED");
        }
        return;
      }
      if (frame.cmd === "aibot_event_callback") {
        if (record(body.event).eventtype !== "disconnected_event") return;
        // Reconnecting would take the bot back and the two would swap for ever.
        fatal = true;
        life.setState("failed", "CHANNEL_WECOM_REPLACED");
        finish();
        return;
      }
      acks.get(String(record(frame.headers).req_id))?.(frame.errcode === 0);
    });
    ws.addEventListener("error", () => life.setState("failed", STREAM));
    ws.addEventListener("close", finish);
    await promise;
  }

  async function run() {
    let backoff = 2_000;
    let refused = 0;
    while (!life.closed) {
      const started = now();
      try {
        await session();
      } catch {
        life.setState("failed", STREAM);
      }
      if (life.closed || fatal) return;
      // A single missed acknowledgement is not proof of a bad secret; three in a row is enough.
      refused = life.status().diagnosticCode === "CHANNEL_WECOM_AUTH_FAILED" ? refused + 1 : 0;
      if (refused >= 3) return;
      if (now() - started > PING_MS) backoff = 2_000;
      if (life.status().state !== "failed") life.setState("starting");
      await wait(signal, backoff);
      backoff = Math.min(backoff * 2, 60_000);
    }
  }

  return {
    status: life.status,
    async notify(target, message, notifySignal) {
      await send(target.channelId, message, notifySignal);
    },
    async start() {
      if (running || life.closed) return;
      running = true;
      loop = run().catch(() => life.setState("failed", STREAM));
    },
    async stop() {
      await life.close();
      await loop;
    },
  };
};
