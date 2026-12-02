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

const POLL_MS = 4_000;
const MAX_ROOMS = 50;
const REQUEST = "CHANNEL_ROCKETCHAT_REQUEST_FAILED";

/**
 * Rocket.Chat over its REST API (ADR-0215). Portions of the structure
 * Copyright (c) 2025 Nous Research (MIT), as in the Mattermost adapter (the
 * sender and room are authorised from message metadata before the text is read, replies go only to
 * the originating room, another bot is never input). The TypeScript is original, written from
 * Rocket.Chat's public REST and realtime (DDP) documentation. Inbound is the realtime socket
 * (ADR-0243): login with the same personal access token, subscribe to `stream-room-messages`, answer
 * pings. Every (re)connect first catches up with `chat.syncMessages` from a per-room marker that is
 * kept across restarts, so messages sent while Amble was off are replayed (the host still drops any
 * older than ten minutes). When the socket cannot be opened or logged in, the 4 second REST poll of
 * ADR-0215 is used instead, with the same marker.
 */
export const createRocketChatTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "rocketchat") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "rocketchat" }> = rawCredentials;
  const base = credentials.serverUrl.replace(/\/+$/u, "");
  const fetchImpl = deps.fetch ?? fetch;
  const wait = deps.sleep ?? defaultDelay;
  const now = deps.now ?? Date.now;
  const life = createLifecycle(options);
  const signal = life.signal;
  let me = { id: credentials.userId, username: "" };
  let loop: Promise<void> | undefined;
  let running = false;
  // Messages created before this are history; each room then advances from its newest message.
  const startedAt = now();
  const cursors = new Map<string, string>();
  /** Per room: messages created before this are history (the persisted marker, else start time). */
  const floors = new Map<string, number>();
  const markers = createAddressBook(options.directory, "rocketchat-markers.json");
  const WebSocketImpl =
    deps.WebSocket ??
    (globalThis as { WebSocket?: new (url: string) => MinimalWebSocket }).WebSocket;
  const roomKinds = new Map<string, "dm" | "group">();
  let realtimeBroken = false;
  const seen = new Set<string>();

  function call(
    method: "GET" | "POST",
    path: string,
    params: Record<string, string> | Record<string, unknown>,
    callSignal: AbortSignal = signal,
  ) {
    const get = method === "GET";
    const query = get ? `?${new URLSearchParams(params as Record<string, string>).toString()}` : "";
    return requestJson(
      fetchImpl,
      `${base}/api/v1${path}${query}`,
      {
        method,
        headers: {
          "x-user-id": credentials.userId,
          "x-auth-token": credentials.authToken,
          "content-type": "application/json",
        },
        ...(get ? {} : { body: JSON.stringify(params) }),
      },
      AbortSignal.any([signal, callSignal]),
      REQUEST,
      20_000,
      1_048_576,
    );
  }
  async function send(
    roomId: string,
    value: string,
    tmid: string | undefined,
    replySignal: AbortSignal,
  ) {
    for (const part of splitPlain(defuseMentions(value), 4_000)) {
      if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      await call(
        "POST",
        "/chat.postMessage",
        { roomId, text: part, ...(tmid ? { tmid } : {}) },
        replySignal,
      );
    }
  }

  const floorOf = (roomId: string) => floors.get(roomId) ?? startedAt;

  /** The message text with the bot's own mention removed; a group message must mention the bot. */
  function inboundBody(raw: Record<string, unknown>, kind: "dm" | "group"): string | undefined {
    const mentioned =
      Array.isArray(raw.mentions) && raw.mentions.some((entry) => record(entry)._id === me.id);
    if (kind === "group" && !mentioned) return undefined;
    let body = text(raw.msg, 10_000) ?? "";
    if (me.username) body = body.replaceAll(`@${me.username}`, "");
    return body.trim() || undefined;
  }

  function handleMessage(roomId: string, kind: "dm" | "group", raw: Record<string, unknown>) {
    const sender = record(raw.u);
    const userId = text(sender._id, 64);
    const id = text(raw._id, 64);
    // A system message (join, topic change) has a type; the bot's own and another bot's are not input.
    if (!id || !userId || raw.t !== undefined || userId === me.id || raw.bot !== undefined) return;
    if (seen.has(id)) return;
    seen.add(id);
    if (seen.size > 1_000) seen.delete(seen.values().next().value!);
    const created = Date.parse(String(raw.ts));
    if (!Number.isFinite(created) || created < floorOf(roomId)) return;
    // Authorise from metadata before the text is read. A direct room is the person.
    const verdict = checkAccess(
      kind === "dm" ? { ...config, allowedChannelIds: [roomId] } : config,
      userId,
      roomId,
      kind,
    );
    const tmid = text(raw.tmid, 64);
    if (verdict === "pair") {
      life.pair({ userId, channelId: roomId }, (reply) => send(roomId, reply, tmid, life.signal));
      return;
    }
    if (verdict !== "admit") {
      life.ignored({ userId, channelId: roomId }, kind);
      return;
    }
    const body = inboundBody(raw, kind);
    if (!body) return;
    life.setState("online");
    life.deliver({
      message: {
        eventId: id,
        platform: "rocketchat",
        workspaceId: new URL(base).host,
        channelId: roomId,
        threadId: `rocketchat:${roomId}:${tmid ?? (kind === "group" ? id : "dm")}`,
        userId,
        text: body,
        occurredAt: new Date(created).toISOString(),
        chatKind: kind,
      },
      reply: (reply, replySignal) => send(roomId, reply, tmid, replySignal),
    });
  }

  /** The rooms this connection listens in: every direct room and each approved room. */
  async function rooms(): Promise<{ roomId: string; kind: "dm" | "group" }[]> {
    const subscriptions = await call("GET", "/subscriptions.get", {});
    const found = (Array.isArray(subscriptions.update) ? subscriptions.update : [])
      .map((entry) => record(entry))
      .filter(
        (room) =>
          typeof room.rid === "string" &&
          (room.t === "d" || config.allowedChannelIds.includes(room.rid as string)),
      )
      .slice(0, MAX_ROOMS)
      .map((room) => ({
        roomId: room.rid as string,
        kind: room.t === "d" ? ("dm" as const) : ("group" as const),
      }));
    for (const room of found) roomKinds.set(room.roomId, room.kind);
    return found;
  }

  /** Where this room's catch-up starts: the marker kept across restarts, else this start. */
  async function since(roomId: string): Promise<string> {
    const known = cursors.get(roomId);
    if (known) return known;
    const kept = await markers.get(roomId);
    const iso =
      kept && Number.isFinite(Date.parse(kept)) ? kept : new Date(startedAt).toISOString();
    floors.set(roomId, Date.parse(iso));
    cursors.set(roomId, iso);
    return iso;
  }
  function advance(roomId: string, changed: string) {
    if (!changed || changed <= (cursors.get(roomId) ?? "")) return;
    cursors.set(roomId, changed);
    void markers
      .set(roomId, changed)
      .catch(() => options.onDiagnostic?.("CHANNEL_ROCKETCHAT_MARKER_NOT_SAVED"));
  }

  /** Catch-up and the REST fallback: everything changed in each room since its marker. */
  async function poll() {
    for (const { roomId, kind } of await rooms()) {
      const from = await since(roomId);
      const synced = record(
        record(await call("GET", "/chat.syncMessages", { roomId, lastUpdate: from })).result,
      );
      const updated = (Array.isArray(synced.updated) ? synced.updated : []).slice(0, 100);
      for (const raw of updated) {
        const message = record(raw);
        handleMessage(roomId, kind, message);
        advance(roomId, String(message._updatedAt ?? ""));
      }
    }
  }

  /** One realtime session: DDP connect, resume-token login, subscribe, then frames until it ends. */
  async function realtime(): Promise<void> {
    if (!WebSocketImpl) throw new PlatformFailure("CHANNEL_ROCKETCHAT_REALTIME_FAILED");
    const url = new URL(base);
    url.protocol = "wss:";
    url.pathname = `${url.pathname.replace(/\/+$/u, "")}/websocket`;
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocketImpl(url.toString());
      let ready = false;
      let done = false;
      const finish = (failure?: PlatformFailure) => {
        if (done) return;
        done = true;
        signal.removeEventListener("abort", onAbort);
        try {
          ws.close();
        } catch {
          /* already closed */
        }
        if (failure) reject(failure);
        else resolve();
      };
      const onAbort = () => finish();
      signal.addEventListener("abort", onAbort, { once: true });
      const sendFrame = (value: unknown) => {
        if (!done) ws.send(JSON.stringify(value));
      };
      ws.addEventListener("open", () =>
        sendFrame({ msg: "connect", version: "1", support: ["1"] }),
      );
      ws.addEventListener("message", (event) => {
        if (typeof event.data !== "string" || event.data.length > 1_048_576) return;
        let frame: Record<string, unknown>;
        try {
          frame = record(JSON.parse(event.data));
        } catch {
          return;
        }
        switch (frame.msg) {
          case "ping":
            sendFrame({ msg: "pong" });
            break;
          case "connected":
            sendFrame({
              msg: "method",
              method: "login",
              id: "login",
              params: [{ resume: credentials.authToken }],
            });
            break;
          case "failed":
            finish(new PlatformFailure("CHANNEL_ROCKETCHAT_REALTIME_FAILED"));
            break;
          case "result":
            if (frame.id !== "login") break;
            if (frame.error !== undefined || record(frame.result).id !== credentials.userId)
              return finish(new PlatformFailure("CHANNEL_ROCKETCHAT_REALTIME_FAILED"));
            sendFrame({
              msg: "sub",
              id: "messages",
              name: "stream-room-messages",
              params: ["__my_messages__", false],
            });
            break;
          case "ready":
            if (!ready) {
              ready = true;
              life.setState("online");
              // Whatever arrived between the last marker and now is replayed before live frames matter.
              void poll().catch(() => options.onDiagnostic?.(REQUEST));
            }
            break;
          case "nosub":
            finish(new PlatformFailure("CHANNEL_ROCKETCHAT_REALTIME_FAILED"));
            break;
          case "changed":
            if (frame.collection === "stream-room-messages") void live(record(frame.fields));
            break;
          default:
        }
      });
      ws.addEventListener("error", () =>
        finish(new PlatformFailure("CHANNEL_ROCKETCHAT_REALTIME_FAILED")),
      );
      ws.addEventListener("close", () =>
        finish(ready ? undefined : new PlatformFailure("CHANNEL_ROCKETCHAT_REALTIME_FAILED")),
      );
    });
  }

  /** A live message: the room kind comes from the subscription list, refreshed once if unknown. */
  async function live(fields: Record<string, unknown>) {
    const args = Array.isArray(fields.args) ? fields.args : [];
    const raw = record(args[0]);
    const roomId = text(raw.rid, 64);
    if (!roomId) return;
    try {
      if (!roomKinds.has(roomId)) await rooms();
      const kind = roomKinds.get(roomId);
      // A room that is neither direct nor approved never reaches the access check.
      if (!kind) return;
      await since(roomId);
      handleMessage(roomId, kind, raw);
      advance(roomId, String(raw._updatedAt ?? raw.ts ?? ""));
    } catch {
      options.onDiagnostic?.(REQUEST);
    }
  }

  /**
   * One realtime session. True: it was up and ended, so reconnect (catching up first) after a short
   * pause. False: it never opened or never logged in, so the REST poll serves the rest of this run.
   */
  async function listen(): Promise<boolean> {
    try {
      await realtime();
    } catch {
      if (life.closed) return false;
      realtimeBroken = true;
      options.onDiagnostic?.("CHANNEL_ROCKETCHAT_REALTIME_FAILED");
      return false;
    }
    if (life.closed) return false;
    life.setState("starting");
    await wait(signal, 2_000);
    return true;
  }

  async function run() {
    let backoff = 2_000;
    while (!life.closed) {
      try {
        const who = await call("GET", "/me", {});
        if (who._id !== credentials.userId) throw new PlatformFailure(REQUEST, 401);
        me = { id: credentials.userId, username: text(who.username, 128) ?? "" };
        backoff = 2_000;
        if (!realtimeBroken && (await listen())) continue;
        if (life.closed) return;
        life.setState("online");
        while (!life.closed) {
          await poll();
          await wait(signal, POLL_MS);
        }
      } catch (error) {
        if (life.closed) return;
        if (error instanceof PlatformFailure && (error.status === 401 || error.status === 403)) {
          life.setState("failed", "CHANNEL_ROCKETCHAT_AUTH_FAILED");
          return;
        }
        life.setState("failed", REQUEST);
      }
      if (life.closed) return;
      await wait(signal, backoff);
      backoff = Math.min(backoff * 2, 60_000);
    }
  }

  return {
    status: life.status,
    async notify(target, message, notifySignal) {
      await send(target.channelId, message, undefined, notifySignal);
    },
    async start() {
      if (running || life.closed) return;
      running = true;
      loop = run().catch(() => life.setState("failed", "CHANNEL_ROCKETCHAT_REQUEST_FAILED"));
    },
    async stop() {
      await life.close();
      await loop;
    },
  };
};
