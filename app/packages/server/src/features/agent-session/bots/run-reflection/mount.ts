import type {
  ReflectionLedger,
  ReflectionResult,
  RunCompletedEvent,
  RunEvidenceView,
  RunInitiatorKind,
  RunOutcome,
  RunReflectionConfig,
} from "./contracts.js";
import { createRunReflectionService, type RunReflectionService } from "./service.js";

/** A turn lifecycle signal for one agent. The host adapter only forwards Chords bots. */
export interface ReflectionTurnSignal {
  kind: "started" | "completed" | "failed" | "canceled";
  agentId: string;
  runId: string;
  atMs: number;
}

/** The slice of a recorded timeline row the evidence reader needs. */
export interface ReflectionTimelineRow {
  turnId?: string;
  timestamp: string;
  item: { type: string; callId?: unknown; name?: unknown; agentMessage?: unknown };
}

export interface ReflectionAuditStart {
  kind: string;
  sourceId: string | null;
  at: number;
}

export interface ReflectionMountPorts {
  /** Persisted owner setting, read fresh each time. Absent record = off. */
  readSettings(): Partial<RunReflectionConfig> | undefined;
  /** Forwards turn lifecycle for Chords bots. Returns its unsubscribe. */
  subscribeTurns(listener: (signal: ReflectionTurnSignal) => void): () => void;
  /** Throws when the Chords runtime is paused or unavailable (`songRuntime.assertOwnerRunning`). */
  assertRuntimeRunning(): Promise<void>;
  isChordsBot(agentId: string): Promise<boolean>;
  /** Live owner/grant authority for this bot, read again after awaits and before delivery. */
  authorize(agentId: string): Promise<boolean>;
  /** Existing turn admission plus idle check: false when a turn cannot start now. */
  canAdmitTurn(agentId: string): Promise<boolean>;
  /** The agent's recorded timeline. Rejects when it cannot be read. */
  readTimeline(agentId: string): Promise<readonly ReflectionTimelineRow[]>;
  /** Newest audited start for this bot whose action is in `actions`, or null. */
  latestInitiator(
    agentId: string,
    actions: readonly string[],
  ): Promise<ReflectionAuditStart | null>;
  /** Existing run audit: the start row precedes the turn and a failure row follows a failed send. */
  audit: {
    startRun(binding: {
      botId: string;
      initiator: { kind: "agent"; sourceId: string };
      action: string;
    }): Promise<string>;
    failRun(runId: string, reason: unknown): Promise<void>;
  };
  /**
   * Starts a normal turn on the bot's own conversation through the existing turn-admission path.
   * Must not replace or steer a running turn; rejects when no new turn was started.
   */
  sendReflectionTurn(input: {
    agentId: string;
    prompt: string;
    clientMessageId: string;
  }): Promise<void>;
  /**
   * Optional. Puts the Bot on its upkeep model for the reflection turn and returns what undoes it,
   * or null when the Bot has none (or it cannot apply). The mount undoes it when the reflection
   * turn ends or its send fails, so the Bot's chosen model is never left changed.
   */
  useUpkeepModel?(agentId: string): Promise<(() => Promise<void>) | null>;
  ledger: ReflectionLedger;
  now(): number;
  diagnostic(code: string, detail?: Record<string, unknown>): void;
}

export interface ReflectionMountOptions {
  /** How long a delivery waits to see its turn start before it is reported as failed. */
  startConfirmMs?: number;
}

export interface ReflectionMount {
  readonly service: RunReflectionService;
  /** Test and host seam: process one signal. Never throws. */
  handle(signal: ReflectionTurnSignal): Promise<ReflectionResult | null>;
  /** Unsubscribes and stops the service. Idempotent. */
  dispose(): void;
}

const MAX_TRACKED = 500;
/** An audit start row older than this before the run started does not belong to the run. */
const INITIATOR_WINDOW_MS = 10 * 60_000;
/** A reflection send marks the next turn start of that bot as the reflection for this long. */
const PENDING_REFLECTION_MS = 2 * 60_000;
export const REFLECTION_AUDIT_ACTION = "reflection.deliver";
const INITIATING_ACTIONS = [
  "prompt.send",
  "schedule.run",
  "handoff.deliver",
  REFLECTION_AUDIT_ACTION,
];
const DEFAULT_START_CONFIRM_MS = 15_000;
export const REFLECTION_AUDIT_SOURCE_PREFIX = "reflection:";
const MAX_SUMMARY_TOOLS = 5;

function remember<V>(map: Map<string, V>, key: string, value: V): void {
  map.delete(key);
  map.set(key, value);
  while (map.size > MAX_TRACKED) map.delete(map.keys().next().value as string);
}

function safeName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let text = "";
  for (const char of value) {
    const code = char.charCodeAt(0);
    text += code < 32 || code === 127 ? " " : char;
  }
  text = text.trim();
  return text ? text.slice(0, 40) : null;
}

