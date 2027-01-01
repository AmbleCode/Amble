import {
  PlatformFailure,
  checkAccess,
  createLifecycle,
  defaultDelay,
  record,
  requestJson,
  splitPlain,
  stripMarkdown,
  survivesStripMarkdown,
  text,
  type ExtraPlatformFactory,
} from "./extra-common.js";

/**
 * iMessage through the owner's own BlueBubbles server (portions Copyright (c) 2025 Nous Research,
 * MIT). This computer asks the server for new messages, so no public callback is needed. The server
 * takes its password as a query parameter only; request URLs never reach status or logs. The sender
 * and chat are authorised from message metadata before any text is read. Text only.
 */
const POLL_MS = 3_000;
/** A message can reach the Mac late, so each poll looks back this far and skips what it has seen. */
const OVERLAP_MS = 60_000;
const PAGE = 100;
const MAX_PAGES = 10;
const SEEN_LIMIT = 4_000;

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export const createBlueBubblesTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "imessage") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "imessage" }> = rawCredentials;
  const base = credentials.serverUrl.replace(/\/+$/u, "");
  const workspaceId = new URL(base).host;
  const fetchImpl = deps.fetch ?? fetch;
  const wait = deps.sleep ?? defaultDelay;
  const now = deps.now ?? Date.now;
  const randomId = deps.randomId ?? (() => crypto.randomUUID());
  const life = createLifecycle(options, { shows: survivesStripMarkdown });
  const signal = life.signal;
  const seen = new Set<string>();
  /** One-to-one chats by address, learned from messages or looked up once. */
  const directChats = new Map<string, string>();
  let loop: Promise<void> | undefined;
  let started = false;

  const call = (path: string, body: unknown, requestSignal: AbortSignal) =>
    requestJson(
      fetchImpl,
      `${base}/api/v1${path}?password=${encodeURIComponent(credentials.password)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
      requestSignal,
      "CHANNEL_IMESSAGE_REQUEST_FAILED",
      20_000,
      4_194_304,
      // The protocol schema admits http only for this computer and private networks.
      true,
    );

  function rememberDirect(address: string, chatGuid: string) {
    directChats.delete(address);
    directChats.set(address, chatGuid);
    if (directChats.size > 500) directChats.delete(directChats.keys().next().value!);
  }

  async function findDirect(address: string, requestSignal: AbortSignal) {
    const known = directChats.get(address);
    if (known) return known;
    // Match the chat's own identifier only: a participant match could be a group.
    const found = await call("/chat/query", { limit: 1_000, offset: 0 }, requestSignal);
    for (const value of list(found.data)) {
      const chat = record(value);
      const guid = text(chat.guid);
      if (guid && !guid.includes(";+;") && text(chat.chatIdentifier) === address) {
        rememberDirect(address, guid);
        return guid;
      }
    }
    return undefined;
  }

  /** `target` is a chat GUID, or the address of a person in a one-to-one chat. */
  async function send(target: string, message: string, replySignal: AbortSignal) {
    for (const part of splitPlain(stripMarkdown(message))) {
      if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      const chatGuid = target.includes(";") ? target : await findDirect(target, replySignal);
      if (chatGuid)
        await call(
          "/message/text",
          { chatGuid, tempGuid: `temp-${randomId()}`, message: part },
          replySignal,
        );
      else
        await call(
          "/chat/new",
          { addresses: [target], message: part, tempGuid: `temp-${randomId()}` },
          replySignal,
        );
    }
  }

  function handle(value: unknown) {
    const item = record(value);
    // Our own messages and tapback reactions are never input.
    if (item.isFromMe === true || item.associatedMessageType) return;
    const chatGuid = text(record(list(item.chats)[0]).guid);
    const sender = text(record(item.handle).address);
    const eventId = text(item.guid);
    if (!chatGuid || !sender || !eventId) return;
    const group = chatGuid.includes(";+;");
    const channelId = group ? chatGuid : sender;
    const chatKind = group ? "group" : "dm";
    // A one-to-one chat is the person, so it needs no chat entry of its own.
    const verdict = checkAccess(
      group ? config : { ...config, allowedChannelIds: [sender] },
      sender,
      channelId,
      chatKind,
    );
    if (!group) rememberDirect(sender, chatGuid);
    if (verdict === "pair") {
      life.pair({ userId: sender, channelId }, (reply) => send(chatGuid, reply, signal));
      return;
    }
    if (verdict !== "admit") {
      life.ignored({ userId: sender, channelId }, chatKind);
      return;
    }
    const body = text(item.text, 40_000);
    const sent = item.dateCreated;
    if (!body?.trim() || typeof sent !== "number" || !Number.isFinite(sent)) return;
    life.deliver({
      message: {
        eventId,
        platform: "imessage",
        workspaceId,
        channelId,
        threadId: `imessage:${chatGuid}`,
        userId: sender,
        text: body,
        occurredAt: new Date(sent).toISOString(),
        chatKind,
      },
      reply: (reply, replySignal) => send(chatGuid, reply, replySignal),
    });
  }

  /** Marks every message newer than `after` as seen, handling the new ones. Returns the newest time. */
  async function read(after: number, deliver: boolean) {
    let newest = after + OVERLAP_MS;
    for (let page = 0; page < MAX_PAGES && !life.closed; page++) {
      const result = await call(
        "/message/query",
        { after, limit: PAGE, offset: page * PAGE, sort: "ASC", with: ["chats", "handle"] },
        signal,
      );
      const items = list(result.data);
      for (const value of items) {
        const item = record(value);
        const guid = text(item.guid);
        if (typeof item.dateCreated === "number") newest = Math.max(newest, item.dateCreated);
        if (!guid || seen.has(guid)) continue;
        seen.add(guid);
        if (seen.size > SEEN_LIMIT) seen.delete(seen.values().next().value!);
        if (deliver) handle(item);
      }
      if (items.length < PAGE) break;
    }
    return newest;
  }

  async function run() {
    let cursor = now();
    // The first read only marks what is already there, so old history is never replayed.
    let primed = false;
    let backoff = 2_000;
    while (!life.closed) {
      try {
        cursor = await read(cursor - OVERLAP_MS, primed);
        primed = true;
        backoff = 2_000;
        life.setState("online");
        await wait(signal, POLL_MS);
      } catch (error) {
        if (life.closed) return;
        if (error instanceof PlatformFailure && (error.status === 401 || error.status === 403)) {
          life.setState("failed", "CHANNEL_IMESSAGE_AUTH_FAILED");
          return;
        }
        life.setState("failed", "CHANNEL_IMESSAGE_SYNC_FAILED");
        await wait(signal, backoff);
        backoff = Math.min(backoff * 2, 60_000);
      }
    }
  }

  return {
    status: life.status,
    notify: (target, message, notifySignal) => send(target.channelId, message, notifySignal),
    async start() {
      if (started || life.closed) return;
      started = true;
      loop = run().catch(() => life.setState("failed", "CHANNEL_IMESSAGE_SYNC_FAILED"));
    },
    async stop() {
      await life.close();
      await loop;
    },
  };
};
