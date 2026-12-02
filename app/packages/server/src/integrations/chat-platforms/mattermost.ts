import type { ChatKind } from "../../features/chat-agents/channel-agent/index.js";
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

/** The `posted` websocket frame's data and post, or undefined for any other or oversize frame. */
function parsePostedEvent(
  raw: unknown,
): { data: Record<string, unknown>; post: Record<string, unknown> } | undefined {
  if (typeof raw !== "string" || raw.length > 262_144) return undefined;
  try {
    const frame = record(JSON.parse(raw));
    if (frame.event !== "posted") return undefined;
    const data = record(frame.data);
    if (typeof data.post !== "string" || data.post.length > 131_072) return undefined;
    return { data, post: record(JSON.parse(data.post)) };
  } catch {
    return undefined;
  }
}
/** Authorise before the message body is read. "D" is a direct message; "G", "O" and "P" are not. */
function mattermostChatKind(channelType: unknown): ChatKind {
  if (channelType === "D") return "dm";
  return channelType ? "group" : "unknown";
}

/**
 * Mattermost v4 REST plus the websocket event stream. The poster and channel are
 * authorised from post metadata before the message body is read.
 */
export const createMattermostTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "mattermost") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "mattermost" }> = rawCredentials;
  const base = credentials.serverUrl.replace(/\/+$/u, "");
  const fetchImpl = deps.fetch ?? fetch;
  const wait = deps.sleep ?? defaultDelay;
  const WebSocketImpl =
    deps.WebSocket ??
    (globalThis as { WebSocket?: new (url: string) => MinimalWebSocket }).WebSocket;
  const life = createLifecycle(options);
  const signal = life.signal;
  let botUserId = "";
  let loop: Promise<void> | undefined;
  let running = false;
  let socket: MinimalWebSocket | undefined;
  const call = (path: string, init: RequestInit = {}) =>
    requestJson(
      fetchImpl,
      `${base}/api/v4${path}`,
      {
        ...init,
        headers: {
          authorization: `Bearer ${credentials.botToken}`,
          "content-type": "application/json",
        },
      },
      init.signal ? AbortSignal.any([signal, init.signal]) : signal,
      "CHANNEL_MATTERMOST_REQUEST_FAILED",
    ).catch((error) => {
      throw error instanceof PlatformFailure
        ? new PlatformFailure("CHANNEL_MATTERMOST_REQUEST_FAILED", error.status)
        : error;
    });

  function handleEvent(raw: unknown) {
    const parsed = parsePostedEvent(raw);
    if (!parsed) return;
    const { data, post } = parsed;
    const chatKind = mattermostChatKind(data.channel_type);
    if (post.user_id === botUserId) return;
    const verdict = checkAccess(config, post.user_id, post.channel_id, chatKind);
    if (verdict === "pair") {
      const target = post.channel_id as string;
      life.pair({ userId: post.user_id as string, channelId: target }, (reply) =>
        call("/posts", {
          method: "POST",
          body: JSON.stringify({ channel_id: target, message: reply }),
          signal: life.signal,
        }),
      );
      return;
    }
    // Another bot (even an allow-listed one) is never agent input, so two bots cannot loop.
    const fromBot = record(post.props).from_bot;
    if (fromBot === "true" || fromBot === true) return;
    if (verdict !== "admit") {
      life.ignored({ userId: post.user_id, channelId: post.channel_id }, chatKind);
      return;
    }
    const id = text(post.id, 64);
    const channelId = post.channel_id as string;
    const body = text(post.message, 40_000);
    const created = post.create_at;
    if (
      !id ||
      !body?.trim() ||
      post.type !== "" ||
      typeof created !== "number" ||
      !Number.isFinite(created)
    )
      return;
    const root = text(post.root_id, 64) ?? "";
    life.setState("online");
    life.deliver({
      message: {
        eventId: id,
        platform: "mattermost",
        workspaceId: new URL(base).host,
        channelId,
        threadId: `mattermost:${channelId}:${root || id}`,
        userId: post.user_id as string,
        text: body,
        occurredAt: new Date(created).toISOString(),
        chatKind,
      },
      reply: async (reply, replySignal) => {
        for (const part of splitPlain(defuseMentions(reply), 15_000)) {
          if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
          await call("/posts", {
            method: "POST",
            body: JSON.stringify({
              channel_id: channelId,
              message: part,
              ...(root ? { root_id: root } : {}),
            }),
            signal: replySignal,
          });
        }
      },
    });
  }

  function connect(): Promise<void> {
    return new Promise((resolve) => {
      if (!WebSocketImpl) {
        life.setState("failed", "CHANNEL_MATTERMOST_STREAM_FAILED");
        resolve();
        return;
      }
      const url = `${base.replace(/^https:/u, "wss:")}/api/v4/websocket`;
      const ws = new WebSocketImpl(url);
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
      ws.addEventListener("open", () =>
        ws.send(
          JSON.stringify({
            seq: 1,
            action: "authentication_challenge",
            data: { token: credentials.botToken },
          }),
        ),
      );
      ws.addEventListener("message", (event) => {
        if (typeof event.data === "string" && event.data.includes('"event":"hello"'))
          life.setState("online");
        handleEvent(event.data);
      });
      ws.addEventListener("error", () =>
        life.setState("failed", "CHANNEL_MATTERMOST_STREAM_FAILED"),
      );
      ws.addEventListener("close", finish);
    });
  }

  async function run() {
    let backoff = 2_000;
    while (!life.closed) {
      try {
        const me = await call("/users/me");
        const id = text(me.id, 64);
        if (!id) throw new PlatformFailure("CHANNEL_MATTERMOST_REQUEST_FAILED");
        botUserId = id;
        const started = Date.now();
        await connect();
        // A stream that stayed up resets the backoff; a flapping one does not.
        if (Date.now() - started > 30_000) backoff = 2_000;
      } catch (error) {
        if (life.closed) return;
        if (error instanceof PlatformFailure && (error.status === 401 || error.status === 403)) {
          life.setState("failed", "CHANNEL_MATTERMOST_AUTH_FAILED");
          return;
        }
        life.setState("failed", "CHANNEL_MATTERMOST_REQUEST_FAILED");
      }
      if (life.closed) return;
      if (life.status().state !== "failed") life.setState("starting");
      await wait(signal, backoff);
      backoff = Math.min(backoff * 2, 60_000);
    }
  }
  return {
    status: life.status,
    async notify(target, message, notifySignal) {
      const prefix = `mattermost:${target.channelId}:`;
      const root = target.threadId?.startsWith(prefix) ? target.threadId.slice(prefix.length) : "";
      for (const part of splitPlain(defuseMentions(message), 15_000)) {
        if (life.closed || notifySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
        await call("/posts", {
          method: "POST",
          body: JSON.stringify({
            channel_id: target.channelId,
            message: part,
            ...(root ? { root_id: root } : {}),
          }),
          signal: notifySignal,
        });
      }
    },
    async start() {
      if (running || life.closed) return;
      running = true;
      loop = run().catch(() => life.setState("failed", "CHANNEL_MATTERMOST_STREAM_FAILED"));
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
