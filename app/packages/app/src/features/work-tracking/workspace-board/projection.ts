import type {
  WorkspaceBoardLocalTask,
  WorkspaceBoardSnapshot,
} from "@getpaseo/protocol/workspace-board";
import type { WorkspaceBoardWorkspace } from "./panel";

export interface TaskProjection {
  key: string;
  columnId: string | null;
  local: WorkspaceBoardLocalTask;
  workspaces: WorkspaceBoardWorkspace[];
}

/** A linked task owns one board entry; existing workspace controls render inside it. */
export function projectBoardTasks(
  snapshot: WorkspaceBoardSnapshot | null,
  workspaces: readonly WorkspaceBoardWorkspace[],
) {
  const claimed = new Set<string>();
  const column = (id: string | null | undefined) =>
    snapshot?.columns.some((candidate) => candidate.id === id) ? id! : null;
  const tasks: TaskProjection[] = [];
  for (const local of snapshot?.localTasks ?? []) {
    const linked = workspaces.filter(
      (workspace) => workspace.id === local.workspaceId && !claimed.has(workspace.id),
    );
    linked.forEach((workspace) => claimed.add(workspace.id));
    tasks.push({
      key: `local:${local.id}`,
      local,
      columnId: column(local.columnId),
      workspaces: linked,
    });
  }
  tasks.sort(
    (left, right) => left.local.rank - right.local.rank || left.key.localeCompare(right.key),
  );
  return { tasks, workspaces: workspaces.filter((workspace) => !claimed.has(workspace.id)) };
}

export function taskMatches(task: TaskProjection, search: string) {
  const text = `${task.local.title} ${task.local.description}`;
  return `${text} ${task.workspaces.map((workspace) => `${workspace.title ?? ""} ${workspace.name}`).join(" ")}`
    .toLocaleLowerCase()
    .includes(search.trim().toLocaleLowerCase());
}
