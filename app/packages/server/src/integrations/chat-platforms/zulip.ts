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
} from "./extra-common.js";

/**
 * Zulip bot over the event queue (ADR-0214). Portions of the structure
 * Copyright (c) 2025 Nous Research (MIT), as in the Mattermost adapter
 * (outbound stream, sender and chat authorised from message metadata before the text is read,
 * replies only to the originating conversation). The TypeScript is original, written from Zulip's
 * public REST documentation.
 */
export const createZulipTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "zulip") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "zulip" }> = rawCredentials;
  const base = credentials.serverUrl.replace(/\/+$/u, "");
  const fetchImpl = deps.fetch ?? fetch;
  const wait = deps.sleep ?? defaultDelay;
  const life = createLifecycle(options);
  const signal = life.signal;
  const authorization = `Basic ${Buffer.from(`${credentials.email}:${credentials.apiKey}`).toString("base64")}`;
  let me = { id: 0, name: "" };
  let loop: Promise<void> | undefined;
  let running = false;

  function call(
    method: "GET" | "POST",
    path: string,
    params: Record<string, string>,
    failure: string,
    callSignal: AbortSignal = signal,
    timeoutMs = 20_000,
  ) {
    const query = new URLSearchParams(params).toString();
    const get = method === "GET";
    return requestJson(
      fetchImpl,
      `${base}/api/v1${path}${get && query ? `?${query}` : ""}`,
      {
        method,
        headers: {
          authorization,
          ...(get ? {} : { "content-type": "application/x-www-form-urlencoded" }),
        },
        ...(get ? {} : { body: query }),
      },
      AbortSignal.any([signal, callSignal]),
      failure,
      timeoutMs,
      1_048_576,
    );
  }
  const REQUEST = "CHANNEL_ZULIP_REQUEST_FAILED";
  async function send(
    to: { kind: "private"; userId: number } | { kind: "stream"; streamId: number; topic: string },
    value: string,
    replySignal: AbortSignal,
  ) {
    for (const part of splitPlain(defuseMentions(value), 9_000)) {
      if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      await call(
        "POST",
        "/messages",
        to.kind === "private"
          ? { type: "private", to: JSON.stringify([to.userId]), content: part }
          : { type: "stream", to: String(to.streamId), topic: to.topic, content: part },
        REQUEST,
        replySignal,
      );
    }
  }

  /** Where a message was said and how to answer it, or undefined for one the bot does not take. */
  function conversationOf(message: Record<string, unknown>, senderId: number) {
    const userId = String(senderId);
    if (message.type === "private") {
      // Only one-to-one conversations; a group direct message has no single person to answer.
      const recipients = Array.isArray(message.display_recipient)
        ? message.display_recipient.length
        : 0;
      if (recipients > 2) return undefined;
      return {
        kind: "dm" as const,
        channelId: userId,
        to: { kind: "private", userId: senderId } as Parameters<typeof send>[0],
        thread: `zulip:dm:${userId}`,
      };
    }
    if (message.type !== "stream") return undefined;
    const streamId = message.stream_id;
    const topic = text(message.subject, 200);
    if (typeof streamId !== "number" || !Number.isSafeInteger(streamId) || !topic) return undefined;
    return {
      kind: "group" as const,
      channelId: String(streamId),
      to: { kind: "stream", streamId, topic } as Parameters<typeof send>[0],
      thread: `zulip:${streamId}:${topic}`,
    };
  }

  function handleMessage(message: Record<string, unknown>, flags: unknown) {
    const senderId = message.sender_id;
    if (typeof senderId !== "number" || !Number.isSafeInteger(senderId) || senderId === me.id)
      return;
    const userId = String(senderId);
    const conversation = conversationOf(message, senderId);
    if (!conversation) return;
    const { channelId, kind, to, thread } = conversation;
    // Authorise from metadata before the text is read. A direct message's chat is the person.
    const verdict = checkAccess(
      kind === "dm" ? { ...config, allowedChannelIds: [channelId] } : config,
      userId,
      channelId,
      kind,
    );
    if (verdict === "pair") {
      life.pair({ userId, channelId }, (reply) => send(to, reply, life.signal));
      return;
    }
    if (verdict !== "admit") {
      life.ignored({ userId, channelId }, kind);
      return;
    }
    // In a stream the bot answers only when it is mentioned by name.
    if (kind === "group" && !(Array.isArray(flags) && flags.includes("mentioned"))) return;
    const id = message.id;
    let body = text(message.content, 10_000) ?? "";
    if (me.name) body = body.replaceAll(`@**${me.name}**`, "");
    body = body.trim();
    const sent = Number(message.timestamp);
    if (typeof id !== "number" || !body || !Number.isFinite(sent)) return;
    life.setState("online");
    life.deliver({
      message: {
        eventId: String(id),
        platform: "zulip",
        workspaceId: new URL(base).host,
        channelId,
        threadId: thread,
        userId,
        text: body,
        occurredAt: new Date(sent * 1000).toISOString(),
        chatKind: kind,
      },
      reply: (reply, replySignal) => send(to, reply, replySignal),
    });
  }

  async function register() {
    const who = await call("GET", "/users/me", {}, REQUEST);
    const id = who.user_id;
    if (typeof id !== "number") throw new PlatformFailure(REQUEST);
    me = { id, name: text(who.full_name, 128) ?? "" };
    const queue = await call(
      "POST",
      "/register",
      { event_types: JSON.stringify(["message"]), apply_markdown: "false" },
      REQUEST,
    );
    const queueId = text(queue.queue_id, 256);
    const last = queue.last_event_id;
    if (!queueId || typeof last !== "number") throw new PlatformFailure(REQUEST);
    return { queueId, last };
  }

  /** Handles each message event and returns the highest event id seen. */
  function applyEvents(events: unknown[], previous: number) {
    let last = previous;
    for (const raw of events) {
      const event = record(raw);
      if (typeof event.id === "number") last = Math.max(last, event.id);
      if (event.type === "message") handleMessage(record(event.message), event.flags);
    }
    return last;
  }

  async function run() {
    let backoff = 2_000;
    while (!life.closed) {
      try {
        const registered = await register();
        const queueId = registered.queueId;
        let last = registered.last;
        life.setState("online");
        backoff = 2_000;
        // Long poll: the server holds each request until something arrives or it times out.
        for (;;) {
          if (life.closed) return;
          const body = await call(
            "GET",
            "/events",
            { queue_id: queueId, last_event_id: String(last) },
            "CHANNEL_ZULIP_STREAM_FAILED",
            signal,
            120_000,
          );
          const events = Array.isArray(body.events) ? body.events.slice(0, 100) : [];
          last = applyEvents(events, last);
        }
      } catch (error) {
        if (life.closed) return;
        if (error instanceof PlatformFailure && (error.status === 401 || error.status === 403)) {
          life.setState("failed", "CHANNEL_ZULIP_AUTH_FAILED");
          return;
        }
        // An expired queue (HTTP 400) or any failure registers a fresh one after a pause.
        life.setState(
          "failed",
          error instanceof PlatformFailure && error.code === "CHANNEL_ZULIP_STREAM_FAILED"
            ? "CHANNEL_ZULIP_STREAM_FAILED"
            : REQUEST,
        );
      }
      if (life.closed) return;
      await wait(signal, backoff);
      backoff = Math.min(backoff * 2, 60_000);
    }
  }

  return {
    status: life.status,
    async notify(target, message, notifySignal) {
      const stream = /^[0-9]{1,12}$/u.test(target.channelId) ? Number(target.channelId) : NaN;
      const prefix = `zulip:${stream}:`;
      const topic = target.threadId?.startsWith(prefix) ? target.threadId.slice(prefix.length) : "";
      if (!Number.isSafeInteger(stream)) throw new Error("CHANNEL_NOTIFY_UNSUPPORTED");
      // A person's chat id is their user id; a stream id with a known topic is a stream.
      await send(
        topic ? { kind: "stream", streamId: stream, topic } : { kind: "private", userId: stream },
        message,
        notifySignal,
      );
    },
    async start() {
      if (running || life.closed) return;
      running = true;
      loop = run().catch(() => life.setState("failed", "CHANNEL_ZULIP_STREAM_FAILED"));
    },
    async stop() {
      await life.close();
      await loop;
    },
  };
};
