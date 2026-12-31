import { accessAdmits } from "./access-policy.js";
import { senderListed } from "./identity.js";
import { createUnknownSenderMemory, unknownSenderNotice } from "./unknown-sender.js";
import { createBotLoopGuard, type BotLoopGuard } from "./bot-loop-guard.js";
import { createRoomReplyBudget, type RoomReplyBudget } from "./room-budget.js";
import { createPairingStore, pairingIssuedText, type PairingStore } from "./pairing.js";
import {
  RESTART_ACK,
  RESTART_BACK,
  RESTART_COMMAND,
  RESTART_IN_PROGRESS,
  RESTART_LOOP,
  RESTART_NOT_OWNER,
  RESTART_UNAVAILABLE,
  createRequesterStore,
  restartVerdict,
  type RestartRequester,
} from "./restart-command.js";
import {
  createRestartLoopGuard,
  type RestartLoopGuard,
} from "../../conversations/chat-drain/index.js";
import { redactForArchive } from "../../safety/secret-redaction/index.js";
import { createHash, randomUUID } from "node:crypto";
// Construction restores durable state synchronously so the service is usable the moment it exists
// (every caller builds it inline); every later read and removal below is asynchronous.
// oxlint-disable-next-line paseo/no-sync-io
import { existsSync, readFileSync, statSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  channelAgentUsesCallback,
  ChannelAgentConnectionConfigSchema,
  ChannelAgentPlatformSchema,
  type ChannelAgentConnectionConfig,
  type ChannelAgentConnectionStatus,
} from "@getpaseo/protocol/channel-agent";
import {
  createPrivateFileAtomicSync,
  writePrivateFileAtomic,
  writePrivateFileAtomicSync,
} from "../../../server/private-files.js";
import { createChannelBotTargetStore } from "./bot-targets.js";
import type {
  ChannelConversation,
  ChannelDelivery,
  ChannelExecution,
  ChannelInboundMessage,
  ChannelManagementAdmission,
  ChannelProgress,
  ChannelTransport,
  ChannelTransportFactory,
} from "./contracts.js";
import type { ChannelPromptBroker, ChannelPromptPlatform } from "../channel-prompts/index.js";
import type {
  ChannelRoom,
  ChannelRoomBot,
  ChannelRoomSurface,
} from "@getpaseo/protocol/channel-rooms";
import {
  botReply,
  ChannelRoomError,
  checkChannelRoom,
  createChannelRoomStore,
  namedBot,
  roomPrompt,
} from "../channel-rooms/index.js";

const opaqueId = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[^\s\p{Cc}]+$/u);
const MessageSchema = z
  .object({
    eventId: opaqueId,
    platform: ChannelAgentPlatformSchema,
    workspaceId: opaqueId,
    channelId: opaqueId,
    threadId: opaqueId,
    userId: opaqueId,
    text: z.string().min(1).max(40_000),
    occurredAt: z.string().datetime({ offset: true }),
    chatKind: z.enum(["dm", "group", "unknown"]).optional(),
    images: z
      .array(
        z
          .object({
            mimeType: z.enum(["image/png", "image/jpeg"]),
            data: z.string().min(1).max(5_600_000),
          })
          .strict(),
      )
      .max(3)
      .optional(),
    files: z
      .array(
        z
          .object({
            name: z.string().min(1).max(200),
            mimeType: z.string().min(1).max(128),
            data: z.string().max(11_200_000),
          })
          .strict(),
      )
      .max(3)
      .optional(),
  })
  .strict();
/** Where a held or resumed turn is answered. Never carries credentials or a reply capability. */
const AddressSchema = MessageSchema.omit({
  eventId: true,
  text: true,
  occurredAt: true,
  images: true,
  files: true,
});
/** A message kept across a restart: stored redacted, in the private state file only. */
const HeldSchema = z
  .object({
    kind: z.enum(["held", "resume"]),
    eventId: opaqueId,
    connectionId: z.string().min(1).max(160),
    text: z.string().min(1).max(8_000),
    address: AddressSchema,
    at: z.number(),
  })
  .strict();
const ConversationSchema = z
  .object({ agentId: z.string().min(1).max(160), workspaceId: z.string().min(1).max(160) })
  .strict();
const StateSchema = z
  .object({
    connections: z
      .array(z.object({ revision: z.string().uuid(), config: ChannelAgentConnectionConfigSchema }))
      .max(100),
    conversations: z.record(z.string(), ConversationSchema),
    /** Messages that arrived while the host was draining, and turns a restart cut short. */
    held: z.array(HeldSchema).max(100).optional(),
    receipts: z.record(
      z.string(),
      z.object({
        at: z.number(),
        phase: z.enum(["admitted", "running", "completed", "unknown", "denied", "canceled"]),
        connectionId: z.string(),
        conversation: ConversationSchema.optional(),
        /** Hash of the thread this turn belonged to; lets the next message there resume it. */
        threadKey: z.string().max(128).optional(),
        /** A restart cut this turn short: the next message in the thread carries a recovery note. */
        resume: z.enum(["restart_interrupted", "restart_timeout"]).optional(),
        /**
         * The turn's message (redacted) and delivery address, kept only while the turn is in flight
         * so a restart can resume it. Removed as soon as the turn ends any other way.
         */
        input: z
          .object({ text: z.string().max(8_000), address: AddressSchema })
          .strict()
          .optional(),
        /** The reply was being sent: resuming could answer twice, so it never auto-resumes. */
        replying: z.boolean().optional(),
      }),
    ),
  })
  .strict();
type State = z.infer<typeof StateSchema>;
/** How many times `/new` was used per thread. Its own file, so an older host still reads state. */
const GenerationsSchema = z.record(z.string(), z.number().int().positive());
const TELEGRAM_CONVERSATION_COMMAND = /^\/(new|status)(?:@\w+)?$/iu;
export const NEW_CONVERSATION_NOTICE = "Started a new conversation. Send your next message.";
export const NEW_CONVERSATION_BUSY = "A request is still running. Send /stop first.";
export const NEW_CONVERSATION_UNAVAILABLE =
  "This chat shares one conversation, so /new is not available here.";
export const STOPPED_NOTICE = "Stopped.";
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const empty = (): State => ({ connections: [], conversations: {}, receipts: {} });

const PAIRING_REFUSAL_DIAGNOSTIC = {
  rate_limited: "CHANNEL_PAIRING_RATE_LIMITED",
  full: "CHANNEL_PAIRING_FULL",
  locked: "CHANNEL_PAIRING_LOCKED",
} as const;
/** Chat platforms whose turns register approval prompts with the shared broker. */
const PROMPT_PLATFORMS: ReadonlySet<string> = new Set([
  "telegram",
  "discord",
  "matrix",
  "mattermost",
  "google-chat",
  "whatsapp-cloud",
  "email",
  "sms",
  "line",
  "webex",
  "zulip",
  "rocketchat",
  "feishu",
  "dingtalk",
  "wecom",
  "qq",
  "irc",
  "nextcloud-talk",
  "synology-chat",
  "imessage",
]);
const isPromptPlatform = (platform: string): platform is ChannelPromptPlatform =>
  PROMPT_PLATFORMS.has(platform);
type ChannelCredentials = ChannelAgentConnectionConfig["credentials"];
type AppIdCredentials = Extract<
  ChannelCredentials,
  { platform: "feishu" | "dingtalk" | "wecom" | "qq" }
>;
const APP_ID_PLATFORMS = new Set<string>(["feishu", "dingtalk", "wecom", "qq"]);
const hasAppId = (credential: ChannelCredentials): credential is AppIdCredentials =>
  APP_ID_PLATFORMS.has(credential.platform);
const appIdIdentity = (credential: AppIdCredentials) => {
  if (credential.platform === "feishu") return `feishu:${credential.region}:${credential.appId}`;
  if (credential.platform === "dingtalk") return `dingtalk:${credential.clientId}`;
  if (credential.platform === "wecom") return `wecom:${credential.botId}`;
  return `qq:${credential.appId}`;
};
const botIdentity = (connection: ChannelAgentConnectionConfig) => {
  const credential = connection.credentials;
  if (credential.platform === "telegram") return `telegram:${credential.botToken.split(":")[0]}`;
  if (credential.platform === "discord") return `discord:${credential.applicationId}`;
  if (credential.platform === "matrix")
    return `matrix:${new URL(credential.homeserverUrl).host}:${credential.userId}`;
  if (credential.platform === "mattermost")
    return `mattermost:${new URL(credential.serverUrl).host}:${createHash("sha256").update(credential.botToken).digest("hex").slice(0, 16)}`;
  if (credential.platform === "google-chat") return `google-chat:${credential.projectNumber}`;
  if (credential.platform === "whatsapp-cloud") return `whatsapp-cloud:${credential.phoneNumberId}`;
  if (credential.platform === "email")
    return `email:${credential.imapHost}:${credential.address.toLowerCase()}`;
  if (credential.platform === "sms") return `sms:${credential.phoneNumber}`;
  if (credential.platform === "line")
    return `line:${createHash("sha256").update(credential.channelSecret).digest("hex").slice(0, 16)}`;
  if (credential.platform === "webex")
    return `webex:${createHash("sha256").update(credential.botToken).digest("hex").slice(0, 16)}`;
  if (credential.platform === "zulip")
    return `zulip:${new URL(credential.serverUrl).host}:${credential.email.toLowerCase()}`;
  if (credential.platform === "rocketchat")
    return `rocketchat:${new URL(credential.serverUrl).host}:${credential.userId}`;
  if (hasAppId(credential)) return appIdIdentity(credential);
  if (credential.platform === "irc")
    return `irc:${credential.server.toLowerCase()}:${credential.nickname.toLowerCase()}`;
  if (credential.platform === "nextcloud-talk")
    return `nextcloud-talk:${new URL(credential.baseUrl).host}:${createHash("sha256").update(credential.botSecret).digest("hex").slice(0, 16)}`;
  if (credential.platform === "synology-chat")
    return `synology-chat:${createHash("sha256").update(credential.token).digest("hex").slice(0, 16)}`;
  if (credential.platform === "imessage") return `imessage:${new URL(credential.serverUrl).host}`;
  return `teams:${credential.tenantId}:${credential.appId}`;
};

