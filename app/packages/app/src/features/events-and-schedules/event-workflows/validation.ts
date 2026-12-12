import type { EventWorkflowSnapshot } from "@getpaseo/protocol/event-responsibilities";
export interface WorkflowFormState {
  conversationId: string;
  prompt: string;
  seconds: string;
  cost: string;
}
export function openWorkflowForm(snapshot: EventWorkflowSnapshot): WorkflowFormState {
  const saved = snapshot.reviewed;
  return {
    conversationId: saved?.conversationId ?? "",
    prompt:
      saved?.prompt ??
      "Diagnose the observed script failure and propose a repair within this workspace.",
    seconds: String(saved?.runningSeconds ?? 120),
    cost: saved?.reportedCostUsd == null ? "" : String(saved.reportedCostUsd),
  };
}
export function editWorkflowForm(
  state: WorkflowFormState,
  field: keyof WorkflowFormState,
  value: string,
): WorkflowFormState {
  return { ...state, [field]: value };
}
export function invalidWorkflowDraft(input: {
  conversationSelected: boolean;
  provider?: string;
  prompt: string;
  seconds: string;
  cost: string;
}) {
  const seconds = Number(input.seconds);
  const cost = input.cost.trim() ? Number(input.cost) : null;
  if (
    !input.conversationSelected ||
    !input.prompt.trim() ||
    input.prompt.length > 4096 ||
    !input.seconds.trim()
  )
    return true;
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 86400) return true;
  return (
    cost !== null &&
    (!Number.isFinite(cost) || cost <= 0 || cost > 100000 || input.provider !== "lyre-ai")
  );
}
export function matchesReviewedDraft(
  saved: EventWorkflowSnapshot["reviewed"],
  conversationId: string,
  prompt: string,
  seconds: number,
  cost: number | null,
) {
  return Boolean(
    saved &&
    saved.conversationId === conversationId &&
    saved.prompt === prompt.trim() &&
    saved.runningSeconds === seconds &&
    saved.reportedCostUsd === cost,
  );
}
