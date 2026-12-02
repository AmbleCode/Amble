/**
 * App-side mirror of the host label contract. Labels are request/presentation
 * state, not authority; the host re-checks scope and admission before acting.
 */
export const HANDOFF_STATE = "lyre.context-handoff.state";
export const HANDOFF_NEXT = "lyre.context-handoff.next";
export const HANDOFF_PREVIOUS = "lyre.context-handoff.previous";
export const HANDOFF_SUGGESTION = "lyre.context-handoff.suggestion";
export const HANDOFF_SUGGESTION_ID = "lyre.context-handoff.suggestion-id";
export const HANDOFF_SUGGESTION_DISMISSED = "lyre.context-handoff.suggestion-dismissed";
export const HANDOFF_ACCEPT = "lyre.context-handoff.accept";
export const HANDOFF_SUMMARY = "lyre.context-handoff.summary";
export const HANDOFF_PLAN = "lyre.context-handoff.plan";
export const HANDOFF_ASSIGNMENTS = "lyre.context-handoff.assignments";
export const HANDOFF_PENDING = "lyre.context-handoff.pending-checks";

export type HandoffBoundaryKind = "research-to-implementation" | "milestone-review";

export interface HandoffSuggestion {
  kind: HandoffBoundaryKind;
  id: string;
}

export interface PreservedHandoff {
  summary: string;
  plan?: string;
  assignments?: string;
  pendingChecks?: string;
}

export interface HandoffView {
  suggestion?: HandoffSuggestion;
  preserved?: PreservedHandoff;
}

function kindOf(value: string | undefined): HandoffBoundaryKind | undefined {
  if (value === "research-to-implementation" || value === "milestone-review") return value;
  return undefined;
}

export function readHandoffSuggestion(
  labels: Readonly<Record<string, string>>,
): HandoffSuggestion | undefined {
  const kind = kindOf(labels[HANDOFF_SUGGESTION]);
  const id = labels[HANDOFF_SUGGESTION_ID]?.trim();
  return kind && id ? { kind, id } : undefined;
}

export function readPreservedHandoff(
  labels: Readonly<Record<string, string>>,
): PreservedHandoff | undefined {
  const summary = labels[HANDOFF_SUMMARY]?.trim();
  if (!summary) return undefined;
  const plan = labels[HANDOFF_PLAN]?.trim();
  const assignments = labels[HANDOFF_ASSIGNMENTS]?.trim();
  const pendingChecks = labels[HANDOFF_PENDING]?.trim();
  return {
    summary,
    ...(plan ? { plan } : {}),
    ...(assignments ? { assignments } : {}),
    ...(pendingChecks ? { pendingChecks } : {}),
  };
}

export function suggestionTitle(kind: HandoffBoundaryKind): string {
  return kind === "research-to-implementation"
    ? "Research finished. Start implementation with a fresh context?"
    : "Milestone or review finished. Continue with a fresh context?";
}

export function readHandoffView(labels: Readonly<Record<string, string>>): HandoffView {
  const suggestion = readHandoffSuggestion(labels);
  const preserved = readPreservedHandoff(labels);
  return {
    ...(suggestion ? { suggestion } : {}),
    ...(preserved ? { preserved } : {}),
  };
}
