// Work a Bot does for the person, as a list. Amble shows running work as each Bot's activity
// (`getBotActivity`); the task list arrives with Activity in the new layout and is empty until then.
import type { ListTasksParams, TaskPage } from "../../upstream/base/mobile/src/api/generated/model";
import { declined } from "../errors";

export async function listTasks(
  _organizationId: string,
  _params?: ListTasksParams,
): Promise<TaskPage> {
  return { tasks: [], nextCursor: null };
}

// Task writes arrive with the task list. Resolving and reopening a task are not offered: a Bot's work
// ends when its chat does. Running work is stopped from the Bot's activity (`stopBotHandoff`).
export const stopTask = declined("Stopping a task from the task list");
export const retryTask = declined("Retrying a task from the task list");
export const resolveTask = declined("Resolving a task");
export const reopenTask = declined("Reopening a task");
