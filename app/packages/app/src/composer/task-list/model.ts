import type { TodoEntry } from "@/types/stream";

export function isTaskComplete(task: TodoEntry): boolean {
  return task.completed || task.status === "completed";
}

export function countCompletedTasks(tasks: readonly TodoEntry[]): number {
  return tasks.filter(isTaskComplete).length;
}

/**
 * The one task worth naming outside the panel: the in-progress task if the provider marked one,
 * otherwise the first unfinished task. Returns null when every task is complete, so no surface
 * names a task that is already done.
 */
export function currentTaskLabel(tasks: readonly TodoEntry[]): string | null {
  const running = tasks.find((task) => !isTaskComplete(task) && task.status === "in_progress");
  const pending = tasks.find((task) => !isTaskComplete(task));
  const active = running ?? pending;
  if (!active) {
    return null;
  }
  return active.activeForm ?? active.text;
}

export interface TaskProgressModel {
  completed: number;
  total: number;
  currentTask: string | null;
}

/**
 * The task bar's content, kept as plain data so it is testable without mounting. The bar shows
 * only the task count; turn liveness is not part of this pill. The current task stays out of the
 * bar for the accessible name and the panel rows.
 */
export function buildTaskProgressModel(input: { tasks: readonly TodoEntry[] }): TaskProgressModel {
  const completed = countCompletedTasks(input.tasks);
  const currentTask = currentTaskLabel(input.tasks);
  return { completed, total: input.tasks.length, currentTask };
}
