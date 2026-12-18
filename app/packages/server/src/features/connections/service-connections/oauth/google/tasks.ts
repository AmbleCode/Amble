import { z } from "zod";
import {
  CONTENT_MAX_ITEMS,
  fetchJson,
  textOutcome,
  type ConnectionsReadOutcome,
} from "../content.js";
import {
  limitItems,
  parseResponse,
  type GoogleExecuteContext,
  type GoogleService,
} from "./shared.js";

const TASK_LISTS_API = "https://tasks.googleapis.com/tasks/v1/users/@me/lists";
/** A list's tasks are not under `users/@me`. */
const TASKS_API = "https://tasks.googleapis.com/tasks/v1/lists";

const ListTasksParamsSchema = z.strictObject({
  taskListId: z.string().min(1).max(1024),
  showCompleted: z.boolean().optional(),
});

const TaskListSchema = z.object({
  id: z.string().min(1),
  title: z.string().optional(),
  updated: z.string().optional(),
});

const TaskListsSchema = z.object({
  items: z.array(TaskListSchema).optional(),
});

const TaskSchema = z.object({
  id: z.string().optional(),
  title: z.string().optional(),
  status: z.string().optional(),
  due: z.string().optional(),
  notes: z.string().optional(),
});

const TasksSchema = z.object({
  items: z.array(TaskSchema).optional(),
});

type TaskList = z.infer<typeof TaskListSchema>;
type Task = z.infer<typeof TaskSchema>;

function renderTaskList(list: TaskList): string {
  return [`${list.title ?? "(untitled list)"}`, `  id: ${list.id}`].join("\n");
}

function renderTask(task: Task): string {
  const done = task.status === "completed";
  const lines = [`[${done ? "x" : " "}] ${task.title ?? "(untitled task)"}`];
  if (task.due) lines.push(`  due: ${task.due}`);
  if (task.notes) lines.push(`  notes: ${task.notes}`);
  return lines.join("\n");
}

async function listTaskLists(context: GoogleExecuteContext): Promise<ConnectionsReadOutcome> {
  const query = new URLSearchParams({ maxResults: String(CONTENT_MAX_ITEMS) });
  const listed = parseResponse(
    TaskListsSchema,
    await fetchJson(
      context.fetchImpl,
      `${TASK_LISTS_API}?${query.toString()}`,
      context.accessToken,
      context.signal,
    ),
  );
  const lists = limitItems(listed.items ?? []);
  return textOutcome({
    providerId: "google-tasks",
    operation: "list_task_lists",
    title: "Task lists",
    text:
      lists.length === 0
        ? "No task lists on this account."
        : lists.map((list) => renderTaskList(list)).join("\n\n"),
  });
}

async function listTasks(context: GoogleExecuteContext): Promise<ConnectionsReadOutcome> {
  const params = ListTasksParamsSchema.parse(context.params);
  const query = new URLSearchParams({ maxResults: String(CONTENT_MAX_ITEMS) });
  if (params.showCompleted !== undefined) {
    query.set("showCompleted", String(params.showCompleted));
  }
  const listed = parseResponse(
    TasksSchema,
    await fetchJson(
      context.fetchImpl,
      `${TASKS_API}/${encodeURIComponent(params.taskListId)}/tasks?${query.toString()}`,
      context.accessToken,
      context.signal,
    ),
  );
  const tasks = limitItems(listed.items ?? []);
  return textOutcome({
    providerId: "google-tasks",
    operation: "list_tasks",
    title: "Tasks",
    text:
      tasks.length === 0
        ? "No tasks in that list."
        : tasks.map((task) => renderTask(task)).join("\n"),
  });
}

export const TASKS_SERVICE: GoogleService = {
  providerId: "google-tasks",
  operations: {
    list_task_lists: { schema: z.strictObject({}), execute: listTaskLists },
    list_tasks: { schema: ListTasksParamsSchema, execute: listTasks },
  },
};
