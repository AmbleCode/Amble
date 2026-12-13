import type { AgentAttachment } from "@getpaseo/protocol/messages";
import type { ScheduleRun, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type { PendingRestart } from "./store.js";

/** How an Auto Restart continuation is recognised among ordinary schedules. */
export const AUTO_RESTART_NAME_PREFIX = "Auto Restart: ";
/** Open background-work kind; clients that do not know it show it as other work with Stop. */
export const AUTO_RESTART_BACKGROUND_KIND = "auto-restart";
export const AUTO_RESTART_PROMPT =
  "Usage is available again after an account limit. Continue the interrupted request from where " +
  "it stopped, without repeating work that already finished. If it never started, answer the " +
  "last message in this chat. Provider subagents cannot be resumed; re-check any you started. " +
  "Child chats listed in the continuation details keep their own plans; do not create another.";
/** The prompt saved by earlier builds. Recognition accepts it so pending continuations survive. */
export const AUTO_RESTART_PROMPT_LEGACY =
  "Usage is available again after an account limit. Continue the interrupted request from where " +
  "it stopped, without repeating work that already finished. If it never started, answer the " +
  "last message in this chat.";

export function isAutoRestartPrompt(prompt: string): boolean {
  return prompt === AUTO_RESTART_PROMPT || prompt === AUTO_RESTART_PROMPT_LEGACY;
}

/** Both marks are required, so a person's own schedule is never mistaken for one of ours. */
export function isAutoRestartSchedule(
  schedule: Pick<StoredSchedule, "name" | "prompt" | "target">,
): boolean {
  return (
    schedule.target.type === "agent" &&
    isAutoRestartPrompt(schedule.prompt) &&
    schedule.name?.startsWith(AUTO_RESTART_NAME_PREFIX) === true
  );
}

/** An unfinished child chat the parent's continuation tells the model about. */
export interface ContinuationChild {
  agentId: string;
  title: string | null;
  state: "paused" | "waiting" | "failed-on-limit";
  /** When the child's own continuation is due, for a waiting child. */
  resetsAt?: string;
}

/** What the host knows about a child before its own continuation state is applied. */
export interface ContinuationChildFacts {
  agentId: string;
  title: string | null;
  /** Native managed-goal status, when the child has a goal. */
  goalStatus?: string | null;
}

export interface ContinuationDetails {
  version: 1;
  /** When the parent's request was interrupted by the limit. */
  interruptedAt: string;
  /** The provider reset the parent waited on. */
  resetsAt: string | null;
  source: PendingRestart["source"];
  children: ContinuationChild[];
}

export const CONTINUATION_DETAILS_TITLE = "Continuation details";
/** A goal in these states stopped on a limit; only the status is stored, never a reason body. */
const LIMITED_GOAL_STATUSES = new Set(["usageLimited", "budgetLimited"]);

/**
 * The children worth putting in the attachment: those already waiting on their own continuation,
 * then paused goals and goals stopped by a limit. An active child continues on its own and is not
 * listed. Waiting wins over the goal status because the chat already has a plan.
 */
export function continuationChildren(input: {
  facts: readonly ContinuationChildFacts[];
  /** Child agent id to the due time of its own continuation, when one is planned. */
  waiting: ReadonlyMap<string, string | null>;
}): ContinuationChild[] {
  const children: ContinuationChild[] = [];
  for (const fact of input.facts) {
    if (input.waiting.has(fact.agentId)) {
      const resetsAt = input.waiting.get(fact.agentId);
      children.push({
        agentId: fact.agentId,
        title: fact.title,
        state: "waiting",
        ...(resetsAt ? { resetsAt } : {}),
      });
      continue;
    }
    let state: ContinuationChild["state"] | null = null;
    if (fact.goalStatus === "paused") state = "paused";
    else if (fact.goalStatus && LIMITED_GOAL_STATUSES.has(fact.goalStatus))
      state = "failed-on-limit";
    if (state) children.push({ agentId: fact.agentId, title: fact.title, state });
  }
  return children.sort(
    (left, right) =>
      (left.title ?? left.agentId).localeCompare(right.title ?? right.agentId) ||
      left.agentId.localeCompare(right.agentId),
  );
}

export function buildContinuationAttachment(details: ContinuationDetails): AgentAttachment {
  return {
    type: "text",
    mimeType: "text/plain",
    title: CONTINUATION_DETAILS_TITLE,
    text: JSON.stringify(details),
  };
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
