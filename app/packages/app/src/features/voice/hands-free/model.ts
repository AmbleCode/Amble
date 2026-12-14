/** A gesture older than this is dropped: the person has moved on. */
export const REQUEST_LIFETIME_MS = 30_000;
/** How long a just-opened app waits for its other computers before picking the newest chat. */
export const SETTLE_MS = 5_000;

export const TAP_ACTIONS = ["mute", "end", "none"] as const;
export type TapAction = (typeof TAP_ACTIONS)[number];

export interface ChatRef {
  serverId: string;
  agentId: string;
}

export interface HandsFreeSettings {
  enabled: boolean;
  /** Null calls the most recently active chat. */
  target: ChatRef | null;
  oneTap: TapAction;
  twoTaps: TapAction;
}

export const DEFAULT_SETTINGS: HandsFreeSettings = {
  enabled: false,
  target: null,
  oneTap: "mute",
  twoTaps: "end",
};

const isTapAction = (value: unknown): value is TapAction =>
  TAP_ACTIONS.includes(value as TapAction);

/** Unknown values from a damaged or newer store fall back to the defaults, which are off. */
export function readSettings(value: unknown): HandsFreeSettings {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const target = raw.target as Partial<ChatRef> | null | undefined;
  return {
    enabled: raw.enabled === true,
    target:
      typeof target?.serverId === "string" && typeof target.agentId === "string"
        ? { serverId: target.serverId, agentId: target.agentId }
        : null,
    oneTap: isTapAction(raw.oneTap) ? raw.oneTap : DEFAULT_SETTINGS.oneTap,
    twoTaps: isTapAction(raw.twoTaps) ? raw.twoTaps : DEFAULT_SETTINGS.twoTaps,
  };
}

export interface CallableChat extends ChatRef {
  title: string;
  lastActivityAt: number;
}

export interface GestureFacts {
  /** Milliseconds since the gesture. */
  age: number;
  /** The app's access gate admits it now. */
  admitted: boolean;
  consent: boolean;
  call: "none" | "changing" | "live";
  /** The chosen chat, or null for the most recent. */
  chosen: ChatRef | null;
  /** Chats on connected computers that this device may write to. */
  chats: readonly CallableChat[];
  /** A computer is still connecting or loading its chats. */
  loading: boolean;
  voiceReadiness(serverId: string): string | null;
  isWorking(chat: ChatRef): boolean;
}

export type GestureDecision =
  | { kind: "wait" }
  | { kind: "drop" }
  | { kind: "toggleMute" }
  | { kind: "refuse"; reason: "consent" | "noChat" | "working" }
  | { kind: "refuse"; reason: "voice"; message: string }
  | { kind: "start"; chat: CallableChat };

/** Applies the call button's own checks before a gesture may open the microphone. */
export function decideGesture(facts: GestureFacts): GestureDecision {
  if (facts.age > REQUEST_LIFETIME_MS) return { kind: "drop" };
  if (facts.call !== "none") return { kind: facts.call === "live" ? "toggleMute" : "drop" };
  if (!facts.admitted) return { kind: "wait" };
  if (!facts.consent) return { kind: "refuse", reason: "consent" };
  const { chosen } = facts;
  const chat = chosen
    ? facts.chats.find((row) => row.serverId === chosen.serverId && row.agentId === chosen.agentId)
    : facts.chats.toSorted((a, b) => b.lastActivityAt - a.lastActivityAt)[0];
  // The newest chat is unknown while a computer is still loading; a chosen one is not.
  const settling = !chosen && facts.loading && facts.age < SETTLE_MS;
  if (!chat || settling) {
    return facts.age < REQUEST_LIFETIME_MS / 2
      ? { kind: "wait" }
      : { kind: "refuse", reason: "noChat" };
  }
  const message = facts.voiceReadiness(chat.serverId);
  if (message) return { kind: "refuse", reason: "voice", message };
  if (facts.isWorking(chat)) return { kind: "refuse", reason: "working" };
  return { kind: "start", chat };
}
