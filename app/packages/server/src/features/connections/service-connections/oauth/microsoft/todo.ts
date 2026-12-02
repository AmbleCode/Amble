import { z } from "zod";
import {
  CONTENT_MAX_ITEMS,
  textOutcome,
  type ContentRequest,
  type ConnectionsReadOutcome,
} from "../content.js";
import {
  asCollection,
  formatDateTime,
  graphGet,
  joinBlocks,
  joinLines,
  parseParams,
  readString,
  resolveLimit,
  take,
  type MicrosoftAdapterPart,
} from "./shared.js";

const LIST_TASK_LISTS = z.object({}).strict();

const LIST_TASKS = z
  .object({
    listId: z.string().min(1).max(2048),
    includeCompleted: z.boolean().optional(),
  })
  .strict();

function renderTaskList(list: Record<string, unknown>): string {
  const displayName = readString(list, "displayName") ?? "(unnamed list)";
  const lines = [displayName];
  const id = readString(list, "id");
  if (id) lines.push(`Id: ${id}`);
  const wellKnown = readString(list, "wellknownListName");
  if (wellKnown) lines.push(`Kind: ${wellKnown}`);
  return joinLines(lines);
}

function renderTask(task: Record<string, unknown>): string {
  const title = readString(task, "title") ?? "(untitled task)";
  const lines = [title];
  const status = readString(task, "status");
  if (status) lines.push(`Status: ${status}`);
  const importance = readString(task, "importance");
  if (importance) lines.push(`Importance: ${importance}`);
  if (task.dueDateTime) lines.push(`Due: ${formatDateTime(task.dueDateTime)}`);
  return joinLines(lines);
}

async function listTaskLists(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  parseParams(LIST_TASK_LISTS, request.params);
  const payload = await graphGet(request, "/me/todo/lists");
  const lists = take(asCollection(payload), CONTENT_MAX_ITEMS);
  const text =
    lists.length > 0
      ? joinBlocks(lists.map((list) => renderTaskList(list)))
      : "No task lists found.";
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: "To Do lists",
    text,
  });
}

async function listTasks(request: ContentRequest): Promise<ConnectionsReadOutcome> {
  const { listId, includeCompleted } = parseParams(LIST_TASKS, request.params);
  const payload = await graphGet(request, `/me/todo/lists/${encodeURIComponent(listId)}/tasks`);
  const allTasks = asCollection(payload);
  const visible =
    includeCompleted === true
      ? allTasks
      : allTasks.filter((task) => readString(task, "status") !== "completed");
  const tasks = take(visible, resolveLimit(undefined));
  const text =
    tasks.length > 0 ? joinBlocks(tasks.map((task) => renderTask(task))) : "No tasks found.";
  return textOutcome({
    providerId: request.providerId,
    operation: request.operation,
    title: "To Do tasks",
    text,
  });
}

export const TODO: MicrosoftAdapterPart = {
  providerIds: ["microsoft-todo"],
  operations: {
    list_task_lists: LIST_TASK_LISTS,
    list_tasks: LIST_TASKS,
  },
  handlers: {
    list_task_lists: listTaskLists,
    list_tasks: listTasks,
  },
};
