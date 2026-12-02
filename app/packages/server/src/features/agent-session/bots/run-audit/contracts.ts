/** Who started a Chords bot run. Bound by the host at run creation; a bot cannot relabel it. */
export const SONG_RUN_INITIATOR_KINDS = [
  "person",
  "schedule",
  "responsibility",
  "handoff",
  "memory",
  // Additive: a schedule run triggered by an agent tool or a webhook, never a person.
  "agent",
  "webhook",
] as const;
export type BotsRunInitiatorKind = (typeof SONG_RUN_INITIATOR_KINDS)[number];

/** Kinds that start work with no person watching. */
export const SONG_RUN_UNATTENDED_KINDS: readonly BotsRunInitiatorKind[] = [
  "schedule",
  "responsibility",
  "handoff",
  "memory",
  "agent",
  "webhook",
];

export type BotsRunAuditPhase = "started" | "failed";

export const SONG_RUN_AUDIT_MAX_ENTRIES = 5000;
export const SONG_RUN_AUDIT_MAX_BYTES = 4 * 1024 * 1024;
export const SONG_RUN_AUDIT_MAX_FIELD = 300;
export const SONG_RUN_AUDIT_QUERY_MAX_LIMIT = 500;

export interface BotsRunInitiator {
  kind: BotsRunInitiatorKind;
  /** Host-owned identifier of the schedule, responsibility, handoff source or device. */
  sourceId: string | null;
}

export interface BotsRunAuditEntry {
  seq: number;
  runId: string;
  phase: BotsRunAuditPhase;
  at: number;
  botId: string;
  initiator: BotsRunInitiator;
  /** Short action name, for example a tool or workflow identifier. */
  action: string;
  /** True when a secret or credential was requested; the value is never stored. */
  secretRequested: boolean;
  /** Redacted, bounded detail (failure reason). */
  detail: string | null;
}

export interface BotsRunAuditState {
  nextSeq: number;
  entries: BotsRunAuditEntry[];
}

export interface BotsRunAuditPersistence {
  load(): Promise<unknown | null>;
  save(state: BotsRunAuditState): Promise<void>;
}

/** Host-trusted binding. Only host code (never a bot tool argument) constructs this. */
export interface BotsRunBinding {
  botId: string;
  initiator: BotsRunInitiator;
  action: string;
  secretRequested?: boolean;
}

/**
 * The two calls another feature needs to put its own action in the run audit. Host composition passes
 * `BotsRunAuditService`; a feature never builds a binding from model or RPC input.
 */
export interface BotsRunAuditWriter {
  startRun(binding: BotsRunBinding): Promise<string>;
  failRun(runId: string, reason: unknown): Promise<void>;
}

export interface BotsRunAuditAccess {
  ownerAllowed(): boolean;
}

export interface BotsRunAuditQuery {
  unattended?: boolean;
  botId?: string;
  kind?: BotsRunInitiatorKind;
  phase?: BotsRunAuditPhase;
  since?: number;
  until?: number;
  /** Rows older than this `seq` only; the pagination cursor. */
  beforeSeq?: number;
  limit?: number;
}

export type BotsRunAuditErrorCode =
  | "SONG_RUN_AUDIT_DENIED"
  | "SONG_RUN_AUDIT_INVALID"
  | "SONG_RUN_AUDIT_UNAVAILABLE";

export class BotsRunAuditError extends Error {
  constructor(readonly code: BotsRunAuditErrorCode) {
    super(code);
    this.name = "SongRunAuditError";
  }
}
