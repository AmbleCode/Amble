import type { OtherBotFolders } from "../folder-move/other-places/index.js";
import {
  BOT_CHECKPOINT_LIMITS,
  type BotCheckpointSummary,
  type BotCheckpointTrigger,
} from "@getpaseo/protocol/song-bot-checkpoints";

export { BOT_CHECKPOINT_LIMITS };

/**
 * Persisted host record (`daemon.botCheckpoints`). Absence reads as disabled. The bounds are
 * compiled in; only `enabled` is written by the owner RPC.
 */
export interface BotCheckpointSettingsRecord {
  enabled?: boolean;
}

export interface BotCheckpointWorkspace {
  workspaceId: string;
  cwd: string;
}

export interface BotCheckpointHostPorts {
  /** Private host directory holding one shadow git repository per Bot. Never inside a project. */
  shadowRoot: string;
  /** Where else a Bot's folder has been, for checkpoints taken before it moved. */
  otherFolders?: OtherBotFolders;
  readSettings(): BotCheckpointSettingsRecord | undefined;
  saveSettings(next: BotCheckpointSettingsRecord): void;
  /** Resolve the Bot's current workspace directory. Unknown or archived Bots answer null. */
  resolveBotWorkspace(botId: string): Promise<BotCheckpointWorkspace | null>;
  readonly now?: () => number;
  readonly log?: (code: string, detail?: Record<string, unknown>) => void;
}

export type BotCheckpointsErrorCode =
  | "SONG_BOT_CHECKPOINTS_DENIED"
  | "SONG_BOT_CHECKPOINTS_INVALID"
  | "SONG_BOT_CHECKPOINTS_UNAVAILABLE"
  | "SONG_BOT_CHECKPOINTS_UNSAFE_ROOT"
  | "SONG_BOT_CHECKPOINTS_LIMIT"
  | "SONG_BOT_CHECKPOINTS_NOT_FOUND";

export class BotCheckpointsError extends Error {
  constructor(readonly code: BotCheckpointsErrorCode) {
    super(code);
    this.name = "BotCheckpointsError";
  }
}

export interface BotCheckpointRecord extends BotCheckpointSummary {
  workspace: string;
  /** Daily copies only: the host's calendar day it was taken for. */
  day?: string;
}

export interface BotCheckpointChange {
  path: string;
  status: "added" | "modified" | "deleted";
  bytes: number;
}

export interface BotCheckpointRestoreResult {
  restored: true;
  safetyCheckpointId: string;
  changedFiles: number;
}

export interface BotCheckpointSnapshotOptions {
  botId: string;
  trigger: BotCheckpointTrigger;
  /** Skip when the compare-and-write produced no change. */
  allowUnchanged?: boolean;
}
