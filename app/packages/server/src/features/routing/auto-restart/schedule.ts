import type { ScheduleRun, StoredSchedule } from "@getpaseo/protocol/schedule/types";

/** How an Auto Restart continuation is recognised among ordinary schedules. */
export const AUTO_RESTART_NAME_PREFIX = "Auto Restart: ";
/** Open background-work kind; clients that do not know it show it as other work with Stop. */
export const AUTO_RESTART_BACKGROUND_KIND = "auto-restart";
export const AUTO_RESTART_PROMPT =
  "Usage is available again after an account limit. Continue the interrupted request from where " +
  "it stopped, without repeating work that already finished. If it never started, answer the " +
  "last message in this chat.";

/** Both marks are required, so a person's own schedule is never mistaken for one of ours. */
export function isAutoRestartSchedule(
  schedule: Pick<StoredSchedule, "name" | "prompt" | "target">,
): boolean {
  return (
    schedule.target.type === "agent" &&
    schedule.prompt === AUTO_RESTART_PROMPT &&
    schedule.name?.startsWith(AUTO_RESTART_NAME_PREFIX) === true
  );
}

/** The background-work kind a chat's schedule is listed under. */
export function scheduleBackgroundKind(
  schedule: Pick<StoredSchedule, "name" | "prompt" | "target">,
): string {
  return isAutoRestartSchedule(schedule) ? AUTO_RESTART_BACKGROUND_KIND : "heartbeat";
}

/** A continuation that was claimed has no next run left, so it is no longer pending. */
export function isSpentAutoRestart(schedule: StoredSchedule): boolean {
  return schedule.nextRunAt === null && isAutoRestartSchedule(schedule);
}

/**
 * The failure a claimed run gets when the host stopped before the send finished. It is the only
 * proof that a claimed continuation was never delivered, so it is kept rather than retried.
 */
export const INTERRUPTED_SCHEDULE_RUN_ERROR = "Daemon restarted before the scheduled run completed";

export function isInterruptedScheduleRun(run: Pick<ScheduleRun, "status" | "error">): boolean {
  return run.status === "failed" && run.error === INTERRUPTED_SCHEDULE_RUN_ERROR;
}

/**
 * A continuation that was claimed but never sent, because the host stopped mid-send. The owner
 * gets "Not sent" with Send again; it is never retried on its own.
 */
export function isNotSentAutoRestart(schedule: StoredSchedule): boolean {
  if (!isAutoRestartSchedule(schedule) || schedule.cadence.type !== "at") return false;
  const last = schedule.runs[schedule.runs.length - 1];
  return last !== undefined && isInterruptedScheduleRun(last);
}
