import type { PromptTaskMode } from "@amble/protocol/task-mode";
import type { HandoffBoundaryKind, HandoffSuggestion } from "./contracts.js";

export interface BoundaryGoal {
  id: string;
  status: "active" | "paused" | "blocked" | "usageLimited" | "budgetLimited" | "complete";
  workflowMode: PromptTaskMode;
  workflowNeedsUserTurn: boolean;
  revision: number;
}

export interface BoundaryTodo {
  total: number;
  completed: number;
}

export interface BoundaryEvidence {
  turnId: string | null;
  taskMode?: PromptTaskMode;
  goal?: BoundaryGoal;
  /** Text of the assistant message that closed the completed turn. */
  lastAssistantText?: string;
  /** Latest provider-reported todo snapshot for this conversation. */
  lastTodo?: BoundaryTodo;
}

const RESEARCH_MODES: ReadonlySet<PromptTaskMode> = new Set<PromptTaskMode>(["plan", "ask"]);

/**
 * Decides a task-boundary suggestion from explicit completed-turn evidence.
 * Lifecycle, pending permissions, running children and authority stay with the
 * caller; this function never reads provider compaction state.
 */
export function suggestHandoffBoundary(evidence: BoundaryEvidence): HandoffSuggestion | undefined {
  if (evidence.lastAssistantText?.trimStart().startsWith("<amble_task_complete/>"))
    return undefined;
  const kind = boundaryKind(evidence);
  return kind
    ? { kind, id: suggestionId(evidence, kind), turnId: evidence.turnId ?? null }
    : undefined;
}

function boundaryKind(evidence: BoundaryEvidence): HandoffBoundaryKind | undefined {
  if (evidence.taskMode && RESEARCH_MODES.has(evidence.taskMode))
    return "research-to-implementation";
  const completedTodo =
    evidence.lastTodo !== undefined &&
    evidence.lastTodo.total > 0 &&
    evidence.lastTodo.completed >= evidence.lastTodo.total;
  if (evidence.taskMode === "debug" || evidence.goal?.status === "complete" || completedTodo)
    return "milestone-review";
  return undefined;
}

function suggestionId(evidence: BoundaryEvidence, kind: HandoffBoundaryKind): string {
  // A fully completed todo list can persist across ordinary turns. Keep that
  // advisory stable so it is not rewritten or re-offered after every turn.
  const todo = evidence.lastTodo;
  const todoMilestone =
    todo !== undefined &&
    kind === "milestone-review" &&
    evidence.taskMode !== "debug" &&
    evidence.goal?.status !== "complete";
  const evidenceKey =
    todo && todoMilestone ? `todo:${todo.total}:${todo.completed}` : (evidence.turnId ?? "turn");
  return [
    kind,
    evidenceKey,
    evidence.goal?.id ?? "",
    String(evidence.goal?.revision ?? ""),
    evidence.taskMode ?? "",
  ].join("|");
}
