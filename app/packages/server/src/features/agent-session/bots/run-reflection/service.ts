import {
  buildReflectionPrompt,
  evaluateEligibility,
  evaluateLimits,
  mergeMetrics,
  preflight,
  resolveConfig,
} from "./decision.js";
import type {
  ReflectionLedger,
  ReflectionLedgerEntry,
  ReflectionResult,
  RunCompletedEvent,
  RunReflectionPorts,
  SkipReason,
} from "./contracts.js";

const MAX_TRACKED_REFLECTION_RUNS = 500;
const MAX_LEDGER = 1000;

export function createMemoryLedger(): ReflectionLedger {
  const entries: ReflectionLedgerEntry[] = [];
  return {
    list: () => entries,
    record(entry) {
      entries.push(entry);
      if (entries.length > MAX_LEDGER) entries.splice(0, entries.length - MAX_LEDGER);
    },
  };
}

export interface RunReflectionService {
  /** Host calls this when a Chords bot run finishes. Never throws; skips are reported. */
  onRunCompleted(event: RunCompletedEvent): Promise<ReflectionResult>;
  dispose(): void;
}

/**
 * Proposal-only: this service can start a reflection turn, nothing else. It exposes no approve,
 * publish, install or promote operation, and owns no listener or timer.
 */
export function createRunReflectionService(ports: RunReflectionPorts): RunReflectionService {
  const ledger = ports.ledger ?? createMemoryLedger();
  const reflectionRuns = new Set<string>();
  const inFlight = new Set<string>();
  let disposed = false;
  const skip = (reason: SkipReason): ReflectionResult => {
    ports.diagnostic?.(`SONG_RUN_REFLECTION_SKIP_${reason.toUpperCase()}`);
    return { type: "skipped", reason };
  };

  async function run(event: RunCompletedEvent): Promise<ReflectionResult> {
    const config = resolveConfig(await ports.readConfig());
    const early = preflight(event, config, reflectionRuns);
    if (early) return skip(early);
    if (!(await ports.isChordsBot(event.agentId))) return skip("not_chords_bot");
    try {
      await ports.assertRuntimeRunning(event.agentId);
    } catch {
      return skip("paused");
    }
    if (!(await ports.authorize(event.agentId))) return skip("not_authorized");

    const evidence = await ports.readEvidence(event.agentId, event.runId);
    if (!evidence) return skip("evidence_unavailable");
    if (evidence.agentId !== event.agentId || evidence.runId !== event.runId)
      return skip("evidence_mismatch");
    if (evidence.outcome !== "settled") return skip("outcome_not_settled");
    const metrics = mergeMetrics(event, evidence);
    const ineligible = evaluateEligibility(metrics, config);
    if (ineligible) return skip(ineligible);

    const limited = evaluateLimits(ledger.list(), event.agentId, event.runId, ports.now(), config);
    if (limited) return skip(limited);
    if (!(await ports.canAdmitTurn(event.agentId))) return skip("turn_not_admitted");

    // Re-check configuration, pause and authority after the awaits above, right before delivery.
    const again = resolveConfig(await ports.readConfig());
    if (disposed) return skip("stale");
    if (!again.enabled) return skip("flag_off");
    try {
      await ports.assertRuntimeRunning(event.agentId);
    } catch {
      return skip("paused");
    }
    if (!(await ports.authorize(event.agentId))) return skip("not_authorized");
    if (disposed) return skip("stale");

    // Several runs can pass the first limit check while awaiting; check again with no await between
    // this and the record so concurrent completions cannot overshoot the daily caps or the gap.
    const limitedNow = evaluateLimits(
      ledger.list(),
      event.agentId,
      event.runId,
      ports.now(),
      again,
    );
    if (limitedNow) return skip(limitedNow);

    // Record before delivering so a failure or concurrent duplicate cannot reflect twice.
    ledger.record({ agentId: event.agentId, runId: event.runId, atMs: ports.now() });
    try {
      const prompt = buildReflectionPrompt(event, metrics, config.maxPromptChars);
      const { runId } = await ports.deliverReflection({
        agentId: event.agentId,
        sourceRunId: event.runId,
        prompt,
      });
      reflectionRuns.add(runId);
      if (reflectionRuns.size > MAX_TRACKED_REFLECTION_RUNS)
        reflectionRuns.delete(reflectionRuns.values().next().value as string);
      return { type: "reflected", reflectionRunId: runId };
    } catch {
      return skip("delivery_failed");
    }
  }

  return {
    async onRunCompleted(event) {
      if (disposed) return skip("stale");
      const key = `${event.agentId}:${event.runId}`;
      if (inFlight.has(key)) return skip("duplicate");
      inFlight.add(key);
      try {
        return await run(event);
      } catch {
        return skip("evidence_unavailable");
      } finally {
        inFlight.delete(key);
      }
    },
    dispose() {
      disposed = true;
      reflectionRuns.clear();
      inFlight.clear();
    },
  };
}
