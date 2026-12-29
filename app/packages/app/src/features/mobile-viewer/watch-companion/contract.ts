import { z } from "zod";

// Local iPhone/watch messages, never host RPCs or credentials.
export const WATCH_VERSION = 1;
export const WATCH_MAX_AGENTS = 20;
export const WATCH_MAX_NOTE = 2000;
export const WATCH_MAX_BOTS = 24;
export const WATCH_MAX_BOT_NAME = 40;
export const WATCH_MAX_REPLY = 1200;
export const WATCH_MAX_ASKS = 8;
export const WATCH_MAX_QUICK_ASKS = 6;
export const WATCH_MAX_QUICK_ASK = 200;
export const WATCH_MAX_ROUTINES = 8;
export const WATCH_FRESH_MS = 60_000;
export const WATCH_MAX_BYTES = 48_000;

export const WATCH_ACCENT = /^#[0-9A-Fa-f]{6}$/;

/** 0.2 s of 16 kHz mono PCM16 is 6,400 bytes, 8,536 base64 characters. */
export const WATCH_VOICE_MAX_CHUNKS = 160;
/** Five 0.2 s chunks in one message: a watch that falls behind catches up in one round trip. */
export const WATCH_VOICE_MAX_BYTES = 32_000;
export const WATCH_VOICE_MAX_AUDIO_CHARS = Math.ceil(WATCH_VOICE_MAX_BYTES / 3) * 4;
export const WATCH_VOICE_IDLE_MS = 20_000;
const voiceBase = {
  version: z.literal(1),
  sessionId: z.string().uuid(),
  voiceId: z.string().uuid(),
};

export const WatchRequestSchema = z.discriminatedUnion("action", [
  z.object({ version: z.literal(1), action: z.literal("refresh") }).strict(),
  // One answer to one row of the requests inbox.
  z
    .object({
      version: z.literal(1),
      action: z.literal("answer"),
      sessionId: z.string().uuid(),
      askId: z.string().uuid(),
      messageId: z.string().uuid(),
      decision: z.enum(["allow", "deny"]),
    })
    .strict(),
  // One still picture of a pet Bot the watch does not have yet.
  z
    .object({
      version: z.literal(1),
      action: z.literal("picture"),
      sessionId: z.string().uuid(),
      rev: z.string().regex(/^[0-9a-f]{16}$/),
    })
    .strict(),
  // A Bot's routines, one routine, and Run now. Read only when the Bot is opened.
  z
    .object({
      version: z.literal(1),
      action: z.literal("routines"),
      sessionId: z.string().uuid(),
      botId: z.string().uuid(),
    })
    .strict(),
  z
    .object({
      version: z.literal(1),
      action: z.literal("routine"),
      sessionId: z.string().uuid(),
      botId: z.string().uuid(),
      routineId: z.string().min(1).max(200),
    })
    .strict(),
  z
    .object({
      version: z.literal(1),
      action: z.literal("runRoutine"),
      sessionId: z.string().uuid(),
      botId: z.string().uuid(),
      routineId: z.string().min(1).max(200),
      messageId: z.string().uuid(),
    })
    .strict(),
  // One Bot's own screen. Sent only after a snapshot carried Bots, so an older phone never sees it.
  z
    .object({
      version: z.literal(1),
      action: z.literal("bot"),
      sessionId: z.string().uuid(),
      botId: z.string().uuid(),
    })
    .strict(),
  // Phone-relayed voice note. One recording at a time, strictly ordered, never replayed.
  z.object({ ...voiceBase, action: z.literal("voiceStart"), targetId: z.string().uuid() }).strict(),
  z
    .object({
      ...voiceBase,
      action: z.literal("voiceChunk"),
      seq: z
        .number()
        .int()
        .min(0)
        .max(WATCH_VOICE_MAX_CHUNKS - 1),
      audio: z
        .string()
        .min(4)
        .max(WATCH_VOICE_MAX_AUDIO_CHARS)
        .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    })
    .strict(),
  z
    .object({
      ...voiceBase,
      action: z.literal("voiceFinish"),
      finalSeq: z
        .number()
        .int()
        .min(0)
        .max(WATCH_VOICE_MAX_CHUNKS - 1),
    })
    .strict(),
  z.object({ ...voiceBase, action: z.literal("voiceCancel") }).strict(),
  // One plain tool request, allow once or deny. The watch never sees or picks lasting rules.
  z
    .object({
      version: z.literal(1),
      action: z.literal("respond"),
      sessionId: z.string().uuid(),
      targetId: z.string().uuid(),
      approvalId: z.string().uuid(),
      messageId: z.string().uuid(),
      decision: z.enum(["allow", "deny"]),
    })
    .strict(),
  z
    .object({
      version: z.literal(1),
      action: z.literal("send"),
      sessionId: z.string().uuid(),
      targetId: z.string().uuid(),
      messageId: z.string().uuid(),
      text: z.string().trim().min(1).max(WATCH_MAX_NOTE),
      /** Set only after the person chose to wait for a busy chat. */
      queueIfBusy: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      version: z.literal(1),
      action: z.literal("cancelQueued"),
      sessionId: z.string().uuid(),
      targetId: z.string().uuid(),
      queueId: z.string().uuid(),
    })
    .strict(),
  // Live calls. Audio still uses the phone-relayed voice path; these actions own the call state.
  z
    .object({
      version: z.literal(1),
      action: z.literal("callStart"),
      sessionId: z.string().uuid(),
      targetId: z.string().uuid(),
    })
    .strict(),
  z
    .object({
      version: z.literal(1),
      action: z.literal("callAnswer"),
      sessionId: z.string().uuid(),
      callId: z.string().uuid(),
    })
    .strict(),
  z
    .object({
      version: z.literal(1),
      action: z.literal("callDecline"),
      sessionId: z.string().uuid(),
      callId: z.string().uuid(),
    })
    .strict(),
  z
    .object({
      version: z.literal(1),
      action: z.literal("callEnd"),
      sessionId: z.string().uuid(),
      callId: z.string().uuid(),
    })
    .strict(),
]);

