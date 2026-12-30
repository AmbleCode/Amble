import type { createWatchRoutines } from "./routines-source";
import {
  WATCH_FRESH_MS,
  WATCH_MAX_AGENTS,
  WATCH_MAX_ASKS,
  WATCH_MAX_BOT_NAME,
  WATCH_MAX_BOTS,
  WATCH_MAX_BYTES,
  WATCH_ACCENT,
  WATCH_MAX_NOTE,
  WATCH_MAX_REPLY,
  WATCH_VERSION,
  WATCH_VOICE_IDLE_MS,
  WatchRequestSchema,
  watchJsonBytes,
  type WatchAgent,
  type WatchAsk,
  type WatchCapabilities,
  type WatchReply,
  type WatchRequest,
  type WatchSnapshot,
  type WatchStatus,
} from "./contract";
import { WATCH_COMMAND_MAX_CHARS } from "./command";
import { createWatchSendQueue, WATCH_QUEUE_TTL_MS } from "./queue";
import type { WatchBotSource } from "./bots-source";
import type { WatchAskSource } from "./requests-source";
import type { WatchLiveCallController } from "./live-call";

export interface WatchTarget {
  serverId: string;
  agentId: string;
  /** Changes with the live client, connection and project authority. */
  identity: string;
  title: string;
  computer: string;
  project: string;
  status: WatchStatus;
  latestReply: string;
  updatedAt: number;
  /** What the chat waits on, whether or not the wrist may answer it. */
  pending?: { requestId: string; kind: string; count: number; summary: string };
  /** Only a plain, unambiguous tool request. Everything else is answered on the phone. */
  approval?: {
    requestId: string;
    title: string;
    detail: string;
    command?: string;
    commandTruncated?: boolean;
    commandRedacted?: boolean;
    allowActionId?: string;
    denyActionId?: string;
  };
}
export interface WatchPorts {
  readTargets(): WatchTarget[];
  /** Reads the newest replies the watch is waiting for, before it is shown them. */
  catchUp?(): Promise<void>;
  /** The watch opened, sent to or called this chat. */
  follow?(target: WatchTarget): void;
  canSend(target: WatchTarget): boolean;
  /**
   * Whether a note the person already asked to send may go now, which can be while Amble is not
   * in front. Absent means the same rule as a new send.
   */
  canSendQueued?(target: WatchTarget): boolean;
  /** Whether a note is waiting or on its way, so the phone can ask for time to send it. */
  queueChanged?(pending: boolean): void;
  /** The chat itself is waiting on the person, so a new note should wait instead of steering. */
  busy?(target: WatchTarget): boolean;
  send(target: WatchTarget, text: string, messageId: string): Promise<void>;
  /** Resolves true only when the host confirmed this exact decision for this exact request. */
  respond?(target: WatchTarget, requestId: string, decision: "allow" | "deny"): Promise<boolean>;
  accent?(): string | undefined;
  /** The phone's Bots for these targets, in list order. Absent until it has read them. */
  readBots?(targets: readonly WatchTarget[]): WatchBotSource[] | undefined;
  /** What the Bots wait on. Read with the Bots. */
  readRequests?(targets: readonly WatchTarget[]): WatchAskSource[];
  /** Reads what computers hold again, before the watch is shown it. */
  refreshRequests?(): Promise<void>;
  /** Resolves true only when the computer confirmed this exact answer. */
  answer?(ask: WatchAskSource, decision: "allow" | "deny"): Promise<boolean>;
  readQuickAsks?(): string[];
  routines?: ReturnType<typeof createWatchRoutines>;
  /** A ready pet picture as base64 PNG. */
  picture?(rev: string): string | null;
  /** The most audio bytes one voice message may carry, where this phone takes more than one chunk. */
  voiceBytes?: number;
  /** Readiness booleans and reason codes only; never a credential or conversation body. */
  capabilities?(): WatchCapabilities;
  /** Phone-relayed dictation to the target's computer. Audio is never stored. */
  voice?: {
    /** Rechecked before every chunk and the finish. Absent means allowed. */
    allowed?(): boolean;
    start(target: WatchTarget, voiceId: string): Promise<void>;
    chunk(voiceId: string, seq: number, audio: string): void;
    finish(voiceId: string, finalSeq: number): Promise<string>;
    cancel(voiceId: string): void;
  };
  /** One live call at a time. Audio still uses the phone-relayed voice path. */
  liveCall?: Pick<WatchLiveCallController, "start" | "answer" | "decline" | "end" | "current">;
  /** False while Amble on this iPhone is not in front. Absent means it is. */
  phoneActive?(): boolean;
  /**
   * Permission to answer or publish anything. `fresh` asks again instead of reusing a recent
   * answer. Absent means allowed.
   */
  admit?(fresh?: boolean): Promise<boolean>;
  /**
   * Verifies the connection and agent list before a request served while the phone is not in
   * front, for one computer or all of them.
   */
  prepareRefresh?(serverId?: string): Promise<boolean>;
  now(): number;
  uuid(): string;
}

