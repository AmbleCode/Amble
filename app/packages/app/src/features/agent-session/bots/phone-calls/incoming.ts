import type { DotsData } from "../model";

/**
 * A Bot's request to call the Owner (`request_call` on the computer). The computer writes this label
 * on the Bot's own chat; ordinary agent updates bring it to every open Amble app. Old apps ignore it.
 */
export const BOT_CALL_REQUEST_LABEL = "amble.botCall.request";
/** Longest ring the phone accepts, whatever the label says. */
export const INCOMING_CALL_MAX_RING_MS = 60_000;

export const INCOMING_CALL_SETTINGS = ["off", "ring"] as const;
/**
 * Per Bot, on this device only. Off until the person chooses or gives the Bot a call rule. There is deliberately no automatic
 * answer (owner decision 2026-11-30): the microphone turns on only when the person taps Answer.
 */
export type IncomingCallSetting = (typeof INCOMING_CALL_SETTINGS)[number];

export function isIncomingCallSetting(value: unknown): value is IncomingCallSetting {
  return typeof value === "string" && (INCOMING_CALL_SETTINGS as readonly string[]).includes(value);
}

/** The saved choice; without one, a Bot the person gave "call me when" rules rings. */
export function incomingCallSettingFor(
  settings: Readonly<Record<string, IncomingCallSetting>>,
  bot: { id: string; callRules?: readonly string[] },
): IncomingCallSetting {
  const saved = settings[bot.id];
  if (saved === undefined) return bot.callRules?.length ? "ring" : "off";
  // Anything but Ring, including a value this version does not know, is Off.
  return saved === "ring" ? "ring" : "off";
}

export interface CallRequestLabel {
  requestId: string;
  expiresAt: number;
}

/** `1:<requestId>:<expiresAtMs>`; anything else (including a handled marker) is no call. */
export function parseCallRequestLabel(value: unknown): CallRequestLabel | null {
  if (typeof value !== "string" || value.length > 120) return null;
  const match = /^1:([0-9A-Za-z-]{8,64}):(\d{1,16})$/.exec(value);
  if (!match) return null;
  const expiresAt = Number(match[2]);
  if (!Number.isSafeInteger(expiresAt)) return null;
  return { requestId: match[1]!, expiresAt };
}

/** Written by the device that answered or declined, so other open devices stop ringing. */
export function handledCallRequestLabel(requestId: string): string {
  return `handled:${requestId}`;
}

export interface IncomingCallAgent {
  serverId: string;
  agentId: string;
  labels: Readonly<Record<string, string>>;
}

export interface IncomingCall {
  requestId: string;
  expiresAt: number;
  dotId: string;
  botName: string;
  serverId: string;
  agentId: string;
  voice?: string;
}

/**
 * The call to ring now, or null. Only a Bot whose chat this device knows, whose setting is Ring,
 * with a current request this device has not already handled.
 */
export function findIncomingCall(input: {
  agents: readonly IncomingCallAgent[];
  data: DotsData;
  settings: Readonly<Record<string, IncomingCallSetting>>;
  handled: ReadonlySet<string>;
  now: number;
}): IncomingCall | null {
  let best: IncomingCall | null = null;
  for (const agent of input.agents) {
    const request = parseCallRequestLabel(agent.labels[BOT_CALL_REQUEST_LABEL]);
    if (!request || input.handled.has(request.requestId)) continue;
    const remaining = request.expiresAt - input.now;
    if (remaining <= 0 || remaining > INCOMING_CALL_MAX_RING_MS) continue;
    const chat = input.data.chats.find(
      (row) => row.serverId === agent.serverId && row.agentId === agent.agentId && !row.archivedAt,
    );
    const dot = chat ? input.data.dots.find((row) => row.id === chat.dotId) : undefined;
    if (!dot) continue;
    if (incomingCallSettingFor(input.settings, dot) !== "ring") continue;
    if (best && best.expiresAt <= request.expiresAt) continue;
    best = {
      requestId: request.requestId,
      expiresAt: request.expiresAt,
      dotId: dot.id,
      botName: dot.name.trim() || "A Bot",
      serverId: agent.serverId,
      agentId: agent.agentId,
      ...(dot.voice ? { voice: dot.voice } : {}),
    };
  }
  return best;
}

/** Facts that decide whether this device may ring at all. Any false means no ring. */
export interface IncomingCallGate {
  appActive: boolean;
  /** The access gate admits the account now. */
  admitted: boolean;
  voiceAvailable: boolean;
  /** A call is already active on this device. */
  activeCall: boolean;
  /** A system (CallKit) call is ringing for this request already. */
  systemRinging?: boolean;
  /** An iPhone Focus filter is holding Bot calls. */
  heldByFocus?: boolean;
  computerConnected: boolean;
  /** The computer's reason voice cannot start, or null when it can. */
  voiceReadiness: string | null;
}

export function mayRing(gate: IncomingCallGate): boolean {
  return (
    gate.appActive &&
    gate.admitted &&
    gate.voiceAvailable &&
    !gate.activeCall &&
    !gate.systemRinging &&
    !gate.heldByFocus &&
    gate.computerConnected &&
    gate.voiceReadiness === null
  );
}
