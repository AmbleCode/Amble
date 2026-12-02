/** Mirrors the host's bot desktop-session port (server song-bot-isolation/desktop-session). */
export type BotDesktopReason =
  | "NO_ENTITLEMENT"
  | "WEB_ACCESS_OFF"
  | "NO_CAPACITY"
  | "NO_RUNTIME"
  | "REVOKED"
  | "BACKEND_ERROR";

export type BotDesktopStatus =
  | { state: "unavailable"; reason: BotDesktopReason; detail?: string }
  | { state: "starting" }
  | { state: "running"; sessionId: string };

export type BotDesktopOpen =
  | { ok: true; url: string }
  | { ok: false; reason: BotDesktopReason | "NOT_RUNNING" };

export interface BotCloudDesktopPort {
  ensure(): Promise<BotDesktopStatus>;
  status(): Promise<BotDesktopStatus>;
  open(): Promise<BotDesktopOpen>;
  /** Newest preview frame as base64 PNG, or null when none is available yet. */
  preview(): Promise<{ dataBase64: string } | null>;
  /** Stops the desktop and reports the host's status afterwards. */
  stop(): Promise<BotDesktopStatus>;
}

export const BOT_DESKTOP_REASON_COPY: Record<BotDesktopReason | "NOT_RUNNING", string> = {
  NO_ENTITLEMENT:
    "Your plan does not include Amble Cloud computers. The Bot keeps running on this computer.",
  WEB_ACCESS_OFF:
    "Turn on Web Access on this computer to give the Bot a cloud desktop. The Bot keeps running here.",
  NO_CAPACITY: "No cloud capacity is available right now. The Bot keeps running on this computer.",
  NO_RUNTIME: "No cloud desktop runtime is available yet. The Bot keeps running on this computer.",
  REVOKED: "Cloud access was revoked, so the desktop was stopped. The Bot keeps running here.",
  BACKEND_ERROR: "The cloud desktop could not start. Try again; the Bot keeps running here.",
  NOT_RUNNING: "The cloud desktop is not running yet.",
};

export type CloudDesktopView =
  | { kind: "unsupported" }
  | { kind: "offline" }
  | { kind: "starting" }
  | { kind: "unreachable" }
  | { kind: "running" }
  | { kind: "unavailable"; reason: BotDesktopReason; message: string };

/** Pure mapping from host support, connection and last status to what the panel may claim. */
export function cloudDesktopView(input: {
  supported: boolean;
  online: boolean;
  status: BotDesktopStatus | null;
  /** The last request failure with no status ever read; never shown as Starting. */
  error?: string | null;
}): CloudDesktopView {
  if (!input.supported) return { kind: "unsupported" };
  if (!input.online) return { kind: "offline" };
  const status = input.status;
  if (!status) return input.error ? { kind: "unreachable" } : { kind: "starting" };
  if (status.state === "starting") return { kind: "starting" };
  if (status.state === "running") return { kind: "running" };
  return {
    kind: "unavailable",
    reason: status.reason,
    message: BOT_DESKTOP_REASON_COPY[status.reason],
  };
}

/** Only an https URL may leave the app; anything else is refused. */
export function safeDesktopUrl(url: string): string | null {
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}
