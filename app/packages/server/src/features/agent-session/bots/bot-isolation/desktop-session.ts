import type { BotDesktopInput } from "@getpaseo/protocol/bot-desktop";
import type { PlacementFallbackReason } from "./types.js";

/** Reasons a bot desktop session cannot be offered. Reuses the placement reason codes. */
export type BotDesktopUnavailableReason = Extract<
  PlacementFallbackReason,
  "NO_ENTITLEMENT" | "WEB_ACCESS_OFF" | "NO_CAPACITY" | "NO_RUNTIME" | "REVOKED" | "BACKEND_ERROR"
>;

export type BotDesktopStatus =
  | { state: "unavailable"; reason: BotDesktopUnavailableReason; detail?: string }
  | { state: "starting" }
  | { state: "running"; sessionId: string; previewEndpoint: string };

export type BotDesktopEnsureResult =
  | { ok: true; status: Extract<BotDesktopStatus, { state: "starting" | "running" }> }
  | { ok: false; reason: BotDesktopUnavailableReason; detail?: string };

export type BotDesktopOpenResult =
  | { ok: true; sessionId: string; url: string; expiresAtMs: number }
  | { ok: false; reason: BotDesktopUnavailableReason | "NOT_RUNNING"; detail?: string };

/**
 * Where a real Fly/Docker desktop adapter plugs in. Owns the bot's streamable desktop
 * session only; placement and gating stay with the placement service. No adapter calls a
 * provider today, so hosts must not advertise `botCloudDesktop` until one exists.
 */
export interface BotDesktopSessionPort {
  ensure(botId: string): Promise<BotDesktopEnsureResult>;
  status(botId: string): Promise<BotDesktopStatus>;
  /** Mints a short-lived, bot-scoped takeover URL. Never reuses another bot's session. */
  open(botId: string): Promise<BotDesktopOpenResult>;
  /** Newest desktop frame as a PNG, or null when none is available. Never throws for gates. */
  preview(botId: string): Promise<BotDesktopFrame | null>;
  stop(botId: string): Promise<void>;
  /** Sends one input to the running desktop. False when it did not happen. */
  act?(botId: string, input: BotDesktopInput): Promise<boolean>;
  /** Stops desktops whose Cloud authority ended or that sat idle. Run periodically by the host. */
  sweep?(): Promise<{ stopped: number }>;
}

export interface BotDesktopFrame {
  dataBase64: string;
  mimeType: "image/png";
}

/** Proposed `server_info.features` key (optional, additive). */
export const BOT_CLOUD_DESKTOP_FEATURE = "botCloudDesktop";
