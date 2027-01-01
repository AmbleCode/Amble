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

const TOKEN_URL = "https://bots.qq.com/app/getAppAccessToken";
const API = "https://api.sgroup.qq.com";
const REPLY = "CHANNEL_QQ_REPLY_FAILED";
const STREAM = "CHANNEL_QQ_STREAM_FAILED";
const REQUEST = "CHANNEL_QQ_REQUEST_FAILED";
/** Direct messages and group mentions. */
const INTENTS = 1 << 25;
const CHUNK_CHARS = 3_800;
/** How long, and how often, QQ lets a bot answer one received message. */
const WINDOW = {
  dm: { ms: 60 * 60_000, replies: 4 },
  group: { ms: 5 * 60_000, replies: 5 },
} as const;
const CUT_NOTICE = "The rest of this answer is in Amble.";

interface Inbound {
  id: string;
  chatId: string;
  kind: "dm" | "group";
  at: number;
  used: number;
}

/**
 * QQ official bot (QQ Open Platform): one outbound gateway websocket for direct messages and group
 * mentions, REST v2 replies, no public callback. Gateway opcodes and reply limits are adapted from
 * paseo-im (MIT, see legal/licenses/paseo-im-10c05df-MIT.txt), checked against Tencent's
 * @tencent-connect/qqbot-nodejs 1.0.4; the SDK itself is not used. Replies are plain text.
 */