interface RunRecord {
  outcome: RunOutcome;
  startedAtMs: number | null;
  endedAtMs: number;
}

/**
 * Host-side mount for end-of-run reflection. Owns the turn subscription it starts and disposes it.
 * Wiring only: it adds no approval, publish or install path. A reflection is one ordinary turn on
 * the same bot's own conversation, admitted and audited like any other prompt.
 */
/** Call id prefix of a tool call the daemon projects from a delivered agent message or notification. */
const DELIVERED_AGENT_MESSAGE_CALL_PREFIX = "paseo-agent-message:";

export function createRunReflectionMount(
  ports: ReflectionMountPorts,
  options: ReflectionMountOptions = {},
): ReflectionMount {
  const startConfirmMs = options.startConfirmMs ?? DEFAULT_START_CONFIRM_MS;
  const key = (agentId: string, runId: string) => `${agentId}:${runId}`;
  const starts = new Map<string, number>();
  const finished = new Map<string, RunRecord>();
  const reflectionTurns = new Set<string>();
  const pending = new Map<string, { expires: number; confirm: () => void }>();
  // Undo for an upkeep model in force, by agent; run when the reflection turn ends.
  const upkeepRestores = new Map<string, () => Promise<void>>();
  let disposed = false;

  async function restoreUpkeep(agentId: string): Promise<void> {
    const restore = upkeepRestores.get(agentId);
    if (!restore) return;
    upkeepRestores.delete(agentId);
    try {
      await restore();
    } catch {
      ports.diagnostic("SONG_RUN_REFLECTION_UPKEEP_RESTORE_FAILED");
    }
  }

  const service = createRunReflectionService({
    readConfig: async () => ports.readSettings() ?? {},
    assertRuntimeRunning: () => ports.assertRuntimeRunning(),
    isChordsBot: (agentId) => ports.isChordsBot(agentId),
    authorize: (agentId) => ports.authorize(agentId),
    canAdmitTurn: (agentId) => ports.canAdmitTurn(agentId),
    ledger: ports.ledger,
    now: () => ports.now(),
    diagnostic: (code) => ports.diagnostic(code),
    async readEvidence(agentId, runId): Promise<RunEvidenceView | null> {
      const record = finished.get(key(agentId, runId));
      if (!record) return null;
      let rows: readonly ReflectionTimelineRow[];
      try {
        rows = await ports.readTimeline(agentId);
      } catch {
        return null;
      }
      return summarize(agentId, runId, record, rows);
    },
    async deliverReflection({ agentId, sourceRunId, prompt }) {
      // The start row precedes the turn; if it cannot be written, nothing is sent.
      const auditId = await ports.audit.startRun({
        botId: agentId,
        initiator: {
          kind: "agent",
          sourceId: `${REFLECTION_AUDIT_SOURCE_PREFIX}${sourceRunId}`,
        },
        action: REFLECTION_AUDIT_ACTION,
      });
      // Mark before sending so the turn_started this send causes is attributed to reflection.
      let confirm: () => void = () => undefined;
      const started = new Promise<void>((resolve) => {
        confirm = resolve;
      });
      const mark = { expires: ports.now() + PENDING_REFLECTION_MS, confirm };
      pending.set(agentId, mark);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        try {
          const restore = (await ports.useUpkeepModel?.(agentId)) ?? null;
          if (restore) upkeepRestores.set(agentId, restore);
        } catch {
          // An upkeep model that cannot be applied never blocks the reflection.
          ports.diagnostic("SONG_RUN_REFLECTION_UPKEEP_UNAVAILABLE");
        }
        await ports.sendReflectionTurn({
          agentId,
          prompt,
          clientMessageId: `${REFLECTION_AUDIT_SOURCE_PREFIX}${sourceRunId}`,
        });
        // Starting is lazy and its errors are logged elsewhere, so the turn itself must show up.
        await Promise.race([
          started,
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error("SONG_RUN_REFLECTION_TURN_NOT_STARTED")),
              startConfirmMs,
            );
            (timer as unknown as { unref?: () => void }).unref?.();
          }),
        ]);
      } catch (error) {
        if (pending.get(agentId) === mark) pending.delete(agentId);
        await restoreUpkeep(agentId);
        await ports.audit.failRun(auditId, error).catch(() => undefined);
        throw error;
      } finally {
        clearTimeout(timer);
      }
      return { runId: auditId };
    },
  });

  function summarize(
    agentId: string,
    runId: string,
    record: RunRecord,
    rows: readonly ReflectionTimelineRow[],
  ): RunEvidenceView {
    const view: RunEvidenceView = {
      agentId,
      runId,
      outcome: record.outcome,
      toolCalls: null,
      distinctTools: null,
      durationMs: null,
      toolSummary: null,
    };
    const own = rows.filter((row) => row.turnId === runId);
    // No row carries this run id: counts are unknown, never zero.
    if (own.length === 0) return view;
    const calls = new Map<string, string>();
    for (const row of own) {
      if (row.item.type !== "tool_call" || row.item.agentMessage) continue;
      const callId = safeName(row.item.callId);
      // A delivered agent notification (finished, errored, needs permission, closed) is reported
      // as a plain tool call with no `agentMessage`; it is not work the run did.
      if (callId?.startsWith(DELIVERED_AGENT_MESSAGE_CALL_PREFIX)) continue;
      const name = safeName(row.item.name);
      if (callId && name && !calls.has(callId)) calls.set(callId, name);
    }
    const byName = new Map<string, number>();
    for (const name of calls.values()) byName.set(name, (byName.get(name) ?? 0) + 1);
    view.toolCalls = calls.size;
    view.distinctTools = byName.size;
    view.toolSummary =
      [...byName.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, MAX_SUMMARY_TOOLS)
        .map(([name, count]) => `${name} x${count}`)
        .join(", ") || null;
    if (record.startedAtMs !== null) {
      view.durationMs = Math.max(0, record.endedAtMs - record.startedAtMs);
    } else {
      // No observed start (the mount joined mid-run): use the recorded span, or leave it unknown.
      const times = own.map((row) => Date.parse(row.timestamp)).filter(Number.isFinite);
      if (times.length >= 2) view.durationMs = Math.max(...times) - Math.min(...times);
    }
    return view;
  }

  async function resolveInitiator(
    agentId: string,
    startedAtMs: number | null,
    endedAtMs: number,
  ): Promise<RunInitiatorKind | null> {
    const row = await ports.latestInitiator(agentId, INITIATING_ACTIONS);
    if (!row) return null;
    const earliest = (startedAtMs ?? endedAtMs) - INITIATOR_WINDOW_MS;
    if (row.at < earliest || row.at > endedAtMs) return null;
    if (row.sourceId?.startsWith(REFLECTION_AUDIT_SOURCE_PREFIX)) return "reflection";
    switch (row.kind) {
      case "person":
      case "schedule":
      case "responsibility":
      case "handoff":
      case "memory":
      case "agent":
      case "webhook":
      case "reflection":
        return row.kind;
      default:
        return null;
    }
  }

  /** A turn that starts while a reflection send is pending is that reflection's turn. */
  function attributeStart(agentId: string, id: string): void {
    const mark = pending.get(agentId);
    if (mark === undefined) return;
    pending.delete(agentId);
    if (mark.expires <= ports.now()) return;
    reflectionTurns.add(id);
    if (reflectionTurns.size > MAX_TRACKED)
      reflectionTurns.delete(reflectionTurns.values().next().value as string);
    mark.confirm();
  }

  async function handle(signal: ReflectionTurnSignal): Promise<ReflectionResult | null> {
    try {
      if (disposed) return null;
      const id = key(signal.agentId, signal.runId);
      if (signal.kind === "started") {
        remember(starts, id, signal.atMs);
        attributeStart(signal.agentId, id);
        return null;
      }
      const startedAtMs = starts.get(id) ?? null;
      starts.delete(id);
      const isReflection = reflectionTurns.delete(id);
      if (isReflection) await restoreUpkeep(signal.agentId);
      // Cheap exit: nothing is read or recorded while the owner setting is off.
      if (ports.readSettings()?.enabled !== true) return null;
      const outcome: RunOutcome = signal.kind === "completed" ? "settled" : signal.kind;
      remember(finished, id, { outcome, startedAtMs, endedAtMs: signal.atMs });
      const initiator = isReflection
        ? "reflection"
        : await resolveInitiator(signal.agentId, startedAtMs, signal.atMs);
      if (initiator === null) {
        // The audit is the record of who started a run; without it the run is not reflected.
        ports.diagnostic("SONG_RUN_REFLECTION_SKIP_INITIATOR_UNKNOWN");
        return null;
      }
      if (initiator === "memory") {
        ports.diagnostic("SONG_RUN_REFLECTION_SKIP_INITIATOR_MEMORY");
        return null;
      }
      const event: RunCompletedEvent = {
        agentId: signal.agentId,
        runId: signal.runId,
        initiator,
        outcome,
        ...(startedAtMs !== null ? { startedAtMs, endedAtMs: signal.atMs } : {}),
      };
      return await service.onRunCompleted(event);
    } catch {
      ports.diagnostic("SONG_RUN_REFLECTION_MOUNT_FAULT");
      return null;
    }
  }

  const unsubscribe = ports.subscribeTurns((signal) => {
    void handle(signal);
  });

  return {
    service,
    handle,
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      service.dispose();
      starts.clear();
      finished.clear();
      reflectionTurns.clear();
      pending.clear();
      for (const agentId of [...upkeepRestores.keys()]) void restoreUpkeep(agentId);
    },
  };
}