export type WatchRequest = z.infer<typeof WatchRequestSchema>;
export type WatchStatus = "needsInput" | "ready" | "working" | "idle" | "error";
/** A pending tool request the watch may answer. Bounded summary text plus the full command. */
export interface WatchApproval {
  id: string;
  title: string;
  detail: string;
  /** The full command after phone-side redaction, up to WATCH_COMMAND_MAX_CHARS. */
  command?: string;
  /** The phone had to cut the command, so the watch must not allow it. */
  commandTruncated?: boolean;
  /** At least one secret-shaped value was replaced before sending. */
  commandRedacted?: boolean;
}
export interface WatchAgent {
  id: string;
  conversationId: string;
  title: string;
  computer: string;
  project: string;
  status: WatchStatus;
  latestReply: string;
  /** Present only when this exact request is safe to answer from the watch. */
  approval?: WatchApproval;
  /** One reviewed note waiting for this chat to become free. */
  pendingSend?: { id: string; expiresAt: number };
  /** The last queue outcome, shown briefly so a disappearing note is explained. */
  queueResult?: "sent" | "unknown" | "expired" | "cancelled";
}
/** Why a watch control is unavailable. The watch owns the sentence; the phone sends a code. */
export type WatchCapabilityReason =
  | "connection"
  | "permission"
  | "consent"
  | "provider"
  | "plan"
  | "runtime"
  | "background"
  /** Amble on the iPhone may not act right now, so the watch can only read. */
  | "phone"
  | "unavailable";
export interface WatchCapability {
  available: boolean;
  reason?: WatchCapabilityReason;
}
/** How a Bot is drawn. A ball is a palette index with optional custom hex stops. */
export type WatchBotLook =
  | { kind: "orb"; color: number; colors?: string[] }
  /** A pet picture asked for by `rev`; `color` is the ball shown until it arrives. */
  | { kind: "pet"; rev: string; color: number; credit?: string };
export type WatchBotState =
  | "needsYou"
  | "attention"
  | "ready"
  | "working"
  | "idle"
  | "offline"
  | "noChat";
