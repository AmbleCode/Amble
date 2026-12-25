// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { DaemonClient } from "@amble/client/internal/daemon-client";
import { planTimelineTailFetch } from "./timeline-sync-plan";

interface TimelineReplacementFetch {
  fetchAgentTimeline: DaemonClient["fetchAgentTimeline"];
}

export function requestTimelineReplacement(
  client: TimelineReplacementFetch,
  agentId: string,
): ReturnType<DaemonClient["fetchAgentTimeline"]> {
  return client.fetchAgentTimeline(agentId, planTimelineTailFetch());
}