export const DRAIN_NOTICE =
  "Amble is restarting. Nothing was started. Send this again in a minute.";

/** Sent when a host stop had to cut a turn short, so the sender knows to ask again. */
/**
 * Prefixed to the next message in a thread whose turn a restart cut short (the resume-pending
 * rule): the model is told what happened and not to repeat finished tool calls.
 */
export const RESUME_RECOVERY_NOTE =
  "[Amble note: the host restarted while you were working on the previous request in this chat, so that turn was interrupted. Do not re-run tool calls you already completed; check the current state first. The new message follows.]";
/** A turn cut short longer ago than this is not resumed (auto-continue freshness, one hour). */
export const RESUME_FRESHNESS_MS = 3_600_000;

/** Sent for a message that arrived during a drain and was kept for the next start. */
export const HELD_NOTICE =
  "Amble is restarting. Your message is saved and Amble will answer it when it is back.";
/** Sent to home channels after an orderly restart. */
export const ONLINE_NOTICE = "Amble is back online.";
/** A planned-restart marker older than this is a crash or a long outage, not a restart. */
export const RESTART_MARKER_FRESHNESS_MS = 3_600_000;

/** Shared bound for the drain's inbound stops (10 s). */
export const INBOUND_STOP_MS = 10_000;

export const INTERRUPTED_NOTICE =
  "Amble restarted before this finished, so the turn was interrupted. Send it again.";

