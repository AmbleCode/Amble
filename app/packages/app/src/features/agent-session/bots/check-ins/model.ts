import type { ScheduleRun, ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import {
  RUN_FREQUENCY_CRON,
  RUN_FREQUENCY_VALUES,
  runFrequencyValue,
  type RunFrequencyPreset,
} from "../bot-dock/run-frequency";
import {
  CHECK_IN_NAME_PREFIX,
  CHECK_IN_NEEDS_LABEL,
  checkInNeedsLine,
} from "@getpaseo/protocol/schedule/check-in";
import { hasPassphrase, maskPassphrases } from "@/features/safety/secret-redaction";

export {
  CHECK_IN_UNANSWERED_PAUSE_MS,
  isCheckInUnanswered,
} from "@getpaseo/protocol/schedule/check-in";

/**
 * Check-ins are Bot schedules on the open chat (the existing schedule owner, floor, cap, auto-pause,
 * receipts and run audit) with a fixed name marker. Nothing here starts a timer or a request.
 * Stage 5 slice 1; "Only tell you" and the 15 minute floor already
 * enforced by the host schedule guard apply.
 */
export const CHECK_IN_PREFIX = "Check-in";
/** The line a check-in ends with when something needs the Owner; an item is read from it. */
export const NEEDS_YOU_LABEL = CHECK_IN_NEEDS_LABEL;
const PERIODIC_PREFIX = CHECK_IN_NAME_PREFIX;
const MANUAL_PREFIX = `${CHECK_IN_PREFIX} (on request): `;
export const SUBJECT_MAX = 120;
export const FOCUS_MAX = 600;
export const RESULT_EXCERPT_MAX = 280;
/** More than this many are summarized, with a link to the full schedule list. */
export const CHECK_IN_LIST_MAX = 8;

export type CheckInTrigger = "schedule" | "source" | "manual";
export const CADENCE_CHOICES: readonly RunFrequencyPreset[] = RUN_FREQUENCY_VALUES;

export interface CheckInDraft {
  subject: string;
  focus: string;
  /** Null until the Owner chooses: there is no default trigger and no default cadence. */
  trigger: CheckInTrigger | null;
  cadence: RunFrequencyPreset | null;
}
export const emptyCheckInDraft = (): CheckInDraft => ({
  subject: "",
  focus: "",
  trigger: null,
  cadence: null,
});

export type CheckInDraftError =
  | "subject_required"
  | "subject_too_long"
  | "focus_too_long"
  | "secret"
  | "trigger_required"
  | "cadence_required"
  | "source_in_tasks";

const SECRET_PATTERNS: readonly RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/i,
  /\b(?:sk|pk|rk|ghp|gho|ghs|xox[abp]|AKIA)[-_A-Za-z0-9]{12,}/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/,
  /\b(?:password|passwd|secret|token|api[_-]?key|authorization)\b["']?\s*[:=]\s*\S+/i,
];
const MASK_PATTERNS: readonly RegExp[] = SECRET_PATTERNS.map(
  (pattern) => new RegExp(pattern.source, pattern.flags.replace("g", "") + "g"),
);

/** True when the text looks like it carries a credential. Used on what the Owner types. */
export function looksLikeSecret(text: string): boolean {
  return SECRET_PATTERNS.some((pattern) => pattern.test(text)) || hasPassphrase(text);
}
/** Masks credential-shaped text for display; host output is shown through this too. */
export function maskForDisplay(text: string): string {
  let out = maskPassphrases(text);
  for (const pattern of MASK_PATTERNS) out = out.replace(pattern, "[redacted]");
  return out;
}

/** The first problem with a draft, or null when it can be saved as a check-in. */
export function checkInDraftError(draft: CheckInDraft): CheckInDraftError | null {
  const subject = draft.subject.trim();
  const focus = draft.focus.trim();
  if (!subject) return "subject_required";
  if (subject.length > SUBJECT_MAX) return "subject_too_long";
  if (focus.length > FOCUS_MAX) return "focus_too_long";
  if (looksLikeSecret(subject) || looksLikeSecret(focus)) return "secret";
  if (!draft.trigger) return "trigger_required";
  if (draft.trigger === "source") return "source_in_tasks";
  if (draft.trigger === "schedule" && !draft.cadence) return "cadence_required";
  return null;
}

/**
 * What the saved schedule sends each time. It asks the Bot to look and report; this is an
 * instruction, not an enforcement. The chat's own permission mode still decides what it may do.
 */
export function buildCheckInPrompt(draft: Pick<CheckInDraft, "subject" | "focus">): string {
  const focus = draft.focus.trim();
  return [
    `Check-in on: ${draft.subject.trim()}`,
    focus ? `Look for: ${focus}` : null,
    "Look only. Do not change, send, delete or buy anything, and do not ask me to approve an action from this check-in.",
    "Reply in at most three short sentences: what you looked at, what you found, and whether I need to do anything. If you could not look, say so plainly. Never include passwords, keys or tokens.",
    `End with one last line that starts with "${NEEDS_YOU_LABEL}" followed by the one thing I should do, in a few words, or "${NEEDS_YOU_LABEL} nothing".`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

export function checkInName(draft: Pick<CheckInDraft, "subject" | "trigger">): string {
  return `${draft.trigger === "manual" ? MANUAL_PREFIX : PERIODIC_PREFIX}${draft.subject.trim()}`;
}

export function cronForCadence(cadence: RunFrequencyPreset): string {
  return RUN_FREQUENCY_CRON[cadence];
}

export function isCheckInSchedule(schedule: ScheduleSummary, agentId?: string): boolean {
  return (
    schedule.target.type === "agent" &&
    (agentId === undefined || schedule.target.agentId === agentId) &&
    typeof schedule.name === "string" &&
    (schedule.name.startsWith(PERIODIC_PREFIX) || schedule.name.startsWith(MANUAL_PREFIX))
  );
}

export interface CheckInRow {
  id: string;
  subject: string;
  trigger: "schedule" | "manual";
  paused: boolean;
  /** The preset when the saved cadence is one of ours, else null (shown as a custom schedule). */
  cadence: RunFrequencyPreset | null;
  nextRunAt: string | null;
}

export function checkInRow(schedule: ScheduleSummary): CheckInRow {
  const manual = schedule.name?.startsWith(MANUAL_PREFIX) === true;
  const value = runFrequencyValue(schedule.cadence);
  return {
    id: schedule.id,
    subject: (schedule.name ?? "").slice(manual ? MANUAL_PREFIX.length : PERIODIC_PREFIX.length),
    trigger: manual ? "manual" : "schedule",
    paused: schedule.status !== "active",
    cadence: value === "off" || value === "custom" ? null : value,
    nextRunAt: schedule.status === "active" ? schedule.nextRunAt : null,
  };
}

export interface CheckInResult {
  status: "running" | "succeeded" | "failed";
  at: string;
  /** Host-recorded output, masked and bounded. Null when the host recorded none. */
  excerpt: string | null;
  /** What the run said needs the Owner, from its closing "Needs you:" line. Masked and bounded. */
  needs: string | null;
}

export const NEEDS_MAX = 200;
/** The last "Needs you:" line of host-recorded output, or null when none or "nothing". */
export function needsFromOutput(output: string | null | undefined): string | null {
  const found = checkInNeedsLine(output);
  if (!found) return null;
  const masked = maskForDisplay(found.replace(/\s+/g, " "));
  return masked.length > NEEDS_MAX ? `${masked.slice(0, NEEDS_MAX)}…` : masked;
}

/**
 * The newest run the host recorded. Absent runs mean nothing is claimed: the caller shows "nothing
 * has run yet" and never infers a check-in from a request that was sent.
 */
export function latestResult(runs: readonly ScheduleRun[]): CheckInResult | null {
  let newest: ScheduleRun | null = null;
  for (const run of runs) {
    if (!newest || Date.parse(run.startedAt) >= Date.parse(newest.startedAt)) newest = run;
  }
  if (!newest) return null;
  const text = (newest.status === "failed" ? null : newest.output)?.replace(/\s+/g, " ").trim();
  const masked = text ? maskForDisplay(text) : "";
  let excerpt: string | null = null;
  if (masked)
    excerpt =
      masked.length > RESULT_EXCERPT_MAX ? `${masked.slice(0, RESULT_EXCERPT_MAX)}…` : masked;
  const needs = newest.status === "succeeded" ? needsFromOutput(newest.output) : null;
  return { status: newest.status, at: newest.endedAt ?? newest.startedAt, excerpt, needs };
}

/** The newest runs as results, newest first. */
export function recentResults(runs: readonly ScheduleRun[], limit: number): CheckInResult[] {
  return [...runs]
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .slice(0, limit)
    .flatMap((run) => latestResult([run]) ?? []);
}

export type CheckInFailure =
  | "busy"
  | "paused"
  | "floor"
  | "cap"
  | "denied"
  | "duplicate"
  | "failed";
/** Maps a host error string to a fixed message kind. Only the code is kept, never raw text. */
export function classifyCheckInError(error: unknown): { kind: CheckInFailure; code: string } {
  let text = "";
  if (error instanceof Error) text = error.message;
  else if (typeof error === "string") text = error;
  const code = /\b(?:SCHEDULE|BOT)_[A-Z_]+\b/.exec(text)?.[0] ?? "CHECK_IN_UNAVAILABLE";
  if (code.endsWith("TARGET_BUSY") || code.endsWith("RUN_IN_PROGRESS"))
    return { kind: "busy", code };
  if (code === "BOT_RUNTIME_PAUSED") return { kind: "paused", code };
  if (code.includes("CADENCE_BELOW_FLOOR")) return { kind: "floor", code };
  if (code.includes("ENABLED_CAP")) return { kind: "cap", code };
  if (/denied|forbidden|not allowed|permission/i.test(text)) return { kind: "denied", code };
  return { kind: "failed", code };
}

/** One subject, one way of writing it: case, spacing and Unicode width do not make a second check-in. */
export function checkInSubjectKey(subject: string): string {
  return subject.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
}

export interface ExistingCheckIn {
  id: string;
  /** The saved schedule name, shown to the Owner as is. */
  name: string;
  subject: string;
  paused: boolean;
}
/**
 * The check-in on this chat that already watches the subject, paused or not. A new one on the same
 * subject is refused with its name (one place to change it), never merged or replaced.
 */
export function findDuplicateCheckIn(
  schedules: readonly ScheduleSummary[],
  agentId: string,
  subject: string,
): ExistingCheckIn | null {
  const wanted = checkInSubjectKey(subject);
  if (!wanted) return null;
  for (const schedule of schedules) {
    if (!isCheckInSchedule(schedule, agentId)) continue;
    const row = checkInRow(schedule);
    if (checkInSubjectKey(row.subject) === wanted)
      return {
        id: schedule.id,
        name: schedule.name ?? row.subject,
        subject: row.subject,
        paused: row.paused,
      };
  }
  return null;
}
/** Thrown where a duplicate was refused; carries the existing check-in so the message can name it. */
export class DuplicateCheckInError extends Error {
  readonly existing: ExistingCheckIn;
  constructor(existing: ExistingCheckIn) {
    super("CHECK_IN_DUPLICATE");
    this.existing = existing;
  }
}

/** The offer a Bot made, read from the tool's own completed result and nothing else. */
export interface CheckInOffer {
  subject: string;
  focus: string;
  link: string | null;
}
const OFFER_TOOL = "offer_check_in";
const MAX_DEPTH = 5;
function findOffer(value: unknown, depth = 0): Record<string, unknown> | null {
  if (depth > MAX_DEPTH || value === null || value === undefined) return null;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text.startsWith("{") && !text.startsWith("[")) return null;
    try {
      return findOffer(JSON.parse(text), depth + 1);
    } catch {
      return null;
    }
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findOffer(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.type === "offered" && typeof record.subject === "string") return record;
  for (const key of ["structuredContent", "content", "output", "result", "text"]) {
    const found = findOffer(record[key], depth + 1);
    if (found) return found;
  }
  return null;
}
/**
 * A card is drawn only for a finished call whose result says `offered`, with the text checked again
 * here (bounds, credential shape, http(s) link). A failed, pending or malformed call draws nothing.
 */
export function parseCheckInOffer(
  toolName: string,
  status: string,
  detail: { type?: string; output?: unknown } | undefined,
): CheckInOffer | null {
  if ((toolName.split(/__|[.:/]/).pop() ?? toolName) !== OFFER_TOOL) return null;
  if (status !== "completed" || detail?.type !== "unknown") return null;
  const found = findOffer(detail.output);
  if (!found) return null;
  const subject = typeof found.subject === "string" ? found.subject.trim() : "";
  const focus = typeof found.focus === "string" ? found.focus.trim() : "";
  if (!subject || subject.length > SUBJECT_MAX || focus.length > FOCUS_MAX) return null;
  if (looksLikeSecret(subject) || looksLikeSecret(focus)) return null;
  let link: string | null = null;
  if (typeof found.link === "string" && found.link) {
    try {
      const url = new URL(found.link);
      if (url.protocol === "https:" || url.protocol === "http:") link = url.origin + url.pathname;
    } catch {
      link = null;
    }
  }
  return { subject, focus, link };
}

export interface CheckInItem {
  /** Stable for one check-in's one recorded run: schedule id and the run time. */
  key: string;
  scheduleId: string;
  subject: string;
  text: string;
  at: string;
}
/** How a hidden item is remembered on this device. */
export const itemDismissalKey = (key: string) => `item:${key}`.slice(0, 400);
/** Open items: the latest host-recorded run of each check-in that said something needs the Owner. */
export function checkInItems(
  entries: ReadonlyArray<{ row: CheckInRow; result: CheckInResult | null }>,
  hidden: ReadonlySet<string>,
): CheckInItem[] {
  const items: CheckInItem[] = [];
  for (const { row, result } of entries) {
    if (!result?.needs) continue;
    const key = `${row.id}:${result.at}`;
    if (hidden.has(itemDismissalKey(key))) continue;
    items.push({
      key,
      scheduleId: row.id,
      subject: row.subject,
      text: result.needs,
      at: result.at,
    });
  }
  return items;
}

/** The message "Work on it" puts in the Owner's own message box. The Owner reads it and sends it. */
export function workOnItMessage(item: CheckInItem): { marker: string; text: string } {
  return {
    marker: `From my check-in on “${item.subject}” (${item.at.slice(0, 10)}):`,
    text: `${item.text}

Please work on this.`,
  };
}
