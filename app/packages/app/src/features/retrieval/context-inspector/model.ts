import type { Agent } from "@/stores/session-store";
import type { StreamItem } from "@/types/stream";
import {
  readRuntimeEvidence,
  type RuntimeEvidence,
} from "@/features/navigation/migration-compatibility/runtime/index";

export interface ContextInspection {
  provider: string | null;
  model: string | null;
  modelSource: "runtime" | "configured" | "unknown";
  evidence: RuntimeEvidence | null;
  compaction: {
    status: "loading" | "completed";
    timestamp: string;
    trigger?: "auto" | "manual";
  } | null;
  handoffState: string | null;
}

/** One selected agent, one native session. Aggregate usage cannot attribute tokens to a file. */
export function inspectContext(
  agent: Agent | null | undefined,
  items: readonly StreamItem[] = [],
): ContextInspection {
  const runtime = agent?.runtimeInfo?.provider === agent?.provider ? agent?.runtimeInfo : undefined;
  const last = items.findLast((item) => item.kind === "compaction");
  const handoff = agent?.labels?.["amble.context-handoff.state"];
  let modelSource: ContextInspection["modelSource"] = "unknown";
  if (agent?.model) modelSource = "configured";
  if (runtime?.model) modelSource = "runtime";
  return {
    provider: agent?.provider ?? null,
    model: runtime?.model || agent?.model || null,
    modelSource,
    evidence: readRuntimeEvidence(runtime),
    handoffState: inspectHandoff(handoff),
    compaction: inspectCompaction(last),
  };
}
function inspectHandoff(handoff: string | undefined): string | null {
  if (!handoff) return null;
  return ["preparing", "creating", "failed", "continued", "continued_here", "canceled"].includes(
    handoff,
  )
    ? handoff
    : null;
}
function inspectCompaction(last: StreamItem | undefined): ContextInspection["compaction"] {
  if (last?.kind !== "compaction" || !Number.isFinite(last.timestamp.getTime())) return null;
  return {
    status: last.status,
    timestamp: last.timestamp.toISOString(),
    ...(last.trigger ? { trigger: last.trigger } : {}),
  };
}
