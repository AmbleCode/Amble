/**
 * The order of the Tasks under Needs you, and what "Mark done" remembers. "Now" is what a Bot is
 * waiting on the person for; "Today" is what went wrong and can wait. Only the person marks a task
 * done, and only on this device; a waiting approval or question is answered, never marked done.
 * Now/Today ranking follows OpenBot's Tasks list (CopilotKit, MIT; see
 * legal/third-party-notices.txt), rewritten for Amble.
 */
import type { HubReason } from "./hub-model";

export type TaskRank = "now" | "today";

export const taskRank = (reason: HubReason): TaskRank => (reason === "failed" ? "today" : "now");

export const canMarkDone = (reason: HubReason) => reason === "failed";

/**
 * Names one failure: any later activity in the conversation changes it, so a Bot that fails again
 * comes back.
 */
export const taskDoneKey = (entryKey: string, activityAt: number) =>
  `done:${entryKey}:${activityAt}`.slice(0, 400);

export function splitTasks<T extends { doneKey: string; reason: HubReason }>(
  entries: readonly T[],
  done: ReadonlySet<string>,
): { now: T[]; today: T[]; done: T[] } {
  const result = { now: [] as T[], today: [] as T[], done: [] as T[] };
  for (const entry of entries) {
    if (canMarkDone(entry.reason) && done.has(entry.doneKey)) result.done.push(entry);
    else result[taskRank(entry.reason)].push(entry);
  }
  return result;
}
