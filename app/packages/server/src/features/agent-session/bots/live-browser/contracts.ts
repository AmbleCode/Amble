import type { BotsRunBinding } from "../run-audit/index.js";

export const LIVE_HELP_TTL_MS = 10 * 60 * 1000;
export const LIVE_FRAME_MAX_BYTES = 4 * 1024 * 1024;

export type LiveHolder = "bot" | "human";
export type LiveRequestStatus =
  | "waiting"
  | "taken"
  | "completed"
  | "cancelled"
  | "expired"
  | "interrupted";

export interface LiveBrowserRequest {
  status: LiveRequestStatus;
  /** Short, bounded, never a secret. */
  reason: string;
  requestedAt: number;
  expiresAt: number;
}

export interface LiveBrowserControlState {
  botId: string;
  holder: LiveHolder;
  /** Host-owned principal id of the person holding control; null when the bot holds it. */
  heldBy: string | null;
  request: LiveBrowserRequest | null;
  resumeSnapshotRequired: boolean;
  recoveryRequired: boolean;
}

export type LiveBrowserErrorCode =
  | "BOT_LIVE_DENIED"
  | "BOT_LIVE_TAKEOVER_OFF"
  | "BOT_LIVE_INVALID"
  | "BOT_LIVE_HUMAN_HAS_CONTROL"
  | "BOT_LIVE_RECOVERY_REQUIRED"
  | "BOT_LIVE_SNAPSHOT_REQUIRED"
  | "BOT_LIVE_NOT_HOLDER"
  | "BOT_LIVE_HELD_BY_OTHER"
  | "BOT_LIVE_AUDIT_UNAVAILABLE"
  | "BOT_LIVE_UNAVAILABLE"
  // The Bot's last action was in a workspace this tab grant does not cover; show nothing rather
  // than a different page.
  | "BOT_LIVE_OTHER_WORKSPACE"
  | "BOT_LIVE_REVOKED"
  // A secret field has focus: no pixels are produced until it loses focus.
  | "BOT_LIVE_PAUSED"
  // ADR-0182: this host cannot record safely (no secret-withholding channel or no collector), or nothing was readable.
  | "BOT_LIVE_RECORD_UNAVAILABLE"
  // ADR-0162: Owner-only recorded lessons. A missing draft leaks no title or step.
  | "BOT_TEACH_DRAFT_NOT_FOUND"
  | "BOT_TEACH_DELETE_FAILED"
  | "BOT_TEACH_STORAGE_UNAVAILABLE";

export class LiveBrowserError extends Error {
  constructor(
    readonly code: LiveBrowserErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "LiveBrowserError";
  }
}

export type LiveBrowserAuditAction = "help_requested" | "control_taken" | "control_released";

/** Narrow view of BotsRunAuditService; the host adapter passes `startRun`. */
export interface LiveBrowserAuditPort {
  startRun(binding: BotsRunBinding): Promise<unknown>;
}

/** Persists only which bots a person held, so a restart cannot silently hand the page back. */
export interface LiveBrowserHoldStore {
  load(): Promise<string[]>;
  save(heldBotIds: string[]): Promise<void>;
}

export interface LiveFrame {
  frameId: number;
  dataBase64: string;
  mimeType: "image/jpeg" | "image/png";
  width: number;
  height: number;
}

export type LiveInputEvent =
  | {
      type: "mouse";
      action: "move" | "down" | "up";
      x: number;
      y: number;
      button?: "left" | "right" | "middle";
    }
  | { type: "wheel"; x: number; y: number; deltaX: number; deltaY: number }
  | { type: "key"; action: "down" | "up"; key: string; code: string }
  | { type: "text"; text: string };

export interface LiveBrowserStream {
  /** Set while capture is stopped because a password/secret field has focus. */
  paused?(): "secret" | null;
  ack(frameId: number): void;
  input(event: LiveInputEvent): void;
  close(): void;
}

/** Transport port: Electron tab, WebRTC relay, or headless Chromium on a bot computer. */
export interface LiveBrowserChannelPort {
  /** True when openStream can carry frames and input; otherwise take-over is a hold only. */
  readonly interactive?: boolean;
  /** True when frames come from a source that withholds pixels while a secret field is focused. */
  readonly secretSafe?: boolean;
  screenshot(botId: string, signal?: AbortSignal): Promise<LiveFrame>;
  openStream(
    botId: string,
    handlers: { onFrame(frame: LiveFrame): void; onClose(reason: string): void },
  ): Promise<LiveBrowserStream>;
}

/** Evaluated before any parsing. Host adapters derive it from the verified connection. */
export interface LiveBrowserAccess {
  principalId: string;
  ownerAllowed(): boolean;
  /** True when the caller is another device than this computer. Decided by the host's socket. */
  fromOtherDevice?(): boolean;
  /** True when this connection's client advertises `botRemoteTakeover`. */
  supportsTakeoverSwitch?(): boolean;
  /** True only for the owner's app connection, where the computer setting is managed. */
  manageTakeoverAccess?(): boolean;
  /** True when this connection's client advertises `botLiveBrowserGeneration` (ADR-0167). */
  supportsGeneration?(): boolean;
  /** True when this connection's client advertises `botTeachRecorder` (ADR-0182). */
  supportsRecorder?(): boolean;
  /** True when this connection's client advertises `botTeachDrafts` (ADR-0162). */
  supportsDrafts?(): boolean;
}
