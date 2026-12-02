import type { StatusBadgeVariant } from "@/components/ui/status-badge";
import { goalActions, type GoalObservation } from "./observation";

export type GoalConnection = "idle" | "connecting" | "online" | "offline" | "error";
const statusLabels = {
  active: "Active",
  paused: "Paused",
  blocked: "Blocked",
  usageLimited: "Usage limit reached",
  budgetLimited: "Budget limit reached",
  complete: "Complete",
};

function statusLabel(observation: GoalObservation): string {
  if (observation.goal) return statusLabels[observation.goal.status];
  return observation.availability === "ready" ? "No goal set" : "Unknown";
}

function availabilityLabel(
  observation: GoalObservation,
  connection: GoalConnection,
): string | null {
  if (connection !== "online") return connection === "connecting" ? "Connecting" : "Offline";
  return observation.availability === "unavailable" ? "Unavailable" : null;
}

function badgeVariant(observation: GoalObservation, current: boolean): StatusBadgeVariant {
  if (!current) return "muted";
  if (observation.goal?.status === "complete") return "success";
  if (observation.goal?.status === "blocked") return "warning";
  return "muted";
}

function accounting(goal: GoalObservation["goal"]): string {
  if (!goal) return "";
  const parts: string[] = [];
  if (goal.tokensUsed !== undefined) parts.push(`${goal.tokensUsed.toLocaleString()} tokens used`);
  if (goal.tokenBudget != null) parts.push(`${goal.tokenBudget.toLocaleString()} token budget`);
  return parts.join(" · ");
}

export function buildGoalPresentation(observation: GoalObservation, connection: GoalConnection) {
  const online = connection === "online";
  const current = online && observation.availability === "ready";
  const status = statusLabel(observation);
  const availability = availabilityLabel(observation, connection);
  let badgeLabel = status;
  if (availability) {
    badgeLabel = availability;
    if (observation.goal) badgeLabel += ` · last known ${status.toLowerCase()}`;
  }
  return {
    online,
    current,
    badgeLabel,
    variant: badgeVariant(observation, current),
    accounting: accounting(observation.goal),
    limited:
      observation.goal?.status === "usageLimited" || observation.goal?.status === "budgetLimited",
    actions: goalActions(observation),
  };
}