export function safeChannelText(text: string, limit = 30_000): string {
  return (
    text
      .slice(0, limit)
      .replace(
        /(?:xox[baprs]-[A-Za-z0-9-]+|(?:sk-|ghp_|github_pat_)[A-Za-z0-9_-]+|Bearer\s+\S+)/giu,
        "[redacted]",
      )
      .replace(/\b[A-Za-z]:[\\/][^\s<>"']+/gu, "[local path]")
      .replace(
        /(?:\/(?:Users|home|private|tmp|var|etc|mnt|opt|root)\/)[^\s<>"']+/gu,
        "[local path]",
      )
      .replace(/(?:api[_ -]?key|password|secret|token)\s*[:=]\s*\S+/giu, "[redacted]") +
    (text.length > limit
      ? "\n\n[Reply truncated. Open this conversation in Amble for the complete result.]"
      : "")
  );
}

/** Durable admission and private conversations; existing managers own execution. */
const TOPIC_DIAGNOSTICS = {
  created: "CHANNEL_TELEGRAM_TOPIC_CREATED",
  existing: "CHANNEL_TELEGRAM_TOPIC_REUSED",
  renamed: "CHANNEL_TELEGRAM_TOPIC_RENAMED",
} as const;
interface RoomRoute {
  bot: ChannelRoomBot | undefined;
  shared: boolean;
}

export function createChannelAgentService(rawDeps: {
  directory: string;
  execution: ChannelExecution;
  transportFactory: ChannelTransportFactory;
  onDiagnostic?: (code: string) => void;
  /** Optional in-chat prompts (one-time codes, approvals). Without it nothing is offered. */
  prompts?: ChannelPromptBroker;
  now?: () => number;
  /** Test seams for the access-policy stores; production builds them under `directory`. */
  pairing?: PairingStore;
  botLoopGuard?: BotLoopGuard;
  roomReplyBudget?: RoomReplyBudget;
  restartLoopGuard?: RestartLoopGuard;
  /** How often a restarted connection is checked for coming online (milliseconds). */
  restartPollMs?: number;
  /**
   * Chat `/restart` (ADR-0240): asks the host to restart through its lifecycle intent, so the
   * orderly drain runs. Returns false when the host cannot. Absent: chat restart is unavailable.
   */
  requestRestart?: (reason: string) => boolean;
  /** Pauses the schedules of a person who loses access. */
  senderSchedules?: {
    conversation(agentId: string, sender: ChannelInboundMessage): Promise<void>;
    changed(
      previous: ChannelAgentConnectionConfig,
      next: ChannelAgentConnectionConfig | null,
    ): Promise<void>;
  };
  /**
   * Standing intents: the bounded reminder block for an admitted person's message, placed before
   * the reply, and the turn's identity for the agent tool until `end`. Never blocks a reply.
   */
  standingIntents?: {
    beginTurn(input: {
      agentId: string;
      connection: ChannelAgentConnectionConfig;
      message: ChannelInboundMessage;
      botSender: boolean;
    }): Promise<{ context: string | undefined; end(): void }>;
  };
  /** Called once when a non-stop inbound message is admitted. Never blocks a reply. */
  onAdmittedMessage?(message: ChannelInboundMessage): void;
}) {
  // A diagnostic is a fixed code by design; the shared redactor is the backstop so a future
  // caller that passes text cannot leak a credential into the host log.
  const deps = {
    ...rawDeps,
    ...(rawDeps.onDiagnostic
      ? { onDiagnostic: (code: string) => rawDeps.onDiagnostic!(redactForArchive(code)) }
      : {}),
  };
  const stateFile = path.join(deps.directory, "connections.json");
  const now = deps.now ?? Date.now;
  let state: State = empty();
  if (existsSync(stateFile)) {
    if (statSync(stateFile).size > 8_388_608) throw new Error("CHANNEL_STATE_INVALID");
    state = StateSchema.parse(JSON.parse(readFileSync(stateFile, "utf8")));
  }
  // ADR-0351: Bots are saved beside this list, which an older host must still be able to read.
  const botTargets = createChannelBotTargetStore(
    path.join(deps.directory, "bot-targets.json"),
    () => deps.onDiagnostic?.("CHANNEL_BOT_TARGETS_INVALID"),
  );
  state.connections = botTargets.restore(state.connections);
  // A lost process cannot prove whether an admitted provider operation ran.
  for (const receipt of Object.values(state.receipts)) {
    if (receipt.phase === "running" || receipt.phase === "admitted") {
      receipt.phase = "unknown";
      // A process that died mid-turn leaves the same trail as a cut-short one.
      if (receipt.threadKey) receipt.resume = "restart_interrupted";
    }
  }
  // A turn's stored message is only useful for resuming an interrupted turn; drop every other copy.
  for (const receipt of Object.values(state.receipts))
    if (receipt.input && (!receipt.resume || receipt.replying)) delete receipt.input;
  const generationsFile = path.join(deps.directory, "conversation-generations.json");
  const generations: Record<string, number> = existsSync(generationsFile)
    ? // oxlint-disable-next-line paseo/no-sync-io
      GenerationsSchema.parse(JSON.parse(readFileSync(generationsFile, "utf8")))
    : {};
  let durable = JSON.stringify(state);
  const restartLoopGuard =
    deps.restartLoopGuard ??
    createRestartLoopGuard({ file: path.join(deps.directory, "restart-loop.json"), now });
  const markerFile = path.join(deps.directory, "restart-pending.json");
  const requesters = createRequesterStore(path.join(deps.directory, "restart-requester.json"), now);
  /** The chat that sent `/restart` before this start, answered once its connection is online. */
  let requesterOwed: RestartRequester | undefined;
  let restartRequested = false;
  /** Home-channel notices still owed after a planned restart, as `connectionId chat` pairs. */
  const owedNotices = new Set<string>();
  /** Receipt keys of interrupted turns that may be resumed automatically after this start. */
  const resumeCandidates = new Set<string>();
  let restartLoopTripped = false;
  const pairing =
    deps.pairing ?? createPairingStore({ file: path.join(deps.directory, "pairing.json"), now });
  const botGuard = deps.botLoopGuard ?? createBotLoopGuard({ now });
  const roomBudget = deps.roomReplyBudget ?? createRoomReplyBudget({ now });
  const unknownSenders = createUnknownSenderMemory();
  const transports = new Map<
    string,
    { revision: string; controller: AbortController; transport: ChannelTransport }
  >();
  interface ActiveRun {
    connectionId: string;
    controller: AbortController;
    conversation?: ChannelConversation;
    eventId: string;
    userId: string;
    /** The sender pressed Stop or sent `/stop`. */
    stopped?: boolean;
    progress?: ChannelProgress;
    /** Set when a host stop cut this turn short; the sender gets INTERRUPTED_NOTICE. */
    interrupted?: boolean;
  }
  const active = new Map<string, ActiveRun>();
  const rooms = createChannelRoomStore(rawDeps.directory, {
    cache: true,
    onInvalid: () => rawDeps.onDiagnostic?.("CHANNEL_ROOM_STATE_INVALID"),
  });
  const tails = new Map<string, Promise<void>>();
  const pending = new Set<Promise<void>>();
  let configured = Promise.resolve();
  let disposed = false;
  let draining = false;
  /** True once a host stop has given up waiting: turns not yet started are not started. */
  let interrupting = false;
  let started = false;
  let queued = 0;
  const isDisposed = () => disposed;
  const hasAdmittedWork = () => queued > 0 || pending.size > 0;
  const save = () => {
    try {
      const cutoff = now() - 7 * 86_400_000;
      for (const [key, receipt] of Object.entries(state.receipts))
        if (receipt.at < cutoff) delete state.receipts[key];
      if (
        Object.keys(state.receipts).length > 10_000 ||
        Object.keys(state.conversations).length > 5_000
      )
        throw new Error("CHANNEL_STATE_CAPACITY");
      const body = JSON.stringify(state);
      if (Buffer.byteLength(body) > 8_388_608) throw new Error("CHANNEL_STATE_CAPACITY");
      const connections = botTargets.separate(state.connections);
      writePrivateFileAtomicSync(stateFile, `${JSON.stringify({ ...state, connections })}\n`);
      durable = body;
    } catch (error) {
      state = StateSchema.parse(JSON.parse(durable));
      throw new Error("CHANNEL_STATE_WRITE_FAILED", { cause: error });
    }
  };
  const binding = (id: string) =>
    state.connections.find((entry) => entry.config.connectionId === id);
  const granted = (
    connection: ChannelAgentConnectionConfig,
    revision: string,
    message: ChannelInboundMessage,
  ) => {
    const current = binding(connection.connectionId);
    return (
      !!current &&
      current.revision === revision &&
      current.config.enabled &&
      current.config.platform === message.platform &&
      accessAdmits(current.config, {
        userId: message.userId,
        channelId: message.channelId,
        chatKind: message.chatKind,
        skipSenderRules: true,
      })
    );
  };
  // Draining never revokes a grant: admitted work keeps running to completion.
  const live = (
    connection: ChannelAgentConnectionConfig,
    revision: string,
    message: ChannelInboundMessage,
  ) => !disposed && granted(connection, revision, message);
  const assertLive = (
    connection: ChannelAgentConnectionConfig,
    revision: string,
    message: ChannelInboundMessage,
    signal: AbortSignal,
  ) => {
    if (signal.aborted || !live(connection, revision, message))
      throw new Error("CHANNEL_GRANT_REVOKED");
  };
  async function stop(id: string) {
    const transport = transports.get(id);
    transports.delete(id);
    transport?.controller.abort();
    const cancellations: Promise<unknown>[] = [];
    for (const run of active.values())
      if (run.connectionId === id) {
        run.controller.abort();
        if (run.conversation)
          cancellations.push(deps.execution.cancel(run.conversation, run.eventId));
      }
    if (transport) cancellations.push(transport.transport.stop());
    // Cancellation is synchronous at admission; an unresponsive external teardown
    // must not hold local revocation indefinitely.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.allSettled(cancellations),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 1_000);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  const noticed = new Map<string, number>();
  async function refuseDraining(
    connection: ChannelAgentConnectionConfig,
    message: ChannelInboundMessage,
    delivery: ChannelDelivery,
  ) {
    // Only a sender who is currently granted receives a notice, once a minute per sender,
    // with no receipt: nothing is committed and the notice cannot be amplified.
    const key = hash([connection.connectionId, message.channelId, message.userId]);
    const last = noticed.get(key) ?? 0;
    if (now() - last < 60_000 || noticed.size >= 1_000) return;
    noticed.set(key, now());
    try {
      await delivery.reply(DRAIN_NOTICE, AbortSignal.timeout(5_000));
    } catch {
      deps.onDiagnostic?.("CHANNEL_DRAIN_NOTICE_FAILED");
    }
  }
  const addressOf = (message: ChannelInboundMessage) => ({
    platform: message.platform,
    workspaceId: message.workspaceId,
    channelId: message.channelId,
    threadId: message.threadId,
    userId: message.userId,
    ...(message.chatKind ? { chatKind: message.chatKind } : {}),
  });
  /** Redacted copy of a message for storage, or undefined when it is too long to keep. */
  const storable = (text: string) => {
    const redacted = redactForArchive(text);
    return redacted.length > 0 && redacted.length <= 8_000 ? redacted : undefined;
  };
  /**
   * New input is queued for the next owner instead of refused. A message that arrives while
   * the host drains is kept (redacted, in the private state file) and answered after the restart
   * through the platform's own notify path. Falls back to the refusal notice when the transport
   * cannot notify, the text is too long to keep or the queue is full.
   */
  async function holdForRestart(
    connection: ChannelAgentConnectionConfig,
    message: ChannelInboundMessage,
    delivery: ChannelDelivery,
  ): Promise<boolean> {
    const text = storable(message.text);
    const held = (state.held ??= []);
    // A picture is never kept across a restart, so the sender is told to send it again instead.
    if (message.images?.length || message.files?.length) return false;
    if (!text || held.length >= 100 || !transports.get(connection.connectionId)?.transport.notify)
      return false;
    const receiptKey = hash([
      connection.connectionId,
      message.platform,
      message.workspaceId,
      message.channelId,
      message.eventId,
    ]);
    // A receipt keeps a platform redelivery of this event from being answered twice.
    if (state.receipts[receiptKey]) return true;
    state.receipts[receiptKey] = {
      at: now(),
      phase: "denied",
      connectionId: connection.connectionId,
    };
    held.push({
      kind: "held",
      eventId: message.eventId.slice(0, 480),
      connectionId: connection.connectionId,
      text,
      address: addressOf(message),
      at: now(),
    });
    try {
      save();
    } catch {
      held.pop();
      delete state.receipts[receiptKey];
      return false;
    }
    deps.onDiagnostic?.("CHANNEL_MESSAGE_HELD");
    try {
      await delivery.reply(HELD_NOTICE, AbortSignal.timeout(5_000));
    } catch {
      deps.onDiagnostic?.("CHANNEL_DRAIN_NOTICE_FAILED");
    }
    return true;
  }
  /** A thread whose last turn a restart cut short gets a recovery note once, on its next message. */
  function takeResumeNote(threadKey: string, receiptKey: string): boolean {
    let note = false;
    for (const [key, other] of Object.entries(state.receipts)) {
      if (key === receiptKey || !other.resume || other.threadKey !== threadKey) continue;
      if (now() - other.at <= RESUME_FRESHNESS_MS) note = true;
      delete other.resume;
    }
    if (note) deps.onDiagnostic?.("CHANNEL_TURN_RESUMED");
    return note;
  }
  /**
   * `/restart`: only a configured owner, in an approved chat, restarts the host. The command
   * is consumed (a receipt keeps a platform redelivery from restarting twice), never reaches an
   * agent, and records the chat so the next start can say it is back.
   */
  async function handleRestartCommand(
    connection: ChannelAgentConnectionConfig,
    message: ChannelInboundMessage,
    delivery: ChannelDelivery,
    receiptKey: string,
  ) {
    state.receipts[receiptKey] = {
      at: now(),
      phase: "completed",
      connectionId: connection.connectionId,
    };
    try {
      save();
    } catch {
      return;
    }
    const say = async (text: string) => {
      try {
        await delivery.reply(text, AbortSignal.timeout(5_000));
      } catch {
        deps.onDiagnostic?.("CHANNEL_RESTART_REPLY_FAILED");
      }
    };
    if (restartVerdict(connection, message) !== "allowed") {
      const key = hash([connection.connectionId, message.channelId, message.userId, "restart"]);
      if (now() - (noticed.get(key) ?? 0) >= 60_000 && noticed.size < 1_000) {
        noticed.set(key, now());
        await say(RESTART_NOT_OWNER);
      }
      deps.onDiagnostic?.("CHANNEL_RESTART_REFUSED");
      return;
    }
    if (draining || restartRequested) return void (await say(RESTART_IN_PROGRESS));
    // Chained boots tripped the guard: a command that restarts again is how a loop would form.
    if (restartLoopTripped) {
      deps.onDiagnostic?.("CHANNEL_RESTART_LOOP_GUARDED");
      return void (await say(RESTART_LOOP));
    }
    const recorded = requesters.write({
      connectionId: connection.connectionId,
      platform: message.platform,
      channelId: message.channelId,
      threadId: message.threadId,
      userId: message.userId,
    });
    if (!recorded || !deps.requestRestart) {
      deps.onDiagnostic?.("CHANNEL_RESTART_UNAVAILABLE");
      return void (await say(RESTART_UNAVAILABLE));
    }
    // Answer first: an idle host stops at once, and the reply would race the transport teardown.
    await say(RESTART_ACK);
    restartRequested = true;
    if (deps.requestRestart("chat_owner_restart")) {
      deps.onDiagnostic?.("CHANNEL_RESTART_REQUESTED");
      return;
    }
    restartRequested = false;
    await requesters.clear();
    deps.onDiagnostic?.("CHANNEL_RESTART_UNAVAILABLE");
    await say(RESTART_UNAVAILABLE);
  }
  async function sendInterruptedNotice(delivery: ChannelDelivery) {
    try {
      await delivery.reply(INTERRUPTED_NOTICE, AbortSignal.timeout(5_000));
    } catch {
      deps.onDiagnostic?.("CHANNEL_INTERRUPT_NOTICE_FAILED");
    }
  }
  interface TurnContext {
    connection: ChannelAgentConnectionConfig;
    revision: string;
    message: ChannelInboundMessage;
    delivery: ChannelDelivery;
    threadKey: string;
    receiptKey: string;
    botSender: boolean;
    guardConversation: string;
    /** Set when this channel has Bots or a group conversation. */
    room: RoomRoute | undefined;
    resumeNote: boolean;
  }
  /** False (and a receipt is kept) when the bot-loop guard drops this message. */
  function botGuardAdmits(
    connection: ChannelAgentConnectionConfig,
    message: ChannelInboundMessage,
    receiptKey: string,
    guardConversation: string,
    botSender: boolean,
  ): boolean {
    const verdict = botGuard.admit({
      conversation: guardConversation,
      sender: message.userId,
      text: message.text,
      isBot: botSender,
    });
    if (verdict.allowed) return true;
    // A receipt keeps a redelivery of the dropped message from being judged again.
    state.receipts[receiptKey] = {
      at: now(),
      phase: "denied",
      connectionId: connection.connectionId,
    };
    save();
    deps.onDiagnostic?.("CHANNEL_BOT_LOOP_GUARDED");
    return false;
  }
  async function stopActiveRun(threadKey: string, receiptKey: string, userId: string) {
    const run = active.get(threadKey);
    // In a group conversation, one person cannot stop another's turn.
    if (run?.conversation && run.userId === userId) {
      run.stopped = true;
      run.controller.abort();
      await deps.execution.cancel(run.conversation, run.eventId);
    }
    state.receipts[receiptKey].phase = "completed";
    save();
  }
  function streamTo(run: ActiveRun, room: TurnContext["room"]) {
    const { progress } = run;
    if (!progress || room) return undefined;
    return (text: string) =>
      // The unfinished last word is held back so half a secret is never shown.
      progress.update(() => safeChannelText(redactForArchive(text.replace(/\S+$/u, ""))));
  }
  /** The Stop control of one running turn; its author was checked by the transport. */
  async function stopTurn(run: ActiveRun) {
    run.stopped = true;
    run.controller.abort();
    if (run.conversation)
      await deps.execution
        .cancel(run.conversation, run.eventId)
        .catch(() => deps.onDiagnostic?.("CHANNEL_STOP_UNCONFIRMED"));
  }
  /** `/new` and `/status`: answered by the host, never given to an agent. */
  async function handleConversationCommand(
    command: string,
    connection: ChannelAgentConnectionConfig,
    delivery: ChannelDelivery,
    address: { threadKey: string; receiptKey: string; shared: boolean },
  ) {
    const { threadKey, receiptKey, shared } = address;
    state.receipts[receiptKey] = {
      at: now(),
      phase: "completed",
      connectionId: connection.connectionId,
    };
    const busy = active.has(threadKey) || tails.has(threadKey);
    let text: string;
    if (command === "status") {
      let mode = connection.mode === "project" ? "Project work" : "General chat";
      if (connection.bot) mode = "Bot conversation";
      text = [
        "Amble is connected.",
        `Mode: ${mode}`,
        `Agent: ${connection.provider}`,
        `Conversation: ${state.conversations[threadKey] ? "started" : "none yet"}`,
        `Now: ${busy ? "working" : "idle"}`,
      ].join("\n");
    } else if (connection.bot || shared) text = NEW_CONVERSATION_UNAVAILABLE;
    else if (busy) text = NEW_CONVERSATION_BUSY;
    else {
      // The counter is written first: a crash in between leaves the old conversation in place.
      generations[threadKey] = (generations[threadKey] ?? 0) + 1;
      writePrivateFileAtomicSync(generationsFile, `${JSON.stringify(generations)}\n`);
      delete state.conversations[threadKey];
      takeResumeNote(threadKey, receiptKey);
      text = NEW_CONVERSATION_NOTICE;
    }
    save();
    await delivery
      .reply(text, AbortSignal.timeout(5_000))
      .catch(() => deps.onDiagnostic?.("CHANNEL_COMMAND_REPLY_FAILED"));
  }
  /** Runs the agent for one turn. Prompts live only for this turn and only for its author. */
  async function runAgent(turn: TurnContext, run: ActiveRun, conversation: ChannelConversation) {
    const { connection, revision, message, delivery, resumeNote, room } = turn;
    const { controller } = run;
    const prompts = deps.prompts;
    const endPrompts =
      // ADR-0350: never for a Bot, whose approvals and codes are answered only in Amble.
      prompts && !connection.bot && !room && delivery.prompts && isPromptPlatform(message.platform)
        ? prompts.beginTurn({
            agentId: conversation.agentId,
            platform: message.platform,
            userId: message.userId,
            channelId: message.channelId,
            surface: delivery.prompts,
            signal: controller.signal,
            authorStillAllowed: () => live(connection, revision, message),
            requesterIsBot: senderListed(
              connection.platform,
              connection.botUserIds ?? [],
              message.userId,
            ),
            ...(connection.approverUserIds?.length
              ? { approverUserIds: connection.approverUserIds }
              : {}),
          })
        : undefined;
    const agentId = conversation.agentId;
    // Standing intents match only an admitted, still-allowed person's message, before the reply.
    // One person's standing intents never enter a channel conversation.
    const intents = room
      ? undefined
      : await deps.standingIntents
          ?.beginTurn({ agentId, connection, message, botSender: turn.botSender })
          .catch(() => undefined);
    try {
      let withIntents = intents?.context
        ? { ...message, text: `${intents.context}\n\n${message.text}` }
        : message;
      if (room)
        withIntents = {
          ...message,
          text: roomPrompt({
            text: message.text,
            bot: room.bot,
            sender: room.shared
              ? { platform: message.platform, userId: message.userId }
              : undefined,
          }),
        };
      return await deps.execution.run(
        connection,
        resumeNote
          ? {
              ...withIntents,
              text: `${RESUME_RECOVERY_NOTE}

${withIntents.text}`,
            }
          : withIntents,
        conversation,
        controller.signal,
        () => assertLive(connection, revision, message, controller.signal),
        endPrompts && prompts
          ? {
              requestApproval: (input) =>
                prompts.requestApproval({ agentId, ...input, signal: controller.signal }),
            }
          : undefined,
        // A room's answer is labelled when complete, so only a plain conversation streams.
        streamTo(run, room),
      );
    } finally {
      endPrompts?.();
      intents?.end();
    }
  }
  async function performTurn(
    turn: TurnContext,
    run: ActiveRun,
    receipt: State["receipts"][string],
  ) {
    const { connection, revision, message, delivery, threadKey, botSender, guardConversation } =
      turn;
    const { controller } = run;
    if (interrupting) {
      // Queued behind a turn that was cut short: never started, so say so and stop.
      run.interrupted = true;
      controller.abort();
      throw new Error("CHANNEL_INTERRUPTED");
    }
    assertLive(connection, revision, message, controller.signal);
    if (!(await deps.execution.authorize(connection, message, run.conversation)))
      throw new Error("CHANNEL_SCOPE_DENIED");
    assertLive(connection, revision, message, controller.signal);
    receipt.phase = "running";
    save();
    run.progress = delivery.progress?.(() => stopTurn(run));
    if (!run.conversation) {
      const generation = generations[threadKey];
      run.conversation = await deps.execution.create(
        connection,
        message,
        generation ? `${threadKey}:${generation}` : threadKey,
        controller.signal,
      );
      assertLive(connection, revision, message, controller.signal);
      state.conversations[threadKey] = run.conversation;
      receipt.conversation = run.conversation;
      save();
    }
    if (!turn.room?.shared)
      await deps.senderSchedules?.conversation(run.conversation.agentId, message);
    const result = await runAgent(turn, run, run.conversation);
    assertLive(connection, revision, message, controller.signal);
    if (!(await deps.execution.authorize(connection, message, run.conversation)))
      throw new Error("CHANNEL_SCOPE_DENIED");
    assertLive(connection, revision, message, controller.signal);
    // Persist uncertainty BEFORE sending: a lost response never re-sends it.
    receipt.phase = "unknown";
    receipt.replying = true;
    delete receipt.input;
    save();
    const answer = turn.room?.bot ? botReply(turn.room.bot.name, result.text) : result.text;
    await delivery.reply(safeChannelText(answer), controller.signal);
    roomBudget.record(hash([message.platform, message.workspaceId, message.channelId]));
    if (botSender) botGuard.noteReply(guardConversation, message.userId);
    receipt.phase = "completed";
    save();
  }
  async function failTurn(turn: TurnContext, run: ActiveRun, receipt: State["receipts"][string]) {
    const { connection, revision, message, delivery } = turn;
    receipt.phase =
      run.controller.signal.aborted || !live(connection, revision, message)
        ? "canceled"
        : "unknown";
    if (run.interrupted) receipt.resume = "restart_timeout";
    else delete receipt.input;
    save();
    if (run.interrupted) {
      deps.onDiagnostic?.("CHANNEL_TURN_INTERRUPTED");
      await sendInterruptedNotice(delivery);
    } else deps.onDiagnostic?.("CHANNEL_TURN_REQUIRES_REVIEW");
  }
  /** Only General chat in a group; direct messages, projects and Bot targets are unchanged. */
  function roomRoute(
    connection: ChannelAgentConnectionConfig,
    message: ChannelInboundMessage,
  ): RoomRoute | undefined {
    if (connection.mode !== "chat" || connection.bot || message.chatKind === "dm") return undefined;
    const room = rooms.peek({
      surface: "chat",
      connectionId: connection.connectionId,
      channelId: message.channelId,
    });
    if (!room) return undefined;
    const fallback = room.bots.find(({ name }) => name === room.defaultBot);
    return { bot: namedBot(message.text, room.bots) ?? fallback, shared: room.shared };
  }
  async function setRoom(
    surface: ChannelRoomSurface,
    connectionId: string,
    channelId: string,
    value: ChannelRoom | null | undefined,
  ): Promise<ChannelRoom | null> {
    const address = { surface, connectionId, channelId };
    if (value === undefined) return rooms.get(address);
    if (value !== null) {
      checkChannelRoom(surface, value);
      if (surface === "chat") {
        const config = binding(connectionId)?.config;
        if (
          !config ||
          config.mode !== "chat" ||
          config.bot ||
          !config.allowedChannelIds.includes(channelId)
        )
          throw new ChannelRoomError("CHANNEL_ROOM_CHANNEL");
      }
    }
    return rooms.set(address, value);
  }
  async function executeTurn(turn: TurnContext) {
    const { connection, message, threadKey, receiptKey } = turn;
    const run: ActiveRun = {
      connectionId: connection.connectionId,
      controller: new AbortController(),
      eventId: message.eventId,
      userId: message.userId,
      conversation: state.conversations[threadKey] as ChannelConversation | undefined,
    };
    active.set(threadKey, run);
    const receipt = state.receipts[receiptKey];
    try {
      await performTurn(turn, run, receipt);
    } catch {
      await failTurn(turn, run, receipt);
    } finally {
      await run.progress?.end(run.stopped ? STOPPED_NOTICE : undefined);
      active.delete(threadKey);
      queued--;
    }
    return undefined;
  }
  function parseMessage(delivery: ChannelDelivery) {
    const parsed = MessageSchema.safeParse(delivery.message);
    if (!parsed.success) throw new Error("CHANNEL_MESSAGE_INVALID");
    return parsed.data;
  }
  /** Still current and neither too old nor too far in the future. */
  function acceptable(
    connection: ChannelAgentConnectionConfig,
    revision: string,
    message: ChannelInboundMessage,
  ) {
    const age = now() - Date.parse(message.occurredAt);
    return live(connection, revision, message) && !(age > 600_000 || age < -60_000);
  }
  const conversationCommand = (message: ChannelInboundMessage) =>
    message.platform === "telegram"
      ? TELEGRAM_CONVERSATION_COMMAND.exec(message.text.trim())?.[1]?.toLowerCase()
      : undefined;
  async function holdOrRefuse(
    connection: ChannelAgentConnectionConfig,
    message: ChannelInboundMessage,
    delivery: ChannelDelivery,
  ) {
    // A command is never held: replayed later it would reach the agent as text.
    if (!conversationCommand(message) && (await holdForRestart(connection, message, delivery)))
      return;
    await refuseDraining(connection, message, delivery);
  }
  /** True for a redelivery; throws when the queue is full. */
  function alreadyReceived(receiptKey: string) {
    if (state.receipts[receiptKey]) return true;
    if (queued >= 100) throw new Error("CHANNEL_QUEUE_FULL");
    return false;
  }
  /** `/new` must work even when the old conversation can no longer be used. */
  const boundTo = (threadKey: string, command: string | undefined) =>
    command === "new" ? undefined : state.conversations[threadKey];
  /** What a restart may resume from. A file is never stored, so neither is its caption. */
  const keptText = (message: ChannelInboundMessage, isStop: boolean) =>
    isStop || message.files?.length ? undefined : storable(message.text);
  async function handle(
    connection: ChannelAgentConnectionConfig,
    revision: string,
    delivery: ChannelDelivery,
  ) {
    const message = parseMessage(delivery);
    if (!acceptable(connection, revision, message)) return;
    // A stop is always honored, but new work is refused before anything is committed
    // so a restart never leaves a half-admitted turn. The sender is told, not left silent.
    const isStop = /^\/?stop$/iu.test(message.text.trim());
    // `/restart` is a command only where an owner is configured; elsewhere it is ordinary text.
    const isRestart =
      RESTART_COMMAND.test(message.text.trim()) && restartVerdict(connection, message) !== "off";
    const command = conversationCommand(message);
    if (draining && !isStop && !isRestart) {
      await holdOrRefuse(connection, message, delivery);
      return;
    }
    const room = roomRoute(connection, message);
    // The group marker stays out of storage and changes only who the conversation belongs to.
    const routed = room?.shared ? { ...message, sharedRoom: true } : message;
    const threadKey = hash([
      connection.connectionId,
      revision,
      message.platform,
      message.workspaceId,
      message.channelId,
      message.threadId,
      ...(room?.shared ? ["shared"] : [message.userId]),
    ]);
    const receiptKey = hash([
      connection.connectionId,
      message.platform,
      message.workspaceId,
      message.channelId,
      message.eventId,
    ]);
    if (alreadyReceived(receiptKey)) return;
    if (!(await deps.execution.authorize(connection, routed, boundTo(threadKey, command)))) return;
    if (!live(connection, revision, message)) return;
    // Recheck after authorization awaits to prevent simultaneous redeliveries.
    if (alreadyReceived(receiptKey)) return;
    if (isRestart) {
      await handleRestartCommand(connection, message, delivery, receiptKey);
      return;
    }
    // Another bot, marked by the owner, must not be able to keep two bots talking forever.
    const botSender = !!connection.botUserIds?.includes(message.userId);
    const guardConversation = hash([connection.connectionId, message.channelId, message.threadId]);
    // In a configured channel another bot is never answered, so Bots cannot set each other off.
    if (botSender && room) return;
    if (!isStop && !botGuardAdmits(connection, message, receiptKey, guardConversation, botSender))
      return;
    // A burst or a bot pair that survived the chain guard is still bounded per room. This only
    // adds a refusal; no platform-specific behaviour or allow-list changes.
    const roomKey = hash([message.platform, message.workspaceId, message.channelId]);
    if (!isStop && !roomBudget.admits(roomKey)) {
      state.receipts[receiptKey] = {
        at: now(),
        phase: "denied",
        connectionId: connection.connectionId,
      };
      save();
      deps.onDiagnostic?.("CHANNEL_ROOM_REPLY_BUDGET");
      return;
    }
    if (command) {
      await handleConversationCommand(command, connection, delivery, {
        threadKey,
        receiptKey,
        shared: !!room?.shared,
      });
      return;
    }
    const kept = keptText(message, isStop);
    state.receipts[receiptKey] = {
      at: now(),
      phase: "admitted",
      connectionId: connection.connectionId,
      threadKey,
      ...(kept ? { input: { text: kept, address: addressOf(message) } } : {}),
    };
    const resumeNote = isStop ? false : takeResumeNote(threadKey, receiptKey);
    save();
    if (isStop) {
      await stopActiveRun(threadKey, receiptKey, message.userId);
      return;
    }
    if (deps.onAdmittedMessage) {
      Promise.resolve(deps.onAdmittedMessage(message)).catch(() => undefined);
    }
    queued++;
    const previous = tails.get(threadKey) ?? Promise.resolve();
    const execute = () =>
      executeTurn({
        connection,
        revision,
        message: routed,
        delivery,
        threadKey,
        receiptKey,
        room,
        botSender,
        guardConversation,
        resumeNote,
      });
    const task = previous.catch(() => undefined).then(execute);
    tails.set(threadKey, task);
    pending.add(task);
    void task
      .finally(() => {
        pending.delete(task);
        if (tails.get(threadKey) === task) tails.delete(threadKey);
      })
      .catch(() => undefined);
    // SDK polling/webhooks acknowledge only after durable admission, without
    // keeping the provider callback open during model execution.
  }
  async function launch(
    entry: State["connections"][number],
    admission?: ChannelManagementAdmission,
  ) {
    if (!entry.config.enabled || disposed || !started) return;
    const assertCurrent = () => {
      admission?.assertCurrent();
      if (disposed || binding(entry.config.connectionId)?.revision !== entry.revision)
        throw new Error("CHANNEL_GRANT_REVOKED");
    };
    assertCurrent();
    const controller = new AbortController();
    const transport = deps.transportFactory({
      connection: entry.config,
      directory: path.join(
        deps.directory,
        "platforms",
        hash([entry.config.connectionId, botIdentity(entry.config)]),
      ),
      signal: controller.signal,
      onMessage: (delivery) => handle(entry.config, entry.revision, delivery),
      pairing: {
        request: (sender) => requestPairing(entry, sender),
        ignored: (sender) => void warnOwnerOfUnknownSender(entry, sender),
      },
      ...(deps.prompts ? { prompts: deps.prompts } : {}),
      ...(deps.onDiagnostic ? { onDiagnostic: deps.onDiagnostic } : {}),
    });
    // Provider discovery must not block host startup or management responses.
    // The transport's status remains starting until its own readiness checks finish.
    // Invoke start at the checked handoff, without an unchecked deferred task.
    try {
      assertCurrent();
      transports.set(entry.config.connectionId, {
        revision: entry.revision,
        controller,
        transport,
      });
      void transport.start().catch(() => deps.onDiagnostic?.("CHANNEL_TRANSPORT_START_FAILED"));
    } catch (error) {
      if (transports.get(entry.config.connectionId)?.transport === transport)
        transports.delete(entry.config.connectionId);
      controller.abort();
      void transport.stop().catch(() => undefined);
      throw error;
    }
  }
  function serialized<T>(operation: () => Promise<T>) {
    const next = configured.then(operation);
    configured = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
  /**
   * An unknown sender wrote to a bot in `pairing` mode. Metadata only: the text was never read. Only a
   * freshly issued code produces a reply; every other outcome is silent so a stranger learns nothing
   * and a flood cannot make the bot talk.
   */
  async function requestPairing(
    entry: State["connections"][number],
    sender: { userId: string; channelId: string },
  ): Promise<string | undefined> {
    const current = binding(entry.config.connectionId);
    if (
      disposed ||
      !current ||
      current.revision !== entry.revision ||
      !current.config.enabled ||
      current.config.dmPolicy !== "pairing" ||
      !opaqueId.safeParse(sender.userId).success
    )
      return undefined;
    const result = pairing.request(current.config.connectionId, sender.userId);
    if (result.kind === "issued") {
      deps.onDiagnostic?.("CHANNEL_PAIRING_CODE_ISSUED");
      return pairingIssuedText(result.code);
    }
    deps.onDiagnostic?.(PAIRING_REFUSAL_DIAGNOSTIC[result.kind]);
    return undefined;
  }
  /**
   * A direct message from someone not on the list is dropped without
   * a word to them, and the owner hears once per sender per host process in a home channel of the
   * same connection (never the stranger's own chat). Metadata only. Under `pairing` the stranger is
   * offered a code instead, so nothing is reported here.
   */
  async function warnOwnerOfUnknownSender(
    entry: State["connections"][number],
    sender: { userId: string; channelId: string },
  ) {
    const current = binding(entry.config.connectionId);
    if (
      disposed ||
      !current ||
      current.revision !== entry.revision ||
      !current.config.enabled ||
      !opaqueId.safeParse(sender.userId).success ||
      !opaqueId.safeParse(sender.channelId).success
    )
      return;
    const config = current.config;
    // Only a sender who is not on the list (`allowlist` and `disabled` both "ignore"). A
    // listed person in an unlisted chat is the owner's own choice; pairing answers strangers itself.
    if (
      config.dmPolicy === "pairing" ||
      senderListed(config.platform, config.allowedUserIds, sender.userId)
    )
      return;
    deps.onDiagnostic?.("CHANNEL_UNKNOWN_SENDER_IGNORED");
    if (!unknownSenders.firstTime(config.connectionId, sender.userId)) return;
    const transport = transports.get(config.connectionId);
    if (transport?.revision !== entry.revision || !transport.transport.notify) return;
    const home = homeTargets(config).find(({ target }) =>
      // WhatsApp Cloud addresses the person (every chat shares the business number).
      target.userId === undefined
        ? target.channelId !== sender.channelId
        : target.userId !== sender.userId,
    );
    if (!home) return;
    try {
      await transport.transport.notify(
        home.target,
        unknownSenderNotice(config.platform, sender.userId),
        AbortSignal.timeout(10_000),
      );
      deps.onDiagnostic?.("CHANNEL_UNKNOWN_SENDER_NOTICE_SENT");
    } catch {
      deps.onDiagnostic?.("CHANNEL_UNKNOWN_SENDER_NOTICE_FAILED");
    }
  }
  /** The orderly stop leaves a marker so the next start knows this was a planned restart. */
  function writeRestartMarker() {
    try {
      // An existing marker stays (it records which notices were already delivered).
      createPrivateFileAtomicSync(
        markerFile,
        `${JSON.stringify({ at: now(), delivered: [] })}
`,
      );
    } catch {
      deps.onDiagnostic?.("CHANNEL_RESTART_MARKER_FAILED");
    }
  }
  /** WhatsApp Cloud and SMS address the person through the business number. */
  const personChannelId = (config: ChannelAgentConnectionConfig, id: string) => {
    if (config.credentials.platform === "whatsapp-cloud") return config.credentials.phoneNumberId;
    if (config.credentials.platform === "sms") return config.credentials.phoneNumber;
    return id;
  };
  const homeTargets = (config: ChannelAgentConnectionConfig) =>
    (config.homeChannelIds ?? []).map((id) => ({
      key: `${config.connectionId} ${id}`,
      target:
        config.platform === "whatsapp-cloud" || config.platform === "sms"
          ? { channelId: personChannelId(config, id), userId: id }
          : { channelId: id },
    }));
  interface RestartMarker {
    at: number;
    delivered: string[];
  }
  async function readRestartMarker(): Promise<RestartMarker | undefined> {
    try {
      const record = JSON.parse(await readFile(markerFile, "utf8")) as {
        at?: unknown;
        delivered?: unknown;
      };
      if (typeof record.at !== "number") return undefined;
      return {
        at: record.at,
        delivered: Array.isArray(record.delivered)
          ? record.delivered.filter((item): item is string => typeof item === "string")
          : [],
      };
    } catch {
      // An unreadable marker is no marker.
      return undefined;
    }
  }
  /** Home channels still owed an online notice after a planned restart. */
  function oweHomeNotices(marker: RestartMarker) {
    for (const entry of state.connections)
      if (entry.config.enabled)
        for (const { key } of homeTargets(entry.config))
          if (!marker.delivered.includes(key)) owedNotices.add(key);
  }
  /**
   * Before transports start: turns a restart cut short become held "resume" entries
   * (auto-resume) unless the restart-loop guard trips, and a fresh planned-restart marker decides
   * which home channels are owed an online notice.
   */
  async function prepareRestart() {
    let marker = await readRestartMarker();
    if (marker && now() - marker.at > RESTART_MARKER_FRESHNESS_MS) {
      await rm(markerFile, { force: true });
      marker = undefined;
    }
    const resumable = Object.entries(state.receipts).filter(
      ([, receipt]) =>
        receipt.resume &&
        receipt.input &&
        !receipt.replying &&
        now() - receipt.at <= RESUME_FRESHNESS_MS,
    );
    if (marker || resumable.length > 0) {
      restartLoopTripped = await restartLoopGuard.checkAndRecord();
      if (restartLoopTripped) deps.onDiagnostic?.("CHANNEL_RESTART_LOOP_GUARDED");
    }
    // Tripped: the turn stays resume-pending and continues on the next real user message.
    // Otherwise it is resumed once its connection is online and can notify (afterRestart).
    for (const [key, receipt] of resumable)
      if (restartLoopTripped) delete receipt.input;
      else resumeCandidates.add(key);
    if (!marker) return;
    if (!restartLoopTripped) oweHomeNotices(marker);
    if (restartLoopTripped || owedNotices.size === 0) await rm(markerFile, { force: true });
  }
  async function whenOnline(entry: State["connections"][number]) {
    const pollMs = deps.restartPollMs ?? 250;
    for (let waited = 0; waited < 120_000 && !isDisposed(); waited += pollMs) {
      const current = transports.get(entry.config.connectionId);
      if (binding(entry.config.connectionId)?.revision !== entry.revision || !current) return;
      if (current.transport.status().state === "online") return current.transport;
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
    return undefined;
  }
  /** Tells the chat that sent `/restart` that the host is back; the marker goes once it is sent. */
  async function answerRequester(
    config: ChannelAgentConnectionConfig,
    notify: NonNullable<ChannelTransport["notify"]>,
  ) {
    const requester = requesterOwed;
    if (!requester || requester.connectionId !== config.connectionId) return;
    requesterOwed = undefined;
    try {
      await notify(
        {
          channelId: requester.channelId,
          threadId: requester.threadId,
          ...(config.platform === "whatsapp-cloud" || config.platform === "sms"
            ? { userId: requester.userId }
            : {}),
        },
        RESTART_BACK,
        AbortSignal.timeout(10_000),
      );
      deps.onDiagnostic?.("CHANNEL_RESTART_COMPLETE_SENT");
    } catch {
      deps.onDiagnostic?.("CHANNEL_RESTART_COMPLETE_FAILED");
    }
    await requesters.clear();
  }
  const hasRestartWork = (entry: State["connections"][number]) => {
    const id = entry.config.connectionId;
    return (
      [...resumeCandidates].some((key) => state.receipts[key]?.connectionId === id) ||
      (state.held ?? []).some((item) => item.connectionId === id) ||
      homeTargets(entry.config).some(({ key }) => owedNotices.has(key)) ||
      requesterOwed?.connectionId === id
    );
  };
  /** Interrupted turns of this connection become held "resume" entries once it can notify. */
  function holdResumes(connectionId: string, transport: ChannelTransport | undefined) {
    for (const key of resumeCandidates) {
      const receipt = state.receipts[key];
      if (receipt?.connectionId !== connectionId) continue;
      resumeCandidates.delete(key);
      if (transport?.notify && receipt.input && (state.held ?? []).length < 100) {
        (state.held ??= []).push({
          kind: "resume",
          eventId: key.slice(0, 480),
          connectionId: receipt.connectionId,
          text: receipt.input.text,
          address: receipt.input.address,
          at: now(),
        });
        delete receipt.resume;
      }
      // Without a way to message the chat, the next user message carries the recovery note.
      delete receipt.input;
    }
  }
  async function sendOnlineNotices(
    config: ChannelAgentConnectionConfig,
    notify: NonNullable<ChannelTransport["notify"]>,
  ) {
    for (const { key, target } of homeTargets(config)) {
      if (!owedNotices.has(key)) continue;
      try {
        await notify(target, ONLINE_NOTICE, AbortSignal.timeout(10_000));
        owedNotices.delete(key);
        deps.onDiagnostic?.("CHANNEL_RESTART_NOTICE_SENT");
        await recordNoticeDelivered(key);
      } catch {
        deps.onDiagnostic?.("CHANNEL_RESTART_NOTICE_FAILED");
      }
    }
  }
  /** Removes the next held message of this connection before it runs: at most once. */
  function takeHeld(entry: State["connections"][number]) {
    const held = state.held ?? [];
    const index = held.findIndex((item) => item.connectionId === entry.config.connectionId);
    if (index < 0 || disposed) return undefined;
    const item = held[index]!;
    held.splice(index, 1);
    try {
      save();
    } catch {
      return undefined;
    }
    const current = binding(entry.config.connectionId);
    if (!current || current.revision !== entry.revision || !current.config.enabled)
      return undefined;
    return item;
  }
  async function replayHeld(
    entry: State["connections"][number],
    item: NonNullable<State["held"]>[number],
    transport: ChannelTransport,
  ) {
    const address = item.address;
    const text =
      item.kind === "resume"
        ? `${RESUME_RECOVERY_NOTE}

${item.text}`
        : item.text;
    try {
      await handle(entry.config, entry.revision, {
        message: {
          ...address,
          eventId: `held-${item.eventId}`.slice(0, 500),
          text,
          occurredAt: new Date(now()).toISOString(),
        },
        reply: (reply, replySignal) =>
          transport.notify!(
            {
              channelId: address.channelId,
              threadId: address.threadId,
              ...(address.platform === "whatsapp-cloud" || address.platform === "sms"
                ? { userId: address.userId }
                : {}),
            },
            reply,
            replySignal,
          ),
      });
      if (item.kind === "resume") deps.onDiagnostic?.("CHANNEL_TURN_AUTO_RESUMED");
    } catch {
      deps.onDiagnostic?.("CHANNEL_HELD_REPLAY_FAILED");
    }
  }
  /** Once a restarted connection is online: the home-channel notice, then held messages in order. */
  async function afterRestart(entry: State["connections"][number]) {
    if (!hasRestartWork(entry) || !entry.config.enabled) return;
    const transport = await whenOnline(entry);
    holdResumes(entry.config.connectionId, transport);
    try {
      save();
    } catch {
      return;
    }
    if (!transport?.notify) return;
    await answerRequester(entry.config, transport.notify.bind(transport));
    await sendOnlineNotices(entry.config, transport.notify.bind(transport));
    for (;;) {
      const item = takeHeld(entry);
      if (!item) return;
      await replayHeld(entry, item, transport);
      await Promise.allSettled(pending);
    }
  }
  /** Marker updates run one at a time so concurrent connections cannot lose each other's entry. */
  let markerUpdates: Promise<void> = Promise.resolve();
  function recordNoticeDelivered(key: string) {
    const update = markerUpdates.then(() => updateMarkerDelivered(key));
    markerUpdates = update;
    return update;
  }
  async function updateMarkerDelivered(key: string) {
    try {
      if (owedNotices.size === 0) {
        await rm(markerFile, { force: true });
        return;
      }
      const marker = JSON.parse(await readFile(markerFile, "utf8")) as {
        at: number;
        delivered?: string[];
      };
      await writePrivateFileAtomic(
        markerFile,
        `${JSON.stringify({ at: marker.at, delivered: [...(marker.delivered ?? []), key] })}
`,
      );
    } catch {
      deps.onDiagnostic?.("CHANNEL_RESTART_MARKER_FAILED");
    }
  }
  const list = async (): Promise<ChannelAgentConnectionStatus[]> =>
    state.connections.map(({ config }) => {
      const { credentials: _, ...publicConfig } = config;
      return {
        ...publicConfig,
        ...(config.dmPolicy === "pairing"
          ? { pendingPairingCount: pairing.count(config.connectionId) }
          : {}),
        ...(config.enabled
          ? (transports.get(config.connectionId)?.transport.status() ?? {
              state: "setup_required" as const,
            })
          : { state: "disabled" as const }),
      };
    });
  const management = (connectionId: string, admission: ChannelManagementAdmission) => {
    admission.assertCurrent();
    let revision = binding(connectionId)?.revision;
    const assertCurrent = () => {
      admission.assertCurrent();
      if (disposed) throw new Error("CHANNEL_SERVICE_DISPOSED");
      if (binding(connectionId)?.revision !== revision)
        throw new Error("CHANNEL_CONNECTION_CHANGED");
    };
    return {
      assertCurrent,
      committed: () => {
        revision = binding(connectionId)?.revision;
      },
    };
  };
  const api = {
    /** Owner-only: reads (value absent), removes (null) or replaces a channel's Bots. */
    room: setRoom,
    list,
    configure(input: ChannelAgentConnectionConfig, admission: ChannelManagementAdmission) {
      admission.assertCurrent();
      const config = ChannelAgentConnectionConfigSchema.parse(input);
      const operation = management(config.connectionId, admission);
      return serialized(async () => {
        operation.assertCurrent();
        if (config.enabled) {
          const allowed = await deps.execution.authorize(config);
          operation.assertCurrent();
          if (!allowed) throw new Error("CHANNEL_SCOPE_DENIED");
        }
        const previous = binding(config.connectionId);
        if (previous && hash(previous.config) === hash(config)) {
          if (
            config.enabled &&
            transports.get(config.connectionId)?.transport.status().state === "failed"
          ) {
            operation.assertCurrent();
            await stop(config.connectionId);
            operation.assertCurrent();
            await launch(previous, operation);
            operation.assertCurrent();
          }
          return (await list()).find((entry) => entry.connectionId === config.connectionId)!;
        }
        if (previous && previous.config.platform !== config.platform)
          throw new Error("CHANNEL_BINDING_IMMUTABLE");
        if (!previous && state.connections.length >= 100)
          throw new Error("CHANNEL_CONNECTION_CAPACITY");
        if (
          config.enabled &&
          state.connections.some(
            (entry) =>
              entry.config.connectionId !== config.connectionId &&
              entry.config.enabled &&
              botIdentity(entry.config) === botIdentity(config),
          )
        )
          throw new Error("CHANNEL_BOT_ALREADY_CONNECTED");
        const entry = { revision: randomUUID(), config };
        // New revision invalidates old incoming/outgoing work before teardown.
        operation.assertCurrent();
        state.connections = [
          ...state.connections.filter((saved) => saved.config.connectionId !== config.connectionId),
          entry,
        ];
        save();
        operation.committed();
        operation.assertCurrent();
        await stop(config.connectionId);
        if (previous) await deps.senderSchedules?.changed(previous.config, config);
        operation.assertCurrent();
        await launch(entry, operation);
        operation.assertCurrent();
        return (await list()).find((saved) => saved.connectionId === config.connectionId)!;
      });
    },
    remove(connectionId: string, admission: ChannelManagementAdmission) {
      const operation = management(connectionId, admission);
      return serialized(async () => {
        operation.assertCurrent();
        const removed = state.connections.find(
          (entry) => entry.config.connectionId === connectionId,
        );
        state.connections = state.connections.filter(
          (entry) => entry.config.connectionId !== connectionId,
        );
        save();
        pairing.forget(connectionId);
        unknownSenders.forget(connectionId);
        operation.committed();
        operation.assertCurrent();
        await stop(connectionId);
        if (removed) await deps.senderSchedules?.changed(removed.config, null);
        operation.assertCurrent();
      });
    },
    /** Pending pairing requests for the owner's screen: who asked and when, never a code. */
    pairingList(connectionId: string, admission: ChannelManagementAdmission) {
      admission.assertCurrent();
      if (!binding(connectionId)) throw new Error("CHANNEL_CONNECTION_NOT_FOUND");
      return pairing.list(connectionId);
    },
    pairingClear(connectionId: string, admission: ChannelManagementAdmission) {
      admission.assertCurrent();
      if (!binding(connectionId)) throw new Error("CHANNEL_CONNECTION_NOT_FOUND");
      deps.onDiagnostic?.("CHANNEL_PAIRING_CLEARED");
      return pairing.clear(connectionId);
    },
    /**
     * The owner typed the code the person read out. A right code adds that sender to the approved
     * list through the same reviewed `configure` path as any other change.
     */
    async pairingApprove(
      connectionId: string,
      code: string,
      admission: ChannelManagementAdmission,
    ): Promise<
      | { outcome: "approved"; userId: string }
      | { outcome: "invalid" | "expired" | "full" }
      | { outcome: "locked"; lockedUntil: number }
    > {
      admission.assertCurrent();
      const current = binding(connectionId);
      if (!current) throw new Error("CHANNEL_CONNECTION_NOT_FOUND");
      // Check room first so a code is not consumed by an approval that cannot be recorded.
      if (current.config.allowedUserIds.length >= 100) {
        deps.onDiagnostic?.("CHANNEL_PAIRING_LIST_FULL");
        return { outcome: "full" };
      }
      const result = pairing.approve(connectionId, code);
      if (result.outcome !== "approved") {
        deps.onDiagnostic?.(
          result.outcome === "locked" ? "CHANNEL_PAIRING_LOCKED" : "CHANNEL_PAIRING_CODE_INVALID",
        );
        return result;
      }
      const allowedUserIds = current.config.allowedUserIds.includes(result.userId)
        ? current.config.allowedUserIds
        : [...current.config.allowedUserIds, result.userId];
      await api.configure({ ...current.config, allowedUserIds }, admission);
      deps.onDiagnostic?.("CHANNEL_PAIRING_APPROVED");
      return result;
    },
    /** Telegram forum topics the bot remembers (ADR-0205). Empty while the bot is not running. */
    topicsList(connectionId: string, admission: ChannelManagementAdmission) {
      admission.assertCurrent();
      if (!binding(connectionId)) throw new Error("CHANNEL_CONNECTION_NOT_FOUND");
      return transports.get(connectionId)?.transport.topics?.list() ?? [];
    },
    /**
     * The owner creates (or reuses by name) or renames a forum topic. Only in a chat this
     * connection already admits: a listed group, or the
     * private chat of a listed person (a Telegram private chat id is the person's id).
     */
    async topicsChange(
      connectionId: string,
      change: { chatId: string; name: string; threadId?: number },
      admission: ChannelManagementAdmission,
    ): Promise<
      | { outcome: "created" | "existing" | "renamed"; threadId: number }
      | { outcome: "failed"; code: string }
    > {
      admission.assertCurrent();
      const current = binding(connectionId);
      if (!current) throw new Error("CHANNEL_CONNECTION_NOT_FOUND");
      const fail = (code: string) => {
        deps.onDiagnostic?.(code);
        return { outcome: "failed" as const, code };
      };
      if (current.config.platform !== "telegram")
        return fail("CHANNEL_TELEGRAM_TOPICS_UNSUPPORTED");
      const { config } = current;
      const admitted =
        config.allowedChannelIds.includes(change.chatId) ||
        (!change.chatId.startsWith("-") && config.allowedUserIds.includes(change.chatId));
      if (!admitted) return fail("CHANNEL_TELEGRAM_TOPIC_CHAT_NOT_ALLOWED");
      const topics = transports.get(connectionId)?.transport.topics;
      if (!config.enabled || !topics) return fail("CHANNEL_PLATFORM_UNAVAILABLE");
      const result =
        change.threadId === undefined
          ? await topics.ensure(change.chatId, change.name)
          : await topics.rename(change.chatId, change.threadId, change.name);
      admission.assertCurrent();
      if (!result.ok) return fail(result.code);
      let outcome: "created" | "existing" | "renamed" = result.created ? "created" : "existing";
      if (change.threadId !== undefined) outcome = "renamed";
      deps.onDiagnostic?.(TOPIC_DIAGNOSTICS[outcome]);
      return { outcome, threadId: result.threadId };
    },
    async start() {
      if (disposed || started) return;
      started = true;
      await pairing.load();
      await rooms.preload();
      await prepareRestart();
      requesterOwed = await requesters.read();
      save();
      for (const entry of state.connections) await launch(entry);
      for (const entry of state.connections) void afterRestart(entry);
    },
    async handleWebhook(connectionId: string, request: Request) {
      const entry = binding(connectionId);
      const transport = transports.get(connectionId);
      if (
        disposed ||
        !entry?.config.enabled ||
        !channelAgentUsesCallback(entry.config) ||
        !transport?.transport.handleWebhook
      )
        return new Response(null, { status: 404 });
      return transport.transport.handleWebhook(request);
    },
    /**
     * Refuse new messages (with a notice) while admitted work and `/stop` continue.
     * Idempotent. Used before an orderly host stop so no turn starts it cannot finish.
     */
    beginDrain() {
      draining = true;
      writeRestartMarker();
    },
    /**
     * After `beginDrain`, fetching transports stop taking new
     * updates (one shared bound), so what arrives from now on waits on the platform for the next
     * start instead of being fetched and held. Replies and notices keep working. Never throws.
     */
    async stopInbound(boundMs = INBOUND_STOP_MS) {
      const stops = [...transports.values()]
        .map(({ transport }) => transport.stopInbound?.bind(transport))
        .filter((stopFn): stopFn is () => Promise<void> => stopFn !== undefined)
        .map((stopInbound) =>
          stopInbound().then(
            () => deps.onDiagnostic?.("CHANNEL_INBOUND_STOPPED"),
            () => deps.onDiagnostic?.("CHANNEL_INBOUND_STOP_FAILED"),
          ),
        );
      if (stops.length === 0) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finished = await Promise.race([
        Promise.allSettled(stops).then(() => true),
        new Promise<false>((resolve) => {
          timer = setTimeout(() => resolve(false), boundMs);
        }),
      ]);
      if (timer) clearTimeout(timer);
      // A fetcher that missed the bound is stopped again by the transport's own stop.
      if (!finished) deps.onDiagnostic?.("CHANNEL_INBOUND_STOP_TIMEOUT");
    },
    /** Units of admitted work, safe to log: counts only, no identifiers or text. */
    activeWork() {
      return { turns: queued, running: active.size };
    },
    /**
     * Resolve true when no admitted work remains; false if the signal aborts first.
     * Never interrupts work. `onWaiting` fires each `warnEveryMs` while work is live.
     */
    async waitForIdle(options: {
      signal?: AbortSignal;
      warnEveryMs?: number;
      pollMs?: number;
      onWaiting?: (work: { turns: number; running: number }) => void;
    }) {
      const warnEvery = options.warnEveryMs ?? 30_000;
      let nextWarn = now() + warnEvery;
      while (hasAdmittedWork()) {
        if (options.signal?.aborted) return false;
        if (now() >= nextWarn) {
          options.onWaiting?.({ turns: queued, running: active.size });
          nextWarn = now() + warnEvery;
        }
        await Promise.race([
          Promise.allSettled(pending),
          new Promise<void>((resolve) => setTimeout(resolve, options.pollMs ?? 100)),
        ]);
      }
      return true;
    },
    /**
     * Last resort of an orderly host stop, after `waitForIdle` gave up: cut every running turn
     * short (the provider is asked to cancel; a bounded wait) and stop starting queued ones.
     * Each cut turn ends with INTERRUPTED_NOTICE to its chat. Returns the number cut short.
     */
    async interruptActive() {
      draining = true;
      interrupting = true;
      const cut = queued;
      const cancellations: Promise<unknown>[] = [];
      for (const run of active.values()) {
        run.interrupted = true;
        run.controller.abort();
        if (run.conversation)
          cancellations.push(
            deps.execution.cancel(run.conversation, run.eventId).catch(() => {
              deps.onDiagnostic?.("CHANNEL_CANCEL_FAILED");
            }),
          );
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          Promise.allSettled(cancellations),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, 1_000);
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
      return cut;
    },
    async dispose() {
      if (disposed) return;
      draining = true;
      disposed = true;
      await Promise.all([...transports.keys()].map(stop));
    },
    /** Tests and graceful owners can await admitted work without provider polling. */
    async idle() {
      await Promise.allSettled(pending);
    },
  };
  return api;
}
