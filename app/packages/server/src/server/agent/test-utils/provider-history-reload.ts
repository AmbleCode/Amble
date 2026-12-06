import type { AgentStreamEvent, AgentTimelineItem } from "../agent-sdk-types.js";
import { AgentTimeline, type TimelineReconcileResult } from "../timeline/index.js";
import { TIMELINE_CONTRACT_BACKENDS } from "../timeline/testing.js";

function timelineItems(events: readonly AgentStreamEvent[]): AgentTimelineItem[] {
  return events.flatMap((event) => (event.type === "timeline" ? [event.item] : []));
}

/**
 * Imports `before` as an agent's history, then reconciles `after` against it as Reload agent does.
 * Both are a provider's history replay.
 */
export async function reloadProviderHistory(
  before: readonly AgentStreamEvent[],
  after: readonly AgentStreamEvent[],
): Promise<{ result: TimelineReconcileResult["kind"]; items: AgentTimelineItem[] }> {
  const timeline = new AgentTimeline(TIMELINE_CONTRACT_BACKENDS[0].create());
  const scope = { agentId: "agent" };
  await timeline.importHistory(
    scope,
    timelineItems(before).map((item) => ({ item })),
  );
  const result = await timeline.reconcileProviderHistory(
    scope,
    timelineItems(after).map((item) => ({ item })),
  );
  return { result: result.kind, items: (await timeline.readRows(scope)).map((row) => row.item) };
}