export const createQqTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "qq") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "qq" }> = rawCredentials;
  const fetchImpl = deps.fetch ?? fetch;
  const wait = deps.sleep ?? defaultDelay;
  const now = deps.now ?? Date.now;
  const WebSocketImpl =
    deps.WebSocket ??
    (globalThis as { WebSocket?: new (url: string) => MinimalWebSocket }).WebSocket;
  const life = createLifecycle(options);
  const signal = life.signal;
  const received: Inbound[] = [];
  let token: { value: string; until: number } | undefined;
  let resume: { sessionId: string; seq: number } | undefined;
  let loop: Promise<void> | undefined;
  let running = false;
  let fatal = false;
  let authRefusals = 0;
  let sequence = 0;

  async function accessToken(requestSignal: AbortSignal): Promise<string> {
    if (token && now() < token.until) return token.value;
    const response = await requestJson(
      fetchImpl,
      TOKEN_URL,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ appId: credentials.appId, clientSecret: credentials.appSecret }),
      },
      requestSignal,
      REQUEST,
    );
    const value = text(response.access_token, 2_048);
    // QQ reports bad credentials as a 200 without a token.
    if (!value) throw new PlatformFailure("CHANNEL_QQ_AUTH_FAILED", 401);
    const seconds = Number(response.expires_in) || 7_200;
    token = { value, until: now() + Math.max(30, seconds - 60) * 1_000 };
    return value;
  }

  async function api(path: string, requestSignal: AbortSignal, body?: unknown, code = REQUEST) {
    const value = await accessToken(requestSignal);
    try {
      return await requestJson(
        fetchImpl,
        `${API}${path}`,
        {
          method: body === undefined ? "GET" : "POST",
          headers: { "content-type": "application/json", authorization: `QQBot ${value}` },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        },
        requestSignal,
        code,
      );
    } catch (error) {
      if (error instanceof PlatformFailure && error.status === 401) token = undefined;
      throw error;
    }
  }

  const usable = (entry: Inbound) =>
    entry.used < WINDOW[entry.kind].replies && now() - entry.at < WINDOW[entry.kind].ms;

  /**
   * Answers the message that asked while QQ still allows it, else the newest one in the same chat.
   * With neither, the send carries no message id, which QQ refuses for most bots.
   */
  async function reply(origin: Inbound, value: string, replySignal: AbortSignal): Promise<void> {
    const path = `/v2/${origin.kind === "dm" ? "users" : "groups"}/${encodeURIComponent(origin.chatId)}/messages`;
    const target = usable(origin)
      ? origin
      : received.findLast(
          (entry) => entry.chatId === origin.chatId && entry.kind === origin.kind && usable(entry),
        );
    let parts = splitPlain(defuseMentions(value), CHUNK_CHARS);
    const left = target ? WINDOW[target.kind].replies - target.used : 1;
    if (parts.length > left) parts = [...parts.slice(0, left - 1), CUT_NOTICE];
    for (const part of parts) {
      if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      if (target) target.used += 1;
      sequence = (sequence % 65_535) + 1;
      await api(
        path,
        AbortSignal.any([signal, replySignal]),
        {
          content: part,
          msg_type: 0,
          msg_seq: sequence,
          ...(target ? { msg_id: target.id } : {}),
        },
        REPLY,
      );
    }
  }

  function handleMessage(kind: "dm" | "group", data: Record<string, unknown>) {
    const author = record(data.author);
    if (author.bot === true) return;
    const userId = text(kind === "dm" ? author.user_openid : author.member_openid, 256);
    const chatId = kind === "dm" ? userId : text(data.group_openid, 256);
    const id = text(data.id, 512);
    if (!userId || !chatId || !id) return;
    const inbound: Inbound = { id, chatId, kind, at: now(), used: 0 };
    const respond = (value: string, replySignal: AbortSignal) => reply(inbound, value, replySignal);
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
    received.push(inbound);
    if (received.length > 200) received.shift();
    const value = text(data.content, 20_000)
      ?.replace(/^\s*<@!?[^>\s]+>/u, "")
      .trim();
    if (!value) return;
    const created = Date.parse(String(data.timestamp));
    life.deliver({
      message: {
        eventId: id,
        platform: "qq",
        workspaceId: credentials.appId,
        channelId: chatId,
        threadId: `qq:${chatId}`,
        userId,
        text: value,
        occurredAt: new Date(Number.isFinite(created) ? created : now()).toISOString(),
        chatKind: kind,
      },
      reply: respond,
    });
  }

  function dispatch(event: string, data: Record<string, unknown>) {
    const kinds: Record<string, "dm" | "group"> = {
      C2C_MESSAGE_CREATE: "dm",
      GROUP_AT_MESSAGE_CREATE: "group",
    };
    const kind = kinds[event];
    if (!kind) return;
    try {
      handleMessage(kind, data);
    } catch {
      options.onDiagnostic?.("CHANNEL_QQ_MESSAGE_FAILED");
    }
  }

  /** One gateway connection: identify or resume, then events and heartbeats until it closes. */
  async function session(): Promise<void> {
    const address = text((await api("/gateway", signal)).url, 512);
    const url = address ? new URL(address) : undefined;
    if (!WebSocketImpl || url?.protocol !== "wss:" || !url.hostname.endsWith(".qq.com"))
      throw new PlatformFailure(STREAM);
    const auth = `QQBot ${await accessToken(signal)}`;
    let resolve!: (value: void) => void;
    const promise = new Promise<void>((done) => {
      resolve = done;
    });
    const ws = new WebSocketImpl(url.toString());
    let done = false;
    let beat: ReturnType<typeof setInterval> | undefined;
    let unanswered = 0;
    let seq = resume?.seq ?? 0;
    let sessionId = resume?.sessionId;
    const finish = () => {
      if (done) return;
      done = true;
      clearInterval(beat);
      resume = sessionId ? { sessionId, seq } : undefined;
      signal.removeEventListener("abort", finish);
      try {
        ws.close();
      } catch {
        /* already closed */
      }
      resolve();
    };
    signal.addEventListener("abort", finish, { once: true });
    const send = (op: number, d: unknown) => ws.send(JSON.stringify({ op, d }));
    const forget = () => {
      sessionId = undefined;
      seq = 0;
    };
    ws.addEventListener("message", (event) => {
      if (done || typeof event.data !== "string" || event.data.length > 262_144) return;
      let frame: Record<string, unknown>;
      try {
        frame = record(JSON.parse(event.data));
      } catch {
        return;
      }
      if (typeof frame.s === "number") seq = frame.s;
      const data = record(frame.d);
      if (frame.op === 10) {
        if (sessionId) send(6, { token: auth, session_id: sessionId, seq });
        else send(2, { token: auth, intents: INTENTS, shard: [0, 1] });
        const interval = Number(data.heartbeat_interval);
        clearInterval(beat);
        beat = setInterval(
          () => {
            if (++unanswered > 2) return finish();
            send(1, seq || null);
          },
          interval >= 1_000 ? interval : 30_000,
        );
        beat.unref?.();
      } else if (frame.op === 11) unanswered = 0;
      else if (frame.op === 7) finish();
      else if (frame.op === 9) {
        if (frame.d !== true) forget();
        finish();
      } else if (frame.op === 0) {
        if (frame.t === "READY" || frame.t === "RESUMED") {
          sessionId = text(data.session_id, 256) ?? sessionId;
          authRefusals = 0;
          life.setState("online");
          return;
        }
        dispatch(String(frame.t), data);
      }
    });
    ws.addEventListener("error", () => life.setState("failed", STREAM));
    ws.addEventListener("close", (event) => {
      const code = Number(record(event).code);
      if (code === 4004) {
        token = undefined;
        life.setState("failed", "CHANNEL_QQ_AUTH_FAILED");
        fatal = ++authRefusals >= 2;
      } else if (code === 4914 || code === 4915) {
        life.setState("failed", "CHANNEL_QQ_INTENTS_DENIED");
        fatal = true;
      } else if (code === 4006 || code === 4007) forget();
      finish();
    });
    await promise;
  }

  async function run() {
    let backoff = 2_000;
    while (!life.closed) {
      const started = now();
      try {
        await session();
      } catch (error) {
        if (life.closed) return;
        if (
          error instanceof PlatformFailure &&
          (error.status === 400 || error.status === 401 || error.status === 403)
        ) {
          life.setState("failed", "CHANNEL_QQ_AUTH_FAILED");
          return;
        }
        life.setState("failed", error instanceof PlatformFailure ? error.code : STREAM);
      }
      if (life.closed || fatal) return;
      if (now() - started > 30_000) backoff = 2_000;
      if (life.status().state !== "failed") life.setState("starting");
      await wait(signal, backoff);
      backoff = Math.min(backoff * 2, 60_000);
    }
  }

  // No `notify`: QQ does not let a bot start a conversation, so there is no restart notice.
  return {
    status: life.status,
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
