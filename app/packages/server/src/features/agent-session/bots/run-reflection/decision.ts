import {
  REFLECTION_FLOOR_GAP_MS,
  DEFAULT_RUN_REFLECTION_CONFIG,
  type ReflectionLedgerEntry,
  type RunCompletedEvent,
  type RunEvidenceView,
  type RunReflectionConfig,
  type SkipReason,
} from "./contracts.js";

const DAY_MS = 24 * 60 * 60_000;

export function resolveConfig(raw: Partial<RunReflectionConfig>): RunReflectionConfig {
  const base = DEFAULT_RUN_REFLECTION_CONFIG;
  const num = (value: unknown, fallback: number, min: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= min
      ? Math.floor(value)
      : fallback;
  return {
    enabled: raw.enabled === true,
    minToolCalls: num(raw.minToolCalls, base.minToolCalls, 1),
    minDistinctTools: num(raw.minDistinctTools, base.minDistinctTools, 1),
    minDurationMs: num(raw.minDurationMs, base.minDurationMs, 1),
    maxPerBotPerDay: num(raw.maxPerBotPerDay, base.maxPerBotPerDay, 1),
    maxPerDayTotal: num(raw.maxPerDayTotal, base.maxPerDayTotal, 1),
    // A too-small gap is clamped up to the schedule guard floor rather than rejected.
    minGapBetweenBotMs: Math.max(
      REFLECTION_FLOOR_GAP_MS,
      num(raw.minGapBetweenBotMs, base.minGapBetweenBotMs, 0),
    ),
    maxPromptChars: num(raw.maxPromptChars, base.maxPromptChars, 200),
  };
}

export interface RunMetrics {
  toolCalls: number | null;
  distinctTools: number | null;
  durationMs: number | null;
  toolSummary: string | null;
}

/** Evidence reader wins over host-reported event metrics. Unknown stays null. */
export function mergeMetrics(event: RunCompletedEvent, evidence: RunEvidenceView): RunMetrics {
  const duration =
    evidence.durationMs ??
    (event.startedAtMs !== undefined && event.endedAtMs !== undefined
      ? Math.max(0, event.endedAtMs - event.startedAtMs)
      : null);
  return {
    toolCalls: evidence.toolCalls ?? event.toolCalls ?? null,
    distinctTools: evidence.distinctTools ?? event.distinctTools ?? null,
    durationMs: duration,
    toolSummary: evidence.toolSummary ?? event.toolSummary ?? null,
  };
}

/** Checks that need no I/O. Returns a skip reason or null. */
export function preflight(
  event: RunCompletedEvent,
  config: RunReflectionConfig,
  reflectionRuns: ReadonlySet<string>,
): SkipReason | null {
  if (event.initiator === "reflection") return "initiator_reflection";
  if (reflectionRuns.has(event.runId)) return "run_is_reflection";
  if (!config.enabled) return "flag_off";
  if (event.outcome !== "settled") return "outcome_not_settled";
  return null;
}

export function evaluateEligibility(
  metrics: RunMetrics,
  config: RunReflectionConfig,
): SkipReason | null {
  if (metrics.toolCalls === null) return "metrics_unknown";
  if (metrics.toolCalls < config.minToolCalls) return "below_threshold";
  const multiTool =
    metrics.distinctTools !== null && metrics.distinctTools >= config.minDistinctTools;
  const long = metrics.durationMs !== null && metrics.durationMs >= config.minDurationMs;
  return multiTool || long ? null : "below_threshold";
}

export function evaluateLimits(
  entries: readonly ReflectionLedgerEntry[],
  agentId: string,
  runId: string,
  nowMs: number,
  config: RunReflectionConfig,
): SkipReason | null {
  if (entries.some((entry) => entry.runId === runId && entry.agentId === agentId))
    return "duplicate";
  const recent = entries.filter((entry) => nowMs - entry.atMs < DAY_MS);
  if (recent.length >= config.maxPerDayTotal) return "rate_limited_total";
  const mine = recent.filter((entry) => entry.agentId === agentId);
  if (mine.length >= config.maxPerBotPerDay) return "rate_limited_bot";
  const own = entries.filter((entry) => entry.agentId === agentId).map((entry) => entry.atMs);
  if (own.length > 0 && nowMs - Math.max(...own) < config.minGapBetweenBotMs)
    return "gap_not_elapsed";
  return null;
}

const fmt = (value: number | null, unit = "") => (value === null ? "unknown" : `${value}${unit}`);

function replaceControlCharacters(value: string): string {
  let output = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    output += code <= 0x1f || code === 0x7f ? " " : character;
  }
  return output;
}

/** Pure prompt builder. Cites only facts the host verified; absent metrics read `unknown`. */
export function buildReflectionPrompt(
  event: RunCompletedEvent,
  metrics: RunMetrics,
  maxChars: number,
): string {
  const summary = replaceControlCharacters(metrics.toolSummary ?? "unknown").trim();
  const seconds = metrics.durationMs === null ? null : Math.round(metrics.durationMs / 1000);
  const text = [
    "Run reflection (host-prepared, optional).",
    `Run id: ${event.runId}`,
    "Outcome: settled",
    `Tool calls: ${fmt(metrics.toolCalls)}`,
    `Distinct tools: ${fmt(metrics.distinctTools)}`,
    `Duration: ${fmt(seconds, "s")}`,
    `Tool summary: ${summary || "unknown"}`,
    "",
    "If this run produced a reusable procedure worth keeping, you may call propose_bot_learning once, citing only your real research captures. Unknown values stay unknown.",
    "A proposal is not yours to decide: you cannot approve, publish or install it. Its returned status says whether it still waits for the owner. If nothing is worth saving, reply briefly and stop. Do not start further runs.",
  ].join("\n");
  return text.length <= maxChars ? text : `${text.slice(0, maxChars - 3)}...`;
}
