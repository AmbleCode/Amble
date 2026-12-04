// Work a Bot does for the person, as a list. Amble shows running work as each Bot's activity
// (`getBotActivity`); the task list arrives with Activity in the new layout and is empty until then.
import type { ListTasksParams, TaskPage } from "../../upstream/base/mobile/src/api/generated/model";

export async function listTasks(
  _organizationId: string,
  _params?: ListTasksParams,
): Promise<TaskPage> {
  return { tasks: [], nextCursor: null };
}
