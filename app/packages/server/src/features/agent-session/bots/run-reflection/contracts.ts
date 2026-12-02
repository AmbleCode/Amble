/** Owner-configurable bounds. `enabled` defaults to false; the other defaults are conservative. */
export interface RunReflectionConfig {
  enabled: boolean;
  /** Fewest tool calls a run needs. A run that does not report tool calls is never eligible. */
  minToolCalls: number;
  /** A run is complex enough when it used this many distinct tools... */
  minDistinctTools: number;
  /** ...or ran at least this long. Unknown values satisfy neither. */
  minDurationMs: number;
  maxPerBotPerDay: number;
  maxPerDayTotal: number;
  /** Floored at the Chords schedule guard's 15-minute minimum. */
  minGapBetweenBotMs: number;
  /** Bounds the reflection prompt, and therefore its cost. */
  maxPromptChars: number;
}

export const REFLECTION_FLOOR_GAP_MS = 15 * 60_000;

export const DEFAULT_RUN_REFLECTION_CONFIG: RunReflectionConfig = {
  enabled: false,
  minToolCalls: 8,
  minDistinctTools: 2,
  minDurationMs: 5 * 60_000,
  maxPerBotPerDay: 2,
  maxPerDayTotal: 10,
  minGapBetweenBotMs: 6 * 60 * 60_000,
  maxPromptChars: 2_000,
};

export type RunInitiatorKind =
  | "person"
  | "schedule"
  | "responsibility"
  | "handoff"
  | "memory"
  // Additive (2026-11-05 mount): the run audit also records agent-sent and webhook-started runs.
  | "agent"
  | "webhook"
  | "reflection";

export type RunOutcome = "settled" | "failed" | "canceled" | "denied" | "unknown";

/** Host-supplied run completion. Optional metrics stay undefined when the host cannot report them. */
export interface RunCompletedEvent {
  agentId: string;
  runId: string;
  initiator: RunInitiatorKind;
  outcome: RunOutcome;
  startedAtMs?: number;
  endedAtMs?: number;
  toolCalls?: number;
  distinctTools?: number;
  /** Bounded host-built summary, e.g. `search x4, browser x3`. Never raw tool output. */
  toolSummary?: string;
}

/** What the evidence reader returns for one run. Anything it cannot establish is null. */
export interface RunEvidenceView {
  agentId: string;
  runId: string;
  outcome: RunOutcome;
  toolCalls: number | null;
  distinctTools: number | null;
  durationMs: number | null;
  toolSummary: string | null;
}

export type SkipReason =
  | "flag_off"
  | "not_chords_bot"
  | "paused"
  | "initiator_reflection"
  | "run_is_reflection"
  | "outcome_not_settled"
  | "metrics_unknown"
  | "below_threshold"
  | "duplicate"
  | "rate_limited_bot"
  | "rate_limited_total"
  | "gap_not_elapsed"
  | "turn_not_admitted"
  | "not_authorized"
  | "evidence_unavailable"
  | "evidence_mismatch"
  | "stale"
  | "delivery_failed";

export type ReflectionResult =
  | { type: "reflected"; reflectionRunId: string }
  | { type: "skipped"; reason: SkipReason };

export interface ReflectionLedgerEntry {
  agentId: string;
  runId: string;
  atMs: number;
}

/** Records reflected runs. The default is in memory; persistence belongs to the host. */
export interface ReflectionLedger {
  list(): readonly ReflectionLedgerEntry[];
  record(entry: ReflectionLedgerEntry): void;
}

export interface RunReflectionPorts {
  readConfig(): Promise<Partial<RunReflectionConfig>>;
  /** Throws when the Chords runtime is paused or unavailable for this agent. */
  assertRuntimeRunning(agentId: string): Promise<void>;
  isChordsBot(agentId: string): Promise<boolean>;
  /** Current owner/grant check for the original caller. Repeated after awaits. */
  authorize(agentId: string): Promise<boolean>;
  /** Existing turn admission: false when a turn cannot start now. */
  canAdmitTurn(agentId: string): Promise<boolean>;
  readEvidence(agentId: string, runId: string): Promise<RunEvidenceView | null>;
  /**
   * Starts the reflection turn on the bot's own conversation. The bot may answer by calling the
   * existing propose_bot_learning; it receives no approval path. Returns the new run's id so its
   * completion is recognised as a reflection.
   */
  deliverReflection(input: {
    agentId: string;
    sourceRunId: string;
    prompt: string;
  }): Promise<{ runId: string }>;
  now(): number;
  ledger?: ReflectionLedger;
  diagnostic?(code: string): void;
}
