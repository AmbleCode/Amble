import { redactForArchive } from "../../safety/secret-redaction/index.js";
/**
 * Label contract shared by the host service and the app notice. Labels are
 * presentation/request state only: accepting a suggestion never grants
 * authority. The service re-runs the existing authorization and admission path.
 */
export const HANDOFF_STATE = "amble.context-handoff.state";
export const HANDOFF_NEXT = "amble.context-handoff.next";
export const HANDOFF_PREVIOUS = "amble.context-handoff.previous";

export const HANDOFF_SUGGESTION = "amble.context-handoff.suggestion";
export const HANDOFF_SUGGESTION_ID = "amble.context-handoff.suggestion-id";
export const HANDOFF_SUGGESTION_DISMISSED = "amble.context-handoff.suggestion-dismissed";
export const HANDOFF_ACCEPT = "amble.context-handoff.accept";

export const HANDOFF_SUMMARY = "amble.context-handoff.summary";
export const HANDOFF_PLAN = "amble.context-handoff.plan";
export const HANDOFF_ASSIGNMENTS = "amble.context-handoff.assignments";
export const HANDOFF_PENDING = "amble.context-handoff.pending-checks";

export const PRESERVED_SUMMARY_LIMIT = 600;
export const PRESERVED_SECTION_LIMIT = 600;

/** Explicit task boundaries, never a provider compaction inference. */
export type HandoffBoundaryKind = "research-to-implementation" | "milestone-review";

export interface HandoffSuggestion {
  kind: HandoffBoundaryKind;
  /** Stable identity of the boundary evidence; used for dedupe and acceptance. */
  id: string;
  /** Completed turn that produced the evidence, when the host observed one. */
  turnId?: string | null;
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

const BOUNDARY_KINDS: readonly HandoffBoundaryKind[] = [
  "research-to-implementation",
  "milestone-review",
];

export function parseBoundaryKind(value: string | undefined): HandoffBoundaryKind | undefined {
  return BOUNDARY_KINDS.find((kind) => kind === value);
}

export function readHandoffSuggestion(
  labels: Readonly<Record<string, string>>,
): HandoffSuggestion | undefined {
  const kind = parseBoundaryKind(labels[HANDOFF_SUGGESTION]);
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

/** Stable integration reader for host-side status surfaces. */
export function readHandoffView(labels: Readonly<Record<string, string>>): HandoffView {
  const suggestion = readHandoffSuggestion(labels);
  const preserved = readPreservedHandoff(labels);
  return {
    ...(suggestion ? { suggestion } : {}),
    ...(preserved ? { preserved } : {}),
  };
}

/** Clears suggestion state. Dismissal keeps a separate durable marker. */
export function clearedSuggestionLabels(): Record<string, string> {
  return {
    [HANDOFF_SUGGESTION]: "",
    [HANDOFF_SUGGESTION_ID]: "",
    [HANDOFF_ACCEPT]: "",
  };
}

export function suggestionLabels(suggestion: HandoffSuggestion): Record<string, string> {
  return {
    [HANDOFF_SUGGESTION]: suggestion.kind,
    [HANDOFF_SUGGESTION_ID]: suggestion.id,
    [HANDOFF_ACCEPT]: "",
  };
}

function clip(text: string, limit: number): string {
  const characters = Array.from(text.trim());
  if (characters.length <= limit) return characters.join("");
  return `${characters.slice(0, Math.max(0, limit - 3)).join("")}...`;
}

/** Bounded inspectable copy. The full summary stays in the canonical conversation. */
export function preservedHandoffLabels(value: PreservedHandoff): Record<string, string> {
  return {
    [HANDOFF_SUMMARY]: clip(redactForArchive(value.summary), PRESERVED_SUMMARY_LIMIT),
    ...(value.plan ? { [HANDOFF_PLAN]: clip(value.plan, PRESERVED_SECTION_LIMIT) } : {}),
    ...(value.assignments
      ? { [HANDOFF_ASSIGNMENTS]: clip(value.assignments, PRESERVED_SECTION_LIMIT) }
      : {}),
    ...(value.pendingChecks
      ? { [HANDOFF_PENDING]: clip(value.pendingChecks, PRESERVED_SECTION_LIMIT) }
      : {}),
  };
}