export interface WatchBot {
  /** Opaque, for this session. */
  id: string;
  /** The same Bot across sessions, for pictures and for what the watch keeps. */
  key: string;
  name: string;
  look: WatchBotLook;
  state: WatchBotState;
  waiting: number;
  computer: string;
  /** Where a message goes. Absent without a chat on a connected computer. */
  chat?: WatchBotChat;
}
export interface WatchBotChat {
  targetId: string;
  conversationId: string;
  /** The same waiting note an agent row carries, for a chat that is not in the agent list. */
  pendingSend?: WatchAgent["pendingSend"];
  queueResult?: WatchAgent["queueResult"];
}
/** What is read only when a Bot is opened. */
export interface WatchBotDetail {
  id: string;
  chatTitle: string;
  reply: string;
  updatedAt: number;
}
export type WatchAskKind = "command" | "action" | "access" | "review" | "question";
/** Why Allow is off. The watch owns the sentence. */
export type WatchAskBlock = "lasting" | "sensitive" | "long" | "review" | "question";
/** One row of the requests inbox. */
export interface WatchAsk {
  /** Opaque, for this request. */
  id: string;
  botKey?: string;
  botName: string;
  kind: WatchAskKind;
  title: string;
  summary: string;
  /** After phone-side redaction. */
  command?: string;
  commandTruncated?: boolean;
  commandRedacted?: boolean;
  computer: string;
  project?: string;
  askedAt: number;
  expiresAt?: number;
  allow: boolean;
  deny: boolean;
  blocked?: WatchAskBlock;
}
/** Additive snapshot fields. An older watch ignores them; an older phone omits them. */
export interface WatchCapabilities {
  voiceNotes: WatchCapability;
  approvals: WatchCapability;
  fullCommand: WatchCapability;
  queuedSend: WatchCapability;
  liveCalls: WatchCapability;
}
export interface WatchSnapshot {
  version: 1;
  sessionId: string;
  updatedAt: number;
  expiresAt: number;
  total: number;
  /** The phone's current accent as #RRGGBB. Optional: older watches ignore it. */
  accent?: string;
  /** Capability readiness with reason codes only. Optional for older phones. */
  capabilities?: WatchCapabilities;
  /** The most audio one voice message may carry. Absent from a phone that takes one chunk. */
  voiceBytes?: number;
  /** False when the snapshot was read while Amble on the iPhone was not in front. */
  phoneActive?: boolean;
  /** This iPhone also takes actions then. Absent from an older phone app, which only reads. */
  awayActions?: true;
  /** Absent from an older phone app, and until this iPhone has read its Bots. */
  /** The sentences written on the iPhone for one-tap asking. */
  quickAsks?: string[];
  bots?: WatchBot[];
  /** Bots on the iPhone, which can be more than the list holds. */
  botsTotal?: number;
  /** The requests inbox. Sent with the Bots. */
  requests?: WatchAsk[];
  requestsTotal?: number;
  agents: WatchAgent[];
}
export type WatchCode =
  | "WATCH_INVALID_REQUEST"
  | "WATCH_TARGET_UNAVAILABLE"
  | "WATCH_CONSENT_REQUIRED"
  | "WATCH_BUSY"
  | "WATCH_LIMIT_REACHED"
  | "WATCH_DELIVERY_UNKNOWN"
  | "WATCH_PHONE_UNAVAILABLE"
  | "WATCH_APPROVAL_UNAVAILABLE"
  | "WATCH_VOICE_UNAVAILABLE"
  | "WATCH_VOICE_FAILED"
  | "WATCH_ROUTINE_RUNNING";
export interface WatchRoutine {
  id: string;
  name: string;
  nextRunAt?: number;
  paused: boolean;
}
export interface WatchRoutineDetail extends WatchRoutine {
  computer: string;
  running: boolean;
  lastRun?: { status: "running" | "succeeded" | "failed"; at: number };
}
export type WatchReply =
  | { ok: true; voiceId: string; text?: string }
  | { ok: true; snapshot: WatchSnapshot }
  | { ok: true; bot: WatchBotDetail }
  | { ok: true; routines: WatchRoutine[] }
  | { ok: true; routine: WatchRoutineDetail }
  /** A PNG in base64. */
  | { ok: true; picture: { rev: string; data: string } }
  | { ok: true; messageId: string; resolved?: "allow" | "deny" }
  | { ok: true; messageId: string; queued?: { id: string; expiresAt: number } }
  | { ok: true; call: { id: string; state: "ringing" | "active" } }
  | { ok: false; code: WatchCode };

export function watchJsonBytes(value: string): number {
  // Hermes and native builds need no TextEncoder polyfill.
  return new Blob([value]).size;
}
