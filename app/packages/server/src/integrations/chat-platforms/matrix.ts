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
  type ApprovalCard,
  type ExtraPlatformFactory,
} from "./extra-common.js";
import type { ChatKind } from "../../features/chat-agents/channel-agent/index.js";

/**
 * Matrix client-server API over long-poll /sync. Unencrypted rooms only: an
 * encrypted event is never decrypted and never reaches the agent; an approved sender is told once
 * per room, and the status names it, so the silence is not mistaken for a fault. The sender and
 * room are authorised from event metadata before any message body is read.
 */
const ENCRYPTED_NOTICE = "Amble cannot read encrypted messages. Use a room without encryption.";

export const createMatrixTransport: ExtraPlatformFactory = (options, deps) => {
  const config = options.connection;
  const rawCredentials = config.credentials;
  if (rawCredentials.platform !== "matrix") throw new Error("CHANNEL_PLATFORM_UNSUPPORTED");
  const credentials: Extract<typeof rawCredentials, { platform: "matrix" }> = rawCredentials;
  const base = credentials.homeserverUrl.replace(/\/+$/u, "");
  const authorization = { authorization: `Bearer ${credentials.accessToken}` };
  const fetchImpl = deps.fetch ?? fetch;
  const wait = deps.sleep ?? defaultDelay;
  const randomId = deps.randomId ?? (() => crypto.randomUUID());
  const life = createLifecycle(options);
  const signal = life.signal;
  let loop: Promise<void> | undefined;
  let started = false;
  const call = (path: string, init: RequestInit = {}, timeout = 20_000) =>
    requestJson(
      fetchImpl,
      `${base}/_matrix/client/v3${path}`,
      { ...init, headers: { ...authorization, "content-type": "application/json" } },
      signal,
      "CHANNEL_MATRIX_REQUEST_FAILED",
      timeout,
      1_048_576,
    );
  // Under `pairing` a stranger writes in a direct room the bot has never listed (ADR-0206), so the
  // sync covers every joined room; each unlisted room is then handled only if it is a two-person
  // room. Under any other policy only the listed rooms are synced, as before.
  const pairing = config.dmPolicy === "pairing";
  /** Joined-member counts from sync summaries (a two-member room is a DM). */
  const memberCounts = new Map<string, number>();
  /** Invites already answered, so a repeated invite is not joined twice. */
  const answeredInvites = new Set<string>();
  /** Rooms already told that encrypted messages cannot be read. */
  const encryptedRooms = new Set<string>();
  const online = () =>
    life.setState("online", encryptedRooms.size ? "CHANNEL_MATRIX_ENCRYPTED_ROOM" : undefined);
  const filter = (limit: number) =>
    encodeURIComponent(
      JSON.stringify({
        presence: { types: [] },
        account_data: { types: [] },
        room: {
          ...(pairing ? {} : { rooms: config.allowedChannelIds }),
          ephemeral: { types: [] },
          state: { types: [] },
          account_data: { types: [] },
          timeline: { types: ["m.room.message", "m.room.encrypted", "m.reaction"], limit },
        },
      }),
    );

  // Approval cards: the bot seeds one reaction per offered choice and a reaction
  // from an allowed sender is turned into the same typed answer. Event id -> the card it belongs to.
  const REACTIONS = {
    once: "✅",
    session: "🌀",
    always: "♾️",
    deny: "❌",
  };
  const cards = new Map<string, { roomId: string; reference: string; denyOnly: boolean }>();
  const putEvent = (roomId: string, type: string, content: unknown, replySignal: AbortSignal) =>
    call(`/rooms/${encodeURIComponent(roomId)}/send/${type}/${encodeURIComponent(randomId())}`, {
      method: "PUT",
      body: JSON.stringify(content),
      signal: replySignal,
    });
  const presentApproval =
    (roomId: string) =>
    async (card: ApprovalCard): Promise<(line: string) => Promise<void>> => {
      const lines = [
        card.title,
        card.detail || "The agent is asking to continue.",
        ...(card.denyOnly
          ? [
              `This request can only be denied here. Open Amble to review it. React with ${REACTIONS.deny} to deny.`,
            ]
          : [
              "React to answer:",
              `${REACTIONS.once} approve once`,
              ...(card.scopes.includes("session")
                ? [`${REACTIONS.session} approve for this session`]
                : []),
              ...(card.scopes.includes("always") ? [`${REACTIONS.always} always approve`] : []),
              `${REACTIONS.deny} deny`,
              `You can also reply "approve ${card.reference}" or "deny ${card.reference}".`,
            ]),
      ];
      const sent = await putEvent(
        roomId,
        "m.room.message",
        { msgtype: "m.text", body: defuseMentions(lines.join("\n")), "m.mentions": {} },
        signal,
      );
      const eventId = text(sent.event_id);
      if (!eventId) throw new PlatformFailure("CHANNEL_MATRIX_REQUEST_FAILED");
      cards.set(eventId, { roomId, reference: card.reference, denyOnly: card.denyOnly });
      if (cards.size > 200) cards.delete(cards.keys().next().value!);
      const keys = [
        ...(card.denyOnly ? [] : [REACTIONS.once]),
        ...(!card.denyOnly && card.scopes.includes("session") ? [REACTIONS.session] : []),
        ...(!card.denyOnly && card.scopes.includes("always") ? [REACTIONS.always] : []),
        REACTIONS.deny,
      ];
      for (const key of keys)
        await putEvent(
          roomId,
          "m.reaction",
          { "m.relates_to": { rel_type: "m.annotation", event_id: eventId, key } },
          signal,
        ).catch(() => undefined);
      return async (line) => {
        cards.delete(eventId);
        // Rewrite the card in place (an m.replace edit) instead of removing it.
        await putEvent(
          roomId,
          "m.room.message",
          {
            msgtype: "m.text",
            body: `* ${line}`,
            "m.new_content": { msgtype: "m.text", body: line },
            "m.relates_to": { rel_type: "m.replace", event_id: eventId },
            "m.mentions": {},
          },
          signal,
        );
      };
    };

  function handleReaction(roomId: string, event: Record<string, unknown>) {
    const relation = record(record(event.content)["m.relates_to"]);
    const target = text(relation.event_id);
    const key = text(relation.key, 32);
    const eventId = text(event.event_id);
    const sent = event.origin_server_ts;
    const card = target ? cards.get(target) : undefined;
    // A reaction to anything but a live card is ignored; it is never agent input.
    if (!card || card.roomId !== roomId || !key || !eventId) return;
    if (typeof sent !== "number" || !Number.isFinite(sent)) return;
    let answer: string | undefined;
    if (key === REACTIONS.deny) answer = `deny ${card.reference}`;
    else if (!card.denyOnly && key === REACTIONS.once) answer = `approve ${card.reference}`;
    else if (!card.denyOnly && key === REACTIONS.session)
      answer = `approve session ${card.reference}`;
    else if (!card.denyOnly && key === REACTIONS.always)
      answer = `approve always ${card.reference}`;
    if (!answer) return;
    life.deliver(
      {
        message: {
          eventId,
          platform: "matrix",
          workspaceId: new URL(base).host,
          channelId: roomId,
          threadId: `matrix:${roomId}`,
          userId: event.sender as string,
          text: answer,
          occurredAt: new Date(sent).toISOString(),
        },
        reply: async (reply, replySignal) => {
          for (const part of splitPlain(defuseMentions(reply))) {
            if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
            await putEvent(
              roomId,
              "m.room.message",
              { msgtype: "m.text", body: part, "m.mentions": {} },
              replySignal,
            );
          }
        },
      },
      { present: presentApproval(roomId), strict: true },
    );
  }

  function handleEvent(roomId: string, value: unknown, chatKind?: ChatKind) {
    const event = record(value);
    if (event.sender === credentials.userId) return;
    const verdict = checkAccess(config, event.sender, roomId, chatKind);
    if (event.type === "m.reaction" && verdict === "admit") {
      handleReaction(roomId, event);
      return;
    }
    if (event.type === "m.room.encrypted") {
      if (verdict === "admit") noteEncrypted(roomId);
      return;
    }
    // Authorise before the body is read. An unknown sender in a direct room gets only a code.
    if (event.type !== "m.room.message") return;
    if (verdict === "pair") {
      life.pair({ userId: event.sender as string, channelId: roomId }, (reply) =>
        sendText(roomId, reply, signal),
      );
      return;
    }
    if (verdict !== "admit") return;
    const content = record(event.content);
    const body = text(content.body, 40_000);
    const eventId = text(event.event_id);
    const sent = event.origin_server_ts;
    if (
      content.msgtype !== "m.text" ||
      !body?.trim() ||
      !eventId ||
      typeof sent !== "number" ||
      !Number.isFinite(sent) ||
      ("m.relates_to" in content && record(content["m.relates_to"])["rel_type"] === "m.replace")
    )
      return;
    life.setState("online");
    life.deliver(
      {
        message: {
          eventId,
          platform: "matrix",
          workspaceId: new URL(base).host,
          channelId: roomId,
          threadId: `matrix:${roomId}`,
          userId: event.sender as string,
          text: body,
          occurredAt: new Date(sent).toISOString(),
        },
        reply: async (reply, replySignal) => {
          for (const part of splitPlain(defuseMentions(reply))) {
            if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
            await call(
              `/rooms/${encodeURIComponent(roomId)}/send/m.room.message/${encodeURIComponent(randomId())}`,
              {
                method: "PUT",
                body: JSON.stringify({ msgtype: "m.text", body: part, "m.mentions": {} }),
                signal: replySignal,
              },
            );
          }
        },
      },
      { present: presentApproval(roomId) },
    );
  }

  function noteEncrypted(roomId: string) {
    if (encryptedRooms.has(roomId) || encryptedRooms.size >= 500) return;
    encryptedRooms.add(roomId);
    online();
    sendText(roomId, ENCRYPTED_NOTICE, signal).catch(() =>
      options.onDiagnostic?.("CHANNEL_MATRIX_ENCRYPTED_ROOM"),
    );
  }

  async function sendText(roomId: string, message: string, replySignal: AbortSignal) {
    for (const part of splitPlain(defuseMentions(message))) {
      if (life.closed || replySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
      await putEvent(
        roomId,
        "m.room.message",
        { msgtype: "m.text", body: part, "m.mentions": {} },
        replySignal,
      );
    }
  }

  function handleRoom(roomId: string, room: unknown, chatKind?: ChatKind) {
    const events = record(record(room).timeline).events;
    for (const event of Array.isArray(events) ? events.slice(0, 50) : [])
      handleEvent(roomId, event, chatKind);
  }

  function noteSummaries(joined: Record<string, unknown>) {
    for (const [roomId, room] of Object.entries(joined)) {
      const count = record(record(room).summary)["m.joined_member_count"];
      if (typeof count === "number" && Number.isFinite(count)) memberCounts.set(roomId, count);
    }
    while (memberCounts.size > 2_000) memberCounts.delete(memberCounts.keys().next().value!);
  }

  /**
   * Join a direct-message invite so the stranger can be answered with a code. Only invites the
   * inviter marked direct are joined, at most 5 per sync, each room once; a refusal is silent.
   */
  async function answerInvites(invites: Record<string, unknown>) {
    for (const [roomId, invite] of Object.entries(invites).slice(0, 5)) {
      if (answeredInvites.has(roomId)) continue;
      const events = record(record(invite).invite_state).events;
      const direct = (Array.isArray(events) ? events : []).some((value) => {
        const member = record(value);
        return (
          member.type === "m.room.member" &&
          member.state_key === credentials.userId &&
          record(member.content).is_direct === true
        );
      });
      if (!direct) continue;
      answeredInvites.add(roomId);
      while (answeredInvites.size > 500)
        answeredInvites.delete(answeredInvites.keys().next().value!);
      try {
        await call(`/join/${encodeURIComponent(roomId)}`, { method: "POST", body: "{}", signal });
        memberCounts.set(roomId, 2);
      } catch {
        options.onDiagnostic?.("CHANNEL_MATRIX_INVITE_JOIN_FAILED");
      }
    }
  }

  /** Two-person rooms the owner never listed: the only unlisted rooms `pairing` looks at. */
  function handleUnlistedDirectRooms(joined: Record<string, unknown>) {
    const unlisted = Object.entries(joined).filter(
      ([roomId]) => !config.allowedChannelIds.includes(roomId) && memberCounts.get(roomId) === 2,
    );
    for (const [roomId, room] of unlisted.slice(0, 200)) handleRoom(roomId, room, "dm");
  }

  async function run() {
    let since: string | undefined;
    let backoff = 2_000;
    while (!life.closed) {
      try {
        if (since === undefined) {
          const who = await call("/account/whoami");
          if (who.user_id !== credentials.userId) {
            life.setState("setup_required", "CHANNEL_MATRIX_IDENTITY_MISMATCH");
            return;
          }
          // First sync only establishes the cursor so old history is never replayed.
          const first = await call(`/sync?timeout=0&filter=${filter(0)}`);
          noteSummaries(record(record(first.rooms).join));
          since = text(first.next_batch, 1024);
          if (!since) throw new PlatformFailure("CHANNEL_MATRIX_REQUEST_FAILED");
          life.setState("online");
        }
        const sync = await call(
          `/sync?timeout=25000&since=${encodeURIComponent(since)}&filter=${filter(50)}`,
          {},
          45_000,
        );
        const joined = record(record(sync.rooms).join);
        if (pairing) {
          noteSummaries(joined);
          await answerInvites(record(record(sync.rooms).invite));
        }
        for (const roomId of config.allowedChannelIds) handleRoom(roomId, joined[roomId]);
        if (pairing) handleUnlistedDirectRooms(joined);
        since = text(sync.next_batch, 1024) ?? since;
        backoff = 2_000;
        online();
      } catch (error) {
        if (life.closed) return;
        if (error instanceof PlatformFailure && (error.status === 401 || error.status === 403)) {
          life.setState("failed", "CHANNEL_MATRIX_AUTH_FAILED");
          return;
        }
        life.setState("failed", "CHANNEL_MATRIX_SYNC_FAILED");
        await wait(signal, backoff);
        backoff = Math.min(backoff * 2, 60_000);
      }
    }
  }
  return {
    status: life.status,
    async notify(target, message, notifySignal) {
      for (const part of splitPlain(defuseMentions(message))) {
        if (life.closed || notifySignal.aborted) throw new Error("CHANNEL_GRANT_REVOKED");
        await putEvent(
          target.channelId,
          "m.room.message",
          { msgtype: "m.text", body: part, "m.mentions": {} },
          notifySignal,
        );
      }
    },
    async start() {
      if (started || life.closed) return;
      started = true;
      loop = run().catch(() => life.setState("failed", "CHANNEL_MATRIX_SYNC_FAILED"));
    },
    async stop() {
      await life.close();
      await loop;
    },
  };
};