type VoiceRequest = Extract<
  WatchRequest,
  { action: "voiceStart" | "voiceChunk" | "voiceFinish" | "voiceCancel" }
>;

interface Shown {
  target: WatchTarget;
  expiresAt: number;
  approvalId?: string;
}

const rank: Record<WatchStatus, number> = {
  needsInput: 0,
  error: 1,
  ready: 2,
  working: 3,
  idle: 4,
};
/** Requests that only take something back. They need no new permission. */
const WITHDRAWALS = new Set<WatchRequest["action"]>([
  "voiceCancel",
  "cancelQueued",
  "callEnd",
  "callDecline",
]);
/** Requests that start something on the computer. Away from the front they verify it first. */
const CONNECTS = new Set<WatchRequest["action"]>([
  "refresh",
  "bot",
  "routines",
  "routine",
  "runRoutine",
  "send",
  "respond",
  "answer",
  "voiceStart",
  "callStart",
  "callAnswer",
]);
const key = (target: WatchTarget) => JSON.stringify([target.serverId, target.agentId]);
const bounded = (text: string, limit: number) => Array.from(text).slice(0, limit).join("");

/** Owns a phone lifetime. No offline queue or automatic retry of a send. */
export function createWatchController(ports: WatchPorts) {
  const sessionId = ports.uuid();
  let disposed = false;
  let shown = new Map<string, Shown>();
  const approvalIds = new Map<string, { requestId: string; id: string }>();
  const ids = new Map<string, { identity: string; id: string }>();
  const attempts = new Map<string, { fingerprint: string; reply: Promise<WatchReply> }>();
  const busy = new Set<string>();
  const queue = createWatchSendQueue(ports.now, ports.uuid);
  /** Queued notes being sent now. The watch still sees them waiting until the outcome is known. */
  const queueSending = new Map<string, { id: string; expiresAt: number }>();
  const queueResults = new Map<
    string,
    { result: "sent" | "unknown" | "expired" | "cancelled"; at: number }
  >();
  let voice: {
    id: string;
    targetKey: string;
    identity: string;
    nextSeq: number;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;

  function endVoice(cancelPort = true) {
    if (!voice) return;
    clearTimeout(voice.timer);
    const id = voice.id;
    voice = null;
    reportPending();
    if (!cancelPort) return;
    try {
      ports.voice?.cancel(id);
    } catch {
      // Cancelling is best effort; the stream owner also times out.
    }
  }
  function touchVoice() {
    if (!voice) return;
    clearTimeout(voice.timer);
    voice.timer = setTimeout(() => endVoice(), WATCH_VOICE_IDLE_MS);
  }
  const voiceLive = () =>
    voice &&
    ports.readTargets().find((row) => key(row) === voice!.targetKey)?.identity === voice.identity;

  async function handleVoice(request: VoiceRequest): Promise<WatchReply> {
    const port = ports.voice;
    if (!port) return { ok: false, code: "WATCH_VOICE_UNAVAILABLE" };
    if (request.action === "voiceStart") {
      if (voice) return { ok: false, code: "WATCH_BUSY" };
      const original = shown.get(request.targetId);
      const live = original && ports.readTargets().find((row) => key(row) === key(original.target));
      if (
        !original ||
        original.expiresAt <= ports.now() ||
        !live ||
        live.identity !== original.target.identity
      )
        return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
      if (!ports.canSend(live)) return { ok: false, code: "WATCH_CONSENT_REQUIRED" };
      const started = {
        id: request.voiceId,
        targetKey: key(live),
        identity: live.identity,
        nextSeq: 0,
        timer: setTimeout(() => endVoice(), WATCH_VOICE_IDLE_MS),
      };
      voice = started;
      reportPending();
      try {
        await port.start(live, request.voiceId);
      } catch {
        if (voice === started) endVoice(false);
        return { ok: false, code: "WATCH_VOICE_UNAVAILABLE" };
      }
      if (voice !== started) return { ok: false, code: "WATCH_VOICE_UNAVAILABLE" };
      return { ok: true, voiceId: request.voiceId };
    }
    if (!voice || voice.id !== request.voiceId)
      return { ok: false, code: "WATCH_VOICE_UNAVAILABLE" };
    if (request.action === "voiceCancel") {
      endVoice();
      return { ok: true, voiceId: request.voiceId };
    }
    // Same live authority as Send, on every chunk and at finish.
    if (disposed || !voiceLive()) {
      endVoice();
      return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
    }
    if (port.allowed?.() === false) {
      endVoice();
      return { ok: false, code: "WATCH_CONSENT_REQUIRED" };
    }
    if (request.action === "voiceChunk") {
      if (request.seq !== voice.nextSeq) {
        endVoice();
        return { ok: false, code: "WATCH_INVALID_REQUEST" };
      }
      try {
        port.chunk(request.voiceId, request.seq, request.audio);
      } catch {
        endVoice();
        return { ok: false, code: "WATCH_VOICE_FAILED" };
      }
      voice.nextSeq += 1;
      touchVoice();
      return { ok: true, voiceId: request.voiceId };
    }
    // voiceFinish: every chunk the watch counted must have arrived, in order.
    if (voice.nextSeq === 0 || request.finalSeq !== voice.nextSeq - 1) {
      endVoice();
      return { ok: false, code: "WATCH_INVALID_REQUEST" };
    }
    const finishing = voice;
    clearTimeout(finishing.timer);
    try {
      const text = await port.finish(request.voiceId, request.finalSeq);
      if (disposed) return { ok: false, code: "WATCH_VOICE_FAILED" };
      return { ok: true, voiceId: request.voiceId, text: bounded(text.trim(), WATCH_MAX_NOTE) };
    } catch {
      // Raw host/provider errors can contain content. Never forward them.
      return { ok: false, code: "WATCH_VOICE_FAILED" };
    } finally {
      if (voice === finishing) endVoice(false);
    }
  }

  const canSendQueued = (target: WatchTarget) =>
    ports.canSendQueued ? ports.canSendQueued(target) : ports.canSend(target);
  let queuedInFlight = 0;
  let reportedPending = false;
  /** A waiting note or a recording needs the phone to stay awake a little longer. */
  function reportPending() {
    const pending = !disposed && (queue.size() > 0 || queuedInFlight > 0 || voice !== null);
    // Repeated while pending, so time that ran out is asked for again.
    if (!pending && !reportedPending) return;
    reportedPending = pending;
    ports.queueChanged?.(pending);
  }

  /**
   * Attempts a queued note only when its chat is free. The target, identity and consent are
   * rechecked at this boundary; an entry is removed before the send so an unknown outcome never
   * sends again. A target that is merely unavailable stays until its expiry.
   */
  function flushQueue() {
    for (const entry of queue.takeExpired())
      queueResults.set(entry.targetKey, { result: "expired", at: ports.now() });
    if (disposed) return;
    for (const entry of queue.ready()) {
      if (busy.has(entry.targetKey)) continue;
      const live = ports
        .readTargets()
        .find((row) => key(row) === entry.targetKey && row.identity === entry.identity);
      if (!live) continue;
      if (ports.busy?.(live) === true) continue;
      if (!canSendQueued(live)) continue;
      queue.remove(entry.id);
      queueSending.set(entry.targetKey, { id: entry.id, expiresAt: entry.expiresAt });
      busy.add(entry.targetKey);
      queuedInFlight += 1;
      void (async () => {
        await Promise.resolve();
        const current = ports
          .readTargets()
          .find((row) => key(row) === entry.targetKey && row.identity === entry.identity);
        if (
          disposed ||
          !current ||
          current.identity !== entry.identity ||
          ports.busy?.(current) === true ||
          !canSendQueued(current)
        ) {
          queueResults.set(entry.targetKey, { result: "unknown", at: ports.now() });
          return void 0;
        }
        try {
          ports.follow?.(current);
          await ports.send(current, entry.text, entry.messageId);
          queueResults.set(entry.targetKey, {
            result: disposed ? "unknown" : "sent",
            at: ports.now(),
          });
        } catch {
          // Raw host errors can carry content. The note is not retried.
          queueResults.set(entry.targetKey, { result: "unknown", at: ports.now() });
        } finally {
          busy.delete(entry.targetKey);
        }
        return void 0;
      })()
        .catch(() => {
          return void 0;
        })
        .finally(() => {
          queueSending.delete(entry.targetKey);
          queuedInFlight -= 1;
          reportPending();
        });
    }
    reportPending();
  }

  /**
   * What this iPhone takes in one voice message, and whether Amble on it is out of front while it
   * still takes actions.
   */
  const phoneState = () => ({
    ...(ports.voiceBytes ? { voiceBytes: ports.voiceBytes } : {}),
    ...(ports.phoneActive?.() === false
      ? { phoneActive: false as const, awayActions: true as const }
      : {}),
  });

  function targetId(target: WatchTarget): string {
    const previous = ids.get(key(target));
    const id = previous?.identity === target.identity ? previous.id : ports.uuid();
    ids.set(key(target), { identity: target.identity, id });
    return id;
  }

  const botIds = new Map<string, string>();
  /** The chat each listed Bot's screen reads, by this session's Bot id. */
  let shownBots = new Map<string, string>();

  const askIds = new Map<string, string>();
  let shownAsks = new Map<string, { ask: WatchAskSource; expiresAt: number }>();

  function askRow(ask: WatchAskSource, id: string): WatchAsk {
    return {
      id,
      ...(ask.botKey ? { botKey: ask.botKey } : {}),
      botName: bounded(ask.botName, WATCH_MAX_BOT_NAME),
      kind: ask.kind,
      title: bounded(ask.title, 80),
      summary: bounded(ask.summary, 300),
      ...(ask.command ? { command: bounded(ask.command, WATCH_COMMAND_MAX_CHARS) } : {}),
      ...(ask.commandTruncated ? { commandTruncated: true } : {}),
      ...(ask.commandRedacted ? { commandRedacted: true } : {}),
      computer: bounded(ask.computer, 60),
      ...(ask.project ? { project: bounded(ask.project, 60) } : {}),
      askedAt: ask.askedAt,
      ...(ask.expiresAt ? { expiresAt: ask.expiresAt } : {}),
      allow: ask.allow && !!ports.answer,
      deny: ask.deny && !!ports.answer,
      ...(ask.blocked ? { blocked: ask.blocked } : {}),
    };
  }

  function addRequests(result: WatchSnapshot, targets: readonly WatchTarget[]) {
    shownAsks = new Map();
    if (!result.bots || !ports.readRequests) return;
    const asks = ports.readRequests(targets);
    const present = new Set(asks.map((ask) => ask.key));
    for (const known of askIds.keys()) if (!present.has(known)) askIds.delete(known);
    result.requests = [];
    result.requestsTotal = asks.length;
    const fits = () => watchJsonBytes(JSON.stringify(result)) <= WATCH_MAX_BYTES;
    for (const ask of asks.slice(0, WATCH_MAX_ASKS)) {
      let id = askIds.get(ask.key);
      if (!id) askIds.set(ask.key, (id = ports.uuid()));
      let row = askRow(ask, id);
      result.requests.push(row);
      if (!fits() && row.command) {
        // A command that cannot travel whole was not read whole, so it cannot be allowed.
        const { command: _command, ...rest } = row;
        row = { ...rest, commandTruncated: true, allow: false, blocked: "long" };
        result.requests[result.requests.length - 1] = row;
      }
      if (!fits()) {
        result.requests.pop();
        break;
      }
      shownAsks.set(id, {
        ask: { ...ask, allow: row.allow, deny: row.deny },
        expiresAt: result.expiresAt,
      });
    }
  }

  /** The waiting note for a chat and what became of the last one. */
  function queueState(targetKey: string, now: number) {
    const waiting = queue.forTarget(targetKey) ?? queueSending.get(targetKey);
    const outcome = queueResults.get(targetKey);
    return {
      ...(waiting ? { pendingSend: { id: waiting.id, expiresAt: waiting.expiresAt } } : {}),
      // Kept as long as a note can wait: a watch that was closed still learns what became of it.
      ...(outcome && now - outcome.at <= WATCH_QUEUE_TTL_MS ? { queueResult: outcome.result } : {}),
    };
  }

  /** The pictures the list on the wrist names. */
  let shownPictures = new Set<string>();

  function picture(rev: string): WatchReply {
    const data = shownPictures.has(rev) ? ports.picture?.(rev) : null;
    if (!data) return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
    return { ok: true, picture: { rev, data } };
  }

  /** Routines of a listed Bot, read from its computer now. */
  async function routine(
    request: Extract<WatchRequest, { action: "routines" | "routine" | "runRoutine" }>,
  ): Promise<WatchReply> {
    const unavailable: WatchReply = { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
    const botId = [...botIds].find(([, id]) => id === request.botId)?.[0];
    const port = ports.routines;
    if (!botId || !port) return unavailable;
    try {
      if (request.action === "routines") return { ok: true, routines: await port.list(botId) };
      if (request.action === "routine") {
        const detail = await port.detail(botId, request.routineId);
        return detail ? { ok: true, routine: detail } : unavailable;
      }
      return await runRoutine(request, botId);
    } catch {
      return unavailable;
    }
  }

  /** One Run now per message: a repeat of the same message gets the first answer. */
  async function runRoutine(
    request: Extract<WatchRequest, { action: "runRoutine" }>,
    botId: string,
  ): Promise<WatchReply> {
    const fingerprint = JSON.stringify(request);
    const previous = attempts.get(request.messageId);
    if (previous)
      return previous.fingerprint === fingerprint
        ? previous.reply
        : { ok: false, code: "WATCH_INVALID_REQUEST" };
    if (attempts.size >= 256) return { ok: false, code: "WATCH_LIMIT_REACHED" };
    const lock = JSON.stringify(["routine", botId, request.routineId]);
    if (busy.has(lock)) return { ok: false, code: "WATCH_BUSY" };
    busy.add(lock);
    const reply: Promise<WatchReply> = Promise.resolve().then(async () => {
      try {
        const result = await ports.routines!.run(botId, request.routineId);
        if (result === "started") return { ok: true, messageId: request.messageId };
        if (result === "running") return { ok: false, code: "WATCH_ROUTINE_RUNNING" };
        if (result === "unconfirmed") return { ok: false, code: "WATCH_DELIVERY_UNKNOWN" };
        return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
      } catch {
        return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
      } finally {
        busy.delete(lock);
      }
    });
    attempts.set(request.messageId, { fingerprint, reply });
    return reply;
  }

  /** The latest reply of one listed Bot, read from the chat as it is now. */
  async function botDetail(botId: string): Promise<WatchReply> {
    const targetKey = shownBots.get(botId);
    const find = () => targetKey && ports.readTargets().find((row) => key(row) === targetKey);
    const opened = find();
    if (opened) ports.follow?.(opened);
    // A chat that cannot be read still shows what the phone holds.
    await ports.catchUp?.().catch(() => {});
    const live = disposed ? undefined : find();
    if (!live) return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
    const reply = bounded(live.latestReply, WATCH_MAX_REPLY);
    return {
      ok: true,
      bot: {
        id: botId,
        chatTitle: bounded(live.title, 100),
        reply,
        updatedAt: live.updatedAt,
      },
    };
  }

  function addBots(
    result: WatchSnapshot,
    targets: readonly WatchTarget[],
    nextShown: Map<string, Shown>,
  ) {
    const bots = disposed ? undefined : ports.readBots?.(targets);
    shownBots = new Map();
    shownPictures = new Set();
    if (!bots) return;
    result.bots = [];
    result.botsTotal = bots.length;
    for (const bot of bots.slice(0, WATCH_MAX_BOTS)) {
      let id = botIds.get(bot.botId);
      if (!id) botIds.set(bot.botId, (id = ports.uuid()));
      const target = bot.chat
        ? targets.find(
            (row) => row.serverId === bot.chat!.serverId && row.agentId === bot.chat!.agentId,
          )
        : undefined;
      const chatId = target ? targetId(target) : undefined;
      result.bots.push({
        id,
        key: bot.botId,
        name: bounded(bot.name, WATCH_MAX_BOT_NAME),
        look: bot.look,
        state: bot.state,
        waiting: bot.waiting,
        computer: bounded(bot.computer, 60),
        ...(target && chatId
          ? {
              chat: {
                targetId: chatId,
                conversationId: key(target),
                ...queueState(key(target), result.updatedAt),
              },
            }
          : {}),
      });
      if (watchJsonBytes(JSON.stringify(result)) > WATCH_MAX_BYTES) {
        result.bots.pop();
        break;
      }
      if (bot.look.kind === "pet") shownPictures.add(bot.look.rev);
      // An agent row for the same chat replaces this and adds what may be answered.
      if (target && chatId) {
        nextShown.set(chatId, { target, expiresAt: result.expiresAt });
        shownBots.set(id, key(target));
      }
    }
  }

  function snapshot(): WatchSnapshot {
    const now = ports.now();
    for (const entry of queue.takeExpired())
      queueResults.set(entry.targetKey, { result: "expired", at: now });
    const targets = disposed ? [] : ports.readTargets();
    targets.sort(
      (a, b) =>
        rank[a.status] - rank[b.status] ||
        b.updatedAt - a.updatedAt ||
        key(a).localeCompare(key(b)),
    );
    const active = new Set(targets.map(key));
    for (const id of ids.keys()) if (!active.has(id)) ids.delete(id);
    const nextShown = new Map<string, Shown>();
    const accent = ports.accent?.();
    const capabilities = ports.capabilities?.();
    const result: WatchSnapshot = {
      version: WATCH_VERSION,
      sessionId,
      updatedAt: now,
      expiresAt: now + WATCH_FRESH_MS,
      total: targets.length,
      ...(accent && WATCH_ACCENT.test(accent) ? { accent } : {}),
      ...(capabilities ? { capabilities } : {}),
      ...phoneState(),
      agents: [],
    };
    const quickAsks = disposed ? [] : (ports.readQuickAsks?.() ?? []);
    if (quickAsks.length) result.quickAsks = quickAsks;
    // Bots go in first, so a long command can never push them out.
    addBots(result, targets, nextShown);
    addRequests(result, targets);
    for (const target of targets.slice(0, WATCH_MAX_AGENTS)) {
      const id = targetId(target);
      const row: WatchAgent = {
        id,
        conversationId: key(target),
        title: bounded(target.title, 100),
        computer: bounded(target.computer, 60),
        project: bounded(target.project, 60),
        status: target.status,
        latestReply: bounded(target.latestReply, 300),
      };
      const pending = target.approval;
      if (pending && ports.respond) {
        const known = approvalIds.get(key(target));
        const approvalId = known?.requestId === pending.requestId ? known.id : ports.uuid();
        approvalIds.set(key(target), { requestId: pending.requestId, id: approvalId });
        row.approval = {
          id: approvalId,
          title: bounded(pending.title, 80),
          detail: bounded(pending.detail, 200),
          ...(pending.command
            ? { command: bounded(pending.command, WATCH_COMMAND_MAX_CHARS) }
            : {}),
          ...(pending.commandTruncated ? { commandTruncated: true } : {}),
          ...(pending.commandRedacted ? { commandRedacted: true } : {}),
        };
      } else approvalIds.delete(key(target));
      Object.assign(row, queueState(key(target), now));
      result.agents.push(row);
      if (watchJsonBytes(JSON.stringify(result)) > WATCH_MAX_BYTES) {
        result.agents.pop();
        break;
      }
      nextShown.set(id, { target, expiresAt: result.expiresAt, approvalId: row.approval?.id });
    }
    shown = nextShown;
    // The message lists the Bots ahead of the agents, as they were budgeted.
    const { agents, ...head } = result;
    return { ...head, agents };
  }

  async function respond(
    request: Extract<WatchRequest, { action: "respond" }>,
  ): Promise<WatchReply> {
    const fingerprint = JSON.stringify(request);
    const previous = attempts.get(request.messageId);
    if (previous)
      return previous.fingerprint === fingerprint
        ? previous.reply
        : { ok: false, code: "WATCH_INVALID_REQUEST" };
    const original = shown.get(request.targetId);
    if (
      !ports.respond ||
      !original ||
      original.approvalId !== request.approvalId ||
      original.expiresAt <= ports.now()
    )
      return { ok: false, code: "WATCH_APPROVAL_UNAVAILABLE" };
    if (attempts.size >= 256) return { ok: false, code: "WATCH_LIMIT_REACHED" };
    if (busy.has(key(original.target))) return { ok: false, code: "WATCH_BUSY" };
    busy.add(key(original.target));
    const reply: Promise<WatchReply> = Promise.resolve().then(async () => {
      try {
        // The exact request and connection that were on the wrist must still be live.
        const live = ports.readTargets().find((row) => key(row) === key(original.target));
        const approval = original.target.approval;
        if (
          disposed ||
          !live ||
          !approval ||
          live.identity !== original.target.identity ||
          live.approval?.requestId !== approval.requestId
        )
          return { ok: false, code: "WATCH_APPROVAL_UNAVAILABLE" };
        // A cut command was not read whole, so the wrist cannot allow it. Deny stays available.
        if (
          request.decision === "allow" &&
          (approval.commandTruncated || live.approval?.commandTruncated)
        )
          return { ok: false, code: "WATCH_APPROVAL_UNAVAILABLE" };
        if (!ports.canSend(live)) return { ok: false, code: "WATCH_CONSENT_REQUIRED" };
        const confirmed = await ports.respond!(live, approval.requestId, request.decision);
        if (disposed || !confirmed) return { ok: false, code: "WATCH_DELIVERY_UNKNOWN" };
        return { ok: true, messageId: request.messageId, resolved: request.decision };
      } catch {
        // Raw host errors can carry content. Never forward them.
        return { ok: false, code: "WATCH_DELIVERY_UNKNOWN" };
      } finally {
        busy.delete(key(original.target));
      }
    });
    attempts.set(request.messageId, { fingerprint, reply });
    return reply;
  }

  async function answer(request: Extract<WatchRequest, { action: "answer" }>): Promise<WatchReply> {
    const fingerprint = JSON.stringify(request);
    const previous = attempts.get(request.messageId);
    if (previous)
      return previous.fingerprint === fingerprint
        ? previous.reply
        : { ok: false, code: "WATCH_INVALID_REQUEST" };
    const unavailable: WatchReply = { ok: false, code: "WATCH_APPROVAL_UNAVAILABLE" };
    const original = shownAsks.get(request.askId);
    const offered = (ask: WatchAskSource) => (request.decision === "allow" ? ask.allow : ask.deny);
    if (
      !ports.answer ||
      !ports.readRequests ||
      !original ||
      original.expiresAt <= ports.now() ||
      !offered(original.ask)
    )
      return unavailable;
    if (attempts.size >= 256) return { ok: false, code: "WATCH_LIMIT_REACHED" };
    const { key: askKey, identity, route } = original.ask;
    const lock =
      route.type === "agent"
        ? JSON.stringify([route.serverId, route.agentId])
        : JSON.stringify(["owner", askKey]);
    if (busy.has(lock)) return { ok: false, code: "WATCH_BUSY" };
    busy.add(lock);
    const reply: Promise<WatchReply> = Promise.resolve().then(async () => {
      try {
        // The exact request, under the same connection and access, must still be waiting.
        const live = ports.readRequests!(ports.readTargets()).find(
          (ask) => ask.key === askKey && ask.identity === identity,
        );
        if (disposed || !live || !offered(live)) return unavailable;
        if (route.type === "agent") {
          const target = ports
            .readTargets()
            .find((row) => row.serverId === route.serverId && row.agentId === route.agentId);
          if (!target || !ports.canSend(target))
            return { ok: false, code: "WATCH_CONSENT_REQUIRED" };
        }
        const confirmed = await ports.answer!(live, request.decision);
        if (disposed || !confirmed) return { ok: false, code: "WATCH_DELIVERY_UNKNOWN" };
        return { ok: true, messageId: request.messageId, resolved: request.decision };
      } catch {
        // Raw host errors can carry content. Never forward them.
        return { ok: false, code: "WATCH_DELIVERY_UNKNOWN" };
      } finally {
        busy.delete(lock);
      }
    });
    attempts.set(request.messageId, { fingerprint, reply });
    return reply;
  }

  /**
   * The refusal to send, or null to proceed. A phone that is not in front needs Apple's access
   * check to pass, then verifies the computer before anything new starts there.
   */
  async function refusal(request: WatchRequest): Promise<WatchReply | null> {
    const unavailable: WatchReply = { ok: false, code: "WATCH_PHONE_UNAVAILABLE" };
    try {
      if (ports.admit && !(await ports.admit())) return unavailable;
      if (ports.phoneActive?.() === false && CONNECTS.has(request.action)) {
        const serverId =
          "targetId" in request ? shown.get(request.targetId)?.target.serverId : undefined;
        if (ports.prepareRefresh && !(await ports.prepareRefresh(serverId))) return unavailable;
        // Access can change while the computer reconnects; an action asks again.
        if (ports.admit && !(await ports.admit(request.action !== "refresh"))) return unavailable;
      }
    } catch {
      return unavailable;
    }
    return disposed ? unavailable : null;
  }

  /** Ends a recording and a call. A waiting note stays until its expiry. */
  function retire() {
    endVoice();
    const call = ports.liveCall?.current();
    if (call)
      void ports.liveCall?.end(call.id).catch(() => {
        return undefined;
      });
  }

  /** Forgets every binding and returns the empty snapshot that clears the watch. */
  function wipe(): WatchSnapshot {
    retire();
    for (const entry of queue.ready())
      queueResults.set(entry.targetKey, { result: "cancelled", at: ports.now() });
    queue.clear();
    shown.clear();
    ids.clear();
    botIds.clear();
    shownBots.clear();
    shownPictures.clear();
    askIds.clear();
    shownAsks.clear();
    approvalIds.clear();
    reportPending();
    return { version: WATCH_VERSION, sessionId, updatedAt: 0, expiresAt: 0, total: 0, agents: [] };
  }

  async function handle(raw: unknown): Promise<WatchReply> {
    if (disposed) return { ok: false, code: "WATCH_PHONE_UNAVAILABLE" };
    const parsed = WatchRequestSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, code: "WATCH_INVALID_REQUEST" };
    const request = parsed.data;
    // Awaited only when a gate applies, so an ungated request is checked in one turn.
    if (!WITHDRAWALS.has(request.action) && (ports.admit || ports.phoneActive?.() === false)) {
      const refused = await refusal(request);
      if (refused) return refused;
    }
    return act(request);
  }

  async function callStart(
    request: Extract<WatchRequest, { action: "callStart" }>,
  ): Promise<WatchReply> {
    const original = shown.get(request.targetId);
    const live =
      original && ports.readTargets().find((target) => key(target) === key(original.target));
    if (
      !original ||
      original.expiresAt <= ports.now() ||
      !live ||
      live.identity !== original.target.identity
    )
      return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
    if (!ports.canSend(live)) return { ok: false, code: "WATCH_CONSENT_REQUIRED" };
    if (ports.capabilities?.().liveCalls.available === false)
      return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
    if (!ports.liveCall) return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
    // The watch asks only when it has no call. One still held here was lost by the watch, which
    // closed or lost the iPhone before it could end it, and would refuse every call after it.
    const stale = ports.liveCall.current();
    if (stale) await ports.liveCall.end(stale.id);
    const call = await ports.liveCall.start(key(live), live.identity);
    if (!call) return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
    ports.follow?.(live);
    return {
      ok: true,
      call: { id: call.id, state: call.phase === "active" ? "active" : "ringing" },
    };
  }

  /** Carries out a request that passed the gate. */
  async function act(request: WatchRequest): Promise<WatchReply> {
    if (request.action === "refresh") {
      // A computer that cannot be read must not hold up the status the watch asked for.
      await Promise.all([
        ports.refreshRequests?.().catch(() => {}),
        ports.catchUp?.().catch(() => {}),
      ]);
      return disposed
        ? { ok: false, code: "WATCH_PHONE_UNAVAILABLE" }
        : { ok: true, snapshot: snapshot() };
    }
    if (request.sessionId !== sessionId) return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
    if (request.action === "bot") return botDetail(request.botId);
    if (
      request.action === "routines" ||
      request.action === "routine" ||
      request.action === "runRoutine"
    )
      return routine(request);
    if (request.action === "picture") return picture(request.rev);
    if (request.action === "answer") return answer(request);
    if (request.action === "respond") return respond(request);
    if (request.action === "cancelQueued") {
      const cancelled = queue.cancel(request.queueId);
      if (!cancelled) return { ok: false, code: "WATCH_INVALID_REQUEST" };
      queueResults.set(cancelled.targetKey, { result: "cancelled", at: ports.now() });
      reportPending();
      return { ok: true, messageId: request.queueId };
    }
    if (request.action === "callStart") return callStart(request);
    if (request.action === "callAnswer") {
      const call = await ports.liveCall?.answer(request.callId);
      if (!call) return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
      return { ok: true, call: { id: call.id, state: "active" } };
    }
    if (request.action === "callDecline") {
      const declined = ports.liveCall?.decline(request.callId) === true;
      return declined
        ? { ok: true, messageId: request.callId }
        : { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
    }
    if (request.action === "callEnd") {
      const ended = (await ports.liveCall?.end(request.callId)) === true;
      return ended
        ? { ok: true, messageId: request.callId }
        : { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
    }
    if (
      request.action === "voiceStart" ||
      request.action === "voiceChunk" ||
      request.action === "voiceFinish" ||
      request.action === "voiceCancel"
    )
      return handleVoice(request);
    const fingerprint = JSON.stringify(request);
    const previous = attempts.get(request.messageId);
    if (previous)
      return previous.fingerprint === fingerprint
        ? previous.reply
        : { ok: false, code: "WATCH_INVALID_REQUEST" };
    const original = shown.get(request.targetId);
    const current =
      original && ports.readTargets().find((target) => key(target) === key(original.target));
    if (
      !original ||
      original.expiresAt <= ports.now() ||
      !current ||
      current.identity !== original.target.identity
    )
      return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
    if (!ports.canSend(current)) return { ok: false, code: "WATCH_CONSENT_REQUIRED" };
    const targetKey = key(current);
    const chatBusy = busy.has(targetKey) || ports.busy?.(current) === true;
    if (chatBusy) {
      // Only the person's explicit "wait" queues; otherwise the wrist sees the busy reply.
      if (request.queueIfBusy !== true) return { ok: false, code: "WATCH_BUSY" };
      if (attempts.size >= 256) return { ok: false, code: "WATCH_LIMIT_REACHED" };
      const entry = queue.enqueue({
        targetKey,
        identity: current.identity,
        text: request.text,
        messageId: request.messageId,
      });
      if (!entry)
        return {
          ok: false,
          code: queue.forTarget(targetKey) ? "WATCH_BUSY" : "WATCH_LIMIT_REACHED",
        };
      // An earlier note's outcome must never answer for this one.
      queueResults.delete(targetKey);
      const queued: WatchReply = {
        ok: true,
        messageId: request.messageId,
        queued: { id: entry.id, expiresAt: entry.expiresAt },
      };
      attempts.set(request.messageId, { fingerprint, reply: Promise.resolve(queued) });
      reportPending();
      return queued;
    }
    // Retain receipts for this entire phone lifetime. Never evict and replay an old ID.
    if (attempts.size >= 256) return { ok: false, code: "WATCH_LIMIT_REACHED" };
    busy.add(targetKey);
    const reply: Promise<WatchReply> = Promise.resolve().then(async () => {
      try {
        // No await between the final live authority read and the send port.
        const live = ports.readTargets().find((target) => key(target) === key(current));
        if (disposed || !live || live.identity !== current.identity)
          return { ok: false, code: "WATCH_TARGET_UNAVAILABLE" };
        if (!ports.canSend(live)) return { ok: false, code: "WATCH_CONSENT_REQUIRED" };
        ports.follow?.(live);
        await ports.send(live, request.text, request.messageId);
        return disposed
          ? { ok: false, code: "WATCH_DELIVERY_UNKNOWN" }
          : { ok: true, messageId: request.messageId };
      } catch {
        // Raw host/provider errors can contain paths or content. Never forward them.
        return { ok: false, code: "WATCH_DELIVERY_UNKNOWN" };
      } finally {
        busy.delete(key(current));
      }
    });
    attempts.set(request.messageId, { fingerprint, reply });
    return reply;
  }
  return {
    snapshot,
    handle,
    retire,
    wipe,
    /** Called on every phone-side publish so a queued note can go when its chat frees up. */
    flush: flushQueue,
    dispose() {
      endVoice();
      disposed = true;
      reportPending();
      shown.clear();
      ids.clear();
      botIds.clear();
      shownBots.clear();
      shownPictures.clear();
      askIds.clear();
      shownAsks.clear();
      approvalIds.clear();
      queue.clear();
      queueResults.clear();
    },
  };
}
