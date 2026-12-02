import {
  BOT_CURATOR_ARCHIVE_DAYS,
  BOT_CURATOR_STALE_DAYS,
  type BotCuratorArchived,
  type BotCuratorCandidate,
  type BotCuratorProposal,
} from "@getpaseo/protocol/song-bot-curator";

export { BOT_CURATOR_ARCHIVE_DAYS, BOT_CURATOR_STALE_DAYS };

export interface CuratorPin {
  skillName: string;
  projectId: string;
  scope: "project" | "user";
}

/** Persisted host record (`daemon.botCurator`). Absence reads as disabled. */
export interface BotCuratorSettingsRecord {
  enabled?: boolean;
  pins?: CuratorPin[];
}

export interface CuratorSkillRecord {
  skillName: string;
  scope: "project" | "user";
  projectId: string;
  origin: "learn" | "refine" | "curator" | "agent" | "owner" | "imported";
  status: "active" | "archived" | "pending";
  createdAt: number;
  /** Last approved change to the skill; the age proxy when there is no use observation. */
  lastChangedAt: number;
  /** Last measured use, when the host has one. Null means unknown, never "unused". */
  lastUsedAt?: number | null;
}

export interface BotCuratorHostPorts {
  readSettings(): BotCuratorSettingsRecord | undefined;
  saveSettings(next: BotCuratorSettingsRecord): void;
  /** Every candidate installed skill across the Bots' projects. Read-only. */
  listSkills(): Promise<CuratorSkillRecord[]>;
  /** True when an enabled schedule references this skill. Unknown fails closed as scheduled. */
  isScheduled(skill: CuratorSkillRecord): Promise<boolean>;
  /** True when the reviewed skill owner already holds a pending curator proposal for it. */
  isProposed(skill: CuratorSkillRecord): Promise<boolean>;
  /** Submits an `archive` proposal to the reviewed skill owner. Never removes anything itself. */
  submitArchiveProposal(skill: CuratorSkillRecord): Promise<BotCuratorProposal>;
  listArchived(): Promise<BotCuratorArchived[]>;
  /** Submits a restore proposal for an archived curator proposal. */
  requestRestore(proposalId: string): Promise<BotCuratorArchived>;
  readonly now?: () => number;
}

export type BotCuratorErrorCode =
  | "SONG_BOT_CURATOR_DENIED"
  | "SONG_BOT_CURATOR_INVALID"
  | "SONG_BOT_CURATOR_UNAVAILABLE"
  | "SONG_BOT_CURATOR_NOT_FOUND";

export class BotCuratorError extends Error {
  constructor(readonly code: BotCuratorErrorCode) {
    super(code);
    this.name = "BotCuratorError";
  }
}

export interface CuratorClassification {
  candidates: BotCuratorCandidate[];
  skipped: Array<{
    skillName: string;
    reason: "not_agent_created" | "pinned" | "scheduled" | "already_proposed";
  }>;
}

export interface CuratorPolicyInput {
  skill: CuratorSkillRecord;
  pinned: boolean;
  scheduled: boolean;
  alreadyProposed: boolean;
}

export const CURATOR_DAY_MS = 24 * 60 * 60_000;
