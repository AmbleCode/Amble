import type { ScheduleCadence, ScheduleSummary } from "@getpaseo/protocol/schedule/types";

/**
 * The host's own recognition of an automatic continuation: a one-time schedule on an existing chat,
 * named and worded by Auto Restart. The name is what the Waiting section reads, so the two must stay
 * in step with `features/routing/auto-restart/schedule.ts`.
 */
export const AUTO_RESTART_NAME_PREFIX = "Auto Restart: ";
export const AUTO_RESTART_PROMPT =
  "Usage is available again after an account limit. Continue the interrupted request from where " +
  "it stopped, without repeating work that already finished. If it never started, answer the " +
  "last message in this chat. Provider subagents cannot be resumed; re-check any you started. " +
  "Child chats listed in the continuation details keep their own plans; do not create another.";
/** The prompt earlier hosts saved; a pending continuation must still be recognised. */
export const AUTO_RESTART_PROMPT_LEGACY =
  "Usage is available again after an account limit. Continue the interrupted request from where " +
  "it stopped, without repeating work that already finished. If it never started, answer the " +
  "last message in this chat.";

/** How far "in 10 minutes" moves a waiting row. */
export const LATER_BY_MS = 10 * 60_000;

export function isAutoRestartPrompt(prompt: string): boolean {
  return prompt === AUTO_RESTART_PROMPT || prompt === AUTO_RESTART_PROMPT_LEGACY;
}

export function isAutoRestartSchedule(
  schedule: Pick<ScheduleSummary, "name" | "prompt" | "target">,
): boolean {
  return (
    schedule.target.type === "agent" &&
    isAutoRestartPrompt(schedule.prompt) &&
    schedule.name?.startsWith(AUTO_RESTART_NAME_PREFIX) === true
  );
}

/**
 * "Auto Restart: will continue at 3:00 PM on Gemini Key" names the account to wait on. Ordinary
 * one-time schedules have no account in the record, so they get none rather than a guess.
 */
export function autoRestartAccount(name: string | null): string | null {
  const match = name?.match(/ on ([^,]+)$/);
  return match?.[1]?.trim() || null;
}

/** The host names a chat's daemon background item `daemon:heartbeat:<scheduleId>`. */
export function scheduleIdFromBackgroundItemId(itemId: string): string | null {
  for (const prefix of ["daemon:heartbeat:", "heartbeat:"]) {
    if (itemId.startsWith(prefix)) return itemId.slice(prefix.length) || null;
  }
  return null;
}

/** A one-time run set for now, through the schedule service's usual idle and approval gate. */
export function cadenceAt(ms: number): Extract<ScheduleCadence, { type: "at" }> {
  return { type: "at", at: new Date(ms).toISOString() };
}

export function cadenceIn(now: number, delayMs: number): Extract<ScheduleCadence, { type: "at" }> {
  return cadenceAt(now + delayMs);
}

export interface WaitingAgent {
  title: string | null;
  provider: string | null;
}

export type WaitingKind = "waiting" | "not-sent";

export interface WaitingRow {
  /** `${serverId}:${scheduleId}`, stable across renders. */
  key: string;
  schedule: ScheduleSummary & { serverId: string; serverName: string };
  kind: WaitingKind;
  /** When it is due, or was due for "Not sent". */
  at: string;
  title: string;
  account: string | null;
  serverName: string;
}

export interface WaitingRowsInput {
  schedules: readonly (ScheduleSummary & { serverId: string; serverName: string })[];
  /** The client agent directory, keyed by `${serverId}:${agentId}`. */
  agents: ReadonlyMap<string, WaitingAgent>;
  /** Hosts whose agent directory has loaded at least once; others are not judged gone yet. */
  agentDirectoryReady: ReadonlySet<string>;
}

function agentKey(serverId: string, agentId: string): string {
  return `${serverId}:${agentId}`;
}

/**
 * Everything waiting across chats: one-time schedules on an existing chat, and automatic
 * continuations the host kept after a stop mid-send ("Not sent"). The chat directory decides
 * whether a chat still exists; a host that has not loaded it yet is not treated as empty.
 *
 * A completed automatic continuation is still listed only when the host kept it because the run
 * was interrupted. A delivered continuation is removed by the chat's own turn, so one that remains
 * is the "Not sent" case. See `isNotSentAutoRestart` on the host.
 */
function waitingKindOf(schedule: WaitingRow["schedule"], automatic: boolean): WaitingKind | null {
  if (schedule.status === "active" && (schedule.cadence.type === "atReset" || schedule.nextRunAt))
    return "waiting";
  // A claimed-but-interrupted one-shot has a failed run but no `lastRunAt`: recovery never
  // finished the send, so the host leaves it for the owner.
  if (schedule.status === "completed" && (automatic || schedule.lastRunInterrupted))
    return "not-sent";
  return null;
}

/** A reset row waits on the resolved window; before the first reading it holds its anchor. */
function waitingTimeOf(schedule: WaitingRow["schedule"], kind: WaitingKind): string {
  if (schedule.cadence.type === "atReset")
    return schedule.nextRunAt ?? schedule.cadence.anchorResetsAt;
  if (kind === "waiting") return schedule.nextRunAt ?? "";
  return schedule.cadence.type === "at" ? schedule.cadence.at : (schedule.nextRunAt ?? "");
}

export function waitingRows(input: WaitingRowsInput): WaitingRow[] {
  const waiting: WaitingRow[] = [];
  const notSent: WaitingRow[] = [];
  for (const schedule of input.schedules) {
    if (
      schedule.target.type !== "agent" ||
      (schedule.cadence.type !== "at" && schedule.cadence.type !== "atReset")
    )
      continue;
    const { serverId, serverName, id } = schedule;
    const { agentId } = schedule.target;
    const agent = input.agents.get(agentKey(serverId, agentId));
    if (!agent && input.agentDirectoryReady.has(serverId)) continue;

    const kind = waitingKindOf(schedule, isAutoRestartSchedule(schedule));
    if (!kind) continue;

    const row: WaitingRow = {
      key: `${serverId}:${id}`,
      schedule,
      kind,
      at: waitingTimeOf(schedule, kind),
      title: agent?.title?.trim() || "Untitled chat",
      account: isAutoRestartSchedule(schedule) ? autoRestartAccount(schedule.name) : null,
      serverName,
    };
    if (kind === "waiting") waiting.push(row);
    else notSent.push(row);
  }
  const time = (row: WaitingRow) => {
    const at = Date.parse(row.at);
    return Number.isFinite(at) ? at : Number.MAX_SAFE_INTEGER;
  };
  waiting.sort((left, right) => time(left) - time(right));
  notSent.sort((left, right) => time(right) - time(left));
  return [...waiting, ...notSent];
}

/** A due time as a clock time: "9:40 PM". Locale follows the app's language. */
export function formatWaitingClock(iso: string | null | undefined, locale?: string): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (!Number.isFinite(at.getTime())) return null;
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(at);
}

/**
 * A forward countdown in the row's own words: "in <1m", "in 12m", "in 4h 12m", "in 2d 3h".
 * Null when the host gave no usable time; a passed time reads "now".
 */
export function formatWaitingCountdown(iso: string | null | undefined, now: number): string | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return null;
  const remaining = at - now;
  if (remaining <= 60_000) return "now";
  const minutes = Math.floor(remaining / 60_000);
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return rest > 0 ? `in ${hours}h ${rest}m` : `in ${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest > 0 ? `in ${days}d ${rest}h` : `in ${days}d`;
}
