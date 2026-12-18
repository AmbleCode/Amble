import type { Reply } from "@getpaseo/protocol/reply-costs";

interface Metric {
  label: string;
  value: string;
}

/**
 * Reads the amount back out of the cost Amble shows under a reply ("$0.042", "$1.27", "<$0.001").
 * Anything else is unknown. "<$0.001" counts as a priced reply that adds nothing to the total.
 */
export function parseCost(value: string): number | null {
  if (value === "<$0.001") return 0;
  const match = /^\$(\d[\d,]*(?:\.\d+)?)$/.exec(value);
  return match ? Number(match[1]!.replaceAll(",", "")) : null;
}

/** The ledger row for a finished reply, or null when the provider reported neither tokens nor cost. */
export function replyFrom(
  event: { type: string; provider?: string; metrics?: readonly Metric[] },
  agent: { id: string; title: string | null; provider: string },
  at: string,
): Reply | null {
  if (event.type !== "turn_completed" || !event.metrics) return null;
  const read = (label: string) =>
    event.metrics!.find((metric) => metric.label === label)?.value ?? null;
  const tokens = read("Tokens");
  const costText = read("Cost");
  const costUsd = costText === null ? null : parseCost(costText);
  if (tokens === null && costUsd === null) return null;
  return {
    at,
    agentId: agent.id,
    title: agent.title,
    provider: event.provider ?? agent.provider,
    model: read("Model"),
    tokens,
    cache: read("Cache"),
    cost: costUsd === null ? null : costText,
    costUsd,
  };
}
