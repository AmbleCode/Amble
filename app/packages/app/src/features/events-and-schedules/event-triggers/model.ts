import {
  EVENT_TRIGGER_INSTRUCTION_MAX,
  EVENT_TRIGGER_NAME_MAX,
  EVENT_TRIGGER_SENDERS_MAX,
  type EventTriggerSenders,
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

export type AudienceChoice = "members" | "contributors" | "everyone" | "specific";
/**
 * `null` follows the event's own default. `unset` is a trigger nobody has chosen for yet, which has
 * none. `keep` is a stored list this form cannot show, left as it is.
 */
export type DraftAudience = AudienceChoice | "unset" | "keep" | null;

const MEMBERS: NonNullable<EventTriggerSenders["associations"]> = [
  "OWNER",
  "MEMBER",
  "COLLABORATOR",
];
const CONTRIBUTORS: NonNullable<EventTriggerSenders["associations"]> = [...MEMBERS, "CONTRIBUTOR"];
/** Events whose sender wrote what they carry, so GitHub says how that person relates to the repository. */
const AUTHORED_EVENTS = new Set(["pull_request.opened", "issues.opened"]);
const limitable = (source: SourceChoice | null) => source === "github" || source === "linear";

/** What "who can start it" offers for this source and these events. Empty when there is no sender. */
export function audienceChoices(
  source: SourceChoice | null,
  events: readonly string[],
): readonly AudienceChoice[] {
  if (!limitable(source)) return [];
  const authored =
    source === "github" && events.length > 0 && events.every((e) => AUTHORED_EVENTS.has(e));
  return authored ? ["members", "contributors", "everyone", "specific"] : ["everyone", "specific"];
}

/**
 * Repository members when every event can be limited that way, everyone when none can. A mix has
 * no default, so adding an event never widens who can start it without the Owner saying so.
 */
export function defaultAudience(
  source: SourceChoice | null,
  events: readonly string[],
): AudienceChoice | null {
  if (!limitable(source)) return null;
  if (source === "linear") return "everyone";
  if (events.every((event) => AUTHORED_EVENTS.has(event)))
    return events.length > 0 ? "members" : null;
  return events.some((event) => AUTHORED_EVENTS.has(event)) ? null : "everyone";
}

export function shownAudience(draft: EventTriggerDraft): AudienceChoice | "keep" | null {
  if (draft.audience === "unset") return null;
  return draft.audience ?? defaultAudience(draft.source, draft.events);
}

export function parsePeople(source: SourceChoice | null, text: string): string[] {
  const people = text
    .split(/[\s,]+/u)
    .map((entry) => (source === "github" ? entry.replace(/^@/u, "") : entry))
    .filter((entry) => entry !== "" && entry !== "*");
  return [...new Set(people)];
}

/** The wire form of a choice. Everyone is written out, so it is never mistaken for no choice. */
export function sendersFor(draft: EventTriggerDraft): EventTriggerSenders | null {
  if (!limitable(draft.source)) return null;
  switch (shownAudience(draft)) {
    case "members":
      return { associations: [...MEMBERS] };
    case "contributors":
      return { associations: [...CONTRIBUTORS] };
    case "everyone":
      return { users: ["*"] };
    case "specific":
      return { users: parsePeople(draft.source, draft.people) };
    default:
      return null;
  }
}

const sameSet = (left: readonly string[] = [], right: readonly string[] = []) =>
  left.length === right.length && left.every((entry) => right.includes(entry));

/** What a stored list amounts to in this form. */
export function audienceOf(senders: EventTriggerSenders | undefined): {
  audience: Exclude<DraftAudience, null>;
  people: string;
} {
  const { users, associations } = senders ?? {};
  if ((users && users.length === 0) || (!users && !associations))
    return { audience: "unset", people: "" };
  const anyone = !users || users.includes("*");
  if (!associations)
    return anyone
      ? { audience: "everyone", people: "" }
      : { audience: "specific", people: users!.join(", ") };
  if (anyone && sameSet(associations, MEMBERS)) return { audience: "members", people: "" };
  if (anyone && sameSet(associations, CONTRIBUTORS))
    return { audience: "contributors", people: "" };
  return { audience: "keep", people: "" };
}

/** True for a GitHub or Linear trigger that admits nobody until the Owner chooses. */
export function needsSenders(view: EventTriggerViewWire): boolean {
  return (
    view.source.kind === "vendor" &&
    view.source.provider !== "sentry" &&
    audienceOf(view.source.senders).audience === "unset"
  );
}

function audienceError(draft: EventTriggerDraft): DraftError | null {
  if (!limitable(draft.source)) return null;
  const shown = shownAudience(draft);
  if (shown === "keep") return null;
  if (!shown || !audienceChoices(draft.source, draft.events).includes(shown)) return "errSenders";
  if (shown !== "specific") return null;
  const people = parsePeople(draft.source, draft.people);
  const fits =
    people.length > 0 &&
    people.length <= EVENT_TRIGGER_SENDERS_MAX &&
    people.every((entry) => entry.length <= 100);
  return fits ? null : "errPeople";
}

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
  audience: DraftAudience;
  /** Comma-separated GitHub logins or Linear user ids, for a `specific` audience. */
  people: string;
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
  audience: null,
  people: "",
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
  | "errSenders"
  | "errPeople"
  | "errExpiry";

const SECRET_MIN = 8;
const SECRET_MAX = 256;

/**
 * The first problem with a draft, or null. `editing` skips the fields fixed at creation.
 * `limitsSenders` is false for a computer that cannot hold a sender list; none is asked for then.
 */
export function draftError(
  draft: EventTriggerDraft,
  editing = false,
  limitsSenders = true,
): DraftError | null {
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
  return limitsSenders ? audienceError(draft) : null;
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
  limitsSenders = true,
): Extract<EventTriggersRequest, { action: "create" }> | null {
  if (
    draftError(draft, false, limitsSenders) !== null ||
    !draft.mode ||
    !draft.source ||
    draft.expiresInDays === null
  )
    return null;
  const senders = limitsSenders ? sendersFor(draft) : null;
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
            ...(senders ? { senders } : {}),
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
    ...(view.source.kind === "vendor" && view.source.provider !== "sentry"
      ? audienceOf(view.source.senders)
      : {}),
  };
}

/** Only what the Owner changed is sent; a renewal is sent only when a length was chosen. */
export function updateRequest(
  view: EventTriggerViewWire,
  draft: EventTriggerDraft,
  limitsSenders = true,
): Extract<EventTriggersRequest, { action: "update" }> | null {
  if (draftError(draft, true, limitsSenders) !== null) return null;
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
    const senders = limitsSenders ? sendersFor(draft) : null;
    const stored = view.source.senders;
    if (
      senders &&
      !(
        stored &&
        sameSet(senders.users, stored.users) &&
        sameSet(senders.associations, stored.associations)
      )
    )
      request.senders = senders;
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
  const code = /\b(?:EVENT_TRIGGER|BOT)_[A-Z_]+\b/.exec(text)?.[0] ?? "EVENT_TRIGGER_UNAVAILABLE";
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
