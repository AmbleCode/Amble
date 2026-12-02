import type { AgentMetric } from "@getpaseo/protocol/agent-types";

/**
 * The turn metrics that divide the turn's output tokens by the time the model spent on them, with
 * tool time left out: Pi and OMP report "Speed", OpenCode 2 reports "Whole turn". The wait for the
 * first token is inside both, so a speed can read low and never reads higher than the model wrote.
 * OpenCode 2's "Response" rate covers only the last step, so it is a different quantity and is not
 * shown. These are the host's own labels; the test beside this file pins them.
 */
const TURN_SPEED_LABELS = ["Speed", "Whole turn"] as const;

/** The host's one rate format (`formatMetricRate`): a rounded, plausible, positive number. */
const HOST_RATE = /^~([1-9]\d{0,3}) tok\/s$/;

/**
 * The tokens per second the host measured for this turn, or null. Nothing is estimated here: a
 * provider that reports no measured rate (Claude, Codex, ACP and others) shows nothing.
 */
export function replyTokensPerSecond(metrics: readonly AgentMetric[] | undefined): number | null {
  if (!metrics) return null;
  for (const label of TURN_SPEED_LABELS) {
    const found = metrics.find((metric) => metric.label === label);
    const match = found ? HOST_RATE.exec(found.value) : null;
    if (match) return Number(match[1]);
  }
  return null;
}
