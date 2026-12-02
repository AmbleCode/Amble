import {
  EVENT_TRIGGER_INSTRUCTION_MAX,
  EVENT_TRIGGER_NAME_MAX,
  type EventTriggerViewWire,
  type EventTriggersRequest,
} from "@getpaseo/protocol/event-triggers";
import { looksLikeSecret } from "../../agent-session/bots";

export type SourceChoice = "webhook" | "github" | "linear" | "sentry";
export type ModeChoice = "ask" | "act";
export type FilterName = "repo" | "label" | "project" | "conclusion";

/** The sources a trigger can listen to. Nothing is preselected. */
export const SOURCE_CHOICES: readonly SourceChoice[] = ["webhook", "github", "linear", "sentry"];
export const MODE_CHOICES: readonly ModeChoice[] = ["ask", "act"];
/** The Owner chooses how long a trigger lives; the host allows at most 31 days. */
export const EXPIRY_CHOICES: readonly number[] = [1, 7, 14, 31];

/** Event names are the sender's own identifiers and are shown as they are. */
export const VENDOR_EVENTS: Record<Exclude<SourceChoice, "webhook">, readonly string[]> = {
  github: [
    "pull_request.opened",
    "pull_request.closed",
    "issues.opened",
    "workflow_run.completed",
    "push",
  ],
  linear: ["issue.created", "issue.updated", "comment.created"],
  sentry: ["issue.created", "issue.resolved", "error.created"],
};
export const VENDOR_FILTERS: Record<Exclude<SourceChoice, "webhook">, readonly FilterName[]> = {
  github: ["repo", "label", "conclusion"],
  linear: ["label", "project"],
  sentry: ["project"],
};

/** Every field starts empty or off. */
export interface EventTriggerDraft {
  name: string;
  instruction: string;
  mode: ModeChoice | null;
  source: SourceChoice | null;
  secret: string;
  events: string[];
  filters: Partial<Record<FilterName, string>>;
  expiresInDays: number | null;
}
export const emptyEventTriggerDraft = (): EventTriggerDraft => ({
  name: "",
  instruction: "",
  mode: null,
  source: null,
  secret: "",
  events: [],
  filters: {},
  expiresInDays: null,
});

export type DraftError =
  | "errName"
  | "errInstruction"
  | "errTooLong"
  | "errSecretText"
  | "errMode"
  | "errSource"
  | "errSecret"
  | "errEvents"
  | "errExpiry";

const SECRET_MIN = 8;
const SECRET_MAX = 256;

/** The first problem with a draft, or null. `editing` skips the fields fixed at creation. */
export function draftError(draft: EventTriggerDraft, editing = false): DraftError | null {
  const name = draft.name.trim();
  const instruction = draft.instruction.trim();
  if (!name) return "errName";
  if (name.length > EVENT_TRIGGER_NAME_MAX) return "errTooLong";
  if (!instruction) return "errInstruction";
  if (instruction.length > EVENT_TRIGGER_INSTRUCTION_MAX) return "errTooLong";
  if (looksLikeSecret(name) || looksLikeSecret(instruction)) return "errSecretText";
  if (!editing) {
    if (!draft.mode) return "errMode";
    if (!draft.source) return "errSource";
    if (draft.expiresInDays === null) return "errExpiry";
  }
  if (draft.source && draft.source !== "webhook") {
    if (!editing && (draft.secret.length < SECRET_MIN || draft.secret.length > SECRET_MAX))
      return "errSecret";
    if (draft.events.length === 0) return "errEvents";
  }
  return null;
}

function cleanFilters(draft: EventTriggerDraft): Partial<Record<FilterName, string>> {
  const out: Partial<Record<FilterName, string>> = {};
  const allowed = draft.source && draft.source !== "webhook" ? VENDOR_FILTERS[draft.source] : [];
  for (const name of allowed) {
    const value = draft.filters[name]?.trim();
    if (value) out[name] = value;
  }
  return out;
}

export function createRequest(
  agentId: string,
  draft: EventTriggerDraft,
): Extract<EventTriggersRequest, { action: "create" }> | null {
  if (draftError(draft) !== null || !draft.mode || !draft.source || draft.expiresInDays === null)
    return null;
  return {
    action: "create",
    agentId,
    name: draft.name.trim(),
    instruction: draft.instruction.trim(),
    mode: draft.mode,
    expiresInDays: draft.expiresInDays,
    source:
      draft.source === "webhook"
        ? { kind: "webhook" }
        : {
            kind: "vendor",
            provider: draft.source,
            secret: draft.secret,
            events: draft.events,
            filters: cleanFilters(draft),
          },
  };
}

/** Editing starts from what the host holds. The secret is never sent back, so it is not in the draft. */
export function draftFromView(view: EventTriggerViewWire): EventTriggerDraft {
  return {
    ...emptyEventTriggerDraft(),
    name: view.name,
    instruction: view.instruction,
    mode: view.mode,
    source: view.source.kind === "webhook" ? "webhook" : view.source.provider,
    events: view.source.kind === "vendor" ? [...view.source.events] : [],
    filters: view.source.kind === "vendor" ? { ...view.source.filters } : {},
    expiresInDays: null,
  };
}

/** Only what the Owner changed is sent; a renewal is sent only when a length was chosen. */
export function updateRequest(
  view: EventTriggerViewWire,
  draft: EventTriggerDraft,
): Extract<EventTriggersRequest, { action: "update" }> | null {
  if (draftError(draft, true) !== null) return null;
  const request: Extract<EventTriggersRequest, { action: "update" }> = {
    action: "update",
    id: view.id,
  };
  if (draft.name.trim() !== view.name) request.name = draft.name.trim();
  if (draft.instruction.trim() !== view.instruction) request.instruction = draft.instruction.trim();
  if (view.source.kind === "vendor") {
    const sameEvents =
      draft.events.length === view.source.events.length &&
      draft.events.every(
        (event) => view.source.kind === "vendor" && view.source.events.includes(event),
      );
    if (!sameEvents) request.events = draft.events;
    const filters = cleanFilters(draft);
    if (JSON.stringify(filters) !== JSON.stringify(view.source.filters)) request.filters = filters;
  }
  if (draft.expiresInDays !== null) request.expiresInDays = draft.expiresInDays;
  return request;
}

export type Failure = "denied" | "limit" | "review" | "expired" | "notFound" | "invalid" | "failed";
const KNOWN: Record<string, Failure> = {
  EVENT_TRIGGER_DENIED: "denied",
  EVENT_TRIGGER_LIMIT: "limit",
  EVENT_TRIGGER_REVIEW_REQUIRED: "review",
  EVENT_TRIGGER_EXPIRED: "expired",
  EVENT_TRIGGER_NOT_FOUND: "notFound",
  EVENT_TRIGGER_INVALID: "invalid",
};
/** Only a diagnostic code is read from an error; nothing else the host or a sender wrote is shown. */
export function classifyFailure(error: unknown): { kind: Failure; code: string } {
  let text = "";
  if (error instanceof Error) text = error.message;
  else if (typeof error === "string") text = error;
  const code = /\b(?:EVENT_TRIGGER|SONG)_[A-Z_]+\b/.exec(text)?.[0] ?? "EVENT_TRIGGER_UNAVAILABLE";
  return { kind: KNOWN[code] ?? "failed", code };
}

export type StateKind = EventTriggerViewWire["state"];
export const STATE_TONE: Record<StateKind, "success" | "warning" | "muted"> = {
  on: "success",
  paused: "muted",
  expired: "warning",
  review: "warning",
  gone: "warning",
};

/** Whole days left, never negative. The exact time is not shown. */
export function daysLeft(expiresAt: string, now: number): number {
  const left = Date.parse(expiresAt) - now;
  return Number.isFinite(left) ? Math.max(0, Math.ceil(left / 86_400_000)) : 0;
}
